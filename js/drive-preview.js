/* ============================================================
   MOONSHOT — Drive preview
   window.openDrivePreview(driveUrl, outletName)

   In-app file explorer for a shared Google Drive folder. Lists files
   via the Drive API v3 (API key). Clicking a file selects it and reveals
   a toolbar (Open / Download / Delete). Folders open in place.
   ============================================================ */

import { firebaseConfig } from './firebase.js';

const API_KEY = firebaseConfig?.apiKey || '';

/* ---------- icons ---------- */
const I = {
  close:  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M18 6 6 18M6 6l12 12"/></svg>',
  folder: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 20a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h5l2 3h7a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2Z"/></svg>',
  pdf:    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8Z"/><path d="M14 2v6h6"/><path d="M9 13h1.5a1.5 1.5 0 0 1 0 3H9v-3Z"/><path d="M9 16v2"/></svg>',
  image:  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="9" cy="9" r="1.6"/><path d="m21 15-4.5-4.5L7 21"/></svg>',
  sheet:  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="2"/><path d="M3 9h18M3 15h18M9 3v18M15 3v18"/></svg>',
  doc:    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8Z"/><path d="M14 2v6h6"/><path d="M8 13h8M8 17h8M8 9h2"/></svg>',
  file:   '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8Z"/><path d="M14 2v6h6"/></svg>',
  open:   '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 3h6v6"/><path d="M10 14 21 3"/><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/></svg>',
  download:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3v12"/><path d="m7 10 5 5 5-5"/><path d="M5 21h14"/></svg>',
  trash:  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18"/><path d="M8 6V4a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v2"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6"/><path d="M10 11v6M14 11v6"/></svg>',
  arch:   '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="2"/><path d="M3 9h6V3"/><path d="M21 14h-6v7"/><path d="M9 9v6h6"/><path d="M15 9h6"/></svg>',
};

/* ---------- overlay (built once) ---------- */
const overlay = document.createElement('div');
overlay.className = 'modal-overlay drive-overlay';
overlay.innerHTML = `
  <div class="modal drive-modal">
    <div class="modal__header">
      <div class="drive-head">
        <span class="drive-head__ic">${I.folder}</span>
        <div><h3>Drawings</h3><p id="drive-sub">Shared Drive folder</p></div>
      </div>
      <button class="modal__close" id="drive-close">${I.close}</button>
    </div>
    <div class="drive-toolbar" id="drive-toolbar" hidden>
      <span class="drive-toolbar__name" id="drive-sel-name"></span>
      <div class="drive-toolbar__actions">
        <button class="drive-tool-btn" id="drive-open">${I.open}<span>Open</span></button>
        <button class="drive-tool-btn" id="drive-download">${I.download}<span>Download</span></button>
        <button class="drive-tool-btn drive-tool-btn--danger" id="drive-delete">${I.trash}<span>Delete</span></button>
      </div>
      <button class="drive-toolbar__clear" id="drive-deselect" title="Clear selection">${I.close}</button>
    </div>
    <div class="drive-crumbs" id="drive-crumbs" hidden></div>
    <div class="modal__body drive-body" id="drive-body"></div>
    <div class="drive-foot">
      <button class="drive-continue" id="drive-foot-btn">${I.open}<span>Continue to Google Drive</span></button>
    </div>
  </div>`;
document.body.appendChild(overlay);

const $ = id => overlay.querySelector('#' + id);
const body = $('drive-body'), crumbs = $('drive-crumbs'), toolbar = $('drive-toolbar');

let stack = [];        // [{id, name}] breadcrumb trail
let rootUrl = '';      // original Drive folder URL (for the "Continue" button)
let current = [];      // files in the folder currently shown
let selected = null;   // selected file object

$('drive-close').onclick = close;
overlay.onclick = e => { if (e.target === overlay) close(); };
$('drive-deselect').onclick = () => selectFile(null);
$('drive-open').onclick = () => { if (selected) window.open(fileViewUrl(selected), '_blank', 'noopener'); };
$('drive-download').onclick = () => { if (selected) window.open(`https://drive.google.com/uc?export=download&id=${selected.id}`, '_blank', 'noopener'); };
$('drive-delete').onclick = onDelete;
$('drive-foot-btn').onclick = () => { if (rootUrl) window.open(rootUrl, '_blank', 'noopener'); };

function close(){ overlay.classList.remove('open'); selectFile(null); }

