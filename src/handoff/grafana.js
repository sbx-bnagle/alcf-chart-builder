// Grafana dashboard JSON, both ways, so a draft can move between this tool and Grafana.
//
// Export: each chart becomes the nearest Grafana panel type, carrying the numbers it shows (after
// this tool's filters and totals) as CSV in a TestData "CSV content" query, so the dashboard opens
// in any Grafana with the TestData data source, with no access to the original data. Dashboard
// panels become rows. Grafana places panels on a 24-column grid; widths scale from the widget's
// own columns. What Grafana cannot show (eyebrows, subtitles, the chart palette, reference lines)
// stays in the Chart Builder file only.
//
// Import: Grafana panel types map back to chart types; rows become dashboard panels; CSV content
// in a panel's queries becomes a data source. Panels whose queries run against a live data source
// come in without data.
//
// Grafana's JSON model is from its documentation and exports (unverified here against a running
// Grafana): https://grafana.com/docs/grafana/latest/dashboards/build-dashboards/view-dashboard-json-model/

import { LAYOUT_COLUMNS, childrenOf, effectiveWidth, fitWidth, isGroup, newId, normalizeDashboard, SPEC_VERSION, topLevel } from "../viz/spec.js";
import { frameTable, prepare } from "../data/transform.js";
import { makeDataset, parseCSV, toCSV } from "../data/parse.js";

const DS = { type: "grafana-testdata-datasource", uid: "${DS_TESTDATA}" };
const TYPE_OUT = {
  line: "timeseries", area: "timeseries", column: "barchart", bar: "barchart", "stacked-column": "barchart", "stacked-bar": "barchart",
  stat: "stat", meter: "bargauge", segmented: "piechart", table: "table", text: "text",
};
const HEIGHT = { stat: 5, meter: 5, text: 5, table: 10 };
const STATUS_COLOR = { good: "green", warning: "yellow", serious: "orange", critical: "red" };
const TIME = { "last-7d": "now-7d", "last-30d": "now-30d", "last-90d": "now-90d", "last-12m": "now-1y", ytd: "now/y" };

export const isGrafanaDashboard = (obj) => !!obj && typeof obj === "object" && !obj.datasets && (Array.isArray(obj.panels) || Array.isArray(obj.dashboard?.panels));

function unitOut(format) {
  if (format.prefix) return `prefix:${format.prefix}`;
  if (format.suffix) return `suffix:${format.suffix}`;
  if (format.unit === "percent") return "percent";
  if (format.unit === "ratio") return "percentunit";
  return format.compact ? "short" : "none";
}

function panelOut(panel, dataset, timeRange, gridPos, notes) {
  const type = TYPE_OUT[panel.type];
  const out = { type, title: panel.title || "", description: panel.description || "", gridPos };
  if (panel.type === "text") {
    out.options = { mode: "markdown", content: panel.body || "" };
    return out;
  }
  out.datasource = DS;
  const frame = dataset ? prepare(panel, dataset, { timeRange }) : null;
  const table = frame ? frameTable(frame, panel) : { columns: [], rows: [] };
  if (!table.columns.length) notes.add(`"${panel.title || "Untitled"}" has no data yet, so it exports empty.`);
  out.targets = [{ refId: "A", datasource: DS, scenarioId: "csv_content", csvContent: table.columns.length ? toCSV(table.columns, table.rows) : "" }];
  const defaults = { unit: unitOut(panel.format), decimals: panel.format.decimals, custom: {} };
  if (panel.color.scheme === "status") {
    const steps = [...panel.options.thresholds].sort((a, b) => a.value - b.value).map((t) => ({ color: STATUS_COLOR[t.status] || "text", value: t.value }));
    defaults.thresholds = { mode: "absolute", steps: [{ color: "text", value: null }, ...steps] };
  }
  const legend = { showLegend: true, displayMode: "list", placement: "bottom" };
  if (type === "timeseries") {
    defaults.custom = { drawStyle: "line", lineWidth: 2, fillOpacity: panel.type === "area" ? 25 : 0, showPoints: "never" };
    out.options = { legend, tooltip: { mode: "multi" } };
  } else if (type === "barchart") {
    out.options = {
      orientation: /bar$/.test(panel.type) ? "horizontal" : "vertical",
      stacking: panel.type.startsWith("stacked") ? "normal" : "none",
      showValue: panel.options.valueLabels === "none" ? "never" : "auto",
      xField: table.columns[0]?.name, legend, tooltip: { mode: "multi" },
    };
  } else if (type === "stat") {
    out.options = { reduceOptions: { calcs: ["lastNotNull"], fields: "", values: false }, graphMode: table.rows.length > 1 ? "area" : "none", colorMode: panel.color.scheme === "status" ? "value" : "none", textMode: "value" };
  } else if (type === "bargauge") {
    defaults.min = 0;
    defaults.max = panel.options.meterMax;
    out.options = { orientation: "horizontal", displayMode: "basic", reduceOptions: { calcs: ["lastNotNull"], fields: "", values: false } };
  } else if (type === "piechart") {
    out.options = { pieType: "pie", displayLabels: ["percent"], reduceOptions: { calcs: ["lastNotNull"], fields: "", values: true }, legend };
  } else if (type === "table") {
    out.options = { showHeader: true };
  }
  if (panel.options.referenceLine?.enabled) notes.add("Reference lines do not carry over to Grafana.");
  out.fieldConfig = { defaults, overrides: [] };
  return out;
}

