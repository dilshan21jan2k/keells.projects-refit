/* ============================================================
   RE-FIT — Auth module
   guardApp(): protects an app page. Redirects to auth.html when
   signed out, paints the header profile, wires the ⋮ menu
   (Edit Profile / Switch Project / Sign Out) and force-signs-out
   blocked / kicked users in real time.
   ============================================================ */

import { auth, onAuthStateChanged, signOut,
         updatePassword, reauthenticateWithCredential, EmailAuthProvider } from "./firebase.js";
import { getUserProfile, saveUserProfile, watchUserProfile } from "./db.js";

const LS = { name:'rf_displayName', role:'rf_role', avatar:'rf_avatar', svg:'rf_avatar_svg', first:'rf_first', last:'rf_last' };

export function cacheProfile(p){
  try {
    localStorage.setItem(LS.name,   p.displayName || p.firstName || 'User');
    localStorage.setItem(LS.role,   p.role   || '');
    localStorage.setItem(LS.avatar, p.avatar || 'f1');
    localStorage.setItem(LS.first,  p.firstName || '');
    localStorage.setItem(LS.last,   p.lastName  || '');
    if (window.rfAvatar) localStorage.setItem(LS.svg, window.rfAvatar(p.avatar || 'f1'));
  } catch(_){}
}
export function cachedProfile(){
  try { return {
    displayName: localStorage.getItem(LS.name)   || '',
    role:        localStorage.getItem(LS.role)   || '',
    avatar:      localStorage.getItem(LS.avatar) || 'f1',
    firstName:   localStorage.getItem(LS.first)  || '',
    lastName:    localStorage.getItem(LS.last)   || '',
  }; } catch(_){ return { displayName:'', role:'', avatar:'f1', firstName:'', lastName:'' }; }
}
export function clearProfileCache(){
  try { Object.values(LS).forEach(k => localStorage.removeItem(k)); } catch(_){}
}

/* ---- short header name: "Firstname L." ---- */
function shortName(p){
  const first = (p.firstName||'').trim();
  const last  = (p.lastName||'').trim();
  if (first){ return last ? `${first} ${last[0].toUpperCase()}.` : first; }
  const dn = (p.displayName||'').trim();
  if (!dn) return 'User';
  const parts = dn.split(/\s+/);
  return parts.length>1 ? `${parts[0]} ${parts[parts.length-1][0].toUpperCase()}.` : parts[0];
}

/* ---- paint the header profile chip from a profile object ---- */
export function paintHeader(p){
  const nameEl = document.querySelector('.profile__name');
  const avEl   = document.querySelector('.profile__avatar');
  if (nameEl) nameEl.innerHTML = `${esc(shortName(p))}<span>${esc(p.role||'')}</span>`;
  if (avEl && window.rfAvatar){ const svg = window.rfAvatar(p.avatar||'f1'); avEl.innerHTML = svg; try{ localStorage.setItem(LS.svg, svg); }catch(_){} }
}
const esc = s => String(s??'').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

