/* MOONSHOT — Timeline editor v4.  window.openTimelineEditor(outletId, mode)
   - single scroll (the task list only)
   - top-right toolbar: undo / redo (every change in the session, incl. typing),
     B / I / U, clear-formatting, text colour (swatches + spectrum bar + hex),
     super / subscript
   - row insert via the hover "+ insert" sitting exactly between two rows      */
import { TASK_STATUSES, supplierSections } from './constants.js';
import { getOutletTasks, replaceOutletTasks, getOutlet, computeAutoStatus } from './db.js';
import { getLive } from './catalog.js';
import { customSelect, customDate, multiSelect, STATUS_COLORS } from './ui.js';

const X     = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M18 6 6 18M6 6l12 12"/></svg>';
const TRASH = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg>';
const GRIP  = '<svg viewBox="0 0 24 24" fill="currentColor"><circle cx="9" cy="6" r="1.6"/><circle cx="15" cy="6" r="1.6"/><circle cx="9" cy="12" r="1.6"/><circle cx="15" cy="12" r="1.6"/><circle cx="9" cy="18" r="1.6"/><circle cx="15" cy="18" r="1.6"/></svg>';
const FLAG  = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1z"/><line x1="4" y1="22" x2="4" y2="15"/></svg>';
const CHECK = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><polyline points="22 4 12 14.01 9 11.01"/></svg>';
const UNDO  = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 14 4 9l5-5"/><path d="M4 9h11a5 5 0 0 1 0 10h-4"/></svg>';
const REDO  = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m15 14 5-5-5-5"/><path d="M20 9H9a5 5 0 0 0 0 10h4"/></svg>';
const CLEARFMT = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 7V5a1 1 0 0 1 1-1h13"/><path d="M9 20h6"/><path d="M13.5 4 9 20"/><path d="m3 3 18 18"/></svg>';
const PLUS  = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>';
const UP    = '<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" x2="12" y1="3" y2="15"/></svg>';
const ALIGN_L = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M3 6h18M3 12h12M3 18h15"/></svg>';
const ALIGN_C = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M3 6h18M6 12h12M5 18h14"/></svg>';
const ALIGN_R = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M3 6h18M9 12h12M6 18h15"/></svg>';

const SWATCHES = ['#1e211f','#09523f','#60bb47','#1565c0','#3b82f6','#b7791f','#e0a100','#c0392b','#e0245e','#8e44ad','#6c7771','#ffffff'];

