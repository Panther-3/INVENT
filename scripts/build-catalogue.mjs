// One-time Excel parser: reads the two source workbooks, cleans and normalises
// the data, de-duplicates across files, validates, and writes a unified
// catalogue to src/lib/catalogue.json. Run: `npm run catalogue:build`.
//
// Source files have NO price or stock columns, so costPrice / sellingPrice /
// quantity are left unset (0) and must be entered later — the report flags this.

import pkg from "xlsx";
const XLSX = pkg;
import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, "..");

const SOURCES = [
  { file: "data/master-inventory.xlsx", sheet: "Master Inventory", kind: "master" },
  { file: "data/inventory-2-az.xlsx", sheet: "Inventory 2 A-Z", kind: "az" },
];

// --- cleaning helpers ------------------------------------------------------

const clean = (v) => {
  if (v === null || v === undefined) return null;
  const s = String(v).trim().replace(/\s+/g, " ");
  return s === "" ? null : s;
};

// Title-case words but keep codes (contain digits) and short acronyms as-is.
const titleWord = (w) => {
  if (/\d/.test(w)) return w;
  if (w.length <= 3 && w === w.toUpperCase()) return w;
  return w.charAt(0).toUpperCase() + w.slice(1).toLowerCase();
};
const title = (s) => (s ? s.split(" ").map(titleWord).join(" ") : s);

// Neither "ITEM NAME" nor "SUB-CATEGORY" is reliably the product name in the
// master file: sometimes ITEM NAME is a department ("Auto parts") and the
// sub-category is the product ("Brake pad"); for lubricants it's reversed
// (ITEM NAME "Engine Oil", sub-category junk "Lub"). Pick the most descriptive
// non-generic field.
const GENERIC = new Set([
  "auto parts", "auto part", "auto power", "auto", "lub", "lubi", "lubricant",
  "lubricants", "part", "parts", "suspension part", "general", "misc", "other", "n/a", "na",
]);
function nameFrom(...candidates) {
  for (const c of candidates) {
    const v = clean(c);
    if (v && !GENERIC.has(v.toLowerCase())) return title(v);
  }
  const fallback = candidates.map(clean).find(Boolean);
  return title(fallback) ?? "Item";
}

const UNIT_MAP = [
  { re: /^(\d+)?\s*(pcs|pc|pcc|pieces|piece)$/i, uom: "Piece" },
  { re: /set/i, uom: "Set" },
  { re: /pack/i, uom: "Pack" },
  { re: /^([\d.]+)\s*ml$/i, uom: "Milliliter" },
  { re: /^([\d.]+)\s*(l|ltr|liter|litre)$/i, uom: "Liter" },
  { re: /^([\d.]+)\s*qts?$/i, uom: "Quart" },
  { re: /kg/i, uom: "Kilogram" },
  { re: /^([\d.]+)\s*g$/i, uom: "Gram" },
  { re: /yard/i, uom: "Yard" },
];

// Returns { unitOfMeasure, unitSize } — unitSize keeps the original token.
function normaliseUnit(raw) {
  const s = clean(raw);
  if (!s) return { unitOfMeasure: null, unitSize: null };
  for (const { re, uom } of UNIT_MAP) if (re.test(s)) return { unitOfMeasure: uom, unitSize: s };
  return { unitOfMeasure: null, unitSize: s }; // e.g. 1200W, 2burners — kept raw
}

const PACKAGING_MAP = {
  box: "Box",
  bottle: "Bottle",
  can: "Can",
  "1can": "Can",
  gallon: "Gallon",
  part: "Part",
  paste: "Paste",
  piece: "Piece",
  packaged: "Packaged",
  "rubber package": "Rubber Package",
  set: "Set",
};
const normalisePackaging = (raw) => {
  const s = clean(raw);
  if (!s) return null;
  return PACKAGING_MAP[s.toLowerCase()] ?? title(s);
};

// --- parse -----------------------------------------------------------------

