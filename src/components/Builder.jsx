import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { BACKGROUNDS, LAYOUTS, LAYOUT_COLUMNS, LIMITS, TIME_RANGES, childrenOf, containerCols, defaultGroup, defaultPanel, effectiveWidth, fitWidth, isGroup, newId, shareOf, topLevel, widthsWithin } from "../viz/spec.js";
import { validateDashboard } from "../viz/validate.js";
import { starterDashboard } from "../data/samples.js";
import PanelView from "./PanelView.jsx";
import PanelEditor from "./PanelEditor.jsx";
import DataSources from "./DataSources.jsx";
import SubmitDialog from "./SubmitDialog.jsx";
import ShareDialog from "./ShareDialog.jsx";
import AIAssistant from "./AIAssistant.jsx";
import { useSmoothScroll } from "./useSmoothScroll.js";
import { Button, Field, Icon, IconButton, IssueList, MenuButton, Modal, Select } from "./ui.jsx";

const PREVIEW_GUTTER = 20; // gray frame around a device-width page, in px
const STATUS_LABEL = { draft: "Draft", submitted: "Submitted", edited: "Edited after submitting" };

// Preview widths: "fit" uses the space beside the toolbar as the browser window; the others
// show the page at a device width, scaled down to fit when needed.
const VIEWS = [
  { id: "fit", label: "Fit" },
  { id: 375, label: "Phone" },
  { id: 768, label: "Tablet" },
  { id: 1280, label: "Laptop" },
  { id: 1600, label: "Wide" },
];

const nameOf = (p) => p.title || (isGroup(p) ? "Untitled dashboard" : p.type === "text" ? "Text" : "Untitled");
const siblingsOf = (panels, p) => panels.filter((x) => (x.parentId || "") === (p.parentId || "") && (!p.parentId || !isGroup(x)));

