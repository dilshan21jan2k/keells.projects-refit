/* ============================================================
   MOONSHOT — Custom dialog (styled alert / confirm)
   Replaces the browser's default alert() / confirm() popups.

   Usage (both return Promises):
     await window.uiAlert('Saved successfully.', { type:'success' });
     const ok = await window.uiConfirm('Delete this outlet?', {
                  type:'danger', confirmText:'Delete', title:'Delete outlet' });
   ============================================================ */
(function () {
  const ICONS = {
    warn:    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z"/><line x1="12" x2="12" y1="9" y2="13"/><line x1="12" x2="12.01" y1="17" y2="17"/></svg>',
    danger:  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg>',
    info:    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><line x1="12" x2="12" y1="16" y2="12"/><line x1="12" x2="12.01" y1="8" y2="8"/></svg>',
    success: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><polyline points="22 4 12 14.01 9 11.01"/></svg>',
  };
  const TITLES = { warn: 'Warning', danger: 'Are you sure?', info: 'Notice', success: 'Done' };

  const overlay = document.createElement('div');
  overlay.className = 'dlg-overlay';
  overlay.innerHTML = `
    <div class="dlg" role="alertdialog" aria-modal="true">
      <div class="dlg__body">
        <div class="dlg__icon" id="dlg-icon"></div>
        <div class="dlg__text"><h4 id="dlg-title"></h4><p id="dlg-msg"></p></div>
      </div>
      <div class="dlg__footer" id="dlg-foot"></div>
    </div>`;
  document.body.appendChild(overlay);

  const elIcon = overlay.querySelector('#dlg-icon');
  const elTitle = overlay.querySelector('#dlg-title');
  const elMsg = overlay.querySelector('#dlg-msg');
  const elFoot = overlay.querySelector('#dlg-foot');

  let resolver = null;
  function settle(val) {
    overlay.classList.remove('open');
    document.removeEventListener('keydown', onKey);
    const r = resolver; resolver = null;
    if (r) r(val);
  }
  function onKey(e) {
    if (e.key === 'Escape') settle(false);
    else if (e.key === 'Enter') settle(true);
  }
  overlay.addEventListener('click', e => { if (e.target === overlay) settle(false); });

  function build({ message, title, type, confirm, confirmText, cancelText }) {
    type = type || (confirm ? 'warn' : 'info');
    elIcon.className = 'dlg__icon dlg__icon--' + type;
    elIcon.innerHTML = ICONS[type] || ICONS.info;
    elTitle.textContent = title || TITLES[type] || 'Notice';
    elMsg.textContent = message || '';
    elFoot.innerHTML = '';

    if (confirm) {
      const cancel = document.createElement('button');
      cancel.className = 'btn btn--ghost';
      cancel.textContent = cancelText || 'Cancel';
      cancel.onclick = () => settle(false);
      elFoot.appendChild(cancel);
    }
    const ok = document.createElement('button');
    ok.className = 'btn ' + (type === 'danger' ? 'btn--danger' : 'btn--primary');
    ok.textContent = confirmText || (confirm ? 'Confirm' : 'OK');
    ok.onclick = () => settle(true);
    elFoot.appendChild(ok);

    overlay.classList.add('open');
    document.addEventListener('keydown', onKey);
    setTimeout(() => ok.focus(), 30);
  }

  function open(opts) {
    return new Promise(res => {
      if (resolver) settle(false);   // close any prior dialog first
      resolver = res;
      build(opts);
    });
  }

  window.uiAlert = (message, opts = {}) =>
    open({ message, title: opts.title, type: opts.type || 'info',
           confirm: false, confirmText: opts.confirmText });

  window.uiConfirm = (message, opts = {}) =>
    open({ message, title: opts.title, type: opts.type || 'warn',
           confirm: true, confirmText: opts.confirmText, cancelText: opts.cancelText });
})();