/* ---- ⋮ menu + edit-profile modal (styles injected once) ---- */
function injectStyles(){
  if (document.getElementById('rf-auth-css')) return;
  const st = document.createElement('style'); st.id = 'rf-auth-css';
  st.textContent = `
  .rf-menu { position:absolute; top:54px; right:18px; min-width:208px; background:var(--surface,#fff);
    border:1px solid var(--border,#e3e8e5); border-radius:14px; box-shadow:0 14px 34px rgba(10,40,30,.16);
    padding:6px; z-index:1200; opacity:0; transform:translateY(-6px); pointer-events:none; transition:all .16s; }
  .rf-menu.open { opacity:1; transform:translateY(0); pointer-events:auto; }
  .rf-menu button { display:flex; align-items:center; gap:10px; width:100%; border:none; background:none;
    text-align:left; padding:10px 12px; border-radius:9px; font:inherit; font-size:13px; font-weight:600;
    color:var(--text,#1d2a24); cursor:pointer; }
  .rf-menu button:hover { background:var(--green-50,#f1f8ee); color:var(--green-dark,#09523f); }
  .rf-menu button.rf-danger:hover { background:#fdecea; color:#c0392b; }
  .rf-menu svg { width:16px; height:16px; }
  .rf-overlay { position:fixed; inset:0; background:rgba(8,30,22,.18); z-index:1300; display:flex;
    align-items:center; justify-content:center; padding:24px 24px 24px calc(var(--sidebar-w, 256px) + 24px);
    -webkit-backdrop-filter:blur(6px); backdrop-filter:blur(6px);
    opacity:0; pointer-events:none; transition:opacity .18s; }
  .rf-overlay.open { opacity:1; pointer-events:auto; }
  @media (max-width: 900px){ .rf-overlay { padding:16px; } }
  .rf-modal { width:min(640px, calc(100vw - 40px)); background:#fff; border-radius:18px; padding:24px 30px;
    box-shadow:0 24px 60px rgba(5,30,20,.3); transform:translateY(14px) scale(.985); transition:transform .18s; }
  .rf-overlay.open .rf-modal { transform:none; }
  .rf-modal h3 { margin:0 0 2px; font-size:18px; }
  .rf-modal .rf-sub { margin:0 0 18px; font-size:12.5px; color:var(--text-muted,#6c7771); }
  .rf-field { margin-bottom:12px; }
  .rf-field label { display:block; font-size:11.5px; font-weight:700; color:var(--text-muted,#6c7771); margin-bottom:5px; }
  .rf-field input { width:100%; box-sizing:border-box; height:40px; border-radius:999px; border:1px solid var(--border,#dfe5e1);
    padding:0 16px; font:inherit; font-size:13.5px; outline:none; transition:border .14s; background:#fff; }
  .rf-field input:focus { border-color:var(--green,#3aa55c); }
  .rf-grid2 { display:grid; grid-template-columns:1fr 1fr; gap:12px; }
  /* avatar picker — single scrolling line with nav, matching the register window */
  .rf-avs-wrap { display:flex; align-items:center; gap:9px; }
  .rf-avs { display:flex; flex-wrap:nowrap; gap:9px; overflow-x:auto; scroll-behavior:smooth; flex:1; padding:3px 1px;
    -ms-overflow-style:none; scrollbar-width:none; }
  .rf-avs::-webkit-scrollbar { display:none; }
  .rf-avs-nav { flex:0 0 auto; width:30px; height:30px; border-radius:50%; border:1px solid var(--border,#dfe5e1);
    background:#f4f8f5; color:var(--text,#1d2a24); cursor:pointer; font-size:18px; line-height:1; font-weight:700;
    display:flex; align-items:center; justify-content:center; transition:all .14s; }
  .rf-avs-nav:hover { background:#e7f1ea; border-color:var(--green,#3aa55c); }
  .rf-av { width:46px; height:46px; flex:0 0 auto; border-radius:50%; padding:2px; border:2.5px solid transparent; cursor:pointer; background:#f4f8f5; transition:all .14s; }
  .rf-av:hover { transform:translateY(-2px); }
  .rf-av.sel { border-color:var(--green,#3aa55c); box-shadow:0 0 0 3px rgba(98,187,70,.2); }
  .rf-divider { border:none; border-top:1px solid var(--border,#eceeed); margin:16px 0 14px; }
  .rf-sec { font-size:12px; font-weight:800; color:var(--green-dark,#09523f); letter-spacing:.02em; margin:0 0 10px; }
  .rf-msg { font-size:12px; font-weight:600; border-radius:9px; padding:0; max-height:0; overflow:hidden; transition:all .2s; }
  .rf-msg.show { max-height:60px; padding:9px 13px; margin-bottom:12px; }
  .rf-msg.err { background:#fdecea; color:#c0392b; }
  .rf-msg.okay { background:#e7f6ec; color:#1c7a40; }
  .rf-actions { display:flex; justify-content:flex-end; gap:10px; margin-top:18px; }
  .rf-btn { height:38px; padding:0 20px; border-radius:999px; font:inherit; font-size:13px; font-weight:700; cursor:pointer; border:1px solid var(--border,#dfe5e1); background:#fff; color:var(--text,#1d2a24); }
  .rf-btn--primary { background:var(--green-dark,#09523f); border-color:var(--green-dark,#09523f); color:#fff; }
  .rf-btn--primary:disabled { opacity:.6; cursor:default; }
  `;
  document.head.appendChild(st);
}

const I = {
  user:  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>',
  swap:  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M16 3h5v5"/><path d="M21 3 13.5 10.5"/><path d="M8 21H3v-5"/><path d="m3 21 7.5-7.5"/></svg>',
  out:   '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" y1="12" x2="9" y2="12"/></svg>',
};

