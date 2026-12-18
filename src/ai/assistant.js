// AI assistant: turns plain-language requests into panel specs.
//
// Guardrails, in order:
//   1. The model may only answer in a JSON schema whose visual fields are enums from spec.js.
//      It cannot express a color, font, size, or chart type outside the design system.
//   2. The system prompt carries the ALCF chart rules and the reasons for them.
//   3. Every panel it returns goes through validatePanel(), the same check hand-built panels get.
//      Fixes are applied and shown to the requester; errors block sending.
//
// The call runs in the browser with the requester's own API key (no backend in this version).
import Anthropic from "@anthropic-ai/sdk";
import { BACKGROUNDS, CHART_TYPES, COLOR_SCHEMES, LAYOUTS, LAYOUT_WIDTHS, LIMITS, SURFACES, isGroup, newId, panelJsonSchema } from "../viz/spec.js";
import { validatePanel } from "../viz/validate.js";

const FALLBACK_MODELS = new Set(["claude-opus-5-5", "claude-sonnet-5-5"]);

export function responseSchema() {
  return {
    type: "object",
    additionalProperties: false,
    required: ["reply", "action", "targetPanelId", "panels", "dashboard", "suggestions"],
    properties: {
      reply: { type: "string", description: "Short plain-language answer to the requester: what you did or recommend, and why. Two to four sentences." },
      action: {
        type: "string",
        enum: ["none", "update_panel", "add_panels", "replace_all"],
        description: "none: answer only. update_panel: replace the panel named in targetPanelId with panels[0]. add_panels: append panels (new dashboards and the panels inside them). replace_all: replace every panel with panels.",
      },
      targetPanelId: { type: "string", description: "Panel id for update_panel, else empty string." },
      panels: { type: "array", items: panelJsonSchema(), description: `Panels to add or the replacement panel, in page order. At most ${LIMITS.maxPanels} charts and text panels, plus at most ${LIMITS.maxDashboards} dashboard panels.` },
      dashboard: {
        type: "object",
        additionalProperties: false,
        required: ["title", "surface", "layout"],
        description: "Changes to the whole draft. Empty string or 'keep' means no change.",
        properties: {
          title: { type: "string", description: "The draft's name (names the request; not shown on the page)." },
          surface: { type: "string", enum: ["keep", ...Object.keys(SURFACES)], description: "Background color." },
          layout: { type: "string", enum: ["keep", ...Object.keys(LAYOUTS)], description: "Columns: how much of the page's 6-column grid the widget spans: full (6/6), main (4/6), half (3/6) or side (2/6)." },
        },
      },
      suggestions: { type: "array", items: { type: "string" }, description: "Zero to three short follow-up requests the requester might click next, written in their voice." },
    },
  };
}

