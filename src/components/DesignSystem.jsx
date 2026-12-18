// Reference page for the ALCF design tokens used by the builder and the widgets.
import { tokens, typeStyles } from "../design-system/tokens.js";
import tokensCss from "../design-system/tokens.css?raw";
import tokensJson from "../../tokens/tokens.json?raw";
import { BACKGROUNDS, CHART_TYPES } from "../viz/spec.js";
import { Button, download } from "./ui.jsx";

const BACKGROUND_NOTES = {
  light: "Sections 1 and 2. Light chart palette.",
  subtle: "Section 3. Charts on white cards.",
  blue: "'Light blue' paragraphs and the header. Chart colors are under 2.3:1 here, so charts sit on white cards.",
  navy: "'Default' paragraphs (dark blue). Dark chart palette passes every check on it (worst CVD ΔE 13.4; every slot ≥ 3:1).",
  dark: "'Black' paragraphs and the footer. Dark chart palette.",
};

const Swatch = ({ name, hex, note, dark }) => (
  <li className="swatch">
    <span className={`swatch__chip${dark ? " swatch__chip--ring" : ""}`} style={{ background: hex }} />
    <span className="swatch__name">{name}</span>
    <code className="swatch__hex">{hex}</code>
    {note ? <span className="swatch__note">{note}</span> : null}
  </li>
);

const flatColors = (group, prefix) => Object.entries(group).map(([k, v]) => ({ name: `${prefix}.${k}`, hex: v }));