function buildMenu(){
  injectStyles();
  let menu = document.getElementById('rf-menu');
  if (menu) return menu;
  menu = document.createElement('div'); menu.id='rf-menu'; menu.className='rf-menu';
  menu.innerHTML = `
    <button id="rf-m-edit">${I.user} Edit Profile</button>
    <button id="rf-m-switch">${I.swap} Switch Project</button>
    <button id="rf-m-out" class="rf-danger">${I.out} Sign Out</button>`;
  const header = document.querySelector('.header');
  (header || document.body).appendChild(menu);
  return menu;
}

/* ---- edit profile modal ---- */
function openEditProfile(uid, profile){
  injectStyles();
  let ov = document.getElementById('rf-edit-ov');
  if (ov) ov.remove();
  ov = document.createElement('div'); ov.id='rf-edit-ov'; ov.className='rf-overlay';
  const order = (window.RF_AVATAR_ORDER && window.RF_AVATAR_ORDER.length)
    ? window.RF_AVATAR_ORDER : Object.keys(window.RF_AVATARS||{});
  const avBtns = order.map(id =>
    `<button type="button" class="rf-av ${id===(profile.avatar||'f1')?'sel':''}" data-av="${id}" title="${id}">${(window.RF_AVATARS||{})[id]||''}</button>`).join('');
  ov.innerHTML = `
    <div class="rf-modal">
      <h3>Edit Profile</h3>
      <p class="rf-sub">Update how you appear across Re-Fit.</p>
      <div class="rf-grid2">
        <div class="rf-field"><label>First Name</label><input id="rf-e-first" value="${esc(profile.firstName||'')}"></div>
        <div class="rf-field"><label>Last Name</label><input id="rf-e-last" value="${esc(profile.lastName||'')}"></div>
      </div>
      <div class="rf-field"><label>Display Name</label><input id="rf-e-display" value="${esc(profile.displayName||'')}"></div>
      <div class="rf-field"><label>Role</label><input id="rf-e-role" placeholder="e.g. Project Architect" value="${esc(profile.role||'')}"></div>
      <div class="rf-field"><label>Avatar</label>
        <div class="rf-avs-wrap">
          <button type="button" class="rf-avs-nav" id="rf-av-prev" aria-label="Scroll left">&#8249;</button>
          <div class="rf-avs" id="rf-e-avs">${avBtns}</div>
          <button type="button" class="rf-avs-nav" id="rf-av-next" aria-label="Scroll right">&#8250;</button>
        </div>
      </div>
      <hr class="rf-divider">
      <p class="rf-sec">Change password</p>
      <div class="rf-msg" id="rf-pw-msg"></div>
      <div class="rf-grid2">
        <div class="rf-field"><label>New password</label><input id="rf-e-pass" type="password" placeholder="Leave blank to keep current" autocomplete="new-password"></div>
        <div class="rf-field"><label>Confirm new password</label><input id="rf-e-pass2" type="password" placeholder="Re-enter new password" autocomplete="new-password"></div>
      </div>
      <div class="rf-field"><label>Current password</label><input id="rf-e-curr" type="password" placeholder="Your current password" autocomplete="current-password"></div>
      <div class="rf-actions">
        <button class="rf-btn" id="rf-e-cancel">Cancel</button>
        <button class="rf-btn rf-btn--primary" id="rf-e-save">Save Changes</button>
      </div>
    </div>`;
  document.body.appendChild(ov);
  requestAnimationFrame(()=>ov.classList.add('open'));
  let chosen = profile.avatar || 'f1';
  const avs = ov.querySelector('#rf-e-avs');
  ov.querySelectorAll('.rf-av').forEach(b => b.onclick = () => {
    avs.querySelectorAll('.rf-av').forEach(x=>x.classList.remove('sel'));
    b.classList.add('sel'); chosen = b.dataset.av;
  });
  const avScroll = d => avs.scrollBy({ left: d*200, behavior:'smooth' });
  ov.querySelector('#rf-av-prev').onclick = () => avScroll(-1);
  ov.querySelector('#rf-av-next').onclick = () => avScroll(1);
  /* keep the selected avatar in view */
  const sel = avs.querySelector('.rf-av.sel'); if (sel) sel.scrollIntoView({ inline:'center', block:'nearest' });

  const close = () => { ov.classList.remove('open'); setTimeout(()=>ov.remove(), 200); };
  ov.querySelector('#rf-e-cancel').onclick = close;
  ov.addEventListener('click', e => { if (e.target === ov) close(); });
  ov.querySelector('#rf-e-save').onclick = async () => {
    const btn = ov.querySelector('#rf-e-save');
    const pwMsg = ov.querySelector('#rf-pw-msg');
    const showPw = (t, ok) => { pwMsg.className = 'rf-msg show ' + (ok?'okay':'err'); pwMsg.textContent = t; };
    const p1 = ov.querySelector('#rf-e-pass').value;
    const p2 = ov.querySelector('#rf-e-pass2').value;
    const curr = ov.querySelector('#rf-e-curr').value;
    const wantsPw = !!(p1 || p2);
    if (wantsPw){
      if (p1.length < 6) return showPw('New password must be at least 6 characters.');
      if (p1 !== p2)     return showPw('The new passwords don’t match.');
      if (!curr)         return showPw('Enter your current password to change it.');
    }
    btn.disabled = true; btn.textContent = 'Saving…';
    const patch = {
      firstName:  ov.querySelector('#rf-e-first').value.trim(),
      lastName:   ov.querySelector('#rf-e-last').value.trim(),
      displayName:ov.querySelector('#rf-e-display').value.trim() || ov.querySelector('#rf-e-first').value.trim() || 'User',
      role:       ov.querySelector('#rf-e-role').value.trim(),
      avatar:     chosen,
    };
    try {
      if (wantsPw){
        const user = auth.currentUser;
        if (!user || !user.email) throw { code:'no-user' };
        const cred = EmailAuthProvider.credential(user.email, curr);
        await reauthenticateWithCredential(user, cred);
        await updatePassword(user, p1);
      }
      await saveUserProfile(uid, patch);
      cacheProfile(patch); paintHeader(patch);
      close();
    } catch(e){
      btn.disabled=false; btn.textContent='Save Changes';
      if (e && (e.code==='auth/wrong-password' || e.code==='auth/invalid-credential')) return showPw('Your current password is incorrect.');
      if (e && e.code==='auth/too-many-requests') return showPw('Too many attempts. Try again later.');
      if (wantsPw) return showPw('Could not update your password. Please try again.');
      (window.uiAlert||alert)('Could not save your profile. Please try again.', {type:'danger', title:'Save failed'});
    }
  };
}