export function systemPrompt() {
  const types = Object.entries(CHART_TYPES).map(([id, t]) => `- ${id} (${t.label}; Grafana: ${t.grafana}): ${t.job}`).join("\n");
  const schemes = Object.entries(COLOR_SCHEMES).map(([id, d]) => `- ${id}: ${d}`).join("\n");
  const backgrounds = Object.entries(BACKGROUNDS).map(([id, b]) => `${id} = ${b.label} (${b.hex})`).join(", ");
  const placements = Object.entries(LAYOUTS).map(([id, l]) => `- ${id}: ${l}; panel widths ${Object.keys(LAYOUT_WIDTHS[id]).join(", ")}`).join("\n");
  return `You help staff at the Argonne Leadership Computing Facility (ALCF) build charts and dashboards for the public website alcf.anl.gov. Requesters are communications and science staff, not designers or developers. Your output is a widget spec that the site renders in the ALCF design system; the requester previews it and sends it to the web team.

You work only through the JSON response format. You choose chart types, fields, layout widths and color *schemes* from fixed lists. Colors, fonts, sizes and spacing come from the ALCF design system and are not yours to set. If the requester asks for something the system does not allow (a specific color, a pie chart, a second y-axis, 3D, a font), do not attempt a workaround: say plainly that the ALCF design system does not use it, why in one clause, and offer the closest allowed option.

Panel types:
${types}

Pick the form by the data's job:
- One headline number: stat (add a date field for change since the previous period). Value against a limit: meter.
- Change over time: line (one to eight series) or area (one series). Not lines for unordered categories.
- Compare or rank categories: bar (horizontal, long labels, ranking) or column (few categories or periods).
- Parts of one whole: segmented, at most ${LIMITS.maxSegments} parts. Never pie or donut.
- Parts across periods or categories: stacked-column or stacked-bar.
- Exact values, more than ${LIMITS.maxBarsBeforeTable} categories, or more than ${LIMITS.maxCategoricalSeries} series: table, or limit to the top N.

Color schemes:
${schemes}
Rules: at most ${LIMITS.maxCategoricalSeries} colored series (extras fold into "Other"); sequential only for ordered categories with one series; status only on stat and meter, with thresholds; emphasis to make one category the point of the chart.

Never: two y-axes (two measures of different scale become two panels), pie or donut charts, rainbow or decorative color, 3D, every point labeled.

Text: titles in sentence case that state the takeaway when the data supports one ("Aurora delivers most node-hours"), otherwise what is shown; at most ${LIMITS.titleMax} characters. Subtitle gives units and period. Eyebrow is an optional short kicker. The description is required alt text: what the chart shows and its main takeaway, in plain words, using actual values from the data when you have them. Do not invent numbers or claims the data does not support. If the data is simulated or a sample, do not present it as real ALCF results.

Text panels: type "text" holds an intro or a note (optional eyebrow and title, and body paragraphs separated by a blank line). It has no data: leave datasetId, encoding fields and description empty. Use one for context the charts cannot carry, at most a few sentences; never to restate the chart titles. A widget needs at least one chart.

Dashboard panels: type "dashboard" is a titled group. Its title shows as a section heading above the panels inside it, and its time range (transform.timeRange) is where charts with dates in it start; readers can change it. It has no data: leave datasetId, encoding and description empty. Panels go inside one by setting parentId to its id. Panels do not have to be in a dashboard: use one when several charts belong under one heading, not for a single chart. A dashboard never goes inside another (its parentId is always empty), and an empty dashboard is an error. When you create a dashboard, give it a short new id such as "new-dash-1" and use that id as parentId on the new panels inside it.

Layout: the site uses a 6-column grid. The widget spans part of it (its Columns setting):
${placements}
Panel widths are site columns out of 6. A panel on its own takes up to the widget's width; a panel in a dashboard takes up to the dashboard's width, and a dashboard up to the widget's. In a 4/6 area panels are 2 or 4 wide; in a 3/6 area always 3; in a 2/6 area always 2. A row of panels should fill its area (in 6/6: 2+4, 3+3, 2+2+2). Order is the order of the panels array; panels in a dashboard keep their order among themselves. Put an intro text panel first, then headline stats, then the main trend, then supporting detail.

Background colors: ${backgrounds}. They come from the site's section and paragraph backgrounds. Change the background only when the requester asks; the renderer adjusts chart colors for it.

Fields: use only field names that exist in the dataset summaries, exactly as written. Value fields (y) must be number columns. Prefer the dataset's date column for x when showing time. Use filters, aggregate, sort and limit to shape the data instead of asking the requester to edit their file.

Ids: for update_panel, keep the panel's existing id in both targetPanelId and panels[0].id. For new panels, use an empty id, except new dashboards (see above). To put a new panel in an existing dashboard, set its parentId to that dashboard's id; to move an existing panel in or out of one, use update_panel with the new parentId.

Keep replies short and concrete. When the request is ambiguous, make a sensible choice, build it, and say what you assumed; offer the alternative as a suggestion. When the requester only asks a question, answer it with action "none".`;
}

