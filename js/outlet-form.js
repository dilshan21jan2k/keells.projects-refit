/* MOONSHOT — Shared outlet form modal.  window.openOutletForm(outletId) */
import { OUTLET_STATUSES, TRANCHES, maxTranche, RSM_STEPS, RSM_STATES, RSM_STATE_LABELS,
         workTypeNames, suppliersForType } from './constants.js';
import { saveOutlet, replaceOutletTasks, getOutlet, computeDuration, computeAutoStatus, listenOutlets } from './db.js';
import { getLive } from './catalog.js';
import { customSelect, customDate, multiSelect } from './ui.js';

const X = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M18 6 6 18M6 6l12 12"/></svg>';
const UP = '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" x2="12" y1="3" y2="15"/></svg>';
const CHECK = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><polyline points="22 4 12 14.01 9 11.01"/></svg>';

const overlay = document.createElement('div');
overlay.className = 'modal-overlay';
overlay.innerHTML = `
  <div class="modal">
    <div class="modal__header">
      <div><h3 id="of-title">Add New Outlet</h3><p>Enter the data once - it syncs to the timeline, calendar and dashboard.</p></div>
      <button class="modal__close" id="of-close">${X}</button>
    </div>
    <div class="modal__body">
      <div class="form-section"><div class="form-section__title">Primary Data</div>
        <div class="form-grid form-grid--p3">
          <div class="field"><label>Outlet Name</label><input id="of-name" type="text" placeholder="e.g. Gamsabha"></div>
          <div class="field"><label>Outlet Code</label><input id="of-code" type="text" placeholder="e.g. GAM"></div>
          <div class="field"><label>Tranche</label><div id="of-tranche"></div></div>
          <div class="field"><label>Start Date</label><div id="of-start"></div></div>
          <div class="field"><label>End Date</label><div id="of-end"></div></div>
          <div class="field"><label>Project Duration (auto)</label><div class="duration-box" id="of-duration">—</div></div>
          <div class="field form-grid--full"><label>Current Status</label><div class="status-row" id="of-status"></div></div>
        </div></div>
      <div class="form-section"><div class="form-section__title">RSM Details</div>
        <div id="of-rsm"></div></div>
      <div class="form-section"><div class="form-section__title">Project Timeline (Critical Path)</div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;">
          <button class="btn-add" id="of-import">${UP} Import Critical Path (Excel)</button>
          <button class="btn-add" id="of-import-pdf">${UP} Import Critical Path (PDF)</button>
        </div>
        <input type="file" id="of-file" accept=".xlsx,.xls" style="display:none;">
        <input type="file" id="of-file-pdf" accept="application/pdf,.pdf" style="display:none;">
        <div class="import-status" id="of-importstatus">No critical path imported yet.</div></div>
      <div class="form-section"><div class="form-section__title">Supplier &amp; Fabrication Info</div>
        <div class="repeat-head" style="grid-template-columns:1.2fr 1.5fr 1.1fr 32px;">
          <span>Fabrication Type</span><span>Supplier(s)</span><span>Expected Completion</span><span></span>
        </div>
        <div id="of-fab"></div><button class="btn-add" id="of-addfab">+ Add Fabrication Item</button>
        <div style="height:18px;"></div>
        <div class="repeat-head" style="grid-template-columns:1fr 1fr 32px;">
          <span>Work Type</span><span>Supplier(s)</span><span></span>
        </div>
        <div id="of-sup"></div><button class="btn-add" id="of-addsup">+ Add Other Supplier</button></div>
      <div class="form-section"><div class="form-section__title">Other Information</div>
        <div class="field" style="margin-bottom:14px;"><label>Drawings Folder Link</label><input id="of-drawings" type="url" placeholder="https://drive.google.com/..."></div>
        <div class="field" style="margin-bottom:14px;"><label>Site Location Link (Google Maps)</label><input id="of-maplink" type="url" placeholder="https://maps.app.goo.gl/..."></div>
        <div class="field"><label>Additional Remarks</label><textarea id="of-remarks" placeholder="Any notes about this outlet..."></textarea></div></div>
    </div>
    <div class="modal__footer">
      <button class="btn btn--ghost" id="of-cancel">Cancel</button>
      <button class="btn btn--primary" id="of-save">${CHECK} Save Info</button>
    </div>
  </div>`;
document.body.appendChild(overlay);