const overlay = document.createElement('div');
overlay.className = 'modal-overlay';
overlay.innerHTML = `
  <div class="modal te2-modal" style="max-width:1180px;">
    <div class="modal__header te2-header">
      <div class="te2-titleblock"><h3 id="te-title">Edit Timeline</h3></div>
      <span class="te2-import__status" id="te-imp-status"></span>
      <div class="te2-import" id="te-import">
        <button type="button" id="te-imp-xlsx" title="Import critical path from an Excel file">${UP}<span>Import Excel</span></button>
        <button type="button" id="te-imp-pdf" title="Import critical path from a PDF file">${UP}<span>Import PDF</span></button>
        <input type="file" id="te-imp-xlsx-file" accept=".xlsx,.xls" hidden>
        <input type="file" id="te-imp-pdf-file" accept="application/pdf,.pdf" hidden>
      </div>
      <div class="te2-toolbar" id="te-tools">
          <button type="button" data-act="undo" title="Undo">${UNDO}</button>
          <button type="button" data-act="redo" title="Redo">${REDO}</button>
          <span class="sep"></span>
          <button type="button" data-cmd="bold" title="Bold" style="font-weight:800;">B</button>
          <button type="button" data-cmd="italic" title="Italic" style="font-style:italic;font-family:Georgia,serif;">I</button>
          <button type="button" data-cmd="underline" title="Underline" style="text-decoration:underline;">U</button>
          <button type="button" data-cmd="strikeThrough" title="Strikethrough" style="text-decoration:line-through;">S</button>
          <button type="button" data-act="clearfmt" title="Clear formatting">${CLEARFMT}</button>
          <div class="te2-color" id="te-color">
            <button type="button" data-act="color" title="Text colour"><span class="te2-color__a">A</span><span class="te2-color__bar" id="te-colorbar"></span></button>
            <div class="te2-color__pop" id="te-colorpop" hidden>
              <div class="te2-color__sw" id="te-swatches"></div>
              <div class="te2-color__more">
                <span class="te2-color__more-lbl">More colours</span>
                <button type="button" class="te2-spectrum" id="te-spectrum" title="Open colour picker"></button>
                <button type="button" class="te2-eyedrop" id="te-eyedrop" title="Pick a colour from the screen"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m2 22 1-1h3l9-9"/><path d="M3 21v-3l9-9"/><path d="M18 3a2.83 2.83 0 0 1 4 4L16 13l-4-4Z"/></svg></button>
              </div>
              <div class="te2-adv" id="te-adv" hidden>
                <div class="te2-sv" id="te-sv"><span class="te2-sv__cur" id="te-sv-cur"></span></div>
                <div class="te2-hue" id="te-hue"><span class="te2-hue__thumb" id="te-hue-thumb"></span></div>
              </div>
              <div class="te2-color__hex">
                <span class="te2-color__hex-chip" id="te-hexchip"></span>
                <input type="text" id="te-hex" placeholder="#RRGGBB" maxlength="7" spellcheck="false">
                <button type="button" id="te-hexapply">Apply</button>
              </div>
            </div>
          </div>
          <span class="sep"></span>
          <button type="button" data-cmd="superscript" title="Superscript">x<sup>2</sup></button>
          <button type="button" data-cmd="subscript" title="Subscript">x<sub>2</sub></button>
          <span class="sep"></span>
          <button type="button" data-cmd="justifyLeft" title="Align left">${ALIGN_L}</button>
          <button type="button" data-cmd="justifyCenter" title="Align center">${ALIGN_C}</button>
          <button type="button" data-cmd="justifyRight" title="Align right">${ALIGN_R}</button>
      </div>
    </div>
    <div class="modal__body">
      <div class="te2-list">
        <div class="te2-grid te2-head">
          <div></div><div>#</div><div>Start</div><div>End</div><div class="l">Task Description</div>
          <div>Responsible</div><div>Department</div><div>Supplier</div><div>Status</div><div></div>
        </div>
        <div id="te-rows"></div>
      </div>
    </div>
    <div class="modal__footer">
      <button class="btn btn--ghost" id="te-cancel">Cancel</button>
      <button class="btn btn--primary" id="te-save">${CHECK} Save Timeline</button>
    </div>
  </div>`;
document.body.appendChild(overlay);

const $ = id => document.getElementById(id);
const container = $('te-rows');
let outletId = null, dragRow = null;

/* ---------- rich-text: track last editable + selection so toolbar works ---------- */
let lastEditable = null, savedRange = null;
document.addEventListener('selectionchange', () => {
  const sel = document.getSelection(); if(!sel || !sel.rangeCount) return;
  let n = sel.getRangeAt(0).commonAncestorContainer; n = n.nodeType===3 ? n.parentElement : n;
  const ed = n && n.closest && n.closest('.te2-edit');
  if(ed && overlay.contains(ed)){ lastEditable = ed; savedRange = sel.getRangeAt(0).cloneRange(); }
});
function focusBack(){
  if(!lastEditable) return false;
  lastEditable.focus();
  if(savedRange){ const sel=document.getSelection(); sel.removeAllRanges(); sel.addRange(savedRange); }
  return true;
}
function syncRange(){ const sel=document.getSelection(); if(sel.rangeCount) savedRange=sel.getRangeAt(0).cloneRange(); }

