/* ============================================================
   MOONSHOT — Shared Layout (sidebar + header)
   Injected on every page. Self-contained SVG icons (offline-safe).
   ============================================================ */

/* ---- Keells full logo (white, for the dark sidebar) ---- */
const LOGO_FULL = `<img class="sidebar__logo-full" src="assets/logo-full-white.png" alt="Keells" />`;

/* ---- Female avatar (flat clipart) for the profile ---- */
const AVATAR_FEMALE = `<svg viewBox="0 0 48 48" width="100%" height="100%" aria-hidden="true">
  <path d="M5 48 C7 38 14 33 24 33 C34 33 41 38 43 48 Z" fill="#4a9e63"/>
  <path d="M13 18 C13 24 13 29 15 33 L18.5 31.5 C16.8 28 16.8 23 16.8 19 Z" fill="#6b4f3a"/>
  <path d="M35 18 C35 24 35 29 33 33 L29.5 31.5 C31.2 28 31.2 23 31.2 19 Z" fill="#6b4f3a"/>
  <path d="M20 27 h8 v6 c0 2 -8 2 -8 0 Z" fill="#f3cba6"/>
  <circle cx="24" cy="19" r="9.5" fill="#f8d8b8"/>
  <path d="M24 7 C16 7 12.5 12 12.5 18.5 C12.5 21 13 23 13.7 24.3 L16 24 C15.2 22 15 20 15.2 18.5 C19.2 20.2 27 20 31.6 16.5 C32 18.5 32.7 21.5 32 24 L34.3 24.3 C35 23 35.5 21 35.5 18.5 C35.5 12 32 7 24 7 Z" fill="#6b4f3a"/>
</svg>`;

/* ---- load the avatar library (window.rfAvatar) for the live profile chip ---- */
(function(){
  if (!document.querySelector('script[data-rf-avatars]')){
    const s = document.createElement('script'); s.src = 'js/avatars.js';
    s.setAttribute('data-rf-avatars','');
    s.onload = () => {
      try {
        const c = rfCache(); const svg = window.rfAvatar(c.avatar);
        localStorage.setItem('rf_avatar_svg', svg);
        const el = document.querySelector('.profile__avatar');
        if (el && !el.dataset.painted) el.innerHTML = svg;
      } catch(_){}
    };
    document.head.appendChild(s);
  }
})();

/* ---- cached Re-Fit profile (written by the auth guard) ---- */
function rfCache(){
  try { return {
    name:   localStorage.getItem('rf_displayName') || 'User',
    role:   localStorage.getItem('rf_role') || '',
    avatar: localStorage.getItem('rf_avatar') || 'f1',
    first:  localStorage.getItem('rf_first') || '',
    last:   localStorage.getItem('rf_last') || '',
  }; } catch(_){ return { name:'User', role:'', avatar:'f1', first:'', last:'' }; }
}
/* short header name: "Firstname L." */
function rfShortName(c){
  const first = (c.first||'').trim(), last = (c.last||'').trim();
  if (first) return last ? `${first} ${last[0].toUpperCase()}.` : first;
  const dn = (c.name||'').trim(); if (!dn) return 'User';
  const parts = dn.split(/\s+/);
  return parts.length>1 ? `${parts[0]} ${parts[parts.length-1][0].toUpperCase()}.` : parts[0];
}
function cachedAvatarSvg(){
  try { const s = localStorage.getItem('rf_avatar_svg'); if (s) return s; } catch(_){}
  const c = rfCache();
  if (window.rfAvatar){ const svg = window.rfAvatar(c.avatar); try{ localStorage.setItem('rf_avatar_svg', svg); }catch(_){} return svg; }
  return AVATAR_FEMALE;
}

