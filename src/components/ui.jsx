// Small shared UI pieces for the builder (not part of the widget output).
import { Fragment, useEffect, useId, useRef, useState } from "react";

const PATHS = {
  plus: "M12 5v14M5 12h14",
  edit: "M4 20h4L19 9l-4-4L4 16v4zM14 6l4 4",
  copy: "M8 8h11v11H8zM5 16V5h11",
  trash: "M5 7h14M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3",
  left: "M15 18l-6-6 6-6",
  right: "M9 18l6-6-6-6",
  drag: "M9 6h.01M15 6h.01M9 12h.01M15 12h.01M9 18h.01M15 18h.01",
  close: "M6 6l12 12M18 6L6 18",
  undo: "M9 14L4 9l5-5M4 9h10a6 6 0 010 12h-3",
  redo: "M15 14l5-5-5-5M20 9H10a6 6 0 000 12h3",
  data: "M4 6c0-1.7 3.6-3 8-3s8 1.3 8 3-3.6 3-8 3-8-1.3-8-3zM4 6v12c0 1.7 3.6 3 8 3s8-1.3 8-3V6M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3",
  eye: "M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12zM12 15a3 3 0 100-6 3 3 0 000 6z",
  send: "M4 12l16-8-6 16-2-6-8-2z",
  sparkle: "M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8zM19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8z",
  check: "M5 12l5 5L20 7",
  alert: "M12 8v5M12 16h.01M10.3 3.9L2.5 17.5A2 2 0 004.2 20.5h15.6a2 2 0 001.7-3L13.7 3.9a2 2 0 00-3.4 0z",
  info: "M12 11v6M12 7h.01M12 22a10 10 0 100-20 10 10 0 000 20z",
  width: "M3 12h18M7 8l-4 4 4 4M17 8l4 4-4 4",
  mail: "M3 6h18v12H3zM3 7l9 6 9-6",
  download: "M12 4v11M7 10l5 5 5-5M5 20h14",
  gear: "M12 15a3 3 0 100-6 3 3 0 000 6zM19.4 15a1.7 1.7 0 00.3 1.8l.1.1a2 2 0 11-2.8 2.8l-.1-.1a1.7 1.7 0 00-1.8-.3 1.7 1.7 0 00-1 1.5V21a2 2 0 11-4 0v-.1a1.7 1.7 0 00-1.1-1.5 1.7 1.7 0 00-1.8.3l-.1.1a2 2 0 11-2.8-2.8l.1-.1a1.7 1.7 0 00.3-1.8 1.7 1.7 0 00-1.5-1H3a2 2 0 110-4h.1a1.7 1.7 0 001.5-1.1 1.7 1.7 0 00-.3-1.8l-.1-.1a2 2 0 112.8-2.8l.1.1a1.7 1.7 0 001.8.3H9a1.7 1.7 0 001-1.5V3a2 2 0 114 0v.1a1.7 1.7 0 001 1.5 1.7 1.7 0 001.8-.3l.1-.1a2 2 0 112.8 2.8l-.1.1a1.7 1.7 0 00-.3 1.8V9a1.7 1.7 0 001.5 1H21a2 2 0 110 4h-.1a1.7 1.7 0 00-1.5 1z",
  file: "M14 3H6v18h12V7zM14 3v4h4",
  refresh: "M20 11a8 8 0 10-2.3 5.7M20 4v7h-7",
  down: "M6 9l6 6 6-6",
  upload: "M12 20V9M7 14l5-5 5 5M5 4h14",
  text: "M5 6h14M12 6v13M9 19h6",
  chart: "M5 20V10M10 20V4M15 20v-7M20 20v-4",
  // Two arrows, left over right: import and export.
  swap: "M20 7H4M8 3L4 7l4 4M4 17h16M16 13l4 4-4 4",
  dashboard: "M3 4h18v16H3zM3 9h18M10 9v11",
  ungroup: "M4 4h7v7H4zM13 13h7v7h-7zM14 4h6v6M4 14v6h6",
};

export function Icon({ name, size = 16, title }) {
  return (
    <svg className="icon" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden={title ? undefined : "true"} role={title ? "img" : undefined}>
      {title ? <title>{title}</title> : null}
      <path d={PATHS[name]} />
    </svg>
  );
}

export function Button({ icon, children, variant = "secondary", size, className = "", ...rest }) {
  return (
    <button type="button" className={`btn btn--${variant}${size ? ` btn--${size}` : ""} ${className}`} {...rest}>
      {icon ? <Icon name={icon} /> : null}
      {children ? <span>{children}</span> : null}
    </button>
  );
}

export function IconButton({ icon, label, ...rest }) {
  return (
    <button type="button" className="icon-btn" aria-label={label} title={label} {...rest}>
      <Icon name={icon} />
    </button>
  );
}