/* a formatting command counts as a discrete, undoable step */
function applyCmd(cmd){ if(!focusBack()) return; withHistory(()=>{ document.execCommand(cmd, false, null); syncRange(); }); }
function applyColor(hex){ if(!focusBack()) return; withHistory(()=>{ document.execCommand('foreColor', false, hex); syncRange(); });
  $('te-colorbar').style.background = hex; }
function clearFormatting(){ if(!focusBack()) return; withHistory(()=>{ document.execCommand('removeFormat', false, null); syncRange(); }); }

/* ---------- undo / redo history (snapshots of every row's data) ---------- */
let undoStack=[], redoStack=[];
let committed=null, groupTimer=null;

function snapshot(){ return [...container.querySelectorAll('.te2-row')].map(r=>r._get()); }
function restore(arr){ container.innerHTML=''; (arr||[]).forEach(d=>container.appendChild(buildRow(d))); layout(); }
function pushUndo(state){ undoStack.push(state); if(undoStack.length>120) undoStack.shift(); redoStack=[]; updHist(); }
function setBaseline(){ committed = snapshot(); }

/* continuous edits (typing in a field) — grouped into one undo step per burst */
function noteEdit(){
  if(groupTimer===null) pushUndo(committed || snapshot());   // record the pre-edit state once per burst
  clearTimeout(groupTimer);
  groupTimer = setTimeout(()=>{ groupTimer=null; setBaseline(); }, 500);
}
/* discrete change (delete / insert / reorder / formatting) — one step, applied now */
function withHistory(mutator){
  if(groupTimer){ clearTimeout(groupTimer); groupTimer=null; setBaseline(); }
  pushUndo(snapshot());
  mutator();
  setBaseline();
}
function doUndo(){ if(!undoStack.length) return; if(groupTimer){ clearTimeout(groupTimer); groupTimer=null; }
  redoStack.push(snapshot()); const s=undoStack.pop(); restore(s); committed=s; updHist(); }
function doRedo(){ if(!redoStack.length) return; undoStack.push(snapshot()); const s=redoStack.pop(); restore(s); committed=s; updHist(); }
function updHist(){ const u=$('te-tools').querySelector('[data-act=undo]'), r=$('te-tools').querySelector('[data-act=redo]');
  u.disabled=!undoStack.length; r.disabled=!redoStack.length; }

function cell(child){ const d=document.createElement('div'); if(child) d.appendChild(child); return d; }
function clearMarks(){ container.querySelectorAll('.drop-above,.drop-below').forEach(r=>r.classList.remove('drop-above','drop-below')); }

