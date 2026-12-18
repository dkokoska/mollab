import React, { useMemo, useState } from "react";
import {
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Compass,
  FlaskConical,
  LayoutGrid,
  PlayCircle,
  RotateCcw,
  Search,
  Sparkles,
  Target,
} from "lucide-react";
import { PLATFORM_CAPABILITY_STAGES } from "../../learnData";
import type { LabActionSpec, PlatformCapabilityStage } from "../../learnData";
import type { DomainProfileId } from "../../types";

export type LearnAudience = "dual" | "plain" | "chemist";
type MapFilter = "all" | "new" | "agro" | "pharma";

interface Props {
  audience: LearnAudience;
  domainProfile: DomainProfileId;
  onLaunchAction: (action: LabActionSpec) => void;
  onOpenLab: (labId: string) => void;
  onOpenPathways?: () => void;
  onStartWalkthrough?: () => void;
}

const ACCENT_STYLES: Record<
  PlatformCapabilityStage["accent"],
  { pill: string; border: string; num: string; hover: string }
> = {
  emerald: {
    pill: "bg-emerald-500/15 border-emerald-500/35 text-emerald-200",
    border: "border-emerald-500/25",
    num: "bg-emerald-500/20 text-emerald-300 border-emerald-500/40",
    hover: "hover:border-emerald-500/45",
  },
  cyan: {
    pill: "bg-cyan-500/15 border-cyan-500/35 text-cyan-200",
    border: "border-cyan-500/25",
    num: "bg-cyan-500/20 text-cyan-300 border-cyan-500/40",
    hover: "hover:border-cyan-500/45",
  },
  teal: {
    pill: "bg-teal-500/15 border-teal-500/35 text-teal-200",
    border: "border-teal-500/25",
    num: "bg-teal-500/20 text-teal-300 border-teal-500/40",
    hover: "hover:border-teal-500/45",
  },
  amber: {
    pill: "bg-amber-500/15 border-amber-500/35 text-amber-200",
    border: "border-amber-500/25",
    num: "bg-amber-500/20 text-amber-300 border-amber-500/40",
    hover: "hover:border-amber-500/45",
  },
  violet: {
    pill: "bg-violet-500/15 border-violet-500/35 text-violet-200",
    border: "border-violet-500/25",
    num: "bg-violet-500/20 text-violet-300 border-violet-500/40",
    hover: "hover:border-violet-500/45",
  },
  indigo: {
    pill: "bg-indigo-500/15 border-indigo-500/35 text-indigo-200",
    border: "border-indigo-500/25",
    num: "bg-indigo-500/20 text-indigo-300 border-indigo-500/40",
    hover: "hover:border-indigo-500/45",
  },
};

const BADGE_STYLES: Record<"New" | "Promoted" | "Upgraded", string> = {
  New: "bg-emerald-500/15 border-emerald-500/40 text-emerald-200",
  Promoted: "bg-violet-500/15 border-violet-500/40 text-violet-200",
  Upgraded: "bg-cyan-500/15 border-cyan-500/40 text-cyan-200",
};

