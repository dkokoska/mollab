import type {
  CompoundProfileResponse,
  MedChemCopilotResponse,
  MetabolitesResponse,
  ReadAcrossResponse,
} from "./types";

function escapeHtml(raw: string): string {
  return String(raw || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export function openPrintableDossier(
  profile: CompoundProfileResponse,
  metabData: MetabolitesResponse | null,
  raData: ReadAcrossResponse | null,
  aiData: MedChemCopilotResponse | null
): void {
  const win = window.open("", "_blank", "width=980,height=820");
  if (!win) {
    window.print();
    return;
  }

  const d = profile.descriptors;
  const flagged = (profile.admet?.endpoints ?? []).filter(
    (e) => e.status === "caution" || e.status === "moderate"
  );
  const keyAdmet = (profile.admet?.endpoints ?? []).filter((e) =>
    ["HIA_Hou", "Bioavailability_Ma", "BBB_Martins", "PPBR_AZ", "Clearance_Hepatocyte_AZ", "Half_Life_Obach", "hERG", "DILI", "AMES", "CYP3A4_Veith"].includes(e.key)
  );

  const html = `<!doctype html>
<html>
<head>
  <meta charset="utf-8" />
  <title>MolLab MedChem Dossier — ${escapeHtml(profile.name)}</title>
  <style>
    * { box-sizing: border-box; }
    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; color: #0f172a; margin: 28px; line-height: 1.45; }
    h1 { font-size: 22px; margin: 0 0 4px; }
    h2 { font-size: 13px; text-transform: uppercase; letter-spacing: 0.06em; color: #334155; border-bottom: 1px solid #cbd5e1; padding-bottom: 4px; margin: 18px 0 8px; }
    .meta { font-size: 12px; color: #475569; margin-bottom: 14px; }
    .mono { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 11px; background: #f8fafc; padding: 6px 8px; border: 1px solid #e2e8f0; border-radius: 6px; word-break: break-all; }
    .top-grid { display: grid; grid-template-columns: 300px 1fr; gap: 18px; align-items: start; }
    .svg-box { border: 1px solid #cbd5e1; border-radius: 8px; padding: 8px; background: #fff; text-align: center; }
    .svg-box svg { max-width: 100%; height: auto; }
    .kpi-grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 8px; }
    .kpi { border: 1px solid #e2e8f0; border-radius: 6px; padding: 6px 8px; background: #f8fafc; }
    .kpi-lbl { font-size: 10px; color: #64748b; text-transform: uppercase; }
    .kpi-val { font-size: 13px; font-weight: 700; }
    .badge { display: inline-block; padding: 2px 7px; border-radius: 4px; font-size: 11px; font-weight: 600; border: 1px solid #cbd5e1; margin-right: 6px; margin-bottom: 4px; }
    .pass { background: #ecfdf5; border-color: #6ee7b7; color: #065f46; }
    .warn { background: #fef2f2; border-color: #fca5a5; color: #991b1b; }
    table { width: 100%; border-collapse: collapse; font-size: 11.5px; margin-top: 6px; }
    th, td { border: 1px solid #e2e8f0; padding: 5px 8px; text-align: left; }
    th { background: #f1f5f9; font-weight: 600; color: #334155; }
    @media print { body { margin: 14px; } }
  </style>
</head>
<body>
  <h1>${escapeHtml(profile.name)} — Medicinal Chemistry Dossier</h1>
  <div class="meta">Formula: <strong>${escapeHtml(profile.formula)}</strong> · InChIKey: <code>${escapeHtml(profile.inchikey)}</code> · Ionization (pH 7.4): <strong>${escapeHtml(profile.ionization.ionization_type)}</strong>${profile.ionization.dominant_pka != null ? ` (pKa ${profile.ionization.dominant_pka})` : ""} · Generated ${new Date().toLocaleString()}</div>
  <div class="mono"><strong>Canonical SMILES:</strong> ${escapeHtml(profile.canonical_smiles)}</div>

  <div class="top-grid" style="margin-top: 14px;">
    <div class="svg-box">${profile.svg_alerts || profile.svg}</div>
    <div>
      <div class="kpi-grid">
        <div class="kpi"><div class="kpi-lbl">MW</div><div class="kpi-val">${d.mw} g/mol</div></div>
        <div class="kpi"><div class="kpi-lbl">cLogP / LogD7.4</div><div class="kpi-val">${d.clogp} / ${d.logd_74}</div></div>
        <div class="kpi"><div class="kpi-lbl">TPSA</div><div class="kpi-val">${d.tpsa} Å²</div></div>
        <div class="kpi"><div class="kpi-lbl">QED / SA</div><div class="kpi-val">${d.qed} / ${d.sa_score}</div></div>
        <div class="kpi"><div class="kpi-lbl">HBD / HBA</div><div class="kpi-val">${d.hbd} / ${d.hba}</div></div>
        <div class="kpi"><div class="kpi-lbl">RotB / Fsp3</div><div class="kpi-val">${d.rotb} / ${d.fsp3}</div></div>
        <div class="kpi"><div class="kpi-lbl">CNS MPO</div><div class="kpi-val">${d.cns_mpo} / 6</div></div>
        <div class="kpi"><div class="kpi-lbl">ESOL logS</div><div class="kpi-val">${profile.solubility.esol_logs} (${escapeHtml(profile.solubility.solubility_class)})</div></div>
      </div>
      <div style="margin-top: 10px;">
        <span class="badge ${profile.rules.lipinski_pass ? "pass" : "warn"}">Lipinski ${4 - profile.rules.lipinski_violations}/4</span>
        <span class="badge ${profile.rules.veber_pass ? "pass" : "warn"}">Veber ${profile.rules.veber_pass ? "Pass" : "Fail"}</span>
        <span class="badge ${profile.rules.egan_pass ? "pass" : "warn"}">Egan ${profile.rules.egan_pass ? "Pass" : "Fail"}</span>
        <span class="badge ${profile.boiled_egg.bbb_in_yolk ? "pass" : ""}">BOILED-Egg: ${escapeHtml(profile.boiled_egg.region)}</span>
        <span class="badge ${profile.alerts.length === 0 ? "pass" : "warn"}">${profile.alerts.length} PAINS/Brenk Alerts</span>
      </div>
      ${
        profile.alerts.length > 0
          ? `<ul style="font-size:11.5px; color:#991b1b; margin:6px 0 0 18px;">${profile.alerts
              .map((a) => `<li><strong>${escapeHtml(a.catalog)}:</strong> ${escapeHtml(a.description)}</li>`)
              .join("")}</ul>`
          : ""
      }
    </div>
  </div>

  ${
    keyAdmet.length > 0
      ? `<h2>ADMET-AI Deep Learning Summary (${escapeHtml(profile.admet?.device || "GPU")})</h2>
  <table>
    <thead><tr><th>Endpoint</th><th>Category</th><th>Prediction</th><th>DrugBank %ile</th><th>Status</th></tr></thead>
    <tbody>
      ${keyAdmet
        .map(
          (e) =>
            `<tr><td>${escapeHtml(e.label)}</td><td>${escapeHtml(e.category)}</td><td>${e.value.toFixed(
              e.units === "prob" ? 3 : 2
            )} ${escapeHtml(e.units)}</td><td>${
              e.drugbank_percentile != null ? `p${e.drugbank_percentile.toFixed(0)}` : "—"
            }</td><td><strong>${escapeHtml(e.status.toUpperCase())}</strong></td></tr>`
        )
        .join("")}
    </tbody>
  </table>`
      : ""
  }

  ${
    flagged.length > 0
      ? `<h2>All Flagged ADMET Alerts (${flagged.length})</h2>
  <div>${flagged
    .map(
      (f) =>
        `<span class="badge warn">${escapeHtml(f.label)}: ${f.value.toFixed(
          f.units === "prob" ? 3 : 2
        )} (${escapeHtml(f.status)})</span>`
    )
    .join("")}</div>`
      : ""
  }

  ${
    raData && raData.consensus.length > 0
      ? `<h2>Experimental Read-Across Consensus (${escapeHtml(raData.applicability_confidence)} Confidence)</h2>
  <table>
    <thead><tr><th>Metric</th><th>Source</th><th>N Analogs</th><th>Weighted Estimate</th><th>ADMET-AI</th></tr></thead>
    <tbody>
      ${raData.consensus
        .map(
          (c) =>
            `<tr><td>${escapeHtml(c.metric)}</td><td>${escapeHtml(c.source)}</td><td>${c.n_analogs}</td><td>${escapeHtml(
              c.weighted_estimate
            )}</td><td>${escapeHtml(c.admet_ai_value || "—")}</td></tr>`
        )
        .join("")}
    </tbody>
  </table>`
      : ""
  }

  ${
    aiData && aiData.proposals.length > 0
      ? `<h2>Gemini MedChem Copilot Proposals (GPU-Verified)</h2>
  <p style="font-size:12px;">${escapeHtml(aiData.executive_summary)}</p>
  <table>
    <thead><tr><th>Proposal</th><th>Modification</th><th>ΔcLogP</th><th>ΔTPSA</th><th>QED</th><th>Verified hERG / DILI / F%</th></tr></thead>
    <tbody>
      ${aiData.proposals
        .map(
          (p) =>
            `<tr><td><strong>${escapeHtml(p.name)}</strong><br/><span style="font-size:10px;color:#475569;">${escapeHtml(
              p.rationale
            )}</span></td><td>${escapeHtml(p.modification)}</td><td>${p.delta_clogp}</td><td>${p.delta_tpsa}</td><td>${
              p.qed
            }</td><td>hERG ${p.herg_prob ?? "—"} · DILI ${p.dili_prob ?? "—"} · F ${
              p.pbpk_bioavail_pct != null ? `${p.pbpk_bioavail_pct}%` : "—"
            }</td></tr>`
        )
        .join("")}
    </tbody>
  </table>`
      : ""
  }

  ${
    metabData && metabData.metabolites.length > 0
      ? `<h2>Predicted Phase I Metabolites (${metabData.metabolites.length})</h2>
  <table>
    <thead><tr><th>Pathway</th><th>Enzyme</th><th>Lability</th><th>ΔcLogP</th><th>DILI</th><th>hERG</th></tr></thead>
    <tbody>
      ${metabData.metabolites
        .map(
          (m) =>
            `<tr><td>${escapeHtml(m.pathway)}${m.reactive_alert ? " (REACTIVE RISK)" : ""}</td><td>${escapeHtml(
              m.enzyme
            )}</td><td>${escapeHtml(m.lability)}</td><td>${m.delta_clogp}</td><td>${m.dili_prob ?? "—"}</td><td>${
              m.herg_prob ?? "—"
            }</td></tr>`
        )
        .join("")}
    </tbody>
  </table>`
      : ""
  }
</body>
</html>`;

  win.document.open();
  win.document.write(html);
  win.document.close();
  win.focus();
  setTimeout(() => {
    if (!win.closed) win.print();
  }, 250);
}