/* ---------- helpers ---------- */
function extractId(url){
  if (!url) return null;
  let m = url.match(/\/folders\/([a-zA-Z0-9_-]+)/);  if (m) return m[1];
  m = url.match(/\/file\/d\/([a-zA-Z0-9_-]+)/);       if (m) return m[1];
  m = url.match(/\/d\/([a-zA-Z0-9_-]+)/);             if (m) return m[1];
  m = url.match(/[?&]id=([a-zA-Z0-9_-]+)/);           if (m) return m[1];
  return null;
}
const isFolder = f => f.mimeType === 'application/vnd.google-apps.folder';
function iconFor(f){
  if (isFolder(f)) return { svg: I.folder, cls: 'folder' };
  const m = f.mimeType || '';
  if (m === 'application/pdf' || /\.pdf$/i.test(f.name)) return { svg: I.pdf, cls: 'pdf' };
  if (m.startsWith('image/')) return { svg: I.image, cls: 'image' };
  if (m.includes('spreadsheet') || /\.(xlsx?|csv)$/i.test(f.name)) return { svg: I.sheet, cls: 'sheet' };
  if (m.includes('document') || m.includes('word') || /\.docx?$/i.test(f.name)) return { svg: I.doc, cls: 'doc' };
  return { svg: I.file, cls: 'file' };
}
function fmtSize(b){
  b = Number(b); if (!b) return '';
  const u = ['B','KB','MB','GB']; let i = 0;
  while (b >= 1024 && i < u.length - 1){ b /= 1024; i++; }
  return `${b < 10 && i > 0 ? b.toFixed(1) : Math.round(b)} ${u[i]}`;
}
function fmtDate(s){
  if (!s) return '';
  const d = new Date(s); if (isNaN(d)) return '';
  return d.toLocaleDateString('en-GB', { day:'2-digit', month:'short', year:'numeric' });
}
function fileViewUrl(f){
  return f.webViewLink || `https://drive.google.com/file/d/${f.id}/view`;
}

async function listFolder(folderId){
  if (!API_KEY) throw new Error('No API key is configured for this project.');
  const q = encodeURIComponent(`'${folderId}' in parents and trashed = false`);
  const fields = encodeURIComponent('files(id,name,mimeType,size,modifiedTime,webViewLink)');
  const url = `https://www.googleapis.com/drive/v3/files?q=${q}&key=${API_KEY}`
            + `&fields=${fields}&pageSize=1000&orderBy=folder,name`
            + `&supportsAllDrives=true&includeItemsFromAllDrives=true`;
  const res = await fetch(url);
  if (!res.ok){
    let msg = 'HTTP ' + res.status;
    try { const j = await res.json(); msg = j.error?.message || msg; } catch (_){}
    const err = new Error(msg); err.status = res.status; throw err;
  }
  const data = await res.json();
  return data.files || [];
}

/* ---------- selection + toolbar ---------- */
function selectFile(f){
  selected = f;
  body.querySelectorAll('.drive-item.is-selected').forEach(el => el.classList.remove('is-selected'));
  if (!f){ toolbar.hidden = true; return; }
  toolbar.hidden = false;
  $('drive-sel-name').textContent = f.name;
  const el = body.querySelector(`.drive-item[data-id="${cssEscape(f.id)}"]`);
  if (el) el.classList.add('is-selected');
}

async function onDelete(){
  if (!selected) return;
  const f = selected;
  const ok = await window.uiConfirm(`Delete "${f.name}" from Google Drive?\nThis cannot be undone.`,
    { type:'danger', title:'Delete file', confirmText:'Delete' });
  if (!ok) return;
  try {
    const res = await fetch(`https://www.googleapis.com/drive/v3/files/${f.id}?key=${API_KEY}&supportsAllDrives=true`,
      { method:'DELETE' });
    if (res.status === 204){
      current = current.filter(x => x.id !== f.id);
      selectFile(null);
      renderFiles(current);
      return;
    }
    let msg = 'HTTP ' + res.status;
    try { const j = await res.json(); msg = j.error?.message || msg; } catch (_){}
    throw new Error(msg);
  } catch (err) {
    console.error('[drive-preview] delete', err);
    window.uiAlert(
      'Deleting a Drive file needs Google sign-in (OAuth) — an API key alone can only read public files, not change them. The file was not deleted.\n\nDetails: ' + (err.message || 'unknown error'),
      { type:'danger', title:"Couldn't delete file" });
  }
}

