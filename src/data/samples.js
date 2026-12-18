// Sample datasets for trying the builder. All values are SIMULATED and say so in their
// source line, which prints under every chart that uses them.
import { makeDataset } from "./parse.js";

const SIMULATED = "Simulated sample data for demonstration, not ALCF figures";

function rng(seed) {
  let s = seed >>> 0;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
}

function months(from = "2025-01", count = 23) {
  const [y, m] = from.split("-").map(Number);
  return Array.from({ length: count }, (_, i) => {
    const d = new Date(Date.UTC(y, m - 1 + i, 1));
    return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
  });
}

function nodeHours() {
  const r = rng(7);
  const systems = { Aurora: [380000, 41000], Polaris: [310000, 1500], Sophia: [18000, 900] };
  const rows = [];
  months().forEach((month, i) => {
    for (const [system, [base, growth]] of Object.entries(systems)) {
      rows.push({ month, system, node_hours: Math.round((base + growth * i) * (0.9 + r() * 0.2)) });
    }
  });
  return rows;
}

function programs() {
  return [
    { program: "INCITE", node_hours: 6_100_000, projects: 58 },
    { program: "ALCC", node_hours: 2_600_000, projects: 37 },
    { program: "Director's Discretionary", node_hours: 1_300_000, projects: 212 },
    { program: "Aurora Early Science", node_hours: 900_000, projects: 18 },
  ];
}

function domains() {
  const r = rng(11);
  return ["Materials science", "Chemistry", "Physics", "Biological sciences", "Engineering", "Earth science", "Computer science", "Energy technologies", "Mathematics"]
    .map((domain, i) => ({ domain, projects: Math.round(60 - i * 5.5 + r() * 6), node_hours: Math.round((2_400_000 - i * 230_000) * (0.85 + r() * 0.3)) }));
}

function availability() {
  const r = rng(3);
  return months().map((month) => ({ month, availability_pct: Math.round((94 + r() * 5) * 10) / 10, target_pct: 95 }));
}

export const SAMPLE_DATASETS = [
  { id: "sample-node-hours", name: "Node-hours by system, monthly (simulated)", rows: nodeHours, owner: "Example: ALCF Operations", refresh: "monthly" },
  { id: "sample-programs", name: "Allocations by program (simulated)", rows: programs, owner: "Example: ALCF Allocations", refresh: "quarterly" },
  { id: "sample-domains", name: "Projects and node-hours by science domain (simulated)", rows: domains, owner: "Example: ALCF Science", refresh: "quarterly" },
  { id: "sample-availability", name: "System availability, monthly (simulated)", rows: availability, owner: "Example: ALCF Operations", refresh: "monthly" },
];

export function loadSample(id) {
  const s = SAMPLE_DATASETS.find((d) => d.id === id);
  return makeDataset({ id: s.id, name: s.name, rows: s.rows(), source: { kind: "sample", description: SIMULATED, owner: s.owner, refresh: s.refresh } });
}

// A starter dashboard built from the samples, so a new user sees every part of the tool.
export function starterDashboard(base) {
  const nh = loadSample("sample-node-hours");
  const av = loadSample("sample-availability");
  const pr = loadSample("sample-programs");
  const dm = loadSample("sample-domains");
  const p = (o) => ({ transform: { filters: [], aggregate: "sum", sort: "none", limit: 0, timeRange: "all" }, color: { scheme: "auto", emphasis: "" }, format: { unit: "number", prefix: "", suffix: "", decimals: 0, compact: true }, options: { valueLabels: "auto", referenceLine: { enabled: false, label: "", value: 0 }, meterMax: 100, thresholds: [], upIsGood: true, showDelta: true }, eyebrow: "", subtitle: "", ...o });
  return {
    ...base,
    title: "ALCF systems at a glance",
    datasets: { [nh.id]: nh, [av.id]: av, [pr.id]: pr, [dm.id]: dm },
    panels: [
      p({ id: "starter-intro", type: "text", width: 6, datasetId: "", title: "", body: "Example built from simulated sample data: a text panel, a dashboard holding two charts, and two charts on their own. Replace the datasets with your own to start a request.", description: "", encoding: { x: "", y: [], series: "" } }),
      p({ id: "starter-systems", type: "dashboard", width: 6, datasetId: "", title: "Systems", description: "", encoding: { x: "", y: [], series: "" } }),
      p({ id: "starter-availability", parentId: "starter-systems", datasetId: av.id, type: "stat", width: 2, eyebrow: "Operations", title: "System availability", subtitle: "Monthly average, percent", description: "Stat tile: system availability for the latest month, compared with the month before, with a 12-month trend line.", encoding: { x: "month", y: ["availability_pct"], series: "" }, transform: { filters: [], aggregate: "avg", sort: "none", limit: 0, timeRange: "all" }, format: { unit: "percent", prefix: "", suffix: "", decimals: 1, compact: true } }),
      p({ id: "starter-node-hours", parentId: "starter-systems", datasetId: nh.id, type: "line", width: 4, eyebrow: "Usage", title: "Aurora delivers a growing share of node-hours", subtitle: "Node-hours per month, by system", description: "Line chart of monthly node-hours for Aurora, Polaris and Sophia from January 2025 to November 2026. Aurora is highest throughout and rises steadily; Polaris is flat; Sophia is small.", encoding: { x: "month", y: ["node_hours"], series: "system" } }),
      p({ id: "starter-programs", datasetId: pr.id, type: "segmented", width: 3, eyebrow: "Allocations", title: "INCITE holds most allocated time", subtitle: "Share of node-hours by allocation program", description: "Part-to-whole bar: INCITE has about 56 percent of allocated node-hours, ALCC 24 percent, Director's Discretionary 12 percent, Aurora Early Science 8 percent.", encoding: { x: "program", y: ["node_hours"], series: "" }, transform: { filters: [], aggregate: "sum", sort: "desc", limit: 0, timeRange: "all" } }),
      p({ id: "starter-domains", datasetId: dm.id, type: "bar", width: 3, eyebrow: "Science", title: "Materials science leads in projects", subtitle: "Active projects by science domain", description: "Horizontal bar chart ranking nine science domains by number of active projects; materials science and chemistry lead.", encoding: { x: "domain", y: ["projects"], series: "" }, transform: { filters: [], aggregate: "sum", sort: "desc", limit: 0, timeRange: "all" } }),
    ],
  };
}

// A real public feed, for trying "Fetch from URL": the homepage machine-status data.
export const LIVE_EXAMPLES = [
  { label: "Polaris running jobs (status.alcf.anl.gov)", url: "https://status.alcf.anl.gov/polaris/activity.json", format: "json", jsonPath: "running", description: "ALCF machine status feed, Polaris running jobs" },
  { label: "Aurora queued jobs (status.alcf.anl.gov)", url: "https://status.alcf.anl.gov/aurora/activity.json", format: "json", jsonPath: "queued", description: "ALCF machine status feed, Aurora queued jobs" },
];