// Menu button: a button that opens a short list of actions. Items that share a `group` sit
// together; a change of group adds space (a separator) between them. Each item can carry a tip,
// shown beside the item on hover and keyboard focus, and read as its description.
// items: [{ id, label, icon, tip, disabled, group, onSelect }]
export function MenuButton({ label, icon, items, variant = "secondary", align = "end", className = "", caret = true, buttonClassName = "" }) {
  const [open, setOpen] = useState(false);
  const wrapRef = useRef(null);
  const btnRef = useRef(null);
  const menuRef = useRef(null);
  const menuId = useId();
  const itemEls = () => [...(menuRef.current?.querySelectorAll('[role="menuitem"]') || [])];
  const close = (refocus) => { setOpen(false); if (refocus) btnRef.current?.focus(); };
  useEffect(() => {
    if (!open) return;
    itemEls()[0]?.focus();
    const onDown = (e) => { if (!wrapRef.current?.contains(e.target)) setOpen(false); };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [open]);
  const onKeyDown = (e) => {
    const els = itemEls();
    const i = els.indexOf(document.activeElement);
    if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); close(true); }
    else if (e.key === "ArrowDown") { e.preventDefault(); els[(i + 1) % els.length]?.focus(); }
    else if (e.key === "ArrowUp") { e.preventDefault(); els[(i - 1 + els.length) % els.length]?.focus(); }
    else if (e.key === "Home") { e.preventDefault(); els[0]?.focus(); }
    else if (e.key === "End") { e.preventDefault(); els.at(-1)?.focus(); }
    else if (e.key === "Tab") setOpen(false);
  };
  return (
    <div className={`menu ${className}`} ref={wrapRef}>
      <button type="button" ref={btnRef} className={buttonClassName || `btn btn--${variant}`} aria-haspopup="menu" aria-expanded={open} aria-controls={open ? menuId : undefined}
        onClick={() => setOpen((o) => !o)}
        onKeyDown={(e) => { if (e.key === "ArrowDown" && !open) { e.preventDefault(); setOpen(true); } }}>
        {icon ? <Icon name={icon} /> : null}
        <span>{label}</span>
        {caret ? <Icon name="down" size={14} /> : null}
      </button>
      {open ? (
        <ul className={`menu__list menu__list--${align}`} role="menu" id={menuId} aria-label={label} ref={menuRef} onKeyDown={onKeyDown}>
          {items.map((it, n) => (
            <Fragment key={it.id}>
            {n > 0 && it.group && it.group !== items[n - 1].group ? <li role="separator" className="menu__sep" /> : null}
            <li role="none" className="menu__entry">
              <button type="button" role="menuitem" className="menu__item" aria-disabled={it.disabled || undefined} aria-describedby={it.tip ? `${menuId}-${it.id}` : undefined}
                onClick={() => { if (it.disabled) return; close(false); it.onSelect(); }}>
                {it.icon ? <Icon name={it.icon} /> : null}
                <span>{it.label}</span>
              </button>
              {it.tip ? <span className="menu__tip" role="tooltip" id={`${menuId}-${it.id}`}>{it.tip}</span> : null}
            </li>
            </Fragment>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

export function Field({ label, hint, children, inline }) {
  const id = useId();
  const child = typeof children === "function" ? children(id) : children;
  return (
    <div className={`field${inline ? " field--inline" : ""}`}>
      <label htmlFor={id} className="field__label">{label}</label>
      {child}
      {hint ? <p className="field__hint">{hint}</p> : null}
    </div>
  );
}

export function Select({ id, value, onChange, options, ...rest }) {
  return (
    <select id={id} className="input" value={value} onChange={(e) => onChange(e.target.value)} {...rest}>
      {options.map((o) => (typeof o === "string" ? <option key={o} value={o}>{o}</option> : <option key={o.value} value={o.value} disabled={o.disabled}>{o.label}</option>))}
    </select>
  );
}

export function Modal({ title, onClose, children, footer, size = "md", labelledBy }) {
  const ref = useRef(null);
  const headingId = useId();
  useEffect(() => {
    const prev = document.activeElement;
    ref.current?.focus();
    const onKey = (e) => { if (e.key === "Escape") onClose?.(); };
    document.addEventListener("keydown", onKey);
    return () => { document.removeEventListener("keydown", onKey); prev?.focus?.(); };
  }, [onClose]);
  return (
    <div className="modal-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose?.(); }}>
      <div className={`modal modal--${size}`} role="dialog" aria-modal="true" aria-labelledby={labelledBy || headingId} tabIndex={-1} ref={ref}>
        <header className="modal__header">
          <h2 id={headingId} className="modal__title">{title}</h2>
          <IconButton icon="close" label="Close" onClick={onClose} />
        </header>
        <div className="modal__body">{children}</div>
        {footer ? <footer className="modal__footer">{footer}</footer> : null}
      </div>
    </div>
  );
}

export function IssueList({ issues, empty = "Follows the ALCF design system." }) {
  if (!issues?.length) return <p className="issues issues--ok"><Icon name="check" /> {empty}</p>;
  const order = { error: 0, warning: 1, fixed: 2 };
  return (
    <ul className="issues">
      {[...issues].sort((a, b) => order[a.level] - order[b.level]).map((i, n) => (
        <li key={n} className={`issue issue--${i.level}`}>
          <Icon name={i.level === "error" ? "alert" : i.level === "warning" ? "info" : "check"} />
          <span><strong>{i.level === "error" ? "Needed: " : i.level === "warning" ? "Consider: " : "Adjusted: "}</strong>{i.message}</span>
        </li>
      ))}
    </ul>
  );
}

export function download(filename, content, type = "application/octet-stream") {
  const blob = content instanceof Blob ? content : new Blob([content], { type });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

export const slug = (s) => String(s || "untitled").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60) || "untitled";
