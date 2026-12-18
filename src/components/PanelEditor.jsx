// Grafana-style panel editor: live preview on top, query settings below, panel options at right.
import { useMemo, useRef, useState } from "react";
import { AGGREGATES, CHART_TYPES, COLOR_SCHEMES, FILTER_OPS, LIMITS, NUMBER_UNITS, SORTS, STATUSES, TIME_RANGES, VALUE_LABELS, containerCols, effectiveWidth, isGroup, widthsWithin } from "../viz/spec.js";
import { validatePanel } from "../viz/validate.js";
import { suggestTypes } from "../viz/suggest.js";
import PanelView from "./PanelView.jsx";
import { editKey, useUndoKeys, useUndoable } from "./useUndoKeys.js";
import { Button, Field, Icon, IconButton, IssueList, Select } from "./ui.jsx";

const TYPE_ICONS = {
  stat: "M4 18V6M8 18V10M4 18h16M13 8h7M13 12h5",
  meter: "M3 14h18M3 14a2 2 0 010-4h12a2 2 0 010 4",
  line: "M3 17l5-6 4 3 8-9",
  area: "M3 17l5-6 4 3 8-9v12H3z",
  column: "M5 20V10M10 20V4M15 20v-7M20 20v-4",
  bar: "M4 5h12M4 10h16M4 15h8M4 20h5",
  "stacked-column": "M6 20V8M6 14h0M12 20V4M18 20v-9",
  "stacked-bar": "M4 6h16M4 12h11M4 18h7",
  segmented: "M3 10h7v4H3zM12 10h5v4h-5zM19 10h2v4h-2z",
  table: "M4 5h16v14H4zM4 10h16M4 15h16M10 5v14",
  text: "M5 6h14M12 6v13M9 19h6",
};
// Rendered width of a panel spanning w site columns on a 1280px-wide page (184px columns, 24px
// gutters), for the editor preview.
const previewWidth = (w) => 184 * w + 24 * (w - 1);

