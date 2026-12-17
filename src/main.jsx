import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./design-system/tokens.css";
import "./viz/viz.css";
import "./preview/page.css";
import "./styles/app.css";
import { config } from "./config.js";
import App from "./App.jsx";

if (config.fontKitUrl) {
  const link = document.createElement("link");
  link.rel = "stylesheet";
  link.href = config.fontKitUrl;
  document.head.append(link);
}

createRoot(document.getElementById("root")).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
