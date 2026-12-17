import { useEffect, useRef } from "react";
import { renderPanel } from "../viz/render.js";

// React wrapper around the framework-free renderer, so the builder shows exactly what ships.
export default function PanelView({ panel, dataset, surface = "light", timeRange, interactive = true }) {
  const ref = useRef(null);
  const dataKey = dataset ? `${dataset.id}|${dataset.fetchedAt}|${dataset.rows.length}|${dataset.columns.map((c) => c.name + c.type).join()}|${dataset.source?.description}` : "none";
  const panelKey = JSON.stringify(panel);
  useEffect(() => {
    const handle = renderPanel(ref.current, panel, dataset, { surface, timeRange, interactive });
    return () => handle.destroy();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [panelKey, dataKey, surface, timeRange, interactive]);
  return <div ref={ref} className="panel-view" data-surface={surface} />;
}
