/* ============================================================
   MOONSHOT — Supplier Management
     • By Outlet   — matrix (light header, row → outlet popup)
     • By Supplier — compact cards (card → supplier popup)
     • By Work Type— coverage of the catalog pool vs. what's in use
   Driven by the live catalog; deleted items disappear.
   ============================================================ */
import { listenOutlets, listenSupplierMeta, saveSupplierMeta } from './db.js';
import { catalogGroups, groupOf, allSuppliers, trancheList } from './constants.js';
import { getLive, onCatalog } from './catalog.js';
import { outletColor, customSelect, fitAll } from './ui.js';
import './outlet-form.js';
import './category-tool.js';

const $ = id => document.getElementById(id);
const esc = s => String(s==null?'':s).replace(/[&<>"]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const MONTHS=['January','February','March','April','May','June','July','August','September','October','November','December'];
function fmtD(v){ if(!v) return ''; const d=new Date(v); return isNaN(d)?String(v):d.toLocaleDateString('en-GB',{day:'2-digit',month:'short',year:'numeric'}); }
function exportStamp(){ const d=new Date(); return `Exported on ${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()} ${String(d.getHours()).padStart(2,'0')}:${String(d.getMinutes()).padStart(2,'0')}`; }

const X_IC     = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M18 6 6 18M6 6l12 12"/></svg>';
const PRINT_IC = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="6 9 6 2 18 2 18 9"/><path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><rect x="6" y="14" width="12" height="8"/></svg>';
const SAVE_IC  = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z"/><polyline points="17 21 17 13 7 13 7 21"/><polyline points="7 3 7 8 15 8"/></svg>';
const IC_PERSON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>';
const IC_PHONE  = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z"/></svg>';
const IC_MAIL   = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="4" width="20" height="16" rx="2"/><path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7"/></svg>';
const IC_PIN    = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z"/><circle cx="12" cy="10" r="3"/></svg>';

/* ---- state ---- */
let outlets = [], cat = getLive(), meta = {};
let tab = 'outlet';
let search = '';
let sortMode = 'start';
let sortReverse = false;
let trancheFilter = 0;
let trancheSel = null;

const SORTS = {
  outlet:   [['start','Project Start Date'], ['az','A – Z']],
  supplier: [['az','A – Z'], ['workload','Workload']],
  worktype: [['az','A – Z']],
};
const SORT_DEFAULT = { outlet:'start', supplier:'az', worktype:'az' };
const SEARCH_PH = { outlet:'Search outlets…', supplier:'Search suppliers…', worktype:'Search work types…' };

/* indexes */
let groups = [], byOutletGroup = {}, bySupplier = {}, supplierGroups = {}, usedSuppliers = [];

function rebuildIndexes(){
  cat = getLive();
  const catGroups = catalogGroups(cat);
  const groupSet = new Set(catGroups);
  const supplierSet = new Set(allSuppliers(cat));
  byOutletGroup = {}; bySupplier = {}; supplierGroups = {};

  const add = (o, wt, sups, kind, date) => {
    const g = groupOf(wt || '', cat);
    if (!groupSet.has(g)) return;
    byOutletGroup[o.id] = byOutletGroup[o.id] || {};
    const cell = byOutletGroup[o.id][g] = byOutletGroup[o.id][g] || new Map();
    (sups||[]).filter(Boolean).forEach(s => {
      if (!supplierSet.has(s)) return;
      const rec = cell.get(s) || { workTypes:new Set(), dates:[] };
      if (wt) rec.workTypes.add(wt);
      if (date) rec.dates.push({ workType:wt, date });
      cell.set(s, rec);
      (bySupplier[s] = bySupplier[s] || []).push({ outletId:o.id, outletName:o.name||'(unnamed)', tranche:o.tranche, group:g, workType:wt||'', expectedDate:date||'', kind });
      (supplierGroups[s] = supplierGroups[s] || new Set()).add(g);
    });
  };

  outlets.forEach(o => {
    (o.fabrication||[]).forEach(f => add(o, f.category, Array.isArray(f.suppliers)?f.suppliers:(f.supplier?[f.supplier]:[]), 'fab', f.expectedDate));
    (o.otherSuppliers||[]).forEach(s => add(o, s.type, Array.isArray(s.suppliers)?s.suppliers:(s.supplier?[s.supplier]:[]), 'other', ''));
  });
  Object.keys(cat.suppliersByType||{}).forEach(g => { if (groupSet.has(g)) (cat.suppliersByType[g]||[]).forEach(s => { (supplierGroups[s]=supplierGroups[s]||new Set()).add(g); }); });

  groups = catGroups;
  usedSuppliers = Object.keys(bySupplier).sort((a,b)=>a.localeCompare(b));
}

/* ---- matchers ---- */
function matchTranche(o){ return !trancheFilter || Number(o.tranche)===trancheFilter; }
function supplierInTranche(s){ if(!trancheFilter) return true; return (bySupplier[s]||[]).some(e=>Number(e.tranche)===trancheFilter); }
function matchOutlet(o){
  if (!search) return true;
  const q = search.toLowerCase();
  if ((o.name||'').toLowerCase().includes(q)) return true;
  const gm = byOutletGroup[o.id]||{};
  return Object.values(gm).some(m => [...m.keys()].some(s => s.toLowerCase().includes(q)));
}
function matchSupplier(s){
  if (!search) return true;
  const q = search.toLowerCase();
  return s.toLowerCase().includes(q) || (bySupplier[s]||[]).some(e => e.outletName.toLowerCase().includes(q));
}
function matchGroup(g){
  if (!search) return true;
  const q = search.toLowerCase();
  return g.toLowerCase().includes(q) || ((cat.suppliersByType||{})[g]||[]).some(s => s.toLowerCase().includes(q));
}

/* ---- sorters ---- */
function byStart(list){ const nm=o=>(o.name||'').toLowerCase(); const sd=o=>((o.rsm&&o.rsm.startDate)||'9999-99-99'); return list.slice().sort((x,y)=> sd(x).localeCompare(sd(y)) || nm(x).localeCompare(nm(y))); }
function sortOutlets(list){
  const nm=o=>(o.name||'').toLowerCase();
  const a = (sortMode==='start') ? byStart(list) : list.slice().sort((x,y)=> nm(x).localeCompare(nm(y)));
  if (sortReverse) a.reverse();
  return a;
}
function sortSuppliers(list){
  const load=s=>(bySupplier[s]||[]).length;
  const a=list.slice();
  if (sortMode==='workload') a.sort((x,y)=> load(y)-load(x) || x.localeCompare(y));
  else a.sort((x,y)=> x.localeCompare(y));
  if (sortReverse) a.reverse();
  return a;
}
function sortGroups(list){ const a=list.slice(); a.sort((x,y)=> x.localeCompare(y)); if (sortReverse) a.reverse(); return a; }

function emptyBlock(h,p){ return `<div class="placeholder"><div class="placeholder__icon">${window.icon?window.icon('truck',34):''}</div><h3>${esc(h)}</h3><p>${esc(p)}</p></div>`; }

/* work-type list for one outlet (each fabrication/other entry, catalog-filtered) */
function outletWorkTypesFor(id){
  const o = outlets.find(x=>x.id===id); if(!o) return [];
  const groupSet = new Set(catalogGroups(cat));
  const supSet = new Set(allSuppliers(cat));
  const out = [];
  const push = (wt, sups, date) => {
    const g = groupOf(wt||'', cat);
    if (!groupSet.has(g)) return;
    const valid = (sups||[]).filter(s=>s && supSet.has(s));
    if (!valid.length) return;
    out.push({ workType: wt || g, suppliers: valid, date: date||'' });
  };
  (o.fabrication||[]).forEach(f => push(f.category, Array.isArray(f.suppliers)?f.suppliers:(f.supplier?[f.supplier]:[]), f.expectedDate));
  (o.otherSuppliers||[]).forEach(s => push(s.type, Array.isArray(s.suppliers)?s.suppliers:(s.supplier?[s.supplier]:[]), ''));
  return out;
}

/* ============ View 1 — BY OUTLET MATRIX ============ */
function renderOutletMatrix(){
  const host = $('sup-outlet');
  if (!outlets.length){ host.innerHTML = emptyBlock('No outlets yet','Add outlets to see their suppliers here.'); return; }
  if (!groups.length){ host.innerHTML = emptyBlock('No work-type groups','Use Manage Catalog to set up work types and suppliers.'); return; }
  const rows = sortOutlets(outlets.filter(o=>matchTranche(o) && matchOutlet(o)));

  const colgroup = `<colgroup><col class="supx-col-outlet">${groups.map(()=>`<col>`).join('')}</colgroup>`;
  const head = `<th class="supx-corner">Outlet</th>` + groups.map(g=>`<th><span class="supx-th" data-full="${esc(g)}">${esc(g)}</span></th>`).join('');
  const body = rows.map(o => {
    const oc = outletColor(o.id);
    const cells = groups.map(g => {
      const m = (byOutletGroup[o.id]||{})[g];
      if (!m || !m.size) return `<td class="supx-cell supx-cell--empty"><div class="supx-cellin"></div></td>`;
      /* a plain space (not \u00a0) so the list can wrap AFTER a comma — a
         non-breaking space made the whole list one unbreakable run */
      const names = [...m.keys()].map(s=>`<span class="supx-sname">${esc(s)}</span>`).join('<span class="supx-sep">,</span> ');
      const full  = [...m.keys()].join(', ');
      /* Fixed row height: a long supplier list wraps at the commas (never inside a
         name) and shrinks to fit — the cell itself never grows. */
      return `<td class="supx-cell"><div class="supx-cellin" data-full="${esc(full)}"><span class="supx-cellrun">${names}</span></div></td>`;
    }).join('');
    return `<tr class="supx-row" data-o="${esc(o.id)}"><th class="supx-rowhead"><span class="supx-outlet" data-full="${esc(o.name||'')}" style="background:${oc.bg};color:${oc.fg}">${esc(o.name||'(unnamed)')}</span></th>${cells}</tr>`;
  }).join('');

  host.innerHTML = `<table class="supx-matrix"><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table>`.replace('<thead>', colgroup+'<thead>');
  host.querySelectorAll('tr.supx-row').forEach(tr => tr.onclick = () => openOutletPopup(tr.dataset.o));
  /* keep every row the same height and every column the same width: shrink the
     text rather than letting a long supplier list stretch the cell */
  fitAll(host, '.supx-cellin', 11, 6);
  wireTips(host);
}

/* immediate grey tooltip (timeline style) for truncated header + outlet cells */
function wireTips(scope){
  const tip = $('sup-tip'); if(!tip) return;
  scope.querySelectorAll('[data-full]').forEach(el => {
    el.onmouseenter = () => { if (el.scrollWidth <= el.clientWidth + 1) return; tip.textContent = el.dataset.full; tip.style.display='block'; };
    el.onmousemove = e => { tip.style.top=(e.clientY+16)+'px'; const w=tip.offsetWidth; tip.style.left=(e.clientX+w+24>window.innerWidth?e.clientX-w-14:e.clientX+14)+'px'; };
    el.onmouseleave = () => { tip.style.display='none'; };
  });
}

/* ---- outlet popup ---- */
function openOutletPopup(id){
  const o = outlets.find(x=>x.id===id); if(!o) return;
  const data = outletWorkTypesFor(id);
  const oc = outletColor(id);
  const body = data.length ? `<div class="supx-op">${data.map(r=>`
      <div class="supx-op__row">
        <span class="supx-op__wt">${esc(r.workType)}</span>
        <span class="supx-op__sv">${r.suppliers.map(esc).join(', ')}</span>
      </div>`).join('')}</div>`
    : `<div class="supx-eng-empty">No suppliers assigned to this outlet yet.</div>`;

  showModal(
    `<span class="supx-op__title"><span class="supx-op__pill" style="background:${oc.bg};color:${oc.fg}">${esc(o.name||'(unnamed)')}</span> Suppliers &amp; work types</span>`,
    `Tranche ${esc(o.tranche||'-')} · ${data.length} work type${data.length!==1?'s':''} assigned`,
    body,
    [ { label:'Open Outlet', cls:'btn--primary', act:()=>{ closeModal(); window.openOutletForm && window.openOutletForm(id); } },
      { label:'Cancel', cls:'btn--ghost', act:closeModal } ],
    [ { icon:SAVE_IC, title:'Save as PDF (A4 Portrait)', act:()=>outputOutletPDF(id,'save') },
      { icon:PRINT_IC, title:'Print (A4 Portrait)', act:()=>outputOutletPDF(id,'print') } ]
  );
}

/* ============ View 2 — BY SUPPLIER CARDS ============ */
function renderSupplierDir(){
  const host = $('sup-supplier');
  let list = sortSuppliers([...new Set([...allSuppliers(cat), ...usedSuppliers])].filter(s=>supplierInTranche(s) && matchSupplier(s)));
  if (!list.length){ host.innerHTML = emptyBlock('No suppliers','Add suppliers via Manage Catalog.'); return; }

  host.innerHTML = `<div class="supx-cards">` + list.map(s => {
    const gs = supplierGroups[s] ? [...supplierGroups[s]] : [];
    const n = (bySupplier[s]||[]).length;
    const m = meta[s] || {};
    const line = (ic,val,cls)=> `<div class="supx-cc__row"><span class="supx-cc__ic">${ic}</span><span class="supx-cc__v ${cls||''}">${esc(val)}</span></div>`;
    const contact = (m.contact||m.phone||m.email)
      ? [ m.contact?line(IC_PERSON,m.contact):'', m.phone?line(IC_PHONE,m.phone,'supx-cc__muted'):'', m.email?line(IC_MAIL,m.email,'supx-cc__muted'):'' ].join('')
      : `<div class="supx-cc__row supx-cc__none">No contact details yet</div>`;
    return `<div class="supx-card" data-s="${esc(s)}">
      <div class="supx-card__top">
        <div class="supx-card__name">${esc(s)}</div>
        <span class="supx-engpill">${n} Engagement${n!==1?'s':''}</span>
      </div>
      <div class="supx-card__groups">${gs.map(g=>`<span class="supx-gtag">${esc(g)}</span>`).join('')||'<span class="supx-gtag supx-gtag--none">no work type</span>'}</div>
      <div class="supx-card__contact">${contact}</div>
    </div>`;
  }).join('') + `</div>`;

  host.querySelectorAll('.supx-card').forEach(c => c.onclick = () => openSupplierPopup(c.dataset.s));
}

/* supplier popup: contact + engagements (+ notes box) */
function openSupplierPopup(s){
  const gs = supplierGroups[s] ? [...supplierGroups[s]] : [];
  const engs = bySupplier[s]||[];
  const m = meta[s]||{};
  const cc = (ic,label,val)=> `<div class="supx-sc__c"><span class="supx-sc__ic">${ic}</span><span class="supx-sc__lbl">${label}</span><span class="supx-sc__val">${esc(val)}</span></div>`;
  const contact = [ m.contact&&cc(IC_PERSON,'Contact',m.contact), m.phone&&cc(IC_PHONE,'Phone',m.phone),
                    m.email&&cc(IC_MAIL,'Email',m.email), m.address&&cc(IC_PIN,'Address',m.address) ].filter(Boolean).join('')
                    || '<div class="supx-cc__none">No contact details yet.</div>';
  const noteBox = m.note ? `<div class="supx-note"><span class="supx-note__l">Note</span>${esc(m.note)}</div>` : '';
  const engList = engs.length ? engs.slice().sort((a,b)=>a.outletName.localeCompare(b.outletName)).map(e=>{
    const oc=outletColor(e.outletId);
    return `<button class="supx-eng" data-o="${esc(e.outletId)}"><span class="supx-eng__o" style="background:${oc.bg};color:${oc.fg}">${esc(e.outletName)}</span><span class="supx-eng__wt">${esc(e.workType||e.group)}</span>${e.expectedDate?`<span class="supx-eng__date">${fmtD(e.expectedDate)}</span>`:''}</button>`;
  }).join('') : '<div class="supx-eng-empty">Not assigned to any outlet yet.</div>';
  showModal(esc(s), `${gs.join(', ')||'No work type'} <span class="supx-engpill supx-engpill--sm">${engs.length} Engagement${engs.length!==1?'s':''}</span>`, `
    <div class="supx-sc">${contact}</div>
    ${noteBox}
    <div class="supx-sc__englabel">Engagements</div>
    <div class="supx-card__engs">${engList}</div>`, [
      { label:'Edit Info', cls:'btn--primary', act:()=>{ closeModal(); openContactModal(s); } },
      { label:'Cancel', cls:'btn--ghost', act:closeModal },
  ]);
  $('supm-body').querySelectorAll('.supx-eng').forEach(b=>b.onclick=()=>{ closeModal(); window.openOutletForm && window.openOutletForm(b.dataset.o); });
}

/* contact editor */
let contactName = '';
function openContactModal(s){
  contactName = s;
  const m = meta[s] || {};
  showModal(`Edit contact · ${esc(s)}`, 'Stored separately from the work-type catalog.', `
    <div class="form-grid" style="grid-template-columns:1fr 1fr;gap:14px;">
      <div class="field"><label>Contact person</label><input id="ct-contact" type="text" value="${esc(m.contact||'')}"></div>
      <div class="field"><label>Phone</label><input id="ct-phone" type="text" value="${esc(m.phone||'')}"></div>
      <div class="field"><label>Email</label><input id="ct-email" type="text" value="${esc(m.email||'')}"></div>
      <div class="field"><label>Address</label><input id="ct-address" type="text" value="${esc(m.address||'')}"></div>
      <div class="field" style="grid-column:1/-1;"><label>Note</label><textarea id="ct-note">${esc(m.note||'')}</textarea></div>
    </div>`, [
      { label:'Cancel', cls:'btn--ghost', act:closeModal },
      { label:'Save Info', cls:'btn--primary', act:saveContact },
  ]);
}
async function saveContact(){
  const entry = { contact:$('ct-contact').value.trim(), phone:$('ct-phone').value.trim(),
    email:$('ct-email').value.trim(), address:$('ct-address').value.trim(), note:$('ct-note').value.trim() };
  const next = { ...meta, [contactName]: entry };
  window.showBusy && window.showBusy('Saving contact…');
  try { await saveSupplierMeta(next); closeModal(); }
  catch(e){ console.error('[suppliers] contact', e); window.uiAlert && window.uiAlert('Could not save: '+e.message,{type:'danger',title:'Save failed'}); }
  finally { window.hideBusy && window.hideBusy(); }
}

/* ============ View 3 — BY WORK TYPE COVERAGE ============ */
function renderWorkTypeCoverage(){
  const host = $('sup-worktype');
  if (!groups.length){ host.innerHTML = emptyBlock('No work-type groups','Use Manage Catalog to set them up.'); return; }
  const list = sortGroups(groups.filter(matchGroup));

  host.innerHTML = `<div class="supx-wtgrid">` + list.map(g => {
    const pool = (cat.suppliersByType||{})[g] || [];
    const usage = {};
    outlets.forEach(o => { const m=(byOutletGroup[o.id]||{})[g]; if(m) m.forEach((rec,s)=>{ (usage[s]=usage[s]||new Set()).add(o.name||'(unnamed)'); }); });
    const usedCount = pool.filter(s=>usage[s]).length;
    const poolChips = pool.length ? pool.map(s=>{
      const outletsUsing = usage[s] ? [...usage[s]] : [];
      const used = outletsUsing.length>0;
      const at = used ? `<span class="supx-usedat">${outletsUsing.map(esc).join(', ')}</span>` : '';
      return `<div class="supx-poolrow"><span class="supx-chip${used?' supx-chip--used':''}" data-s="${esc(s)}">${esc(s)}</span>${at}</div>`;
    }).join('') : '<div class="supx-eng-empty">No suppliers in the catalog pool.</div>';
    return `<div class="supx-wtcard">
      <div class="supx-wtcard__head"><span title="${esc(g)}">${esc(g)}</span><span class="supx-wtcard__count">${usedCount}/${pool.length}</span></div>
      <div class="supx-wtcard__body">${poolChips}</div>
    </div>`;
  }).join('') + `</div>`;
  host.querySelectorAll('.supx-chip[data-s]').forEach(c => c.onclick = () => openSupplierPopup(c.dataset.s));
}

/* ============ modal (shared) ============ */
let supm=null;
function ensureModal(){
  if (supm) return;
  supm = document.createElement('div'); supm.className='modal-overlay supx-modal';
  supm.innerHTML = `<div class="modal"><div class="modal__header"><div><h3 id="supm-title"></h3><p id="supm-sub"></p></div>
    <div class="supx-modal__hb"><span id="supm-headbtns"></span>
      <button class="modal__close" id="supm-close">${X_IC}</button></div></div>
    <div class="modal__body" id="supm-body"></div><div class="modal__footer" id="supm-foot"></div></div>`;
  document.body.appendChild(supm);
  $('supm-close').onclick = closeModal;
  supm.onclick = e => { if (e.target===supm) closeModal(); };
}
function showModal(title, sub, bodyHtml, actions, headerBtns){
  ensureModal();
  $('supm-title').innerHTML = title; $('supm-sub').innerHTML = sub||'';
  $('supm-body').innerHTML = bodyHtml;
  const hb = $('supm-headbtns'); hb.innerHTML='';
  (headerBtns||[]).forEach(h => { const b=document.createElement('button'); b.className='cal-pop__print'; b.title=h.title||''; b.innerHTML=h.icon; b.onclick=h.act; hb.appendChild(b); });
  $('supm-foot').innerHTML='';
  (actions||[]).forEach(a => { const b=document.createElement('button'); b.className='btn '+(a.cls||'btn--ghost'); b.textContent=a.label; b.onclick=a.act; $('supm-foot').appendChild(b); });
  supm.classList.add('open');
}
function closeModal(){ if (supm) supm.classList.remove('open'); }

/* ============ PDF ============ */
let _pdfP=null;
function loadJsPDF(){
  if (window.jspdf && window.jspdf.jsPDF) return Promise.resolve(window.jspdf.jsPDF);
  if (!_pdfP) _pdfP = new Promise((res,rej)=>{ const s=document.createElement('script'); s.src='https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js'; s.onload=()=>res(window.jspdf.jsPDF); s.onerror=()=>rej(new Error('pdf lib')); document.head.appendChild(s); });
  return _pdfP;
}
function pdfFail(kind){ (window.uiAlert||alert)(kind==='build'?'Could not build the PDF.':'Could not load the PDF library (needs an internet connection).', {type:kind==='build'?'danger':'warn', title:'Export'}); }
function pdfHeadA(doc,title,M){
  doc.setFont('helvetica','bold'); doc.setFontSize(14); doc.setTextColor(9,82,63); doc.text(title, M, 14);
  doc.setFont('helvetica','normal'); doc.setFontSize(8.5); doc.setTextColor(120,130,124); doc.text(exportStamp(), M, 19);
  return 24;
}
function fitSize(doc, text, maxW, base, min){ let s=base; doc.setFontSize(s); while(s>min && doc.getTextWidth(text)>maxW){ s-=0.3; doc.setFontSize(s); } return s; }

/* --- outlet popup PDF (A4 portrait) --- */
async function buildOutletDoc(id){
  const jsPDF = await loadJsPDF();
  const o = outlets.find(x=>x.id===id);
  const doc = new jsPDF({unit:'mm',format:'a4',orientation:'portrait'});
  const PW=210, M=14, RW=PW-2*M;
  doc.setFont('helvetica','bold'); doc.setFontSize(15); doc.setTextColor(20,40,32); doc.text(`${o?o.name:'Outlet'} - Suppliers & Work Types`, M, 16);
  doc.setFont('helvetica','normal'); doc.setFontSize(9); doc.setTextColor(120,130,124); doc.text(exportStamp(), M, 21.5);
  let y=26; doc.setDrawColor(220,226,222); doc.setLineWidth(0.3); doc.line(M,y,PW-M,y); y+=6;
  const data=outletWorkTypesFor(id);
  const ensure=h=>{ if(y+h>297-M){ doc.addPage(); y=M+4; } };
  if(!data.length){ doc.setFont('helvetica','italic'); doc.setFontSize(10); doc.setTextColor(150,158,154); doc.text('No suppliers assigned to this outlet yet.', M, y); }
  const LBL=56;
  data.forEach((r,idx)=>{
    const sv=doc.splitTextToSize(r.suppliers.join(', '), RW-LBL);
    const wt=doc.splitTextToSize(r.workType, LBL-4);
    const rh=Math.max(sv.length, wt.length)*4.6+3; ensure(rh+3);
    doc.setFont('helvetica','bold'); doc.setFontSize(9.5); doc.setTextColor(9,82,63); doc.text(wt, M, y+4);
    doc.setFont('helvetica','normal'); doc.setFontSize(9.5); doc.setTextColor(40,50,45); doc.text(sv, M+LBL, y+4);
    y+=rh;
    if (idx<data.length-1){ doc.setDrawColor(228,232,229); doc.setLineWidth(0.25); doc.line(M,y,PW-M,y); y+=3; }
  });
  const fileSafe=(o?o.name:'Outlet').replace(/[\\/:*?"<>|,]/g,'').trim();
  return { doc, filename:`${fileSafe} - Suppliers & Work Types.pdf` };
}
async function outputOutletPDF(id, mode){
  let built; try{ built=await buildOutletDoc(id); }catch(e){ console.error(e); pdfFail(); return; }
  const { doc, filename } = built;
  if (mode==='save'){ doc.save(filename); return; }
  try {
    doc.autoPrint(); const url=doc.output('bloburl');
    let ifr=document.getElementById('pdf-print-frame'); if(ifr) ifr.remove();
    ifr=document.createElement('iframe'); ifr.id='pdf-print-frame'; ifr.style.cssText='position:fixed;right:0;bottom:0;width:0;height:0;border:0;';
    ifr.src=url; document.body.appendChild(ifr);
    ifr.onload=()=>setTimeout(()=>{ try{ ifr.contentWindow.focus(); ifr.contentWindow.print(); }catch(e){ window.open(url,'_blank'); } },250);
  } catch(e){ console.error(e); window.open(doc.output('bloburl'),'_blank'); }
}

/* --- view export button (outlet / supplier only) --- */
function exportPDF(){ if (tab==='outlet') exportOutletPDF(); else if (tab==='supplier') exportSupplierPDF(); }

async function exportOutletPDF(){
  let jsPDF; try{ jsPDF=await loadJsPDF(); }catch(e){ pdfFail(); return; }
  try{
    const doc=new jsPDF({unit:'mm',format:'a3',orientation:'landscape'});
    const PW=420,PH=297,M=12, tableW=PW-2*M, outW=48, nG=Math.max(1,groups.length), gW=(tableW-outW)/nG, R=2.6, HH=9, ROW_H=7.2;
    const colX = i => M+outW+i*gW;
    const title=()=>{ doc.setFont('helvetica','bold'); doc.setFontSize(14); doc.setTextColor(9,82,63); doc.text('Supplier Assignments by Outlet', M, 14); doc.setFont('helvetica','normal'); doc.setFontSize(8.5); doc.setTextColor(120,130,124); doc.text(exportStamp(), M, 19); };
    /* ordered items (+ tranche breaks when All Tranches + start sort) */
    let items=[]; const useBreaks=(trancheFilter===0 && sortMode==='start');
    if (useBreaks){ let ts=trancheList(outlets); if(sortReverse) ts=ts.slice().reverse();
      ts.forEach(t=>{ let rws=byStart(outlets.filter(o=>Number(o.tranche)===t && matchOutlet(o))); if(sortReverse) rws.reverse(); if(!rws.length) return; items.push({br:'Tranche '+t}); rws.forEach(o=>items.push({o})); }); }
    else { sortOutlets(outlets.filter(o=>matchTranche(o)&&matchOutlet(o))).forEach(o=>items.push({o})); }

    let pageTop, y;
    const cText=(txt,cx,cw,yy)=>{ const t=doc.splitTextToSize(txt,cw-3)[0]||''; doc.text(t, cx+cw/2, yy+HH/2+1.5, {align:'center'}); };
    const drawHeader=(yy)=>{ doc.setFillColor(238,241,239); doc.roundedRect(M,yy,tableW,HH,R,R,'F'); doc.rect(M,yy+HH-R,tableW,R,'F');
      doc.setFont('helvetica','bold'); doc.setFontSize(8.5); doc.setTextColor(70,80,74); cText('Outlet',M,outW,yy); groups.forEach((g,i)=>cText(g,colX(i),gW,yy)); return yy+HH; };
    const openPage=()=>{ pageTop=y; y=drawHeader(y); doc.setFontSize(8); };
    const closePage=(bottom)=>{ doc.setDrawColor(228,232,229); doc.setLineWidth(0.2); doc.line(M+outW,pageTop,M+outW,bottom); for(let i=1;i<nG;i++){ const x=colX(i); doc.line(x,pageTop,x,bottom); } doc.setDrawColor(206,213,208); doc.setLineWidth(0.4); doc.roundedRect(M,pageTop,tableW,bottom-pageTop,R,R,'S'); };
    title(); y=24; openPage();
    const ensure=h=>{ if(y+h>PH-M){ closePage(y); doc.addPage(); title(); y=24; openPage(); } };
    items.forEach(it=>{
      if (it.br){ ensure(6.5); doc.setFillColor(9,82,63); doc.rect(M,y,tableW,6,'F'); doc.setFont('helvetica','bold'); doc.setFontSize(8.5); doc.setTextColor(255,255,255); doc.text(it.br, M+3, y+4.1); y+=6; doc.setFontSize(8); return; }
      const o=it.o, gm=byOutletGroup[o.id]||{};
      const cells=groups.map(g=>{ const m=gm[g]; if(!m||!m.size) return {n:0}; const arr=[...m.keys()]; return {arr, txt:arr.join(', ')}; });
      /* CONSTANT row height — never content-driven. A long supplier list is
         shrunk to fit its (constant-width) cell instead of wrapping onto extra
         lines, so the exported grid matches the fixed on-screen geometry. */
      const rowH = ROW_H;
      ensure(rowH);
      doc.setDrawColor(232,236,233); doc.setLineWidth(0.2); doc.line(M, y+rowH, M+tableW, y+rowH);
      doc.setFont('helvetica','bold'); doc.setTextColor(24,34,30); fitSize(doc, o.name||'(unnamed)', outW-4, 8, 4); doc.text(o.name||'(unnamed)', M+outW/2, y+rowH/2+1.4, {align:'center'}); doc.setFontSize(8);
      doc.setFont('helvetica','normal'); doc.setTextColor(44,52,48);
      groups.forEach((g,i)=>{ const c=cells[i]; if(!c.arr) return; const cx=colX(i);
        fitSize(doc, c.txt, gW-3, 8, 4);
        doc.text(c.txt, cx+2, y+rowH/2+1.4);
        doc.setFontSize(8);
      });
      y+=rowH;
    });
    closePage(y);
    doc.save('MoonShot-Suppliers-by-Outlet.pdf');
  }catch(e){ console.error(e); pdfFail('build'); }
}

async function exportSupplierPDF(){
  let jsPDF; try{ jsPDF=await loadJsPDF(); }catch(e){ pdfFail(); return; }
  try{
    const doc=new jsPDF({unit:'mm',format:'a3',orientation:'portrait'});
    const PW=297,PH=420,M=12; let y=pdfHeadA(doc,'Supplier Directory',M);
    const list=sortSuppliers([...new Set([...allSuppliers(cat), ...usedSuppliers])].filter(s=>supplierInTranche(s) && matchSupplier(s)));
    const inner=PW-2*M;
    const cols=[['Supplier',44],['Work type(s)',40],['Contact',30],['Phone',26],['Email',42],['Engagements',inner-44-40-30-26-42]];
    const drawHeader=(yy)=>{ doc.setFillColor(238,241,239); doc.roundedRect(M,yy,inner,8,2.4,2.4,'F'); doc.rect(M,yy+8-2.4,inner,2.4,'F'); doc.setFont('helvetica','bold'); doc.setFontSize(8.5); doc.setTextColor(70,80,74); let x=M; cols.forEach(c=>{ doc.text(c[0], x+2, yy+5.4); x+=c[1]; }); return yy+8; };
    let pageTop=y; y=drawHeader(y);
    const closeP=(bottom)=>{ doc.setDrawColor(228,232,229); doc.setLineWidth(0.2); let x=M; cols.forEach((c,i)=>{ if(i>0) doc.line(x,pageTop,x,bottom); x+=c[1]; }); doc.setDrawColor(206,213,208); doc.setLineWidth(0.4); doc.roundedRect(M,pageTop,inner,bottom-pageTop,2.6,2.6,'S'); };
    list.forEach(s=>{
      const engs=bySupplier[s]||[], m=meta[s]||{}, gs=supplierGroups[s]?[...supplierGroups[s]]:[];
      const distinctG=new Set(engs.map(e=>e.group)).size;
      const engField = engs.length ? (distinctG>1
          ? engs.map(e=>`${e.outletName} ${e.workType||e.group}`).join(', ')
          : [...new Set(engs.map(e=>e.outletName))].join(', ')) : '—';
      const data=[ s, gs.join(', ')||'—', m.contact||'—', m.phone||'—', m.email||'—', engField ];
      let fs=7.8; let wrapped, lines;
      const measure=()=>{ doc.setFontSize(fs); wrapped=cols.map((c,i)=> doc.splitTextToSize(String(data[i]), c[1]-3)); lines=Math.max(...wrapped.map(w=>w.length)); };
      measure(); while(lines>3 && fs>6){ fs-=0.4; measure(); }
      const rowH=Math.max(6.5, lines*(fs*0.52)+2.2);
      if (y+rowH>PH-M){ closeP(y); doc.addPage(); pdfHeadA(doc,'Supplier Directory',M); y=24; pageTop=y; y=drawHeader(y); }
      doc.setDrawColor(232,236,233); doc.setLineWidth(0.2); doc.line(M, y+rowH, M+inner, y+rowH);
      let x=M; doc.setFontSize(fs); wrapped.forEach((w,i)=>{ doc.setFont('helvetica', i===0?'bold':'normal'); doc.setTextColor(i===0?24:64, i===0?34:70, i===0?30:66); doc.text(w, x+2, y+4.1); x+=cols[i][1]; });
      y+=rowH;
    });
    closeP(y);
    doc.save('MoonShot-Supplier-Directory.pdf');
  }catch(e){ console.error(e); pdfFail('build'); }
}

/* ============ sort menu ============ */
function buildSortMenu(){
  const menu=$('sup-sort-menu');
  const opts=SORTS[tab]||[['az','A – Z']];
  menu.innerHTML =
    `<div class="menu__label">Sort by</div>` +
    opts.map(([v,l])=>`<button data-s="${v}" class="${v===sortMode?'active':''}">${l}</button>`).join('') +
    `<div class="menu__sep"></div>` +
    `<button class="menu__toggle${sortReverse?' on':''}" id="sup-sort-reverse">
       <span class="menu__toggle-ic"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m21 16-4 4-4-4"/><path d="M17 20V4"/><path d="m3 8 4-4 4 4"/><path d="M7 4v16"/></svg></span>
       <span class="menu__toggle-lbl">Reverse order</span>
       <span class="menu__switch" aria-hidden="true"><span class="menu__switch-knob"></span></span>
     </button>`;
  menu.querySelectorAll('button[data-s]').forEach(b=>b.onclick=()=>{
    menu.querySelectorAll('button[data-s]').forEach(x=>x.classList.remove('active'));
    b.classList.add('active'); sortMode=b.dataset.s; render();
  });
  const rev=$('sup-sort-reverse'); rev.onclick=()=>{ sortReverse=!sortReverse; rev.classList.toggle('on',sortReverse); render(); };
}

/* ============ tranche dropdown ============ */
function buildTrancheDropdown(){
  const opts=[{value:'0',label:'All Tranches'}, ...trancheList(outlets).map(t=>({value:String(t),label:'Tranche '+t}))];
  const sel=customSelect({ options:opts, value:String(trancheFilter), sm:true, pill:true, onChange:v=>{ trancheFilter=Number(v)||0; syncTrancheStyle(); render(); } });
  const mount=$('sup-tranchemount'); mount.innerHTML=''; mount.appendChild(sel); trancheSel=sel; syncTrancheStyle();
}
function syncTrancheStyle(){ const m=$('sup-tranchemount'); if(m) m.classList.toggle('supx-tranche-on', trancheFilter>0); }

/* ============ tabs + render ============ */
function showTab(){
  ['outlet','supplier','worktype'].forEach(t => { $('sup-'+t).style.display = (t===tab)?'':'none'; });
  $('sup-tabs').querySelectorAll('button').forEach(b=>b.classList.toggle('active', b.dataset.tab===tab));
  $('sup-search').placeholder = SEARCH_PH[tab];
  const hideTranche = (tab==='worktype');
  $('sup-tranchemount').style.display = hideTranche ? 'none' : '';
  $('sup-divider').style.display = hideTranche ? 'none' : '';
  $('sup-pdf').style.display = (tab==='worktype') ? 'none' : '';   /* no export in By Work Type */
}
function render(){
  rebuildIndexes(); showTab();
  if (tab==='outlet') renderOutletMatrix();
  else if (tab==='supplier') renderSupplierDir();
  else renderWorkTypeCoverage();
}

/* ============ init ============ */
export function initSuppliers(){
  $('sup-tabs').querySelectorAll('button').forEach(b => b.onclick = () => {
    tab=b.dataset.tab; sortMode=SORT_DEFAULT[tab]; sortReverse=false; buildSortMenu(); render();
  });
  $('sup-search').oninput = e => { search=e.target.value.trim(); render(); };
  $('sup-manage').onclick = () => window.openCategoryTool && window.openCategoryTool();
  $('sup-pdf').onclick = exportPDF;

  const sortMenu=$('sup-sort-menu');
  $('sup-sort-btn').onclick = e => { e.stopPropagation(); sortMenu.classList.toggle('open'); };
  sortMenu.onclick = e => e.stopPropagation();
  document.addEventListener('click', () => sortMenu.classList.remove('open'));
  buildSortMenu();
  buildTrancheDropdown();

  window.showBusy && window.showBusy('Loading suppliers…');
  let firstLoad=true;
  const failsafe = setTimeout(()=>{ if(firstLoad){ firstLoad=false; window.hideBusy && window.hideBusy(); console.warn('[suppliers] load failsafe fired'); } }, 8000);

  onCatalog(c => { cat=c; render(); });
  listenSupplierMeta(m => { meta=m||{}; if (outlets.length) render(); });
  listenOutlets(list => {
    outlets=list; buildTrancheDropdown(); render();
    if (firstLoad){ firstLoad=false; clearTimeout(failsafe); window.hideBusy && window.hideBusy(); }
  });
}
