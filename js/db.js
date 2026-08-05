/* ============================================================
   MOONSHOT — Data layer (single source of truth)
   Every read/write to Firestore goes through here, so the rest
   of the app never talks to the database directly. This is what
   makes "enter once, sync everywhere" work: pages subscribe with
   onSnapshot and re-render automatically whenever data changes.
   ============================================================ */

import { db, auth, EmailAuthProvider, reauthenticateWithCredential, updatePassword } from "./firebase.js";
import {
  collection, collectionGroup, doc, getDoc, getDocs,
  addDoc, setDoc, updateDoc, deleteDoc, onSnapshot,
  query, where, orderBy, limit, writeBatch, serverTimestamp, Timestamp
} from "https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js";

/* ============================================================
   LISTENER ERROR REPORTING
   onSnapshot() fails SILENTLY when a rule denies the read — the callback
   simply never fires, so the page sits on "Loading…" forever with nothing
   in the console. Every listener below now routes its error here so a
   permission problem is loud and identifiable instead of invisible.
   ============================================================ */
const _listenerErrors = [];
export function firestoreErrors(){ return _listenerErrors.slice(); }

function _onErr(where){
  return err => {
    const denied = err && (err.code === 'permission-denied' || /insufficient permissions/i.test(err.message || ''));
    const entry = { where, code: err?.code || 'error', message: err?.message || String(err), denied, at: new Date() };
    _listenerErrors.push(entry);
    console.error(
      `[firestore] listener "${where}" failed: ${entry.code} — ${entry.message}` +
      (denied ? '\n  → This is a SECURITY RULES problem. Check firestore.rules covers this path, and that you are signed in.' : ''),
      err
    );
    try { window.dispatchEvent(new CustomEvent('firestore-error', { detail: entry })); } catch(_){}
  };
}

/* ---------- OUTLETS ---------- */

// Create or fully overwrite an outlet (primary + RSM + suppliers + remarks…)
export async function saveOutlet(outletId, data) {
  const ref = outletId ? doc(db, "outlets", outletId) : doc(collection(db, "outlets"));
  await setDoc(ref, { ...data, updatedAt: serverTimestamp(),
                      createdAt: data.createdAt || serverTimestamp() }, { merge: true });
  _log({ action: outletId ? 'updated the Outlet Information of' : 'added the outlet', name: data.name, type:'outlet' });
  return ref.id;
}

// Patch part of an outlet (used when editing one section)
export async function updateOutlet(outletId, patch) {
  await updateDoc(doc(db, "outlets", outletId), { ...patch, updatedAt: serverTimestamp() });
  if (patch && patch.status) _log({ action:'changed the status of', id: outletId, suffix:' to '+patch.status, type:'status' });
  else _log({ action:'updated the Outlet Information of', id: outletId, type:'outlet' });
}

export async function deleteOutlet(outletId) {
  const _nm = await _outletName(outletId);
  await deleteDoc(doc(db, "outlets", outletId));
  _log({ action:'deleted the outlet', name:_nm, type:'delete' });
}

// Delete an outlet AND all its tasks + fabrications (full removal)
export async function deleteOutletDeep(outletId) {
  const _nm = await _outletName(outletId);
  for (const sub of ["tasks", "fabrications"]) {
    const snap = await getDocs(collection(db, "outlets", outletId, sub));
    if (!snap.empty) {
      const batch = writeBatch(db);
      snap.forEach(d => batch.delete(d.ref));
      await batch.commit();
    }
  }
  await deleteDoc(doc(db, "outlets", outletId));
  _log({ action:'deleted the outlet', name:_nm, type:'delete' });
}

// Live list of all outlets (Outlets page, dashboard, map…)
export function listenOutlets(callback) {
  return onSnapshot(collection(db, "outlets"), snap => {
    callback(snap.docs.map(d => ({ id: d.id, ...d.data() })));
  }, _onErr('listenOutlets (outlets)'));
}

// Live single outlet (outlet detail / edit form)
export function listenOutlet(outletId, callback) {
  return onSnapshot(doc(db, "outlets", outletId), d => {
    callback(d.exists() ? { id: d.id, ...d.data() } : null);
  }, _onErr('listenOutlet (outlets/' + outletId + ')'));
}

// One-time read of a single outlet (used to prefill the edit form)
export async function getOutlet(outletId) {
  const d = await getDoc(doc(db, "outlets", outletId));
  return d.exists() ? { id: d.id, ...d.data() } : null;
}