// Returns { json, notes }: the Grafana dashboard object, and what did not carry over.
export function toGrafana(input) {
  const dashboard = normalizeDashboard(input);
  const cols = LAYOUT_COLUMNS[dashboard.layout] || 6;
  const notes = new Set();
  const panels = [];
  let x = 0, y = 0, rowH = 0, id = 1;
  const newLine = () => { y += rowH; x = 0; rowH = 0; };
  const place = (panel, timeRange) => {
    const w = Math.max(1, Math.round((24 * effectiveWidth(dashboard, panel)) / cols));
    const h = HEIGHT[panel.type] || 8;
    if (x + w > 24) newLine();
    panels.push({ id: id++, ...panelOut(panel, dashboard.datasets[panel.datasetId], timeRange, { h, w, x, y }, notes) });
    x += w; rowH = Math.max(rowH, h);
  };
  const row = (title) => { newLine(); panels.push({ id: id++, type: "row", title, collapsed: false, gridPos: { h: 1, w: 24, x: 0, y }, panels: [] }); y += 1; };
  let inRow = false;
  let time = "all";
  for (const p of topLevel(dashboard.panels)) {
    if (isGroup(p)) {
      row(p.title);
      inRow = true;
      if (p.transform.timeRange !== "all") time = p.transform.timeRange;
      if (fitWidth(p.width, cols) < cols) notes.add("Grafana rows are always full width; dashboards narrower than the widget are widened.");
      for (const c of childrenOf(dashboard.panels, p.id)) place(c, p.transform.timeRange);
    } else {
      // In Grafana, panels below a row belong to it; an untitled row ends the previous one.
      if (inRow) { row(""); inRow = false; }
      place(p);
    }
  }
  if (dashboard.panels.some((p) => p.eyebrow || p.subtitle)) notes.add("Eyebrows and subtitles do not carry over; descriptions do.");
  notes.add("Grafana uses its own colors. Filters and totals are applied before export, so the numbers match.");
  const json = {
    __inputs: [{ name: "DS_TESTDATA", label: "TestData", description: "Holds each panel's numbers as CSV.", type: "datasource", pluginId: "grafana-testdata-datasource", pluginName: "TestData" }],
    title: dashboard.title,
    description: "Exported from the ALCF Chart Builder.",
    tags: ["alcf-chart-builder"],
    editable: true,
    schemaVersion: 39,
    time: TIME[time] ? { from: TIME[time], to: "now" } : { from: "now-5y", to: "now" },
    panels,
  };
  return { json, notes: [...notes] };
}

// ---------- import ----------

const TYPE_IN = { timeseries: "line", graph: "line", trend: "line", barchart: "column", bargauge: "meter", gauge: "meter", stat: "stat", singlestat: "stat", piechart: "segmented", table: "table", "table-old": "table", text: "text" };

