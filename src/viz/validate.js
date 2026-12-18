// Design-system guard. Every panel — built by hand, imported, or proposed by the AI
// assistant — passes through validatePanel() before it is rendered or handed off.
// It returns a corrected panel plus a list of issues:
//   error   — blocks approval (missing alt text, missing fields)
//   fixed   — the validator changed the spec to follow the design system
//   warning — allowed, but against guidance; shown to the requester
import { CHART_TYPES, LIMITS, childrenOf, containerCols, fitWidth, isGroup, normalizePanel, widthsWithin } from "./spec.js";
import { prepare } from "../data/transform.js";

const issue = (level, code, message) => ({ level, code, message });

// ctx: { cols, timeRange } — the site columns the panel's area spans and the dashboard's time
// range, when the panel sits in a dashboard. Both are worked out from `dashboard` when absent.
export function validatePanel(input, dataset, dashboard = {}, ctx = {}) {
  const p = normalizePanel(input);
  const issues = [];
  const parent = p.parentId ? dashboard.panels?.find((x) => x.id === p.parentId) : null;
  ctx = { cols: ctx.cols ?? containerCols(dashboard, p), timeRange: ctx.timeRange ?? parent?.transform.timeRange };

  if (p.type === "dashboard") return validateGroup(p, issues, ctx);
  if (p.type === "text") return validateText(p, issues, ctx);

  if (!p.title.trim()) issues.push(issue("error", "title", "Add a title that states what the chart shows."));
  else if (p.title.length > 8 && p.title === p.title.toUpperCase()) {
    p.title = p.title.charAt(0) + p.title.slice(1).toLowerCase();
    issues.push(issue("fixed", "title-case", "Title changed to sentence case (site style)."));
  }
  if (!p.description.trim()) issues.push(issue("error", "alt", "Add a description (alt text) for screen-reader users: what the chart shows and its main takeaway."));

  if (!dataset) {
    issues.push(issue("error", "dataset", "Choose a dataset."));
    return { panel: p, issues, ok: false };
  }
  const typeOf = Object.fromEntries(dataset.columns.map((c) => [c.name, c.type]));

  // Fields must exist; value fields must be numeric.
  if (p.encoding.x && !typeOf[p.encoding.x]) { issues.push(issue("fixed", "x-missing", `Field "${p.encoding.x}" is not in the dataset; x cleared.`)); p.encoding.x = ""; }
  if (p.encoding.series && !typeOf[p.encoding.series]) { issues.push(issue("fixed", "series-missing", `Field "${p.encoding.series}" is not in the dataset; series cleared.`)); p.encoding.series = ""; }
  const badY = p.encoding.y.filter((f) => !typeOf[f] || (p.type !== "table" && typeOf[f] !== "number"));
  if (badY.length) {
    p.encoding.y = p.encoding.y.filter((f) => !badY.includes(f));
    issues.push(issue("fixed", "y-type", `Removed non-numeric or unknown value field(s): ${badY.join(", ")}.`));
  }

  // Chart-type changes come first, so field rules below apply to the final type.
  if (p.type === "area" && (p.encoding.series || p.encoding.y.length > 1)) { p.type = "line"; issues.push(issue("fixed", "area-multi", "Area is for a single series; switched to line for several series.")); }
  const stackedTypes = { "stacked-column": "column", "stacked-bar": "bar" };
  if (stackedTypes[p.type] && !p.encoding.series && p.encoding.y.length < 2) { p.type = stackedTypes[p.type]; issues.push(issue("fixed", "stack-single", "A stack needs at least two series; switched to a plain chart.")); }
  return finish(p, issues, dataset, ctx, typeOf);
}

// Dashboard panels group other panels under a heading. Whether one holds any panels is checked
// in validateDashboard, which sees the whole widget.
function validateGroup(p, issues, ctx) {
  if (!p.title.trim()) issues.push(issue("error", "group-title", "Give the dashboard a title. It shows as the heading above its panels."));
  else if (p.title.length > 8 && p.title === p.title.toUpperCase()) {
    p.title = p.title.charAt(0) + p.title.slice(1).toLowerCase();
    issues.push(issue("fixed", "title-case", "Title changed to sentence case (site style)."));
  }
  if (p.parentId) { p.parentId = ""; issues.push(issue("fixed", "no-nesting", "A dashboard cannot sit inside another dashboard; moved to the page.")); }
  p.datasetId = "";
  layoutRules(p, issues, ctx);
  return { panel: p, issues, ok: !issues.some((i) => i.level === "error") };
}

