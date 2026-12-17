// A blank page with the alcf.anl.gov grid, holding a widget in its placement column with its
// background color. Nothing else from the site is drawn (no header, navigation or body text).
// Used for the emailed preview.html; the builder draws the same frame with page.css.
import pageCss from "./page.css?raw";

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

const BASE_CSS = `*,*::before,*::after{box-sizing:border-box}
html{-webkit-text-size-adjust:100%}
body{margin:0;font-family:var(--alcf-font-family-sans,proxima-nova,sans-serif);font-weight:600;font-size:1.1875rem;line-height:1.5rem;color:#080812;background:#fff;-webkit-font-smoothing:antialiased}
body>.alcf-page{min-height:100vh}
.preview-note{margin:0;padding:.5rem 28px;background:#fff7e5;border-bottom:2px solid #e09600;font-size:.875rem;line-height:1.25rem}`;

// bodyHTML: the widget markup (an embed placeholder or a static snapshot).
export function sitePageHTML({ dashboard, bodyHTML, head = "", note = "" }) {
  const band = dashboard.layout === "full" && dashboard.surface !== "light";
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(dashboard.title)} (preview)</title>
${head}
<style>${BASE_CSS}\n${pageCss}</style>
</head>
<body>
${note ? `<p class="preview-note" role="note">${esc(note)}</p>` : ""}
<main class="alcf-page alcf-page--${esc(dashboard.layout)}${band ? " alcf-page--band" : ""}" data-surface="${esc(dashboard.surface)}">
  <div class="alcf-page__grid"><div class="alcf-page__col">${bodyHTML}</div></div>
</main>
</body>
</html>`;
}

// The exact markup the Drupal paragraph template outputs (see docs/drupal-integration.md).
export function embedMarkup(dashboard) {
  const json = JSON.stringify(dashboard).replace(/</g, "\\u003c").replace(/[\u2028\u2029]/g, (c) => `\\u${c.charCodeAt(0).toString(16)}`);
  return `<div class="alcf-viz-embed" data-alcf-viz><script type="application/json">${json}</script></div>`;
}
