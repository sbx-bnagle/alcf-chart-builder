// Turn a panel spec + dataset into a render-ready frame.
import { LIMITS } from "../viz/spec.js";

const AGG = {
  sum: (vs) => vs.reduce((a, b) => a + b, 0),
  avg: (vs) => (vs.length ? vs.reduce((a, b) => a + b, 0) / vs.length : null),
  min: (vs) => (vs.length ? Math.min(...vs) : null),
  max: (vs) => (vs.length ? Math.max(...vs) : null),
  count: (vs) => vs.length,
  last: (vs) => (vs.length ? vs[vs.length - 1] : null),
  none: (vs) => (vs.length ? vs[vs.length - 1] : null),
};
export const aggregate = (fn, values) => {
  const nums = values.filter((v) => typeof v === "number" && Number.isFinite(v));
  return fn === "count" ? values.length : nums.length ? AGG[fn] ? AGG[fn](nums) : AGG.sum(nums) : null;
};

const RANGE_DAYS = { "last-7d": 7, "last-30d": 30, "last-90d": 90, "last-12m": 365 };

export function applyFilters(rows, filters = [], columns = []) {
  const typeOf = Object.fromEntries(columns.map((c) => [c.name, c.type]));
  return filters.filter((f) => f.field).reduce((rs, f) => rs.filter((r) => {
    const v = r[f.field];
    if (f.op === "contains") return String(v ?? "").toLowerCase().includes(String(f.value).toLowerCase());
    const isNum = typeOf[f.field] === "number";
    const isDate = typeOf[f.field] === "date";
    const a = isNum ? v : isDate ? Date.parse(v) : String(v ?? "");
    const b = isNum ? Number(f.value) : isDate ? Date.parse(f.value) : String(f.value);
    switch (f.op) {
      case "=": return isNum || isDate ? a === b : String(a).toLowerCase() === String(b).toLowerCase();
      case "!=": return isNum || isDate ? a !== b : String(a).toLowerCase() !== String(b).toLowerCase();
      case ">": return a > b;
      case ">=": return a >= b;
      case "<": return a < b;
      case "<=": return a <= b;
      default: return true;
    }
  }), rows);
}

// Time ranges are relative to the latest date in the snapshot, not today,
// so a monthly snapshot still shows "last 30 days" of its own data.
export function applyTimeRange(rows, field, range) {
  if (!field || !range || range === "all") return rows;
  const times = rows.map((r) => Date.parse(r[field])).filter(Number.isFinite);
  if (!times.length) return rows;
  const latest = new Date(Math.max(...times));
  let start;
  if (range === "ytd") start = new Date(latest.getFullYear(), 0, 1).getTime();
  else start = latest.getTime() - RANGE_DAYS[range] * 86400000;
  return rows.filter((r) => Date.parse(r[field]) >= start);
}

function groupBy(rows, key) {
  const m = new Map();
  for (const r of rows) {
    const k = r[key] ?? "";
    if (!m.has(k)) m.set(k, []);
    m.get(k).push(r);
  }
  return m;
}

function orderCategories(keys, xType, totals, sort) {
  if (xType === "date") return [...keys].sort((a, b) => Date.parse(a) - Date.parse(b));
  if (xType === "number") return [...keys].sort((a, b) => Number(a) - Number(b));
  if (sort === "desc") return [...keys].sort((a, b) => (totals.get(b) ?? 0) - (totals.get(a) ?? 0));
  if (sort === "asc") return [...keys].sort((a, b) => (totals.get(a) ?? 0) - (totals.get(b) ?? 0));
  return [...keys];
}

// Stable color slots: series are ranked by total over the *whole* dataset, so filtering or
// changing the time range never repaints a surviving series.
function stableSeriesOrder(rows, seriesField, yField) {
  const totals = new Map();
  for (const r of rows) totals.set(r[seriesField] ?? "", (totals.get(r[seriesField] ?? "") ?? 0) + (Number(r[yField]) || 0));
  return [...totals.keys()].sort((a, b) => totals.get(b) - totals.get(a));
}