export const PlatformMapTab: React.FC<Props> = ({
  audience,
  domainProfile,
  onLaunchAction,
  onOpenLab,
  onOpenPathways,
  onStartWalkthrough,
}) => {
  const [filter, setFilter] = useState<MapFilter>("all");
  const [search, setSearch] = useState("");
  const [showMentalModel, setShowMentalModel] = useState(true);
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

  const totalCount = useMemo(
    () => PLATFORM_CAPABILITY_STAGES.reduce((acc, s) => acc + s.items.length, 0),
    []
  );

  const newCount = useMemo(
    () =>
      PLATFORM_CAPABILITY_STAGES.reduce(
        (acc, s) => acc + s.items.filter((it) => Boolean(it.badge)).length,
        0
      ),
    []
  );

  const filteredStages = useMemo(() => {
    const q = search.trim().toLowerCase();
    return PLATFORM_CAPABILITY_STAGES.map((stage) => {
      const items = stage.items.filter((item) => {
        if (filter === "new" && !item.badge) return false;
        if (filter === "agro" && !item.domains.includes("agro")) return false;
        if (filter === "pharma" && !item.domains.includes("pharma")) return false;
        if (q) {
          const hay = [
            stage.title,
            item.title,
            item.plainQuestion,
            item.plainOutcome,
            item.chemistEngine,
            ...item.highlights,
          ]
            .join(" ")
            .toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      });
      return { ...stage, items };
    }).filter((s) => s.items.length > 0);
  }, [filter, search]);

  const visibleCount = useMemo(
    () => filteredStages.reduce((acc, s) => acc + s.items.length, 0),
    [filteredStages]
  );

  const scrollToStage = (stageId: string) => {
    const el = document.getElementById(`cap_${stageId}`);
    if (el) {
      el.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  };

  const activeLensHint =
    domainProfile === "pharma_cns"
      ? "Pharma CNS / BBB Lens active"
      : domainProfile === "pharma_oncology"
      ? "Pharma Oncology / bRo5 Lens active"
      : domainProfile === "pharma"
      ? "Pharma Oral Lens active"
      : domainProfile === "agro_fungicide"
      ? "Fungicide Lens active"
      : domainProfile === "agro_insecticide"
      ? "Insecticide Lens active"
      : "Herbicide Lens active";

  return (
    <div className="space-y-4">
      {/* Compact Hero Strip + Quick-Jump + Filters */}
      <div className="bg-[#0d1424] border border-slate-800 rounded-xl p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-0.5 max-w-3xl">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1 text-xs font-bold text-slate-100">
                <LayoutGrid className="w-3.5 h-3.5 text-cyan-300" />
                MolLab Capability Atlas — {PLATFORM_CAPABILITY_STAGES.length} Stages at a Glance
              </span>
              <span className="px-2 py-0.5 rounded-full bg-slate-900 border border-slate-700/80 text-[10px] font-medium text-slate-300">
                {activeLensHint}
              </span>
            </div>
            <p className="text-[11px] text-slate-400">
              See what question each workbench answers, inspect the underlying chemistry engine, and jump straight into any tool or guided lab.
            </p>
          </div>
          {onStartWalkthrough && (
            <button
              type="button"
              onClick={onStartWalkthrough}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-cyan-500/12 hover:bg-cyan-500/22 border border-cyan-500/35 text-cyan-200 text-[11px] font-semibold transition shrink-0"
            >
              <PlayCircle className="w-3.5 h-3.5 text-cyan-300" />
              Guided Tour Video
            </button>
          )}
        </div>

        {/* Filter & Search Bar */}
        <div className="flex flex-wrap items-center justify-between gap-2.5 pt-2 border-t border-slate-800/80">
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { id: "all", label: `All Capabilities (${totalCount})` },
                { id: "new", label: `What's New (${newCount})` },
                { id: "agro", label: "Crop / Agro" },
                { id: "pharma", label: "Pharma / MedChem" },
              ] as const
            ).map((f) => {
              const active = filter === f.id;
              return (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setFilter(f.id)}
                  className={`px-2.5 py-1 rounded-lg border text-[11px] font-semibold transition inline-flex items-center gap-1 ${
                    active
                      ? "bg-cyan-500/20 border-cyan-500/45 text-cyan-200"
                      : "bg-[#0a101e] border-slate-800 text-slate-300 hover:border-slate-700"
                  }`}
                >
                  {f.id === "new" && <Sparkles className="w-3 h-3 text-emerald-300" />}
                  {f.label}
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-2 flex-1 min-w-[220px] max-w-md justify-end">
            <div className="relative flex-1">
              <Search className="w-3.5 h-3.5 text-slate-500 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Filter by question, method, or workbench..."
                className="w-full pl-8 pr-3 py-1.5 rounded-lg bg-[#0a101e] border border-slate-800 focus:border-cyan-500/50 focus:outline-none text-[11.5px] text-slate-100 placeholder:text-slate-500"
              />
            </div>
            <span className="text-[11px] font-mono text-slate-400 shrink-0 tabular-nums">
              {visibleCount}/{totalCount}
            </span>
          </div>
        </div>

        {/* 6-Stage Quick-Jump Strip */}
        {filteredStages.length > 1 && (
          <div className="flex flex-wrap items-center gap-1.5 pt-1">
            <span className="text-[10px] uppercase tracking-wider text-slate-500 font-semibold mr-1">
              Jump to stage:
            </span>
            {filteredStages.map((s) => {
              const st = ACCENT_STYLES[s.accent];
              return (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => scrollToStage(s.id)}
                  className={`px-2 py-0.5 rounded-md border text-[10.5px] font-semibold transition hover:brightness-110 ${st.pill}`}
                >
                  {s.stepNum} · {s.title.split("·")[0].trim()}
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Big-Picture Mental Model: Molecule → Protein → MoA + Two Discovery Directions */}
      <section className="bg-[#0d1424] border border-slate-800/90 rounded-xl p-4 space-y-3">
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
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <div className="inline-flex items-center rounded-lg bg-[#09101f] border border-slate-800 p-0.5 text-[10.5px]">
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
                  className={`px-2 py-1 rounded-md font-semibold transition ${
                    chainView === opt.id
                      ? "bg-cyan-500/20 text-cyan-200 border border-cyan-500/40"
                      : "text-slate-400 hover:text-slate-200 border border-transparent"
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() => setShowMentalModel((v) => !v)}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#09101f] hover:bg-slate-900 border border-slate-700/80 text-[10.5px] font-semibold text-slate-300 transition shrink-0"
            >
              {showMentalModel ? (
                <>
                  <ChevronUp className="w-3.5 h-3.5 text-slate-400" />
                  Hide Mental Model
                </>
              ) : (
                <>
                  <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
                  Show Mental Model
                </>
              )}
            </button>
          </div>
        </div>

        {showMentalModel && (
          <div className="space-y-3 pt-1">
            {/* 6-Step Causal Chain */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2">
              {chainNodes.map((node) => (
                <button
                  key={node.step}
                  type="button"
                  onClick={() =>
                    node.partial && onOpenPathways ? onOpenPathways() : scrollToStage(node.stageId)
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
                  {(
                    [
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
                    ] as const
                  ).map((diff) => (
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

            <div className="rounded-lg bg-[#09101f] border border-slate-800/80 px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-300">
              <span>
                <strong className="text-amber-200">Note:</strong> Across both agro and pharma small molecules, ~85–90% target a protein pocket; the other ~10–15% act via cell membranes, multi-site reactivity (FRAC M), redox (HRAC 22), or DNA/bacterial rRNA.
              </span>
              {onOpenPathways && (
                <button
                  type="button"
                  onClick={onOpenPathways}
                  className="inline-flex items-center gap-1 text-cyan-300 hover:text-cyan-200 font-semibold hover:underline shrink-0"
                >
                  See the 4 Non-Protein MoA types
                  <ArrowRight className="w-3 h-3" />
                </button>
              )}
            </div>
          </div>
        )}
      </section>

      {/* Filtered Empty State */}
      {filteredStages.length === 0 ? (
        <div className="bg-[#0d1424] border border-slate-800 rounded-xl p-8 text-center space-y-2.5">
          <div className="text-sm font-semibold text-slate-200">
            No MolLab capabilities matched your filter.
          </div>
          <p className="text-xs text-slate-400">
            Try clearing the search box or switching back to All Capabilities.
          </p>
          <button
            type="button"
            onClick={() => {
              setFilter("all");
              setSearch("");
            }}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200 text-xs font-semibold"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Reset Filters
          </button>
        </div>
      ) : (
        <div className="space-y-4">
          {filteredStages.map((stage) => {
            const st = ACCENT_STYLES[stage.accent];
            return (
              <section
                key={stage.id}
                id={`cap_${stage.id}`}
                className="bg-[#0d1424] border border-slate-800/90 rounded-xl p-4 space-y-3 scroll-mt-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-800/80">
                  <div className="flex items-center gap-2.5">
                    <span
                      className={`w-6 h-6 rounded-lg border flex items-center justify-center text-[11px] font-bold font-mono shrink-0 ${st.num}`}
                    >
                      {stage.stepNum}
                    </span>
                    <div>
                      <h2 className="text-[13px] font-bold text-slate-100 leading-tight">
                        {stage.title}
                      </h2>
                      <p className="text-[11px] text-slate-400">{stage.subtitle}</p>
                    </div>
                  </div>
                  <span className="text-[10.5px] font-mono text-slate-500">
                    {stage.items.length} {stage.items.length === 1 ? "module" : "modules"}
                  </span>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
                  {stage.items.map((item) => {
                    const domainLabel =
                      item.domains.length === 2
                        ? "Agro & Pharma"
                        : item.domains[0] === "agro"
                        ? "Agro Only"
                        : "Pharma";
                    return (
                      <div
                        key={item.id}
                        className={`bg-[#09101f] border border-slate-800/90 ${st.hover} rounded-xl p-3.5 flex flex-col justify-between gap-3 transition`}
                      >
                        <div className="space-y-2.5">
                          {/* Card Header */}
                          <div className="flex items-start justify-between gap-2">
                            <h3 className="text-[12.5px] font-bold text-slate-100 leading-snug">
                              {item.title}
                            </h3>
                            <div className="flex items-center gap-1 shrink-0">
                              {item.badge && (
                                <span
                                  className={`px-1.5 py-0.5 rounded border text-[9px] font-bold uppercase tracking-wider ${BADGE_STYLES[item.badge]}`}
                                >
                                  {item.badge}
                                </span>
                              )}
                              <span className="px-1.5 py-0.5 rounded bg-slate-900 border border-slate-700/80 text-[9.5px] font-medium text-slate-400">
                                {domainLabel}
                              </span>
                            </div>
                          </div>

                          {/* Plain English Block */}
                          {(audience === "dual" || audience === "plain") && (
                            <div className="rounded-lg bg-slate-900/65 border border-slate-800/80 px-2.5 py-2 space-y-1">
                              <div className="text-[9.5px] font-bold uppercase tracking-wider text-emerald-300">
                                In Plain English
                              </div>
                              <div className="text-[11.5px] font-semibold text-slate-100 leading-snug">
                                &ldquo;{item.plainQuestion}&rdquo;
                              </div>
                              <p className="text-[11px] text-slate-300 leading-relaxed">
                                {item.plainOutcome}
                              </p>
                            </div>
                          )}

                          {/* Chemist Engine Block */}
                          {(audience === "dual" || audience === "chemist") && (
                            <div className="rounded-lg bg-cyan-950/15 border border-cyan-500/20 px-2.5 py-2 space-y-1.5">
                              <div className="text-[9.5px] font-bold uppercase tracking-wider text-cyan-300 flex items-center gap-1">
                                <FlaskConical className="w-3 h-3" />
                                Chemist Engine &amp; Method
                              </div>
                              <p className="text-[11px] font-mono text-slate-300 leading-relaxed">
                                {item.chemistEngine}
                              </p>
                              <div className="flex flex-wrap gap-1 pt-0.5">
                                {item.highlights.map((h) => (
                                  <span
                                    key={h}
                                    className="px-1.5 py-0.5 rounded bg-[#0d1424] border border-slate-700/70 text-[10px] text-slate-300"
                                  >
                                    {h}
                                  </span>
                                ))}
                              </div>
                            </div>
                          )}
                        </div>

                        {/* Actions Footer */}
                        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-800/80">
                          <button
                            type="button"
                            onClick={() => onLaunchAction(item.openAction)}
                            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/40 text-cyan-200 text-[11px] font-semibold transition"
                          >
                            <span>{item.openAction.label}</span>
                            <ArrowRight className="w-3 h-3" />
                          </button>
                          {item.relatedLabId && (
                            <button
                              type="button"
                              onClick={() => onOpenLab(item.relatedLabId!)}
                              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700/80 text-slate-300 text-[10.5px] font-medium transition"
                            >
                              <Compass className="w-3 h-3 text-amber-300" />
                              Try Lab
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
};
