// Builds the drop-in widget library for Drupal: public/embed/alcf-viz.js + alcf-viz.css
// (one self-contained file each; ECharts is bundled, only the line and bar modules).
import { defineConfig } from "vite";

export default defineConfig({
  publicDir: false,
  // Library builds keep process.env references; ECharts reads NODE_ENV, which browsers lack.
  define: { "process.env.NODE_ENV": JSON.stringify("production") },
  build: {
    outDir: "public/embed",
    emptyOutDir: true,
    lib: {
      entry: "src/viz/embed.js",
      name: "AlcfViz",
      formats: ["iife"],
      fileName: () => "alcf-viz.js",
      cssFileName: "alcf-viz",
    },
    rolldownOptions: { output: { exports: "named" } },
    minify: true,
    sourcemap: false,
  },
});
