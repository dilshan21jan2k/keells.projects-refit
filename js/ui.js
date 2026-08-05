/* ============================================================
   MOONSHOT — UI components (dropdowns + date picker)
   Popups render in a body portal (position:fixed) so they are
   never clipped inside scrolling containers.
   ============================================================ */

export const CHEV = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m6 9 6 6 6-6"/></svg>';
const CAL_ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg>';

/* ---- single shared portal popup manager ---- */
let active = null;
function closeActive(){
  if (active){
    active.el.classList.remove('open');
    if (active.el.parentNode) active.el.parentNode.removeChild(active.el);
    active = null;
  }
}
function position(anchor, el){
  const r = anchor.getBoundingClientRect();
  el.style.minWidth = r.width + 'px';
  const w = el.offsetWidth, h = el.offsetHeight;
  let left = r.left;
  left = Math.max(8, Math.min(left, window.innerWidth - w - 8));
  el.style.left = left + 'px';
  const spaceBelow = window.innerHeight - r.bottom;
  if (h + 10 > spaceBelow && r.top > h + 10) el.style.top = (r.top - h - 4) + 'px';   // open upward
  else el.style.top = (r.bottom + 4) + 'px';
}
function openPopup(el, anchor){
  closeActive();
  document.body.appendChild(el); el.classList.add('open'); position(anchor, el);
  active = { el, anchor };
}
document.addEventListener('click', e => { if (active && (active.el.contains(e.target) || active.anchor.contains(e.target))) return; closeActive(); });
window.addEventListener('scroll', e => { if (active && active.el.contains(e.target)) return; closeActive(); }, true);
window.addEventListener('resize', closeActive);

/* ============================================================ customSelect ============================================================ */
export function customSelect({ options, value, onChange, short = false, sm = false, pill = false, clearable = false, colors = null, placeholder = 'Select', actions = [], deletable = null, onDelete = null }){
  let norm = options.map(o => typeof o === 'string' ? { value: o, label: o } : o);
  const wrap = document.createElement('div'); wrap.className = 'cselect';
  const trig = document.createElement('button'); trig.type = 'button';
  trig.className = 'cselect__trigger' + (sm ? ' cselect__trigger--sm' : '') + (pill ? ' cselect__trigger--pill' : '');
  const sp = document.createElement('span'); trig.appendChild(sp);
  trig.insertAdjacentHTML('beforeend', CHEV);
  const menu = document.createElement('div'); menu.className = 'menu cselect__menu';
  const MINUS = '<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M5 12h14"/></svg>';

  let cur = value !== undefined && value !== null ? String(value) : (norm[0] ? String(norm[0].value) : '');
  const disp = v => { const o = norm.find(x => String(x.value) === String(v)); return short ? (v || placeholder) : (o ? o.label : placeholder); };

  function renderMenu(){
    const optHtml = norm.map(o => {
      const c = colors && colors[o.value];
      const dot = c ? `<span class="opt-dot" style="background:${c.dot}"></span>` : '';
      const del = (deletable && deletable(o.value)) ? `<span class="cselect__del" data-del="${o.value}" title="Remove tranche">${MINUS}</span>` : '';
      return `<button type="button" data-v="${o.value}">${dot}<span class="cselect__lbl">${o.label}</span>${del}</button>`;
    }).join('');
    const actHtml = (actions || []).map(a => `<button type="button" class="cselect__action" data-act="${a.value}">${a.label}</button>`).join('');
    menu.innerHTML = optHtml + (actHtml ? `<div class="cselect__asep"></div>${actHtml}` : '');
    menu.querySelectorAll('button[data-v]').forEach(b => b.onclick = e => {
      e.stopPropagation();
      const del = e.target.closest('[data-del]');
      if (del){ if (onDelete) onDelete(del.dataset.del); return; }
      cur = (clearable && String(cur) === b.dataset.v) ? '' : b.dataset.v;   // re-selecting clears
      refresh(); closeActive(); if (onChange) onChange(cur);
    });
    menu.querySelectorAll('button[data-act]').forEach(b => b.onclick = e => {
      e.stopPropagation();
      const a = (actions || []).find(x => String(x.value) === b.dataset.act); if (!a) return;
      if (onChange) onChange(a.value);
      if (!a.keepOpen) closeActive();
    });
  }

  function refresh(){
    sp.textContent = disp(cur);
    wrap.dataset.value = cur;
    menu.querySelectorAll('button[data-v]').forEach(b => b.classList.toggle('active', b.dataset.v === String(cur)));
    if (colors){
      const c = colors[cur];
      if (c){ trig.style.background = c.bg; trig.style.color = c.fg; trig.style.borderColor = 'transparent'; }
      else { trig.style.background = ''; trig.style.color = ''; trig.style.borderColor = ''; }
    }
  }
  renderMenu();
  trig.onclick = e => { e.stopPropagation(); if (active && active.el === menu){ closeActive(); return; } openPopup(menu, trig); };

  wrap.appendChild(trig);
  wrap.getValue = () => cur;
  wrap.setValue = v => { cur = String(v); refresh(); };
  wrap.setOptions = newOpts => {
    norm = newOpts.map(o => typeof o === 'string' ? { value: o, label: o } : o);
    renderMenu(); refresh();
    if (active && active.el === menu) openPopup(menu, trig);   // re-render in place, keep open
  };
  refresh();
  return wrap;
}