export function prepare(panel, dataset, { timeRange } = {}) {
  const notes = [];
  if (!dataset) return { kind: "empty", notes: ["Choose a dataset."], series: [], categories: [] };
  const { columns } = dataset;
  const typeOf = Object.fromEntries(columns.map((c) => [c.name, c.type]));
  const { x, y, series: seriesField } = panel.encoding;
  const agg = panel.transform.aggregate;
  const xType = x ? typeOf[x] ?? "string" : null;
  const range = timeRange && timeRange !== "all" ? timeRange : panel.transform.timeRange;

  let rows = applyFilters(dataset.rows, panel.transform.filters, columns);
  if (xType === "date") rows = applyTimeRange(rows, x, range);
  const yFields = y.filter((f) => typeOf[f]);

  // --- single value (stat, meter)
  if (panel.type === "stat" || panel.type === "meter") {
    const yf = yFields[0];
    if (!yf) return { kind: "empty", notes: ["Choose a value field."], series: [], categories: [] };
    if (x && xType === "date") {
      const g = groupBy(rows, x);
      const keys = [...g.keys()].sort((a, b) => Date.parse(a) - Date.parse(b));
      const vals = keys.map((k) => aggregate(agg, g.get(k).map((r) => r[yf])));
      return { kind: "single", value: vals.at(-1) ?? null, previous: vals.length > 1 ? vals.at(-2) : null, previousLabel: keys.at(-2) ?? "", currentLabel: keys.at(-1) ?? "", trend: vals.slice(-12), trendLabels: keys.slice(-12), field: yf, xType, notes };
    }
    return { kind: "single", value: aggregate(agg, rows.map((r) => r[yf])), previous: null, trend: [], field: yf, xType, notes };
  }

  // --- table
  if (panel.type === "table") {
    let cols, out;
    if (x && agg !== "none" && yFields.length) {
      const g = groupBy(rows, x);
      out = [...g.entries()].map(([k, rs]) => ({ [x]: k, ...Object.fromEntries(yFields.map((f) => [f, aggregate(agg, rs.map((r) => r[f]))])) }));
      cols = [x, ...yFields];
    } else {
      cols = x || yFields.length ? [x, ...yFields].filter(Boolean) : columns.map((c) => c.name);
      out = rows.map((r) => Object.fromEntries(cols.map((c) => [c, r[c]])));
    }
    const sortField = yFields[0];
    if (panel.transform.sort !== "none" && sortField) out.sort((a, b) => (panel.transform.sort === "desc" ? -1 : 1) * ((a[sortField] ?? -Infinity) - (b[sortField] ?? -Infinity)));
    else if (x && xType === "date") out.sort((a, b) => Date.parse(a[x]) - Date.parse(b[x]));
    const limit = panel.transform.limit || 200;
    if (out.length > limit) notes.push(`Showing ${limit} of ${out.length} rows.`);
    return { kind: "table", table: { columns: cols.map((c) => ({ name: c, type: typeOf[c] ?? "string" })), rows: out.slice(0, limit) }, notes, series: [], categories: [] };
  }

  if (!x || !yFields.length) return { kind: "empty", notes: [!x ? "Choose a category or date field for the x axis." : "Choose a value field."], series: [], categories: [] };

  // --- part-to-whole (one series of parts)
  if (panel.type === "segmented") {
    const yf = yFields[0];
    const g = groupBy(rows, x);
    let parts = [...g.entries()].map(([k, rs]) => ({ name: String(k), value: aggregate(agg, rs.map((r) => r[yf])) ?? 0 })).filter((p) => p.value > 0);
    if (panel.transform.sort !== "asc" && panel.transform.sort !== "none") parts.sort((a, b) => b.value - a.value);
    else if (panel.transform.sort === "asc") parts.sort((a, b) => a.value - b.value);
    if (parts.length > LIMITS.maxSegments) {
      const keep = parts.slice(0, LIMITS.maxSegments - 1);
      const rest = parts.slice(LIMITS.maxSegments - 1);
      keep.push({ name: "Other", value: rest.reduce((a, p) => a + p.value, 0), other: true });
      notes.push(`${rest.length} smallest parts combined into "Other" (maximum ${LIMITS.maxSegments} parts).`);
      parts = keep;
    }
    const total = parts.reduce((a, p) => a + p.value, 0);
    return { kind: "parts", parts: parts.map((p, i) => ({ ...p, share: total ? p.value / total : 0, slot: i })), total, field: yf, notes, series: [], categories: [] };
  }

  // --- category/time series
  let seriesList;
  const g = groupBy(rows, x);
  if (seriesField && typeOf[seriesField]) {
    const yf = yFields[0];
    const order = stableSeriesOrder(dataset.rows, seriesField, yf);
    const present = new Set(rows.map((r) => r[seriesField] ?? ""));
    // Slots come from the global rank, so they never exceed the 8-color palette:
    // when the whole dataset has more than 8 series, ranks 8+ always fold into "Other" (slot 8).
    const colorable = order.length <= LIMITS.maxCategoricalSeries ? order : order.slice(0, LIMITS.maxCategoricalSeries - 1);
    const keys = colorable.filter((k) => present.has(k));
    const folded = order.filter((k) => present.has(k) && !colorable.includes(k));
    if (folded.length) notes.push(`${folded.length} smaller series combined into "Other" (maximum ${LIMITS.maxCategoricalSeries} colors).`);
    const foldedSet = new Set(folded);
    seriesList = keys.map((k) => ({ key: String(k), name: String(k) || "(blank)", slot: order.indexOf(k), field: yf, match: (r) => (r[seriesField] ?? "") === k }));
    if (folded.length) seriesList.push({ key: "__other", name: "Other", slot: LIMITS.maxCategoricalSeries - 1, other: true, field: yf, match: (r) => foldedSet.has(r[seriesField] ?? "") });
  } else {
    seriesList = yFields.slice(0, LIMITS.maxCategoricalSeries).map((f, i) => ({ key: f, name: f, slot: i, field: f, match: () => true }));
    if (yFields.length > LIMITS.maxCategoricalSeries) notes.push(`Only the first ${LIMITS.maxCategoricalSeries} value fields are plotted.`);
  }

  const totals = new Map([...g.entries()].map(([k, rs]) => [k, aggregate("sum", rs.map((r) => seriesList.reduce((a, s) => a + (s.match(r) ? Number(r[s.field]) || 0 : 0), 0)))]));
  let categories = orderCategories([...g.keys()], xType, totals, panel.transform.sort);
  const limit = panel.transform.limit;
  if (limit && categories.length > limit && xType !== "date") {
    const ranked = [...categories].sort((a, b) => (totals.get(b) ?? 0) - (totals.get(a) ?? 0)).slice(0, limit);
    const keep = new Set(ranked);
    notes.push(`Showing top ${limit} of ${categories.length} categories.`);
    categories = categories.filter((c) => keep.has(c));
  } else if (limit && categories.length > limit && xType === "date") {
    categories = categories.slice(-limit);
  }

  const series = seriesList.map((s) => ({
    key: s.key, name: s.name, slot: s.slot, other: !!s.other,
    values: categories.map((c) => aggregate(agg, (g.get(c) || []).filter(s.match).map((r) => r[s.field]))),
  }));
  return { kind: "series", xType, x, categories, series, notes };
}