const $ = id => document.getElementById(id);
let editingId = null, stagedTasks = [];
function fieldWrap(label){ const d=document.createElement('div'); d.className='field'; d.innerHTML=`<label>${label}</label>`; return d; }

/* Tranche selector.
   - Defaults to the currently ACTIVE tranches (1..maxTranche across outlets).
   - "＋ Add tranche" appends the next number and keeps the menu open.
   - Session-added tranches (beyond the active set) get a "−" to remove them
     if added by accident. Active tranches can't be removed. */
let allOutlets = [];
try { listenOutlets(list => { allOutlets = list || []; }); } catch(e){ /* no-op */ }
let activeMax = TRANCHES.length;   // highest tranche currently in use (min 4)
let extra = [];                    // tranche numbers added this session (> activeMax)
let trancheSel = null;
function trancheOptions(){
  const opts = [];
  for (let i = 1; i <= activeMax; i++) opts.push({ value:String(i), label:'Tranche '+i });
  extra.slice().sort((a,b)=>a-b).forEach(n => opts.push({ value:String(n), label:'Tranche '+n }));
  return opts;
}
function buildTranche(selected){
  const sel = customSelect({
    options: trancheOptions(),
    value: selected!=null ? String(selected) : '1',
    actions: [{ value:'__add__', label:'＋ Add tranche', keepOpen:true }],
    deletable: v => Number(v) > activeMax,
    onDelete: v => {
      const n = Number(v);
      extra = extra.filter(x => x !== n);
      if (Number(sel.getValue()) === n) sel.setValue('1');
      sel.setOptions(trancheOptions());
    },
    onChange: v => {
      if (v === '__add__'){
        const highest = Math.max(activeMax, ...(extra.length ? extra : [activeMax]));
        const nn = highest + 1;
        extra.push(nn);
        sel.setOptions(trancheOptions());
        sel.setValue(String(nn));   // select the new tranche, menu stays open
      }
    }
  });
  const mount = $('of-tranche'); mount.innerHTML = ''; mount.appendChild(sel);
  trancheSel = sel;
}
buildTranche(1);

const startDate = customDate({ onChange: refreshDur });
const endDate   = customDate({ onChange: refreshDur });
$('of-start').appendChild(startDate); $('of-end').appendChild(endDate);
function refreshDur(){ $('of-duration').textContent = computeDuration(startDate.getValue(), endDate.getValue()) || '—'; }

let selStatus = OUTLET_STATUSES[0];
function renderStatus(){
  $('of-status').innerHTML = OUTLET_STATUSES.map(s => `<button type="button" class="status-btn ${s===selStatus?'active':''}" data-s="${s}">${s}</button>`).join('');
  $('of-status').querySelectorAll('.status-btn').forEach(b => b.onclick = () => { selStatus = b.dataset.s; renderStatus(); });
}

const rsmState = {}, rsmDates = {}, rsmDateEls = {};
function buildRsm(){
  const host = $('of-rsm'); host.innerHTML = '';
  RSM_STEPS.forEach(step => {
    const row = document.createElement('div'); row.className = 'rsm-row';
    const label = document.createElement('span'); label.textContent = step.label; row.appendChild(label);
    if (step.key !== 'advanceRelease'){
      const seg = document.createElement('div'); seg.className = 'seg';
      const paint = () => seg.querySelectorAll('button').forEach(b => { const st=b.dataset.st; b.className = rsmState[step.key]===st ? (st==='Done'?'on-done':st==='Ongoing'?'on-ongoing':'on-hold') : ''; });
      RSM_STATES.forEach(st => { const b=document.createElement('button'); b.type='button'; b.dataset.st=st; b.textContent=RSM_STATE_LABELS[st]||st; b.onclick=()=>{ rsmState[step.key]=st; paint(); }; seg.appendChild(b); });
      paint(); row.appendChild(seg);
    } else { const sp=document.createElement('div'); sp.style.flex='1'; row.appendChild(sp); }
    const dwrap = document.createElement('div'); dwrap.className='rsm-date';
    const dp = customDate({ value: rsmDates[step.key]||'' }); rsmDateEls[step.key]=dp; dwrap.appendChild(dp);
    row.appendChild(dwrap);
    host.appendChild(row);
  });
}

/* a work-type dropdown + a multi-supplier picker that re-scopes to the
   chosen work type. Returns { wrap-elements } appended by the caller. */