function readRows(file, sheet) {
  const wb = XLSX.readFile(resolve(root, file));
  const ws = wb.Sheets[sheet] ?? wb.Sheets[wb.SheetNames[0]];
  const rows = XLSX.utils.sheet_to_json(ws, { header: 1, raw: false, defval: null });
  const nonEmpty = rows.filter((r) => r.some((c) => c !== null && String(c).trim() !== ""));
  return nonEmpty;
}

const report = { perFile: {}, missing: [], unnormalisedUnits: new Set(), merges: [] };
const catalogue = [];
const seen = new Map(); // dedupe key -> code

function pushItem(item, srcLabel) {
  const key = [item.name, item.brand ?? "", item.specifications ?? ""].map((s) => (s ?? "").toLowerCase()).join("|");
  if (seen.has(key)) {
    report.merges.push({ code: item.code, mergedInto: seen.get(key), name: item.name, brand: item.brand });
    return false;
  }
  seen.set(key, item.code);
  if (!item.name || !item.category) report.missing.push({ code: item.code, name: item.name, source: srcLabel });
  if (item.unitSize && !item.unitOfMeasure) report.unnormalisedUnits.add(item.unitSize);
  catalogue.push(item);
  return true;
}

for (const { file, sheet, kind } of SOURCES) {
  const rows = readRows(file, sheet);
  const dataRows = rows.slice(1);
  let added = 0;
  dataRows.forEach((r, i) => {
    let item;
    if (kind === "master") {
      const [code, itemName, category, subCategory, brand, spec, unit, packaging] = r;
      const { unitOfMeasure, unitSize } = normaliseUnit(unit);
      item = {
        code: clean(code) ?? `MI-${String(i + 1).padStart(3, "0")}`,
        name: nameFrom(subCategory, itemName, category),
        department: title(clean(itemName)),
        category: title(clean(category)),
        subCategory: title(clean(subCategory)),
        brand: clean(brand),
        specifications: clean(spec),
        unitSize,
        unitOfMeasure,
        packaging: normalisePackaging(packaging),
        source: sheet,
      };
    } else {
      const [itemName, category, subCategory, brand, spec, unit, packaging] = r;
      const { unitOfMeasure, unitSize } = normaliseUnit(unit);
      item = {
        code: `AZ-${String(i + 1).padStart(3, "0")}`,
        name: title(clean(itemName)),
        department: null,
        category: title(clean(category)),
        subCategory: title(clean(subCategory)),
        brand: clean(brand),
        specifications: clean(spec),
        unitSize,
        unitOfMeasure,
        packaging: normalisePackaging(packaging),
        source: sheet,
      };
    }
    if (pushItem(item, sheet)) added += 1;
  });
  report.perFile[sheet] = { read: dataRows.length, added };
}

// --- write + report --------------------------------------------------------

catalogue.sort((a, b) => (a.category ?? "").localeCompare(b.category ?? "") || a.name.localeCompare(b.name));
writeFileSync(resolve(root, "src/lib/catalogue.json"), JSON.stringify(catalogue, null, 2));

console.log("\n=== Catalogue build report ===");
for (const [sheet, s] of Object.entries(report.perFile)) {
  console.log(`  ${sheet}: read ${s.read}, imported ${s.added}`);
}
console.log(`  Total unique products: ${catalogue.length}`);
console.log(`  Duplicates merged (Name+Brand+Spec): ${report.merges.length}`);
report.merges.forEach((m) => console.log(`    - ${m.code} "${m.name}" (${m.brand}) merged into ${m.mergedInto}`));
console.log(`  Rows missing required fields (name/category): ${report.missing.length}`);
report.missing.forEach((m) => console.log(`    - ${m.code} in ${m.source}`));
const unnorm = [...report.unnormalisedUnits];
console.log(`  Unit values kept raw (no standard UoM): ${unnorm.length}`);
if (unnorm.length) console.log(`    ${unnorm.join(", ")}`);
console.log(`  NOTE: price & stock are not in the source files — set them per product before selling.`);
console.log(`  Wrote src/lib/catalogue.json\n`);
