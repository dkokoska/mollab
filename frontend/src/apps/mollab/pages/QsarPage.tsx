import React, { useEffect, useState } from "react";
import { Brain, FlaskConical, ShieldCheck, Target } from "lucide-react";
import { PageTabBar } from "../../../core/components/AlphaTabs";
import { useAudienceMode } from "../useAudienceMode";
import { DmtaParityPanel } from "./library/DmtaParityPanel";
import { QsarActiveLearningTab } from "./library/QsarActiveLearningTab";
import { QsarStudioPanel } from "./library/QsarStudioPanel";
import { WetLabAssayLoopPanel } from "./library/WetLabAssayLoopPanel";
import type { DomainProfileId, ProjectRecord } from "../types";

export type QsarSubTab = "studio" | "wetlab" | "parity" | "hygiene";
export type QsarAudience = "dual" | "plain" | "chemist";

const QSAR_AUDIENCE_KEY = "mollab_qsar_audience_v1";

function loadQsarAudience(): QsarAudience {
  try {
    const v = window.localStorage.getItem(QSAR_AUDIENCE_KEY);
    if (v === "plain" || v === "chemist" || v === "dual") return v;
  } catch {
    // ignore storage errors
  }
  return "dual";
}

interface Props {
  activeSmiles: string;
  activeName: string;
  domainProfile: DomainProfileId;
  projects: ProjectRecord[];
  activeProjectId?: number | "";
  initialSubTab?: QsarSubTab | null;
  incomingDoc2MolId?: number | null;
  incomingPastedCsv?: { csv: string; name: string; seq: number } | null;
  onClearIncoming?: () => void;
  onClearIncomingPastedCsv?: () => void;
  onProjectsChanged: () => void;
  onOpenProfiler: (smiles: string, name: string) => void;
  onOpenDiscovery?: () => void;
}

export const QsarPage: React.FC<Props> = ({
  activeSmiles,
  activeName,
  domainProfile,
  projects,
  activeProjectId,
  initialSubTab,
  incomingDoc2MolId,
  incomingPastedCsv,
  onClearIncoming,
  onClearIncomingPastedCsv,
  onProjectsChanged,
  onOpenProfiler,
  onOpenDiscovery,
}) => {
  const [subTab, setSubTab] = useState<QsarSubTab>(initialSubTab || "studio");
  const [audience, setAudience] = useAudienceMode();
  const [cleanedHandoff, setCleanedHandoff] = useState<{ csv: string; name: string; seq: number } | null>(null);

  useEffect(() => {
    if (initialSubTab) {
      setSubTab(initialSubTab);
      onClearIncoming?.();
    }
  }, [initialSubTab, onClearIncoming]);

  return (
    <div className="space-y-4">
      <PageTabBar
        ariaLabel="QSAR and Wet-Lab ML tools"
        activeId={subTab}
        onChange={setSubTab}
        tabs={[
          {
            id: "studio",
            label: "QSAR Studio",
            icon: <Brain className="w-3.5 h-3.5" />,
          },
          {
            id: "wetlab",
            label: "Wet-Lab Feedback Loop",
            icon: <FlaskConical className="w-3.5 h-3.5" />,
          },
          {
            id: "parity",
            label: "DMTA Parity",
            icon: <Target className="w-3.5 h-3.5" />,
          },
          {
            id: "hygiene",
            label: "Hygiene & Next Batch",
            icon: <ShieldCheck className="w-3.5 h-3.5" />,
            dot: "emerald",
          },
        ]}
        rightSlot={
          <div className="flex flex-wrap items-center gap-2">
            <div
              className="inline-flex items-center bg-slate-950 border border-slate-800 rounded-lg p-0.5 text-[10.5px]"
              role="group"
              aria-label="QSAR explanation mode"
            >
              {(
                [
                  { id: "dual", label: "Dual View" },
                  { id: "plain", label: "Plain English" },
                  { id: "chemist", label: "Chemist Detail" },
                ] as const
              ).map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setAudience(m.id)}
                  className={`px-2 py-0.5 rounded font-semibold transition-colors ${
                    audience === m.id
                      ? "bg-emerald-500/20 text-emerald-200 border border-emerald-500/40"
                      : "text-slate-400 hover:text-slate-200 border border-transparent"
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>
            <span className="text-[11px] text-slate-400 hidden sm:inline">
              {subTab === "studio"
                ? "Auto-benchmark featurizers via Scaffold CV & predict new molecules"
                : subTab === "parity"
                ? "Audit measured vs. predicted parity, outliers & model drift"
                : "Ingest plate CSV measurements, audit residuals & retrain QSAR"}
            </span>
          </div>
        }
      />

      {subTab === "studio" ? (
        <QsarStudioPanel
          activeSmiles={activeSmiles}
          activeName={activeName}
          domainProfile={domainProfile}
          projects={projects}
          activeProjectId={activeProjectId}
          audience={audience}
          incomingDoc2MolId={incomingDoc2MolId}
          incomingPastedCsv={cleanedHandoff || incomingPastedCsv}
          onClearIncomingDoc2Mol={onClearIncoming}
          onClearIncomingPastedCsv={() => {
            setCleanedHandoff(null);
            onClearIncomingPastedCsv?.();
          }}
          onOpenProfiler={onOpenProfiler}
          onOpenDiscovery={onOpenDiscovery}
        />
      ) : subTab === "hygiene" ? (
        <QsarActiveLearningTab
          projects={projects}
          activeProjectId={activeProjectId}
          audience={audience}
          onSendCleanedCsv={(csv, name) => {
            setCleanedHandoff({ csv, name, seq: Date.now() });
            setSubTab("studio");
          }}
          onOpenProfiler={onOpenProfiler}
        />
      ) : subTab === "parity" ? (
        <DmtaParityPanel
          projects={projects}
          activeProjectId={activeProjectId}
          domainProfile={domainProfile}
          audience={audience}
          onOpenProfiler={onOpenProfiler}
          onJumpToQsarStudio={() => setSubTab("studio")}
        />
      ) : (
        <WetLabAssayLoopPanel
          projects={projects}
          activeProjectId={activeProjectId}
          onProjectsChanged={onProjectsChanged}
          onOpenProfiler={onOpenProfiler}
        />
      )}
    </div>
  );
};
