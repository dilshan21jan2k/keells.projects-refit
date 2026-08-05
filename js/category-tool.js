/* MOONSHOT — Manage Categories tool.  window.openCategoryTool()
   Two modes: edit the universal work-type list, and edit the suppliers
   assigned to each work-type category (multiple suppliers per category).
   Persists the whole catalog to settings/catalog. */
import { getLive, saveCatalog } from './catalog.js';

const X = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M18 6 6 18M6 6l12 12"/></svg>';
const XS = '<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M18 6 6 18M6 6l12 12"/></svg>';
const CHECK = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><polyline points="22 4 12 14.01 9 11.01"/></svg>';
const BACK = '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m15 18-6-6 6-6"/></svg>';
const GRIP = '<svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor"><circle cx="9" cy="5" r="1.6"/><circle cx="15" cy="5" r="1.6"/><circle cx="9" cy="12" r="1.6"/><circle cx="15" cy="12" r="1.6"/><circle cx="9" cy="19" r="1.6"/><circle cx="15" cy="19" r="1.6"/></svg>';
const TYPE_IC = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 7V5a1 1 0 0 1 1-1h14a1 1 0 0 1 1 1v2"/><path d="M9 20h6"/><path d="M12 4v16"/></svg>';
const SUP_IC = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>';

const overlay = document.createElement('div');
overlay.className = 'modal-overlay';
overlay.innerHTML = `
  <div class="modal" style="max-width:720px;">
    <div class="modal__header">
      <div style="display:flex;align-items:center;gap:10px;">
        <button class="mc-back" id="mc-back" hidden>${BACK}</button>
        <div><h3 id="mc-title">Edit Work Type/Supplier</h3><p id="mc-sub">Edit work types and the suppliers assigned to each category.</p></div>
      </div>
      <button class="modal__close" id="mc-close">${X}</button>
    </div>
    <div class="modal__body" id="mc-body"></div>
    <div class="modal__footer" id="mc-footer" hidden>
      <button class="btn btn--ghost" id="mc-cancel" style="border-radius:999px;">Cancel</button>
      <button class="btn btn--primary" id="mc-save" style="border-radius:999px;">${CHECK} Save Changes</button>
    </div>
  </div>`;
document.body.appendChild(overlay);

