# MoonShot — Keells Project Management

MoonShot is a lightweight, browser-based dashboard for planning and tracking Keells retail‑outlet
build‑outs ("Project Moonshot"). It manages each outlet's lifecycle, its critical‑path timeline
(Gantt), fabrication and supplier records, and produces polished PDF / Excel timeline exports.

The app is **pure HTML + CSS + vanilla JavaScript** (no build step, no framework) backed by
**Firebase Firestore** for live, real‑time data sync across everyone who has it open.

---

## Running the app

There is nothing to compile. Because it uses ES modules and Firebase, open it through a local
web server rather than double‑clicking the HTML:

1. Open the project folder in **VS Code**.
2. Install the **Live Server** extension.
3. Right‑click `index.html` → **Open with Live Server**.

Firebase configuration lives in `firebase.js`. Replace the config object there if you point the
app at a different Firestore project. No other setup is required.

> A modern browser is required (Chrome, Edge, Firefox, Safari). The exports load `jsPDF` and
> `ExcelJS` from a CDN on demand, so the export buttons need an internet connection the first time.

---

## Folder structure

```
moonshot/
├─ index.html            Home / overview dashboard
├─ outlets.html          Outlet list, profile popup, add/edit outlet form
├─ timeline.html         Per‑outlet critical‑path Gantt + timeline editor + export
├─ calendar.html         Calendar view of tasks
├─ fabrication.html      Fabrication tracking
├─ suppliers.html        Supplier records
├─ edit-info.html        Edit outlet primary info (also opens the timeline editor)
├─ notifications.html    Notifications
├─ map.html              Outlet map
├─ README.md             This file
├─ assets/
│  └─ logo-full-white.png   Transparent white Keells logo (used in the sidebar)
├─ css/
│  └─ style.css          All styling + design tokens (CSS variables in :root)
└─ js/
   ├─ firebase.js        Firebase app/Firestore initialisation + config
   ├─ db.js              Data layer: all Firestore reads/writes + live listeners
   ├─ constants.js       Dropdown option sets & status definitions
   ├─ layout.js          Shared sidebar/header layout, nav, icons, home greeting
   ├─ ui.js              Reusable UI widgets: custom select, custom date picker, status colours
   ├─ dialog.js          Styled alert/confirm dialogs (uiAlert / uiConfirm)
   ├─ outlet-form.js     Add / edit outlet form (window.openOutletForm)
   ├─ timeline-editor.js Timeline editor modal (window.openTimelineEditor)
   └─ export.js          PDF + Excel timeline export (window.exportOutletTimeline)
```

---

## How the pieces fit together

**Shared layout** — Every page includes `layout.js`, which injects the sidebar, header and
navigation, so the pages themselves stay tiny. The home page title cycles through a set of
greetings on each visit.

**Data layer (`db.js`)** — A single module wraps all Firestore access. UI code never talks to
Firestore directly; it calls helpers such as `listenOutlets`, `getOutletTasks`,
`replaceOutletTasks`, `saveOutlet`, `saveFabrication`, etc. Live views use `onSnapshot` listeners
(`listenOutlets`, `listenOutletTasks`, …) so changes appear without a refresh. Helpers like
`computeProgress`, `computeDuration` and `computeAutoStatus` derive values used across the UI.

**Reference data (`constants.js`)** — Central lists you can edit freely:

- `OUTLET_STATUSES` — In Pipeline, In Progress, Completed, Handed Over, On Hold
- `TASK_STATUSES` — Completed, In Progress, On Hold
- `TASK_TYPES` — work/fabrication types with short codes (FM, GR, SS, CV, EL, NW, …)
- `FAB_CATEGORIES`, `RSM_STEPS`, `RSM_STATES`, `TRANCHES`

**Reusable widgets (`ui.js`)** — `customSelect` and `customDate` render the styled dropdown and
date popovers used throughout the forms and the timeline editor, plus the shared status colour map.

**Dialogs (`dialog.js`)** — `window.uiAlert(message, opts)` and `window.uiConfirm(message, opts)`
return Promises and render styled popups (types: `warn`, `danger`, `info`, `success`) that match
the rest of the UI, replacing the browser's native `alert()` / `confirm()`.

---

## Timeline editor

Opened from the timeline / edit‑info pages via `window.openTimelineEditor(outletId, mode)`.

- One scroll region — only the task list scrolls; the toolbar and header stay put.
- Drag the grip handle to reorder rows; hover between rows for the **"+ Insert task here"** action.
- A toolbar (top‑right) provides **Undo / Redo** (Undo also brings back rows deleted by accident),
  **Bold / Italic / Underline**, a **text‑colour** picker (preset swatches, a full‑spectrum picker,
  and a hex‑code field), and **superscript / subscript**. Rich text is stored as HTML on the task
  name, so formatting is preserved on the timeline and in exports' text content.
- Each row carries: start/end dates, task description, responsible, department, type and status.
  Status can auto‑fill from the end date unless set manually.

Saving calls `replaceOutletTasks`, which rewrites that outlet's task set in Firestore.

---

## Exports (`export.js`)

`window.exportOutletTimeline(outletId, 'pdf' | 'excel')` builds a Gantt‑style critical‑path export;
`window.chooseExportFormat()` shows the format chooser. Both formats share the same design:

- Title: **`Moonshot Critical Path - {Outlet} {Code}`**, with an **"Exported on: {Weekday, Dth Mon YYYY, HH.MM}"** line.
- A **`#`** task‑number column, then Start Date, End Date, Task Description (left‑aligned),
  Responsible, Department, Status, then the Gantt calendar.
- Light‑grey header with a month + year band, a weekday‑letter row and day numbers; weekends are
  tinted red **only** on the date‑header cell.
- Status shown as a coloured **pill**: Completed (green), In Progress (blue), On Hold (amber),
  Upcoming (slate). Tasks with no status are resolved by date — **future** start ⇒ *Upcoming*,
  **today/past** ⇒ left blank.
- Full‑cell coloured Gantt bars, cell borders throughout, and rounded outer table corners (PDF).
- **PDF** — A3 landscape via jsPDF, up to ~35 rows per page with automatic pagination.
- **Excel** — via ExcelJS, with frozen header rows/columns and full‑cell status & bar colours.

Legacy status wording stored on old records ("Hold", "Ongoing", "Done", "Upcoming") is normalised
to the current set on export.

---

## Editing tips

- **Change dropdown options / statuses:** edit `js/constants.js`.
- **Change colours / spacing / fonts:** the design tokens live in `:root` at the top of
  `css/style.css` (e.g. `--green`, `--green-dark`, and the `--c-success/-info/-warn/-danger` status
  variables). Page‑specific tweaks are appended in clearly‑labelled blocks lower in the file.
- **Change export look:** colour palettes and layout constants are near the top of `js/export.js`.
- **Point at a different Firebase project:** edit the config in `js/firebase.js`.
