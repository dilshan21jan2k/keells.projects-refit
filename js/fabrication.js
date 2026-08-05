/* ============================================================
   MOONSHOT — Fabrication Tracker
   Tracks every fabrication item (one entry in an outlet's inline
   fabrication[] array) through its lifecycle, with an ADJUSTABLE
   expected-completion date that keeps a full reschedule history.
   Reads/writes the SAME inline array the outlet form uses, so the
   two stay perfectly in sync ("enter once, sync everywhere").
   ============================================================ */
import { listenOutlets, saveOutletFabrication, currentUserName } from './db.js';
import { workTypeNames, suppliersForType, trancheList } from './constants.js';
import { getLive, onCatalog } from './catalog.js';
import { customSelect, customDate, multiSelect, outletColor } from './ui.js';

/* ---- lifecycle stages (ordered) ---- */
export const STAGES = [
  { id:'pending',    label:'Not Started',   bg:'#eef1ef', fg:'#5b665f', dot:'#9aa39d' },
  { id:'drawing',    label:'Drawing / Approval', bg:'#efe9fb', fg:'#6d44c9', dot:'#8b5cf6' },
  { id:'production', label:'In Production', bg:'#e7f1fa', fg:'#2f72b3', dot:'#3b82c4' },
  { id:'ready',      label:'Ready / QC',    bg:'#fbf2dd', fg:'#b07d12', dot:'#d99b1d' },
  { id:'delivered',  label:'Delivered',     bg:'#e4f0ff', fg:'#2563a8', dot:'#2f86d6' },
  { id:'installed',  label:'Installed',     bg:'#e7f6ec', fg:'#2c8a48', dot:'#3aa655' },
  { id:'hold',       label:'On Hold',       bg:'#fae9e6', fg:'#b8442f', dot:'#d8503f' },
];
const STAGE_BY = Object.fromEntries(STAGES.map(s => [s.id, s]));
const stageColors = Object.fromEntries(STAGES.map(s => [s.id, { bg:s.bg, fg:s.fg, dot:s.dot }]));
const DONE_STAGE = 'installed';