/* ---------- rendering ---------- */
function renderCrumbs(){
  // root crumb is intentionally hidden; only show the trail once inside a sub-folder
  if (stack.length <= 1){ crumbs.hidden = true; crumbs.innerHTML = ''; return; }
  crumbs.hidden = false;
  crumbs.innerHTML = stack.map((s, i) =>
    `<button class="drive-crumb${i === stack.length - 1 ? ' is-current' : ''}" data-i="${i}">${escapeHtml(i === 0 ? 'Home' : s.name)}</button>`
    + (i < stack.length - 1 ? '<span class="drive-crumb__sep">/</span>' : '')
  ).join('');
  crumbs.querySelectorAll('.drive-crumb').forEach(b => b.onclick = () => {
    const i = +b.dataset.i;
    if (i < stack.length - 1){ stack = stack.slice(0, i + 1); openFolder(stack[i].id); }
  });
}

function skeleton(){
  body.innerHTML = `<div class="drive-loading">`
    + Array.from({ length: 6 }).map(() => `<div class="drive-skel"></div>`).join('')
    + `</div>`;
}

function stateMsg(title, text, detail){
  body.innerHTML = `<div class="drive-empty"><div class="drive-empty__ic">${I.arch}</div>
    <h4>${escapeHtml(title)}</h4><p>${escapeHtml(text)}</p>
    ${detail ? `<pre class="drive-empty__detail">${escapeHtml(detail)}</pre>` : ''}</div>`;
}

/* friendly fallback: in-app browsing not available yet → open the folder in Drive
   (the Continue button lives in the bottom bar) */
function stateRedirect(){
  body.innerHTML = `<div class="drive-empty">
    <div class="drive-empty__ic">${I.arch}</div>
    <h4>Opening drawings in Google Drive</h4>
    <p class="drive-empty__msg">Browsing these files inside MoonShot is still being set up. In the meantime, you can open the full drawings folder directly in Google Drive using the button below.</p>
  </div>`;
}

function renderFiles(files){
  if (!files.length){ stateMsg('Empty folder', 'There are no files in this folder.'); return; }
  const folders = files.filter(isFolder);
  const docs = files.filter(f => !isFolder(f));
  const ordered = [...folders, ...docs];
  current = ordered;

  body.innerHTML = `<div class="drive-list">` + ordered.map(f => {
    const ic = iconFor(f);
    const meta = isFolder(f) ? 'Folder'
      : [fmtSize(f.size), fmtDate(f.modifiedTime)].filter(Boolean).join(' · ');
    return `<button class="drive-item${selected && selected.id === f.id ? ' is-selected' : ''}" data-id="${escapeHtml(f.id)}">
        <span class="drive-item__ic drive-item__ic--${ic.cls}">${ic.svg}</span>
        <span class="drive-item__main">
          <span class="drive-item__name">${escapeHtml(f.name)}</span>
          <span class="drive-item__meta">${escapeHtml(meta)}</span>
        </span>
        <span class="drive-item__go">${isFolder(f) ? '' : I.open}</span>
      </button>`;
  }).join('') + `</div>`;

  body.querySelectorAll('.drive-item').forEach(el => {
    const f = ordered.find(x => x.id === el.dataset.id);
    el.onclick = () => {
      if (isFolder(f)){ stack.push({ id: f.id, name: f.name }); openFolder(f.id); }
      else selectFile(selected && selected.id === f.id ? null : f);
    };
    el.ondblclick = () => { if (!isFolder(f)) window.open(fileViewUrl(f), '_blank', 'noopener'); };
  });
}

async function openFolder(folderId){
  selectFile(null);
  renderCrumbs();
  skeleton();
  try {
    const files = await listFolder(folderId);
    renderFiles(files);
  } catch (err) {
    console.error('[drive-preview] listing failed:', err.status, err.message);
    stateRedirect();
  }
}

function escapeHtml(s){
  return String(s == null ? '' : s).replace(/[&<>"']/g, c =>
    ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[c]));
}
function cssEscape(s){ return String(s).replace(/["\\]/g, '\\$&'); }

/* ---------- public entry ---------- */
function openDrivePreview(driveUrl, outletName){
  $('drive-sub').textContent = outletName || 'Shared Drive folder';
  rootUrl = driveUrl || '';
  const id = extractId(driveUrl);
  stack = [{ id, name: 'Home' }];
  selectFile(null);
  overlay.classList.add('open');
  if (!id){
    crumbs.hidden = true;
    stateMsg('Link not recognised', 'This drawings link doesn’t look like a Google Drive folder. Please re-check the link saved for this outlet.', driveUrl || '');
    return;
  }
  openFolder(id);
}

window.openDrivePreview = openDrivePreview;
