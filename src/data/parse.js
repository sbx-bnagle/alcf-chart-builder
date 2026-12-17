// Parse CSV / JSON into a dataset: { columns: [{ name, type }], rows: [{...}] }.
// Types: "number", "date", "string". Dates are stored as ISO strings.

export function parseCSV(text) {
  const rows = [];
  let row = [], field = "", inQuotes = false;
  const src = String(text).replace(/^﻿/, "");
  const delim = detectDelimiter(src);
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (inQuotes) {
      if (c === '"') {
        if (src[i + 1] === '"') { field += '"'; i++; } else inQuotes = false;
      } else field += c;
    } else if (c === '"') inQuotes = true;
    else if (c === delim) { row.push(field); field = ""; }
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && src[i + 1] === "\n") i++;
      row.push(field); field = "";
      if (row.some((v) => v !== "")) rows.push(row);
      row = [];
    } else field += c;
  }
  row.push(field);
  if (row.some((v) => v !== "")) rows.push(row);
  if (!rows.length) return [];
  const header = uniqueHeaders(rows[0]);
  return rows.slice(1).map((r) => Object.fromEntries(header.map((h, i) => [h, (r[i] ?? "").trim()])));
}

// Comma by default; tab when the header line has tabs and no commas (pasted from a spreadsheet).
function detectDelimiter(src) {
  const end = src.search(/\r|\n/);
  const firstLine = end === -1 ? src : src.slice(0, end);
  return firstLine.includes("\t") && !firstLine.includes(",") ? "\t" : ",";
}

function uniqueHeaders(raw) {
  const seen = new Map();
  return raw.map((h, i) => {
    let name = String(h || `column_${i + 1}`).trim() || `column_${i + 1}`;
    const n = seen.get(name) || 0;
    seen.set(name, n + 1);
    return n ? `${name}_${n + 1}` : name;
  });
}

// Accepts an array of objects, or an object containing one (optionally at a dot path),
// or a keyed object of objects (converted to rows with a "key" column).
export function parseJSON(text, path = "") {
  let data = typeof text === "string" ? JSON.parse(text) : text;
  if (path) for (const part of path.split(".").filter(Boolean)) data = data?.[part];
  if (data == null) throw new Error(path ? `Nothing found at path "${path}".` : "The JSON is empty.");
  if (!Array.isArray(data)) {
    if (typeof data !== "object") throw new Error("Expected an array or object of records.");
    const arrays = Object.entries(data).filter(([, v]) => Array.isArray(v) && v.length && typeof v[0] === "object");
    if (!path && arrays.length === 1) data = arrays[0][1];
    else data = Object.entries(data).map(([key, v]) => (v && typeof v === "object" ? { key, ...v } : { key, value: v }));
  }
  return data.map((r) => flatten(r && typeof r === "object" ? r : { value: r }));
}

export function jsonPaths(text) {
  // Suggest dot paths to arrays or keyed objects, for the JSON path picker.
  const out = [];
  const walk = (v, p, depth) => {
    if (depth > 3 || v == null || typeof v !== "object") return;
    if (Array.isArray(v)) { if (v.length && typeof v[0] === "object") out.push({ path: p, count: v.length }); return; }
    const vals = Object.values(v);
    if (p && vals.length > 2 && vals.every((x) => x && typeof x === "object" && !Array.isArray(x))) out.push({ path: p, count: vals.length });
    for (const [k, child] of Object.entries(v)) walk(child, p ? `${p}.${k}` : k, depth + 1);
  };
  try { walk(typeof text === "string" ? JSON.parse(text) : text, "", 0); } catch { /* not JSON */ }
  return out;
}

function flatten(obj, prefix = "", out = {}) {
  for (const [k, v] of Object.entries(obj)) {
    const key = prefix ? `${prefix}.${k}` : k;
    if (v && typeof v === "object" && !Array.isArray(v) && Object.keys(v).length <= 20 && prefix.split(".").length < 2) flatten(v, key, out);
    else if (Array.isArray(v)) out[key] = v.every((x) => x == null || typeof x !== "object") ? v.join("; ") : `${v.length} item${v.length === 1 ? "" : "s"}`;
    else if (v && typeof v === "object") out[key] = JSON.stringify(v).slice(0, 200);
    else out[key] = v;
  }
  return out;
}

const NUM_RE = /^[-+]?(\$)?\(?[\d,]*\.?\d+(e[-+]?\d+)?\)?%?$/i;
export function toNumber(v) {
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  if (v == null) return null;
  const s = String(v).trim();
  if (!s || !NUM_RE.test(s)) return null;
  const neg = /^\(.*\)$/.test(s);
  const n = Number(s.replace(/[$,%()+]/g, ""));
  return Number.isFinite(n) ? (neg ? -n : n) : null;
}

const DATE_RES = [/^\d{4}-\d{2}(-\d{2})?([T ]\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:?\d{2})?)?$/, /^\d{1,2}\/\d{1,2}\/\d{2,4}$/, /^[A-Z][a-z]{2,8} \d{4}$/, /^\d{4}$/];
export function toDate(v) {
  if (v == null || v === "") return null;
  if (v instanceof Date) return Number.isNaN(+v) ? null : v;
  const s = String(v).trim();
  if (!DATE_RES.some((re) => re.test(s))) return null;
  const d = /^\d{4}$/.test(s) ? new Date(`${s}-01-01T00:00:00`) : /^\d{4}-\d{2}$/.test(s) ? new Date(`${s}-01T00:00:00`) : new Date(s.length === 10 && s[4] === "-" ? `${s}T00:00:00` : s);
  return Number.isNaN(+d) ? null : d;
}

export function inferColumns(rows) {
  const names = [];
  for (const r of rows.slice(0, 200)) for (const k of Object.keys(r)) if (!names.includes(k)) names.push(k);
  return names.map((name) => {
    const vals = rows.slice(0, 500).map((r) => r[name]).filter((v) => v !== "" && v != null);
    if (!vals.length) return { name, type: "string" };
    if (vals.every((v) => toNumber(v) !== null)) {
      // four-digit integers that look like years are treated as dates only when the name says so
      if (/year|date|time|month|day/i.test(name) && vals.every((v) => toDate(v))) return { name, type: "date" };
      return { name, type: "number" };
    }
    if (vals.every((v) => toDate(v))) return { name, type: "date" };
    return { name, type: "string" };
  });
}

// Normalize values to their column types (numbers as numbers, dates as ISO strings).
export function typedRows(rows, columns) {
  return rows.map((r) => {
    const out = {};
    for (const { name, type } of columns) {
      const v = r[name];
      if (type === "number") out[name] = toNumber(v);
      else if (type === "date") { const d = toDate(v); out[name] = d ? d.toISOString() : null; }
      else out[name] = v == null ? "" : String(v);
    }
    return out;
  });
}

export function makeDataset({ id, name, rows, source }) {
  const columns = inferColumns(rows);
  return {
    id,
    name: String(name || "Dataset").slice(0, 80),
    columns,
    rows: typedRows(rows, columns).slice(0, 5000),
    truncated: rows.length > 5000,
    source: {
      kind: "upload", url: "", format: "csv", jsonPath: "", description: "", owner: "", refresh: "manual",
      ...source,
    },
    fetchedAt: new Date().toISOString(),
  };
}

export function toCSV(columns, rows) {
  const esc = (v) => {
    const s = v == null ? "" : String(v);
    return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return [columns.map((c) => esc(c.name ?? c)).join(","), ...rows.map((r) => columns.map((c) => esc(r[c.name ?? c])).join(","))].join("\r\n");
}