/* ---------- TASKS (critical path) — subcollection of each outlet ---------- */

// Live tasks for ONE outlet (outlet-wise timeline)
export function listenOutletTasks(outletId, callback) {
  const q = query(collection(db, "outlets", outletId, "tasks"), orderBy("order"));
  return onSnapshot(q, snap => callback(snap.docs.map(d => ({ id: d.id, ...d.data() }))),
    _onErr('listenOutletTasks (outlets/' + outletId + '/tasks)'));
}

// Live tasks across ALL outlets (master timeline + calendar)
export function listenAllTasks(callback) {
  return onSnapshot(collectionGroup(db, "tasks"), snap => {
    callback(snap.docs.map(d => ({ id: d.id, outletRef: d.ref.parent.parent.id, ...d.data() })));
  }, _onErr('listenAllTasks (collectionGroup tasks)'));
}

// One-time read of an outlet's tasks (timeline editor)
export async function getOutletTasks(outletId) {
  const snap = await getDocs(query(collection(db, "outlets", outletId, "tasks"), orderBy("order")));
  return snap.docs.map(d => ({ id: d.id, ...d.data() }));
}

// Automatic default status from the end date (manual changes always win and are kept)
export function computeAutoStatus(endDate) {
  if (!endDate) return "";
  const e = new Date(endDate); if (isNaN(e)) return "";
  const today = new Date(); today.setHours(0, 0, 0, 0);
  return e < today ? "Completed" : "";
}

export async function addTask(outletId, task) {
  await addDoc(collection(db, "outlets", outletId, "tasks"), task);
  _log({ action:'updated the Critical Path of', id: outletId, type:'timeline' });
}

// Edit a single task (status change, date change…) — syncs everywhere instantly
export async function updateTask(outletId, taskId, patch) {
  await updateDoc(doc(db, "outlets", outletId, "tasks", taskId), patch);
  _log({ action:'updated the Critical Path of', id: outletId, type:'timeline' });
}

export async function deleteTask(outletId, taskId) {
  await deleteDoc(doc(db, "outlets", outletId, "tasks", taskId));
  _log({ action:'updated the Critical Path of', id: outletId, type:'timeline' });
}

// Replace the whole critical path for an outlet (used by Excel import)
export async function replaceOutletTasks(outletId, tasks) {
  const tasksCol = collection(db, "outlets", outletId, "tasks");
  const existing = await getDocs(tasksCol);
  const batch = writeBatch(db);
  existing.forEach(d => batch.delete(d.ref));
  tasks.forEach((t, i) => batch.set(doc(tasksCol), { order: i, ...t }));
  await batch.commit();
  _log({ action:'updated the Critical Path of', id: outletId, type:'timeline' });
}

/* Patch ONLY the inline fabrication[] array on an outlet (used by the
   Fabrication Tracker). The outlet form writes the same field, so the two
   stay in sync — "enter once, sync everywhere". */
export async function saveOutletFabrication(outletId, fabrication) {
  await updateDoc(doc(db, "outlets", outletId), { fabrication, updatedAt: serverTimestamp() });
  _log({ action:'updated the Fabrication of', id: outletId, type:'fabrication' });
}

/* ---------- FABRICATION — subcollection of each outlet ---------- */

export function listenOutletFabrication(outletId, callback) {
  return onSnapshot(collection(db, "outlets", outletId, "fabrications"),
    snap => callback(snap.docs.map(d => ({ id: d.id, ...d.data() }))),
    _onErr('listenOutletFabrication (outlets/' + outletId + '/fabrications)'));
}

export function listenAllFabrication(callback) {
  return onSnapshot(collectionGroup(db, "fabrications"), snap => {
    callback(snap.docs.map(d => ({ id: d.id, outletRef: d.ref.parent.parent.id, ...d.data() })));
  }, _onErr('listenAllFabrication (collectionGroup fabrications)'));
}

export async function saveFabrication(outletId, fabId, data) {
  const ref = fabId
    ? doc(db, "outlets", outletId, "fabrications", fabId)
    : doc(collection(db, "outlets", outletId, "fabrications"));
  await setDoc(ref, data, { merge: true });
  _log({ action:'updated the Fabrication of', id: outletId, type:'fabrication' });
  return ref.id;
}

export async function deleteFabrication(outletId, fabId) {
  await deleteDoc(doc(db, "outlets", outletId, "fabrications", fabId));
  _log({ action:'updated the Fabrication of', id: outletId, type:'fabrication' });
}

