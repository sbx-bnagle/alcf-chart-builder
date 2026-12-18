import { test } from "node:test";
import assert from "node:assert/strict";
import { parseCSV, parseJSON, inferColumns, makeDataset } from "../src/data/parse.js";
import { prepare } from "../src/data/transform.js";
import { validatePanel, validateDashboard } from "../src/viz/validate.js";
import { BACKGROUNDS, containerCols, defaultGroup, defaultPanel, effectiveWidth, fitWidth, normalizeDashboard, normalizePanel, panelJsonSchema, shareOf, widthIn, widthsWithin } from "../src/viz/spec.js";
import { fromGrafana, isGrafanaDashboard, toGrafana } from "../src/handoff/grafana.js";
import { starterDashboard } from "../src/data/samples.js";
import { formatValue } from "../src/viz/format.js";
import { loadSample } from "../src/data/samples.js";

test("CSV parser handles quotes, commas, CRLF, tabs", () => {
  const rows = parseCSV('name,value\r\n"Smith, J",1,200\r\n"He said ""hi""",3\r\n');
  assert.equal(rows[0].name, "Smith, J");
  assert.equal(rows[1].name, 'He said "hi"');
  assert.deepEqual(parseCSV("a\tb\n1\t2")[0], { a: "1", b: "2" });
});

test("type inference finds numbers and dates", () => {
  const cols = inferColumns([{ month: "2025-01", n: "1,200", label: "x" }, { month: "2025-02", n: "3", label: "y" }]);
  assert.deepEqual(cols.map((c) => c.type), ["date", "number", "string"]);
});

test("JSON keyed objects become rows", () => {
  const rows = parseJSON({ nodeinfo: { a: { state: "up" }, b: { state: "down" }, c: { state: "up" } } }, "nodeinfo");
  assert.equal(rows.length, 3);
  assert.equal(rows[0].key, "a");
});

test("series frame keeps stable color slots under filtering", () => {
  const ds = loadSample("sample-node-hours");
  const panel = defaultPanel({ datasetId: ds.id, type: "line", encoding: { x: "month", y: ["node_hours"], series: "system" } });
  const all = prepare(panel, ds);
  const filtered = prepare({ ...panel, transform: { ...panel.transform, filters: [{ field: "system", op: "!=", value: "Aurora" }] } }, ds);
  const slotOf = (f, name) => f.series.find((s) => s.name === name).slot;
  assert.equal(slotOf(all, "Polaris"), slotOf(filtered, "Polaris"));
  assert.equal(all.categories.length, 23);
});

test("more than eight series fold into Other", () => {
  const rows = Array.from({ length: 12 }, (_, i) => ({ g: `S${i}`, x: "a", v: 12 - i }));
  const ds = makeDataset({ id: "d", name: "d", rows });
  const f = prepare(defaultPanel({ datasetId: "d", type: "column", encoding: { x: "x", y: ["v"], series: "g" } }), ds);
  assert.equal(f.series.length, 8);
  assert.equal(f.series.at(-1).name, "Other");
  assert.ok(f.series.every((s) => s.slot < 8));
});

test("validator fixes design-system violations and flags missing alt text", () => {
  const ds = loadSample("sample-node-hours");
  const { panel, issues, ok } = validatePanel({ type: "area", datasetId: ds.id, title: "NODE HOURS BY SYSTEM", encoding: { x: "month", y: ["node_hours"], series: "system" }, color: { scheme: "status" } }, ds);
  assert.equal(panel.type, "line");
  assert.equal(panel.color.scheme, "auto");
  assert.equal(panel.title, "Node hours by system");
  assert.equal(ok, false);
  assert.ok(issues.some((i) => i.code === "alt"));
});

test("normalizePanel rejects free-form visual values", () => {
  const p = normalizePanel({ type: "pie", width: 5, color: { scheme: "rainbow", hex: "#ff00ff" }, format: { prefix: "<b>$$$$$$$$</b>" } });
  assert.equal(p.type, "column");
  assert.ok([4, 6].includes(p.width));
  assert.equal(p.color.scheme, "auto");
  assert.equal(p.color.hex, undefined);
  assert.equal(p.format.prefix, "$$$$$$");
});

test("stat frame computes value, previous and trend", () => {
  const ds = loadSample("sample-availability");
  const f = prepare(defaultPanel({ datasetId: ds.id, type: "stat", encoding: { x: "month", y: ["availability_pct"], series: "" }, transform: { aggregate: "avg" } }), ds);
  assert.equal(f.kind, "single");
  assert.equal(f.trend.length, 12);
  assert.ok(f.previous != null);
});

