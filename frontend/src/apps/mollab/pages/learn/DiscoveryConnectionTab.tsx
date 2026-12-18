import React, { useMemo, useState } from "react";
import {
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  FlaskConical,
  LayoutGrid,
  Target,
} from "lucide-react";
import type { LabActionSpec } from "../../learnData";
import type { DomainProfileId } from "../../types";
import type { LearnAudience } from "./PlatformMapTab";

interface Props {
  audience: LearnAudience;
  domainProfile: DomainProfileId;
  totalCapabilities: number;
  onLaunchAction: (action: LabActionSpec) => void;
  onJumpToStage: (stageId: string) => void;
  onOpenCapabilities: () => void;
  onOpenPathways: () => void;
}

const DOMAIN_DIFFS = [
  {
    title: "1. Modulation vs. Inhibition",
    badge: "Mechanism",
    badgeClass: "bg-cyan-500/12 border-cyan-500/30 text-cyan-200",
    plain:
      "Agro actives almost always shut off an essential enzyme to kill a pest. Pharma drugs often tune human targets—as agonists, partial agonists, allosteric modulators (GPCRs/channels), or protein degraders (PROTACs/glues).",
    chemist:
      "Beyond orthosteric Ki blockade: GPCR efficacy/bias, ion-channel PAM/NAMs, covalent warheads & E3-ligase degraders.",
  },
  {
    title: "2. Safety Window vs. Species Selectivity",
    badge: "Selectivity",
    badgeClass: "bg-amber-500/12 border-amber-500/30 text-amber-200",
    plain:
      "Crop protection separates pest from crop, bees, and soil. Medicine modulates a human protein inside a human patient, so paralog selectivity and heart/liver safety margins dominate.",
    chemist:
      "Therapeutic index (free Cmax/IC50 vs. hERG, DILI, CYP3A4 DDI, kinome selectivity) vs. crop safeners & ecotox.",
  },
  {
    title: "3. Shared ~10–15% Non-Protein Targets",
    badge: "Non-Protein",
    badgeClass: "bg-emerald-500/12 border-emerald-500/30 text-emerald-200",
    plain:
      "Both domains share ~85–90% protein-pocket MoAs and ~10–15% non-protein MoAs—just hitting different structures (plus biologics/RNA therapeutics outside small-molecule scope).",
    chemist:
      "Agro: membranes, FRAC M multi-site, HRAC 22 redox · Pharma: DNA alkylators/intercalators, 30S/50S bacterial rRNA, microbial membranes.",
  },
] as const;