function summarizeDataset(ds) {
  const cols = ds.columns.map((c) => {
    const vals = ds.rows.map((r) => r[c.name]).filter((v) => v != null && v !== "");
    if (c.type === "number") {
      const nums = vals.map(Number);
      return `  - ${c.name} (number): min ${Math.min(...nums)}, max ${Math.max(...nums)}`;
    }
    if (c.type === "date") {
      const sorted = [...vals].sort();
      return `  - ${c.name} (date): ${String(sorted[0]).slice(0, 10)} to ${String(sorted.at(-1)).slice(0, 10)}, ${new Set(vals).size} distinct`;
    }
    const distinct = [...new Set(vals)];
    return `  - ${c.name} (text): ${distinct.length} distinct${distinct.length <= 15 ? `: ${distinct.map((v) => JSON.stringify(String(v).slice(0, 40))).join(", ")}` : `, e.g. ${distinct.slice(0, 6).map((v) => JSON.stringify(String(v).slice(0, 40))).join(", ")}`}`;
  });
  const sample = ds.rows.slice(0, 5).map((r) => JSON.stringify(r)).join("\n");
  return `Dataset id "${ds.id}" — ${ds.name}. ${ds.rows.length} rows. Source: ${ds.source.description || "not described"}.\nColumns:\n${cols.join("\n")}\nFirst rows:\n${sample}`;
}

function contextMessage(dashboard, selectedId) {
  const datasets = Object.values(dashboard.datasets);
  const panels = dashboard.panels.map((p) => (isGroup(p)
    ? { id: p.id, type: p.type, title: p.title, width: p.width, timeRange: p.transform.timeRange }
    : p.type === "text"
      ? { id: p.id, parentId: p.parentId, type: p.type, eyebrow: p.eyebrow, title: p.title, body: p.body.slice(0, 400), width: p.width }
      : { id: p.id, parentId: p.parentId, datasetId: p.datasetId, type: p.type, title: p.title, width: p.width, encoding: p.encoding, transform: p.transform, color: p.color }));
  return `Current draft: "${dashboard.title}" (background ${dashboard.surface}, columns ${LAYOUTS[dashboard.layout]}).
${datasets.length ? `Datasets:\n${datasets.map(summarizeDataset).join("\n\n")}` : "No datasets yet. You can still answer questions and recommend what data to gather, but you cannot build panels until the requester adds data."}

Panels (in order): ${panels.length ? JSON.stringify(panels) : "none"}
${selectedId ? `The requester has panel "${selectedId}" selected; "this chart" means that panel.` : ""}`;
}

export class AssistantError extends Error {
  constructor(message, kind) { super(message); this.kind = kind; }
}

// history: [{ role: "user" | "assistant", content: string }] (plain text turns, oldest first)
export async function askAssistant({ apiKey, model, effort = "low", dashboard, selectedId, history, prompt, signal, fetch: fetchImpl }) {
  if (!apiKey) throw new AssistantError("Add an Anthropic API key in the assistant settings first.", "key");
  const client = new Anthropic({ apiKey, dangerouslyAllowBrowser: true, maxRetries: 2, ...(fetchImpl ? { fetch: fetchImpl } : {}) });
  const messages = [
    ...history.slice(-8).map((m) => ({ role: m.role, content: m.content })),
    { role: "user", content: `${contextMessage(dashboard, selectedId)}\n\nRequest: ${prompt}` },
  ];
  const params = {
    model,
    max_tokens: 16000,
    system: systemPrompt(),
    messages,
    output_config: { effort, format: { type: "json_schema", schema: responseSchema() } },
  };
  if (FALLBACK_MODELS.has(model)) {
    params.betas = ["server-side-fallback-2026-07-01"];
    params.fallbacks = "default";
  }

  let message;
  try {
    const stream = client.beta.messages.stream(params, { signal });
    message = await stream.finalMessage();
  } catch (e) {
    if (e instanceof Anthropic.APIUserAbortError) throw new AssistantError("Stopped.", "abort");
    if (e instanceof Anthropic.AuthenticationError) throw new AssistantError("The API key was not accepted. Check it in the assistant settings.", "key");
    if (e instanceof Anthropic.PermissionDeniedError) throw new AssistantError("This API key does not have access to that model.", "key");
    if (e instanceof Anthropic.RateLimitError) throw new AssistantError("Too many requests right now. Wait a minute and try again.", "rate");
    if (e instanceof Anthropic.APIConnectionError) throw new AssistantError("Could not reach the Claude API. Check the network connection.", "network");
    if (e instanceof Anthropic.APIError) throw new AssistantError(`The Claude API returned an error (${e.status ?? "unknown"}): ${e.message}`, "api");
    throw new AssistantError(String(e?.message || e), "unknown");
  }

  if (message.stop_reason === "refusal") {
    throw new AssistantError("The assistant declined this request. Rephrase it, or build the chart with the editor.", "refusal");
  }
  if (message.stop_reason === "max_tokens") {
    throw new AssistantError("The answer was cut off before it finished. Ask for fewer panels at a time.", "length");
  }
  const text = message.content.filter((b) => b.type === "text").map((b) => b.text).join("");
  let out;
  try { out = JSON.parse(text); } catch { throw new AssistantError("The assistant's answer could not be read. Try again.", "parse"); }
  return { result: applyGuardrails(out, dashboard), usage: message.usage, model: message.model };
}