// Text panels carry no data: they need words, and nothing else applies.
function validateText(p, issues, ctx) {
  if (!p.body.trim() && !p.title.trim()) issues.push(issue("error", "text-empty", "Add a heading or some text."));
  if (p.title.length > 8 && p.title === p.title.toUpperCase()) {
    p.title = p.title.charAt(0) + p.title.slice(1).toLowerCase();
    issues.push(issue("fixed", "title-case", "Heading changed to sentence case (site style)."));
  }
  if (p.datasetId) p.datasetId = "";
  layoutRules(p, issues, ctx);
  return { panel: p, issues, ok: !issues.some((i) => i.level === "error") };
}

// Panels line up with the site columns. A width narrower than its area that does not fit the
// area's grid (3/6 in a 4/6 area) snaps to one that does; a width wider than the area just fills it.
function layoutRules(p, issues, ctx) {
  const cols = ctx.cols ?? 6;
  if (p.width < cols && !widthsWithin(cols).includes(p.width)) {
    p.width = fitWidth(p.width, cols);
    issues.push(issue("fixed", "main-width", `In a ${cols}/6 area, panels are ${widthsWithin(cols).map((w) => `${w}/6`).join(" or ")} wide.`));
  }
}

function finish(p, issues, dataset, ctx, typeOf) {
  const def = CHART_TYPES[p.type];
  // Field requirements per chart type.
  if (def.fields.y === "one" && p.encoding.y.length > 1) { p.encoding.y = p.encoding.y.slice(0, 1); issues.push(issue("fixed", "one-value", `${def.label} shows one value field; extra fields removed.`)); }
  if (p.encoding.series && p.encoding.y.length > 1) { p.encoding.y = p.encoding.y.slice(0, 1); issues.push(issue("fixed", "series-one-y", "When series come from a field, only one value field is used.")); }
  if (!def.fields.series && p.encoding.series) { p.encoding.series = ""; issues.push(issue("fixed", "no-series", `${def.label} does not split into series; series field cleared.`)); }
  if (p.type !== "table" && !p.encoding.y.length) issues.push(issue("error", "y", "Choose a numeric value field."));
  if (def.fields.x === "required" && !p.encoding.x) issues.push(issue("error", "x", "Choose a category or date field."));
  if (p.type === "meter" && p.encoding.x) { p.encoding.x = ""; issues.push(issue("fixed", "meter-x", "Meter shows one value; x field cleared.")); }
  if (p.type === "stat" && p.encoding.x && typeOf[p.encoding.x] !== "date") { p.encoding.x = ""; issues.push(issue("fixed", "stat-x", "Stat uses a date field only, to compute change and trend; x field cleared.")); }

  const xType = p.encoding.x ? typeOf[p.encoding.x] : null;
  const multi = p.encoding.series || p.encoding.y.length > 1;

  // Form rules (choosing-a-form).
  if ((p.type === "line" || p.type === "area") && xType && xType === "string") issues.push(issue("warning", "line-categories", "Lines imply change over time. For named categories use column or bar."));

  // Color rules.
  if (p.color.scheme === "status" && !["stat", "meter"].includes(p.type)) { p.color.scheme = "auto"; issues.push(issue("fixed", "status-scope", "Status colors are reserved for stat and meter thresholds.")); }
  if (p.color.scheme === "status" && !p.options.thresholds.length) issues.push(issue("warning", "status-thresholds", "Status colors need thresholds; add at least one."));
  if (p.color.scheme === "sequential" && multi) { p.color.scheme = "auto"; issues.push(issue("fixed", "sequential-multi", "Sequential color is for one series of ordered categories; switched to the categorical palette.")); }
  if (p.type !== "stat" && p.type !== "meter" && p.options.thresholds.length) { p.options.thresholds = []; issues.push(issue("fixed", "thresholds-scope", "Thresholds apply to stat and meter only.")); }

  // Reference lines belong on axis charts.
  if (p.options.referenceLine.enabled && !["line", "area", "column", "bar", "stacked-column", "stacked-bar"].includes(p.type)) { p.options.referenceLine.enabled = false; issues.push(issue("fixed", "ref-scope", "Reference lines need an axis; removed.")); }
  if (p.options.referenceLine.enabled && !p.options.referenceLine.label.trim()) issues.push(issue("warning", "ref-label", "Name the reference line (for example 'Target')."));

  // Data-dependent checks.
  const frame = prepare(p, dataset, { timeRange: ctx.timeRange });
  for (const n of frame.notes || []) if (!/^Choose/.test(n)) issues.push(issue("fixed", "fold", n));
  if (frame.kind === "series") {
    const nonEmpty = frame.series.filter((s) => s.values.some((v) => v != null));
    if (frame.categories.length === 1 && nonEmpty.length === 1 && ["column", "bar"].includes(p.type)) issues.push(issue("warning", "one-bar", "A single bar reads better as a stat tile."));
    if (frame.categories.length > LIMITS.maxBarsBeforeTable && ["column", "bar", "stacked-column", "stacked-bar"].includes(p.type)) issues.push(issue("warning", "many-bars", `${frame.categories.length} categories is a lot of bars. Set a top-N limit or use a table.`));
    if (p.color.scheme === "emphasis") {
      const names = multi ? frame.series.map((s) => s.name) : frame.categories.map(String);
      if (!p.color.emphasis) issues.push(issue("warning", "emphasis-target", "Choose the category or series to highlight."));
      else if (!names.includes(p.color.emphasis)) issues.push(issue("warning", "emphasis-missing", `"${p.color.emphasis}" is not in the chart; nothing is highlighted.`));
    }
    if (frame.series.length >= 2) {
      const maxes = frame.series.map((s) => Math.max(...s.values.map((v) => Math.abs(v ?? 0)))).filter((m) => m > 0);
      if (maxes.length >= 2 && Math.max(...maxes) / Math.min(...maxes) > LIMITS.scaleRatioWarning && !p.encoding.series) {
        issues.push(issue("warning", "scale-mismatch", "These value fields differ in scale by more than 50×. The design system does not allow two y-axes; split them into separate panels."));
      }
    }
    if (p.format.unit === "percent" && frame.series.some((s) => s.values.some((v) => v > 100))) issues.push(issue("warning", "percent-range", "Unit is percent but some values exceed 100. Use 'ratio' for 0-1 values or 'number'."));
  }
  if (frame.kind === "single" && p.type === "meter" && frame.value > p.options.meterMax) issues.push(issue("warning", "meter-over", "Value exceeds the meter maximum."));
  if (frame.kind === "parts" && frame.parts.length === 2) issues.push(issue("warning", "two-parts", "Two parts: consider a meter or a stat showing the share."));

  // Layout rules.
  if (p.type === "table" && fitWidth(p.width, ctx.cols ?? 6) <= 2) issues.push(issue("warning", "narrow-table", "Tables need room: at 2/6 wide, wide tables turn sideways and scroll. Use 3/6 or wider if you can."));
  layoutRules(p, issues, ctx);

  return { panel: p, issues, ok: !issues.some((i) => i.level === "error") };
}