export default function DesignSystem() {
  const c = tokens.chart;
  return (
    <div className="ds">
      <header className="ds__header">
        <p className="eyebrow">Reference</p>
        <h1 className="alcf-type-display ds__title">ALCF design system for charts</h1>
        <p className="ds__lede">Colors, type, spacing and grid measured from the live alcf.anl.gov stylesheet, plus chart palettes built from the brand colors and checked for color-vision deficiency and contrast. The builder, the assistant and the embed script all read these tokens; none of them accept other values.</p>
        <div className="row">
          <Button icon="download" onClick={() => download("tokens.json", tokensJson, "application/json")}>tokens.json (source)</Button>
          <Button icon="download" onClick={() => download("alcf-tokens.css", tokensCss, "text/css")}>tokens.css (CSS variables)</Button>
        </div>
      </header>

      <section className="ds__section">
        <h2 className="alcf-type-heading-2">Site colors</h2>
        <h3 className="ds__h3">Brand</h3>
        <ul className="swatches">{flatColors(tokens.color.brand, "brand").map((s) => <Swatch key={s.name} {...s} />)}</ul>
        <h3 className="ds__h3">Neutral</h3>
        <ul className="swatches">{flatColors(tokens.color.neutral, "neutral").map((s) => <Swatch key={s.name} {...s} />)}</ul>
        <h3 className="ds__h3">Text roles</h3>
        <ul className="swatches">
          {flatColors(tokens.color.text, "text").map((s) => <Swatch key={s.name} {...s} note={{ secondary: "5.0:1 on white; use secondary-on-subtle on #edf1f5", "secondary-on-subtle": "5.6:1 on #edf1f5" }[s.name.split(".")[1]]} />)}
        </ul>
      </section>

      <section className="ds__section">
        <h2 className="alcf-type-heading-2">Chart colors</h2>
        <p>Colors are assigned by the job they do. Series always take the categorical order from slot 1; a ninth series folds into “Other”. Color follows the entity, so filtering never repaints the remaining series.</p>
        <div className="ds__two">
          <div>
            <h3 className="ds__h3">Categorical, light surfaces</h3>
            <ol className="swatches">{Object.entries(c.categorical.light).map(([k, v]) => <Swatch key={k} name={`Slot ${k}`} hex={v} />)}</ol>
          </div>
          <div className="ds__dark">
            <h3 className="ds__h3">Categorical, dark surfaces</h3>
            <ol className="swatches">{Object.entries(c.categorical.dark).map(([k, v]) => <Swatch key={k} name={`Slot ${k}`} hex={v} dark />)}</ol>
          </div>
        </div>
        <p className="muted">Validated with the dataviz palette checker: every adjacent pair stays distinct under protanopia, deuteranopia and tritanopia (worst ΔE 13.2 on white, 13.4 on #080812; target ≥ 8), the normal-vision floor holds (≥ 17.2), and every slot reaches 3:1 against its surface. On the #edf1f5 gray section, slot 2 (teal) measures 2.9:1, so charts there always carry labels or the table view.</p>
        <h3 className="ds__h3">Background colors</h3>
        <ul className="swatches">{Object.entries(BACKGROUNDS).map(([k, b]) => <Swatch key={k} name={b.label} hex={b.hex} dark={b.panel !== "light" || k === "blue"} note={BACKGROUND_NOTES[k]} />)}</ul>
        <h3 className="ds__h3">Sequential (magnitude) — blue</h3>
        <div className="ramp">{Object.entries(c.sequential.blue).map(([k, v]) => <span key={k} style={{ background: v }} title={`${k} ${v}`}><small style={{ color: Number(k) >= 300 ? "#fff" : "#080812" }}>{k}</small></span>)}</div>
        <h3 className="ds__h3">Diverging (above / below a midpoint)</h3>
        <div className="ramp">{Object.entries(c.diverging).filter(([k]) => k !== "neutral-dark").map(([k, v]) => <span key={k} style={{ background: v }} title={`${k} ${v}`}><small style={{ color: /strong|^negative$|^positive$/.test(k) ? "#fff" : "#080812" }}>{k.replace("-", " ")}</small></span>)}</div>
        <h3 className="ds__h3">Status (reserved; always with an icon and a word)</h3>
        <ul className="swatches">{Object.entries(c.status.light).map(([k, v]) => <Swatch key={k} name={k} hex={v} note={k === "warning" ? "2.5:1 on white: never the only cue" : null} />)}</ul>
      </section>

      <section className="ds__section">
        <h2 className="alcf-type-heading-2">Type</h2>
        <p>Proxima Nova (Adobe Fonts) on a 0.25rem baseline. Sizes switch at 992px where the site's do.</p>
        <table className="ds__table">
          <thead><tr><th scope="col">Style</th><th scope="col">Sample</th><th scope="col">Mobile</th><th scope="col">≥ 992px</th></tr></thead>
          <tbody>
            {typeStyles.map((t) => (
              <tr key={t.name}>
                <th scope="row"><code>.alcf-type-{t.name}</code></th>
                <td><span className={`alcf-type-${t.name}`}>{t.name === "mono" ? "node_hours = 1284000" : t.name === "eyebrow" ? "Polaris" : t.name === "figure" ? "1,284" : "Aurora delivers most node-hours"}</span></td>
                <td>{t.value.fontSize} / {t.value.lineHeight}, {t.value.fontWeight}</td>
                <td>{t.md ? `${t.md.fontSize} / ${t.md.lineHeight}` : "same"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <section className="ds__section">
        <h2 className="alcf-type-heading-2">Spacing and grid</h2>
        <div className="ds__two">
          <div>
            <h3 className="ds__h3">Spacing scale</h3>
            <ul className="space-list">{Object.entries(tokens.space).filter(([k]) => k !== "baseline").map(([k, v]) => <li key={k}><span className="space-list__bar" style={{ width: v }} /><code>space-{k}</code> {v}</li>)}</ul>
          </div>
          <div>
            <h3 className="ds__h3">Grid</h3>
            <div className="grid-demo">{Array.from({ length: 6 }, (_, i) => <span key={i}>{i + 1}</span>)}</div>
            <ul className="plain">
              <li>{tokens.grid.columns} columns at every width, {tokens.grid.gutter} gutters, {tokens.grid.margin} side margins, max {tokens.grid["max-width"]}.</li>
              <li>Breakpoints {Object.values(tokens.grid.breakpoint).join(" / ")}. Main content beside a sidebar spans columns {tokens.grid["content-span"]} from 992px.</li>
              <li>Placements: full width (6/6), main column (4/6, columns 3–6), half (3/6) and side column (2/6, columns 1–2). All but full width take the full width below 992px.</li>
              <li>Panel widths in full width: one third (2), half (3), two thirds (4), full (6); thirds become halves below 900px of widget width and everything stacks below 600px. In the main column: half or full column. In the side column: full column only.</li>
            </ul>
          </div>
        </div>
      </section>

      <section className="ds__section">
        <h2 className="alcf-type-heading-2">Marks and rules</h2>
        <ul className="plain">
          <li>Bars at most {c.mark["bar-max-thickness"]} thick with {c.mark["bar-end-radius"]} rounded data ends; {c.mark["surface-gap"]} surface gaps between stacked segments and adjacent bars.</li>
          <li>Lines {c.mark["line-width"]}; markers {c.mark["marker-size"]} with a {c.mark["surface-gap"]} surface ring; area fill at {c.mark["area-opacity"] * 100}%.</li>
          <li>Reference lines {c.mark["reference-line-width"]} dashed, labeled with name and value.</li>
          <li>Solid hairline grid in the recessive gray; axes and labels in text colors, never series colors.</li>
          <li>One y-axis per chart. No pie or donut (the part-to-whole bar replaces them), no 3D, no rainbow scales.</li>
          <li>A legend for two or more series, direct labels for up to four; tooltips on hover and focus; every chart has a data-table view and a written description.</li>
        </ul>
        <h3 className="ds__h3">Chart types</h3>
        <table className="ds__table">
          <thead><tr><th scope="col">Type</th><th scope="col">Use it for</th><th scope="col">Grafana equivalent</th></tr></thead>
          <tbody>{Object.entries(CHART_TYPES).map(([id, t]) => <tr key={id}><th scope="row">{t.label}</th><td>{t.job}</td><td>{t.grafana}</td></tr>)}</tbody>
        </table>
      </section>
    </div>
  );
}