function buildRow(t = {}){
  const row = document.createElement('div'); row.className = 'te2-grid te2-row';

  const handle = document.createElement('div'); handle.className='te2-handle'; handle.innerHTML=GRIP; handle.title='Drag to reorder';
  const num = document.createElement('div'); num.className='te2-num'; num.innerHTML='<span></span>';
  const start = customDate({ value: t.startDate || '', onChange: () => noteEdit() });
  const statusSel = customSelect({ options: TASK_STATUSES, value: t.status || '', colors: STATUS_COLORS, clearable:true, placeholder:'Select', onChange: () => { statusSel.dataset.touched='1'; noteEdit(); } });
  const end = customDate({ value: t.endDate || '', onChange: v => { if (statusSel.dataset.touched!=='1') statusSel.setValue(computeAutoStatus(v)); noteEdit(); } });
  const edit = document.createElement('div'); edit.className='te2-edit'; edit.contentEditable='true'; edit.innerHTML = t.name || '';
  edit.addEventListener('input', noteEdit);

  /* Milestone flag toggle lives at the END of the description field (no separate
     column). It is a purely manual mark: clicking it flags this task as a
     milestone and lights the flag green. The description stays free text either
     way — flagging never changes or replaces what was typed/imported. */
  const mile = document.createElement('button'); mile.type='button'; mile.className='te2-mile'; mile.title='Mark as milestone';
  mile.innerHTML = FLAG;

  const isMile = () => mile.classList.contains('on');
  if (t.milestone) mile.classList.add('on');

  mile.addEventListener('mousedown', e=>e.preventDefault());
  mile.onclick = () => { withHistory(()=>{ mile.classList.toggle('on'); }); };

  const descCell = document.createElement('div'); descCell.className='te2-desccell';
  descCell.append(edit, mile);
  const resp = document.createElement('input'); resp.placeholder='Person'; resp.value = t.responsible || ''; resp.addEventListener('input', noteEdit);
  const dept = document.createElement('input'); dept.placeholder='Dept'; dept.value = t.department || ''; dept.addEventListener('input', noteEdit);
  const type = multiSelect({ sections: supplierSections(getLive()), value: t.suppliers || [], placeholder: 'Suppliers', onChange: () => noteEdit() });
  if (t.statusManual) statusSel.dataset.touched = '1';

  const act = document.createElement('div'); act.className='te2-act';
  const del = document.createElement('button'); del.type='button'; del.className='del'; del.title='Delete'; del.innerHTML=TRASH;
  del.onclick=()=>{ withHistory(()=>{ row.remove(); layout(); }); };
  act.appendChild(del);

  row.append(handle, num, cell(start), cell(end), descCell, cell(resp), cell(dept), cell(type), cell(statusSel), act);

  /* drag & drop via handle */
  let started=false;
  handle.onmousedown = () => { row.draggable = true; started=false; };
  handle.onmouseup   = () => setTimeout(()=>{ if(!started) row.draggable=false; }, 0);
  row.ondragstart = e => { started=true; if(groupTimer){ clearTimeout(groupTimer); groupTimer=null; setBaseline(); } pushUndo(snapshot()); dragRow=row; row.classList.add('dragging'); e.dataTransfer.effectAllowed='move'; try{ e.dataTransfer.setData('text/plain',''); }catch(_){} };
  row.ondragend   = () => { row.classList.remove('dragging'); row.draggable=false; clearMarks(); layout(); setBaseline(); };
  row.ondragover  = e => { if(!dragRow||dragRow===row) return; e.preventDefault(); const r=row.getBoundingClientRect(); const before=(e.clientY-r.top)<r.height/2; clearMarks(); row.classList.add(before?'drop-above':'drop-below'); };
  row.ondrop      = e => { if(!dragRow||dragRow===row) return; e.preventDefault(); const r=row.getBoundingClientRect(); const before=(e.clientY-r.top)<r.height/2; clearMarks(); if(before) container.insertBefore(dragRow,row); else container.insertBefore(dragRow,row.nextSibling); layout(); };

  row._get = () => {
    const on = isMile();
    /* the description is always free rich text — a milestone is simply a task
       that also carries the flag; its text is never rewritten */
    const txt = (edit.textContent||'').trim();
    const name = txt ? edit.innerHTML.trim() : '';
    return { name, startDate: start.getValue()||'', endDate: end.getValue()||'',
      responsible: resp.value.trim(), department: dept.value.trim(),
      suppliers: type.getValues(), status: statusSel.getValue()||'', statusManual: statusSel.dataset.touched==='1',
      milestone: on };
  };
  return row;
}

function insertRow(beforeRow){ withHistory(()=>{ const r=buildRow({}); if(beforeRow) container.insertBefore(r,beforeRow); else container.appendChild(r); layout(); }); }

/* a hover-seam between two rows: shows a horizontal line + a small centred +
   button that inserts a row exactly at that boundary (beforeRow=null => end) */