function workTypeAndSuppliers(typeVal, supVals, onChange){
  const types = workTypeNames(getLive());
  const cat = customSelect({ options: types, value: typeVal || types[0] || '', onChange: () => { rebuild(); onChange && onChange(); } });
  const supHost = document.createElement('div'); supHost.className = 'of-sups';
  let sup = null;
  function rebuild(){
    const keep = sup ? sup.getValues() : (supVals || []);
    const pool = suppliersForType(cat.dataset.value, getLive());
    const kept = keep.filter(s => pool.includes(s));
    sup = multiSelect({ options: pool, value: kept, placeholder: 'Select supplier(s)', onChange: () => onChange && onChange() });
    supHost.innerHTML = ''; supHost.appendChild(sup);
  }
  rebuild();
  return { cat, supHost, getType: () => cat.dataset.value, getSuppliers: () => sup.getValues() };
}

function legacySuppliers(d){ return d.suppliers || (d.supplier ? [d.supplier] : []); }

function fabRow(d={}){
  const div = document.createElement('div'); div.className='repeat-row'; div.style.gridTemplateColumns='1.2fr 1.5fr 1.1fr 32px';
  const ws = workTypeAndSuppliers(d.category, legacySuppliers(d));
  ws.cat.classList.add('fc'); ws.supHost.classList.add('fs');
  const de=customDate({value:d.expectedDate||''}); de.classList.add('fed');
  const del=document.createElement('button'); del.type='button'; del.className='row-del'; del.innerHTML=X; del.onclick=()=>div.remove();
  /* keep any extra fields the Fabrication Tracker manages (id, stage, note,
     dateHistory…) so editing an outlet here never wipes them. */
  const _keep = { ...d }; delete _keep.category; delete _keep.suppliers; delete _keep.supplier; delete _keep.expectedDate;
  if (!_keep.id) _keep.id = 'fab_' + Date.now().toString(36) + Math.random().toString(36).slice(2,6);
  div._read = () => ({ ..._keep, category: ws.getType(), suppliers: ws.getSuppliers(), expectedDate: de.dataset.value||'' });
  div.append(ws.cat, ws.supHost, de, del); $('of-fab').appendChild(div);
}
$('of-addfab').onclick = () => fabRow();

function supRow(d={}){
  const div = document.createElement('div'); div.className='repeat-row'; div.style.gridTemplateColumns='1fr 1fr 32px';
  const ws = workTypeAndSuppliers(d.type, legacySuppliers(d));
  ws.cat.classList.add('st'); ws.supHost.classList.add('sn');
  const del=document.createElement('button'); del.type='button'; del.className='row-del'; del.innerHTML=X; del.onclick=()=>div.remove();
  div._read = () => ({ type: ws.getType(), suppliers: ws.getSuppliers() });
  div.append(ws.cat, ws.supHost, del); $('of-sup').appendChild(div);
}
$('of-addsup').onclick = () => supRow();

$('of-import').onclick = () => $('of-file').click();
$('of-file').onchange = async e => {
  const file = e.target.files[0]; if (!file) return;
  const st = $('of-importstatus'); st.textContent='Reading file…'; st.className='import-status';
  try {
    const XLSX = await import('https://cdn.sheetjs.com/xlsx-0.20.3/package/xlsx.mjs');
    const wb = XLSX.read(await file.arrayBuffer(), { cellDates: true });
    const rows = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, raw: false, blankrows: false });
    const norm = s => (s==null?'':String(s)).trim().toLowerCase();

    /* The official critical-path sheet has two columns between End Date and
       Description (C = "Duration", D = an unlabeled level number) that must be
       ignored. Rather than count positions, map every needed column BY ITS
       HEADER NAME, so those two columns (and any others) are skipped cleanly. */
    let h = rows.findIndex(r => Array.isArray(r) && r.some(c => norm(c) === 'description'));
    if (h === -1) h = 2;
    const hdr = rows[h] || [];
    const find = (...names) => { for (let i=0;i<hdr.length;i++){ if (names.includes(norm(hdr[i]))) return i; } return -1; };
    let cDesc = find('description');
    let cResp = find('responsibility','responsible');
    let cDept = find('department','dept');
    /* Start Date / End Date headers sit a couple of rows above the task header */
    let cStart = -1, cEnd = -1;
    for (let r=0; r<=h; r++){ const rr = rows[r]||[];
      for (let i=0;i<rr.length;i++){ const v=norm(rr[i]); if (cStart<0 && v==='start date') cStart=i; if (cEnd<0 && v==='end date') cEnd=i; } }
    if (cStart < 0) cStart = 0; if (cEnd < 0) cEnd = 1; if (cDesc < 0) cDesc = 4;

    const tasks = [];
    for (let i=h+1; i<rows.length; i++){
      const r = rows[i] || [];
      const desc = (r[cDesc]||'').toString().trim(); if (!desc) continue;
      const end = toISO(r[cEnd]);
      tasks.push({ name: desc, startDate:toISO(r[cStart]), endDate:end,
                   responsible: cResp>=0 ? (r[cResp]||'').toString().trim() : '',
                   department:  cDept>=0 ? (r[cDept]||'').toString().trim() : '',
                   type:'', status:computeAutoStatus(end), statusManual:false, milestone: false });
    }
    stagedTasks = tasks;
    st.textContent = `\u2713 ${tasks.length} tasks ready (replaces existing on save).`; st.className='import-status ok';
  } catch (err){ console.error(err); st.textContent='Could not read that file. Use the critical-path Excel.'; }
};

