export default function Help() {
  return (
    <div className="ds help">
      <header className="ds__header">
        <p className="eyebrow">Help</p>
        <h1 className="alcf-type-display ds__title">How requests work</h1>
      </header>
      <section className="ds__section">
        <ol className="steps">
          <li><strong>Add data.</strong> Upload a CSV or JSON file, paste a table from a spreadsheet, or load a URL. Fill in the source line, the owner, and how often the numbers should refresh. Data stays in this browser.</li>
          <li><strong>Build panels.</strong> Add a panel and pick a dataset, fields and a chart type, as in Grafana. The editor suggests a type from the shape of the data and flags anything the ALCF design system doesn't allow. For an intro or a note, add a Text panel. Or describe what you want to the assistant.</li>
          <li><strong>Arrange.</strong> Choose the background color and the placement: full width (6/6), the main column (4/6) or the side column (2/6). Panels sit on the site's 6-column grid inside it. Set each panel's width, and reorder by dragging or with the arrows.</li>
          <li><strong>Check widths.</strong> The area under the toolbar shows the widget at the page's column width on its background color, and nothing else from the page. Fit uses your window's width; Phone, Tablet, Laptop and Wide show those sizes.</li>
          <li><strong>Approve and send.</strong> From Actions, create an email to the communications lead and the Sandbox Studio developer with the widget file, a preview page, the data and a README attached. The communications lead approves release; the developer places it in Drupal.</li>
        </ol>
      </section>
      <section className="ds__section">
        <h2 className="alcf-type-heading-2">Good to know</h2>
        <ul className="plain">
          <li><strong>Drafts</strong> are saved in this browser only. Use Actions › Export to keep a file copy or to move a draft to another computer, and Actions › Import to open it again.</li>
          <li><strong>Refresh.</strong> The site shows a snapshot of your data. The interval you set tells the web team how often to update it; they can automate this when the data lives at a stable URL.</li>
          <li><strong>Colors</strong> can't be picked by hand. Choose how color is used (automatic, emphasis, sequential, status) and the palette does the rest, so every chart on the site matches and stays readable for people with color-vision deficiencies.</li>
          <li><strong>Alt text</strong> (the description) is required for every chart. Say what it shows and the main takeaway.</li>
          <li><strong>The assistant</strong> uses your own Anthropic API key, stored in this browser. It can only choose from the same chart types and settings as the editor, and its work passes the same design check.</li>
          <li><strong>Fonts.</strong> Previews use the site's Adobe Fonts kit. If Proxima Nova doesn't load, previews fall back to a system sans-serif; spacing will look slightly different from the live site.</li>
          <li><strong>Sign-in</strong> is a placeholder for this prototype.</li>
        </ul>
      </section>
    </div>
  );
}
