/* MOONSHOT — Firestore Check (admin dashboard tab).
   mountFirestoreCheck(container) renders a panel that probes every collection
   and document the app reads and writes, and reports exactly which are blocked.

   This exists because a denied Firestore rule makes onSnapshot fail SILENTLY —
   the callback simply never fires, so a page sits on "Loading…" forever with
   nothing in the console. This makes that invisible failure visible. */
import { runFirestoreDiagnostics, firestoreErrors } from './db.js';

const OK_I = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>';
const NO_I = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round"><path d="M18 6 6 18M6 6l12 12"/></svg>';

const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

export function mountFirestoreCheck(host){
  if (!host) return;
  host.innerHTML = `
    <div class="fc-head">
      <div>
        <h2>Firestore Check</h2>
        <p class="psub">Every read and write the app depends on, tested against your live security rules.</p>
      </div>
      <button class="btn btn--primary" id="fc-run">Run check</button>
    </div>
    <div id="fc-body"><div class="fc-loading">Running checks…</div></div>`;

  const body = host.querySelector('#fc-body');
  const btn  = host.querySelector('#fc-run');
  btn.onclick = () => run();

  async function run(){
    body.innerHTML = `<div class="fc-loading">Running checks…</div>`;
    btn.disabled = true; btn.style.opacity = .6;

    let d;
    try { d = await runFirestoreDiagnostics(); }
    catch (e){
      body.innerHTML = `<div class="fc-banner fc-banner--bad">Could not run the check: ${esc(e.message)}</div>`;
      btn.disabled = false; btn.style.opacity = 1; return;
    }

    const auth = d.signedIn
      ? `<div class="fc-banner fc-banner--ok">Signed in to Firebase Auth &middot; uid <code>${esc(d.uid)}</code></div>`
      : `<div class="fc-banner fc-banner--bad">
           <b>Not signed in to Firebase Auth.</b><br>
           The rules require a signed-in session, so every check below will be denied.
           Sign out and sign back in with an administrator account.
         </div>`;

    const rows = d.results.map(r => {
      const cls = r.ok ? 'ok' : (r.denied ? 'denied' : 'fail');
      const note = r.ok ? esc(r.info)
        : (r.denied ? 'Blocked by security rules' : esc(r.code + ' — ' + r.message));
      return `<div class="fc-row fc-row--${cls}">
          <span class="fc-ic">${r.ok ? OK_I : NO_I}</span>
          <span class="fc-lbl">${esc(r.label)}<small>${esc(r.path)} &middot; ${esc(r.kind)}</small></span>
          <span class="fc-note">${note}</span>
        </div>`;
    }).join('');

    const hint = d.summary.denied > 0
      ? `<div class="fc-banner fc-banner--warn">
           <b>${d.summary.denied} path${d.summary.denied > 1 ? 's are' : ' is'} blocked by your security rules.</b><br>
           Open <code>firestore.rules</code> (in the project root), paste it into
           Firebase console → Firestore → Rules, and Publish.
         </div>`
      : `<div class="fc-banner fc-banner--ok">All ${d.summary.ok} checks passed — every read and write is working.</div>`;

    const live = firestoreErrors();
    const liveHtml = live.length
      ? `<div class="fc-sec">Live listener errors this session</div>` +
        live.slice(-6).map(e => `<div class="fc-row fc-row--${e.denied ? 'denied' : 'fail'}">
            <span class="fc-ic">${NO_I}</span>
            <span class="fc-lbl">${esc(e.where)}<small>${esc(e.code)}</small></span>
            <span class="fc-note">${esc(e.message)}</span>
          </div>`).join('')
      : '';

    body.innerHTML = auth + hint + `<div class="fc-sec">Checks</div>` + rows + liveHtml;
    btn.disabled = false; btn.style.opacity = 1;
  }

  run();
  return { run };
}