/* ---- Inline SVG icon set (Lucide-style strokes) ---- */
const ICONS = {
  home:     '<path d="m3 9 9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><polyline points="9 22 9 12 15 12 15 22"/>',
  outlets:  '<path d="M6 22V4a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v18Z"/><path d="M6 12H4a2 2 0 0 0-2 2v6a2 2 0 0 0 2 2h2"/><path d="M18 9h2a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2h-2"/><path d="M10 6h4"/><path d="M10 10h4"/><path d="M10 14h4"/>',
  map:      '<polygon points="3 6 9 3 15 6 21 3 21 18 15 21 9 18 3 21"/><line x1="9" x2="9" y1="3" y2="18"/><line x1="15" x2="15" y1="6" y2="21"/>',
  timeline: '<path d="M3 5v14"/><path d="M8 6h10"/><path d="M6 12h9"/><path d="M11 18h7"/>',
  calendar: '<rect width="18" height="18" x="3" y="4" rx="2"/><line x1="16" x2="16" y1="2" y2="6"/><line x1="8" x2="8" y1="2" y2="6"/><line x1="3" x2="21" y1="10" y2="10"/>',
  package:  '<path d="M11 21.73a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73Z"/><path d="m3.3 7 8.7 5 8.7-5"/><path d="M12 22V12"/>',
  truck:    '<path d="M5 18H3c-.6 0-1-.4-1-1V7c0-.6.4-1 1-1h10c.6 0 1 .4 1 1v11"/><path d="M14 9h4l4 4v4c0 .6-.4 1-1 1h-2"/><circle cx="7" cy="18" r="2"/><path d="M15 18H9"/><circle cx="17" cy="18" r="2"/>',
  edit:     '<path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.12 2.12 0 0 1 3 3L12 15l-4 1 1-4Z"/>',
  bell:     '<path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/>',
  search:   '<circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/>',
  more:     '<circle cx="12" cy="12" r="1"/><circle cx="12" cy="5" r="1"/><circle cx="12" cy="19" r="1"/>',
  menu:     '<line x1="4" x2="20" y1="6" y2="6"/><line x1="4" x2="20" y1="12" y2="12"/><line x1="4" x2="20" y1="18" y2="18"/>',
  chevron:  '<path d="m6 9 6 6 6-6"/>',
  plus:     '<path d="M5 12h14"/><path d="M12 5v14"/>',
  upload:   '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" x2="12" y1="3" y2="15"/>',
  check:    '<path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><polyline points="22 4 12 14.01 9 11.01"/>',
  alert:    '<path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z"/><line x1="12" x2="12" y1="9" y2="13"/><line x1="12" x2="12.01" y1="17" y2="17"/>',
  clock:    '<circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/>',
};

/** Return an inline SVG string for a named icon. */
function icon(name, size = 20) {
  const body = ICONS[name] || '';
  return `<svg viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${body}</svg>`;
}

/* ---- Navigation: main items (top) ---- */
const NAV = [
  { id: 'home',        label: 'Home',                href: 'index.moonshot.html',       icon: 'home' },
  { id: 'outlets',     label: 'Outlet Info',         href: 'outlets.html',     icon: 'outlets' },
  { id: 'timeline',    label: 'Project Timeline',    href: 'timeline.html',    icon: 'timeline' },
  { id: 'fabrication', label: 'Fabrication Tracker', href: 'fabrication.html', icon: 'package' },
  { id: 'suppliers',   label: 'Supplier Management', href: 'suppliers.html',   icon: 'truck' },
  { id: 'calendar',    label: 'Project Calendar',    href: 'calendar.html',    icon: 'calendar' },
  { id: 'defects',     label: 'Defects Management',   href: 'defects.html',     icon: 'alert' },
  { id: 'map',         label: 'Map View',            href: 'map.html',         icon: 'map' },
];

/* ---- Build sidebar ---- */
function buildSidebar(active) {
  const items = NAV.map(n => `
    <a href="${n.href}" class="nav-item ${n.id === active ? 'active' : ''}">
      ${icon(n.icon, 19)}
      <span>${n.label}</span>
    </a>`).join('');

  return `
    <aside class="sidebar" id="sidebar">
      <div class="sidebar__brand">
        ${LOGO_FULL}
        <div class="sidebar__title">${'MOONSHOT'.split('').map(c => `<span>${c}</span>`).join('')}</div>
      </div>
      <nav class="sidebar__nav">
        ${items}
      </nav>
      <div class="sidebar__footer">
        <a href="edit-info.html" class="nav-item ${active === 'edit' ? 'active' : ''}">
          ${icon('edit', 19)}
          <span>Essentials</span>
        </a>
      </div>
    </aside>
    <div class="backdrop" id="backdrop"></div>`;
}

/* ---- Build header ---- */
function buildHeader(title, subtitle) {
  return `
    <header class="header">
      <div style="display:flex; align-items:center; gap:14px;">
        <button class="hamburger" id="hamburger" aria-label="Menu">${icon('menu', 20)}</button>
        <div class="header__titles">
          <h1>${title || ''}</h1>
          ${subtitle ? `<p>${subtitle}</p>` : ''}
        </div>
      </div>
      <div class="header__actions">
        <a href="notifications.html" class="icon-btn" aria-label="Notifications">
          ${icon('bell', 18)}<span class="icon-btn__dot"></span>
        </a>
        <div class="profile">
          <div class="profile__avatar">${cachedAvatarSvg()}</div>
          <div class="profile__name">${rfShortName(rfCache())}<span>${rfCache().role}</span></div>
        </div>
        <button class="more-btn" aria-label="Settings">${icon('more', 20)}</button>
      </div>
    </header>`;
}

