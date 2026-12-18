// Widget specification: the one format shared by the editor, the AI assistant,
// the validator, the renderer, and the Drupal embed. Everything visual is chosen
// from design-system enums here, never from free values, so a spec cannot carry
// its own colors, fonts, or sizes.
//
// A spec (called "dashboard" in the code for history; a "draft" in the interface) is one
// widget for one place on a page: a background color, a column width, and a flat list of
// panels. A panel of type "dashboard" is a titled group: other panels point to it with
// parentId and render inside it. Dashboards cannot nest, and panels need not be in one.

export const SPEC_VERSION = 2;

// Chart types. `grafana` names the closest Grafana panel, to help staff who know Grafana.
export const CHART_TYPES = {
  stat: { label: "Stat", grafana: "Stat", job: "One headline number, optionally with change since the previous period and a trend line.", fields: { x: "optional-date", y: "one", series: false } },
  meter: { label: "Meter", grafana: "Gauge / Bar gauge", job: "One value against a limit or capacity (for example utilization out of 100%).", fields: { x: false, y: "one", series: false } },
  line: { label: "Line", grafana: "Time series", job: "Trend over time for one to eight series.", fields: { x: "required", y: "many", series: true } },
  area: { label: "Area", grafana: "Time series (fill)", job: "Trend over time for a single series, with a light fill.", fields: { x: "required", y: "one", series: false } },
  column: { label: "Column", grafana: "Bar chart (vertical)", job: "Compare amounts across a few categories or time periods.", fields: { x: "required", y: "many", series: true } },
  bar: { label: "Bar", grafana: "Bar chart (horizontal)", job: "Rank or compare categories, especially with long names.", fields: { x: "required", y: "many", series: true } },
  "stacked-column": { label: "Stacked column", grafana: "Bar chart (stacked)", job: "How a total splits into parts, across time periods.", fields: { x: "required", y: "many", series: true } },
  "stacked-bar": { label: "Stacked bar", grafana: "Bar chart (horizontal, stacked)", job: "How several totals split into parts, with long category names.", fields: { x: "required", y: "many", series: true } },
  segmented: { label: "Part-to-whole bar", grafana: "Pie chart (replacement)", job: "How one whole splits into at most six parts, at a glance. Used instead of pie and donut charts.", fields: { x: "required", y: "one", series: false } },
  table: { label: "Table", grafana: "Table", job: "Exact values, many categories, or more than eight series.", fields: { x: "optional", y: "many", series: false } },
  text: { label: "Text", grafana: "Text", job: "An intro or note: optional heading and a short paragraph, placed on the grid like any panel. No data.", fields: { x: false, y: false, series: false } },
  dashboard: { label: "Dashboard", grafana: "Row", job: "A titled group: holds other panels under one heading, with a shared time range. Cannot hold another dashboard.", fields: { x: false, y: false, series: false } },
};
export const CHART_TYPE_IDS = Object.keys(CHART_TYPES);
export const ECHARTS_TYPES = new Set(["line", "area", "column", "bar", "stacked-column", "stacked-bar"]);

// Widths are spans of the site's 6-column grid.
export const WIDTHS = { 2: "One third", 3: "Half", 4: "Two thirds", 6: "Full width" };
export const WIDTH_IDS = [2, 3, 4, 6];

// Background colors, from the site's section and paragraph backgrounds.
// `panel` is the chart theme drawn on it; `card` puts each chart on a white card
// (used where the categorical colors lack contrast against the background).
export const BACKGROUNDS = {
  light: { label: "White", hex: "#ffffff", panel: "light", card: false },
  subtle: { label: "Gray", hex: "#edf1f5", panel: "light", card: true },
  blue: { label: "Blue", hex: "#0061af", panel: "light", card: true },
  navy: { label: "Dark blue", hex: "#1d1651", panel: "navy", card: false },
  dark: { label: "Black", hex: "#080812", panel: "dark", card: false },
};
export const SURFACES = Object.fromEntries(Object.entries(BACKGROUNDS).map(([k, v]) => [k, `${v.label} ${v.hex}`]));

// Placements: which columns of the site's 6-column grid the whole widget occupies.
export const LAYOUTS = { full: "6/6", main: "4/6", half: "3/6", side: "2/6" };
export const LAYOUT_COLUMNS = { full: 6, main: 4, half: 3, side: 2 };
// Widths a panel can take in an area that is `cols` site columns wide. Panels line up with the
// page columns, so a 4-column area takes halves or the full width, and narrower areas one panel.
export function widthsWithin(cols) {
  return cols >= 6 ? [2, 3, 4, 6] : cols >= 4 ? [2, 4] : cols >= 3 ? [3] : [2];
}
export function fitWidth(width, cols = 6) {
  const ok = widthsWithin(cols);
  return [...ok].reverse().find((w) => w <= width) ?? ok[0];
}
export const widthLabel = (w) => `${w}/6`;
export const LAYOUT_WIDTHS = Object.fromEntries(Object.entries(LAYOUT_COLUMNS).map(([k, c]) => [k, Object.fromEntries(widthsWithin(c).map((w) => [w, widthLabel(w)]))]));
export function widthIn(layout, width) {
  return fitWidth(width, LAYOUT_COLUMNS[layout] || 6);
}

