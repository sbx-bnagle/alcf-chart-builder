import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// base "./" so the built app works from any GitHub Pages path.
export default defineConfig({
  base: "./",
  plugins: [react()],
  build: { outDir: "dist", sourcemap: false, chunkSizeWarningLimit: 1500 },
});