/* ============================================================ multiSelect (grouped, checkbox) ============================================================
   Options:
     sections : [{ group, suppliers:[...] }]   — grouped, section headers shown
     options  : [string]                       — flat (used when no groups)
     value    : [string]                       — currently selected
   Selecting toggles; the popup stays open so several can be picked. */
export function multiSelect({ sections = null, options = null, value = [], onChange, sm = false, pill = false, placeholder = 'Select' }){
  const groups = sections || [{ group: '', suppliers: options || [] }];
  const wrap = document.createElement('div'); wrap.className = 'cselect cmulti';
  const trig = document.createElement('button'); trig.type = 'button';
  trig.className = 'cselect__trigger' + (sm ? ' cselect__trigger--sm' : '') + (pill ? ' cselect__trigger--pill' : '');
  const sp = document.createElement('span'); trig.appendChild(sp);
  trig.insertAdjacentHTML('beforeend', CHEV);
  const menu = document.createElement('div'); menu.className = 'menu cselect__menu cmulti__menu';

  let sel = new Set((value || []).map(String));

  function disp(){
    const arr = [...sel];
    if (!arr.length){ sp.textContent = placeholder; sp.style.color = 'var(--text-light)'; return; }
    sp.style.color = 'var(--text)';
    sp.textContent = arr.length === 1 ? arr[0] : `${arr[0]} +${arr.length - 1}`;
  }

  const TICK = '<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>';
  function buildMenu(){
    let html = '';
    groups.forEach(g => {
      if (g.group) html += `<div class="cmulti__grouplabel">${g.group}</div>`;
      (g.suppliers || []).forEach(s => {
        const on = sel.has(String(s));
        html += `<button type="button" class="cmulti__opt${on ? ' on' : ''}" data-v="${String(s).replace(/"/g,'&quot;')}"><span class="cmulti__box">${on ? TICK : ''}</span><span class="cmulti__lbl">${s}</span></button>`;
      });
    });
    if (!html) html = `<div class="cmulti__empty">No suppliers available.</div>`;
    menu.innerHTML = html;
    menu.querySelectorAll('.cmulti__opt').forEach(b => b.onclick = e => {
      e.stopPropagation();
      const v = b.dataset.v;
      if (sel.has(v)) sel.delete(v); else sel.add(v);
      buildMenu(); disp(); wrap.dataset.value = [...sel].join('|');
      if (onChange) onChange([...sel]);
    });
  }

  trig.onclick = e => { e.stopPropagation(); if (active && active.el === menu){ closeActive(); return; } buildMenu(); openPopup(menu, trig); };

  wrap.appendChild(trig);
  wrap.getValues = () => [...sel];
  wrap.setValues = vals => { sel = new Set((vals || []).map(String)); disp(); wrap.dataset.value = [...sel].join('|'); };
  disp(); wrap.dataset.value = [...sel].join('|');
  return wrap;
}

