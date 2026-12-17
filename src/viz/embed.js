// Drupal / plain-HTML embed. Built to public/embed/alcf-viz.js + alcf-viz.css (npm run build:embed).
//
// Markup (one per widget or dashboard):
//   <div class="alcf-viz-embed" data-alcf-viz>
//     <script type="application/json">{ ...widget.json... }</script>
//   </div>
// or point at a file:  <div data-alcf-viz data-alcf-viz-src="/sites/default/files/viz/widget.json"></div>
//
// Snapshots: if a dataset has source.snapshotUrl, the rows are re-read from that URL
// (a JSON array, or { rows: [...], fetchedAt }) so a scheduled job can refresh data
// without republishing the page.
import "../design-system/tokens.css";
import "./viz.css";
import { renderDashboard, renderPanel } from "./render.js";
import { normalizeDashboard } from "./spec.js";
import { makeDataset } from "../data/parse.js";

async function loadSpec(el) {
  if (el.dataset.alcfVizSrc) {
    const res = await fetch(el.dataset.alcfVizSrc, { credentials: "same-origin" });
    if (!res.ok) throw new Error(`Could not load ${el.dataset.alcfVizSrc} (${res.status})`);
    return res.json();
  }
  const script = el.querySelector('script[type="application/json"]');
  if (!script) throw new Error("No widget JSON found inside [data-alcf-viz].");
  return JSON.parse(script.textContent);
}

async function refreshSnapshots(spec) {
  await Promise.all(Object.values(spec.datasets || {}).map(async (ds) => {
    const url = ds.source?.snapshotUrl;
    if (!url) return;
    try {
      const res = await fetch(url, { credentials: "same-origin" });
      if (!res.ok) return;
      const body = await res.json();
      const rows = Array.isArray(body) ? body : body.rows;
      if (!Array.isArray(rows)) return;
      const fresh = makeDataset({ id: ds.id, name: ds.name, rows, source: ds.source });
      fresh.fetchedAt = body.fetchedAt || new Date().toISOString();
      spec.datasets[ds.id] = fresh;
    } catch { /* keep the embedded snapshot */ }
  }));
}

export async function mount(el) {
  if (el.dataset.alcfVizMounted) return;
  el.dataset.alcfVizMounted = "true";
  try {
    const spec = normalizeDashboard(await loadSpec(el));
    await refreshSnapshots(spec);
    const target = document.createElement("div");
    el.querySelector('script[type="application/json"]')?.remove();
    el.append(target);
    renderDashboard(target, spec, { showHeader: el.dataset.alcfVizHeader !== "false" });
  } catch (err) {
    el.textContent = "This visualization could not be loaded.";
    console.error("[alcf-viz]", err);
  }
}

export function mountAll(root = document) {
  root.querySelectorAll?.("[data-alcf-viz]").forEach(mount);
}

const api = { mount, mountAll, renderDashboard, renderPanel };
export { renderDashboard, renderPanel };
if (typeof window !== "undefined") {
  window.AlcfViz = api;
  if (window.Drupal?.behaviors) {
    window.Drupal.behaviors.alcfViz = { attach: (context) => mountAll(context) };
  } else if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", () => mountAll());
  } else {
    mountAll();
  }
}
