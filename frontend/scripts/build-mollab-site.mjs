#!/usr/bin/env node
/**
 * Build static landing page + code-split /demo/ interactive SPA for MolLab (default: https://mollab.org).
 * Override domain anytime via: MOLLAB_SITE_URL=https://mollab.net npm run build:site
 * Output: frontend/dist-mollab-site/
 */

import { execSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const FE_DIR = path.resolve(__dirname, "..");
const REPO_ROOT = path.resolve(FE_DIR, "..");
const OUT_DIR = path.join(FE_DIR, "dist-mollab-site");

const SITE_URL = (process.env.MOLLAB_SITE_URL || "https://mollab.org").trim().replace(/\/+$/, "");
const SITE_HOST = new URL(SITE_URL).host;

const pkg = JSON.parse(readFileSync(path.join(FE_DIR, "package.json"), "utf8"));
let appVersion = pkg.version ? `v${pkg.version}` : "";
if (!appVersion) {
  try {
    const tag = execSync("git describe --tags --abbrev=0", {
      cwd: REPO_ROOT,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    }).trim();
    if (tag) appVersion = tag;
  } catch {
    appVersion = "v2.15.0";
  }
}

rmSync(OUT_DIR, { recursive: true, force: true });
mkdirSync(OUT_DIR, { recursive: true });

console.log(`[build-mollab-site] Building code-split /demo/ SPA for ${SITE_URL} (${appVersion})...`);
execSync("npx tsc && npx vite build --config vite.mollab.demo.config.ts", {
  cwd: FE_DIR,
  stdio: "inherit",
  env: {
    ...process.env,
    VITE_DEMO_BASE: "/demo/",
    VITE_DEMO_OUT_DIR: "dist-mollab-site/demo",
  },
});

const screenshotsSrc = path.join(REPO_ROOT, "docs", "screenshots");
const SHOWCASE_VIEWS = [
  {
    id: "home",
    label: "Home Launchpad",
    file: "01-home-launchpad.png",
    caption: "Quiet Dark Obsidian Lab UI with 4-card By Role | By Workflow launcher, unified Dual | Plain | Chemist reading mode, and EPA CTX status.",
    demoHash: "#/mollab/home",
  },
  {
    id: "discovery",
    label: "Hit Discovery",
    file: "03-hit-discovery.png",
    caption: "Crop Protection | Human Pharma track switcher, 3-column funnel, SMARTS/ChemDiv pre-filters, and Live Run Blueprint.",
    demoHash: "#/mollab/discovery",
  },
  {
    id: "pareto",
    label: "Pareto Scatter",
    file: "44-hit-discovery-pareto-pharma.png",
    caption: "Interactive Human Pharma Pareto frontier scatter synced with batch Compare, Docking, and Project saves.",
    demoHash: "#/mollab/discovery",
  },
  {
    id: "docking",
    label: "Docking & PoseBusters",
    file: "45-docking-pose-sanity-prolif-barcode.png",
    caption: "Celecoxib docked in COX-2 (3LN1) with 10-check PoseBusters-style sanity scorecard, 3D pocket zoom, and 3D-CNN rescore.",
    demoHash: "#/mollab/docking",
  },
  {
    id: "qsar",
    label: "QSAR & Active Learning",
    file: "46-qsar-hygiene-active-learning.png",
    caption: "8-point QSAR dataset hygiene & leakage auditor paired with the MaxMin-UCB explore/exploit batch picker.",
    demoHash: "#/mollab/qsar",
  },
  {
    id: "spectra",
    label: "NMR Lab Tools",
    file: "47-spectra-nmr-lab-tools.png",
    caption: "Fulmer 2010 residual solvent flagger, qNMR % w/w purity calculator, and dark peak-to-atom molecule highlight map.",
    demoHash: "#/mollab/spectra",
  },
  {
    id: "tlc",
    label: "Virtual TLC Plate",
    file: "48-bench-virtual-tlc-plate.png",
    caption: "Hexane/EtOAc & DCM/MeOH silica TLC simulation with Rf/ΔRf separation verdicts and flash-column gradient guidance.",
    demoHash: "#/mollab/bench",
  },
  {
    id: "comptox",
    label: "EPA CompTox & CTX",
    file: "50-profiler-epa-comptox.png",
    caption: "Live EPA CompTox / CTX API dossier on 2,4-D with ToxCast bioactivity hit-rate, ToxValDB/ToxRefDB PODs, PFAS/EDSP/FIFRA regulatory lists, and OPERA properties.",
    demoHash: "#/mollab/profiler",
  },
  {
    id: "mcp",
    label: "43-Tool MCP Server",
    file: "49-settings-mcp-server.png",
    caption: "Self-hosted JSON-RPC 2.0 MCP server (/mcp & stdio) exposing 43 chemistry tools to Claude Desktop, Cursor, and Antigravity.",
    demoHash: "#/mollab/home",
  },
];

const outShots = path.join(OUT_DIR, "screenshots");
mkdirSync(outShots, { recursive: true });
for (const view of SHOWCASE_VIEWS) {
  const src = path.join(screenshotsSrc, view.file);
  if (existsSync(src)) {
    cpSync(src, path.join(outShots, view.file));
  } else {
    console.warn(`[build-mollab-site] Missing screenshot: ${src}`);
  }
}
const ogSrc = path.join(screenshotsSrc, "01-home-launchpad.png");
if (existsSync(ogSrc)) {
  cpSync(ogSrc, path.join(OUT_DIR, "og-mollab.png"));
}

const logoSrc = path.join(REPO_ROOT, "docs", "mollab-logo.svg");
if (existsSync(logoSrc)) {
  cpSync(logoSrc, path.join(OUT_DIR, "mollab-logo.svg"));
}
for (const iconFile of [
  "favicon.svg",
  "mollab-icon-192.png",
  "mollab-apple-touch-icon.png",
  "favicon.ico",
]) {
  const iconSrc = path.join(FE_DIR, "public", iconFile);
  if (existsSync(iconSrc)) {
    cpSync(iconSrc, path.join(OUT_DIR, iconFile));
  } else {
    console.warn(`[build-mollab-site] Missing icon asset: ${iconSrc}`);
  }
}

writeFileSync(
  path.join(OUT_DIR, "robots.txt"),
  `User-agent: *\nAllow: /\n\nSitemap: ${SITE_URL}/sitemap.xml\n`,
  "utf8"
);

writeFileSync(
  path.join(OUT_DIR, "sitemap.xml"),
  `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
  <url>
    <loc>${SITE_URL}/</loc>
    <changefreq>weekly</changefreq>
    <priority>1.0</priority>
  </url>
  <url>
    <loc>${SITE_URL}/demo/</loc>
    <changefreq>weekly</changefreq>
    <priority>0.9</priority>
  </url>
</urlset>
`,
  "utf8"
);

const firstView = SHOWCASE_VIEWS[0];
const viewsJson = JSON.stringify(SHOWCASE_VIEWS).replace(/</g, "\\u003c");

const indexHtml = `<!doctype html>
<html lang="en" class="dark">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover" />
    <title>MolLab — ${SITE_HOST} | Open-Source Molecule Learning Center</title>
    <meta
      name="description"
      content="Non-commercial, open-source Molecule Learning Center for exploring spectra, 3D orbitals, reactions, Hit Discovery, 3D docking, PoseBusters sanity, EPA CompTox / CTX toxicology, QSAR, PBPK, In Planta translation, and a 43-tool MCP server."
    />
    <link rel="canonical" href="${SITE_URL}/" />
    <meta name="theme-color" content="#060c18" />
    <meta property="og:type" content="website" />
    <meta property="og:site_name" content="MolLab (${SITE_HOST})" />
    <meta property="og:title" content="MolLab — Molecule Learning Center" />
    <meta
      property="og:description"
      content="Explore 15 interactive chemistry workbenches right in your browser, or self-host with Docker for RDKit, GFN2-xTB, OpenMM CUDA MD, 3D Docking, and 43-tool MCP integration."
    />
    <meta property="og:url" content="${SITE_URL}/" />
    <meta property="og:image" content="${SITE_URL}/og-mollab.png" />
    <meta name="twitter:card" content="summary_large_image" />
    <meta name="twitter:title" content="MolLab — Molecule Learning Center" />
    <meta
      name="twitter:description"
      content="Open-source educational sandbox for spectra, 3D orbitals, reactions, Hit Discovery, docking, QSAR & PBPK. Try the live browser demo or self-host with Docker."
    />
    <meta name="twitter:image" content="${SITE_URL}/og-mollab.png" />
    <link rel="icon" type="image/svg+xml" href="/favicon.svg?v=2" />
    <link rel="alternate icon" type="image/png" sizes="192x192" href="/mollab-icon-192.png" />
    <link rel="apple-touch-icon" href="/mollab-apple-touch-icon.png" />
    <script defer src="/_vercel/insights/script.js"></script>
    <style>
      :root {
        --bg: #050a14;
        --bg-soft: #091224;
        --card: #0b1528;
        --border: rgba(148, 163, 184, 0.16);
        --border-strong: rgba(52, 211, 153, 0.42);
        --text: #e2e8f0;
        --muted: #94a3b8;
        --dim: #64748b;
        --emerald: #34d399;
        --cyan: #22d3ee;
        --violet: #a78bfa;
      }
      * { box-sizing: border-box; }
      html, body {
        margin: 0; padding: 0;
        background: radial-gradient(circle at 18% -10%, rgba(16, 185, 129, 0.16), transparent 44%),
                    radial-gradient(circle at 82% 2%, rgba(34, 211, 238, 0.12), transparent 36%),
                    radial-gradient(circle at 50% 42%, rgba(139, 92, 246, 0.06), transparent 48%),
                    var(--bg);
        color: var(--text);
        font-family: ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
        line-height: 1.5;
        -webkit-font-smoothing: antialiased;
      }
      a { color: inherit; text-decoration: none; }
      code { font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace; }
      .wrap { max-width: 1180px; margin: 0 auto; padding: 0 20px; }
      header {
        position: sticky; top: 0; z-index: 30;
        backdrop-filter: blur(12px);
        background: rgba(5, 10, 20, 0.84);
        border-bottom: 1px solid var(--border);
      }
      .nav {
        display: flex; align-items: center; justify-content: space-between;
        gap: 16px; min-height: 62px;
      }
      .brand { display: flex; align-items: center; gap: 10px; font-weight: 700; letter-spacing: -0.02em; font-size: 16px; }
      .brand img { width: 28px; height: 28px; border-radius: 7px; }
      .brand-sub { color: var(--muted); font-weight: 500; font-size: 13px; }
      .pill {
        font-family: ui-monospace, monospace; font-size: 10px; font-weight: 600;
        padding: 2px 7px; border-radius: 999px;
        background: rgba(52, 211, 153, 0.14); color: #6ee7b7;
        border: 1px solid rgba(52, 211, 153, 0.35);
      }
      .nav-links { display: flex; align-items: center; gap: 18px; font-size: 13px; color: var(--muted); }
      .nav-links a:hover { color: #fff; }
      .btn {
        display: inline-flex; align-items: center; justify-content: center; gap: 8px;
        padding: 10px 18px; border-radius: 10px; font-size: 14px; font-weight: 600;
        border: 1px solid transparent; cursor: pointer; transition: 150ms ease;
      }
      .btn-sm { padding: 7px 13px; font-size: 13px; border-radius: 8px; }
      .btn-primary {
        background: linear-gradient(135deg, #059669, #0891b2);
        color: #f8fafc;
        box-shadow: 0 8px 28px rgba(16, 185, 129, 0.28);
      }
      .btn-primary:hover { filter: brightness(1.08); transform: translateY(-1px); }
      .btn-ghost {
        background: rgba(15, 23, 42, 0.72);
        border-color: var(--border);
        color: var(--text);
      }
      .btn-ghost:hover { border-color: var(--border-strong); background: rgba(30, 41, 59, 0.75); }
      .hero { padding: 66px 0 40px; text-align: center; }
      .eyebrow {
        display: inline-flex; align-items: center; gap: 8px;
        padding: 5px 12px; border-radius: 999px; font-size: 11px; font-weight: 600;
        letter-spacing: 0.04em; text-transform: uppercase;
        background: rgba(245, 158, 11, 0.14); color: #fcd34d;
        border: 1px solid rgba(245, 158, 11, 0.35);
        margin-bottom: 18px;
      }
      h1 {
        margin: 0 auto 16px; max-width: 840px;
        font-size: clamp(32px, 5vw, 52px); line-height: 1.08;
        letter-spacing: -0.03em; font-weight: 800;
      }
      .subhead {
        margin: 0 auto 28px; max-width: 720px;
        color: var(--muted); font-size: clamp(15px, 2vw, 18px);
      }
      .cta-row { display: flex; flex-wrap: wrap; gap: 12px; justify-content: center; }
      .stat-row {
        display: flex; flex-wrap: wrap; justify-content: center; gap: 10px;
        margin-top: 26px; font-size: 12px; color: var(--muted);
      }
      .stat-chip {
        padding: 4px 10px; border-radius: 999px;
        background: rgba(11, 21, 40, 0.8); border: 1px solid var(--border);
      }
      .stat-chip strong { color: #6ee7b7; }
      section { padding: 34px 0; }
      .sec-head {
        display: flex; flex-wrap: wrap; align-items: flex-end; justify-content: space-between;
        gap: 12px; margin-bottom: 16px;
      }
      .sec-head h2 { margin: 0; font-size: 22px; letter-spacing: -0.02em; }
      .sec-head p { margin: 2px 0 0; color: var(--muted); font-size: 13px; }
      .tabs { display: flex; flex-wrap: wrap; gap: 8px; margin-bottom: 14px; }
      .tab {
        padding: 7px 13px; border-radius: 9px; font-size: 12.5px; font-weight: 600;
        background: var(--card); border: 1px solid var(--border); color: var(--muted);
        cursor: pointer; transition: 150ms ease;
      }
      .tab:hover { color: #fff; border-color: var(--border-strong); }
      .tab.active { background: rgba(16, 185, 129, 0.18); color: #6ee7b7; border-color: rgba(52, 211, 153, 0.55); }
      .shot-frame {
        background: var(--bg-soft); border: 1px solid var(--border);
        border-radius: 16px; overflow: hidden;
        box-shadow: 0 24px 60px rgba(0, 0, 0, 0.5);
      }
      .shot-frame img { width: 100%; height: auto; display: block; }
      .shot-bar {
        display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 12px;
        padding: 12px 16px; border-top: 1px solid var(--border); background: #060d1c;
        font-size: 13px; color: var(--muted);
      }
      .pillars { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 12px; }
      .pillar { background: var(--card); border: 1px solid var(--border); border-radius: 12px; padding: 16px; }
      .pillar-tag {
        display: inline-block; font-size: 10px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.05em;
        margin-bottom: 6px; color: var(--cyan);
      }
      .pillar h3 { margin: 0 0 6px; font-size: 14.5px; color: #f8fafc; }
      .pillar p { margin: 0; font-size: 13px; color: var(--muted); }
      .quick-box {
        background: linear-gradient(135deg, rgba(10, 26, 38, 0.92), rgba(8, 14, 28, 0.96));
        border: 1px solid var(--border-strong); border-radius: 16px; padding: 22px;
      }
      .cmd-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; margin-top: 12px; }
      .cmd-card { background: #030712; border: 1px solid var(--border); border-radius: 10px; padding: 12px 14px; }
      .cmd-label { font-size: 11px; color: var(--muted); margin-bottom: 6px; font-weight: 600; }
      .cmd-row { display: flex; align-items: center; gap: 10px; overflow-x: auto; }
      .cmd-row code { font-size: 12px; color: #6ee7b7; white-space: nowrap; flex: 1; }
      .copy-btn {
        padding: 4px 9px; border-radius: 6px; border: 1px solid var(--border);
        background: #0f172a; color: #e2e8f0; font-size: 11px; cursor: pointer; flex-shrink: 0;
      }
      .copy-btn:hover { border-color: var(--border-strong); }
      .disclaimer {
        margin-top: 18px; padding: 12px 14px; border-radius: 10px;
        border: 1px solid rgba(245, 158, 11, 0.25); background: rgba(15, 23, 42, 0.55);
        color: var(--muted); font-size: 12px;
      }
      footer {
        margin-top: 40px; padding: 28px 0 42px;
        border-top: 1px solid var(--border); color: var(--dim); font-size: 12px;
      }
      .foot-row { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 12px; }
      .foot-links { display: flex; flex-wrap: wrap; gap: 16px; }
      .foot-links a:hover { color: #e2e8f0; }
      @media (max-width: 980px) {
        .pillars { grid-template-columns: repeat(2, minmax(0, 1fr)); }
        .cmd-grid { grid-template-columns: 1fr; }
      }
      @media (max-width: 640px) {
        .nav-links, .brand-sub { display: none; }
        .pillars { grid-template-columns: 1fr; }
        .hero { padding-top: 42px; }
      }
    </style>
  </head>
  <body>
    <header>
      <div class="wrap nav">
        <a class="brand" href="/">
          <img src="/mollab-logo.svg" alt="MolLab logo" />
          <span>MolLab <span class="brand-sub">· ${SITE_HOST}</span></span>
          <span class="pill">${appVersion}</span>
        </a>
        <nav class="nav-links" aria-label="Primary">
          <a href="#showcase">Views</a>
          <a href="#pillars">Capabilities</a>
          <a href="#quickstart">Self-Host</a>
          <a href="https://github.com/dkokoska/mollab" target="_blank" rel="noopener noreferrer">GitHub</a>
        </nav>
        <a class="btn btn-primary btn-sm" href="/demo/">Launch Live Demo →</a>
      </div>
    </header>

    <main class="wrap">
      <div class="hero">
        <div class="eyebrow">Non-Commercial · Educational Sandbox · Apache 2.0</div>
        <h1>A local-first Molecule Learning Center for curious chemists &amp; builders</h1>
        <p class="subhead">
          Tinker with spectra, 3D orbitals, organic reactions, Hit Discovery funnels, 3D docking,
          PoseBusters sanity checks, QSAR active learning, PBPK, and crop-protection <em>In Planta</em> models —
          right in your browser or self-hosted with Docker and a 43-tool MCP server.
        </p>
        <div class="cta-row">
          <a class="btn btn-primary" href="/demo/">Launch Interactive Browser Demo →</a>
          <a class="btn btn-ghost" href="#quickstart">Self-Host with Docker</a>
          <a class="btn btn-ghost" href="https://github.com/dkokoska/mollab" target="_blank" rel="noopener noreferrer">View on GitHub</a>
        </div>
        <div class="stat-row">
          <span class="stat-chip"><strong>15</strong> Browser-Ready Workbenches</span>
          <span class="stat-chip"><strong>43</strong> MCP &amp; Agent Tools</span>
          <span class="stat-chip"><strong>21</strong> Guided Labs</span>
          <span class="stat-chip"><strong>210</strong> Concept Atlas Terms</span>
          <span class="stat-chip"><strong>32</strong> Docking Crystal Pockets</span>
        </div>
      </div>

      <section id="showcase">
        <div class="sec-head">
          <div>
            <h2>Explore the Workbenches</h2>
            <p>Dark-canvas 2D/3D chemistry UI built for both plain-English learners and computational chemists.</p>
          </div>
          <a class="btn btn-ghost btn-sm" id="showcase-cta" href="/demo/${firstView.demoHash}">Open View in Demo →</a>
        </div>
        <div class="tabs" role="tablist" aria-label="MolLab screenshots">
          ${SHOWCASE_VIEWS.map(
            (v, idx) =>
              `<button type="button" role="tab" aria-selected="${idx === 0}" class="tab${idx === 0 ? " active" : ""}" data-view="${v.id}">${v.label}</button>`
          ).join("\n          ")}
        </div>
        <div class="shot-frame">
          <img id="shot-img" src="/screenshots/${firstView.file}" alt="${firstView.label}" />
          <div class="shot-bar">
            <span id="shot-caption">${firstView.caption}</span>
            <a href="/demo/${firstView.demoHash}" id="shot-link" style="color:#6ee7b7;font-weight:600;white-space:nowrap;">Try in /demo/ →</a>
          </div>
        </div>
      </section>

      <section id="pillars">
        <div class="sec-head">
          <div>
            <h2>Built for Dual Audiences: Plain English &amp; Chemist Detail</h2>
            <p>Every major screen toggles cleanly between intuition, full numerical readout, and Dual View.</p>
          </div>
        </div>
        <div class="pillars">
          <article class="pillar">
            <span class="pillar-tag">Explore</span>
            <h3>Spectra, Orbitals, Reactions &amp; TLC</h3>
            <p>IR/MS/NMR peak mapping, Fulmer 2010 solvent flagger, qNMR purity, GFN2-xTB HOMO/LUMO orbitals, Ertl IFG couplings, and a Virtual Silica TLC Plate simulator.</p>
          </article>
          <article class="pillar">
            <span class="pillar-tag">Discover &amp; ML</span>
            <h3>Hit Discovery &amp; Active Learning</h3>
            <p>Crop Protection &amp; Human Pharma track switcher, live plain-English Run Blueprint, ChemDiv 33k pre-filters, 8-point QSAR hygiene audit, and MaxMin-UCB Pareto frontier scatter.</p>
          </article>
          <article class="pillar">
            <span class="pillar-tag">3D Physics</span>
            <h3>Docking, PoseBusters &amp; MD</h3>
            <p>32 crystal pockets, Gnina-style 3D-CNN pose rescoring, PoseBusters 10-check geometry sanity, OpenMM CUDA MD movies with ProLIF interaction barcodes, and AlphaFold Kinome signaling.</p>
          </article>
          <article class="pillar">
            <span class="pillar-tag">Biokinetics &amp; AI</span>
            <h3>PBPK, In Planta &amp; 43-Tool MCP</h3>
            <p>Rodgers &amp; Rowland 8-organ human PBPK, 6-barrier plant translation, GIS field trials, EMA 2024 ERA, ELN notebook, and a JSON-RPC 2.0 MCP server for Claude, Cursor &amp; Antigravity.</p>
          </article>
        </div>
      </section>

      <section id="quickstart">
        <div class="quick-box">
          <div class="sec-head" style="margin-bottom:4px;">
            <div>
              <h2>Run the Full Python + RDKit + AI Stack Locally</h2>
              <p>The hosted <code>/demo/</code> runs entirely in your browser with pre-computed benchmarks. Self-host for live RDKit, custom SMILES, SQLite ELN, local LLMs, and optional CUDA GPU acceleration.</p>
            </div>
          </div>
          <div class="cmd-grid">
            <div class="cmd-card">
              <div class="cmd-label">Docker Compose (Fastest Self-Host)</div>
              <div class="cmd-row">
                <code id="cmd-docker">git clone https://github.com/dkokoska/mollab.git &amp;&amp; cd mollab &amp;&amp; docker compose up -d</code>
                <button type="button" class="copy-btn" data-copy="cmd-docker">Copy</button>
              </div>
            </div>
            <div class="cmd-card">
              <div class="cmd-label">Native Linux / macOS (with optional GPU engines)</div>
              <div class="cmd-row">
                <code id="cmd-native">git clone https://github.com/dkokoska/mollab.git &amp;&amp; cd mollab &amp;&amp; ./start.sh</code>
                <button type="button" class="copy-btn" data-copy="cmd-native">Copy</button>
              </div>
            </div>
          </div>
          <p style="margin:12px 0 0;font-size:12px;color:var(--muted);">
            Optional VPS protection: set <code>MOLLAB_ACCESS_TOKEN</code> to lock <code>/api/*</code> and <code>/mcp</code> behind Bearer auth or an HTTP-only session cookie. Set <code>MOLLAB_DATA_DIR=/data</code> to store SQLite DBs and caches cleanly on a volume.
          </p>
        </div>

        <div class="disclaimer">
          <strong>Educational &amp; Non-Commercial Disclaimer:</strong> MolLab is a personal open-source educational sandbox licensed under Apache 2.0.
          <em>In silico</em> estimates, docking scores, ADMET probabilities, PBPK curves, QSAR intervals, and AI outputs are strictly for learning and exploration — never for clinical, medical, commercial, or regulatory decisions.
          AlphaFold Kinome data (when queried) is provided under <strong>CC BY-NC 4.0</strong> for non-commercial use only.
        </div>
      </section>
    </main>

    <footer>
      <div class="wrap foot-row">
        <span>MolLab.org · Powered by open-source MolLab (${appVersion}) · Apache 2.0 educational sandbox only.</span>
        <div class="foot-links">
          <a href="https://cogworks.live" target="_blank" rel="noopener noreferrer">CogWorks</a>
          <a href="https://mollab.org">MolLab</a>
          <a href="https://intelbriefs.com" target="_blank" rel="noopener noreferrer">IntelBriefs</a>
          <a href="https://alphasportal.com" target="_blank" rel="noopener noreferrer">AlphasPortal</a>
          <a href="https://thedude.page" target="_blank" rel="noopener noreferrer">The Dude Page</a>
          <a href="https://github.com/dkokoska/mollab" target="_blank" rel="noopener noreferrer">GitHub</a>
        </div>
      </div>
    </footer>

    <script>
      const VIEWS = ${viewsJson};
      const img = document.getElementById("shot-img");
      const cap = document.getElementById("shot-caption");
      const cta = document.getElementById("showcase-cta");
      const link = document.getElementById("shot-link");
      document.querySelectorAll(".tab").forEach((btn) => {
        btn.addEventListener("click", () => {
          const v = VIEWS.find((x) => x.id === btn.dataset.view);
          if (!v) return;
          document.querySelectorAll(".tab").forEach((b) => {
            b.classList.remove("active");
            b.setAttribute("aria-selected", "false");
          });
          btn.classList.add("active");
          btn.setAttribute("aria-selected", "true");
          img.src = "/screenshots/" + v.file;
          img.alt = v.label;
          cap.textContent = v.caption;
          cta.href = "/demo/" + v.demoHash;
          link.href = "/demo/" + v.demoHash;
        });
      });
      document.querySelectorAll(".copy-btn").forEach((btn) => {
        btn.addEventListener("click", async () => {
          const el = document.getElementById(btn.dataset.copy);
          if (!el) return;
          try {
            await navigator.clipboard.writeText(el.textContent || "");
            const old = btn.textContent;
            btn.textContent = "Copied!";
            setTimeout(() => { btn.textContent = old; }, 1400);
          } catch {}
        });
      });
    </script>
  </body>
</html>
`;

writeFileSync(path.join(OUT_DIR, "index.html"), indexHtml, "utf8");
console.log(`[build-mollab-site] Wrote ${OUT_DIR}/index.html (${Buffer.byteLength(indexHtml)} bytes)`);

const demoIndexPath = path.join(OUT_DIR, "demo", "index.html");
if (existsSync(demoIndexPath)) {
  const demoHtml = readFileSync(demoIndexPath, "utf8");
  const vercelTag = '<script defer src="/_vercel/insights/script.js"></script>';
  if (!demoHtml.includes("/_vercel/insights/script.js")) {
    const updatedDemoHtml = demoHtml.replace("</head>", `    ${vercelTag}\n  </head>`);
    writeFileSync(demoIndexPath, updatedDemoHtml, "utf8");
    console.log(`[build-mollab-site] Injected Vercel Web Analytics into ${demoIndexPath}`);
  }
}
