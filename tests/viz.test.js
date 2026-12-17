import { test } from "node:test";
import assert from "node:assert/strict";
import { parseCSV, parseJSON, inferColumns, makeDataset } from "../src/data/parse.js";
import { prepare } from "../src/data/transform.js";
import { validatePanel, validateDashboard } from "../src/viz/validate.js";
import { BACKGROUNDS, defaultPanel, normalizeDashboard, normalizePanel, panelJsonSchema, widthIn } from "../src/viz/spec.js";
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

test("old drafts migrate: intro becomes a text panel, 'content' becomes main", () => {
  const d = normalizeDashboard({ id: "d1", title: "T", intro: "Hello.", layout: "content", surface: "subtle", panels: [defaultPanel({ title: "A" })], datasets: {} });
  assert.equal(d.layout, "main");
  assert.equal("intro" in d, false);
  assert.equal(d.panels[0].type, "text");
  assert.equal(d.panels[0].id, "d1-intro");
  assert.equal(d.panels[0].body, "Hello.");
  // Normalizing again does not add a second intro panel.
  assert.equal(normalizeDashboard(d).panels.length, 2);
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
