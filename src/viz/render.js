// Framework-free renderer for ALCF visualization panels and dashboards.
// Used by the builder, the site preview, the handoff snapshot, and the Drupal embed.
// All colors, type, and mark specs come from design tokens; a panel spec cannot override them.
import * as echarts from "echarts/core";
import { LineChart, BarChart } from "echarts/charts";
import { GridComponent, TooltipComponent, MarkLineComponent } from "echarts/components";
import { SVGRenderer } from "echarts/renderers";
import { tokens } from "../design-system/tokens.js";
import { BACKGROUNDS, ECHARTS_TYPES, childrenOf, isGroup, normalizePanel, normalizeDashboard, shareOf, topLevel, TIME_RANGES } from "./spec.js";
import { prepare, frameTable } from "../data/transform.js";
import { formatValue, formatDelta, formatPercent, formatDate, dateGranularity, escapeHTML } from "./format.js";

echarts.use([LineChart, BarChart, GridComponent, TooltipComponent, MarkLineComponent, SVGRenderer]);

const FONT = tokens.font.family.sans.join(", ");
const ordered = (obj) => Object.keys(obj).sort((a, b) => Number(a) - Number(b)).map((k) => obj[k]);

const NARROW = 480; // px of plot width below which charts switch to their compact form

// panelSurface: "light" (white or white card), "dark" (black) or "navy" (dark blue).
export function themeFor(panelSurface = "light") {
  const mode = panelSurface === "light" ? "light" : "dark";
  const c = tokens.chart;
  const chrome = c.chrome[panelSurface] || c.chrome[mode];
  return {
    mode,
    series: ordered(c.categorical[mode]),
    status: c.status[mode],
    context: mode === "dark" ? c.emphasis["context-dark"] : c.emphasis["context-light"],
    seq: c.sequential.blue,
    // Ordered light-to-dark on light surfaces; on dark surfaces low values sit closest to the background.
    seqSteps: mode === "dark" ? ["350", "300", "250", "200", "150", "100", "50"] : ["250", "300", "350", "400", "450", "500", "600"],
    track: mode === "dark" ? chrome.grid : c.sequential.blue["100"],
    surface: chrome.surface,
    ink: chrome.ink,
    ink2: chrome["ink-secondary"],
    grid: chrome.grid,
    axis: chrome.axis,
    reference: chrome.reference,
  };
}

const reducedMotion = () => typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;

function el(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v == null || v === false) continue;
    if (k === "class") node.className = v;
    else if (k === "text") node.textContent = v;
    else if (k === "style") Object.assign(node.style, v);
    else node.setAttribute(k, v === true ? "" : v);
  }
  for (const c of children.flat()) if (c != null) node.append(c);
  return node;
}

let uid = 0;
const bodyHeight = (panel, frame) => {
  const base = { 2: 220, 3: 280, 4: 300, 6: 320 }[panel.width] ?? 280;
  if ((panel.type === "bar" || panel.type === "stacked-bar") && frame.categories) return Math.max(base, frame.categories.length * 34 + 48);
  return base;
};

