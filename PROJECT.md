# MoonShot — Keells Project Management

A lightweight web app for tracking Keells retail-outlet build projects: outlet
status, critical-path timelines (Gantt), fabrication, suppliers, a calendar and
a map. It is plain **HTML + CSS + JavaScript** (no build step, no framework) with
**Firebase Firestore** for live data.

---

## Running the app

There is nothing to compile. Because the code uses ES modules and talks to
Firebase, it must be served over `http://` (not opened as a `file://` path).

- In VS Code, right-click `index.html` → **Open with Live Server**, or
- run any static server in this folder, e.g. `python -m http.server 8080`,
  then open `http://localhost:8080/`.

Firebase configuration lives in `firebase.js`. The app connects to Firestore and
uses live listeners, so changes show up across open tabs automatically.

---

## Project structure

```
moonshot/
├── index.html            Home (rotating greeting + overview)
├── outlets.html          Outlet list, profile popup, status report
├── timeline.html         Per-outlet Gantt timeline + status editing + export
├── calendar.html         Calendar view
├── fabrication.html      Fabrication tracking
├── suppliers.html        Supplier directory
├── edit-info.html        Outlet info editor
├── notifications.html    Notifications
├── map.html              Outlet map
│
├── assets/
│   └── logo-full-white.png   White Keells logo (transparent background)
│
└── js/
    ├── layout.js         Shared sidebar/header, nav, icons, home greeting
    ├── firebase.js       Firebase project config + init
    ├── db.js             Firestore data layer (live onSnapshot sync)
    ├── constants.js      Status sets, task types, suppliers, RSM steps
    ├── ui.js             Reusable widgets: custom select / date popovers
    ├── dialog.js         Branded alert()/confirm() replacement
    ├── outlet-form.js    Add / edit outlet form
    ├── timeline-editor.js  Timeline (task) editor with drag, rich text, undo
    └── export.js         Timeline export to Excel + PDF (with Gantt)
```

Pages are thin shells; `layout.js` injects the shared sidebar and header into
each one and highlights the active nav item.

---

## Key concepts

**Statuses.** The app's canonical task statuses are **Completed**, **In Progress**
and **On Hold**. Older/loose values (`Done`, `Ongoing`, `Hold`, `Upcoming`…) are
normalised on the way out so exports always read consistently.

**Timeline editor** (`timeline-editor.js`)
- One scrollable table (sticky header); the rest of the dialog stays fixed.
- Hover between rows to **insert a task**; drag the handle to reorder.
- A top-right toolbar provides **Undo / Redo** (Undo restores accidentally
  deleted rows), **Bold / Italic / Underline**, a **text-colour** picker (preset
  swatches, a full-spectrum picker, and a hex field) and **super/subscript**.
- Task descriptions are rich text (formatting is saved with the task).

**Exports** (`export.js`) — `window.exportOutletTimeline(outletId, 'excel'|'pdf')`
- Title: `Moonshot Critical Path - {Outlet} {Code}` with an
  `Exported on: {weekday}, {date}` line.
- Both formats render a coloured **Gantt**: light-grey header band, a
  month + year row above the day row, weekday letters and day numbers, weekends
  flagged on the date header only, full-cell coloured bars and a coloured
  **status pill** per row. A leading `#` column numbers the tasks.
- Status in exports is date-aware: a task with no explicit status that starts in
  the future is shown as **Upcoming**; one already started/past is left blank.
- PDF is A3 landscape (up to 35 rows per page) with rounded table corners; Excel
  freezes the header rows/columns.

**Dialogs** (`dialog.js`) — `window.uiAlert(msg, opts)` / `window.uiConfirm(msg, opts)`
return Promises and replace the browser's native pop-ups with styled ones
(`type`: `warn` | `danger` | `info` | `success`).

---

## Design tokens

Colours, spacing and component styles live in `:root` inside `css/style.css`
(brand greens `--green` / `--green-dark`, and status colours
`--c-success` / `--c-info` / `--c-warn` / `--c-danger` / `--c-neutral` with
matching `-bg` variants). Prefer these variables over hard-coded colours so the
UI stays consistent.

---

## Notes for future edits

- No bundler — just add a `<script type="module">` (or plain `<script>` for the
  non-module helpers like `dialog.js`) and reload.
- Keep new statuses in sync between `constants.js` and the normaliser in
  `export.js`.
- The logo is white on transparency; place it on a dark surface (the sidebar).
