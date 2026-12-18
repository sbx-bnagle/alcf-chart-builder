import { test } from "node:test";
import assert from "node:assert/strict";
import { reducer } from "../src/state/store.js";
import { shortcutOf } from "../src/components/useUndoKeys.js";
import { defaultDashboard } from "../src/viz/spec.js";

const start = () => {
  const d = defaultDashboard();
  return { drafts: { [d.id]: { dashboard: d, status: "draft" } }, currentId: d.id, prefs: {}, past: [], future: [], lastKey: null };
};
const title = (s) => s.drafts[s.currentId].dashboard.title;
const type = (s, text, key) => reducer(s, { type: "update", change: { title: text }, label: "Rename", coalesce: key });

test("a run of typing in one field is one undo step", () => {
  let s = start();
  const before = title(s);
  s = type(s, "A", "title:1");
  s = type(s, "AB", "title:1");
  s = type(s, "ABC", "title:1");
  assert.equal(s.past.length, 1);
  s = reducer(s, { type: "undo" });
  assert.equal(title(s), before);
  s = reducer(s, { type: "redo" });
  assert.equal(title(s), "ABC");
});

test("a new stay of focus starts a new step; other changes are steps of their own", () => {
  let s = start();
  s = type(s, "A", "title:1");
  s = reducer(s, { type: "update", change: { surface: "navy" }, label: "Change background" });
  s = type(s, "AB", "title:1"); // same key, but not the last change: a new step
  s = type(s, "ABC", "title:2");
  assert.equal(s.past.length, 4);
});

test("typing back to where the run began removes its step", () => {
  let s = start();
  s = reducer(s, { type: "update", change: { surface: "navy" }, label: "Change background" });
  const before = title(s);
  s = type(s, `${before}x`, "title:3");
  assert.equal(s.past.length, 2);
  s = type(s, before, "title:3");
  assert.equal(s.past.length, 1);
  s = reducer(s, { type: "undo" });
  assert.equal(s.drafts[s.currentId].dashboard.surface, "light");
});

test("undo and redo shortcuts", () => {
  const k = (key, mods = {}) => shortcutOf({ key, code: "", metaKey: false, ctrlKey: false, shiftKey: false, altKey: false, ...mods });
  assert.equal(k("z", { metaKey: true }), "undo");
  assert.equal(k("z", { ctrlKey: true }), "undo");
  assert.equal(k("Z", { metaKey: true, shiftKey: true }), "redo");
  assert.equal(k("y", { ctrlKey: true }), "redo");
  assert.equal(k("y", { metaKey: true }), null); // Cmd+Y stays the browser's
  assert.equal(k("z"), null);
  assert.equal(k("z", { metaKey: true, altKey: true }), null);
  assert.equal(shortcutOf({ key: "я", code: "KeyZ", metaKey: true, ctrlKey: false, shiftKey: false, altKey: false }), "undo");
});
