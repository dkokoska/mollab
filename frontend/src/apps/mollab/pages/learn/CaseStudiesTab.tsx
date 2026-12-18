import React, { useMemo, useState } from "react";
import {
  ArrowRight,
  Atom,
  BookOpen,
  Compass,
  ExternalLink,
  FlaskConical,
  Lightbulb,
  Newspaper,
  Search,
  Sparkles,
  XCircle,
} from "lucide-react";
import { IS_STANDALONE } from "../../api";
import { REAL_WORLD_CASE_STUDIES, type CaseStudyTrack } from "../../caseStudiesData";
import { SaveToNotebookButton } from "../../components/SaveToNotebookButton";
import type { LabActionSpec } from "../../learnData";
import type { LearnAudience } from "./PlatformMapTab";

interface Props {
  audience: LearnAudience;
  onLaunchAction: (action: LabActionSpec) => void;
  onOpenLab?: (labId: string) => void;
  onOpenPulse?: () => void;
}

const TRACK_META: Record<
  CaseStudyTrack,
  { label: string; badgeClass: string; chipClass: string }
> = {
  pharma: {
    label: "Pharma & MedChem",
    badgeClass: "bg-emerald-500/15 border-emerald-500/40 text-emerald-200",
    chipClass: "border-emerald-500/35 bg-emerald-500/10 text-emerald-200",
  },
  agro: {
    label: "Agro & Crop",
    badgeClass: "bg-lime-500/15 border-lime-500/40 text-lime-200",
    chipClass: "border-lime-500/35 bg-lime-500/10 text-lime-200",
  },
  classic: {
    label: "Stereochem & Classics",
    badgeClass: "bg-amber-500/15 border-amber-500/40 text-amber-200",
    chipClass: "border-amber-500/35 bg-amber-500/10 text-amber-200",
  },
};