/* ---- small helpers ---- */
const $ = id => document.getElementById(id);
const esc = s => String(s==null?'':s).replace(/[&<>"]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
function todayISO(){ const d=new Date(); return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`; }
function fmtD(v){ if(!v) return '—'; const d=new Date(v); return isNaN(d)?String(v):d.toLocaleDateString('en-GB',{day:'2-digit',month:'short',year:'numeric'}); }
function fmtDShort(v){ if(!v) return '—'; const d=new Date(v); return isNaN(d)?String(v):d.toLocaleDateString('en-GB',{day:'2-digit',month:'short'}); }
function fmtStamp(v){ if(!v) return ''; const d=new Date(v); return isNaN(d)?'':d.toLocaleDateString('en-GB',{day:'2-digit',month:'short',year:'numeric'})+' · '+d.toLocaleTimeString('en-GB',{hour:'2-digit',minute:'2-digit'}); }
function daysUntil(iso){ if(!iso) return null; const d=new Date(iso); if(isNaN(d)) return null; const t=new Date(); t.setHours(0,0,0,0); d.setHours(0,0,0,0); return Math.round((d-t)/86400000); }
const newId = () => 'fab_'+Date.now().toString(36)+Math.random().toString(36).slice(2,6);
function hexToRgb(h){ const m=/^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(h||''); return m?[parseInt(m[1],16),parseInt(m[2],16),parseInt(m[3],16)]:[40,50,45]; }

/* due bucket for an item's expected date relative to today */
function dueInfo(item){
  if (item.stage === DONE_STAGE) return { cls:'done', label:'Installed' };
  if (!item.expectedDate)        return { cls:'none', label:'No date' };
  const n = daysUntil(item.expectedDate);
  if (n == null)  return { cls:'none', label:'No date' };
  if (n < 0)      return { cls:'over', label:`${Math.abs(n)}d overdue` };
  if (n === 0)    return { cls:'soon', label:'Due today' };
  if (n <= 7)     return { cls:'soon', label:`Due in ${n}d` };
  return { cls:'ok', label:`In ${n}d` };
}

/* ---- state ---- */
let outlets = [];                     // live outlets
const outletsById = () => Object.fromEntries(outlets.map(o => [o.id, o]));
let items = [];                       // flattened fabrication items
let cat = getLive();
let trancheFilter = 0;                // 0 = all tranches
let stageFilter = 'all';
let scopeOutlet = '';
let scopeSupplier = '';
let search = '';
let sortBy = 'date';

/* flatten every outlet's fabrication[] into tracker items */
function rebuildItems(){
  items = [];
  outlets.forEach(o => {
    (o.fabrication || []).forEach((f, idx) => {
      const sups = Array.isArray(f.suppliers) ? f.suppliers.filter(Boolean) : (f.supplier ? [f.supplier] : []);
      items.push({
        outletId:o.id, idx, id:f.id || '',
        outletName:o.name || '(unnamed)', code:o.code || '', tranche:Number(o.tranche)||0,
        category:f.category || '', suppliers:sups,
        expectedDate:f.expectedDate || '',
        stage: f.stage || 'pending',
        note: f.note || '',
        dateHistory: Array.isArray(f.dateHistory) ? f.dateHistory : [],
      });
    });
  });
}

/* ============ persistence — patch the outlet's inline array ============ */
async function commitItem(it, patch){
  const o = outletsById()[it.outletId]; if (!o) return;
  const arr = (o.fabrication || []).map(x => ({ ...x }));
  let i = it.id ? arr.findIndex(x => x.id === it.id) : -1;
  if (i < 0 && it.idx != null && it.idx < arr.length) i = it.idx;
  if (i < 0) return;
  if (!arr[i].id) arr[i].id = it.id || newId();
  arr[i] = { ...arr[i], ...patch };
  window.showBusy && window.showBusy('Saving…');
  try { await saveOutletFabrication(it.outletId, arr); }
  catch(e){ console.error('[fabrication] save', e); window.uiAlert && window.uiAlert('Could not save: '+e.message, {type:'danger',title:'Save failed'}); }
  finally { window.hideBusy && window.hideBusy(); }
}
async function addItem(outletId, data){
  const o = outletsById()[outletId]; if (!o) return;
  const arr = (o.fabrication || []).map(x => ({ ...x }));
  arr.push({ id:newId(), ...data });
  window.showBusy && window.showBusy('Adding…');
  try { await saveOutletFabrication(outletId, arr); }
  catch(e){ console.error('[fabrication] add', e); window.uiAlert && window.uiAlert('Could not add: '+e.message, {type:'danger',title:'Save failed'}); }
  finally { window.hideBusy && window.hideBusy(); }
}
async function removeItem(it){
  const o = outletsById()[it.outletId]; if (!o) return;
  let arr = (o.fabrication || []).map(x => ({ ...x }));
  let i = it.id ? arr.findIndex(x => x.id === it.id) : -1;
  if (i < 0 && it.idx != null && it.idx < arr.length) i = it.idx;
  if (i < 0) return;
  arr.splice(i, 1);
  window.showBusy && window.showBusy('Removing…');
  try { await saveOutletFabrication(it.outletId, arr); }
  catch(e){ console.error('[fabrication] del', e); window.uiAlert && window.uiAlert('Could not remove: '+e.message, {type:'danger',title:'Delete failed'}); }
  finally { window.hideBusy && window.hideBusy(); }
}

/* ============ filtering / sorting ============ */
function visible(){
  let list = items.slice();
  if (trancheFilter)    list = list.filter(i => i.tranche === trancheFilter);
  if (stageFilter!=='all') list = list.filter(i => i.stage === stageFilter);
  if (scopeOutlet)      list = list.filter(i => i.outletId === scopeOutlet);
  if (scopeSupplier)    list = list.filter(i => i.suppliers.includes(scopeSupplier));
  if (search){
    const q = search.toLowerCase();
    list = list.filter(i => (i.outletName+' '+i.code+' '+i.category+' '+i.suppliers.join(' ')).toLowerCase().includes(q));
  }
  const stageRank = s => { const k=STAGES.findIndex(x=>x.id===s); return k<0?99:k; };
  if (sortBy==='date')        list.sort((a,b)=> (a.expectedDate||'9999').localeCompare(b.expectedDate||'9999'));
  else if (sortBy==='date-desc') list.sort((a,b)=> (b.expectedDate||'').localeCompare(a.expectedDate||''));
  else if (sortBy==='outlet')  list.sort((a,b)=> a.outletName.localeCompare(b.outletName) || (a.category||'').localeCompare(b.category||''));
  else if (sortBy==='stage')   list.sort((a,b)=> stageRank(a.stage)-stageRank(b.stage) || (a.expectedDate||'9999').localeCompare(b.expectedDate||'9999'));
  else if (sortBy==='worktype')list.sort((a,b)=> (a.category||'').localeCompare(b.category||'') || a.outletName.localeCompare(b.outletName));
  return list;
}

/* ============ stage filter pills (row 2) — tint when selected ============ */
function paintStagePills(){
  const host = $('fab-stages');
  const counts = {}; STAGES.forEach(s=>counts[s.id]=0); items.forEach(i=>{ counts[i.stage]=(counts[i.stage]||0)+1; });
  const mk = (id,label,count,c) => {
    const on = stageFilter===id;
    const tint = on && c;
    const style = tint ? ` style="background:${c.bg};border-color:transparent;color:${c.fg}"` : '';
    const cls = (on?'active ':'') + (tint?'fabx-stagepill--tint':'');
    return `<button data-st="${id}" class="${cls.trim()}"${style}>${label}<span class="fabx-pillcount">${count}</span></button>`;
  };
  host.innerHTML = mk('all','All', items.length, null) + STAGES.map(s=>mk(s.id, s.label, counts[s.id]||0, s)).join('');
  host.querySelectorAll('button').forEach(b => b.onclick = () => { stageFilter=b.dataset.st; render(); });
}

/* ============ scope selects (tranche · outlet · supplier) ============ */
let trancheSel=null, outletSel=null, supSel=null;
function buildScopeSelects(){
  /* tranche */
  const tOpts = [{value:'0',label:'All Tranches'}, ...trancheList(outlets).map(t=>({value:String(t),label:'Tranche '+t}))];
  trancheSel = customSelect({ options:tOpts, value:String(trancheFilter), sm:true, pill:true, onChange:v=>{ trancheFilter=Number(v)||0; render(); } });
  $('fab-tranchefilter').innerHTML=''; $('fab-tranchefilter').appendChild(trancheSel);

  /* outlets — only those that actually have fabrication items assigned */
  const withItems = new Set(items.map(i=>i.outletId));
  if (scopeOutlet && !withItems.has(scopeOutlet)) scopeOutlet='';
  const oList = outlets.filter(o=>withItems.has(o.id)).sort((a,b)=>(a.name||'').localeCompare(b.name||''));
  const oOpts = [{value:'',label:'All outlets'}, ...oList.map(o=>({value:o.id,label:o.name||'(unnamed)'}))];
  outletSel = customSelect({ options:oOpts, value:scopeOutlet, sm:true, pill:true, onChange:v=>{ scopeOutlet=v; render(); } });
  $('fab-outletfilter').innerHTML=''; $('fab-outletfilter').appendChild(outletSel);

  /* suppliers used across items */
  const sups = []; items.forEach(i=>i.suppliers.forEach(s=>{ if(!sups.includes(s)) sups.push(s); })); sups.sort((a,b)=>a.localeCompare(b));
  if (scopeSupplier && !sups.includes(scopeSupplier)) scopeSupplier='';
  const sOpts = [{value:'',label:'All suppliers'}, ...sups.map(s=>({value:s,label:s}))];
  supSel = customSelect({ options:sOpts, value:scopeSupplier, sm:true, pill:true, onChange:v=>{ scopeSupplier=v; render(); } });
  $('fab-supfilter').innerHTML=''; $('fab-supfilter').appendChild(supSel);
}

/* ============ TABLE view ============ */
function renderTable(list){
  const wrap = $('fab-tablewrap');
  if (!list.length){ wrap.innerHTML=''; return; }
  wrap.innerHTML = `
    <table class="tbl fabx-tbl">
      <colgroup><col style="width:22%"><col style="width:22%"><col style="width:26%"><col style="width:16%"><col style="width:14%"></colgroup>
      <thead><tr><th>Outlet</th><th>Work Type</th><th>Supplier(s)</th><th>Expected Completion</th><th>Stage</th></tr></thead>
      <tbody></tbody></table>`;
  const tb = wrap.querySelector('tbody');
  list.forEach(it => {
    const tr = document.createElement('tr'); tr.className='fabx-row';
    const oc = outletColor(it.outletId);
    const due = dueInfo(it);
    const hist = (it.dateHistory||[]).length;
    tr.innerHTML = `
      <td><span class="fabx-outlet" style="background:${oc.bg};color:${oc.fg}">${esc(it.outletName)}</span></td>
      <td><span class="fabx-wt">${esc(it.category||'—')}</span></td>
      <td><span class="fabx-sup">${it.suppliers.length?esc(it.suppliers.join(', ')):'<i>—</i>'}</span></td>
      <td><span class="fabx-due fabx-due--${due.cls}">${fmtD(it.expectedDate)}</span><span class="fabx-duemeta">${due.label}${hist?` · ${hist} change${hist>1?'s':''}`:''}</span></td>
      <td class="fabx-stagecell"></td>`;
    const stageCell = tr.querySelector('.fabx-stagecell');
    const sel = customSelect({ options:STAGES.map(s=>({value:s.id,label:s.label})), value:it.stage, colors:stageColors, sm:true, pill:true,
      onChange:v=>{ if(v!==it.stage){ it.stage=v; commitItem(it,{stage:v}); } } });
    sel.addEventListener('click', e=>e.stopPropagation());
    stageCell.appendChild(sel);
    tr.onclick = () => openDetail(it);
    tb.appendChild(tr);
  });
}

/* ============ main render ============ */
let failsafe = null;
function render(){
  paintStagePills();
  const exportBtn = $('fab-export'); if (exportBtn) exportBtn.style.display = scopeOutlet ? '' : 'none';
  const list = visible();
  const tableWrap=$('fab-tablewrap'), empty=$('fab-empty');
  if (!items.length){
    tableWrap.style.display='none'; empty.style.display='flex';
    empty.querySelector('#fab-empty-msg').textContent='No fabrication items yet. Add one, or add fabrication on an outlet — it shows up here automatically.';
    return;
  }
  if (!list.length){
    tableWrap.style.display='none'; empty.style.display='flex';
    empty.querySelector('#fab-empty-msg').textContent='No items match the current filters.';
    return;
  }
  empty.style.display='none';
  tableWrap.style.display=''; renderTable(list);
}

/* ============ shared history markup ============ */
function historyHTML(list){
  return list.slice().reverse().map(e=>`
    <div class="fabx-hrow">
      <div class="fabx-hrow__dates">${e.from?fmtD(e.from):'—'} <span class="fabx-arr">→</span> <b>${fmtD(e.to)}</b></div>
      <div class="fabx-hrow__meta">${esc(fmtStamp(e.at))}${e.by?` · ${esc(e.by)}`:''}${e.reason?` · ${esc(e.reason)}`:''}</div>
    </div>`).join('');
}

/* ============================================================
   Detail popup (read-only) — Edit button opens the edit window
   ============================================================ */
let dmo=null, dCur=null;
function buildDetail(){
  dmo = document.createElement('div'); dmo.className='modal-overlay fabx-detail';
  dmo.innerHTML = `
    <div class="modal">
      <div class="modal__header">
        <div><h3 id="fd-title">Fabrication Item</h3><p id="fd-sub"></p></div>
        <button class="modal__close" id="fd-close"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M18 6 6 18M6 6l12 12"/></svg></button>
      </div>
      <div class="modal__body">
        <div class="fabx-dgrid">
          <div class="fabx-drow"><span class="fabx-dk">Work Type</span><span class="fabx-dv" id="fd-wt"></span></div>
          <div class="fabx-drow"><span class="fabx-dk">Supplier(s)</span><span class="fabx-dv" id="fd-sup"></span></div>
          <div class="fabx-drow"><span class="fabx-dk">Stage</span><span class="fabx-dv" id="fd-stage"></span></div>
          <div class="fabx-drow"><span class="fabx-dk">Expected Completion</span><span class="fabx-dv" id="fd-date"></span></div>
        </div>
        <div class="field fabx-dnotewrap" id="fd-noterow"><label>Notes</label><div class="fabx-dnote" id="fd-note"></div></div>
        <div id="fd-historywrap" class="fabx-history"><div class="fabx-history__title">Reschedule history</div><div id="fd-history"></div></div>
      </div>
      <div class="modal__footer">
        <button class="btn btn--ghost" id="fd-cancel">Close</button>
        <button class="btn btn--primary" id="fd-edit">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg>
          Edit
        </button>
      </div>
    </div>`;
  document.body.appendChild(dmo);
  $('fd-close').onclick = closeDetail; $('fd-cancel').onclick = closeDetail;
  dmo.onclick = e => { if (e.target===dmo) closeDetail(); };
  $('fd-edit').onclick = () => { const it=dCur; closeDetail(); openModal(it); };
}
function openDetail(it){
  if (!dmo) buildDetail();
  dCur = it;
  $('fd-sub').textContent = `${it.outletName}${it.code?' · '+it.code:''} · Tranche ${it.tranche||'-'}`;
  $('fd-wt').textContent = it.category||'—';
  $('fd-sup').textContent = it.suppliers.length ? it.suppliers.join(', ') : '—';
  const st = STAGE_BY[it.stage]||STAGE_BY.pending;
  $('fd-stage').innerHTML = `<span class="fabx-stagebadge" style="background:${st.bg};color:${st.fg}">${esc(st.label)}</span>`;
  const due = dueInfo(it);
  $('fd-date').innerHTML = `<span class="fabx-due fabx-due--${due.cls}">${fmtD(it.expectedDate)}</span><span class="fabx-dmeta">${esc(due.label)}</span>`;
  const note=(it.note||'').trim();
  $('fd-note').textContent = note || '—';
  $('fd-note').classList.toggle('fabx-dnote--empty', !note);
  const hw=$('fd-historywrap');
  if ((it.dateHistory||[]).length){ hw.style.display=''; $('fd-history').innerHTML=historyHTML(it.dateHistory); }
  else hw.style.display='none';
  dmo.classList.add('open');
}
function closeDetail(){ if (dmo) dmo.classList.remove('open'); }

/* ============================================================
   Item edit / reschedule modal (the "edit window")
   ============================================================ */
let mo = null, mEdit=null, mAdd=false, mOrigDate='', mWS=null, mStage='pending', mDateEl=null, mAddOutletSel=null;
function buildModal(){
  mo = document.createElement('div'); mo.className='modal-overlay fabx-modal';
  mo.innerHTML = `
    <div class="modal">
      <div class="modal__header">
        <div><h3 id="fm-title">Fabrication Item</h3><p id="fm-sub"></p></div>
        <button class="modal__close" id="fm-close"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M18 6 6 18M6 6l12 12"/></svg></button>
      </div>
      <div class="modal__body">
        <div id="fm-outletrow" class="field" style="display:none;margin-bottom:14px;"><label>Outlet</label><div id="fm-outlet"></div></div>
        <div class="form-grid" style="grid-template-columns:1fr 1fr;gap:14px;">
          <div class="field"><label>Work Type</label><div id="fm-wt"></div></div>
          <div class="field"><label>Supplier(s)</label><div id="fm-sup"></div></div>
        </div>
        <div class="field" style="margin-top:14px;"><label>Stage</label><div class="fabx-seg" id="fm-stage"></div></div>
        <div class="fabx-resched">
          <div class="form-grid" style="grid-template-columns:1fr 1.4fr;gap:14px;align-items:end;">
            <div class="field"><label>Expected Completion</label><div id="fm-date"></div></div>
            <div class="field"><label>Reason for date change <span class="fabx-opt">(logged when the date changes)</span></label><input id="fm-reason" type="text" placeholder="e.g. supplier delay, material shortage…"></div>
          </div>
        </div>
        <div class="field" style="margin-top:14px;"><label>Notes</label><textarea id="fm-note" placeholder="Any notes about this item…"></textarea></div>
        <div id="fm-historywrap" class="fabx-history"><div class="fabx-history__title">Reschedule history</div><div id="fm-history"></div></div>
      </div>
      <div class="modal__footer">
        <button class="btn btn--ghost" id="fm-open" style="margin-right:auto;">
          <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 3h6v6"/><path d="M10 14 21 3"/><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/></svg>
          Open Outlet
        </button>
        <button class="btn btn--ghost" id="fm-cancel">Cancel</button>
        <button class="btn btn--primary" id="fm-save">Save</button>
        <button class="btn btn--danger" id="fm-del">Delete</button>
      </div>
    </div>`;
  document.body.appendChild(mo);
  $('fm-close').onclick = closeModal; $('fm-cancel').onclick = closeModal;
  mo.onclick = e => { if (e.target===mo) closeModal(); };
  $('fm-save').onclick = saveModal;
  $('fm-open').onclick = () => {
    const it = mEdit; if (!it) return;
    closeModal();
    if (typeof window.openOutletProfile === 'function') window.openOutletProfile(it.outletId);
    else window.location.href = 'outlets.html?outlet=' + it.outletId;
  };
  $('fm-del').onclick = async () => {
    if (mAdd){ closeModal(); return; }
    const ok = await window.uiConfirm('Remove this fabrication item? It will also be removed from the outlet record.', { type:'danger', title:'Remove item', confirmText:'Remove' });
    if (!ok) return;
    await removeItem(mEdit); closeModal();
  };
}
function paintStageSeg(){
  $('fm-stage').innerHTML = STAGES.map(s=>`<button type="button" data-st="${s.id}" class="${mStage===s.id?'on':''}" style="${mStage===s.id?`background:${s.bg};color:${s.fg};border-color:transparent;`:''}">${s.label}</button>`).join('');
  $('fm-stage').querySelectorAll('button').forEach(b=>b.onclick=()=>{ mStage=b.dataset.st; paintStageSeg(); });
}
function buildWT(typeVal, supVals){
  const types = workTypeNames(cat);
  const wt = customSelect({ options:types.length?types:[''], value:typeVal||types[0]||'', onChange:()=>rebuildSup() });
  const supHost = $('fm-sup'); let sup=null;
  function rebuildSup(){
    const keep = sup ? sup.getValues() : (supVals||[]);
    const pool = suppliersForType(wt.getValue(), cat);
    const merged = [...pool]; keep.forEach(s=>{ if(!merged.includes(s)) merged.push(s); }); // keep off-catalog picks visible
    sup = multiSelect({ options:merged, value:keep.filter(s=>merged.includes(s)), placeholder:'Select supplier(s)' });
    supHost.innerHTML=''; supHost.appendChild(sup);
  }
  rebuildSup();
  $('fm-wt').innerHTML=''; $('fm-wt').appendChild(wt);
  mWS = { getType:()=>wt.getValue(), getSuppliers:()=>sup.getValues() };
}
function paintHistory(list){
  const h = $('fm-history');
  if (!list || !list.length){ $('fm-historywrap').style.display='none'; return; }
  $('fm-historywrap').style.display='';
  h.innerHTML = historyHTML(list);
}
function openModal(it){
  if (!mo) buildModal();
  mAdd=false; mEdit=it; mOrigDate=it.expectedDate||''; mStage=it.stage||'pending';
  $('fm-title').textContent='Edit Fabrication Item';
  $('fm-sub').textContent = `${it.outletName}${it.code?' · '+it.code:''} · Tranche ${it.tranche||'-'}`;
  $('fm-outletrow').style.display='none';
  buildWT(it.category, it.suppliers);
  paintStageSeg();
  mDateEl = customDate({ value:it.expectedDate||'' }); $('fm-date').innerHTML=''; $('fm-date').appendChild(mDateEl);
  $('fm-reason').value=''; $('fm-note').value=it.note||'';
  $('fm-del').textContent='Delete'; $('fm-del').style.display='';
  $('fm-open').style.display='';
  paintHistory(it.dateHistory);
  mo.classList.add('open');
}
function openAdd(){
  if (!mo) buildModal();
  mAdd=true; mEdit=null; mOrigDate=''; mStage='pending';
  $('fm-title').textContent='Add Fabrication Item';
  $('fm-sub').textContent='Pick an outlet, work type and expected completion date.';
  $('fm-outletrow').style.display='';
  const oOpts = outlets.slice().sort((a,b)=>(a.name||'').localeCompare(b.name||'')).map(o=>({value:o.id,label:o.name||'(unnamed)'}));
  mAddOutletSel = customSelect({ options:oOpts.length?oOpts:[{value:'',label:'No outlets'}], value:oOpts[0]?.value||'' });
  $('fm-outlet').innerHTML=''; $('fm-outlet').appendChild(mAddOutletSel);
  buildWT('', []);
  paintStageSeg();
  mDateEl = customDate({ value:'' }); $('fm-date').innerHTML=''; $('fm-date').appendChild(mDateEl);
  $('fm-reason').value=''; $('fm-note').value='';
  $('fm-del').style.display='none';
  $('fm-open').style.display='none';
  paintHistory([]);
  mo.classList.add('open');
}
function closeModal(){ if (mo) mo.classList.remove('open'); }

async function saveModal(){
  const category = mWS.getType();
  const suppliers = mWS.getSuppliers();
  const expectedDate = mDateEl.getValue() || '';
  const note = $('fm-note').value.trim();
  const reason = $('fm-reason').value.trim();

  if (mAdd){
    const outletId = mAddOutletSel.getValue();
    if (!outletId){ await window.uiAlert('Please pick an outlet.', {type:'warn',title:'Outlet required'}); return; }
    const dateHistory = expectedDate ? [{ from:'', to:expectedDate, at:new Date().toISOString(), by:currentUserName(), reason:reason||'Initial date' }] : [];
    await addItem(outletId, { category, suppliers, expectedDate, stage:mStage, note, dateHistory });
    closeModal(); return;
  }
  // edit
  const patch = { category, suppliers, expectedDate, stage:mStage, note };
  if (expectedDate !== mOrigDate){
    const dh = (mEdit.dateHistory||[]).slice();
    dh.push({ from:mOrigDate||'', to:expectedDate||'', at:new Date().toISOString(), by:currentUserName(), reason:reason||'' });
    patch.dateHistory = dh;
  }
  await commitItem(mEdit, patch);
  closeModal();
}

/* ============================================================
   PDF export — single outlet, A4 portrait
   ============================================================ */
let _pdfP=null;
function loadJsPDF(){
  if (window.jspdf && window.jspdf.jsPDF) return Promise.resolve(window.jspdf.jsPDF);
  if (!_pdfP) _pdfP = new Promise((res,rej)=>{ const s=document.createElement('script'); s.src='https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js'; s.onload=()=>res(window.jspdf.jsPDF); s.onerror=()=>rej(new Error('pdf lib')); document.head.appendChild(s); });
  return _pdfP;
}
function pdfStamp(){ const d=new Date(); const M=['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec']; return `Exported on ${d.getDate()} ${M[d.getMonth()]} ${d.getFullYear()} ${String(d.getHours()).padStart(2,'0')}:${String(d.getMinutes()).padStart(2,'0')}`; }
function pdfFail(kind){ (window.uiAlert||alert)(kind==='build'?'Could not build the PDF.':'Could not load the PDF library (needs an internet connection).', {type:kind==='build'?'danger':'warn', title:'Export'}); }

async function exportOutletFab(){
  if (!scopeOutlet) return;
  const o = outletsById()[scopeOutlet]; if(!o) return;
  let jsPDF; try{ jsPDF=await loadJsPDF(); }catch(e){ pdfFail(); return; }
  try{
    const rows = items.filter(i=>i.outletId===scopeOutlet)   // ALL items for this outlet
                      .sort((a,b)=> (a.expectedDate||'9999').localeCompare(b.expectedDate||'9999'));
    const doc=new jsPDF({unit:'mm',format:'a4',orientation:'portrait'});
    const PW=210,PH=297,M=14, inner=PW-2*M;
    doc.setFont('helvetica','bold'); doc.setFontSize(15); doc.setTextColor(20,40,32);
    doc.text(`${o.name||'Outlet'} — Fabrication Schedule`, M, 16);
    doc.setFont('helvetica','normal'); doc.setFontSize(9); doc.setTextColor(120,130,124);
    doc.text(`Tranche ${o.tranche||'-'}${o.code?' · '+o.code:''}   ·   ${rows.length} item${rows.length!==1?'s':''}`, M, 21.5);
    doc.setFontSize(8.5); doc.text(pdfStamp(), M, 26);
    let y=30; doc.setDrawColor(220,226,222); doc.setLineWidth(0.3); doc.line(M,y,PW-M,y); y+=4;

    const cols=[['Work Type',38],['Supplier(s)',44],['Stage',24],['Expected',28],['Notes',inner-38-44-24-28]];
    const drawHeader=(yy)=>{ doc.setFillColor(238,241,239); doc.roundedRect(M,yy,inner,8,2.4,2.4,'F'); doc.rect(M,yy+8-2.4,inner,2.4,'F'); doc.setFont('helvetica','bold'); doc.setFontSize(8.5); doc.setTextColor(70,80,74); let x=M; cols.forEach(c=>{ doc.text(c[0], x+2, yy+5.4); x+=c[1]; }); return yy+8; };
    let pageTop=y; y=drawHeader(y);
    const closeP=(bottom)=>{ doc.setDrawColor(228,232,229); doc.setLineWidth(0.2); let x=M; cols.forEach((c,i)=>{ if(i>0) doc.line(x,pageTop,x,bottom); x+=c[1]; }); doc.setDrawColor(206,213,208); doc.setLineWidth(0.4); doc.roundedRect(M,pageTop,inner,bottom-pageTop,2.6,2.6,'S'); };

    if (!rows.length){ doc.setFont('helvetica','italic'); doc.setFontSize(9.5); doc.setTextColor(150,158,154); doc.text('No fabrication items for this outlet.', M+2, y+6); y+=10; }
    rows.forEach(it=>{
      const st = STAGE_BY[it.stage]||STAGE_BY.pending;
      const data=[ it.category||'—', it.suppliers.join(', ')||'—', st.label, fmtD(it.expectedDate), (it.note||'').trim()||'—' ];
      let fs=8, wrapped, lines;
      const measure=()=>{ doc.setFontSize(fs); wrapped=cols.map((c,i)=> doc.splitTextToSize(String(data[i]), c[1]-3)); lines=Math.max(...wrapped.map(w=>w.length)); };
      measure(); while(lines>4 && fs>6){ fs-=0.4; measure(); }
      const rowH=Math.max(7, lines*(fs*0.52)+2.8);
      if (y+rowH>PH-M){ closeP(y); doc.addPage(); y=M+4; pageTop=y; y=drawHeader(y); }
      doc.setDrawColor(232,236,233); doc.setLineWidth(0.2); doc.line(M, y+rowH, M+inner, y+rowH);
      let x=M; doc.setFontSize(fs);
      wrapped.forEach((w,i)=>{
        if (i===2){ const c=hexToRgb(st.fg); doc.setFont('helvetica','bold'); doc.setTextColor(c[0],c[1],c[2]); }
        else { doc.setFont('helvetica', i===0?'bold':'normal'); doc.setTextColor(i===0?24:64, i===0?34:70, i===0?30:66); }
        doc.text(w, x+2, y+4.6); x+=cols[i][1];
      });
      y+=rowH;
    });
    closeP(y);
    const fileSafe=(o.name||'Outlet').replace(/[\\/:*?"<>|,]/g,'').trim();
    doc.save(`${fileSafe} - Fabrication Schedule.pdf`);
  }catch(e){ console.error(e); pdfFail('build'); }
}

/* ============================================================ init ============================================================ */
export function initFabrication(){
  if ($('fab-empty-icon') && window.icon) $('fab-empty-icon').innerHTML = window.icon('package', 34);

  // toolbar: add / export / sort
  $('fab-add').onclick = () => openAdd();
  $('fab-export').onclick = () => exportOutletFab();
  const sortMenu = $('fab-sortmenu');
  $('fab-sortbtn').onclick = e => { e.stopPropagation(); sortMenu.classList.toggle('open'); };
  sortMenu.onclick = e => e.stopPropagation();
  document.addEventListener('click', () => sortMenu.classList.remove('open'));
  sortMenu.querySelectorAll('button[data-s]').forEach(b => b.onclick = () => {
    sortMenu.querySelectorAll('button[data-s]').forEach(x=>x.classList.remove('active'));
    b.classList.add('active'); sortBy=b.dataset.s; sortMenu.classList.remove('open'); render();
  });
  $('fab-search').oninput = e => { search=e.target.value.trim(); render(); };

  // failsafe overlay timeout
  window.showBusy && window.showBusy('Loading fabrication…');
  let first=true;
  failsafe = setTimeout(()=>{ if(first){ first=false; window.hideBusy && window.hideBusy(); console.warn('[fabrication] load failsafe fired'); } }, 8000);

  onCatalog(c => { cat=c; if (items.length) render(); });

  listenOutlets(list => {
    outlets = list; rebuildItems();
    buildScopeSelects();
    render();
    if (first){ first=false; clearTimeout(failsafe); window.hideBusy && window.hideBusy(); }
  });
}
