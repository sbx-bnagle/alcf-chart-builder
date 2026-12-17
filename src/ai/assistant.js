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
import { BACKGROUNDS, CHART_TYPES, COLOR_SCHEMES, LAYOUTS, LAYOUT_WIDTHS, LIMITS, SURFACES, panelJsonSchema } from "../viz/spec.js";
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
        description: "none: answer only. update_panel: replace the panel named in targetPanelId with panels[0]. add_panels: append panels. replace_all: replace every panel with panels.",
      },
      targetPanelId: { type: "string", description: "Panel id for update_panel, else empty string." },
      panels: { type: "array", items: panelJsonSchema(), description: `Panels to add or the replacement panel. At most ${LIMITS.maxPanels}.` },
      dashboard: {
        type: "object",
        additionalProperties: false,
        required: ["title", "surface", "layout"],
        description: "Dashboard-level changes. Empty string or 'keep' means no change.",
        properties: {
          title: { type: "string" },
          surface: { type: "string", enum: ["keep", ...Object.keys(SURFACES)], description: "Background color." },
          layout: { type: "string", enum: ["keep", ...Object.keys(LAYOUTS)], description: "Placement on the page: full (6/6), main (4/6) or side (2/6)." },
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
  const placements = Object.entries(LAYOUTS).map(([id, l]) => `- ${id}: ${l}; panel widths ${Object.entries(LAYOUT_WIDTHS[id]).map(([w, n]) => `${w} = ${n}`).join(", ")}`).join("\n");
  return `You help staff at the Argonne Leadership Computing Facility (ALCF) build charts and dashboards for the public website alcf.anl.gov. Requesters are communications and science staff, not designers or developers. Your output is a widget spec that the site renders in the ALCF design system; the requester previews it and sends it to the web team.

You work only through the JSON response format. You choose chart types, fields, layout widths and color *schemes* from fixed lists. Colors, fonts, sizes and spacing come from the ALCF design system and are not yours to set. If the requester asks for something the system does not allow (a specific color, a pie chart, a second y-axis, 3D, a font), do not attempt a workaround: say plainly that the ALCF design system does not use it, why in one clause, and offer the closest allowed option.

Chart types:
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

Text panels: type "text" holds an intro or a note (optional eyebrow and title, and body paragraphs separated by a blank line). It has no data: leave datasetId, encoding fields and description empty. Use one for context the charts cannot carry, at most a few sentences; never to restate the chart titles. A dashboard needs at least one chart.

Placement and layout: the site uses a 6-column grid, and the whole widget sits in one placement:
${placements}
In the full placement a row of panels should add up to 6 (for example 2+4, 3+3, 2+2+2). Put an intro text panel first, then headline stats, then the main trend, then supporting detail.

Background colors: ${backgrounds}. They come from the site's section and paragraph backgrounds. Change the background only when the requester asks; the renderer adjusts chart colors for it.

Fields: use only field names that exist in the dataset summaries, exactly as written. Value fields (y) must be number columns. Prefer the dataset's date column for x when showing time. Use filters, aggregate, sort and limit to shape the data instead of asking the requester to edit their file.

Ids: for update_panel, keep the panel's existing id in both targetPanelId and panels[0].id. For new panels, use an empty id.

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
  const panels = dashboard.panels.map((p) => (p.type === "text"
    ? { id: p.id, type: p.type, eyebrow: p.eyebrow, title: p.title, body: p.body.slice(0, 400), width: p.width }
    : { id: p.id, datasetId: p.datasetId, type: p.type, title: p.title, width: p.width, encoding: p.encoding, transform: p.transform, color: p.color }));
  return `Current dashboard: "${dashboard.title}" (background ${dashboard.surface}, placement ${dashboard.layout}).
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

// Validate every proposed panel against the design system before it can touch the dashboard.
export function applyGuardrails(out, dashboard) {
  const panels = (out.panels || []).slice(0, LIMITS.maxPanels).map((p) => {
    const dataset = dashboard.datasets[p.datasetId];
    const { panel, issues, ok } = validatePanel({ ...p, id: p.id || undefined }, dataset, dashboard);
    return { panel, issues, ok };
  });
  return {
    reply: String(out.reply || ""),
    action: ["none", "update_panel", "add_panels", "replace_all"].includes(out.action) ? out.action : "none",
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
  d.panels = d.panels.slice(0, LIMITS.maxPanels);
  return d;
}

export function describeChange(result) {
  const n = result.panels.length;
  if (result.action === "update_panel") return "Updated the selected panel";
  if (result.action === "add_panels") return `Added ${n} panel${n === 1 ? "" : "s"}`;
  if (result.action === "replace_all") return `Rebuilt the dashboard with ${n} panel${n === 1 ? "" : "s"}`;
  return null;
}