/* ---- the app guard ---- */
export function guardApp(){
  /* fast paint from cache so the header never flashes the wrong identity */
  document.addEventListener('DOMContentLoaded', () => paintHeader(cachedProfile()));

  onAuthStateChanged(auth, async (user) => {
    if (!user){ clearProfileCache(); location.replace('auth.html'); return; }
    let profile = await getUserProfile(user.uid);
    if (!profile){ /* removed/kicked while away */
      await signOut(auth).catch(()=>{}); clearProfileCache(); location.replace('auth.html'); return;
    }
    cacheProfile(profile); paintHeader(profile);

    /* live watch: blocked, kicked or removed → sign out immediately */
    watchUserProfile(user.uid, p => {
      if (!p){ signOut(auth).finally(()=>{ clearProfileCache(); location.replace('auth.html'); }); return; }
      profile = p; cacheProfile(p); paintHeader(p);
      if (p.blocked || p.kicked){
        signOut(auth).finally(()=>{ clearProfileCache(); location.replace('auth.html' + (p.blocked?'?blocked=1':'')); });
      }
    });

    /* wire the ⋮ menu */
    const wire = () => {
      const moreBtn = document.querySelector('.more-btn');
      if (!moreBtn) return;
      const menu = buildMenu();
      moreBtn.addEventListener('click', e => { e.stopPropagation(); menu.classList.toggle('open'); });
      document.addEventListener('click', () => menu.classList.remove('open'));
      menu.addEventListener('click', e => e.stopPropagation());
      menu.querySelector('#rf-m-edit').onclick   = () => { menu.classList.remove('open'); openEditProfile(user.uid, profile); };
      menu.querySelector('#rf-m-switch').onclick = () => { menu.classList.remove('open'); location.href = 'auth.html'; };
      menu.querySelector('#rf-m-out').onclick    = async () => {
        menu.classList.remove('open');
        try { await signOut(auth); } finally { clearProfileCache(); location.replace('auth.html'); }
      };
    };
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', wire); else wire();
  });
}
