import fs from "node:fs";
import path from "node:path";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

const DEMO_DATA = path.resolve(__dirname, "src/apps/mollab/standalone/embeddedData.demo.json");

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      "@mollab-embedded-data": fs.existsSync(DEMO_DATA) ? DEMO_DATA : DEMO_DATA,
    },
  },
  build: {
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
  server: {
    host: true,
    port: 5174,
    proxy: {
      "/api": {
        target: "http://127.0.0.1:8090",
        changeOrigin: true,
        ws: true,
        timeout: 360_000,
        proxyTimeout: 360_000,
      },
    },
  },
});