export default function PanelEditor({ dashboard, panelId, onSave, onCancel, onOpenData }) {
  const original = dashboard.panels.find((p) => p.id === panelId);
  // Cmd/Ctrl+Z steps back through changes made here since the editor opened.
  const [draft, setDraft, history] = useUndoable(() => structuredClone(original));
  const editorRef = useRef(null);
  useUndoKeys(editorRef, history);
  const [tab, setTab] = useState("query");
  const datasets = Object.values(dashboard.datasets);
  const dataset = dashboard.datasets[draft.datasetId];
  const { panel, issues, ok } = useMemo(() => validatePanel(draft, dataset, dashboard), [draft, dataset, dashboard]);
  const suggestions = useMemo(() => suggestTypes(dataset, draft.encoding), [dataset, draft.encoding]);
  const def = CHART_TYPES[draft.type];
  const isText = draft.type === "text";
  const areaCols = containerCols(dashboard, panel);
  const widthOptions = widthsWithin(areaCols);
  const shownWidth = effectiveWidth(dashboard, panel);
  const groups = dashboard.panels.filter(isGroup);
  const parent = groups.find((g) => g.id === panel.parentId);

  const set = (path, value) => setDraft((d) => {
    const next = structuredClone(d);
    const keys = path.split(".");
    let o = next;
    for (const k of keys.slice(0, -1)) o = o[k];
    o[keys.at(-1)] = value;
    return next;
  }, editKey(path));

  const cols = dataset?.columns || [];
  const fieldOpts = (types, blank) => [...(blank ? [{ value: "", label: blank }] : []), ...cols.filter((c) => !types || types.includes(c.type)).map((c) => ({ value: c.name, label: `${c.name} (${c.type})` }))];
  const numeric = cols.filter((c) => c.type === "number");
  const toggleY = (name) => set("encoding.y", draft.encoding.y.includes(name) ? draft.encoding.y.filter((n) => n !== name) : def.fields.y === "one" ? [name] : [...draft.encoding.y, name]);
  const seriesValues = useMemo(() => {
    const f = draft.encoding.series || (draft.encoding.y.length > 1 ? null : draft.encoding.x);
    if (!dataset) return [];
    if (!f) return draft.encoding.y;
    return [...new Set(dataset.rows.map((r) => r[f]))].slice(0, 60).map(String);
  }, [dataset, draft.encoding]);

  return (
    <div className="editor" ref={editorRef} role="dialog" aria-modal="true" aria-label={`Edit panel: ${draft.title}`}>
      <header className="editor__bar">
        <IconButton icon="left" label="Back to dashboard (discard changes)" onClick={onCancel} />
        <h2 className="editor__title">Edit panel</h2>
        <div className="toolbar__spacer" />
        <Button onClick={onCancel}>Discard</Button>
        <Button variant="primary" icon="check" onClick={() => onSave(panel)}>Apply</Button>
      </header>
      <div className="editor__body">
        <div className="editor__left">
          <div className="editor__preview" data-surface={dashboard.surface}>
            <div className="editor__preview-frame" style={{ maxWidth: previewWidth(shownWidth) }}>
              <PanelView panel={panel} dataset={dataset} surface={dashboard.surface} timeRange={parent?.transform.timeRange} />
            </div>
            <p className="editor__preview-note">{shownWidth}/6 on a laptop-width page. The page view shows other viewports.</p>
          </div>
          {isText ? (
            <div className="editor__check">
              <p className="muted">Text panels have no data. Write the text at right; it sits on the background color like the page's own text.</p>
              <IssueList issues={issues} />
            </div>
          ) : <>
          <div className="editor__tabs" role="tablist">
            <button type="button" role="tab" aria-selected={tab === "query"} className={tab === "query" ? "is-active" : ""} onClick={() => setTab("query")}>Query</button>
            <button type="button" role="tab" aria-selected={tab === "check"} className={tab === "check" ? "is-active" : ""} onClick={() => setTab("check")}>
              Design check {issues.filter((i) => i.level === "error").length ? <span className="count count--error">{issues.filter((i) => i.level === "error").length}</span> : issues.length ? <span className="count">{issues.length}</span> : null}
            </button>
          </div>
          {tab === "query" ? (
            <div className="editor__query">
              <div className="grid-3">
                <Field label="Dataset">{(id) => (
                  datasets.length
                    ? <Select id={id} value={draft.datasetId} onChange={(v) => setDraft((d) => ({ ...d, datasetId: v, encoding: { x: "", y: [], series: "" }, transform: { ...d.transform, filters: [] } }))} options={[{ value: "", label: "Choose…" }, ...datasets.map((d) => ({ value: d.id, label: d.name }))]} />
                    : <Button id={id} icon="data" onClick={onOpenData}>Add data first</Button>
                )}</Field>
                <Field label={def.fields.x === "required" ? "Category or date (x)" : "Category or date (optional)"} hint={draft.type === "meter" ? "Not used by meters." : draft.type === "stat" ? "Choose a date to show change since the previous period and a trend." : null}>
                  {(id) => <Select id={id} value={draft.encoding.x} onChange={(v) => set("encoding.x", v)} options={fieldOpts(null, def.fields.x === "required" ? "Choose…" : "None")} disabled={!dataset || def.fields.x === false} />}
                </Field>
                <Field label="Split into series by" hint={def.fields.series ? `Up to ${LIMITS.maxCategoricalSeries} colors; the rest fold into "Other".` : `${def.label} shows one series.`}>
                  {(id) => <Select id={id} value={draft.encoding.series} onChange={(v) => set("encoding.series", v)} options={fieldOpts(["string", "date"], "None")} disabled={!dataset || !def.fields.series} />}
                </Field>
              </div>
              <fieldset className="field">
                <legend className="field__label">Value field{def.fields.y === "one" ? "" : "s"} (y)</legend>
                {numeric.length ? (
                  <div className="chips">
                    {(draft.type === "table" ? cols : numeric).map((c) => (
                      <label key={c.name} className={`chip-toggle${draft.encoding.y.includes(c.name) ? " is-on" : ""}`}>
                        <input type={def.fields.y === "one" ? "radio" : "checkbox"} name={`y-${panelId}`} checked={draft.encoding.y.includes(c.name)} onChange={() => toggleY(c.name)} />
                        {c.name}
                      </label>
                    ))}
                  </div>
                ) : <p className="muted">{dataset ? "This dataset has no number columns." : "Choose a dataset."}</p>}
              </fieldset>
              <div className="grid-4">
                <Field label="Combine rows with">{(id) => <Select id={id} value={draft.transform.aggregate} onChange={(v) => set("transform.aggregate", v)} options={AGGREGATES.map((a) => ({ value: a, label: { sum: "Sum", avg: "Average", min: "Minimum", max: "Maximum", count: "Count", last: "Latest value", none: "No combining (first value)" }[a] }))} />}</Field>
                <Field label="Sort">{(id) => <Select id={id} value={draft.transform.sort} onChange={(v) => set("transform.sort", v)} options={SORTS.map((s) => ({ value: s, label: { none: "Data order", desc: "Largest first", asc: "Smallest first" }[s] }))} />}</Field>
                <Field label="Limit" hint="Top N categories, or last N dates. 0 = all.">{(id) => <input id={id} className="input" type="number" min="0" max="500" value={draft.transform.limit} onChange={(e) => set("transform.limit", Number(e.target.value))} />}</Field>
                <Field label="Time range">{(id) => <Select id={id} value={draft.transform.timeRange} onChange={(v) => set("transform.timeRange", v)} options={Object.entries(TIME_RANGES).map(([value, label]) => ({ value, label: value === "all" ? (parent ? "Use the dashboard's setting" : "All data") : label }))} />}</Field>
              </div>
              <fieldset className="field">
                <legend className="field__label">Filters</legend>
                {draft.transform.filters.map((f, i) => (
                  <div key={i} className="filter-row">
                    <Select aria-label="Field" value={f.field} onChange={(v) => set(`transform.filters.${i}.field`, v)} options={fieldOpts(null, "Field…")} />
                    <Select aria-label="Operator" value={f.op} onChange={(v) => set(`transform.filters.${i}.op`, v)} options={FILTER_OPS.map((o) => ({ value: o, label: o === "contains" ? "contains" : o }))} />
                    <input aria-label="Value" className="input" value={f.value} onChange={(e) => set(`transform.filters.${i}.value`, e.target.value)} />
                    <IconButton icon="trash" label="Remove filter" onClick={() => set("transform.filters", draft.transform.filters.filter((_, n) => n !== i))} />
                  </div>
                ))}
                <Button size="sm" icon="plus" onClick={() => set("transform.filters", [...draft.transform.filters, { field: cols[0]?.name || "", op: "=", value: "" }])} disabled={!dataset}>Add filter</Button>
              </fieldset>
              {dataset ? <DataPeek dataset={dataset} /> : null}
            </div>
          ) : (
            <div className="editor__check">
              <IssueList issues={issues} />
              {!ok ? <p className="muted">Items marked Needed must be fixed before the request can be sent.</p> : null}
            </div>
          )}
          </>}
        </div>

        <aside className="editor__right" aria-label="Panel options">
          <section className="opt-section">
            <h3 className="opt-section__title">Panel type</h3>
            <div className="type-grid" role="radiogroup" aria-label="Chart type">
              {Object.entries(CHART_TYPES).filter(([id]) => id !== "dashboard").map(([id, t]) => {
                const suggested = suggestions.findIndex((s) => s.type === id);
                return (
                  <button key={id} type="button" role="radio" aria-checked={draft.type === id} className={`type-card${draft.type === id ? " is-active" : ""}${suggested === 0 ? " is-suggested" : ""}`} onClick={() => set("type", id)} title={`${t.job} Grafana: ${t.grafana}.`}>
                    <svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><path d={TYPE_ICONS[id]} /></svg>
                    <span>{t.label}</span>
                    {suggested === 0 ? <span className="type-card__badge">Suggested</span> : null}
                  </button>
                );
              })}
            </div>
            <p className="opt-help"><strong>{def.label}:</strong> {def.job} <span className="muted">(Grafana: {def.grafana})</span></p>
            {!isText && suggestions.length && suggestions[0].type !== draft.type ? (
              <p className="opt-help opt-help--suggest"><Icon name="info" /> {suggestions[0].why} <button type="button" className="linkish" onClick={() => set("type", suggestions[0].type)}>Use {CHART_TYPES[suggestions[0].type].label.toLowerCase()}</button></p>
            ) : null}
          </section>

          <section className="opt-section">
            <h3 className="opt-section__title">Text</h3>
            <Field label="Eyebrow (optional)" hint="Short label above the title, shown in capitals.">{(id) => <input id={id} className="input" maxLength={LIMITS.eyebrowMax} value={draft.eyebrow} onChange={(e) => set("eyebrow", e.target.value)} />}</Field>
            {isText ? <>
            <Field label="Heading (optional)" hint="Sentence case. Leave blank for a plain paragraph.">{(id) => <input id={id} className="input" maxLength={LIMITS.titleMax} value={draft.title} onChange={(e) => set("title", e.target.value)} />}</Field>
            <Field label="Text" hint="An intro or note, a few sentences at most. Leave a blank line between paragraphs.">{(id) => <textarea id={id} className="input" rows={7} maxLength={LIMITS.bodyMax} value={draft.body} onChange={(e) => set("body", e.target.value)} />}</Field>
            </> : <>
            <Field label="Title" hint="Say what the chart shows, ideally its takeaway. Sentence case.">{(id) => <input id={id} className="input" maxLength={LIMITS.titleMax} value={draft.title} onChange={(e) => set("title", e.target.value)} />}</Field>
            <Field label="Subtitle (optional)" hint="Units and scope, for example: Node-hours per month, 2025–2026.">{(id) => <input id={id} className="input" maxLength={LIMITS.subtitleMax} value={draft.subtitle} onChange={(e) => set("subtitle", e.target.value)} />}</Field>
            <Field label="Description (alt text, required)" hint="Read by screen readers. What the chart shows and the main takeaway, in one or two sentences.">{(id) => <textarea id={id} className="input" rows={3} maxLength={LIMITS.descriptionMax} value={draft.description} onChange={(e) => set("description", e.target.value)} />}</Field>
            </>}
          </section>

          <section className="opt-section">
            <h3 className="opt-section__title">Layout</h3>
            {groups.length ? (
              <Field label="Dashboard" hint="Group this panel under a dashboard's heading. You can also drag it in or out on the page.">{(id) => <Select id={id} value={draft.parentId || ""} onChange={(v) => set("parentId", v)} options={[{ value: "", label: "None (on the page)" }, ...groups.map((g) => ({ value: g.id, label: g.title || "Untitled dashboard" }))]} />}</Field>
            ) : null}
            {widthOptions.length > 1
              ? <Field label="Width" hint={`Site columns out of 6, within ${parent ? "its dashboard" : "the widget"} (${areaCols}/6).`}>{(id) => <Select id={id} value={String(shownWidth)} onChange={(v) => set("width", Number(v))} options={widthOptions.map((w) => ({ value: String(w), label: `${w}/6` }))} />}</Field>
              : <p className="opt-help muted">In a {areaCols}/6 {parent ? "dashboard" : "widget"} every panel takes the full width.</p>}
          </section>

          {isText ? null : <>

          <section className="opt-section">
            <h3 className="opt-section__title">Color</h3>
            <Field label="Color use">{(id) => <Select id={id} value={draft.color.scheme} onChange={(v) => set("color.scheme", v)} options={Object.entries(COLOR_SCHEMES).map(([value, label]) => ({ value, label: label.split(":")[0].split(" (")[0], disabled: value === "status" && !["stat", "meter"].includes(draft.type) }))} />}</Field>
            <p className="opt-help muted">{COLOR_SCHEMES[draft.color.scheme]}. Colors come from the ALCF chart palette and cannot be picked by hand.</p>
            {draft.color.scheme === "emphasis" ? (
              <Field label="Highlight">{(id) => <Select id={id} value={draft.color.emphasis} onChange={(v) => set("color.emphasis", v)} options={[{ value: "", label: "Choose…" }, ...seriesValues.map((v) => ({ value: v, label: v }))]} />}</Field>
            ) : null}
            {draft.color.scheme === "status" ? <Thresholds draft={draft} set={set} /> : null}
          </section>

          <section className="opt-section">
            <h3 className="opt-section__title">Numbers</h3>
            <div className="grid-2">
              <Field label="Unit">{(id) => <Select id={id} value={draft.format.unit} onChange={(v) => set("format.unit", v)} options={Object.entries(NUMBER_UNITS).map(([value, label]) => ({ value, label }))} />}</Field>
              <Field label="Decimals">{(id) => <input id={id} className="input" type="number" min="0" max="3" value={draft.format.decimals} onChange={(e) => set("format.decimals", Number(e.target.value))} />}</Field>
              <Field label="Prefix" hint="For example $">{(id) => <input id={id} className="input" maxLength={LIMITS.affixMax} value={draft.format.prefix} onChange={(e) => set("format.prefix", e.target.value)} />}</Field>
              <Field label="Suffix" hint="For example  PF">{(id) => <input id={id} className="input" maxLength={LIMITS.affixMax} value={draft.format.suffix} onChange={(e) => set("format.suffix", e.target.value)} />}</Field>
            </div>
            <label className="check"><input type="checkbox" checked={draft.format.compact} onChange={(e) => set("format.compact", e.target.checked)} /> Shorten large numbers (4.2M)</label>
          </section>

          <section className="opt-section">
            <h3 className="opt-section__title">Options</h3>
            {["line", "area", "column", "bar", "stacked-column", "stacked-bar"].includes(draft.type) ? (
              <>
                <Field label="Value labels">{(id) => <Select id={id} value={draft.options.valueLabels} onChange={(v) => set("options.valueLabels", v)} options={Object.entries(VALUE_LABELS).map(([value, label]) => ({ value, label }))} />}</Field>
                <label className="check"><input type="checkbox" checked={draft.options.referenceLine.enabled} onChange={(e) => set("options.referenceLine.enabled", e.target.checked)} /> Reference line (target, average, limit)</label>
                {draft.options.referenceLine.enabled ? (
                  <div className="grid-2">
                    <Field label="Label">{(id) => <input id={id} className="input" maxLength={30} value={draft.options.referenceLine.label} onChange={(e) => set("options.referenceLine.label", e.target.value)} placeholder="Target" />}</Field>
                    <Field label="Value">{(id) => <input id={id} className="input" type="number" value={draft.options.referenceLine.value} onChange={(e) => set("options.referenceLine.value", Number(e.target.value))} />}</Field>
                  </div>
                ) : null}
              </>
            ) : null}
            {draft.type === "stat" ? (
              <>
                <label className="check"><input type="checkbox" checked={draft.options.showDelta} onChange={(e) => set("options.showDelta", e.target.checked)} /> Show change since previous period</label>
                <label className="check"><input type="checkbox" checked={draft.options.upIsGood} onChange={(e) => set("options.upIsGood", e.target.checked)} /> An increase is good news</label>
              </>
            ) : null}
            {draft.type === "meter" ? (
              <Field label="Maximum (the full bar)">{(id) => <input id={id} className="input" type="number" value={draft.options.meterMax} onChange={(e) => set("options.meterMax", Number(e.target.value))} />}</Field>
            ) : null}
            {["segmented", "table"].includes(draft.type) ? <p className="muted">No extra options for this type.</p> : null}
          </section>
          </>}
        </aside>
      </div>
    </div>
  );
}