/* ============================================================ customDate ============================================================ */
function todayISO(){ const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`; }

export function customDate({ value, onChange, placeholder = 'Select date' } = {}){
  const wrap = document.createElement('div'); wrap.className = 'cselect cdate';
  const trig = document.createElement('button'); trig.type = 'button'; trig.className = 'cselect__trigger';
  const sp = document.createElement('span'); trig.appendChild(sp);
  trig.insertAdjacentHTML('beforeend', CAL_ICON);
  const cal = document.createElement('div'); cal.className = 'cdate-pop';

  let cur = value || '';
  let viewDate = cur ? new Date(cur) : new Date();
  const fmt = v => { if (!v) return placeholder; const d = new Date(v); return isNaN(d) ? placeholder : d.toLocaleDateString('en-GB',{day:'2-digit',month:'short',year:'numeric'}); };
  function refresh(){ sp.textContent = fmt(cur); sp.style.color = cur ? 'var(--text)' : 'var(--text-light)'; wrap.dataset.value = cur; }

  function renderCal(){
    const y = viewDate.getFullYear(), m = viewDate.getMonth();
    const first = new Date(y, m, 1);
    const startDow = (first.getDay() + 6) % 7;
    const days = new Date(y, m+1, 0).getDate();
    let cells = '';
    for (let i=0;i<startDow;i++) cells += '<div class="cal-day empty"></div>';
    for (let d=1; d<=days; d++){
      const iso = `${y}-${String(m+1).padStart(2,'0')}-${String(d).padStart(2,'0')}`;
      cells += `<button type="button" class="cal-day${iso===cur?' sel':''}${iso===todayISO()?' today':''}" data-iso="${iso}">${d}</button>`;
    }
    cal.innerHTML = `
      <div class="cal-head">
        <button type="button" class="cal-nav" data-n="-1">‹</button>
        <span>${first.toLocaleDateString('en-GB',{month:'long',year:'numeric'})}</span>
        <button type="button" class="cal-nav" data-n="1">›</button>
      </div>
      <div class="cal-grid cal-dow">${['Mo','Tu','We','Th','Fr','Sa','Su'].map(d=>`<div class="cal-dow-cell">${d}</div>`).join('')}</div>
      <div class="cal-grid">${cells}</div>
      <div class="cal-foot"><button type="button" class="cal-clear">Clear</button><button type="button" class="cal-today">Today</button></div>`;
    cal.querySelectorAll('.cal-nav').forEach(b => b.onclick = e => { e.stopPropagation(); viewDate = new Date(y, m + Number(b.dataset.n), 1); renderCal(); });
    cal.querySelectorAll('.cal-day[data-iso]').forEach(b => b.onclick = e => { e.stopPropagation(); cur = b.dataset.iso; refresh(); closeActive(); if (onChange) onChange(cur); });
    cal.querySelector('.cal-clear').onclick = e => { e.stopPropagation(); cur=''; refresh(); closeActive(); if (onChange) onChange(''); };
    cal.querySelector('.cal-today').onclick = e => { e.stopPropagation(); cur=todayISO(); refresh(); closeActive(); if (onChange) onChange(cur); };
  }
  trig.onclick = e => { e.stopPropagation(); if (active && active.el === cal){ closeActive(); return; } viewDate = cur ? new Date(cur) : new Date(); renderCal(); openPopup(cal, trig); };

  wrap.appendChild(trig);
  wrap.getValue = () => cur;
  wrap.setValue = v => { cur = v || ''; refresh(); };
  refresh();
  return wrap;
}

/* ============================================================ helpers ============================================================ */
export function outletColor(id){
  let h = 0; const s = String(id || '');
  for (let i=0;i<s.length;i++) h = (h*31 + s.charCodeAt(i)) >>> 0;
  const hue = h % 360;
  return { bg: `hsl(${hue},62%,90%)`, fg: `hsl(${hue},45%,30%)` };
}

export const STATUS_COLORS = {
  'Completed':   { bg: 'var(--c-success-bg)', fg: 'var(--c-success)', dot: 'var(--c-success)' },
  'In Progress': { bg: 'var(--c-info-bg)',    fg: 'var(--c-info)',    dot: 'var(--c-info)' },
  'On Hold':     { bg: 'var(--c-warn-bg)',    fg: 'var(--c-warn)',    dot: 'var(--c-warn)' },
};

/* ============================================================
   fitCellText — keep table geometry CONSTANT.
   Cells must never grow to fit their content: instead the text shrinks
   until it fits the (fixed) box. Used by the milestone table and the
   supplier matrix, on screen and in the exported documents, so row
   heights and column widths never shift with content length.
   The element needs a fixed size and overflow:hidden for this to work.
   ============================================================ */
export function fitCellText(el, maxPx = 12.5, minPx = 7){
  if (!el) return;
  el.style.fontSize = maxPx + 'px';
  const fits = () => el.scrollWidth <= el.clientWidth + 0.5 && el.scrollHeight <= el.clientHeight + 0.5;
  if (fits()) return;
  let lo = minPx, hi = maxPx;
  for (let i = 0; i < 12 && hi - lo > 0.25; i++){     // binary search — no layout thrash
    const mid = (lo + hi) / 2;
    el.style.fontSize = mid + 'px';
    if (fits()) lo = mid; else hi = mid;
  }
  el.style.fontSize = lo + 'px';
}

/* Apply fitCellText to every match inside a container. */
export function fitAll(root, selector, maxPx, minPx){
  if (!root) return;
  root.querySelectorAll(selector).forEach(el => fitCellText(el, maxPx, minPx));
}
