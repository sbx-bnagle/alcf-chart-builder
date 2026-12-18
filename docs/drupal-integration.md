# Drupal integration (one-time setup)

The builder produces a **widget spec** (`widget.json`), not code. The site gets one small
library and one paragraph type; after that, every approved request is placed by uploading
its `widget.json`. No per-widget CSS or JS.

## 1. Add the library to the `alcf` theme

Build it from this repository:

```bash
npm ci
npm run build:embed
```

Copy `public/embed/alcf-viz.js` and `public/embed/alcf-viz.css` into the theme, for example
`themes/alcf/dist/alcf-viz/`, and declare it in `alcf.libraries.yml`:

```yaml
alcf-viz:
  version: 1.0.0
  css:
    component:
      dist/alcf-viz/alcf-viz.css: {}
  js:
    dist/alcf-viz/alcf-viz.js: {}
  dependencies:
    - core/drupal
```

What the library contains:

- ECharts 6 (line and bar modules only, SVG renderer) plus the ALCF renderer. About 600 KB minified, 204 KB gzipped. It loads only on pages with a visualization paragraph.
- `--alcf-*` CSS custom properties and `.alcf-viz*` / `.alcf-type-*` classes. Checked against the live stylesheet on 2026-12-17: no existing `--alcf-` variables or `alcf-viz` classes, so nothing collides.
- An IIFE that sets `window.AlcfViz` and registers `Drupal.behaviors.alcfViz`. It does not touch jQuery or the site's D3 5.12.

Fonts come from the site's existing Adobe Fonts kit (Proxima Nova). The library does not load fonts.

## 2. Add a "Chart widget" paragraph type

Named for charts rather than "visualization": to ALCF scientists a visualization is usually a
rendered image of a simulation.

| Field | Type | Notes |
|---|---|---|
| `field_chart_spec` | File | Allowed extension `json`. Upload the request's `widget.json`. |
| `field_chart_show_header` | Boolean | Optional. Off hides the dashboard headings inside the widget when the page heading already says it. |

Template `templates/paragraphs/paragraph--chart-widget.html.twig`:

```twig
{{ attach_library('alcf/alcf-viz') }}
{% set file = paragraph.field_chart_spec.entity %}
{% if file %}
  <div{{ attributes.addClass('paragraph', 'paragraph--chart-widget') }}>
    <div class="alcf-viz-embed"
         data-alcf-viz
         data-alcf-viz-src="{{ file_url(file.uri.value) }}"
         {% if paragraph.field_chart_show_header.value is same as('0') %}data-alcf-viz-header="false"{% endif %}>
      <noscript>This chart needs JavaScript. The data is available in the attached files.</noscript>
    </div>
  </div>
{% endif %}
```

Using a file field avoids printing JSON into the page unescaped. If you prefer a plain-text field
holding the JSON instead, output it inside `<script type="application/json">` and escape `<`
as `<` first; never print it with `|raw` as-is.

### Columns

The README in each request gives the widget's columns: how much of the site's 6-column grid it spans.

- **6/6:** place the paragraph across the full grid. Panels use the site grid's 6 columns: one third = 2, half = 3, two thirds = 4, full = 6.
- **4/6:** place it in a four-column area, such as the main content column (`grid-column: 3 / -1` from 992px). Panels are half or full width.
- **3/6:** place it in a three-column area, half the grid (`grid-column: span 3` from 992px). Panels are full width.
- **2/6:** place it in a two-column area, such as the side column (`grid-column: 1 / 3` from 992px). Panels stack at full width.
- The builder previews 4/6, 3/6 and 2/6 widgets centered on the page; where they go is the developer's call.
- Below 992px, 4/6, 3/6 and 2/6 widgets take the full width. The widget lays out its panels by its
  own width (CSS container queries), not the window's, so the same CSS works in any of the three.
- **Dashboards** inside a widget are titled groups of panels. Each lays out its panels on a grid as
  wide as the dashboard, by the same rules, and carries its own time-range filter.
- **Background color:** white, gray `#edf1f5`, blue `#0061af` (the `light-blue` paragraph background),
  dark blue `#1d1651` (the `default` paragraph background) or black `#080812`. The widget paints its
  own background and inner padding for every color except white, so it can sit in any section. For a
  full-width widget on a color, a full-bleed section in the same color avoids a visible edge. On gray
  and blue, charts sit on white cards because the chart colors lack contrast against those
  backgrounds; on dark blue and black they use the dark chart palette.

## 3. Scheduled data refresh (snapshots)

Each request embeds a snapshot of its data, so it renders even if the source goes away. The
requester sets a refresh interval and says where the live data lives (README, "Data sources and
refresh"). To automate it:

1. Have a job (cron, GitHub Action or a Drupal queue worker) fetch the source on that interval and
   write the rows as JSON to a stable public path, for example
   `/sites/default/files/viz-data/<dataset-id>.json`. Either format works:

   ```json
   [{ "month": "2026-11", "system": "Aurora", "node_hours": 1210000 }]
   ```

   ```json
   { "fetchedAt": "2026-12-01T06:00:00Z", "rows": [ … ] }
   ```

   Column names must match the snapshot's columns.

2. In `widget.json`, set that dataset's `source.snapshotUrl` to the path and re-upload the file.

On page load the library reads `snapshotUrl` and uses those rows instead of the embedded snapshot,
and the source line shows the new "Updated" date. If the fetch fails, the embedded snapshot is used.
Same-origin URLs need no CORS setup.

## 4. Review checklist for each request

- [ ] The communications lead approved release (reply to the request email).
- [ ] `preview.html` matches what renders on staging.
- [ ] Each chart's "View data as table" opens and shows the expected numbers.
- [ ] Source lines are correct.
- [ ] Refresh job set up if the interval isn't "Manual".

## Spec format

`widget.json` is versioned (`"version": 2`). Panels are one flat list in page order; a panel of type
`dashboard` is a titled group, and other panels name it in `parentId`. Dashboards don't nest. Version
1 files (the whole widget was one dashboard, with `title` as its heading and `filters.timeRange`) load
as version 2 with every panel in one dashboard panel. The renderer normalizes every field to an allowed
value on load, so a hand-edited file can't introduce colors, fonts or chart types outside the
design system. See `src/viz/spec.js` for the schema and `src/viz/validate.js` for the rules.