test("number formatting", () => {
  assert.equal(formatValue(1284, { unit: "number" }), "1,284");
  assert.equal(formatValue(4_200_000, { unit: "number", compact: true }), "4.2M");
  assert.equal(formatValue(12900, { unit: "number" }, { forAxis: true }), "12.9K");
  assert.equal(formatValue(0.425, { unit: "ratio", decimals: 1 }), "42.5%");
});

test("AI schema exposes no color, font or size fields", () => {
  const s = JSON.stringify(panelJsonSchema());
  for (const banned of ["hex", "fontFamily", "fontSize", "px", "rgb"]) assert.ok(!s.includes(`"${banned}"`), banned);
});

test("old drafts migrate: intro becomes a text panel, 'content' becomes main, panels go in a dashboard", () => {
  const d = normalizeDashboard({ id: "d1", title: "T", intro: "Hello.", layout: "content", surface: "subtle", panels: [defaultPanel({ title: "A" })], datasets: {}, filters: { timeRange: "last-90d" } });
  assert.equal(d.layout, "main");
  assert.equal("intro" in d, false);
  assert.equal("filters" in d, false);
  // Version 1 was one dashboard: its title heads a dashboard panel holding everything.
  assert.equal(d.panels[0].type, "dashboard");
  assert.equal(d.panels[0].title, "T");
  assert.equal(d.panels[0].transform.timeRange, "last-90d");
  assert.equal(d.panels[1].type, "text");
  assert.equal(d.panels[1].id, "d1-intro");
  assert.equal(d.panels[1].body, "Hello.");
  assert.ok(d.panels.slice(1).every((p) => p.parentId === d.panels[0].id));
  // Normalizing again changes nothing.
  assert.deepEqual(normalizeDashboard(d), d);
});

test("backgrounds: unknown values fall back to white; blue and gray use white cards", () => {
  assert.equal(normalizeDashboard({ surface: "cyan" }).surface, "light");
  assert.equal(normalizeDashboard({ surface: "navy" }).surface, "navy");
  assert.equal(BACKGROUNDS.blue.card, true);
  assert.equal(BACKGROUNDS.navy.panel, "navy");
});

test("placement widths: main snaps thirds to halves, side is always one column", () => {
  assert.equal(widthIn("main", 3), 2);
  assert.equal(widthIn("main", 6), 4);
  assert.equal(widthIn("side", 6), 2);
  assert.equal(widthIn("half", 6), 3);
  assert.equal(widthIn("half", 2), 3);
  assert.equal(widthIn("full", 3), 3);
  const ds = makeDataset({ id: "x", name: "x", rows: [{ a: "p", v: 1 }, { a: "q", v: 2 }] });
  const { panel, issues } = validatePanel(defaultPanel({ datasetId: "x", width: 3, encoding: { x: "a", y: ["v"], series: "" }, description: "d" }), ds, { layout: "main" });
  assert.equal(panel.width, 2);
  assert.ok(issues.some((i) => i.code === "main-width"));
});

test("text panels need words, carry no data, and cannot stand alone", () => {
  const empty = validatePanel(defaultPanel({ type: "text", title: "", datasetId: "x" }), null, {});
  assert.equal(empty.ok, false);
  assert.equal(empty.panel.datasetId, "");
  const ok = validatePanel(defaultPanel({ type: "text", title: "", body: "Some context." }), null, {});
  assert.equal(ok.ok, true);
  const only = validateDashboard(normalizeDashboard({ panels: [defaultPanel({ type: "text", body: "x" })], datasets: {} }));
  assert.ok(only.issues.some((i) => i.code === "text-only"));
});

test("widths line up with site columns inside each area", () => {
  assert.deepEqual(widthsWithin(6), [2, 3, 4, 6]);
  assert.deepEqual(widthsWithin(4), [2, 4]);
  assert.deepEqual(widthsWithin(2), [2]);
  assert.equal(fitWidth(3, 4), 2);
  assert.equal(fitWidth(6, 4), 4);
  assert.equal(widthIn("main", 3), 2);
  const g = defaultGroup({ id: "g1", width: 4 });
  const d = normalizeDashboard({ layout: "full", panels: [g, defaultPanel({ id: "a", parentId: "g1", width: 6 }), defaultPanel({ id: "b", parentId: "g1", width: 2 }), defaultPanel({ id: "c", width: 3 })] });
  const [, a, b, c] = d.panels;
  assert.equal(containerCols(d, a), 4);
  assert.equal(effectiveWidth(d, a), 4);
  assert.equal(shareOf(d, a), 6, "full width of its dashboard");
  assert.equal(shareOf(d, b), 3, "half of a 4/6 dashboard");
  assert.equal(shareOf(d, c), 3);
});

