import React from "react";
import { Beaker, Bot, CheckCircle2, ChevronDown, ChevronUp } from "lucide-react";
import { IS_STANDALONE } from "../../api";
import type {
  CompoundProfileResponse,
  CropHazardDatasetsResponse,
  EnvFateAssessmentResponse,
  GhsHazardResponse,
  MedChemCopilotResponse,
  QuantumProfileResponse,
  ReadAcrossResponse,
} from "../../types";
import {
  normalizeSafetySubTab,
  type ProfilerAudienceMode,
  type SafetySubTab,
  type StoryLensId,
  type TriageSummary,
} from "./shared";

interface ProfilerAudienceBriefProps {
  audience: ProfilerAudienceMode;
  storyLens: StoryLensId;
  safetySubTab: SafetySubTab;
  profile: CompoundProfileResponse;
  isAgroMode: boolean;
  triageSummary: TriageSummary | null;
  hazardDs: CropHazardDatasetsResponse | null;
  ghsData: GhsHazardResponse | null;
  envFateData: EnvFateAssessmentResponse | null;
  quantumData?: QuantumProfileResponse | null;
  raData: ReadAcrossResponse | null;
  aiData: MedChemCopilotResponse | null;
  collapsed: boolean;
  onToggleCollapsed: () => void;
  onExplainInAgent?: (prompt: string, smiles?: string, name?: string) => void;
}

