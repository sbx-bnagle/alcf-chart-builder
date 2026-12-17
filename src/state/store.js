// Builder state: the current dashboard with undo/redo, plus drafts kept in this browser (localStorage).
import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from "react";
import { defaultDashboard, normalizeDashboard } from "../viz/spec.js";

const KEY = "alcf-viz-builder:v1";
const HISTORY = 60;
const now = () => new Date().toISOString();

function readStore() {
  try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; }
}
function writeStore(store) {
  try { localStorage.setItem(KEY, JSON.stringify(store)); return null; }
  catch (e) { return e?.name === "QuotaExceededError" ? "This browser's storage is full, so recent changes may not be saved. Remove unused datasets or drafts." : String(e); }
}

function init() {
  const s = readStore();
  const drafts = s.drafts || {};
  let currentId = s.currentId && drafts[s.currentId] ? s.currentId : null;
  if (!currentId) {
    const d = defaultDashboard();
    drafts[d.id] = { dashboard: d, status: "draft", updatedAt: now() };
    currentId = d.id;
  }
  return { drafts, currentId, prefs: s.prefs || {}, past: [], future: [] };
}

function reducer(state, action) {
  const cur = state.drafts[state.currentId];
  switch (action.type) {
    case "update": {
      const prev = normalizeDashboard(cur.dashboard);
      const next = normalizeDashboard(typeof action.change === "function" ? action.change(structuredClone(prev)) : { ...prev, ...action.change });
      const status = cur.status === "submitted" ? "edited" : cur.status || "draft";
      return {
        ...state,
        drafts: { ...state.drafts, [state.currentId]: { ...cur, dashboard: next, status, updatedAt: now() } },
        past: action.skipHistory ? state.past : [...state.past.slice(-HISTORY + 1), { dashboard: prev, label: action.label || "Edit" }],
        future: action.skipHistory ? state.future : [],
      };
    }
    case "undo": {
      const last = state.past.at(-1);
      if (!last) return state;
      return { ...state, drafts: { ...state.drafts, [state.currentId]: { ...cur, dashboard: last.dashboard } }, past: state.past.slice(0, -1), future: [{ dashboard: cur.dashboard, label: last.label }, ...state.future] };
    }
    case "redo": {
      const [next, ...rest] = state.future;
      if (!next) return state;
      return { ...state, drafts: { ...state.drafts, [state.currentId]: { ...cur, dashboard: next.dashboard } }, past: [...state.past, { dashboard: cur.dashboard, label: next.label }], future: rest };
    }
    case "new": {
      const d = normalizeDashboard(action.dashboard || defaultDashboard());
      return { ...state, drafts: { ...state.drafts, [d.id]: { dashboard: d, status: "draft", updatedAt: now() } }, currentId: d.id, past: [], future: [] };
    }
    case "open":
      return state.drafts[action.id] ? { ...state, currentId: action.id, past: [], future: [] } : state;
    case "delete": {
      const { [action.id]: _removed, ...rest } = state.drafts;
      if (!Object.keys(rest).length) { const d = defaultDashboard(); rest[d.id] = { dashboard: d, status: "draft", updatedAt: now() }; }
      const currentId = action.id === state.currentId ? Object.keys(rest)[0] : state.currentId;
      return { ...state, drafts: rest, currentId, past: action.id === state.currentId ? [] : state.past, future: action.id === state.currentId ? [] : state.future };
    }
    case "submitted":
      return { ...state, drafts: { ...state.drafts, [state.currentId]: { ...cur, status: "submitted", submittedAt: now() } } };
    case "pref":
      return { ...state, prefs: { ...state.prefs, [action.key]: action.value } };
    default:
      return state;
  }
}

export function useBuilderStore() {
  const [state, dispatch] = useReducer(reducer, undefined, init);
  const [storageError, setStorageError] = useState(null);
  const saveTimer = useRef(null);
  const { drafts, currentId, prefs, past, future } = state;

  useEffect(() => {
    clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(() => setStorageError(writeStore({ drafts, currentId, prefs })), 300);
    return () => clearTimeout(saveTimer.current);
  }, [drafts, currentId, prefs]);

  const dashboard = useMemo(() => normalizeDashboard(drafts[currentId]?.dashboard), [drafts, currentId]);

  return {
    dashboard,
    update: useCallback((change, meta = {}) => dispatch({ type: "update", change, ...meta }), []),
    undo: useCallback(() => dispatch({ type: "undo" }), []),
    redo: useCallback(() => dispatch({ type: "redo" }), []),
    canUndo: past.length > 0, canRedo: future.length > 0,
    undoLabel: past.at(-1)?.label, redoLabel: future[0]?.label,
    drafts, currentId,
    status: drafts[currentId]?.status || "draft",
    submittedAt: drafts[currentId]?.submittedAt,
    newDraft: useCallback((d) => dispatch({ type: "new", dashboard: d }), []),
    openDraft: useCallback((id) => dispatch({ type: "open", id }), []),
    deleteDraft: useCallback((id) => dispatch({ type: "delete", id }), []),
    markSubmitted: useCallback(() => dispatch({ type: "submitted" }), []),
    prefs,
    setPref: useCallback((key, value) => dispatch({ type: "pref", key, value }), []),
    storageError,
  };
}