/* ---- Welcome greetings (cycled, not time-based) ---- */
const GREETINGS = [
  'Welcome back, Hansini.',
  'Hansini is back...',
  'Good to see you again, Hansini.',
  'Welcome, Hansini. Let’s get started.',
  'Hi Hansini, ready to continue?',
  'Welcome back, Hansini. Let’s keep things moving.',
  'Nice to have you back, Hansini.',
  'Hello Hansini, everything is set for you.',
  'Hi Hansini, let’s make today productive.',
  'Welcome back, Hansini. Let’s pick up where you left off.',
  'Great to see you, Hansini.',
  'Welcome, Hansini. Let’s manage today’s tasks.',
  'Hi Hansini, let’s stay organized today.',
  'Welcome back, Hansini. Time to review your updates.',
  'Hello Hansini, your system is ready.',
  'Welcome, Hansini. Let’s move your work forward.',
  'Welcome back, Hansini. Let’s start strong.',
  'Good day, Hansini.',
  'Hello Hansini, let’s focus on today’s progress.',
  'Hi Hansini, let’s keep the momentum going.',
  'Welcome back, Hansini. Today’s work starts here.',
  'Hello Hansini, ready to make progress?',
  'Welcome, Hansini. Let’s turn plans into progress.',
  'Welcome back, Hansini. Let’s get things done.',
  'Welcome, Hansini. Stay focused and organized.',
  'Hi Hansini, let’s continue your workflow.',
  'Welcome back, Hansini. You’re all set.',
  'Hello Hansini, ready when you are.',
  'Welcome, Hansini. Let’s handle today smoothly.',
  'Welcome back, Hansini. Let’s make it a productive session.',
  'Hello Hansini, let’s keep everything on track.',
  'Welcome, Hansini. Your workspace is ready for action.',
  'Hi Hansini, let’s begin.',
];

/* Cycle through the list on each visit (falls back to random if storage is blocked). */
function greeting() {
  let g;
  try {
    const key = 'moonshot_greet_idx';
    let i = parseInt(localStorage.getItem(key) || '-1', 10);
    i = (isNaN(i) ? -1 : i) + 1;
    if (i >= GREETINGS.length) i = 0;
    localStorage.setItem(key, String(i));
    g = GREETINGS[i];
  } catch (_) {
    g = GREETINGS[Math.floor(Math.random() * GREETINGS.length)];
  }
  try { const nm = localStorage.getItem('rf_displayName'); if (nm) g = g.replace(/Hansini/g, nm); } catch (_){}
  return g;
}

/* ---- Mount everything ---- */
function mountLayout() {
  const body = document.body;
  const page     = body.dataset.page || 'home';
  let   title    = body.dataset.title || '';
  const subtitle = body.dataset.subtitle || '';

  const sidebarMount = document.getElementById('sidebar-mount');
  const headerMount  = document.getElementById('header-mount');
  if (sidebarMount) sidebarMount.innerHTML = buildSidebar(page);
  if (headerMount)  headerMount.innerHTML  = buildHeader(title, subtitle);

  // Mobile drawer toggle
  const sidebar   = document.getElementById('sidebar');
  const backdrop  = document.getElementById('backdrop');
  const hamburger = document.getElementById('hamburger');
  const toggle = () => {
    sidebar.classList.toggle('open');
    backdrop.classList.toggle('open');
  };
  if (hamburger) hamburger.addEventListener('click', toggle);
  if (backdrop)  backdrop.addEventListener('click', toggle);
}

document.addEventListener('DOMContentLoaded', mountLayout);

/* ---- Gate the app behind Re-Fit auth ----
   Loads the guard module (redirect to auth.html when signed out, paint the
   live profile, wire the ⋮ menu). Runs only on pages that include this layout
   (i.e. the MoonShot app — not the auth / projects / admin screens). */
import('./auth.js').then(m => m.guardApp()).catch(e => console.error('Auth guard failed to load', e));

/* Expose icon() globally so pages can reuse it */
window.icon = icon;

/* ---- Global loading / buffering overlay ----
   window.showBusy(msg) / window.hideBusy(). The spinner only appears if the
   operation actually takes longer than DELAY ms, so fast Firebase calls cause
   no flash. Reference-counted so overlapping calls behave. */
(function setupBusy(){
  const DELAY = 350;
  let count = 0, el = null, label = null, timer = null, pendingMsg = 'Loading…';
  function ensure(){
    if (el) return;
    el = document.createElement('div');
    el.className = 'busy-overlay';
    el.innerHTML = '<div class="busy-box"><div class="busy-spinner"></div><div class="busy-msg" id="busy-msg">Loading…</div></div>';
    document.body.appendChild(el);
    label = el.querySelector('#busy-msg');
  }
  const shown = () => el && el.classList.contains('show');
  window.showBusy = function(msg){
    if (msg) pendingMsg = msg;
    count++;
    if (!timer && !shown()){
      timer = setTimeout(() => { timer = null; ensure(); label.textContent = pendingMsg; el.classList.add('show'); }, DELAY);
    }
  };
  window.hideBusy = function(){
    count = Math.max(0, count - 1);
    if (count === 0){
      if (timer){ clearTimeout(timer); timer = null; }
      if (el) el.classList.remove('show');
    }
  };
  window.resetBusy = function(){ count = 0; if (timer){ clearTimeout(timer); timer = null; } if (el) el.classList.remove('show'); };
})();