function typeIn(p) {
  let t = TYPE_IN[p.type];
  if (t === "line" && (p.fieldConfig?.defaults?.custom?.fillOpacity ?? 0) > 0) t = "area";
  if (t === "column") {
    const stacked = ["normal", "percent"].includes(p.options?.stacking);
    t = p.options?.orientation === "horizontal" ? (stacked ? "stacked-bar" : "bar") : stacked ? "stacked-column" : "column";
  }
  return t;
}

function formatIn(defaults = {}) {
  const unit = String(defaults.unit || "");
  return {
    unit: unit === "percent" ? "percent" : unit === "percentunit" ? "ratio" : "number",
    prefix: unit.startsWith("prefix:") ? unit.slice(7, 13) : "",
    suffix: unit.startsWith("suffix:") ? unit.slice(7, 13) : "",
    decimals: Number.isFinite(defaults.decimals) ? Math.min(3, Math.max(0, defaults.decimals)) : 0,
    compact: unit === "short",
  };
}

const byPosition = (a, b) => (a.gridPos?.y ?? 0) - (b.gridPos?.y ?? 0) || (a.gridPos?.x ?? 0) - (b.gridPos?.x ?? 0);

// Returns { dashboard, notes }. Throws if the object is not a Grafana dashboard.
export function fromGrafana(obj) {
  const g = obj?.dashboard?.panels ? obj.dashboard : obj;
  if (!Array.isArray(g?.panels)) throw new Error("it has no Grafana panels.");
  const notes = new Set();
  const panels = [];
  const datasets = {};
  let group = null;
  const add = (p) => {
    const type = typeIn(p);
    if (!type) { notes.add(`Skipped ${p.type || "unknown"} panels: no matching chart type.`); return; }
    const width = Math.max(1, Math.round((6 * (p.gridPos?.w ?? 24)) / 24));
    const base = { id: newId(), parentId: group?.id || "", type, title: String(p.title || ""), description: String(p.description || ""), width: fitWidth(width, 6), format: formatIn(p.fieldConfig?.defaults) };
    if (type === "text") { panels.push({ ...base, body: String(p.options?.content ?? p.content ?? "").trim() }); return; }
    const csv = (p.targets || []).find((t) => typeof t?.csvContent === "string" && t.csvContent.trim())?.csvContent;
    if (!csv) { notes.add("Panels that query a live data source came in without data. Add it in Data sources and pick it in each panel."); panels.push({ ...base, datasetId: "" }); return; }
    const ds = makeDataset({ id: newId("ds"), name: p.title || "Imported data", rows: parseCSV(csv), source: { kind: "upload", format: "csv", description: "Imported from a Grafana dashboard." } });
    datasets[ds.id] = ds;
    const xCol = ds.columns.find((c) => c.type === "date") || ds.columns.find((c) => c.type === "string");
    const ys = ds.columns.filter((c) => c.type === "number" && c !== xCol).map((c) => c.name);
    const one = ["stat", "meter", "area", "segmented"].includes(type);
    const encoding = { x: type === "meter" ? "" : xCol?.name || "", y: one ? ys.slice(0, 1) : ys.slice(0, 8), series: "" };
    const options = {};
    if (type === "meter" && Number.isFinite(p.fieldConfig?.defaults?.max)) options.meterMax = p.fieldConfig.defaults.max;
    panels.push({ ...base, datasetId: ds.id, encoding, options });
  };
  for (const p of [...g.panels].sort(byPosition)) {
    if (p?.type === "row") {
      group = p.title ? { id: newId("g"), parentId: "", type: "dashboard", title: String(p.title), width: 6 } : null;
      if (group) panels.push(group);
      for (const c of [...(p.panels || [])].sort(byPosition)) add(c);
    } else if (p && typeof p === "object") add(p);
  }
  // Drop rows that ended up empty (every panel in them skipped).
  const kept = panels.filter((p) => p.type !== "dashboard" || panels.some((c) => c.parentId === p.id));
  const dashboard = normalizeDashboard({ version: SPEC_VERSION, id: newId("d"), title: String(g.title || "Imported from Grafana"), surface: "light", layout: "full", panels: kept, datasets });
  if (dashboard.panels.filter((p) => !isGroup(p)).length < kept.filter((p) => !isGroup(p)).length) notes.add("Some panels were left out: a widget holds a limited number of panels.");
  notes.add("Check each panel's chart type and description (alt text) before sending.");
  return { dashboard, notes: [...notes] };
}
