import fs from "node:fs";
import path from "node:path";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { viteSingleFile } from "vite-plugin-singlefile";

const LOCAL_DATA = path.resolve(__dirname, "src/apps/mollab/standalone/embeddedData.local.json");
const DEMO_DATA = path.resolve(__dirname, "src/apps/mollab/standalone/embeddedData.demo.json");

const useLocal = process.env.MOLLAB_PORTABLE_DEMO !== "1" && fs.existsSync(LOCAL_DATA);

export default defineConfig({
  plugins: [react(), viteSingleFile()],
  base: "./",
  resolve: {
    alias: {
      "@mollab-embedded-data": useLocal ? LOCAL_DATA : DEMO_DATA,
    },
  },
  define: {
    "import.meta.env.VITE_STANDALONE": JSON.stringify("true"),
  },
  build: {
    outDir: "../exports/portable_build",
    emptyOutDir: true,
    assetsInlineLimit: 100_000_000,
    cssCodeSplit: false,
  },
});