function makeSeam(beforeRow){
  const seam=document.createElement('div'); seam.className='te2-seam';
  seam.innerHTML=`<div class="te2-seam__hit"><div class="te2-seam__line"></div><button type="button" class="te2-seam__btn" title="Insert task here">${PLUS}</button></div>`;
  const btn=seam.querySelector('.te2-seam__btn');
  btn.addEventListener('mousedown', e=>e.preventDefault());
  btn.onclick=()=>insertRow(beforeRow);
  return seam;
}
function layout(){
  container.querySelectorAll('.te2-seam').forEach(s=>s.remove());
  const rows=[...container.querySelectorAll('.te2-row')];
  rows.forEach((r,i)=>{
    r.querySelector('.te2-num span').textContent=i+1;
    container.insertBefore(makeSeam(r), r);          // seam above each row
  });
  container.appendChild(makeSeam(null));             // trailing seam (append at end)
}

/* ---------- toolbar wiring ---------- */
const tools = $('te-tools');
tools.querySelectorAll('button[data-cmd],button[data-act]').forEach(b=>{
  b.addEventListener('mousedown', e=>e.preventDefault());   // keep selection in the editable
});
tools.querySelectorAll('button[data-cmd]').forEach(b=>{ b.onclick=()=>applyCmd(b.dataset.cmd); });
tools.querySelector('[data-act=undo]').onclick = doUndo;
tools.querySelector('[data-act=redo]').onclick = doRedo;
tools.querySelector('[data-act=clearfmt]').onclick = clearFormatting;

/* ---------- colour popover: swatches + "More colours" trigger + eyedropper + advanced HSV picker + hex ---------- */
const colorWrap=$('te-color'), colorPop=$('te-colorpop'), swWrap=$('te-swatches');
const adv=$('te-adv'), svBox=$('te-sv'), svCur=$('te-sv-cur'), hueBar=$('te-hue'), hueThumb=$('te-hue-thumb');
SWATCHES.forEach(c=>{ const s=document.createElement('button'); s.type='button'; s.className='sw'; s.style.background=c; s.title=c;
  s.addEventListener('mousedown', e=>e.preventDefault());
  s.onclick=()=>{ applyColor(c); setHexPreview(c); closeColor(); }; swWrap.appendChild(s); });

function openColor(){ colorPop.hidden=false; }
function closeColor(){ colorPop.hidden=true; adv.hidden=true; }
colorWrap.querySelector('[data-act=color]').onclick=()=>{ colorPop.hidden ? openColor() : closeColor(); };

/* colour maths (HSV <-> hex) */
const clamp01 = x => Math.max(0, Math.min(1, x));
function hsvToRgb(h,s,v){ const c=v*s, x=c*(1-Math.abs((h/60)%2-1)), m=v-c; let r,g,b;
  if(h<60){[r,g,b]=[c,x,0];} else if(h<120){[r,g,b]=[x,c,0];} else if(h<180){[r,g,b]=[0,c,x];}
  else if(h<240){[r,g,b]=[0,x,c];} else if(h<300){[r,g,b]=[x,0,c];} else {[r,g,b]=[c,0,x];}
  return [Math.round((r+m)*255),Math.round((g+m)*255),Math.round((b+m)*255)]; }
const rgbToHex = (r,g,b) => '#'+[r,g,b].map(v=>v.toString(16).padStart(2,'0')).join('');
const hsvToHex = (h,s,v) => rgbToHex(...hsvToRgb(h,s,v));
function hexToRgb(hex){ const m=hex.replace('#',''); return [parseInt(m.slice(0,2),16)||0,parseInt(m.slice(2,4),16)||0,parseInt(m.slice(4,6),16)||0]; }
function rgbToHsv(r,g,b){ r/=255;g/=255;b/=255; const mx=Math.max(r,g,b),mn=Math.min(r,g,b),d=mx-mn;
  let h=0; if(d){ if(mx===r)h=((g-b)/d)%6; else if(mx===g)h=(b-r)/d+2; else h=(r-g)/d+4; h*=60; if(h<0)h+=360; }
  return [h, mx?d/mx:0, mx]; }

