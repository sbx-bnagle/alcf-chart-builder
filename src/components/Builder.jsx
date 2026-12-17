import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { BACKGROUNDS, defaultPanel, LAYOUTS, LAYOUT_WIDTHS, normalizeDashboard, TIME_RANGES, newId, LIMITS, widthIn } from "../viz/spec.js";
import { validateDashboard } from "../viz/validate.js";
import { starterDashboard } from "../data/samples.js";
import PanelView from "./PanelView.jsx";
import PanelEditor from "./PanelEditor.jsx";
import DataSources from "./DataSources.jsx";
import SubmitDialog from "./SubmitDialog.jsx";
import AIAssistant from "./AIAssistant.jsx";
import { Button, Icon, IconButton, IssueList, MenuButton, Modal, Select, download, slug } from "./ui.jsx";

const SHORT_LAYOUT = { full: "Full (6/6)", main: "Main (4/6)", side: "Side (2/6)" };
const STATUS_LABEL = { draft: "Draft", submitted: "Submitted", edited: "Edited after submitting" };

// Preview widths: "fit" uses the space beside the toolbar as the browser window; the others
// show the page at a device width, scaled down to fit when needed.
const VIEWS = [
  { id: "fit", label: "Fit", title: "Use this window's width" },
  { id: 375, label: "Phone", title: "375px wide" },
  { id: 768, label: "Tablet", title: "768px wide" },
  { id: 1280, label: "Laptop", title: "1280px wide" },
  { id: 1600, label: "Wide", title: "1600px wide" },
];

function isWidgetSpec(obj) {
  return obj && typeof obj === "object" && !Array.isArray(obj) && Array.isArray(obj.panels) && obj.datasets && typeof obj.datasets === "object"
    && obj.panels.every((p) => p && typeof p === "object" && typeof p.type === "string");
}