const $ = id => document.getElementById(id);
const esc = s => String(s==null?'':s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
let work = null;   // working copy { workTypes:[names], suppliersByType:{} }
let mode = 'home';

function clone(c){ return JSON.parse(JSON.stringify(c)); }
// The work-type list (plain names). Adding/removing a work type is immediately
// reflected in the Update Suppliers screen. Supplier lists for removed work
// types are kept in memory (re-adding restores them) and pruned on save.
function wtTypes(){ return (work.workTypes || []).slice(); }
function close(){ overlay.classList.remove('open'); }
$('mc-close').onclick = close; $('mc-cancel').onclick = close;
overlay.onclick = e => { if (e.target === overlay) close(); };
$('mc-back').onclick = () => render('home');

function render(m){
  mode = m;
  $('mc-back').hidden = (m === 'home');
  $('mc-footer').hidden = (m === 'home');
  if (m === 'home') renderHome();
  else if (m === 'worktypes') renderWorkTypes();
  else renderSuppliers();
}

function renderHome(){
  $('mc-title').textContent = 'Edit Work Type/Supplier';
  $('mc-sub').textContent = 'Choose what you want to update.';
  $('mc-body').innerHTML = `
    <div class="mc-options">
      <button class="mc-option" id="mc-opt-types">
        <span class="mc-option__ic">${TYPE_IC}</span>
        <span class="mc-option__txt"><b>Update Work Types</b><small>Add or remove work-type categories (Furniture, Civil, Electrical…).</small></span>
      </button>
      <button class="mc-option" id="mc-opt-sups">
        <span class="mc-option__ic">${SUP_IC}</span>
        <span class="mc-option__txt"><b>Update Suppliers</b><small>Assign one or more suppliers to each work-type category.</small></span>
      </button>
    </div>`;
  $('mc-opt-types').onclick = () => render('worktypes');
  $('mc-opt-sups').onclick = () => render('suppliers');
}

function renderWorkTypes(){
  $('mc-title').textContent = 'Update Work Types';
  $('mc-sub').textContent = 'The universal work-type list used across the app.';
  const rows = work.workTypes.map((w,i) => `
    <div class="mc-row" draggable="true" data-i="${i}">
      <span class="mc-grip" title="Drag to reorder">${GRIP}</span>
      <span class="mc-row__name">${esc(w)}</span>
      <button class="mc-del" data-i="${i}" title="Remove">${XS}</button>
    </div>`).join('');
  $('mc-body').innerHTML = `
    <div class="mc-hint">Drag the handle to reorder. This order is used everywhere in the app.</div>
    <div class="mc-list">${rows || '<div class="mc-none">No work types yet.</div>'}</div>
    <div class="mc-add">
      <input type="text" id="mc-newtype" placeholder="New work type name (e.g. Flooring)">
      <button class="btn-add btn-add--pill" id="mc-addtype">+ Add Work Type</button>
    </div>`;
  $('mc-body').querySelectorAll('.mc-del').forEach(b => b.onclick = () => { work.workTypes.splice(Number(b.dataset.i),1); renderWorkTypes(); });
  // drag-to-reorder
  let dragFrom = null;
  $('mc-body').querySelectorAll('.mc-row').forEach(row => {
    row.addEventListener('dragstart', e => { dragFrom = Number(row.dataset.i); row.classList.add('mc-row--dragging'); e.dataTransfer.effectAllowed='move'; try{ e.dataTransfer.setData('text/plain',String(dragFrom)); }catch(_){} });
    row.addEventListener('dragend', () => { row.classList.remove('mc-row--dragging'); $('mc-body').querySelectorAll('.mc-row').forEach(r=>r.classList.remove('mc-row--over')); });
    row.addEventListener('dragover', e => { e.preventDefault(); e.dataTransfer.dropEffect='move'; });
    row.addEventListener('dragenter', e => { e.preventDefault(); if(Number(row.dataset.i)!==dragFrom) row.classList.add('mc-row--over'); });
    row.addEventListener('dragleave', () => row.classList.remove('mc-row--over'));
    row.addEventListener('drop', e => {
      e.preventDefault();
      const to = Number(row.dataset.i);
      if (dragFrom===null || dragFrom===to) return;
      const [moved] = work.workTypes.splice(dragFrom,1);
      work.workTypes.splice(to,0,moved);
      dragFrom = null;
      renderWorkTypes();
    });
  });
  const add = () => { const v=$('mc-newtype').value.trim(); if(!v) return; if(work.workTypes.some(w=>String(w).toLowerCase()===v.toLowerCase())) { $('mc-newtype').value=''; return; } work.workTypes.push(v); renderWorkTypes(); $('mc-newtype').focus(); };
  $('mc-addtype').onclick = add;
  $('mc-newtype').addEventListener('keydown', e => { if(e.key==='Enter'){ e.preventDefault(); add(); } });
}

function renderSuppliers(){
  $('mc-title').textContent = 'Update Suppliers';
  $('mc-sub').textContent = 'Add one or more suppliers to each work type.';
  const types = wtTypes();
  const blocks = types.map(g => {
    const list = work.suppliersByType[g] || [];
    const chips = list.length
      ? list.map((s,i)=>`<span class="mc-chip">${esc(s)}<button class="mc-chip__x" data-g="${esc(g)}" data-i="${i}">${XS}</button></span>`).join('')
      : `<span class="mc-chip-empty">No suppliers yet</span>`;
    return `<div class="mc-suprow">
        <div class="mc-suprow__head"><span class="mc-suprow__cat">${esc(g)}</span></div>
        <div class="mc-chips">${chips}</div>
        <div class="mc-add mc-add--inline">
          <input type="text" class="mc-newsup" data-g="${esc(g)}" placeholder="Add supplier to ${esc(g)}…">
          <button class="btn-add btn-add--pill mc-addsup" data-g="${esc(g)}">+ Add</button>
        </div>
      </div>`;
  }).join('');
  $('mc-body').innerHTML = `<div class="mc-suptable">${blocks || '<div class="mc-none">Add a work type first.</div>'}</div>`;
  $('mc-body').querySelectorAll('.mc-chip__x').forEach(b => b.onclick = () => { const g=b.dataset.g; work.suppliersByType[g].splice(Number(b.dataset.i),1); renderSuppliers(); });
  const addTo = g => { const inp=$('mc-body').querySelector(`.mc-newsup[data-g="${cssq(g)}"]`); const v=inp.value.trim(); if(!v) return; if(!work.suppliersByType[g]) work.suppliersByType[g]=[]; if(work.suppliersByType[g].some(s=>s.toLowerCase()===v.toLowerCase())){ inp.value=''; return; } work.suppliersByType[g].push(v); renderSuppliers(); const ni=$('mc-body').querySelector(`.mc-newsup[data-g="${cssq(g)}"]`); if(ni) ni.focus(); };
  $('mc-body').querySelectorAll('.mc-addsup').forEach(b => b.onclick = () => addTo(b.dataset.g));
  $('mc-body').querySelectorAll('.mc-newsup').forEach(inp => inp.addEventListener('keydown', e => { if(e.key==='Enter'){ e.preventDefault(); addTo(inp.dataset.g); } }));
}
function cssq(s){ return String(s).replace(/["\\]/g,'\\$&'); }

$('mc-save').onclick = async () => {
  // prune supplier lists that no longer belong to any work type
  const valid = new Set(wtTypes());
  const cleaned = {};
  Object.keys(work.suppliersByType||{}).forEach(g => { if (valid.has(g)) cleaned[g] = work.suppliersByType[g]; });
  const out = { workTypes: work.workTypes, suppliersByType: cleaned };
  const btn=$('mc-save'); btn.disabled=true; btn.style.opacity=.6;
  window.showBusy && window.showBusy('Saving work types…');
  try { await saveCatalog(out); close(); }
  catch(err){ console.error(err); (window.uiAlert?window.uiAlert:alert)('Save failed: '+err.message, { type:'danger', title:'Save failed' }); }
  finally { btn.disabled=false; btn.style.opacity=1; window.hideBusy && window.hideBusy(); }
};

function open(){ work = clone(getLive()); if(!work.suppliersByType) work.suppliersByType={}; render('home'); overlay.classList.add('open'); }
window.openCategoryTool = open;