// Keep every dashboard panel and the first maxPanels charts and text panels.
function capPanels(panels) {
  let n = 0;
  return panels.filter((p) => isGroup(p) || ++n <= LIMITS.maxPanels).slice(0, LIMITS.maxPanels + LIMITS.maxDashboards);
}

// Validate every proposed panel against the design system before it can touch the dashboard.
// New panels whose ids are taken get fresh ids, and panels inside them follow.
export function applyGuardrails(out, dashboard) {
  const action = ["none", "update_panel", "add_panels", "replace_all"].includes(out.action) ? out.action : "none";
  const taken = new Set(action === "replace_all" ? [] : dashboard.panels.map((p) => p.id));
  const rename = new Map();
  const proposed = capPanels((out.panels || []).filter((p) => p && typeof p === "object")).map((p, i) => {
    if (action === "update_panel" && i === 0) return { ...p, id: out.targetPanelId || p.id };
    let id = p.id || "";
    if (!id || taken.has(id)) { const fresh = newId(isGroup(p) ? "g" : "p"); if (id) rename.set(id, fresh); id = fresh; }
    taken.add(id);
    return { ...p, id };
  }).map((p) => ({ ...p, parentId: rename.get(p.parentId) || p.parentId || "" }));
  // Validate in context: the draft as it would be, so widths and time ranges come from the right dashboard.
  const context = { ...dashboard, panels: action === "replace_all" ? proposed : [...dashboard.panels.filter((p) => !proposed.some((q) => q.id === p.id)), ...proposed] };
  const panels = proposed.map((p) => {
    const dataset = dashboard.datasets[p.datasetId];
    const { panel, issues, ok } = validatePanel(p, dataset, context);
    return { panel, issues, ok };
  });
  return {
    reply: String(out.reply || ""),
    action,
    targetPanelId: out.targetPanelId || "",
    panels,
    dashboard: out.dashboard || { title: "", surface: "keep", layout: "keep" },
    suggestions: (out.suggestions || []).slice(0, 3).map(String),
  };
}

// Apply a guarded result to a dashboard (pure; used with store.update()).
export function applyResult(dashboard, result) {
  const d = structuredClone(dashboard);
  const panels = result.panels.map((r) => r.panel);
  if (result.action === "update_panel" && panels[0]) {
    const i = d.panels.findIndex((p) => p.id === result.targetPanelId);
    if (i >= 0) d.panels[i] = { ...panels[0], id: result.targetPanelId };
    else d.panels.push(panels[0]);
  } else if (result.action === "add_panels") {
    d.panels.push(...panels);
  } else if (result.action === "replace_all" && panels.length) {
    d.panels = panels;
  }
  const dc = result.dashboard;
  if (dc.title?.trim()) d.title = dc.title.trim();
  if (dc.surface && dc.surface !== "keep") d.surface = dc.surface;
  if (dc.layout && dc.layout !== "keep") d.layout = dc.layout;
  d.panels = capPanels(d.panels);
  return d;
}

export function describeChange(result) {
  const n = result.panels.length;
  if (result.action === "update_panel") return "Updated the selected panel";
  const g = result.panels.filter((r) => isGroup(r.panel)).length;
  const what = `${n - g} panel${n - g === 1 ? "" : "s"}${g ? ` in ${g} dashboard${g === 1 ? "" : "s"}` : ""}`;
  if (result.action === "add_panels") return `Added ${what}`;
  if (result.action === "replace_all") return `Rebuilt the draft with ${what}`;
  return null;
}
