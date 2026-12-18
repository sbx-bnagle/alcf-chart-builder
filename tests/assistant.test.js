// Exercises the assistant's request and guardrails against a mocked Claude API (no network, no key).
import { test } from "node:test";
import assert from "node:assert/strict";
import { askAssistant, applyResult, responseSchema, AssistantError } from "../src/ai/assistant.js";
import { defaultDashboard, normalizeDashboard } from "../src/viz/spec.js";
import { loadSample } from "../src/data/samples.js";

function sse(events) {
  const body = events.map(([type, data]) => `event: ${type}\ndata: ${JSON.stringify({ type, ...data })}\n\n`).join("");
  return new Response(body, { status: 200, headers: { "content-type": "text/event-stream", "request-id": "req_test" } });
}

function mockClaude(answer, stopReason = "end_turn", capture = {}) {
  return async (url, init) => {
    capture.url = String(url);
    capture.headers = Object.fromEntries(new Headers(init.headers).entries());
    capture.body = JSON.parse(init.body);
    const text = typeof answer === "string" ? answer : JSON.stringify(answer);
    return sse([
      ["message_start", { message: { id: "msg_1", type: "message", role: "assistant", model: capture.body.model, content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 10, output_tokens: 1 } } }],
      ["content_block_start", { index: 0, content_block: { type: "text", text: "" } }],
      ["content_block_delta", { index: 0, delta: { type: "text_delta", text } }],
      ["content_block_stop", { index: 0 }],
      ["message_delta", { delta: { stop_reason: stopReason, stop_sequence: null }, usage: { output_tokens: 50 } }],
      ["message_stop", {}],
    ]);
  };
}

function dash() {
  const ds = loadSample("sample-node-hours");
  return normalizeDashboard({ ...defaultDashboard(), title: "Test", datasets: { [ds.id]: ds } });
}

const proposed = (over = {}) => ({
  reply: "Built a line chart.",
  action: "add_panels",
  targetPanelId: "",
  panels: [{
    id: "", datasetId: "sample-node-hours", type: "area", eyebrow: "", title: "NODE-HOURS BY SYSTEM", subtitle: "Per month", description: "Line chart of node-hours by system.", width: 5,
    encoding: { x: "month", y: ["node_hours"], series: "system" },
    transform: { filters: [], aggregate: "sum", sort: "none", limit: 0, timeRange: "all" },
    color: { scheme: "status", emphasis: "" },
    format: { unit: "number", prefix: "", suffix: "", decimals: 0, compact: true },
    options: { valueLabels: "auto", referenceLine: { enabled: false, label: "", value: 0 }, meterMax: 100, thresholds: [], upIsGood: true, showDelta: true },
  }],
  dashboard: { title: "", surface: "keep", layout: "keep" },
  suggestions: ["Highlight Aurora"],
  ...over,
});

test("request uses structured output, low effort, and refusal fallbacks on Opus", async () => {
  const capture = {};
  const { result } = await askAssistant({ apiKey: "test", model: "claude-opus-5-5", dashboard: dash(), history: [], prompt: "chart node-hours", fetch: mockClaude(proposed(), "end_turn", capture) });
  assert.match(capture.url, /\/v1\/messages/);
  assert.equal(capture.body.model, "claude-opus-5-5");
  assert.equal(capture.body.stream, true);
  assert.equal(capture.body.output_config.effort, "low");
  assert.equal(capture.body.output_config.format.type, "json_schema");
  assert.equal(capture.body.fallbacks, "default");
  assert.match(capture.headers["anthropic-beta"], /server-side-fallback-2026-07-01/);
  assert.equal(capture.body.thinking, undefined);
  assert.equal(result.action, "add_panels");
  // Guardrails: area with series -> line; status scheme off a line -> auto; width snapped; sentence case.
  const p = result.panels[0].panel;
  assert.equal(p.type, "line");
  assert.equal(p.color.scheme, "auto");
  assert.ok([4, 6].includes(p.width));
  assert.equal(p.title, "Node-hours by system");
  assert.ok(result.panels[0].issues.some((i) => i.level === "fixed"));
});