/* ---------- SUPPLIER META (contacts & notes) ----------
   Optional contact details per supplier, kept in a single doc
   (settings/supplierMeta, field `entries` = { "<supplier>": {contact,phone,
   email,address,note} }). Stored separately from the catalog so the
   work-type/supplier model stays clean. */
export function listenSupplierMeta(callback) {
  return onSnapshot(doc(db, "settings", "supplierMeta"), d => {
    callback(d.exists() ? (d.data().entries || {}) : {});
  }, _onErr('listenSupplierMeta (settings/supplierMeta)'));
}
export async function getSupplierMeta() {
  const d = await getDoc(doc(db, "settings", "supplierMeta"));
  return d.exists() ? (d.data().entries || {}) : {};
}
export async function saveSupplierMeta(entries) {
  await setDoc(doc(db, "settings", "supplierMeta"), { entries, updatedAt: serverTimestamp() }, { merge: true });
  _log({ action:'updated', name:'Supplier Contacts', type:'supplier' });
}

/* ---------- SETTINGS (work-type / supplier catalog) ---------- */

// Live catalog (settings/catalog). callback(catalog|null).
export function listenCatalog(callback) {
  return onSnapshot(doc(db, "settings", "catalog"), d => {
    callback(d.exists() ? d.data() : null);
  }, _onErr('listenCatalog (settings/catalog)'));
}

// One-time read of the catalog.
export async function getCatalog() {
  const d = await getDoc(doc(db, "settings", "catalog"));
  return d.exists() ? d.data() : null;
}

// Save (overwrite) the catalog.
export async function saveCatalog(catalog) {
  await setDoc(doc(db, "settings", "catalog"), { workTypes: catalog.workTypes || [], suppliersByType: catalog.suppliersByType || {}, updatedAt: serverTimestamp() });
  _log({ action:'updated the', name:'Supplier & Work-type Catalog', type:'supplier' });
}

/* ---------- SETTINGS (milestone description list) ----------
   A single doc (settings/milestones, field `items` = string[]). Saved with a
   FULL overwrite (never merge) so that removing an item actually removes it. */
export function listenMilestones(callback) {
  return onSnapshot(doc(db, "settings", "milestones"), d => {
    callback(d.exists() ? (Array.isArray(d.data().items) ? d.data().items : null) : null);
  }, _onErr('listenMilestones (settings/milestones)'));
}

export async function getMilestones() {
  const d = await getDoc(doc(db, "settings", "milestones"));
  return d.exists() && Array.isArray(d.data().items) ? d.data().items : null;
}

export async function saveMilestones(items) {
  await setDoc(doc(db, "settings", "milestones"), { items: (items || []).slice(), updatedAt: serverTimestamp() });
  _log({ action: 'updated the', name: 'Milestone list', type: 'status' });
}

/* ---------- DERIVED HELPERS (computed, never stored) ---------- */

// Progress % = completed tasks / total tasks
export function computeProgress(tasks) {
  if (!tasks || tasks.length === 0) return 0;
  const done = tasks.filter(t => t.status === "Completed").length;
  return Math.round((done / tasks.length) * 100);
}

// Project duration as "X Months and Y Weeks" from start/end dates
export function computeDuration(startDate, endDate) {
  if (!startDate || !endDate) return "";
  const s = new Date(startDate), e = new Date(endDate);
  if (isNaN(s) || isNaN(e) || e < s) return "";
  let months = (e.getFullYear() - s.getFullYear()) * 12 + (e.getMonth() - s.getMonth());
  let dayDiff = e.getDate() - s.getDate();
  if (dayDiff < 0) { months -= 1; const d = new Date(e.getFullYear(), e.getMonth(), 0); dayDiff += d.getDate(); }
  const weeks = Math.round(dayDiff / 7);
  const mPart = months > 0 ? `${months} Month${months > 1 ? "s" : ""}` : "";
  const wPart = weeks > 0 ? `${weeks} Week${weeks > 1 ? "s" : ""}` : "";
  return [mPart, wPart].filter(Boolean).join(" and ") || "Less than a week";
}

/* ============================================================
   RE-FIT ACCOUNTS — user profiles, login history, projects list
   and admin credentials. All account reads/writes live here so
   the auth pages never talk to Firestore directly.
   ============================================================ */