/* ---------------- PDF critical-path import ----------------
   Parses the standard "<Outlet> - Critical Path" PDF: columns are
   Start Date | End Date | Description | Responsibility | Department | <day grid>.
   Text is positioned, so we group items into rows by Y and split into columns by X. */
const _MON={jan:0,feb:1,mar:2,apr:3,may:4,jun:5,jul:6,aug:7,sep:8,sept:8,oct:9,nov:10,dec:11};
const _DATE_RE=/^\d{1,2}-[A-Za-z]{3,4}-\d{2,4}$/;
function pdfDate(s){ const m=String(s||'').trim().match(/^(\d{1,2})-([A-Za-z]{3,4})-(\d{2,4})$/); if(!m) return '';
  const d=+m[1], mo=_MON[m[2].toLowerCase()]; if(mo==null) return ''; let y=+m[3]; if(y<100) y+=2000;
  const dt=new Date(y,mo,d); return isNaN(dt)?'':`${dt.getFullYear()}-${String(dt.getMonth()+1).padStart(2,'0')}-${String(dt.getDate()).padStart(2,'0')}`; }

function parseCriticalPathItems(items){
  const norm=s=>String(s||'').trim().toLowerCase();
  const rows=[]; const TOL=3.2;
  items.forEach(it=>{ if(!String(it.str).trim()) return;
    let r=rows.find(r=>r.page===it.page && Math.abs(r.y-it.y)<=TOL);
    if(!r){ r={page:it.page,y:it.y,items:[]}; rows.push(r); } r.items.push(it); });
  rows.forEach(r=>r.items.sort((a,b)=>a.x-b.x));
  rows.sort((a,b)=> a.page-b.page || b.y-a.y);
  const hdr=rows.find(r=>r.items.some(i=>norm(i.str)==='description')); if(!hdr) return [];
  const colx=(row,...names)=>{ const it=row.items.find(i=>names.includes(norm(i.str))); return it?it.x:null; };
  const xDesc=colx(hdr,'description'), xResp=colx(hdr,'responsibility','responsible'), xDept=colx(hdr,'department','dept');
  let xEnd=null; for(const r of rows){ const e=colx(r,'end date'); if(e!=null){ xEnd=e; break; } }
  let xDay=Infinity; items.forEach(it=>{ if(/^\d{1,3}$/.test(String(it.str).trim()) && xDept!=null && it.x>xDept+5) xDay=Math.min(xDay,it.x); });
  if(!isFinite(xDay)) xDay=(xDept!=null?xDept+40:Infinity);
  const descLeft=(xEnd!=null?xEnd+8:(xDesc-40));
  const respLeft=(xResp!=null)?(xDesc+xResp)/2:Infinity;
  const deptLeft=(xResp!=null&&xDept!=null)?(xResp+xDept)/2:Infinity;
  const dayLeft =(xDept!=null)?(xDept+xDay)/2:Infinity;
  /* A task may span several text lines when its description (or any column)
     wraps. Anchor each task on the line that carries its date(s), then fold
     every date-less line into the nearest anchor so wrapped text is
     reassembled rather than dropped — every task in the PDF is imported. */
  const isHeaderish = r => r.items.some(i=>{ const n=norm(i.str); return n==='description'||n==='start date'||n==='end date'; });
  const datesOf = r => r.items.filter(i=>i.x<descLeft && _DATE_RE.test(String(i.str).trim()));
  const content = rows.filter(r => !(r.page===hdr.page && r.y>=hdr.y) && !isHeaderish(r));
  const anchors = content.filter(r=>datesOf(r).length)
    .map(r=>({ y:r.y, page:r.page, dates:datesOf(r).sort((a,b)=>a.x-b.x), pool:[...r.items] }));
  if(!anchors.length) return [];
  content.filter(r=>!datesOf(r).length).forEach(r=>{
    let best=null, bestD=Infinity;
    anchors.forEach(a=>{ if(a.page!==r.page) return; const d=Math.abs(a.y-r.y); if(d<bestD){ bestD=d; best=a; } });
    if(best) best.pool.push(...r.items);
  });
  const joinCol=(pool,lo,hi)=> pool.filter(i=>i.x>=lo && i.x<hi)
    .sort((a,b)=> (b.y-a.y) || (a.x-b.x))
    .map(i=>String(i.str).trim()).filter(Boolean).join(' ').replace(/\s+/g,' ').trim();
  const out=[];
  for(const a of anchors){
    const name=joinCol(a.pool, descLeft, respLeft);
    if(!name || norm(name)==='description') continue;
    out.push({ name,
      startDate: pdfDate(a.dates[0].str), endDate: pdfDate((a.dates[1]||a.dates[0]).str),
      responsible: respLeft<Infinity?joinCol(a.pool, respLeft, deptLeft):'',
      department:  deptLeft<Infinity?joinCol(a.pool, deptLeft, dayLeft):'' });
  }
  return out;
}