export const ProfilerAudienceBrief: React.FC<ProfilerAudienceBriefProps> = ({
  audience,
  storyLens,
  safetySubTab,
  profile,
  isAgroMode,
  triageSummary,
  hazardDs,
  ghsData,
  envFateData,
  quantumData = null,
  raData,
  aiData,
  collapsed,
  onToggleCollapsed,
  onExplainInAgent,
}) => {
  const d = profile.descriptors;
  const activeSafetyGroup = normalizeSafetySubTab(safetySubTab);
  const flaggedAdmet = (profile.admet?.endpoints ?? []).filter(
    (ep) => ep.status === "caution" || ep.status === "moderate"
  );

  // Build lens-aware Plain English & Chemist Detail narratives
  let plainHeadline = "Plain English Takeaway";
  let plainText = "";
  let chemistHeadline = "Chemist Technical Readout";
  let chemistText = "";

  if (storyLens === "envelope") {
    plainHeadline = "In Plain English · Molecule Fit & Movement";
    const sizeText =
      d.mw <= 350 ? "small and nimble" : d.mw <= 500 ? "medium-sized" : "relatively large";
    const lipoText =
      d.clogp < 1
        ? "water-loving (dissolves well, may bounce off waxy plant cuticles or lipid membranes)"
        : d.clogp <= 3.5
        ? "right in the balanced water/oil sweet spot for leaf or gut absorption"
        : "very oil-loving (enters waxy barriers quickly, though aqueous solubility can lag)";

    plainText = `${profile.name} is a ${sizeText} molecule (${d.mw} Da) that is ${lipoText}. `;
    if (isAgroMode && profile.agro) {
      const mob = profile.agro.mobility_class.split(" (")[0];
      plainText += `Inside crops and weeds, it acts like a "${mob}" compound (Herbicide Fit ${profile.agro.herbicide_score}/100). `;
    } else {
      plainText += `Its membrane permeation sits in "${profile.boiled_egg.region}" (QED ${d.qed}). `;
    }
    plainText +=
      d.sa_score <= 4
        ? `Synthesis complexity is low (SA ${d.sa_score}/10), meaning analogs are straightforward to make.`
        : `Synthesis score is ${d.sa_score}/10 — expect multi-step synthesis if you modify the core.`;

    chemistHeadline = "Chemist Readout · Physchem & Envelope";
    chemistText = `MW=${d.mw} | cLogP=${d.clogp} | LogD7.4=${d.logd_74} | TPSA=${d.tpsa} A^2 | HBD/HBA=${d.hbd}/${d.hba} | ESOL=${profile.solubility.esol_mg_ml} mg/mL (${profile.solubility.solubility_class}) | pKa=${
      profile.ionization.dominant_pka != null
        ? `${profile.ionization.dominant_pka} (${profile.ionization.ionization_type})`
        : profile.ionization.ionization_type
    } | SA=${d.sa_score}/10`;
    if (isAgroMode && profile.agro) {
      chemistText += ` | Tice=${profile.agro.tice_herbicide_pass ? "Pass" : "Fail"} (H=${profile.agro.herbicide_score}/100) | ${profile.agro.mobility_class}`;
    } else {
      chemistText += ` | QED=${d.qed} | BOILED-Egg=${profile.boiled_egg.region}`;
    }
  } else if (storyLens === "quantum") {
    plainHeadline = "In Plain English · Electrons, Charge Map & Reactive Hotspots";
    plainText = quantumData
      ? quantumData.plain_summary
      : `Maps where electrons sit in ${profile.name} in 3D: red zones attract metals/positive H-bond donors, blue zones attract nucleophiles/water hydrolysis, and the orbital gap forecasts whether sunlight will break the molecule down.`;
    chemistHeadline = "Chemist Readout · Frontier Orbitals & Fukui Hotspots";
    chemistText = quantumData
      ? quantumData.chemist_summary
      : `Running ${profile.name} through GFN2-xTB / EHT-QM gives HOMO/LUMO eV, gap, Debye dipole, partial charges, and atom-resolved Fukui indices (f⁻ CYP450, f⁺ hydrolysis, f⁰ UV radical).`;
  } else if (storyLens === "mechanism") {
    const moa = hazardDs?.moa_prediction;
    plainHeadline = "In Plain English · How It Works (Mode of Action)";
    if (moa?.predicted_code) {
      plainText = moa.novel_moa_candidate
        ? `${profile.name} does not match well-known herbicide or pesticide chemical families closely — making it a potential novel Mode of Action candidate (closest group: ${moa.predicted_code}). `
        : `${profile.name} matches the "${moa.predicted_code}" (${moa.predicted_moa_label || "crop protection"}) mode of action family based on structural and 3D shape similarity. `;
    } else {
      plainText = `Inspecting which known target enzymes or close structural cousins match ${profile.name}. `;
    }
    plainText += raData
      ? `Read-across found ${raData.analogs.length} experimental neighbors (${raData.applicability_confidence} confidence) to ground potency expectations.`
      : `Click Run Read-Across below to pull ChEMBL / experimental potency data from closest look-alike molecules.`;

    chemistHeadline = "Chemist Readout · MoA Classifier & SAR Read-Across";
    chemistText = `MoA=${moa?.predicted_code || "Pending"}${
      moa?.predicted_moa_label ? ` (${moa.predicted_moa_label})` : ""
    }${moa?.novel_moa_candidate ? " [OOD Novel-MoA Flag]" : ""} | ReadAcross=${
      raData
        ? `${raData.analogs.length} analogs (${raData.applicability_confidence} conf.)`
        : "not yet queried"
    } | Rings=${d.rings} (Ar=${d.aromatic_rings}, Fsp3=${d.fsp3})`;
  } else if (storyLens === "safety") {
    const subLabel =
      activeSafetyGroup === "alerts"
        ? "Alerts & GHS"
        : activeSafetyGroup === "ecotox"
        ? "Ecotox & Wildlife"
        : activeSafetyGroup === "comptox"
        ? "EPA CompTox / CTX"
        : activeSafetyGroup === "admet"
        ? "ADMET & Bio-Models"
        : "Lab & OECD Evidence";
    plainHeadline = `In Plain English · ${subLabel}`;
    const alertCount = profile.alerts.length;
    const highCount = profile.alerts.filter((a) => a.severity === "high").length;
    const beeRisk = hazardDs?.bee_toxicity.risk_level ?? "Unscreened";
    const aqRisk = hazardDs?.epa_ecotox?.aquatic_risk_level ?? "Unscreened";

    if (activeSafetyGroup === "alerts") {
      plainText =
        alertCount === 0
          ? `${profile.name} passed all structural toxicophore scans with 0 chemical warning flags.`
          : `${profile.name} triggered ${alertCount} structural alert${alertCount > 1 ? "s" : ""}${
              highCount > 0 ? ` (${highCount} high-severity)` : ""
            } — meaning a piece of the molecule looks like a known reactive or toxic group.`;
      if (ghsData?.found) {
        plainText += ` PubChem GHS lists "${ghsData.signal_word || `${ghsData.h_statements.length} H-codes`}".`;
      }
    } else if (activeSafetyGroup === "ecotox") {
      plainText = `Wildlife & food-safety read-across: ApisTox honeybee risk reads "${beeRisk}" and EPA ECOTOX aquatic risk reads "${aqRisk}". Inspect multi-taxa endpoints (fish, daphnia, algae, birds, worms) and EFSA regulatory neighbors below.`;
    } else if (activeSafetyGroup === "comptox") {
      plainText = `Authoritative US EPA CompTox / CTX evidence for ${profile.name}: ToxCast/Tox21 bioactivity hit-calls, ToxValDB points of departure (RfD, ADI, NOAEL, LD50), cancer/genetox calls, PFAS/EDSP/FIFRA/TSCA list flags, and OPERA fate predictions.`;
    } else if (activeSafetyGroup === "admet") {
      plainText = `This tab runs deep-learning toxicity & body-handling models (ADMET-AI + GPU TxGemma/CellGemma). ${
        flaggedAdmet.length === 0
          ? `All ${profile.admet?.endpoints.length ?? 0} ADMET endpoints look favorable or clean.`
          : `${flaggedAdmet.length} of ${profile.admet?.endpoints.length ?? 44} predicted ADMET endpoints show moderate/caution flags (such as liver, hERG, or Ames toxicity).`
      }`;
    } else {
      plainText = `Here computer predictions meet real wet-lab records: inspect IUCLID measured dossiers alongside OECD QSAR Toolbox 4.9 profilers so you know what is measured lab fact vs. model estimate.`;
    }

    chemistHeadline = "Chemist Readout · Toxicity, ADMET & Regulatory Evidence";
    chemistText = `Verdict=${triageSummary?.overallVerdict ?? "Clean"} | Alerts=${alertCount} (High=${highCount}) | Bee=${beeRisk} | Aquatic=${aqRisk} | ED=${
      profile.agro?.endocrine_risk_level ?? "Unknown"
    } | ADMET_flagged=${flaggedAdmet.length}/${profile.admet?.endpoints.length ?? 0}${
      ghsData?.found ? ` | GHS=${ghsData.signal_word || `${ghsData.h_statements.length} H-codes`}` : ""
    }`;
  } else if (storyLens === "fate_reg") {
    plainHeadline = "In Plain English · Soil Breakdown, Water Risk & Approvals";
    const dt50 = envFateData?.soil_dt50_days ?? profile.agro?.soil_dt50_days;
    const gus = envFateData?.exposure?.gus_at_ph ?? envFateData?.gus_score ?? profile.agro?.gus_score;
    const traps = envFateData?.degradate_trap_count ?? 0;
    plainText = `After spraying, ${profile.name} takes about ${
      dt50 != null ? `${dt50} days` : "an estimated window"
    } for half of it to break down in soil (${
      envFateData?.persistence_class ?? profile.agro?.persistence_class ?? "screening"
    }). `;
    if (gus != null) {
      plainText +=
        gus > 2.8
          ? `Its GUS leaching score (${gus.toFixed(2)}) is high — rain can push it down toward groundwater. `
          : gus >= 1.8
          ? `Its GUS leaching score (${gus.toFixed(2)}) is moderate (transitional mobility). `
          : `Its GUS leaching score (${gus.toFixed(2)}) is low, so it mostly stays bound in upper soil. `;
    }
    if (traps > 0) {
      plainText += `Careful: ${traps} breakdown byproduct${traps > 1 ? "s" : ""} may be more persistent or toxic than the parent itself.`;
    } else if (envFateData?.tfa_precursor || profile.agro?.tfa_precursor) {
      plainText += `Note: contains a -CF3 handle that can generate persistent mobile TFA in water.`;
    }

    chemistHeadline = "Chemist Readout · Environmental Fate, Degradates & PMT";
    chemistText = `DT50_soil=${dt50 ?? "?"}d (${
      envFateData?.soil_dt50_source || envFateData?.persistence_class || "model"
    }) | logKoc(pH6.5)=${
      envFateData?.log_koc_ph65 ?? profile.agro?.log_koc ?? "?"
    } | GUS=${gus != null ? gus.toFixed(2) : "?"} | PMT=${
      envFateData?.pmt_status ?? profile.agro?.pmt_status ?? "Pass"
    } | DegTraps=${traps}${
      envFateData?.tfa_precursor ? " | -CF3/TFA=True" : ""
    }`;
  } else {
    plainHeadline = "In Plain English · Next Design Moves";
    plainText = `Ready to improve ${profile.name}? Use the MedChem Optimization Copilot below to generate safer, better-balanced structural tweaks, or jump to Lead Lab to evolve analogs while preserving potency.`;
    if (aiData && aiData.proposals.length > 0) {
      plainText = `${aiData.proposals.length} AI-proposed structural edits are ready below for ${profile.name} — compare delta QED/cLogP and side-effect improvements before sending winners to Lead Lab.`;
    }

    chemistHeadline = "Chemist Readout · Optimization Context";
    chemistText = `Seed=${profile.canonical_smiles} | MW=${d.mw} | cLogP=${d.clogp} | SA=${d.sa_score}/10 | Alerts=${profile.alerts.length} | Flagged_ADMET=${flaggedAdmet.length} | Copilot_proposals=${
      aiData?.proposals.length ?? 0
    }`;
  }

  return (
    <div className="space-y-2">
      {collapsed ? (
        <div className="bg-[#0f1523] border border-slate-800/80 rounded-lg px-3 py-1.5 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2 min-w-0 text-slate-300">
            <span className="font-semibold text-slate-400 text-[10px] uppercase tracking-wider shrink-0">
              {audience === "chemist" ? chemistHeadline : plainHeadline}:
            </span>
            <span className="truncate text-[11px] text-slate-300">
              {audience === "chemist" ? chemistText : plainText}
            </span>
          </div>
          <button
            type="button"
            onClick={onToggleCollapsed}
            className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-slate-900/70 hover:bg-slate-800 border border-slate-800 text-slate-300 text-[10px] shrink-0"
          >
            Brief <ChevronDown className="w-3 h-3" />
          </button>
        </div>
      ) : (
        <div
          className={`grid gap-3 ${
            audience === "dual" ? "grid-cols-1 lg:grid-cols-2" : "grid-cols-1"
          }`}
        >
          {(audience === "dual" || audience === "plain") && (
            <div className="bg-[#0f1523] border border-slate-800/80 border-l-2 border-l-emerald-500/70 rounded-lg p-3 space-y-1">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-emerald-300 flex items-center gap-1.5">
                  <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                  <span>{plainHeadline}</span>
                </div>
                <div className="flex items-center gap-1.5">
                  {!IS_STANDALONE && onExplainInAgent && (
                    <button
                      type="button"
                      onClick={() =>
                        onExplainInAgent(
                          `Explain ${profile.name} (${profile.canonical_smiles}) in plain English: walk through its key descriptors, ${
                            isAgroMode
                              ? "plant mobility, soil leaching/fate, MoA, and ecotox alerts"
                              : "oral/BBB permeation, ADMET flags, and PK profile"
                          }, and highlight the biggest lesson from this structure.`,
                          profile.canonical_smiles,
                          profile.name
                        )
                      }
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/40 text-emerald-200 font-semibold text-[10.5px]"
                    >
                      <Bot className="w-3 h-3" />
                      Ask Agent →
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={onToggleCollapsed}
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-300 text-[10.5px]"
                  >
                    Hide <ChevronUp className="w-3 h-3" />
                  </button>
                </div>
              </div>
              <p className="text-xs text-slate-200 leading-relaxed">{plainText}</p>
            </div>
          )}

          {(audience === "dual" || audience === "chemist") && (
            <div className="bg-slate-900/70 border border-slate-700/80 rounded-xl p-3.5 space-y-1.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-sky-300 flex items-center gap-1.5">
                  <Beaker className="w-3.5 h-3.5 shrink-0" />
                  <span>{chemistHeadline}</span>
                </div>
                {audience === "chemist" && (
                  <button
                    type="button"
                    onClick={onToggleCollapsed}
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-300 text-[10.5px]"
                  >
                    Hide <ChevronUp className="w-3 h-3" />
                  </button>
                )}
              </div>
              <p className="text-[11px] font-mono text-slate-200 leading-relaxed break-words">
                {chemistText}
              </p>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
