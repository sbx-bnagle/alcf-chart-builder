// Cmd/Ctrl+Z undo, Shift+Cmd/Ctrl+Z (or Ctrl+Y) redo, for the builder and for each editor.
//
// Which history a press goes to:
// - The builder's shortcut works while no editor or dialog is open; an editor's works while it is
//   the topmost dialog. Dialogs without their own history leave the keys to the browser.
// - On a select, checkbox, button or the page itself, the press undoes the last change.
// - In a text field, the browser undoes the typing first. Once the field is back to how it was
//   when it got focus (or the browser had nothing to undo), the press undoes the change before.
import { useCallback, useEffect, useRef, useState } from "react";

const TEXT_TYPES = new Set(["text", "search", "url", "email", "tel", "password", "number"]);
export const isTextEntry = (el) =>
  !!el && (el.isContentEditable || el.tagName === "TEXTAREA" || (el.tagName === "INPUT" && TEXT_TYPES.has(el.type)));
const valueOf = (el) => (el.isContentEditable ? el.textContent : el.value);

// Per text field: its value when it got focus (the baseline), whether the browser holds a redo for
// it, and whether a step taken here may have changed its value (then the baseline is re-read at the
// next key press or typing, once the page has redrawn).
const fields = new WeakMap();
const fieldState = (el) => {
  let st = fields.get(el);
  if (!st) fields.set(el, (st = { baseline: valueOf(el), redo: false, stale: false }));
  if (st.stale) Object.assign(st, { baseline: valueOf(el), stale: false });
  return st;
};
let focusSerial = 0;
if (typeof document !== "undefined") {
  document.addEventListener("focusin", (e) => {
    focusSerial += 1;
    if (isTextEntry(e.target)) fields.set(e.target, { baseline: valueOf(e.target), redo: false, stale: false });
  }, true);
  // Also catches a field that got focus while the window was in the background (no focusin).
  document.addEventListener("beforeinput", (e) => { if (isTextEntry(e.target)) fieldState(e.target); }, true);
  document.addEventListener("input", (e) => {
    const st = fields.get(e.target);
    if (st) st.redo = e.inputType === "historyUndo" || (e.inputType === "historyRedo" && st.redo);
  }, true);
}

// Key for one run of typing: the same field in the same stay of focus. Updates that share a key
// make one undo step. Null when focus is not in a text field, so each change is its own step.
export function editKey(name) {
  return typeof document !== "undefined" && isTextEntry(document.activeElement) ? `${name}:${focusSerial}` : null;
}

export function shortcutOf(e) {
  if (!(e.metaKey || e.ctrlKey) || e.altKey) return null;
  // Letter keys by character; by key position on layouts without Latin letters.
  const k = /^[a-z]$/i.test(e.key) ? e.key.toLowerCase() : (e.code || "").replace(/^Key/, "").toLowerCase();
  if (k === "z") return e.shiftKey ? "redo" : "undo";
  if (k === "y" && e.ctrlKey && !e.metaKey && !e.shiftKey) return "redo";
  return null;
}

const topDialog = () => {
  const all = document.querySelectorAll('[aria-modal="true"]');
  return all[all.length - 1] || null;
};

// scopeRef: an element inside the editor's dialog, or null for the builder (no dialog open).
export function useUndoKeys(scopeRef, { undo, redo }) {
  useEffect(() => {
    const run = (action) => {
      (action === "redo" ? redo : undo)();
      // The focused field's value may change with the step: count its typing from there.
      const el = document.activeElement;
      if (isTextEntry(el)) Object.assign(fieldState(el), { redo: false, stale: true });
    };
    const onKey = (e) => {
      const action = shortcutOf(e);
      if (!action) return;
      const top = topDialog();
      if (scopeRef) {
        const own = scopeRef.current?.closest('[aria-modal="true"]');
        if (!own || own !== top || !(own.contains(e.target) || e.target === document.body)) return;
      } else if (top) return;
      const el = e.target;
      if (isTextEntry(el)) {
        const st = fieldState(el);
        const nativeFirst = action === "undo" ? valueOf(el) !== st.baseline : st.redo;
        if (nativeFirst) {
          // Let the browser step through the typing; if it had nothing left, take the step here.
          const before = valueOf(el);
          setTimeout(() => {
            if (valueOf(el) !== before) return;
            if (action === "redo") st.redo = false;
            run(action);
          }, 0);
          return;
        }
      }
      e.preventDefault();
      run(action);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [scopeRef, undo, redo]);
}

// useState with undo history, for an editor's working copy. set(next, key): updates that share a
// key make one step (see editKey); typing back to where that step began removes it.
export function useUndoable(init, limit = 100) {
  const [h, setH] = useState(() => ({ past: [], present: typeof init === "function" ? init() : init, future: [], key: null }));
  const set = useCallback((updater, key = null) => setH((s) => {
    const next = typeof updater === "function" ? updater(s.present) : updater;
    if (next === s.present) return s;
    if (key && s.key === key && s.past.length) {
      const back = JSON.stringify(next) === JSON.stringify(s.past.at(-1));
      return back ? { ...s, past: s.past.slice(0, -1), present: next, key: null } : { ...s, present: next, future: [] };
    }
    return { past: [...s.past.slice(-limit + 1), s.present], present: next, future: [], key };
  }), [limit]);
  const undo = useCallback(() => setH((s) => (s.past.length
    ? { past: s.past.slice(0, -1), present: s.past.at(-1), future: [s.present, ...s.future], key: null } : s)), []);
  const redo = useCallback(() => setH((s) => (s.future.length
    ? { past: [...s.past, s.present], present: s.future[0], future: s.future.slice(1), key: null } : s)), []);
  const history = useRef({ undo, redo }).current;
  return [h.present, set, history];
}