test("Haiku requests omit fallbacks (no server-side fallback there)", async () => {
  const capture = {};
  await askAssistant({ apiKey: "test", model: "claude-haiku-5-5", dashboard: dash(), history: [], prompt: "x", fetch: mockClaude(proposed(), "end_turn", capture) });
  assert.equal(capture.body.fallbacks, undefined);
  assert.ok(!capture.headers["anthropic-beta"]);
});

test("refusal stop reason becomes a readable error", async () => {
  await assert.rejects(
    askAssistant({ apiKey: "test", model: "claude-opus-5-5", dashboard: dash(), history: [], prompt: "x", fetch: mockClaude("", "refusal") }),
    (e) => e instanceof AssistantError && e.kind === "refusal",
  );
});

test("authentication errors ask for a valid key", async () => {
  const fetch401 = async () => new Response(JSON.stringify({ type: "error", error: { type: "authentication_error", message: "invalid x-api-key" } }), { status: 401, headers: { "content-type": "application/json" } });
  await assert.rejects(
    askAssistant({ apiKey: "bad", model: "claude-opus-5-5", dashboard: dash(), history: [], prompt: "x", fetch: fetch401 }),
    (e) => e instanceof AssistantError && e.kind === "key",
  );
});

test("applyResult adds, updates and keeps the dashboard within limits", async () => {
  const d = dash();
  const { result } = await askAssistant({ apiKey: "test", model: "claude-opus-5-5", dashboard: d, history: [], prompt: "x", fetch: mockClaude(proposed()) });
  const added = applyResult(d, result);
  assert.equal(added.panels.length, 1);
  const id = added.panels[0].id;
  const upd = proposed({ action: "update_panel", targetPanelId: id, panels: [{ ...proposed().panels[0], id, type: "column", title: "Updated" }] });
  const { result: r2 } = await askAssistant({ apiKey: "test", model: "claude-opus-5-5", dashboard: added, history: [], prompt: "x", fetch: mockClaude(upd) });
  const updated = applyResult(added, r2);
  assert.equal(updated.panels.length, 1);
  assert.equal(updated.panels[0].id, id);
  assert.equal(updated.panels[0].type, "column");
});

test("response schema is strict everywhere", () => {
  const walk = (s, path = "$") => {
    if (s.type === "object") {
      assert.equal(s.additionalProperties, false, `${path} must set additionalProperties:false`);
      assert.deepEqual([...s.required].sort(), Object.keys(s.properties).sort(), `${path} must require all properties`);
      for (const [k, v] of Object.entries(s.properties)) walk(v, `${path}.${k}`);
    }
    if (s.type === "array") walk(s.items, `${path}[]`);
    for (const banned of ["minimum", "maximum", "minLength", "maxLength", "minItems", "maxItems", "$ref"]) assert.ok(!(banned in s), `${path} uses ${banned}`);
  };
  walk(responseSchema());
});

test("a new dashboard from the assistant keeps its panels inside it, and colliding ids are renamed", async () => {
  const d = dash();
  d.panels = [{ ...normalizeDashboard({ panels: [{ id: "new-dash-1", type: "dashboard", title: "Existing", width: 6 }] }).panels[0] }];
  const base = proposed().panels[0];
  const out = proposed({ panels: [
    { ...base, id: "new-dash-1", parentId: "", type: "dashboard", datasetId: "", title: "Usage", description: "", width: 6, encoding: { x: "", y: [], series: "" } },
    { ...base, id: "", parentId: "new-dash-1", type: "line", title: "Node-hours by system" },
  ] });
  const { result } = await askAssistant({ apiKey: "test", model: "claude-opus-5-5", dashboard: d, history: [], prompt: "x", fetch: mockClaude(out) });
  const next = applyResult(d, result);
  const usage = next.panels.find((p) => p.title === "Usage");
  assert.ok(usage && usage.id !== "new-dash-1", "taken id is replaced");
  assert.equal(next.panels.find((p) => p.title === "Node-hours by system").parentId, usage.id);
  assert.equal(next.panels.find((p) => p.title === "Existing").id, "new-dash-1");
});