// Dashboards (titled groups) and the panels inside them.
export const isGroup = (p) => p?.type === "dashboard";
export const topLevel = (panels) => panels.filter((p) => !p.parentId);
export const childrenOf = (panels, id) => panels.filter((p) => p.parentId === id);
// Site columns a panel can span: the widget's for top-level panels, its dashboard's inside one.
export function containerCols(dashboard, panel) {
  const cols = LAYOUT_COLUMNS[dashboard.layout] || 6;
  if (!panel.parentId) return cols;
  const parent = dashboard.panels?.find((p) => p.id === panel.parentId);
  return parent ? fitWidth(parent.width, cols) : cols;
}
export const effectiveWidth = (dashboard, panel) => fitWidth(panel.width, containerCols(dashboard, panel));
// Share of the containing grid, in sixths (6 = all of it); drives the responsive grid classes.
export const shareOf = (dashboard, panel) => Math.round((6 * effectiveWidth(dashboard, panel)) / containerCols(dashboard, panel));

export const COLOR_SCHEMES = {
  auto: "Automatic (one color for one series; the fixed categorical order for several)",
  emphasis: "Emphasis: highlight one category or series, gray the rest",
  sequential: "Sequential: light-to-dark blue for ordered categories (tiers, stages, age bands)",
  status: "Status: good / warning / serious / critical by threshold (stat and meter only)",
};
export const AGGREGATES = ["sum", "avg", "min", "max", "count", "last", "none"];
export const SORTS = ["none", "desc", "asc"];
export const TIME_RANGES = { all: "All data", "last-7d": "Last 7 days", "last-30d": "Last 30 days", "last-90d": "Last 90 days", "last-12m": "Last 12 months", ytd: "Year to date" };
export const FILTER_OPS = ["=", "!=", ">", ">=", "<", "<=", "contains"];
export const NUMBER_UNITS = { number: "Number", percent: "Percent (values 0-100)", ratio: "Percent (values 0-1)" };
export const VALUE_LABELS = { auto: "Automatic (selected labels only)", none: "None", end: "Value at each bar end / line end" };
export const REFRESH = { manual: "Manual (one-time snapshot)", hourly: "Hourly", daily: "Daily", weekly: "Weekly", monthly: "Monthly", quarterly: "Quarterly" };
export const STATUSES = ["good", "warning", "serious", "critical"];

// Design-system limits enforced by the validator.
export const LIMITS = {
  maxCategoricalSeries: 8,
  maxSegments: 6,
  maxScatterLikeSeries: 3,
  titleMax: 70,
  subtitleMax: 120,
  eyebrowMax: 40,
  descriptionMax: 400,
  bodyMax: 1200,
  affixMax: 6,
  maxPanels: 12,
  maxDashboards: 6,
  maxBarsBeforeTable: 30,
  scaleRatioWarning: 50,
};

let counter = 0;
export const newId = (prefix = "p") => `${prefix}${Date.now().toString(36)}${(counter++).toString(36)}`;

export function defaultPanel(overrides = {}) {
  return normalizePanel({
    id: newId(),
    parentId: "",
    datasetId: "",
    type: "column",
    eyebrow: "",
    title: "Untitled chart",
    subtitle: "",
    body: "",
    description: "",
    width: 3,
    encoding: { x: "", y: [], series: "" },
    transform: { filters: [], aggregate: "sum", sort: "none", limit: 0, timeRange: "all" },
    color: { scheme: "auto", emphasis: "" },
    format: { unit: "number", prefix: "", suffix: "", decimals: 0, compact: true },
    options: { valueLabels: "auto", referenceLine: { enabled: false, label: "", value: 0 }, meterMax: 100, thresholds: [], upIsGood: true, showDelta: true },
    ...overrides,
  });
}

export function defaultDashboard() {
  return {
    version: SPEC_VERSION,
    id: newId("d"),
    title: "Untitled",
    surface: "light",
    layout: "full",
    panels: [],
    datasets: {},
  };
}

export function defaultGroup(overrides = {}) {
  return defaultPanel({ id: newId("g"), type: "dashboard", title: "New dashboard", datasetId: "", width: 6, description: "", encoding: { x: "", y: [], series: "" }, ...overrides });
}