export function validateDashboard(dashboard) {
  const results = dashboard.panels.map((panel) => {
    const r = { id: panel.id, ...validatePanel(panel, dashboard.datasets[panel.datasetId], dashboard) };
    if (isGroup(panel) && !childrenOf(dashboard.panels, panel.id).length) {
      r.issues.push(issue("error", "group-empty", "This dashboard is empty. Drag panels onto it, or remove it."));
      r.ok = false;
    }
    return r;
  });
  const content = dashboard.panels.filter((p) => !isGroup(p));
  const groups = dashboard.panels.filter(isGroup);
  const issues = [];
  if (!dashboard.title.trim()) issues.push(issue("error", "dash-title", "Give this draft a title. It names the request."));
  if (!content.length) issues.push(issue("error", "no-panels", "Add at least one chart."));
  if (content.length > LIMITS.maxPanels) issues.push(issue("error", "too-many", `At most ${LIMITS.maxPanels} panels per widget.`));
  if (groups.length > LIMITS.maxDashboards) issues.push(issue("error", "too-many-groups", `At most ${LIMITS.maxDashboards} dashboards per widget.`));
  if (content.length && content.every((p) => p.type === "text")) issues.push(issue("error", "text-only", "Add at least one chart; text panels introduce or explain charts."));
  const missingSource = Object.values(dashboard.datasets).filter((d) => dashboard.panels.some((p) => p.type !== "text" && p.datasetId === d.id) && !d.source.description?.trim());
  for (const d of missingSource) issues.push(issue("error", "source", `Describe where "${d.name}" comes from (shown as the source line under each chart).`));
  return { results, issues, ok: !issues.some((i) => i.level === "error") && results.every((r) => r.ok) };
}
