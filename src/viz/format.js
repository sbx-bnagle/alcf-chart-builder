// Number and date formatting for labels, ticks, tooltips, and tables.

const COMPACT = [[1e12, "T"], [1e9, "B"], [1e6, "M"], [1e3, "K"]];

export function formatValue(v, fmt = {}, { compact = fmt.compact !== false, forAxis = false } = {}) {
  if (v == null || !Number.isFinite(Number(v))) return "–";
  let n = Number(v);
  let suffix = fmt.suffix || "";
  if (fmt.unit === "ratio") { n *= 100; suffix = suffix || "%"; }
  else if (fmt.unit === "percent") suffix = suffix || "%";
  const decimals = fmt.decimals ?? 0;
  let body;
  const abs = Math.abs(n);
  const compactable = compact && fmt.unit === "number" && abs >= (forAxis ? 10000 : 100000);
  if (compactable) {
    const [div, sym] = COMPACT.find(([d]) => abs >= d);
    const scaled = n / div;
    body = trimZeros(scaled.toFixed(Math.abs(scaled) < 100 ? 1 : 0)) + sym;
  } else {
    body = n.toLocaleString("en-US", { minimumFractionDigits: forAxis ? 0 : decimals, maximumFractionDigits: decimals });
  }
  return `${fmt.prefix || ""}${body}${suffix}`;
}

const trimZeros = (s) => (s.includes(".") ? s.replace(/\.?0+$/, "") : s);

export function formatDelta(delta, fmt) {
  if (delta == null || !Number.isFinite(delta)) return "";
  const sign = delta > 0 ? "+" : delta < 0 ? "−" : "±";
  return sign + formatValue(Math.abs(delta), fmt);
}

export function formatPercent(share, decimals = 0) {
  return `${(share * 100).toFixed(decimals)}%`;
}

// Choose date granularity from the spacing of the data.
export function dateGranularity(isoDates) {
  const t = isoDates.map((d) => Date.parse(d)).filter(Number.isFinite).sort((a, b) => a - b);
  if (t.length < 2) return "day";
  const step = Math.min(...t.slice(1).map((v, i) => v - t[i]).filter((d) => d > 0));
  if (step >= 360 * 86400000) return "year";
  if (step >= 28 * 86400000) return "month";
  if (step >= 86400000) return "day";
  return "hour";
}

export function formatDate(iso, granularity = "day") {
  const d = new Date(iso);
  if (Number.isNaN(+d)) return String(iso ?? "");
  switch (granularity) {
    case "year": return String(d.getFullYear());
    case "month": return d.toLocaleDateString("en-US", { month: "short", year: "numeric" });
    case "hour": return d.toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric" });
    default: return d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
  }
}

export function escapeHTML(s) {
  return String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
}