export default function Builder({ store, user }) {
  const { dashboard, update } = store;
  const [editingId, setEditingId] = useState(null);
  const [selectedId, setSelectedId] = useState(null);
  const [overlay, setOverlay] = useState(null); // "data" | "submit" | "drafts" | "share"
  // Open beside the canvas on wide screens; on narrow ones it would take half the height.
  const [aiOpen, setAiOpen] = useState(() => typeof matchMedia !== "function" || !matchMedia("(max-width: 860px)").matches);
  const [view, setView] = useState("fit");
  const [drag, setDrag] = useState(null); // { id }
  const [dropAt, setDropAt] = useState(null); // { id, mode: "before" | "after" | "combine" | "into", axis: "x" | "y" }
  const aiToggleRef = useRef(null);
  const mainRef = useRef(null);
  useSmoothScroll(mainRef, "builder");
  // Undo / redo from the keyboard (Cmd/Ctrl+Z, Shift+Cmd/Ctrl+Z), outside text fields.
  useEffect(() => {
    const onKey = (e) => {
      if (!(e.metaKey || e.ctrlKey) || e.key.toLowerCase() !== "z") return;
      if (e.target.closest?.("input, textarea, select, [contenteditable]")) return;
      e.preventDefault();
      (e.shiftKey ? store.redo : store.undo)();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [store.undo, store.redo]);
  const validation = useMemo(() => validateDashboard(dashboard), [dashboard]);
  const datasets = Object.values(dashboard.datasets);
  const issuesFor = (id) => validation.results.find((r) => r.id === id)?.issues || [];
  const byId = Object.fromEntries(dashboard.panels.map((p) => [p.id, p]));
  const content = dashboard.panels.filter((p) => !isGroup(p));
  const groups = dashboard.panels.filter(isGroup);
  const hasPanels = dashboard.panels.length > 0;
  const datedX = (p) => dashboard.datasets[p.datasetId]?.columns.find((c) => c.name === p.encoding.x)?.type === "date";
  const editing = editingId ? byId[editingId] : null;

  // The dashboard new charts and text go into: the selected one, or the one holding the selection.
  const selected = byId[selectedId];
  const target = selected ? (isGroup(selected) ? selected : byId[selected.parentId]) : null;

  const addPanel = (type = "chart") => {
    if (type === "dashboard") {
      if (groups.length >= LIMITS.maxDashboards) return;
      const g = defaultGroup({ width: LAYOUT_COLUMNS[dashboard.layout] });
      update((d) => { d.panels.push(g); return d; }, { label: "Add dashboard" });
      setSelectedId(g.id);
      setEditingId(g.id);
      return;
    }
    if (content.length >= LIMITS.maxPanels) return;
    const parentId = target?.id || "";
    const panel = type === "text"
      ? defaultPanel({ type: "text", title: "", datasetId: "", width: 6, parentId })
      : defaultPanel({ datasetId: datasets[0]?.id || "", title: "New chart", parentId });
    update((d) => {
      // A first text panel goes at the top of its area, as an intro.
      const sibs = siblingsOf(d.panels, panel);
      if (type === "text" && sibs.length && !sibs.some((x) => x.type === "text")) d.panels.splice(d.panels.indexOf(sibs[0]), 0, panel);
      else d.panels.push(panel);
      return d;
    }, { label: type === "text" ? "Add text panel" : "Add chart" });
    setEditingId(panel.id);
  };
  const duplicate = (p) => update((d) => {
    const i = d.panels.findIndex((x) => x.id === p.id);
    const copy = { ...structuredClone(p), id: newId(isGroup(p) ? "g" : "p"), title: p.title ? `${p.title} (copy)` : "" };
    d.panels.splice(i + 1, 0, copy);
    if (isGroup(p)) for (const c of childrenOf(d.panels, p.id)) d.panels.push({ ...structuredClone(c), id: newId(), parentId: copy.id });
    return d;
  }, { label: isGroup(p) ? "Duplicate dashboard" : "Duplicate panel" });
  const remove = (p) => update((d) => { d.panels = d.panels.filter((x) => x.id !== p.id && x.parentId !== p.id); return d; }, { label: isGroup(p) ? "Remove dashboard" : "Remove panel" });
  // Ungroup: the dashboard goes; its panels take its place on the page, in order.
  const ungroup = (g) => update((d) => {
    const kids = childrenOf(d.panels, g.id).map((c) => ({ ...c, parentId: "" }));
    d.panels = d.panels.flatMap((x) => (x.id === g.id ? kids : x.parentId === g.id ? [] : [x]));
    return d;
  }, { label: "Ungroup dashboard" });
  const moveBy = (p, dir) => update((d) => {
    const me = d.panels.find((x) => x.id === p.id);
    const sibs = siblingsOf(d.panels, me);
    const other = sibs[sibs.indexOf(me) + dir];
    if (!other) return d;
    const a = d.panels.indexOf(me), b = d.panels.indexOf(other);
    [d.panels[a], d.panels[b]] = [d.panels[b], d.panels[a]];
    return d;
  }, { label: "Move panel" });
  const cycleWidth = (p) => {
    const ws = widthsWithin(containerCols(dashboard, p));
    const next = ws[(ws.indexOf(effectiveWidth(dashboard, p)) + 1) % ws.length];
    update((d) => { d.panels.find((x) => x.id === p.id).width = next; return d; }, { label: "Change width" });
  };
  const setGroupRange = (g, value) => update((d) => { d.panels.find((x) => x.id === g.id).transform.timeRange = value; return d; }, { label: "Change time range" });

  // ---------- drag and drop ----------
  // Over a panel on the page: its outer quarters drop before or after it; its middle makes a new
  // dashboard holding both. Over a panel in a dashboard: before or after it, inside the dashboard.
  // Over a dashboard's heading or empty space: into it; its outer edge: before or after it.
  // Dashboards move only before or after (no nesting).
  const endDrag = () => { setDrag(null); setDropAt(null); };
  const onCellDragOver = (e, p) => {
    const src = drag && byId[drag.id];
    if (!src) return;
    if (p.parentId && isGroup(src)) return; // let the dashboard around it decide
    e.stopPropagation();
    if (p.id === src.id) { if (dropAt) setDropAt(null); return; }
    e.preventDefault();
    e.dataTransfer.dropEffect = "move";
    const r = e.currentTarget.getBoundingClientRect();
    const rowW = e.currentTarget.parentElement.getBoundingClientRect().width;
    const axis = r.width < rowW * 0.75 ? "x" : "y";
    const size = axis === "x" ? r.width : r.height;
    const at = axis === "x" ? e.clientX - r.left : e.clientY - r.top;
    let mode;
    if (isGroup(p) && !isGroup(src)) { const band = Math.min(28, size * 0.15); mode = at < band ? "before" : at > size - band ? "after" : "into"; }
    else if (isGroup(p) || isGroup(src) || p.parentId) mode = at < size / 2 ? "before" : "after";
    else mode = at < size * 0.25 ? "before" : at > size * 0.75 ? "after" : "combine";
    if (!dropAt || dropAt.id !== p.id || dropAt.mode !== mode || dropAt.axis !== axis) setDropAt({ id: p.id, mode, axis });
  };
  // A before/after drop that would leave the panel where it is shows no marker.
  const isNoop = (at) => {
    const src = drag && byId[drag.id], tgt = byId[at.id];
    if (!src || !tgt || !["before", "after"].includes(at.mode)) return false;
    const parent = isGroup(src) ? "" : tgt.parentId || "";
    if ((src.parentId || "") !== parent) return false;
    const sibs = siblingsOf(dashboard.panels, tgt);
    return sibs[sibs.indexOf(tgt) + (at.mode === "before" ? -1 : 1)] === src;
  };
  const applyDrop = () => {
    const src = drag && byId[drag.id], tgt = dropAt && byId[dropAt.id];
    if (!src || !tgt || src.id === tgt.id) return;
    const { mode } = dropAt;
    const cols = LAYOUT_COLUMNS[dashboard.layout] || 6;
    const span = Math.min(cols, effectiveWidth(dashboard, tgt) + effectiveWidth(dashboard, src));
    let made = null;
    update((d) => {
      const s = d.panels.find((x) => x.id === src.id), t = d.panels.find((x) => x.id === tgt.id);
      d.panels.splice(d.panels.indexOf(s), 1);
      if (mode === "into") { s.parentId = t.id; d.panels.push(s); }
      else if (mode === "combine") {
        made = defaultGroup({ width: fitWidth(span, cols) });
        d.panels.splice(d.panels.indexOf(t), 0, made);
        t.parentId = made.id;
        s.parentId = made.id;
        d.panels.splice(d.panels.indexOf(t) + 1, 0, s);
      } else {
        s.parentId = isGroup(s) ? "" : t.parentId || "";
        d.panels.splice(d.panels.indexOf(t) + (mode === "after" ? 1 : 0), 0, s);
      }
      return d;
    }, { label: mode === "combine" ? "Make dashboard" : mode === "into" ? "Move into dashboard" : "Move panel" });
    if (made) setSelectedId(made.id);
  };

  const setAssistant = (open) => {
    setAiOpen(open);
    if (open) requestAnimationFrame(() => document.getElementById("ai-prompt")?.focus({ preventScroll: true }));
    else aiToggleRef.current?.focus();
  };

  const atMax = content.length >= LIMITS.maxPanels;
  const maxTip = `A widget holds at most ${LIMITS.maxPanels} charts and text panels.`;
  const into = target ? ` Goes into the selected dashboard, "${nameOf(target)}".` : "";
  const addItems = [
    { id: "chart", group: "panels", label: "Chart", icon: "chart", onSelect: () => addPanel("chart"), disabled: atMax, tip: atMax ? maxTip : `A chart, stat, meter or table from one of your data sources.${into}` },
    { id: "text", group: "panels", label: "Text", icon: "text", onSelect: () => addPanel("text"), disabled: atMax, tip: atMax ? maxTip : `An intro or note: optional heading and a short paragraph.${into}` },
    { id: "dashboard", group: "panels", label: "Dashboard", icon: "dashboard", onSelect: () => addPanel("dashboard"), disabled: groups.length >= LIMITS.maxDashboards, tip: "A titled group of panels with a shared time range. You can also drag one chart onto the middle of another." },
    { id: "data", group: "data", label: `Data (${datasets.length})`, icon: "data", onSelect: () => setOverlay("data"), tip: "Add or edit the data the charts use: upload, paste or link a file, and say where it comes from and how often it refreshes." },
  ];
  const draftCount = Object.keys(store.drafts).length;

  const mark = (p) => {
    if (!drag || dropAt?.id !== p.id || isNoop(dropAt)) return null;
    if (dropAt.mode === "combine") return <span className="drop-zone" aria-hidden="true"><span>Make a dashboard</span></span>;
    if (dropAt.mode === "into") return <span className="drop-zone drop-zone--into" aria-hidden="true"><span>Add to dashboard</span></span>;
    return <span className={`drop-mark drop-mark--${dropAt.axis} drop-mark--${dropAt.mode}`} aria-hidden="true" />;
  };
  const cellProps = (p, extra = "") => ({
    "data-panel-id": p.id,
    className: `alcf-viz-dashboard__cell alcf-viz-dashboard__cell--s${shareOf(dashboard, p)} canvas__cell${extra}${selectedId === p.id ? " is-selected" : ""}${drag?.id === p.id ? " is-dragging" : ""}`,
    onClick: (e) => { e.stopPropagation(); setSelectedId(p.id); },
    onDoubleClick: (e) => { e.stopPropagation(); setEditingId(p.id); },
    onDragOver: (e) => onCellDragOver(e, p),
  });
  const cellToolbar = (p) => {
    const errors = issuesFor(p.id).filter((x) => x.level === "error").length;
    const ws = widthsWithin(containerCols(dashboard, p));
    const sibs = siblingsOf(dashboard.panels, p);
    const k = sibs.indexOf(p);
    const stop = (fn) => (e) => { e.stopPropagation(); fn(); };
    return (
      <div className="cell-toolbar" role="toolbar" aria-label={`${isGroup(p) ? "Dashboard" : "Panel"}: ${nameOf(p)}`}>
        <span className="cell-toolbar__handle" draggable onDragStart={(e) => { e.stopPropagation(); setDrag({ id: p.id }); e.dataTransfer.effectAllowed = "move"; e.dataTransfer.setData("text/plain", p.id); }} onDragEnd={endDrag} title={isGroup(p) ? "Drag to move the dashboard" : "Drag to move. Drop on the middle of another chart to make a dashboard."}><Icon name="drag" /></span>
        <span className="cell-toolbar__name">{isGroup(p) ? "Dashboard · " : ""}{effectiveWidth(dashboard, p)}/6{errors ? <span className="cell-toolbar__err"> · {errors} needed</span> : null}</span>
        <IconButton icon="left" label="Move earlier" onClick={stop(() => moveBy(p, -1))} disabled={k <= 0} />
        <IconButton icon="right" label="Move later" onClick={stop(() => moveBy(p, 1))} disabled={k === sibs.length - 1} />
        {ws.length > 1 ? <IconButton icon="width" label="Change width" onClick={stop(() => cycleWidth(p))} /> : null}
        <IconButton icon="copy" label="Duplicate" onClick={stop(() => duplicate(p))} disabled={isGroup(p) ? groups.length >= LIMITS.maxDashboards || content.length + childrenOf(dashboard.panels, p.id).length > LIMITS.maxPanels : atMax} />
        {isGroup(p) ? <IconButton icon="ungroup" label="Ungroup (keep its panels)" onClick={stop(() => ungroup(p))} /> : null}
        <IconButton icon="trash" label={isGroup(p) ? "Remove the dashboard and its panels" : "Remove"} onClick={stop(() => remove(p))} />
        <Button size="sm" icon="edit" onClick={stop(() => setEditingId(p.id))}>Edit</Button>
      </div>
    );
  };
  const panelCell = (p, timeRange) => (
    <div key={p.id} {...cellProps(p)}>
      {mark(p)}
      {cellToolbar(p)}
      <PanelView panel={p} dataset={dashboard.datasets[p.datasetId]} surface={dashboard.surface} timeRange={timeRange} />
    </div>
  );
  const groupCell = (g) => {
    const kids = childrenOf(dashboard.panels, g.id);
    const range = g.transform.timeRange;
    return (
      <div key={g.id} {...cellProps(g, " canvas__cell--group")}>
        {mark(g)}
        {cellToolbar(g)}
        <section className="alcf-viz-group" aria-label={nameOf(g)}>
          {g.title ? <header className="alcf-viz-group__header"><h2 className="alcf-viz-group__title">{g.title}</h2></header> : null}
          {kids.some(datedX) ? (
            <div className="alcf-viz-filter">
              <label className="alcf-viz-filter__label"><span>Time range</span>
                <select className="alcf-viz-filter__select" value={range} onChange={(e) => setGroupRange(g, e.target.value)} onClick={(e) => e.stopPropagation()}>
                  {Object.entries(TIME_RANGES).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                </select>
              </label>
            </div>
          ) : null}
          <div className="alcf-viz-group__grid">
            {kids.length ? kids.map((c) => panelCell(c, range)) : <p className="group-empty">Drag charts here, or select this dashboard and choose Add.</p>}
          </div>
        </section>
      </div>
    );
  };

  return (
    <div className={`builder${aiOpen ? " builder--ai" : ""}`}>
      <div className="builder__main" ref={mainRef}>
        <section className="toolbar" aria-label="Draft">
          <div className="toolbar__row">
            <div className="doc-head">
              <button type="button" className="doc-head__drafts" onClick={() => setOverlay("drafts")} aria-label={`Drafts: ${draftCount} saved in this browser`} title="Drafts">
                {/* Drawn edge to edge in its box, so 1ex tall is the title's x-height. */}
                <svg className="doc-head__icon" viewBox="0 0 12 14" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" aria-hidden="true"><path d="M1 0.8h6.6L11 4.2V13.2H1zM7.4 0.8v3.6H11" /></svg>
              </button>
              <input className="toolbar__title" aria-label="Draft title" value={dashboard.title} onChange={(e) => update({ title: e.target.value }, { label: "Rename", skipHistory: true })} />
            </div>
            {hasPanels ? <CheckButton issues={validation.issues} /> : null}
            <div className="toolbar__actions">
              <MenuButton label="Add" icon="plus" items={addItems} caret={false} buttonClassName="pill" />
              <button type="button" className="pill" onClick={() => setOverlay("submit")} disabled={!content.length} title={content.length ? "Run the design check, then email the package to the communications lead and the web developer." : "Add a chart first."}>
                <Icon name="mail" /><span>Approve</span>
              </button>
              {/* Circles that open into labelled pills on hover or keyboard focus. */}
              <button type="button" className="pill pill--expand" onClick={() => setOverlay("share")}>
                <Icon name="swap" /><span className="pill__label">Import and export</span>
              </button>
              <button type="button" ref={aiToggleRef} className="pill pill--expand" onClick={() => setAssistant(!aiOpen)} aria-pressed={aiOpen} aria-controls="assistant-panel">
                <Icon name="sparkle" /><span className="pill__label">Assistant</span>
              </button>
            </div>
          </div>
        </section>

        <PageStage view={view} setView={setView} dashboard={dashboard} update={update}>
          {!hasPanels ? (
            <EmptyState
              hasData={datasets.length > 0}
              onAddData={() => setOverlay("data")}
              onAddPanel={() => addPanel("chart")}
              onStarter={() => update((d) => starterDashboard(d), { label: "Load example" })}
              onAsk={() => setAssistant(true)}
            />
          ) : (
            <section className={`alcf-viz-dashboard alcf-viz-dashboard--${dashboard.layout}${drag ? " is-drag" : ""}`} data-surface={dashboard.surface} aria-label={`Preview: ${dashboard.title}`}
              onClick={() => setSelectedId(null)}
              onDragOver={() => { if (dropAt) setDropAt(null); }}
              onDrop={(e) => { e.preventDefault(); applyDrop(); endDrag(); }}>
              <div className="alcf-viz-dashboard__grid">
                {topLevel(dashboard.panels).map((p) => (isGroup(p) ? groupCell(p) : panelCell(p)))}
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

      {editing && isGroup(editing) ? (
        <GroupEditor
          group={editing}
          dashboard={dashboard}
          onSave={(g) => { update((d) => { const i = d.panels.findIndex((x) => x.id === g.id); if (i >= 0) d.panels[i] = g; return d; }, { label: "Edit dashboard" }); setEditingId(null); }}
          onCancel={() => setEditingId(null)}
        />
      ) : editing ? (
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
      {overlay === "share" ? <ShareDialog dashboard={dashboard} store={store} onOpenData={() => setOverlay("data")} onClose={() => setOverlay(null)} /> : null}
    </div>
  );
}

// A dashboard's settings: its heading, its width on the page and the time range its charts open on.
function GroupEditor({ group, dashboard, onSave, onCancel }) {
  const [draft, setDraft] = useState(() => structuredClone(group));
  const cols = LAYOUT_COLUMNS[dashboard.layout] || 6;
  const ws = widthsWithin(cols);
  const kids = childrenOf(dashboard.panels, group.id);
  const titleMissing = !draft.title.trim();
  return (
    <Modal title="Dashboard" onClose={onCancel} size="sm" footer={<>
      <Button onClick={onCancel}>Cancel</Button>
      <Button variant="primary" onClick={() => onSave(draft)} disabled={titleMissing}>Save</Button>
    </>}>
      <p className="muted">A titled group of panels. It holds {kids.length ? `${kids.length} panel${kids.length === 1 ? "" : "s"}` : "no panels yet"}; drag panels in or out on the page.</p>
      <Field label="Title" hint="Shown as the heading above its panels, with the site's section rule. Sentence case.">{(id) => <input id={id} className="input" maxLength={LIMITS.titleMax} value={draft.title} onChange={(e) => setDraft({ ...draft, title: e.target.value })} autoFocus />}</Field>
      {ws.length > 1
        ? <Field label="Width" hint="Site columns out of 6. Its panels share this width.">{(id) => <Select id={id} value={String(fitWidth(draft.width, cols))} onChange={(v) => setDraft({ ...draft, width: Number(v) })} options={ws.map((w) => ({ value: String(w), label: `${w}/6` }))} />}</Field>
        : <p className="opt-help muted">At {cols}/6 columns a dashboard takes the full width.</p>}
      <Field label="Time range" hint="What charts with dates show at first. Readers can change it on the page.">{(id) => <Select id={id} value={draft.transform.timeRange} onChange={(v) => setDraft({ ...draft, transform: { ...draft.transform, timeRange: v } })} options={Object.entries(TIME_RANGES).map(([value, label]) => ({ value, label }))} />}</Field>
    </Modal>
  );
}

// The page as the site lays it out: the site's 6-column grid (24px gutters, 28px margins,
// 1500px maximum) and the widget in its placement column with its background color. Nothing
// else from the page is drawn. At Fit the page fills the whole area under the toolbar; at a device
// width it sits in a gray frame (all four sides), scaled to fit and as tall as the area.
function PageStage({ view, setView, dashboard, update, children }) {
  const stageRef = useRef(null);
  const pageRef = useRef(null);
  const [box, setBox] = useState({ w: 0, h: 0, bar: 0 });
  const [pageH, setPageH] = useState(0);
  // Display options picked from at least once. Background and Columns count per draft, Viewport for
  // the session. Keyed "draftId:Background", "draftId:Columns" and "Viewport".
  const [picked, setPicked] = useState({});
  useLayoutEffect(() => {
    const stage = stageRef.current;
    const scroller = stage.parentElement; // .builder__main
    const toolbar = scroller.querySelector(".toolbar");
    const measure = () => setBox({ w: Math.floor(stage.clientWidth), h: Math.max(0, scroller.clientHeight - (toolbar?.offsetHeight || 0)), bar: toolbar?.offsetHeight || 0 });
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
  const gutter = fit ? 0 : PREVIEW_GUTTER * 2; // gray frame around a device-width page
  const pageW = fit ? box.w : view;
  const scale = fit || !ready ? 1 : Math.min(1, (box.w - gutter) / view);
  const bandFull = dashboard.layout === "full" && dashboard.surface !== "light";
  // Each select reads as its name until something is picked from it, then as the picked value, the
  // default included ("White", not "Background"). Until then a hidden placeholder option is
  // selected, so picking the default is a real change and is noticed. The native select sits
  // invisibly over the text, so it still opens the system list. Every select
  // holds an invisible copy of all names and values, so all three are as wide as the longest and
  // never change width.
  const opts = [
    { label: "Background", key: `${dashboard.id}:Background`, value: dashboard.surface, fallback: "light", onChange: (v) => update({ surface: v }, { label: "Change background" }), options: Object.entries(BACKGROUNDS).map(([value, b]) => ({ value, label: b.label })) },
    { label: "Columns", key: `${dashboard.id}:Columns`, value: dashboard.layout, fallback: "full", onChange: (v) => update({ layout: v }, { label: "Change columns" }), options: Object.entries(LAYOUTS).map(([value, label]) => ({ value, label })) },
    { label: "Viewport", key: "Viewport", value: view, fallback: "fit", onChange: (v) => setView(v === "fit" ? "fit" : Number(v)), options: VIEWS.map((v) => ({ value: v.id, label: v.label })) },
  ];
  const sizes = [...new Set(opts.flatMap((o) => [o.label, ...o.options.map((x) => x.label)]))];
  const opt = ({ label, key, value, fallback, onChange, options }) => {
    const showName = !picked[key] && String(value) === String(fallback);
    const shown = showName ? label : options.find((o) => String(o.value) === String(value))?.label;
    // Picking the value already in effect only marks the pick: no change, so no undo step.
    const pick = (v) => { setPicked((p) => (p[key] ? p : { ...p, [key]: true })); if (v !== String(value)) onChange(v); };
    return (
      <label key={label} className="display-opt">
        <span className="display-opt__box" aria-hidden="true">
          {sizes.map((t) => <span key={t} className="display-opt__sizer">{t}</span>)}
          <span className="display-opt__text">{shown}</span>
        </span>
        <select aria-label={label} value={showName ? "" : String(value)} onChange={(e) => pick(e.target.value)}>
          {showName ? <option value="" disabled hidden>{label}</option> : null}
          {options.map((o) => <option key={o.value} value={String(o.value)}>{o.label}</option>)}
        </select>
      </label>
    );
  };
  return (
    <section className={`stage${fit ? " stage--fit" : ""}`} ref={stageRef} aria-label="Page preview" style={{ "--toolbar-h": `${box.bar}px` }}>
      {/* Stays at the top right of the visible area while the page scrolls under it. */}
      <div className="stage__opts">
        <div className="display-opts" role="group" aria-label="Display options">
          {opts.map(opt)}
        </div>
      </div>
      {ready ? (
        <div className="stage__scaler" style={scale < 1 ? { width: pageW * scale, height: Math.max(pageH * scale, box.h - gutter) } : { width: pageW }}>
          <div ref={pageRef} className={`stage__page alcf-page alcf-page--${dashboard.layout}${bandFull ? " alcf-page--band" : ""}`} data-surface={dashboard.surface}
            style={{ width: pageW, minHeight: (box.h - gutter) / scale, transform: scale < 1 ? `scale(${scale})` : undefined }}>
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
        <li><strong>Add panels.</strong> Pick a chart type, choose fields, and arrange panels on the site's 6-column grid. Add a text panel for an intro. To group charts under one heading, drag one onto the middle of another, or add a dashboard. Or describe what you want to the assistant.</li>
        <li><strong>Check, then approve.</strong> This view shows the page's background and column width; change them, or the viewport, at the top right. Then send it to the web team with Approve.</li>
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
      <p className="muted">Drafts are saved in this browser only. To keep a copy or move one to another computer, use Import and export (the arrows button) › Chart Builder file.</p>
      <ul className="draft-list">
        {entries.map(([id, d]) => (
          <li key={id} className={id === store.currentId ? "is-current" : ""}>
            <button type="button" className="draft-list__open" onClick={() => { store.openDraft(id); onClose(); }}>
              <strong>{d.dashboard.title || "Untitled"}</strong>
              <span className="muted">{(d.dashboard.panels || []).filter((p) => p.type !== "dashboard").length} panels · {STATUS_LABEL[d.status] || "Draft"} · {d.updatedAt ? new Date(d.updatedAt).toLocaleString() : ""}</span>
            </button>
            <IconButton icon="trash" label={`Delete ${d.dashboard.title}`} onClick={() => { if (confirm(`Delete "${d.dashboard.title}"? This cannot be undone.`)) store.deleteDraft(id); }} />
          </li>
        ))}
      </ul>
    </Modal>
  );
}
