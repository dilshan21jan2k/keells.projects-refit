/* ============================================================
   MOONSHOT — Reference data (dropdown options & status sets)

   The work-type / supplier catalog is now MANAGED FROM THE UI
   (Master Tools → Manage Categories) and persisted in Firestore
   (settings/catalog). The values below are only the DEFAULTS used
   to seed that document the first time, and the fallback when the
   settings document hasn't loaded yet.
   ============================================================ */

/* Outlet lifecycle status (Primary Data) */
export const OUTLET_STATUSES = ["In Pipeline", "In Progress", "Completed", "Handed Over", "On Hold"];

/* Tranches */
export const TRANCHES = [1, 2, 3, 4];
/* Dynamic tranche count: at least the 4 base tranches, extended to the
   highest tranche number actually assigned to any outlet. Lets the outlet
   form add tranche 5, 6, … and have every other view follow automatically. */
export function maxTranche(outlets){
  let mx = TRANCHES.length;
  (outlets || []).forEach(o => { const t = Number(o && o.tranche); if (!isNaN(t) && t > mx) mx = t; });
  return mx;
}
export function trancheList(outlets){
  const n = maxTranche(outlets);
  return Array.from({ length: n }, (_, i) => i + 1);
}

/* RSM step states (label "On Hold" shown in the form) */
export const RSM_STATES = ["Done", "Ongoing", "Hold"];
export const RSM_STATE_LABELS = { Done: "Done", Ongoing: "Ongoing", Hold: "On Hold" };

/* RSM steps (each takes an RSM_STATES value) */
export const RSM_STEPS = [
  { key: "amendmentApproval", label: "Amendment approval" },
  { key: "siteVisit",         label: "Site visit" },
  { key: "boq",               label: "BOQ" },
  { key: "supplierQuotes",    label: "Supplier Quotes" },
  { key: "negotiation",       label: "Negotiation" },
  { key: "tenderApproval",    label: "Tender committee approval" },
  { key: "scm",               label: "SCM" },
  { key: "advanceRelease",    label: "Advance release date" },
];

/* Task status (critical-path tasks) */
export const TASK_STATUSES = ["Completed", "In Progress", "On Hold"];
/* ============================================================
   WORK-TYPE / SUPPLIER CATALOG  (flat model — no groups)

   - workTypes       : ordered list of work-type NAMES (plain strings).
   - suppliersByType  : suppliers assigned to each work type, keyed by the
     work-type name. Each work type has its own supplier list.

   Managed from the UI (Essentials → Edit Work Type/Supplier) and stored in
   settings/catalog. Older documents that used a `group` layer + suppliersByGroup
   are migrated to this shape on read by normalizeCatalog().
   ============================================================ */
const _FURN = ["Nilmini Furniture", "Lotek", "KC Furniture", "The Interior", "New Interiors", "Pine Wood Creations", "KD Industries", "Live Solutions"];
export const DEFAULT_CATALOG = {
  workTypes: [
    "Furniture - Main Category",
    "Furniture - Sub Category 01",
    "Furniture - Sub Category 02",
    "Furniture - Sub Category 03",
    "Graphics",
    "Graphics (Orange Coverings)",
    "Graphics Signages",
    "Stickering",
    "Stainless Steel (SS)",
    "Civil",
    "Electrical",
    "Network",
  ],
  suppliersByType: {
    "Furniture - Main Category":   _FURN.slice(),
    "Furniture - Sub Category 01": _FURN.slice(),
    "Furniture - Sub Category 02": _FURN.slice(),
    "Furniture - Sub Category 03": _FURN.slice(),
    "Graphics":                    ["Promowatch", "Modern Arts", "Neon Global", "Romet BTL", "RGB"],
    "Graphics (Orange Coverings)": ["Promowatch", "Sky Sign Ads", "Fly Ads"],
    "Graphics Signages":           ["Neon Global", "Thunder & Neon", "Sky Sign Ads", "SPP Ads", "Ashans Ads"],
    "Stickering":                  ["Deebug", "DPL", "Savannah", "Fly Ads"],
    "Stainless Steel (SS)":        ["Hiru Steel", "Rinnov", "Reenforce", "NS Aluminium"],
    "Civil":                       ["New Kanro", "Concept 79", "WideArc", "Lee Trading"],
    "Electrical":                  ["Silver Tech", "Singer", "Asparai", "Uniyam"],
    "Network":                     ["CPC", "Shewin's", "Damn Coffee"],
  },
};

/* ------------------------------------------------------------
   Migration + helpers. normalizeCatalog() accepts either the new flat
   shape or the old grouped shape and always returns the flat shape.
   ------------------------------------------------------------ */
function _clone(o){ return JSON.parse(JSON.stringify(o)); }

export function normalizeCatalog(raw){
  if (!raw || !Array.isArray(raw.workTypes) || !raw.workTypes.length) return _clone(DEFAULT_CATALOG);
  const src = raw.suppliersByType || raw.suppliersByGroup || {};
  // group lookup only relevant for the old shape (workTypes were {name,group})
  const groupFor = name => {
    const w = raw.workTypes.find(x => x && typeof x !== 'string' && x.name === name);
    return w ? (w.group || w.name) : name;
  };
  const names = raw.workTypes.map(w => typeof w === 'string' ? w : (w && w.name)).filter(Boolean);
  const suppliersByType = {};
  names.forEach(n => {
    const key = raw.suppliersByType ? n : groupFor(n);   // new shape keys by name; old by group
    suppliersByType[n] = Array.isArray(src[key]) ? src[key].slice() : [];
  });
  return { workTypes: names, suppliersByType };
}

// The plain list of work-type names (used in work-type dropdowns).
export function workTypeNames(catalog = DEFAULT_CATALOG) {
  return (catalog.workTypes || []).map(w => typeof w === 'string' ? w : (w && w.name)).filter(Boolean);
}

// suppliers available for a specific work type.
export function suppliersForType(name, catalog = DEFAULT_CATALOG) {
  const src = catalog.suppliersByType || catalog.suppliersByGroup || {};
  return src[name] || [];
}

// ordered list of work types (each is its own column/section — no grouping).
export function catalogGroups(catalog = DEFAULT_CATALOG) {
  return workTypeNames(catalog);
}

// compatibility shim: a work type is now its own key, so this is the identity.
export function groupOf(name, catalog = DEFAULT_CATALOG) { return name; }

// Supplier sections for grouped dropdowns — one section per work type.
export function supplierSections(catalog = DEFAULT_CATALOG) {
  const src = catalog.suppliersByType || catalog.suppliersByGroup || {};
  return workTypeNames(catalog)
    .map(n => ({ group: n, suppliers: src[n] || [] }))
    .filter(s => s.suppliers.length);
}

// Flat master supplier list (all suppliers across all work types, de-duplicated).
export function allSuppliers(catalog = DEFAULT_CATALOG) {
  const src = catalog.suppliersByType || catalog.suppliersByGroup || {};
  const out = [];
  Object.values(src).forEach(list => (list || []).forEach(s => { if (!out.includes(s)) out.push(s); }));
  return out;
}

/* ------------------------------------------------------------
   Legacy exports (kept so any older references keep working).
   ------------------------------------------------------------ */
export const TASK_TYPES = [{ code: "", name: "Unassigned" }, ...workTypeNames().map(n => ({ code: "", name: n }))];
export const FAB_CATEGORIES = workTypeNames();
export const OTHER_SUPPLIER_TYPES = ["Civil", "Electrical", "Network"];
export const SUPPLIERS = allSuppliers();

