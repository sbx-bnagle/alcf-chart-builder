# ALCF Chart Builder

The ALCF Chart Builder is a static web application for building, previewing and requesting branded charts and dashboards for alcf.anl.gov. A request produces a JSON widget specification that the site's Drupal theme renders with the `alcf-viz` library, so no per-chart code is written or deployed.

The application has no backend. It runs entirely in the browser: data parsing, chart rendering, draft storage and package assembly all happen on the client. Apart from loading its own files and the site's Adobe Fonts kit, it makes network requests only to a data URL you provide and, if you use the assistant, to the Claude API.

> [!NOTE]
> The Chart Builder is a prototype. Sign-in is a placeholder, and drafts are stored only in the browser that created them. See [Known Issues](#known-issues) before relying on it for production requests.

## Overview

| Item | Value |
|---|---|
| Location | <https://sbx-bnagle.github.io/alcf-chart-builder/> |
| Source | <https://github.com/sbx-bnagle/alcf-chart-builder> |
| Hosting | GitHub Pages, static files only |
| Backend | None |
| Draft storage | Browser `localStorage`, per origin |
| Output | `widget.json` (spec version 2), `preview.html`, CSV data snapshots, `README.md` |
| Handoff | Email to the ALCF communications lead and the Sandbox Studio developer |
| Rendering | `src/viz/render.js`, a framework-free renderer; ECharts 6 (SVG renderer) draws line, area, column and bar charts |

A request moves through four stages:

1. **Data.** Add one or more data sources and record where the data comes from, who owns it and how often it changes.
2. **Build.** Add chart and text panels with Grafana-style controls or with the assistant. Group panels into dashboards.
3. **Preview.** Check the widget at the site's column width and background color, at phone, tablet, laptop and wide viewport widths.
4. **Approve and send.** Run the design check and email the request package. The communications lead approves release; the developer places the widget in Drupal.

## Getting Started

### Signing In

Open the application URL and sign in with the placeholder credentials defined in `src/config.js` (`demoLogin`).

> [!WARNING]
> The sign-in form is not access control. The credentials ship in the page's JavaScript and can be read by anyone. It will be replaced by Argonne single sign-on.

The signed-in username is kept in `sessionStorage` under `alcf-viz-builder:auth`. It is cleared when you select **Sign out** or close the tab.

### Browser Requirements

Use a current desktop release of Chrome, Edge, Firefox or Safari. The interface relies on CSS container queries, `structuredClone` and `localStorage`. Private or incognito windows work, but their storage is usually deleted when the window closes, which deletes your drafts.

### Your First Chart

1. Select **Add › Data**, then upload, paste or link a CSV or JSON file, or select **Use** on a sample dataset.
2. Fill in the **Source line**. It is printed under every chart that uses the dataset.
3. Select **Add › Chart**. The panel editor opens.
4. On the **Query** tab, choose the dataset, the category or date field, and one or more value fields.
5. Choose a chart type, write a title and a description (alt text), and select **Apply**.
6. Set **Background**, **Columns** and **Viewport** in the display options under the toolbar to check the result as it will appear on the page.

## Concepts

| Term | Description |
|---|---|
| Draft | One widget under construction: its title, display settings, panels and data. Stored in the browser. |
| Data source | A table of rows with typed columns and source metadata. Embedded in the draft as a snapshot. |
| Panel | One item on the page grid: a chart, stat, meter, table or text block. |
| Dashboard | A panel type that groups other panels under a heading with a shared time range. Dashboards do not nest. |
| Widget | Everything one draft places on a page. One `widget.json` file. |
| Columns | The widget's width on the site's 6-column grid: 6/6, 4/6, 3/6 or 2/6. |
| Background | The page band behind the widget: White, Gray, Blue, Dark blue or Black. |
| Design check | The validator that enforces the ALCF design system on every panel, `src/viz/validate.js`. |
| Package | The files sent for review: widget spec, static preview, data snapshots and a README. |

## Data Sources

### Supported Formats

| Method | Formats | Notes |
|---|---|---|
| Upload | `.csv`, `.tsv`, `.txt`, `.json` | Drag a file onto the dialog or choose one. From Excel, use **File › Save As › CSV**. |
| Paste | Tab-separated rows copied from a spreadsheet, CSV text, or JSON | The delimiter is detected automatically. |
| URL | CSV or JSON over HTTPS | Fetched from the browser with `mode: "cors"` and no credentials. |

For JSON input with more than one array, the dialog asks which array holds the rows and records the choice as the dataset's JSON path.

> [!NOTE]
> A URL is fetched by your browser, not by a server. The data server must send CORS headers that allow the Chart Builder's origin. If the request is blocked, download the file and upload it instead. The URL is still recorded so the web team can schedule snapshots from it.

### Column Types

Column types are inferred from the first 500 rows and can be changed in **Edit details**.

| Type | Detected when every non-empty value is | Stored as |
|---|---|---|
| `number` | A number, optionally with `$`, `%`, `,`, `+` or accounting parentheses for negatives | JavaScript number |
| `date` | ISO 8601 (`2026-01`, `2026-01-15`, with optional time), `M/D/YYYY`, `Mon YYYY`, or a four-digit year in a column whose name contains year, date, time, month or day | ISO 8601 string |
| `string` | Anything else | String |

### Source Metadata

| Field | Required | Purpose |
|---|---|---|
| Dataset name | Yes | Shown in pickers and used for CSV file names in the package. |
| Source line | Yes | Printed under every chart: "Source: ___. Updated <date>." |
| Data owner | No | Person or group who can answer questions about the numbers. |
| Refresh | No | Manual, hourly, daily, weekly, monthly or quarterly. Tells the web team how often to update the snapshot. |
| Where the live data is | No | URL, file share path or system name for the snapshot job. |
| Notes for the web team | No | Access requirements, filters, known gaps. |

### Limits

| Limit | Value |
|---|---|
| Rows kept per dataset | 5,000 (larger inputs are truncated; summarize first) |
| Panels per draft | 12, plus up to 6 dashboards |
| Series in one categorical chart | 8 (smaller series are combined into "Other") |
| Parts in a part-to-whole bar | 6 (smallest parts are combined into "Other") |
| Title / subtitle / eyebrow | 70 / 120 / 40 characters |
| Description (alt text) | 400 characters |
| Text panel body | 1,200 characters |

## Panels

### Chart Types

| Type | Nearest Grafana panel | Use |
|---|---|---|
| Stat | Stat | One headline number, optionally with change since the previous period and a trend line. |
| Meter | Gauge / Bar gauge | One value against a limit or capacity. |
| Line | Time series | Trend over time for one to eight series. |
| Area | Time series (fill) | Trend over time for a single series. |
| Column | Bar chart (vertical) | Compare amounts across a few categories or time periods. |
| Bar | Bar chart (horizontal) | Rank or compare categories, especially with long names. |
| Stacked column | Bar chart (stacked) | How a total splits into parts, across time periods. |
| Stacked bar | Bar chart (horizontal, stacked) | How several totals split into parts, with long category names. |
| Part-to-whole bar | Pie chart | How one whole splits into at most six parts. Replaces pie and donut charts. |
| Table | Table | Exact values, many categories, or more than eight series. |
| Text | Text | An optional heading and a short paragraph. No data. |
| Dashboard | Row | A titled group of panels with a shared time range. |

### Panel Editor

Select **Edit** on a panel to open the editor. The live preview is at the top, query settings below it, and panel options at the right. Changes apply to the draft only when you select **Apply**; **Discard** drops them.

The **Query** tab sets the dataset, the category or date field (`encoding.x`), the value fields (`encoding.y`), an optional series split, how rows are combined (sum, average, minimum, maximum, count, latest value, or no combining), sort order, a row limit, the time range and up to six filters.

The options panel sets the text (eyebrow, title, subtitle, description), the width within the widget or dashboard, color use, number format, reference line, and status thresholds for stats and meters.

### Color

Colors cannot be chosen by hand. A panel chooses how color is used, and the palette in `tokens/tokens.json` supplies the values:

| Color use | Behavior |
|---|---|
| Automatic | One color for one series; the fixed categorical order for several. |
| Emphasis | One category or series highlighted, the rest gray. |
| Sequential | Light-to-dark blue for ordered categories such as tiers or stages. |
| Status | Good, warning, serious or critical by threshold. Stat and meter only. |

## Dashboards

A dashboard is a panel of type `dashboard` that holds other panels under a heading with the site's section rule. Its time range is the default for every dated chart inside it, and readers can change it on the page.

- Add one with **Add › Dashboard**, or drag a chart onto the middle of another chart.
- Drag panels into or out of a dashboard on the page, or set **Dashboard** in the panel editor.
- A dashboard cannot contain another dashboard.
- A panel's width is measured within its dashboard; a dashboard's width is measured within the widget.

## Display Options

The display options sit under the toolbar and change the preview only, except where noted.

| Option | Values | Stored in the draft |
|---|---|---|
| Background | White `#ffffff`, Gray `#edf1f5`, Blue `#0061af`, Dark blue `#1d1651`, Black `#080812` | Yes (`surface`) |
| Columns | 6/6, 4/6, 3/6, 2/6 of the site grid | Yes (`layout`) |
| Viewport | Fit, Phone (375 px), Tablet (768 px), Laptop (1280 px), Wide (1600 px) | No |

On Gray and Blue backgrounds each chart sits on a white card, because the categorical colors lack contrast against those backgrounds.

## Design Check

Every panel passes through `src/viz/validate.js`, whether it was built by hand, returned by the assistant or imported from a file. The check reports three levels:

| Level | Meaning | Effect on sending |
|---|---|---|
| Error | Required information is missing or invalid, for example no title, no alt text or no dataset. | Blocks the package. |
| Fixed | A setting outside the design system was corrected automatically, for example title case changed to sentence case. | None. |
| Warning | A design concern, for example too many bars, mixed scales or a meter over its maximum. | None. |

Panel issues show on each panel. Draft-level issues are listed under the check button in the toolbar.

## Undo and Redo

| Action | macOS | Windows and Linux |
|---|---|---|
| Undo | `Cmd+Z` | `Ctrl+Z` |
| Redo | `Shift+Cmd+Z` | `Ctrl+Y` or `Shift+Ctrl+Z` |

The shortcuts apply to the history of whatever is in front:

- **On the page**, they step through changes to the draft: adding, moving, removing or editing panels, data changes, background, columns, renaming, and assistant changes. The page keeps the last 60 steps.
- **In the panel editor and the dashboard dialog**, they step through changes made since the dialog opened. Applying the dialog adds one step to the page history.
- **In a text field**, the browser undoes your typing first. Once the field is back to its value when it got focus, the next press undoes the change before it. A run of typing in one field counts as one step.
- Other dialogs (data sources, approve and send, drafts, import and export) leave the shortcuts to the browser.

Undo history is held in memory. It is not saved with the draft, and it is cleared when you reload the page or switch drafts.

## Draft Storage

Drafts are stored in the browser's `localStorage`, under one key, for the origin the application was loaded from. Nothing is written to a server.

| Key | Storage | Contents | Lifetime |
|---|---|---|---|
| `alcf-viz-builder:v1` | `localStorage` | All drafts, the open draft's id, and preferences | Until deleted |
| `alcf-viz-builder:auth` | `sessionStorage` | Signed-in username | Until sign-out or the tab closes |

The value of `alcf-viz-builder:v1` is a JSON object:

```json
{
  "drafts": {
    "<draft id>": {
      "dashboard": { "version": 2, "id": "<draft id>", "title": "…", "surface": "light", "layout": "full", "panels": [], "datasets": {} },
      "status": "draft",
      "updatedAt": "2026-12-18T15:04:05.000Z",
      "submittedAt": "2026-12-18T16:00:00.000Z"
    }
  },
  "currentId": "<draft id>",
  "prefs": {
    "apiKey": "<Anthropic API key, if entered>",
    "aiModel": "claude-opus-5-5",
    "aiEffort": "low",
    "contacts": [],
    "requester": { "name": "", "email": "" }
  }
}
```

- `status` is `draft`, `submitted` (package created) or `edited` (changed after submission).
- Data sources are stored inside each draft (`dashboard.datasets`), rows included.
- The store is written 300 ms after the last change.

### Scope

`localStorage` is separated by origin (scheme, host and port), so each address has its own drafts:

- Drafts made at `http://localhost:5173` do not appear at `https://sbx-bnagle.github.io`, and the reverse.
- Another browser, another browser profile or another computer starts with no drafts.
- Clearing site data for the origin deletes every draft and the stored API key.

> [!WARNING]
> On GitHub Pages, every project site under the same account shares the origin `https://sbx-bnagle.github.io`. Any page published there can read this application's `localStorage`, including drafts and an API key entered in the assistant. Host the application on its own origin before entering keys or unpublished data in a shared deployment.

### Capacity

Browsers allow up to 5 MiB of `localStorage` per origin. Datasets account for most of the space. When the quota is reached, the application shows "This browser's storage is full" and recent changes are not saved. Remove unused datasets or drafts, or export drafts to files and delete them.

### Inspecting and Backing Up

To view the stored drafts, open the browser's developer tools (**Application › Local storage** in Chrome and Edge, **Storage › Local Storage** in Firefox and Safari), or run the following in the console on the application's page:

```js
JSON.parse(localStorage.getItem("alcf-viz-builder:v1"))
```

To keep a copy outside the browser, or to move a draft to another computer, use **Import and export › Chart Builder file**. The `.widget.json` file contains the full draft, data included, and opens as a new draft when imported.

To delete every draft and preference for the origin:

```js
localStorage.removeItem("alcf-viz-builder:v1")
```

> [!CAUTION]
> This cannot be undone. Export any draft you want to keep first.

## Import and Export

**Import and export** (the arrows button in the toolbar) reads and writes three formats. `<title>` is the draft title in lowercase with hyphens.

| Format | File | Export | Import |
|---|---|---|---|
| Chart Builder file | `<title>.widget.json` | The full draft, data included | Opens as a new draft |
| Grafana dashboard | `<title>.grafana.json` | Grafana dashboard JSON with a TestData data source | Opens as a new draft |
| CSV data | `<dataset>.csv`, or a `.zip` for several | One CSV per data source | Use **Add › Data** |

### Grafana

Export maps each panel to the nearest Grafana panel type and embeds the numbers the chart shows (after filters and aggregation) as CSV content in a TestData query, so the dashboard opens in any Grafana instance with the TestData data source and no access to the original data. Dashboards become rows. Grafana's 24-column grid widths are scaled from the widget's columns. To load the file in Grafana, use **Dashboards › New › Import**.

| Chart Builder | Grafana panel type |
|---|---|
| Line, Area | `timeseries` |
| Column, Bar, Stacked column, Stacked bar | `barchart` |
| Stat | `stat` |
| Meter | `bargauge` |
| Part-to-whole bar | `piechart` |
| Table | `table` |
| Text | `text` |
| Dashboard | `row` |

Import reverses the mapping. Panels with TestData CSV content bring their data. Panels that query a live data source arrive without data: add the data in **Data sources** and select it in the panel editor. Eyebrows, subtitles, the chart palette and reference lines exist only in Chart Builder files.

## Assistant

The assistant builds and edits panels from plain-language requests. It runs in the browser with your own Anthropic API key and calls the Claude API directly through the `@anthropic-ai/sdk` client.

| Setting | Values |
|---|---|
| Model | Claude Opus 5.5 (default), Claude Sonnet 5.5, Claude Haiku 5.5 |
| Effort | Fast (low, default), Balanced (medium), Thorough (high) |

Each request sends the following to the Claude API:

- Your message and the earlier turns of the conversation.
- The draft's title, background, columns and panel settings.
- For each data source: its name, row count, source line, column names and types, value ranges or distinct values per column, and the first five rows.

The model answers in a JSON schema whose visual fields are enumerations (chart type, width, color use), so it cannot specify colors, fonts or sizes. Every panel it returns passes the same design check as a hand-built panel. Each change is listed in the conversation, and the most recent one has an **Undo** button. `Cmd+Z` undoes an assistant change like any other step.

> [!WARNING]
> The API key is stored in `localStorage` with the drafts and sent only to the Claude API. Do not enter a key on a shared computer or on a deployment whose origin is shared with other sites. For wider use, route requests through a proxy that holds one key and enforces single sign-on.

## Approve and Send

**Approve** runs the design check and assembles the request package. Errors must be resolved before the package can be created.

| File | Contents |
|---|---|
| `widget.json` | The widget spec, with only the data sources its panels use |
| `preview.html` | A static snapshot at the placement column's width and background, for reviewers to open in any browser |
| `data/<dataset>.csv` | One CSV snapshot per data source used |
| `README.md` | Placement, data sources, refresh schedule and instructions for the web team |

The dialog offers three ways to deliver it. None of them sends email from the application. In the file names below, `<title>` is the draft title in lowercase with hyphens.

| Option | Result |
|---|---|
| Create email with attachments | Downloads `<title>-request.eml`, an unsent RFC 5322 MIME message with the package attached. Outlook opens it as a new draft; in Apple Mail use **Message › Send Again**; in Thunderbird use **Edit as New**. |
| Open mail app | Opens a `mailto:` message to the recipients and downloads `<title>-request.zip` to attach by hand. |
| Download package only | Downloads `<title>-request.zip`. |

Recipients default to the contacts in `src/config.js` (`contacts`). You can edit them and add recipients, up to `maxRecipients` (8) in all. Your edits are kept in this browser.

## Widget Spec Format

`widget.json` is a versioned JSON document (`"version": 2`). The renderer normalizes every field to an allowed value on load, so a hand-edited file cannot introduce colors, fonts or chart types outside the design system. The authoritative definitions are `normalizeDashboard` and `normalizePanel` in `src/viz/spec.js`.

| Field | Type | Description |
|---|---|---|
| `version` | number | Spec version, currently `2`. Version 1 files load as version 2. |
| `id` | string | Draft id. |
| `title` | string | Draft title, up to 90 characters. |
| `surface` | string | Background: `light`, `subtle`, `blue`, `navy` or `dark`. |
| `layout` | string | Columns: `full` (6/6), `main` (4/6), `half` (3/6) or `side` (2/6). |
| `panels` | array | All panels in page order, as one flat list. |
| `datasets` | object | Data sources keyed by id: `name`, `columns`, `rows`, `source`, `fetchedAt`. |

Each panel has a `type`, a `width` in site columns, text fields (`eyebrow`, `title`, `subtitle`, `body`, `description`), and, for charts, `datasetId`, `encoding` (`x`, `y`, `series`), `transform` (`filters`, `aggregate`, `sort`, `limit`, `timeRange`), `color`, `format` and `options`. A panel inside a dashboard names the dashboard's id in `parentId`.

## Embedding in Drupal

The site renders `widget.json` with one JavaScript library (`public/embed/alcf-viz.js` and `alcf-viz.css`) and one paragraph type. Setup, column classes, scheduled snapshot refresh and the review checklist are in [Drupal integration](drupal-integration.md).

## Development

### Building from Source

Node.js 22 or later and npm are required.

```bash
git clone https://github.com/sbx-bnagle/alcf-chart-builder.git
cd alcf-chart-builder
npm install
npm run dev
```

The development server listens on <http://localhost:5173>.

| Command | Action |
|---|---|
| `npm run dev` | Generate design tokens, build the embed library, start the Vite development server |
| `npm test` | Run the unit tests (`node --test 'tests/*.test.js'`) |
| `npm run build` | Generate tokens, build the embed library, build the application into `dist/` |
| `npm run preview` | Serve `dist/` locally |
| `npm run tokens` | Regenerate `src/design-system/tokens.css` and `tokens.js` from `tokens/tokens.json` |

### Deployment

`.github/workflows/pages.yml` runs the tests, builds the application and publishes `dist/` to GitHub Pages on every push to `main`. In the repository settings, set **Pages › Source** to **GitHub Actions**. `vite.config.js` uses `base: "./"`, so the build works under any path.

### Configuration

Edit `src/config.js` before deploying.

| Key | Description |
|---|---|
| `appName` | Name in the top bar and page title. |
| `contacts` | Default recipients (role, name, email). The file ships in the page, so these addresses are public. |
| `maxRecipients` | Most recipients a request can have. |
| `subjectPrefix` | Prefix for the email subject. |
| `fontKitUrl` | Adobe Fonts kit used for previews. Confirm its license covers the hosting domain. |
| `ai.defaultModel`, `ai.models`, `ai.defaultEffort` | Assistant model list and defaults. |
| `demoLogin` | Placeholder credentials, to be replaced by single sign-on. |

The source layout is described in the [README](../README.md#layout).

## Known Issues

### Sign-in Is a Placeholder

The credentials are readable in the page source. Do not treat a deployment as restricted to ALCF staff until single sign-on is in place.

### Drafts Are Not Shared Between Browsers

Drafts exist only in the browser that created them. To move one, export a Chart Builder file and import it on the other browser. See [Draft Storage](#draft-storage).

### Storage Full

Large datasets can exhaust the 5 MiB `localStorage` quota. Summarize data before adding it, remove unused datasets, or export and delete old drafts.

### URL Data Blocked by the Browser

The data server does not allow cross-origin requests. Download the file and upload it. The recorded URL can still be used for scheduled snapshots.

### Fonts Differ from the Live Site

Previews use the site's Adobe Fonts kit. If Proxima Nova does not load, previews fall back to a system sans-serif and spacing differs slightly from alcf.anl.gov.

## Future Improvements

The following improvements are possible in later versions. None is scheduled. Several depend on a small backend service, which the current version does not have.

| Improvement | Addresses | Needs a backend |
|---|---|---|
| [ALCF single sign-on](#alcf-single-sign-on) | Placeholder sign-in | Yes |
| [Dedicated AI assistant](#dedicated-ai-assistant) | Per-user API keys in the browser | Yes |
| [Live data streams](#live-data-streams) | Data embedded as snapshots | Yes, or a public data API |
| [Storage for drafts](#storage-for-drafts) | Drafts limited to one browser | Yes |
| [Refined approval workflow](#refined-approval-workflow) | Email-only handoff | Yes |
| [Additional chart types](#additional-chart-types) | Twelve panel types | No |

### ALCF Single Sign-On

Replace the placeholder sign-in with ALCF single sign-on so that only authorized staff can open the builder.

- Requests carry a verified name and email, instead of the requester typing them in the **Approve** dialog.
- Sign-in becomes the basis for the other server-side improvements: an assistant that uses one ALCF key, stored drafts and a tracked approval workflow.
- Moving the application off the shared GitHub Pages origin at the same time removes the shared-storage risk described in [Scope](#scope).

### Dedicated AI Assistant

Route assistant requests through an ALCF-operated service instead of calling the Claude API from the browser with each requester's own key.

- Requesters no longer need an Anthropic API key, and no key is stored in the browser.
- One service key, usage limits and logging are managed centrally behind single sign-on.
- The service can add ALCF context the browser cannot hold, such as approved terminology, past published charts and the full design-system rules.
- A model served on ALCF infrastructure, such as the ALCF Inference Endpoints, is an alternative to the Claude API where data must stay at the facility.

### Live Data Streams

Today each dataset is embedded in `widget.json` as a snapshot of at most 5,000 rows, refreshed by a scheduled job that re-reads `source.snapshotUrl` (see [Drupal integration](drupal-integration.md)). Live streams would let a panel read its data from a source at view time.

- Connect panels to facility sources such as system status, PBS job accounting or existing Grafana data sources.
- Apply the panel's filters, aggregation and time range to fresh data on each page view, with caching so that page traffic does not load the source system.
- Show the time of the last successful update in the source line, and fall back to the most recent snapshot when the source is unavailable.
- Add a data review step, so that a live source is cleared for public release once rather than for each snapshot.

### Storage for Drafts

Store drafts on a server, tied to the signed-in user, instead of in the browser's `localStorage`.

- Open the same draft from any browser or computer, without exporting and importing files.
- Share a draft with colleagues for comment or co-editing before it is submitted.
- Keep a version history for each draft, beyond the in-memory undo history.
- Remove the 5 MiB per-origin quota on drafts and datasets.

### Refined Approval Workflow

Replace the email handoff with a tracked request inside the application.

- Each request has a status: submitted, in review, changes requested, approved, published.
- Reviewers comment on specific panels and approve in the tool. The approval, the reviewer and the time are recorded.
- Requesters are notified when a status changes, and can resubmit a revised draft against the same request.
- On approval, the widget can be created as a draft paragraph in a Drupal staging environment, so the developer only reviews placement and publishes.
- Published widgets link back to their request, so a later change starts from the published version.

### Additional Chart Types

Add chart types for data the current twelve panel types do not show well. Each new type needs design-system rules in `src/viz/validate.js`, an entry in the assistant's schema and a Grafana mapping.

| Candidate | Use |
|---|---|
| Scatter and bubble | Correlation between two measures, for example job size against runtime. The series limit for these types (3) is already defined in `src/viz/spec.js`. |
| Heatmap | Values across two dimensions, for example utilization by hour and day of the week. |
| Histogram | Distribution of one measure, for example job durations. |
| Small multiples | One small chart per system or program, on a shared scale. |
| Map | Values by location, for example user institutions or collaborations. |
| Timeline | Periods and milestones, for example allocation cycles or system lifetimes. |

## Getting Help

For questions about a request, contact the ALCF communications lead. For problems with the application or the Drupal integration, contact the Sandbox Studio developer, or open an issue in the [repository](https://github.com/sbx-bnagle/alcf-chart-builder/issues). Both contacts are listed in the **Approve** dialog.