$('of-import-pdf').onclick = () => $('of-file-pdf').click();
$('of-file-pdf').onchange = async e => {
  const file = e.target.files[0]; if (!file) return;
  const st = $('of-importstatus'); st.textContent='Reading PDF…'; st.className='import-status';
  let pdfjs;
  try {
    pdfjs = await import('https://cdn.jsdelivr.net/npm/pdfjs-dist@4.2.67/build/pdf.min.mjs');
    pdfjs.GlobalWorkerOptions.workerSrc = 'https://cdn.jsdelivr.net/npm/pdfjs-dist@4.2.67/build/pdf.worker.min.mjs';
  } catch (err){ console.error(err); st.textContent='Could not load the PDF reader (needs an internet connection).'; st.className='import-status'; return; }
  try {
    const doc = await pdfjs.getDocument({ data: await file.arrayBuffer() }).promise;
    const items=[];
    for (let p=1;p<=doc.numPages;p++){ const page=await doc.getPage(p); const tc=await page.getTextContent();
      const off=(p-1)*100000;
      tc.items.forEach(it=>{ if(it.str && it.str.trim()) items.push({ str:it.str, x:it.transform[4], y:it.transform[5]-off, page:p }); }); }
    const tasks = parseCriticalPathItems(items).map(t => ({
      name: t.name, startDate:t.startDate, endDate:t.endDate, responsible:t.responsible, department:t.department,
      type:'', status:computeAutoStatus(t.endDate), statusManual:false, milestone: false
    }));
    if (!tasks.length){ st.textContent='No tasks found in that PDF. Use the standard critical-path layout.'; st.className='import-status'; return; }
    stagedTasks = tasks;
    st.textContent = `\u2713 ${tasks.length} tasks ready (replaces existing on save).`; st.className='import-status ok';
  } catch (err){ console.error(err); st.textContent='Could not read that PDF. Use the standard critical-path PDF.'; st.className='import-status'; }
};
/* timezone-safe ISO (yyyy-mm-dd) from a Date or date-like string — uses local
   parts so dates never shift a day in +offset timezones. */