// Flat table of a frame, used for the "View data as table" twin of every chart.
export function frameTable(frame, panel) {
  if (frame.kind === "table") return frame.table;
  if (frame.kind === "parts") return { columns: [{ name: panel.encoding.x, type: "string" }, { name: frame.field, type: "number" }, { name: "Share", type: "share" }], rows: frame.parts.map((p) => ({ [panel.encoding.x]: p.name, [frame.field]: p.value, Share: p.share })) };
  if (frame.kind === "single") {
    if (frame.trendLabels?.length) return { columns: [{ name: panel.encoding.x, type: "date" }, { name: frame.field, type: "number" }], rows: frame.trend.map((v, i) => ({ [panel.encoding.x]: frame.trendLabels[i], [frame.field]: v })) };
    return { columns: [{ name: frame.field, type: "number" }], rows: [{ [frame.field]: frame.value }] };
  }
  if (frame.kind === "series") {
    const cols = [{ name: frame.x, type: frame.xType === "date" ? "date" : "string" }, ...frame.series.map((s) => ({ name: s.name, type: "number" }))];
    return { columns: cols, rows: frame.categories.map((c, i) => Object.fromEntries([[frame.x, c], ...frame.series.map((s) => [s.name, s.values[i]])])) };
  }
  return { columns: [], rows: [] };
}
