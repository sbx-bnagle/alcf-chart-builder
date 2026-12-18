import { useRef, useState } from "react";
import { isGroup, newId, normalizeDashboard } from "../viz/spec.js";
import { toCSV } from "../data/parse.js";
import { zip } from "../handoff/zip.js";
import { fromGrafana, isGrafanaDashboard, toGrafana } from "../handoff/grafana.js";
import { Button, Icon, Modal, download, slug } from "./ui.jsx";

// A file exported by this tool: a spec with panels and its data.
export function isWidgetSpec(obj) {
  return obj && typeof obj === "object" && !Array.isArray(obj) && Array.isArray(obj.panels) && obj.datasets && typeof obj.datasets === "object"
    && obj.panels.every((p) => p && typeof p === "object" && typeof p.type === "string");
}

// Import and export: this tool's own file, Grafana dashboard JSON, and the data as CSV.
export default function ShareDialog({ dashboard, store, onOpenData, onClose }) {
  const fileRef = useRef(null);
  const [result, setResult] = useState(null); // { ok, text, notes }
  const base = slug(dashboard.title) || "chart";
  const hasCharts = dashboard.panels.some((p) => !isGroup(p) && p.type !== "text");
  const datasets = Object.values(dashboard.datasets);
  const grafana = hasCharts ? toGrafana(dashboard) : null;

  const exportSpec = () => download(`${base}.widget.json`, JSON.stringify(dashboard, null, 2), "application/json");
  const exportGrafana = () => download(`${base}.grafana.json`, JSON.stringify(grafana.json, null, 2), "application/json");
  const exportCSV = () => {
    const files = datasets.map((ds) => ({ name: `${slug(ds.name) || ds.id}.csv`, content: toCSV(ds.columns, ds.rows) }));
    if (files.length === 1) download(files[0].name, files[0].content, "text/csv");
    else download(`${base}-data.zip`, new Blob([zip(files)], { type: "application/zip" }));
  };
  const importFile = async (file) => {
    try {
      const obj = JSON.parse(await file.text());
      if (isWidgetSpec(obj)) {
        const d = { ...normalizeDashboard(obj), id: newId("d") };
        store.newDraft(d);
        setResult({ ok: true, text: `Opened "${d.title}" as a new draft.` });
      } else if (isGrafanaDashboard(obj)) {
        const { dashboard: d, notes } = fromGrafana(obj);
        store.newDraft(d);
        const n = d.panels.filter((p) => !isGroup(p)).length;
        setResult({ ok: true, text: `Opened the Grafana dashboard "${d.title}" as a new draft, with ${n} panel${n === 1 ? "" : "s"}.`, notes });
      } else {
        setResult({ ok: false, text: "That file is neither a Chart Builder file nor a Grafana dashboard. To chart a data file (CSV or JSON rows), add it in Data sources.", data: true });
      }
    } catch (e) {
      setResult({ ok: false, text: `Could not import that file: ${e instanceof SyntaxError ? "it is not valid JSON." : e.message}` });
    }
  };

  return (
    <Modal title="Import and export" onClose={onClose} size="lg">
      <div className="share">
        <section className="share__col" aria-labelledby="share-export">
          <h3 id="share-export" className="share__h">Export</h3>
          <ul className="share__list">
            <li>
              <div><strong>Chart Builder file</strong> <code>.widget.json</code>
                <p className="muted">Everything in this draft, data included. Keep a copy, send it to a colleague, or open it on another computer.</p></div>
              <Button icon="download" onClick={exportSpec}>Download</Button>
            </li>
            <li>
              <div><strong>Grafana dashboard</strong> <code>.json</code>
                <p className="muted">Each chart as the nearest Grafana panel, with the numbers it shows; dashboards become rows. In Grafana: Dashboards › New › Import, then pick a TestData data source.</p>
                {grafana?.notes.length ? <ul className="share__notes">{grafana.notes.map((n) => <li key={n}>{n}</li>)}</ul> : null}
                {!hasCharts ? <p className="muted">Add a chart first.</p> : null}</div>
              <Button icon="download" onClick={exportGrafana} disabled={!hasCharts}>Download</Button>
            </li>
            <li>
              <div><strong>Data</strong> <code>.csv</code>
                <p className="muted">{datasets.length > 1 ? `All ${datasets.length} data sources, one CSV each, in a zip file.` : "The data source as a CSV file."} Opens in Excel, Google Sheets, Grafana and most other tools.</p></div>
              <Button icon="download" onClick={exportCSV} disabled={!datasets.length}>Download</Button>
            </li>
          </ul>
        </section>
        <section className="share__col" aria-labelledby="share-import">
          <h3 id="share-import" className="share__h">Import</h3>
          <p>A Chart Builder file (<code>.widget.json</code>) or a Grafana dashboard JSON file (in Grafana: Share › Export › Save to file). It opens as a new draft; this one stays in Drafts.</p>
          <p className="muted">Grafana panels bring their numbers when they use TestData CSV content. Panels that query a live data source come in without data: add it in Data sources and pick it in each panel.</p>
          <Button icon="upload" variant="primary" onClick={() => fileRef.current?.click()}>Choose file…</Button>
          <input ref={fileRef} type="file" accept=".json,application/json" hidden onChange={(e) => { if (e.target.files[0]) importFile(e.target.files[0]); e.target.value = ""; }} />
          {result ? (
            <div className={`share__result${result.ok ? "" : " share__result--error"}`} role="status">
              <Icon name={result.ok ? "check" : "alert"} />
              <div>
                <p>{result.text}</p>
                {result.notes?.length ? <ul className="share__notes">{result.notes.map((n) => <li key={n}>{n}</li>)}</ul> : null}
                {result.data ? <Button size="sm" icon="data" onClick={onOpenData}>Open Data sources</Button> : null}
              </div>
            </div>
          ) : null}
        </section>
      </div>
    </Modal>
  );
}