const pick = (v, allowed, fallback) => (allowed.includes(v) ? v : fallback);
const str = (v, max) => String(v ?? "").replace(/<[^>]*>/g, "").slice(0, max);
const num = (v, fallback) => (Number.isFinite(Number(v)) ? Number(v) : fallback);

// Coerce any object (from the editor, the AI, or an imported file) into a well-formed panel.
export function normalizePanel(p = {}) {
  const enc = p.encoding || {};
  const tr = p.transform || {};
  const col = p.color || {};
  const fmt = p.format || {};
  const opt = p.options || {};
  const ref = opt.referenceLine || {};
  const width = WIDTH_IDS.includes(Number(p.width)) ? Number(p.width) : WIDTH_IDS.reduce((a, b) => (Math.abs(b - num(p.width, 3)) < Math.abs(a - num(p.width, 3)) ? b : a));
  return {
    id: str(p.id, 40) || newId(),
    parentId: str(p.parentId, 40),
    datasetId: str(p.datasetId, 40),
    type: pick(p.type, CHART_TYPE_IDS, "column"),
    eyebrow: str(p.eyebrow, LIMITS.eyebrowMax),
    title: str(p.title, LIMITS.titleMax),
    subtitle: str(p.subtitle, LIMITS.subtitleMax),
    body: str(p.body, LIMITS.bodyMax),
    description: str(p.description, LIMITS.descriptionMax),
    width,
    encoding: {
      x: str(enc.x, 120),
      y: (Array.isArray(enc.y) ? enc.y : enc.y ? [enc.y] : []).map((f) => str(f, 120)).filter(Boolean),
      series: str(enc.series, 120),
    },
    transform: {
      filters: (Array.isArray(tr.filters) ? tr.filters : []).slice(0, 6).map((f) => ({ field: str(f.field, 120), op: pick(f.op, FILTER_OPS, "="), value: str(f.value, 200) })),
      aggregate: pick(tr.aggregate, AGGREGATES, "sum"),
      sort: pick(tr.sort, SORTS, "none"),
      limit: Math.max(0, Math.min(100, Math.round(num(tr.limit, 0)))),
      timeRange: pick(tr.timeRange, Object.keys(TIME_RANGES), "all"),
    },
    color: { scheme: pick(col.scheme, Object.keys(COLOR_SCHEMES), "auto"), emphasis: str(col.emphasis, 120) },
    format: {
      unit: pick(fmt.unit, Object.keys(NUMBER_UNITS), "number"),
      prefix: str(fmt.prefix, LIMITS.affixMax),
      suffix: str(fmt.suffix, LIMITS.affixMax),
      decimals: Math.max(0, Math.min(3, Math.round(num(fmt.decimals, 0)))),
      compact: fmt.compact !== false,
    },
    options: {
      valueLabels: pick(opt.valueLabels, Object.keys(VALUE_LABELS), "auto"),
      referenceLine: { enabled: !!ref.enabled, label: str(ref.label, 40), value: num(ref.value, 0) },
      meterMax: Math.max(0.000001, num(opt.meterMax, 100)),
      thresholds: (Array.isArray(opt.thresholds) ? opt.thresholds : []).slice(0, 4).map((t) => ({ value: num(t.value, 0), status: pick(t.status, STATUSES, "good") })),
      upIsGood: opt.upIsGood !== false,
      showDelta: opt.showDelta !== false,
    },
  };
}

export function normalizeDashboard(d = {}) {
  const base = defaultDashboard();
  let panels = Array.isArray(d.panels) ? [...d.panels] : [];
  // Older drafts had a dashboard-level intro; it becomes a full-width text panel at the top.
  const intro = str(d.intro ?? "", LIMITS.bodyMax).trim();
  if (intro) panels.unshift({ id: `${d.id || "d"}-intro`, type: "text", body: intro, width: 6 });
  const layout = pick(d.layout === "content" ? "main" : d.layout, Object.keys(LAYOUTS), "full");
  panels = panels.slice(0, LIMITS.maxPanels + LIMITS.maxDashboards).map(normalizePanel);
  // Version 1 specs were one dashboard: its title headed every panel. Keep that by wrapping the
  // panels in a dashboard panel with the old title and time range.
  if ((Number(d.version) || 1) < 2 && panels.length && !panels.some((p) => p.parentId || isGroup(p))) {
    const group = normalizePanel({ id: `${str(d.id, 30) || "d"}-dash`, type: "dashboard", title: str(d.title, LIMITS.titleMax), width: LAYOUT_COLUMNS[layout], transform: { timeRange: d.filters?.timeRange } });
    panels = [group, ...panels.map((p) => ({ ...p, parentId: group.id }))];
  }
  // No nesting: a dashboard sits at the top level, and a parentId must name a dashboard.
  const groups = new Set(panels.filter(isGroup).map((p) => p.id));
  for (const p of panels) if (p.parentId && (isGroup(p) || !groups.has(p.parentId))) p.parentId = "";
  const { intro: _intro, filters: _filters, ...rest } = d;
  return {
    ...base,
    ...rest,
    version: SPEC_VERSION,
    title: str(d.title ?? base.title, 90),
    surface: pick(d.surface, Object.keys(BACKGROUNDS), "light"),
    layout,
    panels,
    datasets: d.datasets && typeof d.datasets === "object" ? d.datasets : {},
  };
}

