/* ============================================================
   MOONSHOT — Milestone table.  window.openMilestoneTable({outlets, tasks})
   Rows  = the milestone tasks that actually exist in the data — every task a
           user has flagged as a milestone (via the flag icon in the timeline
           editor). Nothing is hardcoded: the rows are derived live from the
           flagged tasks of the outlets currently shown, in date order.
   Cols  = outlets (defaults to the tranche busiest around today;
           add / remove / drag to reorder)
   Cells = every date that milestone runs at that outlet:
             · continuous days collapse into a range   → "18–26 Jun"
             · separate occurrences are comma-listed   → "12 Jul, 30 Jul"
             · completed dates are greyed + bold italic
   Exports exactly what's on screen as PNG, A4-landscape PDF, or Excel.
   ============================================================ */
import { trancheList } from './constants.js';
import { customSelect, outletColor, fitAll } from './ui.js';

const X     = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M18 6 6 18M6 6l12 12"/></svg>';
const XS    = '<svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round"><path d="M18 6 6 18M6 6l12 12"/></svg>';
const PLUS  = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>';
const DOWN  = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>';
const TICK  = '<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>';

const MON3 = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
const $  = id => document.getElementById(id);
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const parseISO = s => { const d = new Date(String(s) + 'T00:00:00'); return isNaN(d) ? null : d; };
const isoOf = d => `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
const addDaysISO = (iso, n) => { const d = parseISO(iso); if(!d) return iso; d.setDate(d.getDate()+n); return isoOf(d); };

/* A milestone's description can carry rich-text markup (B/I/U) from the timeline
   editor, so `plainName` strips it to clean display text and `msKey` reduces it
   to a case/punctuation-insensitive key. Two tasks are the "same milestone" when
   their keys match, which is how identical milestones line up into one row
   across outlets — e.g. "Project Handover" and "project handover." */
function plainName(s){
  const d = document.createElement('div');
  d.innerHTML = String(s == null ? '' : s).replace(/&nbsp;/gi, ' ');
  return (d.textContent || '').replace(/\s+/g, ' ').trim();
}
function msKey(s){
  return plainName(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}

/* Derive the milestone rows shown for a given set of outlet columns: every
   distinct flagged-milestone description among those outlets' tasks, ordered by
   its earliest start date (undated ones fall to the bottom, then alphabetical).
   Rows come straight from the database tasks — never a hardcoded list. */
function milestoneNamesFor(outletIds){
  const shown = new Set(outletIds);
  const map = new Map();   // key -> { label, minStart }
  tasks.forEach(t => {
    if (!t.milestone || !shown.has(t.outletRef)) return;
    const label = plainName(t.name); if (!label) return;
    const k = msKey(label); if (!k) return;
    const s = t.startDate || '';
    const cur = map.get(k);
    if (!cur) map.set(k, { label, minStart: s || '9999-99-99' });
    else if (s && s < cur.minStart) cur.minStart = s;
  });
  return [...map.values()]
    .sort((a, b) => a.minStart.localeCompare(b.minStart) || a.label.localeCompare(b.label))
    .map(x => x.label);
}

/* "Exported on: Sunday, 12th Jul 2026, 08:54" — same wording as the timeline export */
const ordinal = n => { const v = n % 100; return n + (['th','st','nd','rd'][(v-20)%10] || ['th','st','nd','rd'][v] || 'th'); };
function exportedStr(){
  const d = new Date();
  const wd  = d.toLocaleDateString('en-GB', { weekday:'long' });
  const mon = d.toLocaleDateString('en-GB', { month:'short' });
  const hh = String(d.getHours()).padStart(2,'0'), mm = String(d.getMinutes()).padStart(2,'0');
  return `Exported on: ${wd}, ${ordinal(d.getDate())} ${mon} ${d.getFullYear()}, ${hh}:${mm}`;
}

/* hsl -> hex, so the outlet accents can be reused as Excel cell fills */
function hslHex(h, s, l){
  s /= 100; l /= 100;
  const k = n => (n + h/30) % 12;
  const a = s * Math.min(l, 1 - l);
  const f = n => l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
  const to = v => Math.round(255 * v).toString(16).padStart(2, '0');
  return (to(f(0)) + to(f(8)) + to(f(4))).toUpperCase();
}
function outletHex(id){
  const m = /hsl\((\d+)/.exec(outletColor(id).bg);
  const hue = m ? Number(m[1]) : 140;
  return { bg: hslHex(hue, 62, 90), fg: hslHex(hue, 45, 30) };
}

/* ---------- fixed table geometry ----------
   Every column has an explicit pixel width and every row an explicit height.
   Nothing here is content-driven, so removing an outlet never re-flows the
   remaining columns and a long date string never grows a cell — the text
   shrinks instead (see fitAll below). */
const COL_MS  = 240;   // frozen milestone column
const COL_OUT = 150;   // every outlet column, identical

/* ---------- state ---------- */
let outlets = [], tasks = [];
let cols = [];            // ordered outlet ids currently shown
let tranche = 1;
let custom = false;       // true once the user hand-picks outlets -> no longer "a tranche"
let trSel = null;

const overlay = document.createElement('div');
overlay.className = 'modal-overlay mst-overlay';
overlay.innerHTML = `
  <div class="modal mst-modal" style="max-width:1180px;">
    <div class="modal__header mst-header">
      <div class="mst-titleblock"><h3>Milestone Dates</h3><p id="mst-sub"></p></div>
      <div class="mst-tools" id="mst-tools">
        <div class="mst-tranche" id="mst-tranche"></div>
        <div class="mst-addwrap">
          <button type="button" class="mst-btn" id="mst-addbtn">${PLUS}<span>Add Outlets</span></button>
          <div class="mst-addpop" id="mst-addpop" hidden>
            <div class="mst-addpop__list" id="mst-addlist"></div>
            <div class="mst-addpop__foot">
              <button type="button" class="btn btn--primary mst-addpop__go" id="mst-addgo" disabled>Add</button>
            </div>
          </div>
        </div>
        <span class="mst-sep"></span>
        <button type="button" class="mst-btn" id="mst-export">${DOWN}<span>Export Table</span></button>
      </div>
      <button class="modal__close" id="mst-close">${X}</button>
    </div>
    <div class="modal__body mst-body">
      <div class="mst-scroll" id="mst-scroll"></div>
    </div>
    <div class="mst-statusbar"><span class="mst-status" id="mst-status"></span></div>
  </div>`;
document.body.appendChild(overlay);

/* outlet-name tooltip — same behaviour as the timeline's #name-tip */
const tip = document.createElement('div');
tip.id = 'mst-tip';
document.body.appendChild(tip);
function wireTips(root){
  root.querySelectorAll('[data-full]').forEach(el => {
    el.onmouseenter = () => {
      if (el.scrollWidth <= el.clientWidth + 0.5) return;   // only when actually clipped
      tip.textContent = el.dataset.full; tip.style.display = 'block';
    };
    el.onmousemove = e => {
      tip.style.top = (e.clientY + 16) + 'px';
      const w = tip.offsetWidth;
      tip.style.left = (e.clientX + w + 24 > window.innerWidth ? e.clientX - w - 14 : e.clientX + 14) + 'px';
    };
    el.onmouseleave = () => { tip.style.display = 'none'; };
  });
}

/* the calendar hides its floating button while the table is open */
function announce(open){
  try { window.dispatchEvent(new CustomEvent('milestone-table-toggle', { detail:{ open } })); } catch(_){}
}
function close(){ overlay.classList.remove('open'); hideAddPop(); announce(false); }
$('mst-close').onclick = close;
overlay.onclick = e => { if (e.target === overlay) close(); };

function status(msg, ok){
  const s = $('mst-status');
  s.textContent = msg || '';
  s.className = 'mst-status' + (ok ? ' ok' : '');
}

/* ---------- cell maths ----------
   All tasks for (outlet × milestone) become date intervals; overlapping or
   back-to-back intervals merge into one continuous range. An interval counts
   as completed only when every task feeding it is Completed. */
function cellIntervals(outletId, ms){
  const key = msKey(ms);
  const iv = tasks
    .filter(t => t.outletRef === outletId && t.milestone && t.startDate && msKey(t.name) === key)
    .map(t => ({ s: t.startDate, e: t.endDate || t.startDate, done: t.status === 'Completed' }))
    .filter(x => parseISO(x.s))
    .map(x => (x.e && x.e >= x.s) ? x : { ...x, e: x.s });

  iv.sort((a, b) => a.s.localeCompare(b.s) || a.e.localeCompare(b.e));

  const merged = [];
  iv.forEach(x => {
    const last = merged[merged.length - 1];
    if (last && x.s <= addDaysISO(last.e, 1)) {          // continuous → extend the range
      if (x.e > last.e) last.e = x.e;
      last.done = last.done && x.done;
    } else {
      merged.push({ s: x.s, e: x.e, done: x.done });     // a separate occurrence
    }
  });
  return merged;
}

function fmtIv(iv){
  const a = parseISO(iv.s), b = parseISO(iv.e);
  if (!a || !b) return '';
  if (iv.s === iv.e) return `${a.getDate()} ${MON3[a.getMonth()]}`;
  if (a.getMonth() === b.getMonth() && a.getFullYear() === b.getFullYear())
    return `${a.getDate()}–${b.getDate()} ${MON3[b.getMonth()]}`;         // 18–26 Jun
  return `${a.getDate()} ${MON3[a.getMonth()]} – ${b.getDate()} ${MON3[b.getMonth()]}`;   // 30 Jun – 15 Jul
}
const cellText = (outletId, ms) => {
  const l = cellIntervals(outletId, ms);
  return l.length ? l.map(fmtIv).join(', ') : '';
};
const cellDone = (outletId, ms) => {
  const l = cellIntervals(outletId, ms);
  return l.length > 0 && l.every(x => x.done);
};
function cellHtml(outletId, ms){
  const list = cellIntervals(outletId, ms);
  if (!list.length) return '<span class="mst-dash">·</span>';
  /* .mst-cellrun may wrap at the commas so a busy cell can use the full (fixed)
     row height; each date itself is nowrap so a range never breaks in half. */
  const runs = list
    .map(iv => `<span class="mst-d${iv.done ? ' mst-d--done' : ''}">${esc(fmtIv(iv))}</span>`)
    .join('<span class="mst-comma">,</span> ');
  return `<span class="mst-cellrun">${runs}</span>`;
}

/* ---------- render ---------- */
const outletById = id => outlets.find(o => o.id === id) || null;
const outletName = id => { const o = outletById(id); return o ? (o.name || '(unnamed)') : id; };

function tableHtml(){
  const ms = milestoneNamesFor(cols);

  /* explicit widths -> table-layout:fixed keeps every column constant */
  const colgroup = `<colgroup><col style="width:${COL_MS}px">` +
    cols.map(() => `<col style="width:${COL_OUT}px">`).join('') + `</colgroup>`;
  const tblW = COL_MS + cols.length * COL_OUT;

  const ths = cols.map((id, i) => {
    const c = outletColor(id);
    const nm = outletName(id);
    return `<th class="mst-oth" draggable="true" data-i="${i}" data-id="${esc(id)}" style="background:${c.bg};color:${c.fg};">
        <span class="mst-oth__name" data-full="${esc(nm)}">${esc(nm)}</span>
        <button type="button" class="mst-oth__x" data-del="${esc(id)}" title="Remove this column">${XS}</button>
      </th>`;
  }).join('');

  const rows = ms.map((m, i) => {
    const tds = cols.map(id => `<td class="mst-td"><div class="mst-cellin">${cellHtml(id, m)}</div></td>`).join('');
    return `<tr>
        <td class="mst-nametd"><div class="mst-cellin mst-cellin--name"><span class="mst-no">${String(i + 1).padStart(2, '0')}</span><span class="mst-msname" data-full="${esc(m)}">${esc(m)}</span></div></td>
        ${tds}
      </tr>`;
  }).join('');

  return `<table class="mst-tbl" style="width:${tblW}px;">
      ${colgroup}
      <thead><tr><th class="mst-nameth">MILESTONE</th>${ths}</tr></thead>
      <tbody>${rows || `<tr><td class="mst-nametd">No milestones yet.</td></tr>`}</tbody>
    </table>`;
}

function render(){
  const ms = milestoneNamesFor(cols);
  $('mst-sub').textContent = `${ms.length} milestone${ms.length === 1 ? '' : 's'} · ${cols.length} outlet${cols.length === 1 ? '' : 's'}`;

  $('mst-scroll').innerHTML = `<div class="mst-tblwrap" id="mst-tblwrap">${tableHtml()}</div>` +
    (cols.length ? '' : `<div class="mst-empty">No outlet columns — use <b>Add Outlets</b> to choose which outlets to show.</div>`);

  wireHeader();
  const wrap = $('mst-tblwrap');
  fitAll(wrap, '.mst-td .mst-cellin', 12.5, 7);        // long dates shrink; the cell never grows
  fitAll(wrap, '.mst-cellin--name', 13, 8.5);
  wireTips(wrap);
}

/* remove a column + drag-to-reorder columns horizontally */
function wireHeader(){
  const host = $('mst-scroll');

  host.querySelectorAll('.mst-oth__x').forEach(b => b.onclick = e => {
    e.stopPropagation();
    cols = cols.filter(id => id !== b.dataset.del);
    render();
  });

  let from = null;
  host.querySelectorAll('.mst-oth').forEach(th => {
    th.addEventListener('dragstart', e => {
      from = Number(th.dataset.i);
      th.classList.add('mst-oth--drag');
      e.dataTransfer.effectAllowed = 'move';
      try { e.dataTransfer.setData('text/plain', String(from)); } catch(_){}
    });
    th.addEventListener('dragend', () => {
      th.classList.remove('mst-oth--drag');
      host.querySelectorAll('.mst-oth').forEach(x => x.classList.remove('mst-oth--over'));
    });
    th.addEventListener('dragover',  e => { e.preventDefault(); e.dataTransfer.dropEffect = 'move'; });
    th.addEventListener('dragenter', e => { e.preventDefault(); if (Number(th.dataset.i) !== from) th.classList.add('mst-oth--over'); });
    th.addEventListener('dragleave', () => th.classList.remove('mst-oth--over'));
    th.addEventListener('drop', e => {
      e.preventDefault();
      const to = Number(th.dataset.i);
      if (from === null || from === to) return;
      const [moved] = cols.splice(from, 1);
      cols.splice(to, 0, moved);
      from = null;
      render();
    });
  });
}

/* ---------- tranche ---------- */
function outletsOfTranche(t){
  return outlets.filter(o => Number(o.tranche) === Number(t))
                .sort((a, b) => (a.name || '').localeCompare(b.name || ''))
                .map(o => o.id);
}

/* Default tranche = the one with the most milestone activity around today.
   Score = milestone dates within ±45 days of today; ties break on whichever
   tranche has the single closest date. */
function busiestTranche(){
  const list = trancheList(outlets);
  if (!list.length) return 1;
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const WINDOW = 45 * 86400000;

  let best = list[0], bestScore = -1, bestNear = Infinity;
  list.forEach(t => {
    let score = 0, nearest = Infinity;
    const ids = outletsOfTranche(t);
    const ms = milestoneNamesFor(ids);
    ids.forEach(id => {
      ms.forEach(m => {
        cellIntervals(id, m).forEach(iv => {
          const a = parseISO(iv.s), b = parseISO(iv.e);
          if (!a || !b) return;
          const dist = (today >= a && today <= b) ? 0 : Math.min(Math.abs(a - today), Math.abs(b - today));
          if (dist <= WINDOW) score++;
          if (dist < nearest) nearest = dist;
        });
      });
    });
    if (score > bestScore || (score === bestScore && nearest < bestNear)){
      best = t; bestScore = score; bestNear = nearest;
    }
  });
  return best;
}

/* The pill reads "Tranche N" while the columns ARE that tranche, and falls back
   to "Select tranche" the moment the user hand-picks outlets — because the set
   on screen is then no longer a tranche. Picking a tranche again reloads it. */
function paintTranche(){
  if (!trSel) return;
  trSel.classList.toggle('mst-trsel--none', custom);
  trSel.setValue(custom ? '' : String(tranche));
}

function buildTrancheSel(){
  const opts = trancheList(outlets).map(t => ({ value: String(t), label: 'Tranche ' + t }));
  if (!opts.length) opts.push({ value: '1', label: 'Tranche 1' });
  if (!opts.some(o => o.value === String(tranche))) tranche = Number(opts[0].value);
  trSel = customSelect({
    options: opts, value: String(tranche), sm: true, pill: true,
    placeholder: 'Select tranche',
    onChange: v => {
      if (!v) return;
      custom = false;
      tranche = Number(v) || 1;
      cols = outletsOfTranche(tranche);      // selecting a tranche reloads exactly that tranche
      paintTranche();
      render();
    }
  });
  trSel.classList.add('mst-trsel');
  const host = $('mst-tranche'); host.innerHTML = ''; host.appendChild(trSel);
  paintTranche();
}

/* ---------- add-outlets popover ---------- */
let addSel = new Set();
function hideAddPop(){ const p = $('mst-addpop'); if (p) p.hidden = true; }
function renderAddList(){
  const avail = outlets
    .filter(o => !cols.includes(o.id))
    .sort((a, b) => (Number(a.tranche) || 0) - (Number(b.tranche) || 0) || (a.name || '').localeCompare(b.name || ''));

  $('mst-addlist').innerHTML = avail.length
    ? avail.map(o => `
        <button type="button" class="mst-addrow${addSel.has(o.id) ? ' sel' : ''}" data-id="${esc(o.id)}">
          <span class="mst-addrow__tick">${addSel.has(o.id) ? TICK : ''}</span>
          <span class="mst-addrow__nm">${esc(o.name || '(unnamed)')}</span>
          <span class="mst-addrow__tr">T${o.tranche || '-'}</span>
        </button>`).join('')
    : '<div class="mst-addnone">Every outlet is already shown.</div>';

  $('mst-addlist').querySelectorAll('.mst-addrow').forEach(r => r.onclick = () => {
    const id = r.dataset.id;
    if (addSel.has(id)) addSel.delete(id); else addSel.add(id);
    renderAddList();
  });
  $('mst-addgo').disabled = addSel.size === 0;
}
$('mst-addbtn').onclick = e => {
  e.stopPropagation();
  const pop = $('mst-addpop');
  if (!pop.hidden){ pop.hidden = true; return; }
  addSel = new Set();
  renderAddList();
  pop.hidden = false;
};
$('mst-addpop').onclick = e => e.stopPropagation();
$('mst-addgo').onclick = () => {
  if (!addSel.size) return;
  /* keep every column already on screen — just append the hand-picked ones.
     The selection is no longer a plain tranche, so the pill drops back to
     "Select tranche". */
  [...addSel].forEach(id => { if (!cols.includes(id)) cols.push(id); });
  addSel = new Set();
  custom = true;
  paintTranche();
  hideAddPop();
  render();
};
document.addEventListener('click', () => hideAddPop());

/* ============================ EXPORT ============================ */
let _h2c = null, _pdf = null, _xls = null;
function loadScript(src){
  return new Promise((res, rej) => {
    const s = document.createElement('script');
    s.src = src; s.onload = res; s.onerror = () => rej(new Error('load ' + src));
    document.head.appendChild(s);
  });
}
const loadH2C = () => window.html2canvas ? Promise.resolve(window.html2canvas)
  : (_h2c = _h2c || loadScript('https://cdnjs.cloudflare.com/ajax/libs/html2canvas/1.4.1/html2canvas.min.js').then(() => window.html2canvas));
const loadJsPDF = () => (window.jspdf && window.jspdf.jsPDF) ? Promise.resolve(window.jspdf.jsPDF)
  : (_pdf = _pdf || loadScript('https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js').then(() => window.jspdf.jsPDF));
const loadExcelJS = () => window.ExcelJS ? Promise.resolve(window.ExcelJS)
  : (_xls = _xls || loadScript('https://cdnjs.cloudflare.com/ajax/libs/exceljs/4.4.0/exceljs.min.js').then(() => window.ExcelJS));

/* An off-screen, self-contained copy of EXACTLY the current table, with the
   title + "Exported on:" line above it. PNG and PDF both rasterise this node,
   so the two always agree and the rounded border renders cleanly. */
function buildExportNode(){
  const node = document.createElement('div');
  node.className = 'mst-export';
  node.innerHTML = `
    <div class="mst-export__title">Milestone Dates</div>
    <div class="mst-export__sub">${esc(exportedStr())}</div>
    <div class="mst-tblwrap mst-exporting">${tableHtml()}</div>`;
  document.body.appendChild(node);
  /* the exported table keeps the SAME fixed geometry as the screen —
     text shrinks to fit, cells never resize */
  fitAll(node, '.mst-td .mst-cellin', 12.5, 7);
  fitAll(node, '.mst-cellin--name', 13, 8.5);
  return node;
}
async function shoot(){
  const html2canvas = await loadH2C();
  const node = buildExportNode();
  try {
    return await html2canvas(node, {
      scale: 2, backgroundColor: '#ffffff', useCORS: true,
      windowWidth: node.scrollWidth, width: node.scrollWidth, height: node.scrollHeight
    });
  } finally { node.remove(); }
}
const fileBase = () => custom ? 'Milestone Dates - Selected Outlets' : `Milestone Dates - Tranche ${tranche}`;

async function exportPNG(){
  const canvas = await shoot();
  const a = document.createElement('a');
  a.href = canvas.toDataURL('image/png');
  a.download = `${fileBase()}.png`;
  a.click();
}
async function exportPDF(){
  const [canvas, jsPDF] = await Promise.all([shoot(), loadJsPDF()]);
  const doc = new jsPDF({ unit:'mm', format:'a4', orientation:'landscape' });
  const PW = 297, PH = 210, M = 8;
  const availW = PW - 2 * M, availH = PH - 2 * M;
  const ratio = Math.min(availW / canvas.width, availH / canvas.height);
  const w = canvas.width * ratio, h = canvas.height * ratio;
  /* top-aligned: the table starts at the top margin, never floats mid-page */
  doc.addImage(canvas.toDataURL('image/png'), 'PNG', M + (availW - w) / 2, M, w, h);
  doc.save(`${fileBase()}.pdf`);
}
async function exportExcel(){
  const ExcelJS = await loadExcelJS();
  const ms = milestoneNamesFor(cols);
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet(custom ? 'Selected Outlets' : `Tranche ${tranche}`, { views:[{ state:'frozen', xSplit:1, ySplit:3 }] });

  ws.mergeCells(1, 1, 1, cols.length + 1);
  const t = ws.getCell(1, 1);
  t.value = 'Milestone Dates';
  t.font = { bold:true, size:15, color:{ argb:'FF14281F' } };

  ws.mergeCells(2, 1, 2, cols.length + 1);
  const sub = ws.getCell(2, 1);
  sub.value = exportedStr();
  sub.font = { size:9.5, color:{ argb:'FF78827C' } };

  /* header row uses each outlet's accent colour */
  const head = ws.getRow(3);
  const hc = head.getCell(1);
  hc.value = 'MILESTONE';
  hc.font = { bold:true, size:9.5, color:{ argb:'FF5B665F' } };
  hc.fill = { type:'pattern', pattern:'solid', fgColor:{ argb:'FFEEF1EF' } };
  hc.alignment = { vertical:'middle', horizontal:'center' };
  cols.forEach((id, i) => {
    const c = outletHex(id);
    const cell = head.getCell(i + 2);
    cell.value = outletName(id);
    cell.font = { bold:true, size:11, color:{ argb:'FF' + c.fg } };
    cell.fill = { type:'pattern', pattern:'solid', fgColor:{ argb:'FF' + c.bg } };
    cell.alignment = { vertical:'middle', horizontal:'center' };
  });
  head.height = 22;

  ms.forEach((m, r) => {
    const row = ws.getRow(4 + r);
    row.getCell(1).value = `${String(r + 1).padStart(2, '0')}  ${m}`;
    row.getCell(1).font = { bold:true, size:11, color:{ argb:'FF121815' } };
    row.getCell(1).alignment = { vertical:'middle' };
    cols.forEach((id, i) => {
      const cell = row.getCell(i + 2);
      const txt = cellText(id, m);
      const done = cellDone(id, m);
      cell.value = txt || '–';
      cell.font = txt
        ? { bold:true, italic:done, size:10.5, color:{ argb: done ? 'FF9AA39D' : 'FF121815' } }
        : { size:10.5, color:{ argb:'FFD3DAD6' } };
      cell.alignment = { vertical:'middle', horizontal:'center' };
    });
    row.height = 19;
  });

  const thin = { style:'thin', color:{ argb:'FFDCE2DE' } };
  for (let r = 3; r <= 3 + ms.length; r++)
    for (let c = 1; c <= cols.length + 1; c++)
      ws.getCell(r, c).border = { top:thin, left:thin, bottom:thin, right:thin };

  ws.getColumn(1).width = 34;
  cols.forEach((_, i) => { ws.getColumn(i + 2).width = 20; });

  const buf = await wb.xlsx.writeBuffer();
  const blob = new Blob([buf], { type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `${fileBase()}.xlsx`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}

/* ---- format chooser (mirrors the timeline export window) ---- */
const fmtOverlay = document.createElement('div');
fmtOverlay.className = 'modal-overlay mst-fmt';
fmtOverlay.innerHTML = `
  <div class="modal" style="max-width:540px;">
    <div class="modal__header">
      <div><h3>Choose export format</h3><p>The table is exported exactly as it is shown.</p></div>
      <button class="modal__close" id="mf-close">${X}</button>
    </div>
    <div class="modal__body">
      <div class="fmt-row">
        <div class="fmt-card" data-f="png"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="9" cy="9" r="2"/><path d="m21 15-4.35-4.35a2 2 0 0 0-2.83 0L4 20"/></svg><h4>PNG</h4><p>Image of the table</p></div>
        <div class="fmt-card" data-f="pdf"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8Z"/><path d="M14 2v6h6"/></svg><h4>PDF</h4><p>A4 landscape</p></div>
        <div class="fmt-card" data-f="excel"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="2"/><path d="M3 9h18M9 3v18"/></svg><h4>Excel</h4><p>Spreadsheet</p></div>
      </div>
    </div>
    <div class="modal__footer">
      <button class="btn btn--ghost" id="mf-cancel" style="border-radius:999px;">Cancel</button>
      <button class="btn btn--primary" id="mf-go" style="border-radius:999px;" disabled>Confirm Export</button>
    </div>
  </div>`;
document.body.appendChild(fmtOverlay);

let fmtSel = null;
const fmtClose = () => fmtOverlay.classList.remove('open');
fmtOverlay.querySelector('#mf-close').onclick = fmtClose;
fmtOverlay.querySelector('#mf-cancel').onclick = fmtClose;
fmtOverlay.onclick = e => { if (e.target === fmtOverlay) fmtClose(); };
fmtOverlay.querySelectorAll('.fmt-card').forEach(c => c.onclick = () => {
  fmtSel = c.dataset.f;
  fmtOverlay.querySelectorAll('.fmt-card').forEach(x => x.classList.toggle('sel', x === c));
  fmtOverlay.querySelector('#mf-go').disabled = false;
});
fmtOverlay.querySelector('#mf-go').onclick = async () => {
  const f = fmtSel;
  fmtClose();
  if (!f) return;
  status(`Building ${f.toUpperCase()}…`);
  try {
    if (f === 'png')      await exportPNG();
    else if (f === 'pdf') await exportPDF();
    else                  await exportExcel();
    status(`✓ ${f.toUpperCase()} exported`, true);
  } catch (e){
    console.error(e);
    status('Could not export — the export library needs an internet connection.');
  }
};
$('mst-export').onclick = e => {
  e.stopPropagation();
  if (!cols.length){ status('Add at least one outlet column before exporting.'); return; }
  fmtSel = null;
  fmtOverlay.querySelectorAll('.fmt-card').forEach(x => x.classList.remove('sel'));
  fmtOverlay.querySelector('#mf-go').disabled = true;
  fmtOverlay.classList.add('open');
};

/* ---------- open / refresh ---------- */
function open(data = {}){
  outlets = (data.outlets || []).slice();
  tasks   = (data.tasks   || []).slice();
  tranche = busiestTranche();            // default = the tranche busiest around today
  custom = false;
  buildTrancheSel();
  cols = outletsOfTranche(tranche);
  status('');
  render();
  overlay.classList.add('open');
  announce(true);                        // calendar hides its floating button
}

/* keep the open table in sync with live calendar data / milestone edits */
function refresh(data = {}){
  if (!overlay.classList.contains('open')) return;
  if (data.outlets) outlets = data.outlets.slice();
  if (data.tasks)   tasks   = data.tasks.slice();
  cols = cols.filter(id => outlets.some(o => o.id === id));
  render();
}

window.openMilestoneTable = open;
window.refreshMilestoneTable = refresh;