export const DiscoveryConnectionTab: React.FC<Props> = ({
  audience,
  domainProfile,
  totalCapabilities,
  onLaunchAction,
  onJumpToStage,
  onOpenCapabilities,
  onOpenPathways,
}) => {
  const [chainView, setChainView] = useState<"both" | "agro" | "pharma">("both");
  const [showDomainDiffs, setShowDomainDiffs] = useState(true);

  const usePharmaTargetLaunch =
    chainView === "pharma" || (chainView === "both" && domainProfile.startsWith("pharma"));

  const chainNodes = useMemo(() => {
    if (chainView === "pharma") {
      return [
        {
          step: "1 · Molecule",
          plain: "The oral, IV, or CNS-penetrant small molecule you dose.",
          chemist: "SMILES / Ro5 · CNS MPO · bRo5 / Alerts",
          status: "In MolLab",
          stageId: "stage_profile",
          partial: false,
        },
        {
          step: "2 · Delivery & Survival",
          plain: "Absorbed across the gut, survives CYP3A4 liver first-pass & crosses BBB.",
          chemist: "PBPK (HIA / DDI) + BBB & P-gp efflux",
          status: "In MolLab",
          stageId: "stage_biokinetics",
          partial: false,
        },
        {
          step: "3 · Target Protein / Enzyme",
          plain: "Human or pathogen protein (kinase, GPCR, protease, ion channel, DHFR).",
          chemist: "17 Pharma Crystal PDBs / Boltz-2",
          status: "In MolLab",
          stageId: "stage_binding",
          partial: false,
        },
        {
          step: "4 · Binding Pocket",
          plain: "Orthosteric keyhole (P1) or allosteric site bypassing clinical mutants (e.g. T315I).",
          chemist: "Voronoi α-spheres + Vina + 3D-CNN / TSR ΔΔG",
          status: "In MolLab",
          stageId: "stage_binding",
          partial: false,
        },
        {
          step: "5 · Pathway → Phenotype",
          plain: "Downstream signaling cascade → clinical efficacy biomarker & off-target risk.",
          chemist: "Benchmarks mapped; pathway flux is wet-lab / clinic",
          status: "Ref Map · Lab",
          stageId: "stage_biokinetics",
          partial: true,
        },
        {
          step: "6 · Mode of Action",
          plain: "Pharmacological class & target annotation (Type-II Kinase, Statin, SSRI, β-lactam).",
          chemist: "17 Pharma Benchmarks · Selectivity Panel",
          status: "In MolLab",
          stageId: "stage_discover",
          partial: false,
        },
      ] as const;
    }
    if (chainView === "agro") {
      return [
        {
          step: "1 · Molecule",
          plain: "The small chemical key you spray or apply in the field.",
          chemist: "SMILES / ADMET / Crop Alerts",
          status: "In MolLab",
          stageId: "stage_profile",
          partial: false,
        },
        {
          step: "2 · Delivery & Survival",
          plain: "Crosses leaf cuticle, moves in phloem/xylem & survives CYP/GST detox.",
          chemist: "Foliar ODE + NTSR + Safener",
          status: "In MolLab",
          stageId: "stage_biokinetics",
          partial: false,
        },
        {
          step: "3 · Target Protein / Enzyme",
          plain: "3D biological machine in weed, fungus, or insect (HPPD, ALS, SDH, AChE).",
          chemist: "11 Agro Crystal PDBs / Boltz-2",
          status: "In MolLab",
          stageId: "stage_binding",
          partial: false,
        },
        {
          step: "4 · Binding Pocket",
          plain: "Active keyhole (P1) or unmutated side pocket (P2–P6).",
          chemist: "Voronoi α-spheres + Vina / TSR ΔΔG",
          status: "In MolLab",
          stageId: "stage_binding",
          partial: false,
        },
        {
          step: "5 · Pathway → Phenotype",
          plain: "Downstream biochemical cascade & visible weed/pest symptom.",
          chemist: "MoA + Kill % modeled; pathway flux is wet-lab",
          status: "Ref Map · Lab",
          stageId: "stage_biokinetics",
          partial: true,
        },
        {
          step: "6 · Mode of Action",
          plain: "Official target + mechanism label (HRAC / FRAC / IRAC).",
          chemist: "38-class ML + USRCAT OOD",
          status: "In MolLab",
          stageId: "stage_discover",
          partial: false,
        },
      ] as const;
    }
    return [
      {
        step: "1 · Molecule",
        plain: "The small chemical key you dose (medicine) or spray (crop active).",
        chemist: "SMILES / Ro5 · CNS MPO · bRo5 / Alerts",
        status: "In MolLab",
        stageId: "stage_profile",
        partial: false,
      },
      {
        step: "2 · Delivery & Survival",
        plain: "Survives gut/liver ADME & BBB (pharma) or leaf cuticle & CYP/GST detox (agro).",
        chemist: "PBPK + BBB/P-gp · Foliar ODE + NTSR",
        status: "In MolLab",
        stageId: "stage_biokinetics",
        partial: false,
      },
      {
        step: "3 · Target Protein / Enzyme",
        plain: "3D biological machine: kinase, GPCR, protease, plant enzyme, or ion channel.",
        chemist: "28 Crystal PDBs (17 Pharma + 11 Agro) / Boltz-2",
        status: "In MolLab",
        stageId: "stage_binding",
        partial: false,
      },
      {
        step: "4 · Binding Pocket",
        plain: "Orthosteric active keyhole (P1) or mutant-evading allosteric pocket (P2–P6).",
        chemist: "Voronoi α-spheres + Vina + 3D-CNN / TSR ΔΔG",
        status: "In MolLab",
        stageId: "stage_binding",
        partial: false,
      },
      {
        step: "5 · Pathway → Phenotype",
        plain: "Downstream cascade → clinical biomarker/effect or visible weed/pest symptom.",
        chemist: "MoA & outcomes mapped; pathway flux is wet-lab",
        status: "Ref Map · Lab",
        stageId: "stage_biokinetics",
        partial: true,
      },
      {
        step: "6 · Mode of Action",
        plain: "Official target & mechanism class (ATC/Pharma class or HRAC/FRAC/IRAC).",
        chemist: "32 Ref Pathways · 38-class ML + USRCAT OOD",
        status: "In MolLab",
        stageId: "stage_discover",
        partial: false,
      },
    ] as const;
  }, [chainView]);

  return (
    <div className="space-y-4">
      <section className="bg-[#0d1424] border border-slate-800/90 rounded-xl p-4 space-y-3.5">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="space-y-0.5 max-w-3xl">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-100">
                <Target className="w-3.5 h-3.5 text-emerald-300" />
                How Discovery Connects: Molecule → Protein → MoA
              </span>
              <span className="px-2 py-0.5 rounded-full bg-cyan-500/10 border border-cyan-500/30 text-[10px] font-semibold text-cyan-200">
                6-Step Discovery Chain
              </span>
            </div>
            <p className="text-[11px] text-slate-400">
              Follow the same 6-step physical chain from dosed medicine or sprayed active to biological Mode of Action—and see which direction (Target-First vs. Molecule-First) fits your question.
            </p>
          </div>
          <div className="inline-flex items-center rounded-lg bg-[#09101f] border border-slate-800 p-0.5 text-[10.5px] shrink-0">
            {(
              [
                { id: "both", label: "Both (Agro + Pharma)" },
                { id: "agro", label: "Crop Protection" },
                { id: "pharma", label: "Pharma" },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setChainView(opt.id)}
                className={`px-2.5 py-1 rounded-md font-semibold transition ${
                  chainView === opt.id
                    ? "bg-cyan-500/20 text-cyan-200 border border-cyan-500/40"
                    : "text-slate-400 hover:text-slate-200 border border-transparent"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        {/* 6-Step Causal Chain */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2">
          {chainNodes.map((node) => (
            <button
              key={node.step}
              type="button"
              onClick={() =>
                node.partial ? onOpenPathways() : onJumpToStage(node.stageId)
              }
              title={
                node.partial
                  ? "Open Pathways & Symptoms Reference Map"
                  : "Jump to matching Capabilities stage"
              }
              className="text-left rounded-xl border p-2.5 flex flex-col justify-between gap-2 transition hover:brightness-110 bg-[#09101f] border-slate-800 hover:border-cyan-500/45"
            >
              <div className="space-y-1">
                <div className="flex items-center justify-between gap-1">
                  <span className="text-[11px] font-bold text-slate-100 leading-tight">
                    {node.step}
                  </span>
                </div>
                {(audience === "dual" || audience === "plain") && (
                  <p className="text-[10.5px] text-slate-300 leading-snug">{node.plain}</p>
                )}
                {(audience === "dual" || audience === "chemist") && (
                  <div className="text-[9.5px] font-mono text-cyan-300/90 leading-snug">
                    {node.chemist}
                  </div>
                )}
              </div>
              <div className="pt-1 border-t border-slate-800/70 flex items-center justify-between gap-1">
                <span
                  className={`inline-flex items-center gap-1 text-[9.5px] font-semibold ${
                    node.partial ? "text-violet-300" : "text-emerald-300"
                  }`}
                >
                  {node.partial ? (
                    <FlaskConical className="w-3 h-3 shrink-0" />
                  ) : (
                    <CheckCircle2 className="w-3 h-3 shrink-0" />
                  )}
                  {node.status}
                </span>
                <ArrowRight className="w-3 h-3 text-slate-500" />
              </div>
            </button>
          ))}
        </div>

        {/* Two Discovery Directions */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
          <div className="rounded-xl bg-[#09101f] border border-slate-800/90 p-3 flex flex-col justify-between gap-2">
            <div className="space-y-1">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11.5px] font-bold text-amber-200">
                  MoA → Molecule (“Target-Based Discovery”)
                </span>
                <span className="px-1.5 py-0.5 rounded bg-amber-500/10 border border-amber-500/30 text-[9.5px] font-semibold text-amber-200">
                  Pocket First
                </span>
              </div>
              {(audience === "dual" || audience === "plain") && (
                <p className="text-[11px] text-slate-300 leading-relaxed">
                  Start with a known target protein or clinical mutant (or an unmutated allosteric pocket in Pocket Finder), then design molecules that fit that 3D lock.
                </p>
              )}
              {(audience === "dual" || audience === "chemist") && (
                <p className="text-[10px] font-mono text-slate-400">
                  Pocket Finder → 3D Docking / Pharmacophore → Lead Lab · Fast rational optimization, though in vitro hits still face the In Planta or ADME/BBB delivery barrier.
                </p>
              )}
            </div>
            <div className="pt-1">
              <button
                type="button"
                onClick={() =>
                  onLaunchAction(
                    usePharmaTargetLaunch
                      ? {
                          label: "Start in 3D Docking (Imatinib)",
                          type: "docking",
                          smiles: "Cc1ccc(NC(=O)c2ccc(CN3CCN(C)CC3)cc2)cc1Nc1nccc(-c2cccnc2)n1",
                          name: "Imatinib",
                          domain: "pharma_oncology",
                        }
                      : {
                          label: "Start in 3D Docking",
                          type: "docking",
                          smiles: "CS(=O)(=O)c1ccc(C(=O)C2C(=O)CCCC2=O)c([N+](=O)[O-])c1",
                          name: "Mesotrione",
                          domain: "agro_herbicide",
                        }
                  )
                }
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-amber-500/12 hover:bg-amber-500/22 border border-amber-500/35 text-amber-200 text-[10.5px] font-semibold transition"
              >
                Try Target-First in Docking ({usePharmaTargetLaunch ? "Imatinib" : "Mesotrione"})
                <ArrowRight className="w-3 h-3" />
              </button>
            </div>
          </div>

          <div className="rounded-xl bg-[#09101f] border border-slate-800/90 p-3 flex flex-col justify-between gap-2">
            <div className="space-y-1">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11.5px] font-bold text-emerald-200">
                  Molecule → MoA (“Phenotypic / Target Deconvolution”)
                </span>
                <span className="px-1.5 py-0.5 rounded bg-emerald-500/10 border border-emerald-500/30 text-[9.5px] font-semibold text-emerald-200">
                  Molecule First
                </span>
              </div>
              {(audience === "dual" || audience === "plain") && (
                <p className="text-[11px] text-slate-300 leading-relaxed">
                  Start with an active drug, natural product, or crop hit from cell/organism screening, then play detective to uncover which target protein and Mode of Action it hits.
                </p>
              )}
              {(audience === "dual" || audience === "chemist") && (
                <p className="text-[10px] font-mono text-slate-400">
                  Hit Discovery (OOD Novel-MoA) → 38-class ML / USRCAT → Domain Selectivity Panel · Classic path for first-in-class CNS drugs, antibiotics, and resistance-breaking leads.
                </p>
              )}
            </div>
            <div className="pt-1">
              <button
                type="button"
                onClick={() =>
                  onLaunchAction({
                    label: "Start in Hit Discovery",
                    type: "discovery",
                    domain: usePharmaTargetLaunch ? "pharma" : "agro_herbicide",
                  })
                }
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-emerald-500/12 hover:bg-emerald-500/22 border border-emerald-500/35 text-emerald-200 text-[10.5px] font-semibold transition"
              >
                Try Molecule-First in Hit Discovery
                <ArrowRight className="w-3 h-3" />
              </button>
            </div>
          </div>
        </div>

        {/* Same Core Chain, 3 Key Differences: Agro vs. Pharma */}
        <div className="rounded-xl bg-[#09101f] border border-slate-800/90 p-3 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[11.5px] font-bold text-slate-100">
                Same Core Chain — 3 Key Differences: Agro vs. Pharma
              </span>
              <span className="px-1.5 py-0.5 rounded bg-violet-500/10 border border-violet-500/30 text-[9.5px] font-semibold text-violet-200">
                Comparative Biology
              </span>
            </div>
            <button
              type="button"
              onClick={() => setShowDomainDiffs((prev) => !prev)}
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-slate-900 hover:bg-slate-800 border border-slate-700/80 text-[10px] font-semibold text-slate-300 transition shrink-0"
            >
              {showDomainDiffs ? (
                <>
                  Hide
                  <ChevronUp className="w-3 h-3 text-slate-400" />
                </>
              ) : (
                <>
                  Show 3 Differences
                  <ChevronDown className="w-3 h-3 text-slate-400" />
                </>
              )}
            </button>
          </div>

          {showDomainDiffs && (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
              {DOMAIN_DIFFS.map((diff) => (
                <div
                  key={diff.title}
                  className="rounded-lg bg-[#0d1424] border border-slate-800/80 p-2.5 space-y-1.5"
                >
                  <div className="flex items-center justify-between gap-1.5">
                    <span className="text-[11px] font-bold text-slate-100">{diff.title}</span>
                    <span
                      className={`px-1.5 py-0.5 rounded border text-[9px] font-semibold shrink-0 ${diff.badgeClass}`}
                    >
                      {diff.badge}
                    </span>
                  </div>
                  {(audience === "dual" || audience === "plain") && (
                    <p className="text-[10.5px] text-slate-300 leading-snug">{diff.plain}</p>
                  )}
                  {(audience === "dual" || audience === "chemist") && (
                    <p className="text-[9.5px] font-mono text-cyan-300/90 leading-snug">
                      {diff.chemist}
                    </p>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Bottom Cross-Links Bar */}
        <div className="rounded-lg bg-[#09101f] border border-slate-800/80 px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-300">
          <span>
            <strong className="text-amber-200">Note:</strong> Across both agro and pharma small molecules, ~85–90% target a protein pocket; the other ~10–15% act via cell membranes, multi-site reactivity (FRAC M), redox (HRAC 22), or DNA/bacterial rRNA.
          </span>
          <div className="flex flex-wrap items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={onOpenPathways}
              className="inline-flex items-center gap-1 text-cyan-300 hover:text-cyan-200 font-semibold hover:underline"
            >
              See the 4 Non-Protein MoA types
              <ArrowRight className="w-3 h-3" />
            </button>
            <button
              type="button"
              onClick={onOpenCapabilities}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-cyan-500/12 hover:bg-cyan-500/22 border border-cyan-500/35 text-cyan-200 font-semibold transition"
            >
              <LayoutGrid className="w-3 h-3" />
              Browse all {totalCapabilities} Capabilities
              <ArrowRight className="w-3 h-3" />
            </button>
          </div>
        </div>
      </section>
    </div>
  );
};