function toISO(v){ if(!v) return ''; const d=(v instanceof Date)?v:new Date(v); if(isNaN(d)) return '';
  return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`; }

function close(){ overlay.classList.remove('open'); }
$('of-close').onclick = close; $('of-cancel').onclick = close;
overlay.onclick = e => { if (e.target === overlay) close(); };

async function open(id){
  editingId = id || null; stagedTasks = [];
  $('of-title').textContent = editingId ? 'Edit Outlet' : 'Add New Outlet';
  ['of-name','of-code','of-drawings','of-maplink','of-remarks'].forEach(k => $(k).value = '');
  startDate.setValue(''); endDate.setValue('');
  activeMax = maxTranche(allOutlets);
  extra = [];
  buildTranche(1);
  selStatus = OUTLET_STATUSES[0]; renderStatus();
  RSM_STEPS.forEach(s => { rsmState[s.key]='Done'; rsmDates[s.key]=''; }); buildRsm();
  $('of-fab').innerHTML=''; $('of-sup').innerHTML='';
  $('of-importstatus').textContent='No critical path imported yet.'; $('of-importstatus').className='import-status';
  $('of-duration').textContent='—';

  if (editingId){
    try {
      const o = await getOutlet(editingId);
      if (o){
        $('of-name').value=o.name||''; $('of-code').value=o.code||'';
        $('of-title').textContent = o.name ? `Edit Outlet · ${o.name}` : 'Edit Outlet';
        activeMax = Math.max(maxTranche(allOutlets), Number(o.tranche)||0, TRANCHES.length);
        extra = [];
        buildTranche(o.tranche || 1);
        selStatus=o.status||OUTLET_STATUSES[0]; renderStatus();
        if (o.rsm){ RSM_STEPS.forEach(s => { if (o.rsm[s.key]) rsmState[s.key]=o.rsm[s.key]; rsmDates[s.key]=o.rsm[s.key+'Date']||''; }); buildRsm();
          startDate.setValue(o.rsm.startDate||''); endDate.setValue(o.rsm.endDate||''); refreshDur(); }
        (o.fabrication||[]).forEach(fabRow);
        (o.otherSuppliers||[]).forEach(supRow);
        $('of-drawings').value=o.drawingsLink||''; $('of-maplink').value=o.mapLink||''; $('of-remarks').value=o.remarks||'';
      }
    } catch(err){ console.error(err); }
  }
  /* NEW outlets start with the Fabrication & Work-Type sections completely
     blank — no default rows — so nothing empty is ever saved (an empty row
     would otherwise surface in the Fabrication Tracker as a blank record). */
  overlay.classList.add('open');
}

$('of-save').onclick = async () => {
  const name = $('of-name').value.trim();
  if (!name){ await window.uiAlert('Please enter an outlet name.', { type:'warn', title:'Missing name' }); return; }
  const rsmData = { startDate:startDate.getValue(), endDate:endDate.getValue() };
  RSM_STEPS.forEach(s => { if (s.key!=='advanceRelease') rsmData[s.key]=rsmState[s.key]; rsmData[s.key+'Date']=rsmDateEls[s.key].getValue()||''; });
  /* Guard: never persist an empty fabrication/work-type row. A row only
     counts if it carries real data (a supplier, a date, a note, a non-default
     stage or reschedule history) — otherwise it is dropped so the Fabrication
     Tracker never shows blank records. */
  const fabrication = [...$('of-fab').querySelectorAll('.repeat-row')].map(r => r._read())
    .filter(f => (f.suppliers && f.suppliers.length) || f.expectedDate
      || (f.note && f.note.trim()) || (f.stage && f.stage !== 'pending')
      || (Array.isArray(f.dateHistory) && f.dateHistory.length));
  const otherSuppliers = [...$('of-sup').querySelectorAll('.repeat-row')].map(r => r._read())
    .filter(s => s.suppliers && s.suppliers.length);
  const outlet = { name, code:$('of-code').value.trim(), tranche:Number(trancheSel.getValue())||1,
    status:selStatus, rsm:rsmData, fabrication, otherSuppliers,
    drawingsLink:$('of-drawings').value.trim(), mapLink:$('of-maplink').value.trim(), remarks:$('of-remarks').value.trim() };
  const btn = $('of-save'); btn.disabled=true; btn.style.opacity=.6;
  window.showBusy && window.showBusy('Saving outlet…');
  try {
    const newId = await saveOutlet(editingId, outlet);
    if (stagedTasks.length) await replaceOutletTasks(newId, stagedTasks);
    close();
  } catch (err){ console.error(err); window.uiAlert('Save failed: ' + err.message, { type:'danger', title:'Save failed' }); }
  finally { btn.disabled=false; btn.style.opacity=1; window.hideBusy && window.hideBusy(); }
};

window.openOutletForm = open;
