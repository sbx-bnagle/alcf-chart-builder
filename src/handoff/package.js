// Assembles the request package: widget.json (the spec the Drupal paragraph renders),
// data snapshots as CSV, a README with placement and refresh details, and preview.html
// (a static snapshot on a blank page at the site's column widths, for reviewers to open in any browser).
import tokensCss from "../design-system/tokens.css?raw";
import vizCss from "../viz/viz.css?raw";
import { renderDashboard } from "../viz/render.js";
import { BACKGROUNDS, CHART_TYPES, LAYOUTS, REFRESH, childrenOf, effectiveWidth, isGroup, topLevel } from "../viz/spec.js";
import { validateDashboard } from "../viz/validate.js";
import { toCSV } from "../data/parse.js";
import { sitePageHTML } from "../preview/sitePage.js";
import { config } from "../config.js";

export const slug = (s) => String(s || "untitled").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 50) || "untitled";

function usedDatasets(dashboard) {
  const ids = new Set(dashboard.panels.filter((p) => p.datasetId).map((p) => p.datasetId));
  return Object.values(dashboard.datasets).filter((d) => ids.has(d.id));
}

// Keep only datasets that panels use, so the spec carries no unrelated data.
export function cleanSpec(dashboard) {
  const datasets = Object.fromEntries(usedDatasets(dashboard).map((d) => [d.id, d]));
  return { ...dashboard, datasets };
}

// Width of the placement column on a 1280px-wide page (site grid: 28px margins, 24px gutters).
const SNAPSHOT_WIDTH = { full: 1224, main: 808, half: 600, side: 392 };

export function renderSnapshot(dashboard) {
  const host = document.createElement("div");
  host.style.cssText = `position:absolute;left:-20000px;top:0;width:${SNAPSHOT_WIDTH[dashboard.layout] || 1224}px;`;
  document.body.append(host);
  const handle = renderDashboard(host, dashboard, { interactive: false, showHeader: true, showFilters: false });
  // Give chart SVGs a viewBox so the static copy scales to any column width.
  for (const svg of host.querySelectorAll(".alcf-viz__plot svg")) {
    const w = svg.getAttribute("width");
    const h = svg.getAttribute("height");
    if (w && h && !svg.getAttribute("viewBox")) svg.setAttribute("viewBox", `0 0 ${w} ${h}`);
  }
  const html = host.innerHTML;
  handle.destroy();
  host.remove();
  return html;
}

export function previewHTML(dashboard) {
  const head = `${config.fontKitUrl ? `<link rel="stylesheet" href="${config.fontKitUrl}">` : ""}
<style>${tokensCss}\n${vizCss}\n.alcf-viz__plot,.alcf-viz__plot>div{width:100%!important;height:auto!important}.alcf-viz__plot svg{position:static!important;display:block;width:100%;height:auto}.alcf-viz svg{max-width:100%}</style>`;
  return sitePageHTML({
    dashboard,
    bodyHTML: renderSnapshot(dashboard),
    head,
    note: "Static preview for review: the widget on a blank page, in its column at the site's widths. On alcf.anl.gov the charts are interactive (hover values, keyboard access) and resize to the screen.",
  });
}

const line = (label, value) => (value ? `${label}: ${value}` : null);

export function requestSummary(dashboard, meta) {
  const v = validateDashboard(dashboard);
  const warnings = v.results.flatMap((r) => r.issues.filter((i) => i.level === "warning").map((i) => `- ${dashboard.panels.find((p) => p.id === r.id)?.title}: ${i.message}`));
  const datasets = usedDatasets(dashboard);
  const files = ["widget.json", "preview.html", ...datasets.map((d) => `data/${slug(d.name)}.csv`), "README.md"];
  return [
    `# Chart request: ${dashboard.title}`,
    "",
    [line("Requested by", [meta.requester?.name, meta.requester?.email].filter(Boolean).join(", ")), line("Date", new Date().toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric" })), line("Page", meta.pageUrl), line("Publish by", meta.publishBy)].filter(Boolean).join("\n"),
    "",
    "## Message from the requester",
    "",
    meta.message?.trim() || "(none)",
    "",
    "## For the communications lead",
    "",
    "Open preview.html to review the charts at the page's column width and background color. Reply to this email to approve, or with changes. The requester confirmed the numbers are cleared for public release or will be before publishing.",
    "",
    "## For the web developer",
    "",
    `- Columns: ${LAYOUTS[dashboard.layout]} of the page grid. Background: ${BACKGROUNDS[dashboard.surface].label} (${BACKGROUNDS[dashboard.surface].hex}).`,
    `- Add a Chart widget paragraph and paste or upload widget.json (spec version ${dashboard.version}). The site's alcf-viz library renders it; no per-widget code.`,
    "- Data is embedded in widget.json as a snapshot. To refresh on a schedule, publish the data as JSON at a stable URL and set each dataset's source.snapshotUrl (see docs/drupal-integration.md in the builder repository).",
    "",
    "## Panels",
    "",
    ...topLevel(dashboard.panels).flatMap((p, i) => {
      const describe = (q) => {
        const name = q.title || (q.type === "text" ? q.body.slice(0, 60) + (q.body.length > 60 ? "…" : "") : "Untitled");
        return `${name} — ${CHART_TYPES[q.type].label}, ${effectiveWidth(dashboard, q)}/6.${q.type === "text" ? "" : ` Data: ${dashboard.datasets[q.datasetId]?.name || "none"}.`}`;
      };
      if (!isGroup(p)) return [`${i + 1}. ${describe(p)}`];
      return [`${i + 1}. Dashboard: ${p.title || "Untitled"} — ${effectiveWidth(dashboard, p)}/6, opens on ${p.transform.timeRange === "all" ? "all data" : p.transform.timeRange}. Holds:`, ...childrenOf(dashboard.panels, p.id).map((c) => `   - ${describe(c)}`)];
    }),
    "",
    "## Data sources and refresh",
    "",
    ...datasets.flatMap((d) => [
      `### ${d.name}`,
      "",
      [line("Source line", d.source.description), line("Owner", d.source.owner), line("Refresh", REFRESH[d.source.refresh]), line("Live data location", d.source.url), line("JSON path", d.source.jsonPath), line("Rows in snapshot", `${d.rows.length.toLocaleString()}${d.truncated ? " (truncated at 5,000)" : ""}`), line("Snapshot taken", new Date(d.fetchedAt).toLocaleString("en-US")), line("Notes", d.source.notes)].filter(Boolean).map((s) => `- ${s}`).join("\n"),
      "",
    ]),
    warnings.length ? "## Design notes (allowed, flagged for review)\n\n" + warnings.join("\n") + "\n" : "",
    "## Files",
    "",
    ...files.map((f) => `- ${f}`),
    "",
    `Built with ${config.appName}.`,
  ].join("\n");
}

export function buildPackage(dashboard, meta) {
  const spec = cleanSpec(dashboard);
  const readme = requestSummary(spec, meta);
  return {
    readme,
    files: [
      { name: "README.md", content: readme, type: "text/markdown; charset=UTF-8" },
      { name: "widget.json", content: JSON.stringify(spec, null, 2), type: "application/json" },
      { name: "preview.html", content: previewHTML(spec), type: "text/html; charset=UTF-8" },
      ...usedDatasets(spec).map((d) => ({ name: `data/${slug(d.name)}.csv`, content: toCSV(d.columns, d.rows), type: "text/csv; charset=UTF-8" })),
    ],
  };
}