export default function Builder({ store, user }) {
  const { dashboard, update } = store;
  const [editingId, setEditingId] = useState(null);
  const [selectedId, setSelectedId] = useState(null);
  const [overlay, setOverlay] = useState(null); // "data" | "submit" | "drafts"
  // Open beside the canvas on wide screens; on narrow ones it would take half the height.
  const [aiOpen, setAiOpen] = useState(() => typeof matchMedia !== "function" || !matchMedia("(max-width: 860px)").matches);
  const [view, setView] = useState("fit");
  const [viewNote, setViewNote] = useState("");
  const [dragIndex, setDragIndex] = useState(null);
  const fileRef = useRef(null);
  const aiToggleRef = useRef(null);
  const validation = useMemo(() => validateDashboard(dashboard), [dashboard]);
  const datasets = Object.values(dashboard.datasets);
  const issuesFor = (id) => validation.results.find((r) => r.id === id)?.issues || [];
  const hasDates = dashboard.panels.some((p) => dashboard.datasets[p.datasetId]?.columns.find((c) => c.name === p.encoding.x)?.type === "date");
  const widths = LAYOUT_WIDTHS[dashboard.layout];
  const hasPanels = dashboard.panels.length > 0;

  const addPanel = (type = "chart") => {
    if (dashboard.panels.length >= LIMITS.maxPanels) return;
    const panel = type === "text"
      ? defaultPanel({ type: "text", title: "", datasetId: "", width: dashboard.layout === "full" ? 6 : 4 })
      : defaultPanel({ datasetId: datasets[0]?.id || "", title: "New chart" });
    update((d) => { if (type === "text" && !d.panels.some((p) => p.type === "text")) d.panels.unshift(panel); else d.panels.push(panel); return d; }, { label: type === "text" ? "Add text panel" : "Add panel" });
    setEditingId(panel.id);
  };
  const duplicate = (p) => update((d) => { const i = d.panels.findIndex((x) => x.id === p.id); d.panels.splice(i + 1, 0, { ...structuredClone(p), id: newId(), title: p.title ? `${p.title} (copy)` : "" }); return d; }, { label: "Duplicate panel" });
  const remove = (p) => update((d) => { d.panels = d.panels.filter((x) => x.id !== p.id); return d; }, { label: "Remove panel" });
  const move = (from, to) => {
    if (to < 0 || to >= dashboard.panels.length || from === to) return;
    update((d) => { const [x] = d.panels.splice(from, 1); d.panels.splice(to, 0, x); return d; }, { label: "Move panel" });
  };
  const cycleWidth = (p) => {
    const ids = Object.keys(widths).map(Number);
    const cur = ids.indexOf(widthIn(dashboard.layout, p.width));
    const next = ids[(cur + 1) % ids.length];
    update((d) => { d.panels.find((x) => x.id === p.id).width = next; return d; }, { label: "Change width" });
  };

  const exportJSON = () => download(`${slug(dashboard.title)}.widget.json`, JSON.stringify(dashboard, null, 2), "application/json");
  const importJSON = async (file) => {
    try {
      const obj = JSON.parse(await file.text());
      if (!isWidgetSpec(obj)) throw new Error("it is not a widget.json file from this tool. To chart a data file, use Data sources.");
      store.newDraft({ ...normalizeDashboard(obj), id: newId("d") });
    } catch (e) {
      alert(`Could not import that file: ${e instanceof SyntaxError ? "it is not valid JSON." : e.message}`);
    }
  };

  const setAssistant = (open) => {
    setAiOpen(open);
    if (open) requestAnimationFrame(() => document.getElementById("ai-prompt")?.focus({ preventScroll: true }));
    else aiToggleRef.current?.focus();
  };

  const actions = [
    { id: "export", label: "Export", icon: "download", onSelect: exportJSON, tip: "Download this draft as a .widget.json file, to keep a copy, share it, or open it on another computer." },
    { id: "import", label: "Import", icon: "upload", onSelect: () => fileRef.current?.click(), tip: "Open a .widget.json file exported from this tool or attached to a request email. It opens as a new draft. Data files (CSV, JSON) go in Data sources instead." },
    { id: "send", label: "Approve & send", icon: "mail", onSelect: () => setOverlay("submit"), disabled: !hasPanels, tip: hasPanels ? "Run the design check, then email the package (spec, preview and data) to the communications lead and the web developer." : "Add a panel first." },
  ];

  return (
    <div className={`builder${aiOpen ? " builder--ai" : ""}`}>
      <div className="builder__main">
        <section className="toolbar" aria-label="Dashboard settings">
          <div className="toolbar__row">
            <Button icon="file" onClick={() => setOverlay("drafts")}>Drafts ({Object.keys(store.drafts).length})</Button>
            <input className="toolbar__title" aria-label="Dashboard or widget title" value={dashboard.title} onChange={(e) => update({ title: e.target.value }, { label: "Rename", skipHistory: true })} />
            <span className={`chip chip--${store.status}`}>{STATUS_LABEL[store.status]}</span>
            <div className="toolbar__spacer" />
            <IconButton icon="undo" label={store.canUndo ? `Undo ${store.undoLabel}` : "Undo"} onClick={store.undo} disabled={!store.canUndo} />
            <IconButton icon="redo" label={store.canRedo ? `Redo ${store.redoLabel}` : "Redo"} onClick={store.redo} disabled={!store.canRedo} />
            <MenuButton label="Actions" items={actions} variant="primary" />
            <button type="button" ref={aiToggleRef} className={`btn ${aiOpen ? "btn--toggle-on" : "btn--secondary"}`} onClick={() => setAssistant(!aiOpen)} aria-pressed={aiOpen} aria-controls="assistant-panel">
              <Icon name="sparkle" /><span>Assistant</span>
            </button>
            <input ref={fileRef} type="file" accept=".json,application/json" hidden onChange={(e) => { if (e.target.files[0]) importJSON(e.target.files[0]); e.target.value = ""; }} />
          </div>
          <div className="toolbar__row toolbar__row--wrap">
            <label className="toolbar__control"><span>Background</span>
              <Select value={dashboard.surface} onChange={(v) => update({ surface: v }, { label: "Change background color" })} options={Object.entries(BACKGROUNDS).map(([value, b]) => ({ value, label: b.label }))} />
            </label>
            <label className="toolbar__control"><span>Placement</span>
              <Select value={dashboard.layout} onChange={(v) => update({ layout: v }, { label: "Change placement" })} options={Object.entries(LAYOUTS).map(([value, label]) => ({ value, label: SHORT_LAYOUT[value] || label }))} />
            </label>
            <div className="toolbar__control" role="group" aria-label="Preview width">
              <div className="segmented">
                {VIEWS.map((v) => <button key={v.id} type="button" className={view === v.id ? "is-on" : ""} aria-pressed={view === v.id} onClick={() => setView(v.id)}>{v.label}</button>)}
              </div>
              <span className="toolbar__hint" aria-live="polite">{viewNote}</span>
            </div>
            {hasPanels ? <CheckButton issues={validation.issues} /> : null}
            <div className="toolbar__spacer" />
            <Button icon="data" onClick={() => setOverlay("data")} aria-label={`Data sources (${datasets.length})`} title="Data sources">Data ({datasets.length})</Button>
            <MenuButton label="Add panel" icon="plus" items={[
              { id: "chart", label: "Chart", icon: "chart", onSelect: () => addPanel("chart"), disabled: dashboard.panels.length >= LIMITS.maxPanels, tip: "A chart, stat, meter or table from one of your data sources." },
              { id: "text", label: "Text", icon: "text", onSelect: () => addPanel("text"), disabled: dashboard.panels.length >= LIMITS.maxPanels, tip: "An intro or note: optional heading and a short paragraph, placed on the grid like a chart." },
            ]} />
          </div>
        </section>

        <PageStage view={view} dashboard={dashboard} onMeasure={setViewNote}>
          {!hasPanels ? (
            <EmptyState
              hasData={datasets.length > 0}
              onAddData={() => setOverlay("data")}
              onAddPanel={() => addPanel("chart")}
              onStarter={() => update((d) => starterDashboard(d), { label: "Load example" })}
              onAsk={() => setAssistant(true)}
            />
          ) : (
            <section className={`alcf-viz-dashboard alcf-viz-dashboard--${dashboard.layout}`} data-surface={dashboard.surface} aria-label={`Preview: ${dashboard.title}`}>
              {dashboard.title ? <header className="alcf-viz-dashboard__header"><h2 className="alcf-viz-dashboard__title">{dashboard.title}</h2></header> : null}
              {hasDates ? (
                <div className="alcf-viz-filter">
                  <label className="alcf-viz-filter__label"><span>Time range</span>
                    <select className="alcf-viz-filter__select" value={dashboard.filters.timeRange} onChange={(e) => update({ filters: { timeRange: e.target.value } }, { label: "Change time range" })}>
                      {Object.entries(TIME_RANGES).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                    </select>
                  </label>
                </div>
              ) : null}
              <div className="alcf-viz-dashboard__grid">
                {dashboard.panels.map((p, i) => {
                  const errors = issuesFor(p.id).filter((x) => x.level === "error").length;
                  const name = p.title || (p.type === "text" ? "Text" : "Untitled");
                  return (
                    <div
                      key={p.id}
                      className={`alcf-viz-dashboard__cell alcf-viz-dashboard__cell--w${p.width} canvas__cell${selectedId === p.id ? " is-selected" : ""}${dragIndex === i ? " is-dragging" : ""}`}
                      data-panel-id={p.id}
                      onClick={() => setSelectedId(p.id)}
                      onDoubleClick={() => setEditingId(p.id)}
                      onDragOver={(e) => { if (dragIndex != null) e.preventDefault(); }}
                      onDrop={(e) => { e.preventDefault(); if (dragIndex != null) move(dragIndex, i); setDragIndex(null); }}
                    >
                      <div className="cell-toolbar" role="toolbar" aria-label={`Panel: ${name}`}>
                        <span className="cell-toolbar__handle" draggable onDragStart={(e) => { setDragIndex(i); e.dataTransfer.effectAllowed = "move"; e.dataTransfer.setData("text/plain", p.id); }} onDragEnd={() => setDragIndex(null)} title="Drag to reorder"><Icon name="drag" /></span>
                        <span className="cell-toolbar__name">{widths[widthIn(dashboard.layout, p.width)]}{errors ? <span className="cell-toolbar__err"> · {errors} needed</span> : null}</span>
                        <IconButton icon="left" label="Move earlier" onClick={(e) => { e.stopPropagation(); move(i, i - 1); }} disabled={i === 0} />
                        <IconButton icon="right" label="Move later" onClick={(e) => { e.stopPropagation(); move(i, i + 1); }} disabled={i === dashboard.panels.length - 1} />
                        {Object.keys(widths).length > 1 ? <IconButton icon="width" label="Change width" onClick={(e) => { e.stopPropagation(); cycleWidth(p); }} /> : null}
                        <IconButton icon="copy" label="Duplicate" onClick={(e) => { e.stopPropagation(); duplicate(p); }} />
                        <IconButton icon="trash" label="Remove" onClick={(e) => { e.stopPropagation(); remove(p); }} />
                        <Button size="sm" icon="edit" onClick={(e) => { e.stopPropagation(); setEditingId(p.id); }}>Edit</Button>
                      </div>
                      <PanelView panel={p} dataset={dashboard.datasets[p.datasetId]} surface={dashboard.surface} timeRange={dashboard.filters.timeRange} />
                    </div>
                  );
                })}
              </div>
            </section>
          )}
        </PageStage>
      </div>

      <div className="builder__side" id="assistant-panel" inert={!aiOpen} aria-hidden={!aiOpen || undefined}>
        <AIAssistant
          dashboard={dashboard}
          selectedId={selectedId}
          onApply={(change, label) => update(change, { label })}
          prefs={store.prefs}
          setPref={store.setPref}
          onClose={() => setAssistant(false)}
          onOpenData={() => setOverlay("data")}
        />
      </div>

      {editingId ? (
        <PanelEditor
          dashboard={dashboard}
          panelId={editingId}
          onSave={(panel) => { update((d) => { const i = d.panels.findIndex((x) => x.id === panel.id); if (i >= 0) d.panels[i] = panel; return d; }, { label: "Edit panel" }); setEditingId(null); }}
          onCancel={() => setEditingId(null)}
          onOpenData={() => setOverlay("data")}
        />
      ) : null}
      {overlay === "data" ? <DataSources dashboard={dashboard} update={update} onClose={() => setOverlay(null)} /> : null}
      {overlay === "submit" ? <SubmitDialog dashboard={dashboard} validation={validation} user={user} prefs={store.prefs} setPref={store.setPref} onSubmitted={store.markSubmitted} onClose={() => setOverlay(null)} /> : null}
      {overlay === "drafts" ? <DraftsDialog store={store} onClose={() => setOverlay(null)} /> : null}
    </div>
  );
}

// The page as the site lays it out: the site's 6-column grid (24px gutters, 28px margins,
// 1500px maximum) and the widget in its placement column with its background color. Nothing
// else from the page is drawn. The page fills the whole area under the toolbar; at a set device
// width it is scaled to fit and runs the full height, with the space beside it left gray.
function PageStage({ view, dashboard, onMeasure, children }) {
  const stageRef = useRef(null);
  const pageRef = useRef(null);
  const [box, setBox] = useState({ w: 0, h: 0 });
  const [pageH, setPageH] = useState(0);
  useLayoutEffect(() => {
    const stage = stageRef.current;
    const scroller = stage.parentElement; // .builder__main
    const toolbar = scroller.querySelector(".toolbar");
    const measure = () => setBox({ w: Math.floor(stage.clientWidth), h: Math.max(0, scroller.clientHeight - (toolbar?.offsetHeight || 0)) });
    const ro = new ResizeObserver(measure);
    ro.observe(stage);
    ro.observe(scroller);
    if (toolbar) ro.observe(toolbar);
    measure();
    return () => ro.disconnect();
  }, []);
  const ready = box.w > 0;
  useEffect(() => {
    if (!pageRef.current) return;
    const ro = new ResizeObserver(([e]) => setPageH(e.borderBoxSize?.[0]?.blockSize ?? e.target.offsetHeight));
    ro.observe(pageRef.current);
    return () => ro.disconnect();
  }, [ready]);
  const fit = view === "fit";
  const gutter = fit ? 0 : 40; // gray space beside a device-width page
  const pageW = fit ? box.w : view;
  const scale = fit || !ready ? 1 : Math.min(1, (box.w - gutter) / view);
  const bandFull = dashboard.layout === "full" && dashboard.surface !== "light";
  const note = !ready ? "" : fit ? `${pageW}px` : `${view}px${scale < 1 ? ` · ${Math.round(scale * 100)}%` : ""}`;
  useEffect(() => { onMeasure?.(note); }, [note, onMeasure]);
  return (
    <section className={`stage${fit ? " stage--fit" : ""}`} ref={stageRef} aria-label="Page preview">
      {ready ? (
        <div className="stage__scaler" style={scale < 1 ? { width: pageW * scale, height: Math.max(pageH * scale, box.h) } : { width: pageW }}>
          <div ref={pageRef} className={`stage__page alcf-page alcf-page--${dashboard.layout}${bandFull ? " alcf-page--band" : ""}`} data-surface={dashboard.surface}
            style={{ width: pageW, minHeight: box.h / scale, transform: scale < 1 ? `scale(${scale})` : undefined }}>
            <div className="alcf-page__grid">
              <div className="alcf-page__col">{children}</div>
            </div>
          </div>
        </div>
      ) : null}
    </section>
  );
}

// Dashboard-level design check (panel issues show on each panel), kept in the toolbar so the
// preview area shows only the page.
function CheckButton({ issues }) {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  useEffect(() => {
    if (!open) return;
    const onDown = (e) => { if (!ref.current?.contains(e.target)) setOpen(false); };
    const onKey = (e) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => { document.removeEventListener("mousedown", onDown); document.removeEventListener("keydown", onKey); };
  }, [open]);
  if (!issues.length) return null;
  const needed = issues.filter((i) => i.level === "error").length;
  return (
    <div className="menu" ref={ref}>
      <button type="button" className={`check-btn${needed ? " check-btn--error" : ""}`} aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        <Icon name="alert" /><span>{needed ? `${needed} needed` : `${issues.length} to consider`}</span>
      </button>
      {open ? <div className="menu__list menu__list--start check-pop" role="dialog" aria-label="Design check"><IssueList issues={issues} /></div> : null}
    </div>
  );
}

function EmptyState({ hasData, onAddData, onAddPanel, onStarter, onAsk }) {
  return (
    <div className="empty">
      <h2 className="empty__title">Start a chart or dashboard</h2>
      <ol className="empty__steps">
        <li><strong>Add data.</strong> Upload a CSV or JSON file, paste a table, or point to a URL. Say where it comes from and how often it should refresh.</li>
        <li><strong>Add panels.</strong> Pick a chart type, choose fields, and arrange panels on the site's 6-column grid. Add a text panel for an intro. Or describe what you want to the assistant.</li>
        <li><strong>Check, then approve.</strong> This view shows the page's background and column width; switch between phone, tablet and desktop widths above. Then send it to the web team from Actions.</li>
      </ol>
      <div className="empty__actions">
        <Button icon="data" variant={hasData ? "secondary" : "primary"} onClick={onAddData}>Add data</Button>
        <Button icon="plus" variant={hasData ? "primary" : "secondary"} onClick={onAddPanel} disabled={!hasData}>Add chart</Button>
        <Button icon="sparkle" onClick={onAsk}>Ask the assistant</Button>
        <Button onClick={onStarter}>Load an example</Button>
      </div>
    </div>
  );
}

function DraftsDialog({ store, onClose }) {
  const entries = Object.entries(store.drafts).sort((a, b) => (b[1].updatedAt || "").localeCompare(a[1].updatedAt || ""));
  return (
    <Modal title="Drafts in this browser" onClose={onClose} footer={<Button icon="plus" variant="primary" onClick={() => { store.newDraft(); onClose(); }}>New draft</Button>}>
      <p className="muted">Drafts are saved in this browser only. Use Actions › Export to keep a copy or move it to another computer.</p>
      <ul className="draft-list">
        {entries.map(([id, d]) => (
          <li key={id} className={id === store.currentId ? "is-current" : ""}>
            <button type="button" className="draft-list__open" onClick={() => { store.openDraft(id); onClose(); }}>
              <strong>{d.dashboard.title || "Untitled"}</strong>
              <span className="muted">{(d.dashboard.panels || []).length} panels · {STATUS_LABEL[d.status] || "Draft"} · {d.updatedAt ? new Date(d.updatedAt).toLocaleString() : ""}</span>
            </button>
            <IconButton icon="trash" label={`Delete ${d.dashboard.title}`} onClick={() => { if (confirm(`Delete "${d.dashboard.title}"? This cannot be undone.`)) store.deleteDraft(id); }} />
          </li>
        ))}
      </ul>
    </Modal>
  );
}
