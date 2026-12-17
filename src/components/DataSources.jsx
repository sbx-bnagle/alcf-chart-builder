// Data sources: upload / paste / URL / samples, plus the source details the web team needs
// to set up the scheduled snapshot (where the data lives, who owns it, how often to refresh).
import { useState } from "react";
import { jsonPaths, makeDataset, parseCSV, parseJSON, toDate, toNumber } from "../data/parse.js";
import { LIVE_EXAMPLES, SAMPLE_DATASETS, loadSample } from "../data/samples.js";
import { REFRESH, newId } from "../viz/spec.js";
import { Button, Field, IconButton, Modal, Select } from "./ui.jsx";

function parseText(text, format, jsonPath) {
  const f = format === "auto" ? (/^\s*[[{]/.test(text) ? "json" : "csv") : format;
  return { rows: f === "json" ? parseJSON(text, jsonPath) : parseCSV(text), format: f };
}

export default function DataSources({ dashboard, update, onClose }) {
  const datasets = Object.values(dashboard.datasets);
  const [mode, setMode] = useState(datasets.length ? "list" : "add");
  const [editing, setEditing] = useState(null);
  const usage = (id) => dashboard.panels.filter((p) => p.datasetId === id).length;

  const save = (ds) => {
    update((d) => { d.datasets[ds.id] = ds; return d; }, { label: "Update data" });
    setEditing(null);
    setMode("list");
  };
  const remove = (ds) => {
    const n = usage(ds.id);
    if (n && !confirm(`${n} panel(s) use "${ds.name}". Remove it anyway? Those panels will show no data.`)) return;
    update((d) => { delete d.datasets[ds.id]; return d; }, { label: "Remove data" });
  };

  return (
    <Modal title="Data sources" onClose={onClose} size="lg">
      {mode === "list" && !editing ? (
        <>
          <ul className="ds-list">
            {datasets.map((ds) => (
              <li key={ds.id} className="ds-list__item">
                <div>
                  <strong>{ds.name}</strong>
                  <p className="muted">{ds.rows.length.toLocaleString()} rows · {ds.columns.map((c) => c.name).join(", ")}</p>
                  <p className="muted">Source: {ds.source.description || <em className="text-error">not described yet (required)</em>} · Refresh: {REFRESH[ds.source.refresh]} · Used by {usage(ds.id)} panel(s)</p>
                </div>
                <div className="ds-list__actions">
                  <Button size="sm" onClick={() => setEditing(ds)}>Edit details</Button>
                  <IconButton icon="trash" label={`Remove ${ds.name}`} onClick={() => remove(ds)} />
                </div>
              </li>
            ))}
          </ul>
          <Button icon="plus" variant="primary" onClick={() => setMode("add")}>Add data</Button>
        </>
      ) : null}
      {mode === "add" && !editing ? <AddData onParsed={(ds) => setEditing(ds)} onCancel={datasets.length ? () => setMode("list") : null} /> : null}
      {editing ? <DatasetDetails dataset={editing} onSave={save} onBack={() => { setEditing(null); setMode(dashboard.datasets[editing.id] ? "list" : "add"); }} isNew={!dashboard.datasets[editing.id]} /> : null}
    </Modal>
  );
}

function AddData({ onParsed, onCancel }) {
  const [tab, setTab] = useState("upload");
  const [text, setText] = useState("");
  const [name, setName] = useState("");
  const [format, setFormat] = useState("auto");
  const [paths, setPaths] = useState([]);
  const [jsonPath, setJsonPath] = useState("");
  const [url, setUrl] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const build = (rawText, meta) => {
    setError("");
    try {
      const looksJSON = /^\s*[[{]/.test(rawText);
      if ((format === "json" || (format === "auto" && looksJSON)) && !meta.jsonPath) {
        const found = jsonPaths(rawText);
        setPaths(found);
        const parsed = JSON.parse(rawText);
        if (!Array.isArray(parsed) && found.length > 1) { setText(rawText); setError(""); return "choose-path"; }
      }
      const { rows, format: f } = parseText(rawText, format, meta.jsonPath || "");
      if (!rows.length) throw new Error("No rows found.");
      onParsed(makeDataset({ id: newId("ds"), name: meta.name || name || "Dataset", rows, source: { kind: meta.kind, url: meta.url || "", format: f, jsonPath: meta.jsonPath || "", description: meta.description || "" } }));
      return "ok";
    } catch (e) {
      setError(`Could not read that data: ${e.message}`);
      return "error";
    }
  };

  const onFile = async (file) => {
    const t = await file.text();
    setName(file.name.replace(/\.[^.]+$/, ""));
    setText(t);
    build(t, { kind: "upload", name: file.name.replace(/\.[^.]+$/, "") });
  };

  const fetchUrl = async (u = url, path = jsonPath, label, description = "") => {
    setBusy(true);
    setError("");
    try {
      const res = await fetch(u, { mode: "cors", credentials: "omit" });
      if (!res.ok) throw new Error(`The server answered ${res.status}.`);
      const t = await res.text();
      setText(t);
      const r = build(t, { kind: "url", url: u, jsonPath: path, description, name: label || name || new URL(u).pathname.split("/").filter(Boolean).slice(-2).join(" ") });
      if (r === "choose-path") setTab("url");
    } catch (e) {
      setError(e instanceof TypeError
        ? "The browser blocked this request. The data server must allow cross-origin requests (CORS). Download the file and upload it instead; the web team can still set up the scheduled snapshot from the URL."
        : `Could not load that URL: ${e.message}`);
    } finally {
      setBusy(false);
    }
  };

  const tabs = [["upload", "Upload file"], ["paste", "Paste"], ["url", "From URL"], ["sample", "Sample data"]];
  return (
    <div className="add-data">
      <div className="seg-tabs" role="tablist">
        {tabs.map(([id, label]) => <button key={id} type="button" role="tab" aria-selected={tab === id} className={tab === id ? "is-active" : ""} onClick={() => { setTab(id); setError(""); setPaths([]); }}>{label}</button>)}
      </div>

      {tab === "upload" ? (
        <label className="drop" onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); if (e.dataTransfer.files[0]) onFile(e.dataTransfer.files[0]); }}>
          <input type="file" accept=".csv,.tsv,.txt,.json,text/csv,application/json" onChange={(e) => e.target.files[0] && onFile(e.target.files[0])} />
          <strong>Choose a CSV or JSON file</strong>
          <span className="muted">or drop it here. Excel: use File › Save As › CSV. Data stays in this browser until you send the request.</span>
        </label>
      ) : null}

      {tab === "paste" ? (
        <>
          <Field label="Name">{(id) => <input id={id} className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder="For example: Allocations by program, 2026" />}</Field>
          <Field label="Data" hint="Paste rows copied from a spreadsheet (tab-separated), CSV text, or JSON.">{(id) => <textarea id={id} className="input input--mono" rows={8} value={text} onChange={(e) => setText(e.target.value)} />}</Field>
          <div className="row">
            <Select aria-label="Format" value={format} onChange={setFormat} options={[{ value: "auto", label: "Detect format" }, { value: "csv", label: "CSV / spreadsheet" }, { value: "json", label: "JSON" }]} />
            <Button variant="primary" onClick={() => build(text, { kind: "paste", jsonPath })} disabled={!text.trim()}>Read data</Button>
          </div>
        </>
      ) : null}

      {tab === "url" ? (
        <>
          <Field label="URL of a CSV or JSON file" hint="Use a stable public link. The web team's snapshot job will re-read this URL on the schedule you set.">{(id) => <input id={id} className="input" type="url" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://" />}</Field>
          <div className="row">
            <Button variant="primary" onClick={() => fetchUrl()} disabled={!/^https:\/\//.test(url) || busy}>{busy ? "Loading…" : "Load"}</Button>
            <span className="muted">Try:</span>
            {LIVE_EXAMPLES.map((ex) => <button key={ex.url} type="button" className="linkish" onClick={() => { setUrl(ex.url); setJsonPath(ex.jsonPath); setName(ex.label); fetchUrl(ex.url, ex.jsonPath, ex.label, ex.description); }}>{ex.label}</button>)}
          </div>
        </>
      ) : null}

      {paths.length > 1 && (tab === "url" || tab === "upload" || tab === "paste") ? (
        <div className="path-pick">
          <p><strong>This JSON has several lists. Which one holds the rows?</strong></p>
          {paths.map((p) => (
            <button key={p.path} type="button" className="btn btn--secondary btn--sm" onClick={() => { setJsonPath(p.path); build(text, { kind: tab === "url" ? "url" : tab, url, jsonPath: p.path, name: name || p.path }); }}>{p.path} ({p.count})</button>
          ))}
        </div>
      ) : null}

      {tab === "sample" ? (
        <ul className="ds-list">
          {SAMPLE_DATASETS.map((s) => (
            <li key={s.id} className="ds-list__item">
              <div><strong>{s.name}</strong><p className="muted">Simulated values for trying the builder. Not ALCF figures.</p></div>
              <Button size="sm" onClick={() => onParsed({ ...loadSample(s.id), id: newId("ds") })}>Use</Button>
            </li>
          ))}
        </ul>
      ) : null}

      {error ? <p className="form-error" role="alert">{error}</p> : null}
      {onCancel ? <div className="row row--end"><Button onClick={onCancel}>Back to list</Button></div> : null}
    </div>
  );
}

function DatasetDetails({ dataset, onSave, onBack, isNew }) {
  const [ds, setDs] = useState(dataset);
  const setSource = (k, v) => setDs((d) => ({ ...d, source: { ...d.source, [k]: v } }));
  const setType = (name, type) => {
    const convert = (v) => {
      if (type === "number") return toNumber(v);
      if (type === "date") { const d = toDate(v); return d ? d.toISOString() : null; }
      return v == null ? "" : String(v);
    };
    setDs((d) => ({ ...d, columns: d.columns.map((c) => (c.name === name ? { ...c, type } : c)), rows: d.rows.map((r) => ({ ...r, [name]: convert(r[name]) })) }));
  };
  const ok = ds.name.trim() && ds.source.description.trim();
  return (
    <div className="ds-details">
      <p className="muted">{ds.rows.length.toLocaleString()} rows read{ds.truncated ? " (only the first 5,000 are kept; summarize larger data first)" : ""}. Check the column types, then describe the source.</p>
      <div className="peek__wrap">
        <table className="peek__table">
          <thead>
            <tr>{ds.columns.map((c) => (
              <th key={c.name} scope="col">
                {c.name}
                <select aria-label={`Type of ${c.name}`} className="peek__type-select" value={c.type} onChange={(e) => setType(c.name, e.target.value)}>
                  <option value="string">text</option><option value="number">number</option><option value="date">date</option>
                </select>
              </th>
            ))}</tr>
          </thead>
          <tbody>{ds.rows.slice(0, 6).map((r, i) => <tr key={i}>{ds.columns.map((c) => <td key={c.name}>{c.type === "date" && r[c.name] ? String(r[c.name]).slice(0, 10) : String(r[c.name] ?? "")}</td>)}</tr>)}</tbody>
        </table>
      </div>
      <div className="grid-2">
        <Field label="Dataset name">{(id) => <input id={id} className="input" value={ds.name} maxLength={80} onChange={(e) => setDs({ ...ds, name: e.target.value })} />}</Field>
        <Field label="Data owner" hint="Person or group who can answer questions about the numbers.">{(id) => <input id={id} className="input" value={ds.source.owner} onChange={(e) => setSource("owner", e.target.value)} />}</Field>
      </div>
      <Field label="Source line (required)" hint='Printed under every chart: "Source: ___. Updated <date>."'>{(id) => <input id={id} className="input" value={ds.source.description} maxLength={160} onChange={(e) => setSource("description", e.target.value)} placeholder="For example: ALCF Operations, PBS job accounting" />}</Field>
      <div className="grid-2">
        <Field label="Refresh the snapshot" hint="How often the web team's scheduled job should re-read the data.">{(id) => <Select id={id} value={ds.source.refresh} onChange={(v) => setSource("refresh", v)} options={Object.entries(REFRESH).map(([value, label]) => ({ value, label }))} />}</Field>
        <Field label="Where the live data is" hint="URL, file share path, or system name for the snapshot job.">{(id) => <input id={id} className="input" value={ds.source.url} onChange={(e) => setSource("url", e.target.value)} placeholder="https://… or \\share\…" />}</Field>
      </div>
      <Field label="Notes for the web team (optional)">{(id) => <textarea id={id} className="input" rows={2} value={ds.source.notes || ""} onChange={(e) => setSource("notes", e.target.value)} placeholder="Access needed, filters to apply, known gaps…" />}</Field>
      <div className="row row--end">
        <Button onClick={onBack}>{isNew ? "Back" : "Cancel"}</Button>
        <Button variant="primary" onClick={() => onSave({ ...ds, name: ds.name.trim() })} disabled={!ok}>{isNew ? "Add dataset" : "Save"}</Button>
      </div>
    </div>
  );
}