/* ---- user profiles (users/{uid}) ---- */
export async function getUserProfile(uid){
  const s = await getDoc(doc(db, "users", uid));
  return s.exists() ? { id: s.id, ...s.data() } : null;
}
export async function saveUserProfile(uid, data){
  await setDoc(doc(db, "users", uid), { ...data, updatedAt: serverTimestamp() }, { merge: true });
}
export async function saveUserProfileWithMeta(uid, data){
  await setDoc(doc(db, "users", uid),
    { ...data, createdAt: serverTimestamp(), updatedAt: serverTimestamp() }, { merge: true });
}
export function watchUserProfile(uid, cb){
  return onSnapshot(doc(db, "users", uid), s => cb(s.exists() ? { id: s.id, ...s.data() } : null),
    _onErr('watchUserProfile (users/' + uid + ')'));
}
export function listenUsers(cb){
  /* NOTE: this deliberately does NOT use orderBy("createdAt"). Firestore drops
     any document that is missing the ordered field, so profiles written by
     saveUserProfile() (which never sets createdAt) were invisible in Manage
     Users. Read them all and sort here instead. */
  return onSnapshot(collection(db, "users"),
    snap => {
      const list = snap.docs.map(d => ({ id: d.id, ...d.data() }));
      const ms = v => (v && typeof v.toMillis === 'function') ? v.toMillis() : 0;
      list.sort((a, b) => ms(b.createdAt) - ms(a.createdAt));
      cb(list);
    },
    _onErr('listenUsers (users)'));
}
export async function setUserFlag(uid, patch){
  await updateDoc(doc(db, "users", uid), patch);
}
export async function removeUserDoc(uid){
  await deleteDoc(doc(db, "users", uid));
}

/* ---- login history (logins/{auto}) ---- */
const LOGIN_RETENTION_DAYS = 30;
const loginCutoff = () => Timestamp.fromMillis(Date.now() - LOGIN_RETENTION_DAYS*24*60*60*1000);

/* delete login records older than one month */
export async function purgeOldLogins(){
  try {
    const snap = await getDocs(query(collection(db, "logins"), where("at", "<", loginCutoff())));
    if (snap.empty) return;
    const batch = writeBatch(db);
    snap.docs.forEach(d => batch.delete(d.ref));
    await batch.commit();
  } catch(e){ console.warn("purge old logins failed", e); }
}
export async function recordLogin(uid, name, role, avatar, firstName, lastName){
  try {
    await addDoc(collection(db, "logins"), { uid, name: name||'', firstName: firstName||'', lastName: lastName||'', role: role||'', avatar: avatar||'', at: serverTimestamp() });
    await setDoc(doc(db, "users", uid), { lastLoginAt: serverTimestamp(), kicked: false }, { merge: true });
    purgeOldLogins();   /* self-clean: drop anything older than a month */
  } catch(e){ console.warn("login record failed", e); }
}
/* live login history for the last `days` (default one month) */
export function listenRecentLogins(cb, days = LOGIN_RETENTION_DAYS){
  const cutoff = Timestamp.fromMillis(Date.now() - days*24*60*60*1000);
  return onSnapshot(query(collection(db, "logins"), where("at", ">=", cutoff), orderBy("at", "desc")),
    snap => cb(snap.docs.map(d => ({ id: d.id, ...d.data() }))),
    _onErr('listenRecentLogins (logins)'));
}

/* ---------- UPDATE NOTES (activity feed) ----------
   A lightweight audit trail: each time someone edits system data we drop a
   short note here. Self-cleans anything older than a month (same idea as logins). */
