export default function Help() {
  return (
    <div className="ds help">
      <header className="ds__header">
        <p className="eyebrow">Help</p>
        <h1 className="alcf-type-display ds__title">How requests work</h1>
      </header>
      <section className="ds__section">
        <ol className="steps">
          <li><strong>Add data.</strong> Choose Add › Data. Upload a CSV or JSON file, paste a table from a spreadsheet, or load a URL. Fill in the source line, the owner, and how often the numbers should refresh. Data stays in this browser.</li>
          <li><strong>Build panels.</strong> Choose Add › Chart and pick a dataset, fields and a chart type, as in Grafana. The editor suggests a type from the shape of the data and flags anything the ALCF design system doesn't allow. For an intro or a note, choose Add › Text. Or describe what you want to the assistant (the sparkle button).</li>
          <li><strong>Group them, if it helps.</strong> A dashboard is a panel that holds other panels under one heading, with a time range they share. Drag one chart onto the middle of another to put both in a new dashboard, or choose Add › Dashboard. Drag panels in and out of a dashboard; drop on a panel's edge to place it beside that panel instead. Panels don't have to be in a dashboard, and a dashboard can't hold another dashboard.</li>
          <li><strong>Arrange.</strong> Use the options at the top right of the page view. Background sets the page color behind the widget. Columns sets how much of the site's 6-column grid the widget spans: 6/6 (full width), 4/6, 3/6 or 2/6. Set each panel's width with its toolbar or in the editor, and reorder by dragging or with the arrows.</li>
          <li><strong>Check widths.</strong> The page view shows the widget at its column width on its background, and nothing else from the page. Viewport switches between this window's width (Fit) and phone, tablet, laptop and wide-screen widths. Tables too wide for their space turn sideways: column names go down the left side and stay put while the values scroll.</li>
          <li><strong>Approve and send.</strong> Approve creates an email to the communications lead and the Sandbox Studio developer with the widget file, a preview page, the data and a README attached. The communications lead approves release; the developer places it in Drupal.</li>
        </ol>
      </section>
      <section className="ds__section">
        <h2 className="alcf-type-heading-2">Good to know</h2>
        <ul className="plain">
          <li><strong>Drafts</strong> are saved in this browser only (its local storage for this site), never on a server. Another browser, a private window or clearing site data starts empty. The page icon beside the title lists them. To keep a file copy or move a draft to another computer, use Import and export (the arrows button) › Chart Builder file.</li>
          <li><strong>Grafana.</strong> Import and export also writes a Grafana dashboard file: each chart becomes the nearest Grafana panel with the numbers it shows, and dashboards become rows. Import it in Grafana from Dashboards › New › Import, with a TestData data source. Grafana dashboard files import here too; panels that query live data come in without it. Colors, eyebrows and subtitles stay in this tool.</li>
          <li><strong>Undo</strong> with Cmd+Z (Ctrl+Z on Windows); redo with Shift+Cmd+Z (Ctrl+Y or Shift+Ctrl+Z on Windows). In a text field, Cmd+Z undoes your typing first, then the change before it. In the panel editor it steps back through the changes made since the editor opened; Discard drops them all.</li>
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