test("dashboards do not nest, and panels only point at dashboards that exist", () => {
  const d = normalizeDashboard({ panels: [
    defaultGroup({ id: "g1" }), defaultGroup({ id: "g2", parentId: "g1" }),
    defaultPanel({ id: "a", parentId: "g2" }), defaultPanel({ id: "b", parentId: "missing" }), defaultPanel({ id: "c", parentId: "a" }),
  ] });
  const by = Object.fromEntries(d.panels.map((p) => [p.id, p]));
  assert.equal(by.g2.parentId, "", "a dashboard sits on the page");
  assert.equal(by.a.parentId, "g2");
  assert.equal(by.b.parentId, "");
  assert.equal(by.c.parentId, "", "a chart cannot hold panels");
});

test("dashboard checks: title, empty dashboard, widths and time range from the dashboard", () => {
  const ds = loadSample("sample-node-hours");
  const g = defaultGroup({ id: "g1", title: "", width: 4, transform: { timeRange: "last-90d" } });
  const p = defaultPanel({ id: "p1", parentId: "g1", datasetId: ds.id, type: "line", title: "Node-hours", description: "Line chart.", width: 3, encoding: { x: "month", y: ["node_hours"], series: "system" } });
  const d = normalizeDashboard({ title: "Draft", layout: "full", panels: [g, defaultGroup({ id: "g2" }), p], datasets: { [ds.id]: ds } });
  const v = validateDashboard(d);
  const codes = (id) => v.results.find((r) => r.id === id).issues.map((i) => i.code);
  assert.ok(codes("g1").includes("group-title"));
  assert.ok(codes("g2").includes("group-empty"));
  assert.ok(codes("p1").includes("main-width"), "3/6 does not fit a 4/6 dashboard");
  assert.equal(v.results.find((r) => r.id === "p1").panel.width, 2);
  const frame = prepare(d.panels[2], ds, { timeRange: "last-90d" });
  const all = prepare(d.panels[2], ds, {});
  assert.ok(frame.categories.length < all.categories.length, "dashboard time range applies");
  // Dashboards do not count as content.
  const only = validateDashboard(normalizeDashboard({ title: "x", panels: [defaultGroup({ id: "g" })] }));
  assert.ok(only.issues.some((i) => i.code === "no-panels"));
});

test("Grafana: export maps types, rows and widths; import reads them back", () => {
  const d = normalizeDashboard(starterDashboard(normalizeDashboard({})));
  const { json } = toGrafana(d);
  const types = json.panels.map((p) => p.type);
  assert.deepEqual(types, ["text", "row", "stat", "timeseries", "row", "piechart", "barchart"]);
  assert.equal(json.panels[1].title, "Systems");
  assert.equal(json.panels[4].title, "", "an untitled row ends the dashboard");
  assert.deepEqual(json.panels[2].gridPos, { h: 5, w: 8, x: 0, y: 6 });
  assert.equal(json.panels[6].options.orientation, "horizontal");
  assert.match(json.panels[3].targets[0].csvContent, /^month,Aurora,Polaris,Sophia/);
  assert.ok(isGrafanaDashboard(json) && !isGrafanaDashboard(d));
  const { dashboard: back } = fromGrafana({ dashboard: json });
  assert.deepEqual(back.panels.map((p) => p.type), ["text", "dashboard", "stat", "line", "segmented", "bar"]);
  const systems = back.panels[1];
  assert.equal(systems.title, "Systems");
  assert.deepEqual(back.panels.filter((p) => p.parentId === systems.id).map((p) => p.type), ["stat", "line"]);
  assert.equal(back.panels[3].width, 4);
  assert.deepEqual(back.panels[3].encoding.y, ["Aurora", "Polaris", "Sophia"]);
  assert.equal(back.panels[5].parentId, "");
  assert.equal(Object.keys(back.datasets).length, 4);
});

test("Grafana import: collapsed rows, live queries and unknown panels", () => {
  const { dashboard, notes } = fromGrafana({ title: "Ops", panels: [
    { type: "row", title: "Queue", collapsed: true, gridPos: { y: 0, x: 0, w: 24, h: 1 }, panels: [
      { type: "timeseries", title: "Jobs", gridPos: { y: 1, x: 0, w: 12, h: 8 }, targets: [{ refId: "A", datasource: { type: "prometheus" }, expr: "jobs" }] },
    ] },
    { type: "news", title: "Feed", gridPos: { y: 2, x: 0, w: 24, h: 4 } },
  ] });
  assert.deepEqual(dashboard.panels.map((p) => p.type), ["dashboard", "line"]);
  assert.equal(dashboard.panels[1].datasetId, "");
  assert.equal(dashboard.panels[1].width, 3);
  assert.ok(notes.some((n) => /without data/.test(n)));
  assert.ok(notes.some((n) => /news/.test(n)));
});