const NOTE_RETENTION_DAYS = 31;
export function currentUserName(){
  try {
    const f=(localStorage.getItem('rf_first')||'').trim();
    const l=(localStorage.getItem('rf_last')||'').trim();
    if (f) return l ? `${f} ${l}` : f;
    return localStorage.getItem('rf_displayName') || 'Someone';
  } catch(_){ return 'Someone'; }
}
export async function deleteUpdateNote(id){
  try { await deleteDoc(doc(db, "updateNotes", id)); } catch(e){ console.warn("delete note failed", e); }
}
function currentUserAvatar(){
  try { return localStorage.getItem('rf_avatar') || ''; } catch(_){ return ''; }
}
async function _outletName(id){
  try { const d = await getDoc(doc(db, "outlets", id)); return d.exists() ? (d.data().name || '') : ''; }
  catch(_){ return ''; }
}
/* fire-and-forget structured activity note: "<user> <action> <outlet><suffix>" */
async function _log(o){
  try {
    let name = o && o.name;
    if (!name && o && o.id) name = await _outletName(o.id);
    await addDoc(collection(db, "updateNotes"), {
      user: currentUserName(), avatar: currentUserAvatar(),
      action: (o && o.action) || 'updated', outlet: name || 'an outlet',
      suffix: (o && o.suffix) || '', type: (o && o.type) || 'edit', at: serverTimestamp()
    });
    purgeOldUpdateNotes();
  } catch(e){ console.warn("activity log failed", e); }
}
export async function logUpdateNote(note){
  try {
    const text = (note && note.text) || '';
    if (!text) return;
    await addDoc(collection(db, "updateNotes"), {
      user: (note && note.user) || currentUserName(),
      text,
      type: (note && note.type) || 'edit',
      at: serverTimestamp()
    });
    purgeOldUpdateNotes();
  } catch(e){ console.warn("update note failed", e); }
}
export async function purgeOldUpdateNotes(){
  try {
    const cutoff = Timestamp.fromMillis(Date.now() - NOTE_RETENTION_DAYS*24*60*60*1000);
    const snap = await getDocs(query(collection(db, "updateNotes"), where("at", "<", cutoff)));
    if (snap.empty) return;
    const batch = writeBatch(db);
    snap.docs.forEach(d => batch.delete(d.ref));
    await batch.commit();
  } catch(e){ console.warn("purge update notes failed", e); }
}
/* live update-note history for the last `days` (default ~1 month) */
export function listenUpdateNotes(cb, days = NOTE_RETENTION_DAYS){
  const cutoff = Timestamp.fromMillis(Date.now() - days*24*60*60*1000);
  return onSnapshot(query(collection(db, "updateNotes"), where("at", ">=", cutoff), orderBy("at", "desc")),
    snap => cb(snap.docs.map(d => ({ id: d.id, ...d.data() }))),
    _onErr('listenUpdateNotes (updateNotes)'));
}

/* ---- project list (settings/projects) ---- */
export const DEFAULT_PROJECTS = [
  { id: "refit-exp",  name: "Re-Fit Expansions",       available: false, href: "" },
  { id: "store-exp",  name: "Store Expansions",        available: false, href: "" },
  { id: "hotkitchen", name: "Hot Kitchen Expansions",  available: false, href: "" },
  { id: "liquor",     name: "Liquor Expansions",       available: false, href: "" },
  { id: "moonshot",   name: "Moonshot",                available: true,  href: "index.moonshot.html" },
];
export async function getProjects(){
  const s = await getDoc(doc(db, "settings", "projects"));
  if (s.exists() && Array.isArray(s.data().list) && s.data().list.length) return s.data().list;
  return DEFAULT_PROJECTS;
}
export async function saveProjects(list){
  await setDoc(doc(db, "settings", "projects"), { list, updatedAt: serverTimestamp() });
}

/* ---- admin credentials (settings/admin) — password stored as SHA-256 ---- */
/* ============================================================
   ADMIN IDENTITY
   The dashboard used to "log in" by hashing a password and setting a
   sessionStorage flag. That never produced a Firebase Auth session, so
   request.auth was null on admin.html and the security rules denied every
   read (which is why the login history never loaded, and why users/ and
   settings/admin had to be left open to the whole internet).

   An admin is now simply a signed-in Firebase Auth user who has a document
   in /admins keyed by their uid. That collection is not writable from the
   client, so admin rights can only be granted from the Firebase console.
   ============================================================ */
export async function isAdminUid(uid){
  if (!uid) return false;
  const d = await getDoc(doc(db, "admins", uid));
  return d.exists();
}

/* Is the person at the keyboard right now an admin? */
export async function currentUserIsAdmin(){
  const u = auth.currentUser;
  return u ? isAdminUid(u.uid) : false;
}

/* Change the signed-in admin's own password (Firebase Auth, not Firestore).
   Firebase requires a recent login before a password change, so we
   re-authenticate with the current password first. */
export async function changeAdminPassword(currentPassword, newPassword){
  const u = auth.currentUser;
  if (!u || !u.email) throw new Error('Not signed in.');
  const cred = EmailAuthProvider.credential(u.email, currentPassword);
  await reauthenticateWithCredential(u, cred);
  await updatePassword(u, newPassword);
  _log({ action: 'updated the', name: 'administrator password', type: 'status' });
}

