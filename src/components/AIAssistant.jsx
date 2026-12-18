// Chat panel beside the canvas. Requests go to Claude; every proposed panel is validated
// against the design system, applied, and can be undone in one click.
import { useEffect, useRef, useState } from "react";
import { config } from "../config.js";
import { AssistantError, applyResult, askAssistant, describeChange } from "../ai/assistant.js";
import { normalizeDashboard } from "../viz/spec.js";
import { Button, Field, Icon, IconButton, IssueList, Select } from "./ui.jsx";

const STARTERS_NO_DATA = [
  "What kind of data should I gather for a page about system usage?",
  "Which chart works best for showing allocation shares?",
];
const STARTERS = [
  "Suggest the best way to show this data",
  "Build a dashboard with the key numbers first",
  "Make the selected chart clearer",
  "Turn this into a single headline stat",
];

export default function AIAssistant({ dashboard, selectedId, onApply, prefs, setPref, onClose, onOpenData }) {
  const [log, setLog] = useState([]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [showSettings, setShowSettings] = useState(!prefs.apiKey);
  const abortRef = useRef(null);
  const logRef = useRef(null);
  const hasData = Object.keys(dashboard.datasets).length > 0;
  const model = prefs.aiModel || config.ai.defaultModel;
  const effort = prefs.aiEffort || config.ai.defaultEffort;

  // Scroll the log itself; scrollIntoView would also scroll the sliding container.
  useEffect(() => { const el = logRef.current; if (el) el.scrollTop = el.scrollHeight; }, [log, busy]);

  const send = async (text) => {
    const prompt = text.trim();
    if (!prompt || busy) return;
    if (!prefs.apiKey) { setShowSettings(true); return; }
    setInput("");
    const history = log.filter((m) => m.role === "user" || (m.role === "assistant" && m.content)).map((m) => ({ role: m.role, content: m.content }));
    setLog((l) => [...l, { role: "user", content: prompt }]);
    setBusy(true);
    const controller = new AbortController();
    abortRef.current = controller;
    try {
      const { result } = await askAssistant({ apiKey: prefs.apiKey, model, effort, dashboard, selectedId, history, prompt, signal: controller.signal });
      const changesSettings = !!(result.dashboard.title?.trim() || result.dashboard.surface !== "keep" || result.dashboard.layout !== "keep");
      const change = describeChange(result) || (changesSettings ? "Changed the draft's settings" : null);
      const snap = {};
      if (change) onApply((d) => { snap.before = d; snap.after = normalizeDashboard(applyResult(d, result)); return snap.after; }, `Assistant: ${change.toLowerCase()}`);
      setLog((l) => [...l, { role: "assistant", content: result.reply, change, result, snap, undone: false }]);
    } catch (e) {
      const msg = e instanceof AssistantError ? e.message : String(e?.message || e);
      if (e instanceof AssistantError && e.kind === "key") setShowSettings(true);
      setLog((l) => [...l, { role: "error", content: msg }]);
    } finally {
      setBusy(false);
      abortRef.current = null;
    }
  };

  // Undo restores the dashboard as it was before this change, but only if nothing else has
  // changed since; otherwise the toolbar's step-by-step Undo is the safe route.
  const undo = (index) => {
    const { snap } = log[index];
    if (!snap?.before) return;
    if (JSON.stringify(normalizeDashboard(dashboard)) !== JSON.stringify(snap.after)) {
      setLog((l) => [...l, { role: "error", content: "The draft has changed since then. Press Cmd+Z (Ctrl+Z on Windows) to step back." }]);
      return;
    }
    onApply(() => snap.before, "Undo assistant change");
    setLog((l) => l.map((m, i) => (i === index ? { ...m, undone: true } : m)));
  };

  return (
    <aside className="ai" aria-label="Assistant">
      <header className="ai__header">
        <Icon name="sparkle" />
        <h2 className="ai__title">Assistant</h2>
        <div className="toolbar__spacer" />
        <IconButton icon="gear" label="Assistant settings" onClick={() => setShowSettings((s) => !s)} aria-expanded={showSettings} />
        <IconButton icon="close" label="Close assistant" onClick={onClose} />
      </header>

      {showSettings ? (
        <div className="ai__settings">
          <Field label="Anthropic API key" hint="Stored in this browser only and sent only to the Claude API. Use a key with a spending limit. A shared sign-on will replace this.">
            {(id) => <input id={id} className="input" type="password" autoComplete="off" spellCheck={false} value={prefs.apiKey || ""} onChange={(e) => setPref("apiKey", e.target.value.trim())} placeholder="sk-ant-…" />}
          </Field>
          <Field label="Model">{(id) => <Select id={id} value={model} onChange={(v) => setPref("aiModel", v)} options={config.ai.models.map((m) => ({ value: m.id, label: m.label }))} />}</Field>
          <Field label="Thoroughness" hint="Lower is faster and cheaper; higher thinks longer before answering.">
            {(id) => <Select id={id} value={effort} onChange={(v) => setPref("aiEffort", v)} options={[{ value: "low", label: "Fast (low)" }, { value: "medium", label: "Balanced (medium)" }, { value: "high", label: "Thorough (high)" }]} />}
          </Field>
          <p className="ai__fine">If Opus or Sonnet declines a request, it is retried automatically on another Claude model (server-side refusal fallback). The assistant can only choose from the ALCF chart types, widths and color schemes, and every panel it makes is checked by the same design-system validator as hand-built panels.</p>
          <div className="row row--end">
            {prefs.apiKey ? <Button size="sm" onClick={() => setPref("apiKey", "")}>Remove key</Button> : null}
            <Button size="sm" variant="primary" onClick={() => setShowSettings(false)} disabled={!prefs.apiKey}>Done</Button>
          </div>
        </div>
      ) : null}

      <div className="ai__log" aria-live="polite" ref={logRef}>
        {!log.length ? (
          <div className="ai__intro">
            <p>Describe the chart or dashboard you want, or ask which chart fits your data. The assistant builds it here using the ALCF design system; you can then adjust anything in the editor.</p>
            {!hasData ? <p className="muted">No data yet. <button type="button" className="linkish" onClick={onOpenData}>Add data</button> so the assistant can build charts from it.</p> : null}
            <div className="ai__suggestions">
              {(hasData ? STARTERS : STARTERS_NO_DATA).map((s) => <button key={s} type="button" className="suggestion" onClick={() => send(s)} disabled={busy}>{s}</button>)}
            </div>
          </div>
        ) : null}
        {log.map((m, i) => (
          <div key={i} className={`msg msg--${m.role}`}>
            {m.role === "error" ? <p role="alert"><Icon name="alert" /> {m.content}</p> : <p>{m.content}</p>}
            {m.change ? (
              <div className="msg__change">
                <div className="msg__change-head">
                  <span><Icon name={m.undone ? "undo" : "check"} /> {m.undone ? `Undone: ${m.change.toLowerCase()}` : m.change}</span>
                  {!m.undone && i === lastChangeIndex(log) ? <Button size="sm" icon="undo" onClick={() => undo(i)}>Undo</Button> : null}
                </div>
                {m.result.panels.some((p) => p.issues.length) ? (
                  <details>
                    <summary>Design check ({m.result.panels.reduce((n, p) => n + p.issues.length, 0)})</summary>
                    {m.result.panels.map((p) => p.issues.length ? <div key={p.panel.id}><p className="msg__panel-name">{p.panel.title || "Untitled"}</p><IssueList issues={p.issues} /></div> : null)}
                  </details>
                ) : null}
              </div>
            ) : null}
            {m.result?.suggestions?.length && i === log.length - 1 ? (
              <div className="ai__suggestions">
                {m.result.suggestions.map((s) => <button key={s} type="button" className="suggestion" onClick={() => send(s)} disabled={busy}>{s}</button>)}
              </div>
            ) : null}
          </div>
        ))}
        {busy ? <div className="msg msg--assistant msg--busy"><span className="dots" aria-label="Working" /> Working… <button type="button" className="linkish" onClick={() => abortRef.current?.abort()}>Stop</button></div> : null}
      </div>

      <form className="ai__input" onSubmit={(e) => { e.preventDefault(); send(input); }}>
        <label className="visually-hidden" htmlFor="ai-prompt">Message the assistant</label>
        <textarea
          id="ai-prompt"
          className="input"
          rows={3}
          value={input}
          placeholder={selectedId ? "Ask about the selected panel, or the whole draft…" : "For example: Show monthly node-hours by system, with availability as a headline number"}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(input); } }}
        />
        <Button type="submit" variant="primary" icon="send" disabled={busy || !input.trim()}>Send</Button>
      </form>
    </aside>
  );
}

function lastChangeIndex(log) {
  for (let i = log.length - 1; i >= 0; i--) if (log[i].change && !log[i].undone) return i;
  return -1;
}