let pick={h:150,s:.6,v:.7};
function renderSV(){ svBox.style.background =
  `linear-gradient(to top, #000, rgba(0,0,0,0)), linear-gradient(to right, #fff, hsl(${pick.h},100%,50%))`;
  svCur.style.left=(pick.s*100)+'%'; svCur.style.top=((1-pick.v)*100)+'%'; }
function renderHue(){ hueThumb.style.left=(pick.h/360*100)+'%'; }
function renderPreview(){ setHexPreview(hsvToHex(pick.h,pick.s,pick.v)); }
function renderPicker(){ renderSV(); renderHue(); renderPreview(); }
function syncFromHex(hex){ const [h,s,v]=rgbToHsv(...hexToRgb(hex)); pick={h,s,v}; renderPicker(); }

/* the spectrum bar is a trigger that opens / closes the advanced picker */
$('te-spectrum').addEventListener('mousedown', e=>e.preventDefault());
$('te-spectrum').onclick=()=>{
  if(adv.hidden){ const v=($('te-hex').value||'').trim(); if(/^#[0-9a-fA-F]{6}$/.test(v)) syncFromHex(v); else renderPicker(); adv.hidden=false; }
  else adv.hidden=true;
};

/* SV square + hue slider drag (preview only; Apply commits) */
function svFromEvent(e){ const r=svBox.getBoundingClientRect(); pick.s=clamp01((e.clientX-r.left)/r.width); pick.v=clamp01(1-(e.clientY-r.top)/r.height); renderSV(); renderPreview(); }
function hueFromEvent(e){ const r=hueBar.getBoundingClientRect(); pick.h=clamp01((e.clientX-r.left)/r.width)*360; renderSV(); renderHue(); renderPreview(); }
let svDrag=false, hueDrag=false;
svBox.addEventListener('mousedown', e=>{ e.preventDefault(); svDrag=true; svFromEvent(e); });
hueBar.addEventListener('mousedown', e=>{ e.preventDefault(); hueDrag=true; hueFromEvent(e); });
document.addEventListener('mousemove', e=>{ if(svDrag) svFromEvent(e); else if(hueDrag) hueFromEvent(e); });
document.addEventListener('mouseup', ()=>{ svDrag=false; hueDrag=false; });

/* eyedropper — native EyeDropper API where supported */
const eyedrop=$('te-eyedrop');
if(window.EyeDropper){
  eyedrop.addEventListener('mousedown', e=>e.preventDefault());
  eyedrop.onclick=async ()=>{ try{ const { sRGBHex }=await new EyeDropper().open(); applyColor(sRGBHex); setHexPreview(sRGBHex); syncFromHex(sRGBHex); closeColor(); }catch(_){} };
} else { eyedrop.style.display='none'; }

/* hex field + live preview chip + Apply */
function setHexPreview(hex){ $('te-hexchip').style.background=hex; $('te-hex').value=hex; }
$('te-hexapply').addEventListener('mousedown', e=>e.preventDefault());
$('te-hexapply').onclick=()=>{ let v=($('te-hex').value||'').trim(); if(/^#?[0-9a-fA-F]{6}$/.test(v)){ if(v[0]!=='#') v='#'+v; applyColor(v); setHexPreview(v); closeColor(); } };
$('te-hex').addEventListener('input', e=>{ let v=e.target.value.trim(); if(/^#?[0-9a-fA-F]{6}$/.test(v)){ if(v[0]!=='#') v='#'+v; $('te-hexchip').style.background=v; if(!adv.hidden) syncFromHex(v); } });
$('te-hex').addEventListener('keydown', e=>{ if(e.key==='Enter'){ e.preventDefault(); $('te-hexapply').click(); } });
document.addEventListener('mousedown', e=>{ if(!colorWrap.contains(e.target)) closeColor(); });
setHexPreview('#1e211f');

function close(){ closeColor(); overlay.classList.remove('open'); }
$('te-cancel').onclick = close;
overlay.onclick = e => { if (e.target === overlay) close(); };

async function open(id, mode='edit'){
  outletId = id; container.innerHTML=''; undoStack=[]; redoStack=[]; groupTimer=null; committed=null; updHist(); lastEditable=null; savedRange=null;
  { const s=$('te-imp-status'); if(s){ s.textContent=''; s.className='te2-import__status'; } }
  let outletName=''; try { const o=await getOutlet(id); outletName=o?.name||''; } catch(e){ console.error(e); }
  $('te-title').textContent = outletName || (mode==='create'?'Create Timeline':'Edit Timeline');
  if (mode==='edit'){
    try { const tasks=await getOutletTasks(id); if(tasks.length) tasks.forEach(t=>container.appendChild(buildRow(t))); else container.appendChild(buildRow({})); }
    catch(e){ console.error(e); container.appendChild(buildRow({})); }
  } else { for(let i=0;i<3;i++) container.appendChild(buildRow({})); }
  layout();
  setBaseline();
  overlay.classList.add('open');
}

$('te-save').onclick = async () => {
  const tasks = [...container.querySelectorAll('.te2-row')].map(r=>r._get()).filter(t=>t.name);
  const btn=$('te-save'); btn.disabled=true; btn.style.opacity=.6;
  window.showBusy && window.showBusy('Saving timeline…');
  try { await replaceOutletTasks(outletId, tasks); close(); }
  catch(err){ console.error(err); window.uiAlert('Save failed: '+err.message, { type:'danger', title:'Save failed' }); }
  finally { btn.disabled=false; btn.style.opacity=1; window.hideBusy && window.hideBusy(); }
};

/* keyboard undo / redo while editing in the modal */
overlay.addEventListener('keydown', e=>{
  if((e.ctrlKey||e.metaKey) && e.key.toLowerCase()==='z' && e.shiftKey){ e.preventDefault(); doRedo(); }
  else if((e.ctrlKey||e.metaKey) && e.key.toLowerCase()==='y'){ e.preventDefault(); doRedo(); }
  else if((e.ctrlKey||e.metaKey) && e.key.toLowerCase()==='z'){ e.preventDefault(); doUndo(); }
});

/* ---------------- critical-path import (Excel + PDF) ---------------- */
function impToISO(v){ if(!v) return ''; const d=(v instanceof Date)?v:new Date(v); if(isNaN(d)) return '';
  return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`; }
const _MON={jan:0,feb:1,mar:2,apr:3,may:4,jun:5,jul:6,aug:7,sep:8,sept:8,oct:9,nov:10,dec:11};
const _DATE_RE=/^\d{1,2}-[A-Za-z]{3,4}-\d{2,4}$/;
function impPdfDate(s){ const m=String(s||'').trim().match(/^(\d{1,2})-([A-Za-z]{3,4})-(\d{2,4})$/); if(!m) return '';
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
      startDate: impPdfDate(a.dates[0].str), endDate: impPdfDate((a.dates[1]||a.dates[0]).str),
      responsible: respLeft<Infinity?joinCol(a.pool, respLeft, deptLeft):'',
      department:  deptLeft<Infinity?joinCol(a.pool, deptLeft, dayLeft):'' });
  }
  return out;
}
function impStatus(msg, ok){ const s=$('te-imp-status'); if(s){ s.textContent=msg||''; s.className='te2-import__status'+(ok?' ok':''); } }
function applyImported(parsed){
  /* Every task on the imported critical path comes in verbatim as an ordinary
     task — nothing is auto-flagged as a milestone and no description is ever
     rewritten. Milestones are marked manually afterwards with the flag icon.
     The imported set fully replaces whatever was in the editor (old rows out,
     new rows in); Save then persists that same replacement to the database. */
  const tasks=(parsed||[]).map(t=>({
    name: t.name || '', startDate:t.startDate||'', endDate:t.endDate||'',
    responsible:t.responsible||'', department:t.department||'', suppliers:[],
    status:computeAutoStatus(t.endDate||''), statusManual:false, milestone:false
  }));
  if(!tasks.length) return 0;
  pushUndo(snapshot()); restore(tasks); committed=snapshot(); updHist();
  return tasks.length;
}
$('te-imp-xlsx').onclick = () => $('te-imp-xlsx-file').click();
$('te-imp-xlsx-file').onchange = async e => {
  const file=e.target.files[0]; if(!file) return; impStatus('Reading Excel\u2026');
  try {
    const XLSX = await import('https://cdn.sheetjs.com/xlsx-0.20.3/package/xlsx.mjs');
    const wb = XLSX.read(await file.arrayBuffer(), { cellDates:true });
    const rows = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header:1, raw:false, blankrows:false });
    const norm = s => (s==null?'':String(s)).trim().toLowerCase();
    let h = rows.findIndex(r => Array.isArray(r) && r.some(c => norm(c)==='description')); if(h===-1) h=2;
    const hdr = rows[h]||[];
    const find=(...names)=>{ for(let i=0;i<hdr.length;i++){ if(names.includes(norm(hdr[i]))) return i; } return -1; };
    let cDesc=find('description'), cResp=find('responsibility','responsible'), cDept=find('department','dept');
    let cStart=-1, cEnd=-1;
    for(let r=0;r<=h;r++){ const rr=rows[r]||[]; for(let i=0;i<rr.length;i++){ const v=norm(rr[i]); if(cStart<0&&v==='start date')cStart=i; if(cEnd<0&&v==='end date')cEnd=i; } }
    if(cStart<0)cStart=0; if(cEnd<0)cEnd=1; if(cDesc<0)cDesc=4;
    const parsed=[];
    for(let i=h+1;i<rows.length;i++){ const r=rows[i]||[]; const desc=(r[cDesc]||'').toString().trim(); if(!desc) continue;
      parsed.push({ name:desc, startDate:impToISO(r[cStart]), endDate:impToISO(r[cEnd]),
        responsible: cResp>=0?(r[cResp]||'').toString().trim():'', department: cDept>=0?(r[cDept]||'').toString().trim():'' }); }
    const n=applyImported(parsed);
    impStatus(n?`\u2713 Imported ${n} tasks`:'No tasks found in that file.', !!n);
  } catch(err){ console.error(err); impStatus('Could not read that Excel file.'); }
  finally { e.target.value=''; }
};
$('te-imp-pdf').onclick = () => $('te-imp-pdf-file').click();
$('te-imp-pdf-file').onchange = async e => {
  const file=e.target.files[0]; if(!file) return; impStatus('Reading PDF\u2026');
  let pdfjs;
  try {
    pdfjs = await import('https://cdn.jsdelivr.net/npm/pdfjs-dist@4.2.67/build/pdf.min.mjs');
    pdfjs.GlobalWorkerOptions.workerSrc = 'https://cdn.jsdelivr.net/npm/pdfjs-dist@4.2.67/build/pdf.worker.min.mjs';
  } catch(err){ console.error(err); impStatus('Could not load the PDF reader (needs internet).'); e.target.value=''; return; }
  try {
    const doc = await pdfjs.getDocument({ data: await file.arrayBuffer() }).promise;
    const items=[];
    for(let p=1;p<=doc.numPages;p++){ const page=await doc.getPage(p); const tc=await page.getTextContent(); const off=(p-1)*100000;
      tc.items.forEach(it=>{ if(it.str&&it.str.trim()) items.push({ str:it.str, x:it.transform[4], y:it.transform[5]-off, page:p }); }); }
    const n=applyImported(parseCriticalPathItems(items));
    impStatus(n?`\u2713 Imported ${n} tasks`:'No tasks found in that PDF.', !!n);
  } catch(err){ console.error(err); impStatus('Could not read that PDF.'); }
  finally { e.target.value=''; }
};

window.openTimelineEditor = open;