/* ============================================================
   FIRESTORE DIAGNOSTICS
   Probes every path the app depends on and reports exactly which reads /
   writes succeed and which are blocked, so a rules gap can be pinpointed
   instead of guessed at. Surfaced in Essentials → Firestore Check.
   ============================================================ */
function _diagErr(e){
  const code = e?.code || 'error';
  const denied = code === 'permission-denied' || /insufficient permissions/i.test(e?.message || '');
  return { ok:false, denied, code, message: e?.message || String(e) };
}
async function _probe(label, path, kind, fn){
  try { const info = await fn(); return { label, path, kind, ok:true, denied:false, info: info || '' }; }
  catch(e){ return { label, path, kind, ...(_diagErr(e)) }; }
}

/* Returns { signedIn, uid, results:[...], summary:{ok,denied,failed} } */
export async function runFirestoreDiagnostics(){
  const results = [];
  const user = auth.currentUser;

  /* ---- READS: every collection / doc the app loads ---- */
  results.push(await _probe('Outlets list', 'outlets', 'read', async () => {
    const s = await getDocs(query(collection(db, 'outlets'), limit(1)));
    return `${s.size} doc(s) sampled`;
  }));
  results.push(await _probe('All tasks (collection group)', 'collectionGroup(tasks)', 'read', async () => {
    const s = await getDocs(query(collectionGroup(db, 'tasks'), limit(1)));
    return `${s.size} doc(s) sampled`;
  }));
  results.push(await _probe('All fabrications (collection group)', 'collectionGroup(fabrications)', 'read', async () => {
    const s = await getDocs(query(collectionGroup(db, 'fabrications'), limit(1)));
    return `${s.size} doc(s) sampled`;
  }));
  results.push(await _probe('Work-type / supplier catalog', 'settings/catalog', 'read', async () => {
    const d = await getDoc(doc(db, 'settings', 'catalog'));
    return d.exists() ? 'exists' : 'not created yet';
  }));
  results.push(await _probe('Milestone list', 'settings/milestones', 'read', async () => {
    const d = await getDoc(doc(db, 'settings', 'milestones'));
    return d.exists() ? `${(d.data().items || []).length} milestone(s)` : 'not created yet';
  }));
  results.push(await _probe('Supplier contacts', 'settings/supplierMeta', 'read', async () => {
    const d = await getDoc(doc(db, 'settings', 'supplierMeta'));
    return d.exists() ? 'exists' : 'not created yet';
  }));
  results.push(await _probe('Project list', 'settings/projects', 'read', async () => {
    const d = await getDoc(doc(db, 'settings', 'projects'));
    return d.exists() ? 'exists' : 'using defaults';
  }));
  results.push(await _probe('User profiles (admin)', 'users', 'read', async () => {
    const s = await getDocs(query(collection(db, 'users'), limit(1)));
    return `${s.size} doc(s) sampled`;
  }));
  results.push(await _probe('Login history (admin)', 'logins', 'read', async () => {
    const s = await getDocs(query(collection(db, 'logins'), limit(1)));
    return `${s.size} doc(s) sampled`;
  }));
  results.push(await _probe('Activity feed', 'updateNotes', 'read', async () => {
    const s = await getDocs(query(collection(db, 'updateNotes'), limit(1)));
    return `${s.size} doc(s) sampled`;
  }));

  /* ---- ADMIN MEMBERSHIP: the dashboard gate depends on this ---- */
  if (user){
    results.push(await _probe('Admin membership', 'admins/' + user.uid, 'read', async () => {
      const d = await getDoc(doc(db, 'admins', user.uid));
      return d.exists() ? 'this account IS an admin' : 'no /admins doc — this account is NOT an admin';
    }));
  }

  /* ---- WRITE: a self-cleaning probe doc (never touches real data) ---- */
  results.push(await _probe('Write test', 'settings/_diagnostic', 'write', async () => {
    const ref = doc(db, 'settings', '_diagnostic');
    await setDoc(ref, { at: serverTimestamp(), by: currentUserName() });
    await deleteDoc(ref);
    return 'write + delete OK';
  }));

  const summary = {
    ok: results.filter(r => r.ok).length,
    denied: results.filter(r => r.denied).length,
    failed: results.filter(r => !r.ok && !r.denied).length,
  };
  return { signedIn: !!user, uid: user ? user.uid : null, results, summary };
}
