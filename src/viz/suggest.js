// Rule-based chart suggestions (no AI): what the data's shape says the chart's job is.
// Mirrors choosing-a-form: time -> line; categories -> bar/column; one number -> stat;
// parts of one whole -> part-to-whole bar; too many categories or series -> table.
import { LIMITS } from "./spec.js";

export function suggestTypes(dataset, encoding = {}) {
  if (!dataset) return [];
  const col = (n) => dataset.columns.find((c) => c.name === n);
  const x = col(encoding.x);
  const yCount = (encoding.y || []).length;
  const distinct = (field) => new Set(dataset.rows.map((r) => r[field])).size;
  const out = [];
  const add = (type, why) => { if (!out.some((o) => o.type === type)) out.push({ type, why }); };

  if (!yCount) return [{ type: "table", why: "Pick at least one value field to see chart suggestions." }];
  const seriesCount = encoding.series ? distinct(encoding.series) : yCount;

  if (!x) {
    add("stat", "One value with no category or date: a headline number.");
    add("meter", "One value against a limit, such as percent of capacity.");
    return out;
  }
  if (x.type === "date") {
    if (seriesCount <= LIMITS.maxCategoricalSeries) add("line", "Values over time: a line shows the trend.");
    if (seriesCount === 1) add("area", "One series over time, with a light fill to stress volume.");
    add("stat", "Show only the latest value, with change since the previous period.");
    if (distinct(x.name) <= 24) add(seriesCount > 1 ? "stacked-column" : "column", "Few time periods: columns compare each period's amount.");
    if (seriesCount > LIMITS.maxCategoricalSeries) add("table", `More than ${LIMITS.maxCategoricalSeries} series: a table stays readable.`);
    return out;
  }
  const n = distinct(x.name);
  if (n > LIMITS.maxBarsBeforeTable) add("table", `${n} categories: a table, or limit to the top 10 to chart them.`);
  if (seriesCount === 1 && n <= LIMITS.maxSegments && n >= 3) add("segmented", "A few parts of one whole: a part-to-whole bar.");
  add("bar", "Named categories: horizontal bars rank them and fit long labels.");
  if (n <= 12) add(seriesCount > 1 ? "stacked-column" : "column", "Few categories: columns compare amounts.");
  if (seriesCount > 1) add("stacked-bar", "Several parts per category: stacked bars show the split.");
  add("table", "Exact values matter more than the pattern.");
  return out;
}