export const CaseStudiesTab: React.FC<Props> = ({
  audience,
  onLaunchAction,
  onOpenLab,
  onOpenPulse,
}) => {
  const [track, setTrack] = useState<"all" | CaseStudyTrack>("all");
  const [search, setSearch] = useState<string>("");

  const counts = useMemo(
    () => ({
      all: REAL_WORLD_CASE_STUDIES.length,
      pharma: REAL_WORLD_CASE_STUDIES.filter((c) => c.track === "pharma").length,
      agro: REAL_WORLD_CASE_STUDIES.filter((c) => c.track === "agro").length,
      classic: REAL_WORLD_CASE_STUDIES.filter((c) => c.track === "classic").length,
    }),
    []
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return REAL_WORLD_CASE_STUDIES.filter((c) => {
      if (track !== "all" && c.track !== track) return false;
      if (!q) return true;
      const hay = [
        c.title,
        c.subtitle,
        c.targetOrMoA,
        c.era,
        c.plainStory,
        c.chemistDetail,
        c.keyLesson,
        ...c.molecules.map((m) => `${m.name} ${m.role} ${m.highlight}`),
      ]
        .join(" ")
        .toLowerCase();
      return hay.includes(q);
    });
  }, [track, search]);

  const showPlain = audience === "dual" || audience === "plain";
  const showChemist = audience === "dual" || audience === "chemist";

  return (
    <div className="space-y-4">
      {/* Filter & Navigation Header */}
      <div className="bg-[#0d1424] border border-slate-800 rounded-xl p-4 space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <Sparkles className="w-4 h-4 text-amber-300 shrink-0" />
              <h2 className="text-sm font-bold text-slate-100">
                Real-World Case Studies — Famous Discovery & Mechanism Stories
              </h2>
              <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-amber-500/15 border border-amber-500/35 text-amber-200">
                {REAL_WORLD_CASE_STUDIES.length} Iconic Case Studies
              </span>
            </div>
            <p className="text-xs text-slate-400">
              Explore how breakthrough medicines and crop actives cracked resistance mutations,
              oral bioavailability, photostability, and stereochemical cliffs—then launch every
              molecule straight into MolLab&apos;s live calculators.
            </p>
          </div>

          {onOpenPulse && (
            <button
              type="button"
              onClick={onOpenPulse}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-sky-500/15 hover:bg-sky-500/25 border border-sky-500/40 text-xs font-semibold text-sky-200 whitespace-nowrap shrink-0 transition-colors"
            >
              <Newspaper className="w-3.5 h-3.5 shrink-0" />
              <span>Open Live Chemistry Pulse</span>
              <ArrowRight className="w-3 h-3 shrink-0" />
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-800/80">
          {/* Track Filter Pills */}
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { id: "all", label: `All (${counts.all})` },
                { id: "pharma", label: `Pharma & MedChem (${counts.pharma})` },
                { id: "agro", label: `Agro & Crop (${counts.agro})` },
                { id: "classic", label: `Stereochem & Classics (${counts.classic})` },
              ] as const
            ).map((pill) => {
              const active = track === pill.id;
              return (
                <button
                  key={pill.id}
                  type="button"
                  onClick={() => setTrack(pill.id)}
                  className={`px-2.5 py-1 rounded-lg text-xs font-semibold border transition-colors whitespace-nowrap ${
                    active
                      ? "bg-amber-500/20 border-amber-500/45 text-amber-100"
                      : "bg-slate-900/70 hover:bg-slate-800 border-slate-800 text-slate-400 hover:text-slate-200"
                  }`}
                >
                  {pill.label}
                </button>
              );
            })}
          </div>

          {/* Keyword Search */}
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-500 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search kinase, covalent, RyR, pKa..."
              className="pl-8 pr-7 py-1 rounded-lg bg-slate-950 border border-slate-700 text-xs text-slate-100 placeholder-slate-500 focus:outline-none focus:border-amber-500 w-64"
            />
            {search && (
              <button
                type="button"
                aria-label="Clear case study search"
                onClick={() => setSearch("")}
                className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-300"
              >
                <XCircle className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Case Studies Deck */}
      {filtered.length === 0 ? (
        <div className="bg-[#0d1424] border border-slate-800 rounded-xl p-8 text-center space-y-2">
          <p className="text-sm font-semibold text-slate-200">
            No case studies match &ldquo;{search}&rdquo;.
          </p>
          <button
            type="button"
            onClick={() => {
              setTrack("all");
              setSearch("");
            }}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 border border-amber-500/40 text-xs font-semibold text-amber-100"
          >
            Reset Filters
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
          {filtered.map((cs) => {
            const meta = TRACK_META[cs.track];
            const leadMol = cs.molecules[0];
            return (
              <article
                key={cs.id}
                className="bg-[#0d1424] border border-slate-800 hover:border-slate-700 rounded-xl p-4 flex flex-col justify-between gap-3 transition-colors"
              >
                <div className="space-y-2.5">
                  {/* Track, Era & MoA */}
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span
                        className={`px-2 py-0.5 rounded-md border font-semibold ${meta.badgeClass}`}
                      >
                        {meta.label}
                      </span>
                      <span className="px-2 py-0.5 rounded-md bg-slate-900 border border-slate-800 text-slate-300 font-medium">
                        {cs.targetOrMoA}
                      </span>
                    </div>
                    <span className="text-[10px] text-slate-400 font-medium">{cs.era}</span>
                  </div>

                  {/* Title & Subtitle */}
                  <div>
                    <h3 className="text-sm font-bold text-slate-100 leading-snug">{cs.title}</h3>
                    <p className="text-xs text-slate-400 mt-0.5">{cs.subtitle}</p>
                  </div>

                  {/* Audience-Aware Stories */}
                  <div className="space-y-2">
                    {showPlain && (
                      <div className="p-2.5 rounded-lg bg-slate-900/75 border border-slate-800/90 text-xs text-slate-200 leading-relaxed">
                        {audience === "dual" && (
                          <span className="text-[10px] font-bold uppercase tracking-wide text-emerald-300 mr-1.5">
                            Plain Story:
                          </span>
                        )}
                        {cs.plainStory}
                      </div>
                    )}
                    {showChemist && (
                      <div className="p-2.5 rounded-lg bg-slate-950/75 border border-cyan-500/20 text-xs text-slate-300 leading-relaxed">
                        {audience === "dual" && (
                          <span className="text-[10px] font-bold uppercase tracking-wide text-cyan-300 mr-1.5">
                            Chemist Mechanism:
                          </span>
                        )}
                        {cs.chemistDetail}
                      </div>
                    )}
                  </div>

                  {/* Key Lesson */}
                  <div className="flex items-start gap-2 px-2.5 py-2 rounded-lg bg-amber-500/10 border border-amber-500/25 text-xs text-amber-100">
                    <Lightbulb className="w-3.5 h-3.5 text-amber-300 shrink-0 mt-0.5" />
                    <div>
                      <span className="font-semibold text-amber-200">Takeaway: </span>
                      <span>{cs.keyLesson}</span>
                    </div>
                  </div>

                  {/* Molecule Evolution Pills */}
                  <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                    {cs.molecules.map((mol) => (
                      <button
                        key={`${cs.id}-${mol.name}`}
                        type="button"
                        onClick={() =>
                          onLaunchAction({
                            label: `Profile ${mol.name}`,
                            type: "profiler",
                            smiles: mol.smiles,
                            name: mol.name,
                            domain: cs.domainProfile,
                          })
                        }
                        title={`${mol.role} — ${mol.highlight}. Click to open ${mol.name} in Molecule Profiler.`}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-emerald-500/15 border border-slate-700 hover:border-emerald-500/40 text-[11px] text-slate-200 transition-colors"
                      >
                        <Atom className="w-3 h-3 text-emerald-300 shrink-0" />
                        <span className="font-semibold">{mol.name}</span>
                        <span className="text-slate-400 text-[10px]">· {mol.role}</span>
                      </button>
                    ))}
                  </div>
                </div>

                {/* Citation + Action Footer */}
                <div className="space-y-2 pt-2.5 border-t border-slate-800/80">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                    <a
                      href={cs.citation.url}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 text-slate-400 hover:text-cyan-300 transition-colors"
                    >
                      <BookOpen className="w-3 h-3 shrink-0" />
                      <span>{cs.citation.label}</span>
                      <span className="font-mono text-[10px] text-slate-500">
                        ({cs.citation.doi})
                      </span>
                      <ExternalLink className="w-3 h-3 shrink-0" />
                    </a>

                    {cs.relatedLabId && onOpenLab && (
                      <button
                        type="button"
                        onClick={() => onOpenLab(cs.relatedLabId!)}
                        className="inline-flex items-center gap-1 text-[11px] font-semibold text-cyan-300 hover:text-cyan-200 whitespace-nowrap shrink-0"
                      >
                        <Compass className="w-3 h-3 shrink-0" />
                        <span>Open Guided Lab</span>
                      </button>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {cs.actions
                        .filter((act) => !IS_STANDALONE || act.type !== "agent")
                        .map((act) => (
                        <button
                          key={`${cs.id}-${act.label}`}
                          type="button"
                          onClick={() => onLaunchAction(act)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/35 text-[11px] font-semibold text-cyan-100 whitespace-nowrap shrink-0 transition-colors"
                        >
                          <FlaskConical className="w-3 h-3 shrink-0" />
                          <span>{act.label}</span>
                        </button>
                      ))}
                    </div>

                    <SaveToNotebookButton
                      entryKey={`case:${cs.id}`}
                      label="Save Note"
                      savedLabel="Saved"
                      buildPayload={() => ({
                        title: `Case Study: ${cs.title}`,
                        content: [
                          `**Target / MoA:** ${cs.targetOrMoA}`,
                          `**Era:** ${cs.era}`,
                          "",
                          `**Plain Story:** ${cs.plainStory}`,
                          "",
                          `**Chemist Mechanism:** ${cs.chemistDetail}`,
                          "",
                          `**Key Takeaway:** ${cs.keyLesson}`,
                          `**Reference:** ${cs.citation.label} (${cs.citation.url})`,
                        ].join("\n"),
                        category: "lab_note",
                        status: "validated",
                        active_smiles: leadMol?.smiles,
                        active_name: leadMol?.name,
                        tags: ["case-study", cs.track, cs.id],
                        molecules: cs.molecules.map((m) => ({
                          name: m.name,
                          smiles: m.smiles,
                        })),
                      })}
                    />
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
};