function luminance(hex) {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
const contrast = (a, b) => { const [x, y] = [luminance(a), luminance(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05); };
const labelOn = (fill) => (contrast("#ffffff", fill) >= 4.5 ? "#ffffff" : tokens.color.neutral.ink);

function statusFor(value, thresholds) {
  const sorted = [...thresholds].sort((a, b) => a.value - b.value);
  let s = null;
  for (const t of sorted) if (value >= t.value) s = t.status;
  return s;
}
const STATUS_ICON = { good: "●", warning: "▲", serious: "◆", critical: "■" };
const STATUS_LABEL = { good: "Good", warning: "Warning", serious: "Serious", critical: "Critical" };

function categoryLabel(v, frame) {
  if (frame.xType === "date") return formatDate(v, frame.granularity);
  const s = String(v ?? "");
  return s;
}

// ---------- ECharts option ----------
function seriesColorFn(panel, frame, theme) {
  const multi = frame.series.length > 1 || !!panel.encoding.series;
  const scheme = panel.color.scheme;
  return (s) => {
    if (scheme === "emphasis" && multi) return s.name === panel.color.emphasis ? theme.series[0] : theme.context;
    if (!multi) return theme.series[0];
    return theme.series[s.slot % theme.series.length];
  };
}

function itemColors(panel, frame, theme) {
  // Per-bar colors for single-series charts using emphasis or sequential schemes.
  const multi = frame.series.length > 1 || !!panel.encoding.series;
  if (multi) return null;
  if (panel.color.scheme === "emphasis" && panel.color.emphasis) return frame.categories.map((c) => (categoryLabel(c, frame) === panel.color.emphasis || String(c) === panel.color.emphasis ? theme.series[0] : theme.context));
  if (panel.color.scheme === "sequential") {
    const steps = theme.seqSteps.map((k) => theme.seq[k]);
    const n = frame.categories.length;
    return frame.categories.map((_, i) => steps[Math.round((n <= 1 ? 1 : i / (n - 1)) * (steps.length - 1))]);
  }
  return null;
}

export function buildOption(panel, frame, theme, { interactive = true, width = 600 } = {}) {
  const narrow = width < NARROW;
  const horizontal = panel.type === "bar" || panel.type === "stacked-bar";
  const stacked = panel.type.startsWith("stacked");
  const isLine = panel.type === "line" || panel.type === "area";
  const colorOf = seriesColorFn(panel, frame, theme);
  const perItem = itemColors(panel, frame, theme);
  const fmt = panel.format;
  const labels = frame.categories.map((c) => categoryLabel(c, frame));
  const nSeries = frame.series.length;
  const showEndNames = isLine && nSeries >= 2 && nSeries <= 4 && panel.options.valueLabels !== "none" && !narrow;
  const autoBarValues = panel.options.valueLabels === "auto" && horizontal && !stacked && nSeries === 1 && frame.categories.length <= 12;
  const barValues = panel.options.valueLabels === "end" || autoBarValues;
  const ref = panel.options.referenceLine;
  const textStyle = { fontFamily: FONT, fontWeight: 600, fontSize: 14, color: theme.ink2 };

  const categoryAxis = {
    type: "category",
    data: labels,
    boundaryGap: !isLine,
    inverse: horizontal,
    axisLine: { show: true, lineStyle: { color: theme.axis, width: 1 } },
    axisTick: { show: false },
    axisLabel: { ...textStyle, hideOverlap: true, margin: 10, width: horizontal ? 140 : undefined, overflow: horizontal ? "truncate" : undefined },
  };
  const valueAxis = {
    type: "value",
    axisLine: { show: false },
    axisTick: { show: false },
    splitLine: { show: true, lineStyle: { color: theme.grid, width: 1, type: "solid" } },
    axisLabel: { ...textStyle, formatter: (v) => formatValue(v, fmt, { forAxis: true }) },
    max: fmt.unit === "percent" && frame.series.every((s) => s.values.every((v) => v == null || v <= 100)) ? 100 : undefined,
  };

  const lastIdx = nSeries - 1;
  const series = frame.series.map((s, i) => {
    const color = colorOf(s);
    const base = { name: s.name, data: s.values, z: panel.color.scheme === "emphasis" && s.name === panel.color.emphasis ? 3 : 2 };
    if (isLine) {
      return {
        ...base,
        type: "line",
        color,
        symbol: "circle",
        symbolSize: 8,
        showSymbol: frame.categories.length === 1,
        lineStyle: { width: 2, color, cap: "round", join: "round" },
        itemStyle: { color, borderColor: theme.surface, borderWidth: 2 },
        areaStyle: panel.type === "area" ? { color, opacity: tokens.chart.mark["area-opacity"] } : undefined,
        emphasis: { disabled: false, scale: false, focus: "none", lineStyle: { width: 2 } },
        connectNulls: false,
        endLabel: showEndNames ? { show: true, formatter: () => s.name, color: theme.ink, fontFamily: FONT, fontWeight: 600, fontSize: 14, distance: 8 } : panel.options.valueLabels === "end" ? { show: true, formatter: ({ value }) => formatValue(value, fmt), color: theme.ink, fontFamily: FONT, fontWeight: 600, fontSize: 14 } : undefined,
      };
    }
    const radius = horizontal ? [0, 4, 4, 0] : [4, 4, 0, 0];
    return {
      ...base,
      type: "bar",
      color,
      stack: stacked ? "total" : undefined,
      barMaxWidth: 24,
      barGap: "0%",
      barCategoryGap: "35%",
      data: perItem ? s.values.map((v, j) => ({ value: v, itemStyle: { color: perItem[j] } })) : s.values,
      itemStyle: {
        color,
        borderRadius: stacked ? (i === lastIdx ? radius : 0) : radius,
        borderColor: theme.surface,
        borderWidth: stacked || nSeries > 1 ? 1 : 0,
      },
      emphasis: { focus: "none", itemStyle: { opacity: 0.85 } },
      label: barValues && (!stacked || i === lastIdx) ? {
        show: true,
        position: horizontal ? "right" : "top",
        formatter: ({ dataIndex }) => formatValue(stacked ? frame.series.reduce((a, ss) => a + (ss.values[dataIndex] ?? 0), 0) : s.values[dataIndex], fmt),
        color: theme.ink, fontFamily: FONT, fontWeight: 600, fontSize: 14,
      } : undefined,
    };
  });

  if (ref.enabled && series.length) {
    series[0].markLine = {
      silent: true,
      symbol: "none",
      lineStyle: { type: [6, 4], width: 1.5, color: theme.reference },
      label: { show: true, formatter: `${ref.label ? ref.label + " " : ""}${formatValue(ref.value, fmt)}`, position: "insideEndTop", color: theme.ink2, fontFamily: FONT, fontWeight: 600, fontSize: 13 },
      data: [horizontal ? { xAxis: ref.value } : { yAxis: ref.value }],
      z: isLine ? 1 : 5,
    };
  }

  const tooltip = interactive ? {
    trigger: isLine ? "axis" : "item",
    confine: true,
    backgroundColor: theme.mode === "dark" ? "#1b1b26" : "#ffffff",
    borderColor: theme.mode === "dark" ? "#33333f" : tokens.color.neutral.line,
    borderWidth: 1,
    padding: [8, 12],
    textStyle: { fontFamily: FONT, color: theme.ink, fontSize: 14 },
    extraCssText: "box-shadow: 0 2px 8px rgba(8,8,18,.12); border-radius: 2px;",
    axisPointer: isLine ? { type: "line", lineStyle: { color: theme.axis, width: 1 } } : undefined,
    formatter: (params) => {
      const list = Array.isArray(params) ? params : [params];
      const head = escapeHTML(list[0]?.name ?? "");
      const rows = list.filter((p) => p.value != null).map((p) => {
        const value = typeof p.value === "object" ? p.value?.value : p.value;
        const key = isLine ? `<span style="display:inline-block;width:12px;height:2px;background:${p.color};vertical-align:middle;margin-right:6px"></span>` : `<span style="display:inline-block;width:10px;height:10px;border-radius:2px;background:${typeof p.color === "string" ? p.color : colorOf(frame.series[p.seriesIndex])};vertical-align:middle;margin-right:6px"></span>`;
        return `<div style="display:flex;align-items:baseline;gap:8px;line-height:20px">${key}<strong style="font-weight:800">${escapeHTML(formatValue(value, fmt, { compact: false }))}</strong><span style="color:${theme.ink2}">${escapeHTML(nSeries > 1 || panel.encoding.series ? p.seriesName : "")}</span></div>`;
      }).join("");
      return `<div style="font-weight:600;color:${theme.ink2};margin-bottom:4px">${head}</div>${rows}`;
    },
  } : { show: false };

  return {
    animation: interactive && !reducedMotion(),
    backgroundColor: "transparent",
    textStyle: { fontFamily: FONT },
    grid: { left: 4, right: showEndNames ? 96 : barValues && horizontal ? 56 : 16, top: barValues && !horizontal ? 28 : ref.enabled ? 24 : 12, bottom: 4, outerBoundsMode: "same", outerBoundsContain: "axisLabel" },
    xAxis: horizontal ? valueAxis : categoryAxis,
    yAxis: horizontal ? categoryAxis : valueAxis,
    tooltip,
    series,
  };
}

// ---------- HTML forms ----------
function renderStat(body, panel, frame, theme) {
  const fmt = panel.format;
  const wrap = el("div", { class: "alcf-viz-stat" });
  const status = panel.color.scheme === "status" && frame.value != null ? statusFor(frame.value, panel.options.thresholds) : null;
  wrap.append(el("p", { class: "alcf-viz-stat__value", text: formatValue(frame.value, fmt) }));
  if (status) wrap.append(statusBadge(status, theme));
  if (panel.options.showDelta && frame.previous != null && frame.value != null) {
    const d = frame.value - frame.previous;
    // Percent values change in percentage points; other values show the relative change too.
    const isShare = fmt.unit === "percent" || fmt.unit === "ratio";
    const pct = !isShare && frame.previous !== 0 ? d / Math.abs(frame.previous) : null;
    const dir = d > 0 ? "up" : d < 0 ? "down" : "flat";
    const good = dir === "flat" ? null : (dir === "up") === panel.options.upIsGood;
    const color = good == null ? theme.ink2 : good ? theme.status.good : theme.status.critical;
    const arrow = dir === "up" ? "▲" : dir === "down" ? "▼" : "▶";
    const vs = frame.previousLabel ? ` vs ${formatDate(frame.previousLabel, frame.granularity)}` : " vs previous";
    wrap.append(el("p", { class: "alcf-viz-stat__delta", style: { color } },
      el("span", { "aria-hidden": "true", text: arrow + " " }),
      isShare
        ? `${formatDelta(fmt.unit === "ratio" ? d * 100 : d, { ...fmt, unit: "number", prefix: "", suffix: "", decimals: Math.max(1, fmt.decimals) })} pts`
        : `${formatDelta(d, fmt)}${pct != null ? ` (${formatDelta(pct * 100, { decimals: 1, unit: "number", suffix: "%" })})` : ""}`,
      el("span", { class: "alcf-viz-stat__vs", style: { color: theme.ink2 }, text: vs })));
  }
  if (frame.trend?.length >= 3) wrap.append(sparkline(frame.trend, theme));
  body.append(wrap);
}

function sparkline(values, theme) {
  const w = 160, h = 36, pad = 4;
  const vs = values.map((v) => v ?? 0);
  const min = Math.min(...vs), max = Math.max(...vs);
  const x = (i) => pad + (i * (w - pad * 2)) / (vs.length - 1);
  const y = (v) => h - pad - ((v - min) / (max - min || 1)) * (h - pad * 2);
  const ns = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(ns, "svg");
  svg.setAttribute("viewBox", `0 0 ${w} ${h}`);
  svg.setAttribute("width", w);
  svg.setAttribute("height", h);
  svg.setAttribute("class", "alcf-viz-stat__spark");
  svg.setAttribute("aria-hidden", "true");
  const line = document.createElementNS(ns, "polyline");
  line.setAttribute("points", vs.map((v, i) => `${x(i)},${y(v)}`).join(" "));
  line.setAttribute("fill", "none");
  line.setAttribute("stroke", theme.context);
  line.setAttribute("stroke-width", "2");
  line.setAttribute("stroke-linecap", "round");
  line.setAttribute("stroke-linejoin", "round");
  const dot = document.createElementNS(ns, "circle");
  dot.setAttribute("cx", x(vs.length - 1));
  dot.setAttribute("cy", y(vs.at(-1)));
  dot.setAttribute("r", "4");
  dot.setAttribute("fill", theme.series[0]);
  dot.setAttribute("stroke", theme.surface);
  dot.setAttribute("stroke-width", "2");
  svg.append(line, dot);
  return svg;
}

function statusBadge(status, theme) {
  return el("p", { class: "alcf-viz-status" },
    el("span", { class: "alcf-viz-status__icon", "aria-hidden": "true", style: { color: theme.status[status] }, text: STATUS_ICON[status] }),
    el("span", { text: STATUS_LABEL[status] }));
}

function renderMeter(body, panel, frame, theme) {
  const fmt = panel.format;
  const max = panel.options.meterMax;
  const share = Math.max(0, Math.min(1, (frame.value ?? 0) / max));
  const status = panel.color.scheme === "status" && frame.value != null ? statusFor(frame.value, panel.options.thresholds) : null;
  const fill = status ? theme.status[status] : theme.series[0];
  const wrap = el("div", { class: "alcf-viz-meter" },
    el("p", { class: "alcf-viz-meter__value" }, formatValue(frame.value, fmt), el("span", { class: "alcf-viz-meter__max", text: ` of ${formatValue(max, fmt)}` })),
    el("div", { class: "alcf-viz-meter__track", style: { background: theme.track }, role: "meter", "aria-valuemin": "0", "aria-valuemax": String(max), "aria-valuenow": String(frame.value ?? 0), "aria-label": panel.title },
      el("div", { class: "alcf-viz-meter__fill", style: { width: `${share * 100}%`, background: fill } })));
  if (status) wrap.append(statusBadge(status, theme));
  body.append(wrap);
}

function renderSegmented(body, panel, frame, theme, legend) {
  const fmt = panel.format;
  const bar = el("div", { class: "alcf-viz-seg", role: "list" });
  frame.parts.forEach((p, i) => {
    const color = panel.color.scheme === "emphasis" ? (p.name === panel.color.emphasis ? theme.series[0] : theme.context) : p.other ? theme.context : theme.series[i % theme.series.length];
    const label = formatPercent(p.share);
    const part = el("div", {
      class: "alcf-viz-seg__part", role: "listitem", tabindex: "0",
      title: `${p.name}: ${formatValue(p.value, fmt, { compact: false })} (${label})`,
      "aria-label": `${p.name}: ${formatValue(p.value, fmt, { compact: false })}, ${label}`,
      style: { flexGrow: String(p.value), background: color, color: labelOn(color) },
    }, el("span", { class: "alcf-viz-seg__label", text: label }));
    bar.append(part);
    legend.push({ name: p.name, color, shape: "rect" });
  });
  body.append(bar);
  // Hide in-block labels that do not fit, rather than clipping them.
  const fit = () => {
    for (const part of bar.children) {
      const span = part.firstChild;
      span.style.visibility = "visible";
      span.style.visibility = span.scrollWidth + 12 > part.clientWidth ? "hidden" : "visible";
    }
  };
  requestAnimationFrame(fit);
  if (typeof ResizeObserver === "function") new ResizeObserver(fit).observe(bar);
}

// A table that is wider than its column turns sideways: the data's columns become rows, their
// names stay in a fixed first column, and the rest scrolls sideways. It turns back when there is
// room again. Returns a cleanup function.
function renderTable(container, table, panel, { caption } = {}) {
  const fmt = panel.format;
  const gran = dateGranularity(table.rows.map((r) => r[table.columns.find((c) => c.type === "date")?.name]).filter(Boolean));
  const isNum = (c) => c.type === "number" || c.type === "share";
  const show = (c, v) => (c.type === "number" ? formatValue(v, fmt, { compact: false }) : c.type === "share" ? formatPercent(v, 1) : c.type === "date" ? formatDate(v, gran) : String(v ?? ""));
  const cap = () => (caption ? el("caption", { class: "alcf-viz-sr", text: caption }) : null);

  const upright = () => {
    const t = el("table", { class: "alcf-viz-table" }, cap());
    t.append(el("thead", {}, el("tr", {}, table.columns.map((c) => el("th", { scope: "col", class: isNum(c) ? "is-num" : "", text: c.name })))));
    t.append(el("tbody", {}, table.rows.map((r) => el("tr", {}, table.columns.map((c, i) => (i === 0
      ? el("th", { scope: "row", class: c.type === "number" ? "is-num" : "", text: show(c, r[c.name]) })
      : el("td", { class: isNum(c) ? "is-num" : "", text: show(c, r[c.name]) })))))));
    return t;
  };
  const sideways = () => {
    const [first, ...rest] = table.columns;
    const t = el("table", { class: "alcf-viz-table alcf-viz-table--turned" }, cap());
    t.append(el("thead", {}, el("tr", {}, el("th", { scope: "col", class: "alcf-viz-table__key", text: first.name }), table.rows.map((r) => el("th", { scope: "col", class: isNum(first) ? "is-num" : "", text: show(first, r[first.name]) })))));
    t.append(el("tbody", {}, rest.map((c) => el("tr", {}, el("th", { scope: "row", class: "alcf-viz-table__key", text: c.name }), table.rows.map((r) => el("td", { class: isNum(c) ? "is-num" : "", text: show(c, r[c.name]) }))))));
    return t;
  };

  const wrap = el("div", { class: "alcf-viz-table-wrap", tabindex: "0", role: "region", "aria-label": caption || panel.title }, upright());
  container.append(wrap);
  if (typeof ResizeObserver !== "function" || table.columns.length < 2) return () => {};
  let turned = false;
  let needs = 0; // width the upright table needs
  const ro = new ResizeObserver(() => {
    const room = wrap.clientWidth;
    if (!room) return; // hidden (a closed table view)
    if (!turned) {
      const t = wrap.firstChild;
      if (t.scrollWidth > room + 1) { needs = t.scrollWidth; turned = true; wrap.replaceChildren(sideways()); wrap.classList.add("is-turned"); }
    } else if (needs && needs <= room) {
      turned = false; wrap.replaceChildren(upright()); wrap.classList.remove("is-turned");
    }
  });
  ro.observe(wrap);
  return () => ro.disconnect();
}

function legendList(items) {
  return el("ul", { class: "alcf-viz__legend", "aria-label": "Legend" }, items.map((it) => el("li", {},
    el("span", { class: `alcf-viz__key alcf-viz__key--${it.shape}`, style: { background: it.color }, "aria-hidden": "true" }),
    el("span", { text: it.name }))));
}

// ---------- panel ----------
// Text panel: heading and paragraphs, drawn directly on the background color.
function renderText(container, panel, band) {
  container.replaceChildren();
  const id = `alcf-viz-${++uid}`;
  const node = el("section", { class: `alcf-viz alcf-viz--text alcf-viz--w${panel.width}`, "data-surface": band, "aria-labelledby": panel.title ? `${id}-title` : null },
    panel.eyebrow ? el("p", { class: "alcf-viz__eyebrow", text: panel.eyebrow }) : null,
    panel.title ? el("h3", { class: "alcf-viz__title", id: `${id}-title`, text: panel.title }) : null,
    ...panel.body.split(/\n\s*\n/).map((t) => t.trim()).filter(Boolean).map((t) => el("p", { class: "alcf-viz__text", text: t })));
  container.append(node);
  return { frame: { kind: "text" }, panel, figure: node, destroy() { container.replaceChildren(); } };
}

export function renderPanel(container, panelInput, dataset, opts = {}) {
  const panel = normalizePanel(panelInput);
  const band = BACKGROUNDS[opts.surface] ? opts.surface : "light";
  if (panel.type === "text") return renderText(container, panel, band);
  const bg = BACKGROUNDS[band];
  const surface = bg.panel;
  const theme = themeFor(surface);
  const interactive = opts.interactive !== false;
  const frame = prepare(panel, dataset, { timeRange: opts.timeRange });
  if (frame.kind === "series" && frame.xType === "date") frame.granularity = dateGranularity(frame.categories);
  if (frame.kind === "single" && frame.trendLabels?.length) frame.granularity = dateGranularity(frame.trendLabels);

  const id = `alcf-viz-${++uid}`;
  container.replaceChildren();
  const fig = el("figure", { class: `alcf-viz alcf-viz--${panel.type} alcf-viz--w${panel.width}${bg.card ? " alcf-viz--card" : ""}`, "data-surface": surface, "aria-labelledby": `${id}-title`, "aria-describedby": panel.description ? `${id}-desc` : null });
  const header = el("header", { class: "alcf-viz__header" },
    panel.eyebrow ? el("p", { class: "alcf-viz__eyebrow", text: panel.eyebrow }) : null,
    el("h3", { class: "alcf-viz__title", id: `${id}-title`, text: panel.title || "Untitled" }),
    panel.subtitle ? el("p", { class: "alcf-viz__subtitle", text: panel.subtitle }) : null);
  fig.append(header);

  const body = el("div", { class: "alcf-viz__body" });
  const legendItems = [];
  const cleanups = [];
  let chart = null;
  let ro = null;

  if (frame.kind === "empty") {
    body.append(el("p", { class: "alcf-viz__empty", text: frame.notes[0] || "No data." }));
    fig.append(body);
  } else if (frame.kind === "single") {
    (panel.type === "meter" ? renderMeter : renderStat)(body, panel, frame, theme);
    fig.append(body);
  } else if (frame.kind === "parts") {
    renderSegmented(body, panel, frame, theme, legendItems);
    fig.append(body, legendList(legendItems));
  } else if (frame.kind === "table") {
    cleanups.push(renderTable(body, frame.table, panel, { caption: panel.title }));
    fig.append(body);
  } else if (ECHARTS_TYPES.has(panel.type)) {
    const multi = frame.series.length > 1 || !!panel.encoding.series;
    const isLine = panel.type === "line" || panel.type === "area";
    const colorOf = seriesColorFn(panel, frame, theme);
    if (multi) {
      for (const s of frame.series) legendItems.push({ name: s.name, color: colorOf(s), shape: isLine ? "line" : "rect" });
      fig.append(legendList(legendItems));
    }
    const plot = el("div", { class: "alcf-viz__plot", role: "img", "aria-label": panel.description || panel.title, style: { height: `${opts.height || bodyHeight(panel, frame)}px` } });
    body.append(plot);
    fig.append(body);
    container.append(fig);
    const width = plot.clientWidth || opts.width || 600;
    chart = echarts.init(plot, null, { renderer: "svg", width, height: opts.height || bodyHeight(panel, frame) });
    chart.setOption(buildOption(panel, frame, theme, { interactive, width }));
    if (typeof ResizeObserver === "function") {
      let wasNarrow = width < NARROW;
      ro = new ResizeObserver(() => {
        const w = plot.clientWidth;
        if (!w) return;
        // Below the narrow width, end labels give way to the legend; rebuild when crossing it.
        if ((w < NARROW) !== wasNarrow) { wasNarrow = w < NARROW; chart.setOption(buildOption(panel, frame, theme, { interactive, width: w }), { notMerge: true }); }
        chart.resize({ width: w });
      });
      ro.observe(plot);
    }
  }

  // Table view twin: every chart has one.
  if (frame.kind !== "empty" && frame.kind !== "table") {
    const details = el("details", { class: "alcf-viz__data" }, el("summary", { text: "View data as table" }));
    cleanups.push(renderTable(details, frameTable(frame, panel), panel, { caption: `${panel.title} (data)` }));
    fig.append(details);
  }

  if (panel.description) fig.append(el("p", { class: "alcf-viz-sr", id: `${id}-desc`, text: panel.description }));
  const src = dataset?.source;
  if (src) {
    const updated = dataset.fetchedAt ? `Updated ${formatDate(dataset.fetchedAt, "day")}.` : "";
    const text = [src.description ? `Source: ${src.description}.` : "", updated].filter(Boolean).join(" ");
    if (text) fig.append(el("p", { class: "alcf-viz__source", text }));
  }
  if (!fig.isConnected) container.append(fig);

  return {
    frame,
    panel,
    figure: fig,
    destroy() { ro?.disconnect(); cleanups.forEach((f) => f()); chart?.dispose(); container.replaceChildren(); },
  };
}

// ---------- widget ----------
// The widget: top-level panels on the site's grid, and dashboards (titled groups) holding theirs.
// Cell classes carry each panel's share of its grid in sixths (--s2 … --s6); viz.css turns those
// into spans by the width of the containing area.
export function renderDashboard(container, dashboardInput, opts = {}) {
  const dashboard = normalizeDashboard(dashboardInput);
  const handles = [];
  container.replaceChildren();
  const root = el("section", { class: `alcf-viz-dashboard alcf-viz-dashboard--${dashboard.layout}`, "data-surface": dashboard.surface, "aria-label": dashboard.title });
  const grid = el("div", { class: "alcf-viz-dashboard__grid" });
  root.append(grid);
  container.append(root);
  const cellFor = (panel) => el("div", { class: `alcf-viz-dashboard__cell alcf-viz-dashboard__cell--s${shareOf(dashboard, panel)}`, "data-panel-id": panel.id });
  for (const panel of topLevel(dashboard.panels)) {
    const cell = cellFor(panel);
    grid.append(cell);
    if (isGroup(panel)) handles.push(renderGroup(cell, panel, dashboard, opts, cellFor));
    else handles.push(renderPanel(cell, panel, dashboard.datasets[panel.datasetId], { surface: dashboard.surface, interactive: opts.interactive }));
    opts.decorateCell?.(cell, panel);
  }
  return { destroy() { while (handles.length) handles.pop().destroy(); container.replaceChildren(); } };
}

// A dashboard panel: its title (with the site's section rule), a time-range filter when any of its
// panels has dates, and its panels on a grid as wide as the dashboard.
export function renderGroup(container, group, dashboard, opts = {}, cellFor) {
  const kids = childrenOf(dashboard.panels, group.id);
  let timeRange = opts.timeRange ?? group.transform.timeRange;
  const handles = [];
  const node = el("section", { class: "alcf-viz-group", "aria-label": group.title || "Dashboard" });
  if (opts.showHeader !== false && group.title) node.append(el("header", { class: "alcf-viz-group__header" }, el("h2", { class: "alcf-viz-group__title", text: group.title })));
  const hasDates = kids.some((p) => dashboard.datasets[p.datasetId]?.columns.find((c) => c.name === p.encoding.x)?.type === "date");
  if (opts.showFilters !== false && hasDates) {
    const select = el("select", { class: "alcf-viz-filter__select", "aria-label": "Time range" }, Object.entries(TIME_RANGES).map(([k, v]) => el("option", { value: k, selected: k === timeRange, text: v })));
    select.addEventListener("change", () => { timeRange = select.value; draw(); opts.onTimeRange?.(timeRange); });
    node.append(el("div", { class: "alcf-viz-filter" }, el("label", { class: "alcf-viz-filter__label" }, el("span", { text: "Time range" }), select)));
  }
  const grid = el("div", { class: "alcf-viz-group__grid" });
  node.append(grid);
  container.append(node);
  function draw() {
    while (handles.length) handles.pop().destroy();
    grid.replaceChildren();
    for (const panel of kids) {
      const cell = cellFor(panel);
      grid.append(cell);
      handles.push(renderPanel(cell, panel, dashboard.datasets[panel.datasetId], { surface: dashboard.surface, timeRange, interactive: opts.interactive }));
      opts.decorateCell?.(cell, panel);
    }
  }
  draw();
  return { destroy() { while (handles.length) handles.pop().destroy(); container.replaceChildren(); }, redraw: draw };
}