function Thresholds({ draft, set }) {
  const t = draft.options.thresholds;
  return (
    <fieldset className="field">
      <legend className="field__label">Thresholds</legend>
      <p className="opt-help muted">Status applies when the value is at or above each threshold (checked from highest). Status always shows with an icon and a word, never color alone.</p>
      {t.map((th, i) => (
        <div key={i} className="filter-row">
          <input aria-label="At or above" className="input" type="number" value={th.value} onChange={(e) => set(`options.thresholds.${i}.value`, Number(e.target.value))} />
          <Select aria-label="Status" value={th.status} onChange={(v) => set(`options.thresholds.${i}.status`, v)} options={STATUSES.map((s) => ({ value: s, label: s[0].toUpperCase() + s.slice(1) }))} />
          <IconButton icon="trash" label="Remove threshold" onClick={() => set("options.thresholds", t.filter((_, n) => n !== i))} />
        </div>
      ))}
      <Button size="sm" icon="plus" onClick={() => set("options.thresholds", [...t, { value: 0, status: "good" }])} disabled={t.length >= 4}>Add threshold</Button>
    </fieldset>
  );
}

function DataPeek({ dataset }) {
  const rows = dataset.rows.slice(0, 8);
  return (
    <details className="peek">
      <summary>Data: {dataset.name} — {dataset.rows.length.toLocaleString()} rows, {dataset.columns.length} columns</summary>
      <div className="peek__wrap">
        <table className="peek__table">
          <thead><tr>{dataset.columns.map((c) => <th key={c.name} scope="col">{c.name}<span className="peek__type">{c.type}</span></th>)}</tr></thead>
          <tbody>{rows.map((r, i) => <tr key={i}>{dataset.columns.map((c) => <td key={c.name}>{c.type === "date" && r[c.name] ? r[c.name].slice(0, 10) : String(r[c.name] ?? "")}</td>)}</tr>)}</tbody>
        </table>
      </div>
    </details>
  );
}