// JSON schema for one panel, used for the AI assistant's structured output.
// Only enums and plain strings: the model can choose a chart type, fields, a width,
// and a color *scheme*, but has no way to express a hex color, a font, or a pixel size.
export function panelJsonSchema() {
  return {
    type: "object",
    additionalProperties: false,
    required: ["id", "parentId", "datasetId", "type", "eyebrow", "title", "subtitle", "body", "description", "width", "encoding", "transform", "color", "format", "options"],
    properties: {
      id: { type: "string", description: "Existing panel id to replace. For a new panel, empty, except a new dashboard: give it a short new id (for example 'new-dash-1') so new panels can name it in parentId." },
      parentId: { type: "string", description: "Id of the dashboard panel this panel sits in, or empty for a panel on its own. Dashboards always have an empty parentId (no nesting)." },
      datasetId: { type: "string", description: "Id of the dataset this panel reads. Empty for text and dashboard panels." },
      type: { type: "string", enum: CHART_TYPE_IDS },
      eyebrow: { type: "string", description: "Optional short uppercase kicker, e.g. 'Polaris'. Max 40 characters." },
      title: { type: "string", description: "Sentence case, states the takeaway. Max 70 characters." },
      subtitle: { type: "string", description: "Units, period, or scope. Max 120 characters." },
      body: { type: "string", description: "Paragraph text for type 'text' (intro or note), plain text, blank line between paragraphs, max 1200 characters. Empty for charts." },
      description: { type: "string", description: "Alt text for screen readers: what the chart shows and its main takeaway. Max 400 characters. Empty for text panels." },
      width: { type: "integer", enum: WIDTH_IDS, description: "Site columns out of 6. In a 4/6 area (columns 4/6, or a 4/6 dashboard) use 2 or 4; in a 3/6 area always 3; in a 2/6 area always 2; a panel inside a dashboard is at most the dashboard's width." },
      encoding: {
        type: "object", additionalProperties: false, required: ["x", "y", "series"],
        properties: {
          x: { type: "string", description: "Category or date field. Empty for stat and meter without a time field." },
          y: { type: "array", items: { type: "string" }, description: "Numeric value field(s)." },
          series: { type: "string", description: "Field whose values split the data into series. Empty for none." },
        },
      },
      transform: {
        type: "object", additionalProperties: false, required: ["filters", "aggregate", "sort", "limit", "timeRange"],
        properties: {
          filters: { type: "array", items: { type: "object", additionalProperties: false, required: ["field", "op", "value"], properties: { field: { type: "string" }, op: { type: "string", enum: FILTER_OPS }, value: { type: "string" } } } },
          aggregate: { type: "string", enum: AGGREGATES },
          sort: { type: "string", enum: SORTS },
          limit: { type: "integer", description: "Top N categories, 0 for all. Max 100." },
          timeRange: { type: "string", enum: Object.keys(TIME_RANGES) },
        },
      },
      color: {
        type: "object", additionalProperties: false, required: ["scheme", "emphasis"],
        properties: { scheme: { type: "string", enum: Object.keys(COLOR_SCHEMES) }, emphasis: { type: "string", description: "Category or series name to highlight when scheme is 'emphasis'." } },
      },
      format: {
        type: "object", additionalProperties: false, required: ["unit", "prefix", "suffix", "decimals", "compact"],
        properties: { unit: { type: "string", enum: Object.keys(NUMBER_UNITS) }, prefix: { type: "string" }, suffix: { type: "string" }, decimals: { type: "integer", enum: [0, 1, 2, 3] }, compact: { type: "boolean" } },
      },
      options: {
        type: "object", additionalProperties: false, required: ["valueLabels", "referenceLine", "meterMax", "thresholds", "upIsGood", "showDelta"],
        properties: {
          valueLabels: { type: "string", enum: Object.keys(VALUE_LABELS) },
          referenceLine: { type: "object", additionalProperties: false, required: ["enabled", "label", "value"], properties: { enabled: { type: "boolean" }, label: { type: "string" }, value: { type: "number" } } },
          meterMax: { type: "number" },
          thresholds: { type: "array", items: { type: "object", additionalProperties: false, required: ["value", "status"], properties: { value: { type: "number" }, status: { type: "string", enum: STATUSES } } } },
          upIsGood: { type: "boolean" },
          showDelta: { type: "boolean" },
        },
      },
    },
  };
}
