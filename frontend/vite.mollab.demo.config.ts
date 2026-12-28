import path from "node:path";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

const DEMO_DATA = path.resolve(__dirname, "src/apps/mollab/standalone/embeddedData.demo.json");
const demoBase = process.env.VITE_DEMO_BASE || "./";
const demoOutDir = process.env.VITE_DEMO_OUT_DIR || "dist-mollab-demo";

export default defineConfig({
  base: demoBase,
  plugins: [react()],
  resolve: {
    alias: {
      "@mollab-embedded-data": DEMO_DATA,
    },
  },
  define: {
    "import.meta.env.VITE_STANDALONE": JSON.stringify("true"),
  },
  build: {
    outDir: demoOutDir,
    emptyOutDir: true,
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (!id.includes("node_modules")) return undefined;
          if (id.includes("3dmol")) return "3Dmol";
          if (id.includes("openchemlib")) return "openchemlib";
          if (id.includes("leaflet")) return "leaflet";
          if (id.includes("recharts") || id.includes("d3-")) return "charts";
          if (id.includes("lucide-react")) return "icons";
          return "vendor";
        },
      },
    },
  },
});
