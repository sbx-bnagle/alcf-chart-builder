# ALCF Chart Builder

A static web app where ALCF staff build or request charts and dashboards for alcf.anl.gov:

1. Add data (CSV/JSON upload, paste, or URL) and record its source, owner and refresh interval.
2. Build panels with Grafana-style controls (charts, stats, tables and text panels), or by asking
   the AI assistant. Group panels under a heading in dashboards (a panel type that holds other
   panels); drag a chart onto another to make one. Choose a background color and the widget's
   columns: 6/6, 4/6, 3/6 or 2/6 of the site grid.
3. Check it under the toolbar at the page's column width and background color, at phone, tablet,
   laptop and wide widths. No other page content is drawn.
   Import and export Chart Builder files, Grafana dashboard JSON and CSV data.
4. Approve and send: produces an email draft (`.eml`) to the communications lead and the
   Sandbox Studio developer with the widget spec, a static preview, the data and a README attached.

No backend. Drafts live in the browser's localStorage; nothing is stored on the server that hosts it.

Documentation: [docs/user-guide.md](docs/user-guide.md) (using the tool, data, storage, file formats,
undo, the assistant, the handoff and development).

## Run locally

```bash
npm install
npm run dev
```

Sign in with the placeholder credentials in `src/config.js` (`user` / `pass`). This is **not**
access control: anyone can read them in the page source. Replace it with Argonne SSO before real use.

```bash
npm test
```

## Deploy to GitHub Pages

`.github/workflows/pages.yml` builds and publishes `dist/` on every push to `main`. In the repository
settings, set Pages → Source to "GitHub Actions". `vite.config.js` uses `base: "./"`, so any Pages
path works.

## Configure

`src/config.js`:

- `contacts`: default recipients (Sandbox developer, ALCF communications lead), filled in when the
  send dialog opens. Requesters can edit them and add up to `maxRecipients` in all; edits are kept in
  their browser. This file ships in the page, so the addresses are public.
- `fontKitUrl`: the site's Adobe Fonts kit. Confirm the kit's licence allows the domain hosting the
  builder, or swap in a kit that does.
- `ai`: model list and default effort for the assistant.

## Design system

- `tokens/tokens.json` is the source (W3C design-tokens format): colors, type, spacing and grid
  measured from the live site CSS on 2026-12-17, plus validated chart palettes.
- `npm run tokens` generates `src/design-system/tokens.css` (CSS variables and `.alcf-type-*`
  classes) and `src/design-system/tokens.js`.
- The **Design system** tab in the app shows every token.

## AI assistant

- Runs in the browser with the requester's own Anthropic API key (stored in localStorage, sent only to
  the Claude API). Default model `claude-opus-5-5` at low effort, for speed.
- It answers only in a JSON schema whose visual fields are enums (chart type, width, color scheme), so it
  cannot specify colors, fonts or sizes. Every panel it returns passes through the same validator as
  hand-built panels (`src/viz/validate.js`), which fixes or flags anything outside the design system.
- Server-side refusal fallback is enabled for Opus and Sonnet (`fallbacks: "default"`): if the model
  declines, the request is retried on another Claude model.
- A key in the browser suits a prototype used by a few staff. For wider use, put the call behind a small
  proxy that holds one key and enforces SSO.

## Drupal

See [docs/drupal-integration.md](docs/drupal-integration.md): one library, one paragraph type, and an
optional snapshot-refresh job.

## Layout

| Path | What |
|---|---|
| `src/viz/spec.js` | Widget spec, enums, limits, AI JSON schema |
| `src/viz/validate.js` | Design-system rules (errors, auto-fixes, warnings) |
| `src/viz/render.js`, `viz.css` | Framework-free renderer used by the builder, preview and Drupal |
| `src/viz/embed.js` | Drupal / plain-HTML entry → `public/embed/alcf-viz.{js,css}` |
| `src/data/` | Parsing, type inference, transforms, sample data |
| `src/ai/assistant.js` | Claude request, system prompt, guardrails |
| `src/handoff/` | Package, `.eml` and `.zip` builders; Grafana dashboard JSON import and export |
| `src/preview/sitePage.js` | Mock alcf.anl.gov page |
| `src/components/` | React UI |
