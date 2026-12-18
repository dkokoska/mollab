import React from "react";
import { BookMarked } from "lucide-react";
import { PageTabBar } from "../../../core/components/AlphaTabs";
import { LabNotebookPanel } from "./library/LabNotebookPanel";
import type { ProjectRecord } from "../types";

interface Props {
  activeSmiles: string;
  activeName: string;
  activeProjectId?: number | "";
  projects?: ProjectRecord[];
  workingSet?: { name: string; smiles: string }[];
  onOpenProfiler: (smiles: string, name: string) => void;
  onOpenDocking?: (smiles: string, name: string) => void;
  onOpenTranslation?: (smiles: string, name: string) => void;
  onOpenSpectra?: (smiles: string, name: string) => void;
  onOpenPhysOrg?: (smiles: string, name: string) => void;
  onOpenReactions?: (smiles: string, name: string) => void;
  onOpenBench?: (smiles: string, name: string) => void;
  onExplainInAgent?: (prompt: string, smiles?: string, name?: string) => void;
}

export const NotebookPage: React.FC<Props> = ({
  activeSmiles,
  activeName,
  activeProjectId,
  projects = [],
  workingSet = [],
  onOpenProfiler,
  onOpenDocking,
  onOpenTranslation,
  onOpenSpectra,
  onOpenPhysOrg,
  onOpenReactions,
  onOpenBench,
  onExplainInAgent,
}) => {
  return (
    <div className="space-y-4">
      <PageTabBar
        ariaLabel="Lab Notebook workspace"
        activeId="notebook"
        onChange={() => {}}
        tabs={[
          {
            id: "notebook",
            label: "Computational Lab Notebook",
            icon: <BookMarked className="w-3.5 h-3.5" />,
            dot: "amber",
          },
        ]}
        rightSlot={
          <span className="text-[11px] text-slate-400">
            Hypotheses, linked molecule snapshots, docked poses &amp; exportable ELN briefs
          </span>
        }
      />
      <LabNotebookPanel
        activeSmiles={activeSmiles}
        activeName={activeName}
        activeProjectId={activeProjectId}
        projects={projects}
        workingSet={workingSet}
        onOpenProfiler={onOpenProfiler}
        onOpenDocking={onOpenDocking}
        onOpenTranslation={onOpenTranslation}
        onOpenSpectra={onOpenSpectra}
        onOpenPhysOrg={onOpenPhysOrg}
        onOpenReactions={onOpenReactions}
        onOpenBench={onOpenBench}
        onExplainInAgent={onExplainInAgent}
      />
    </div>
  );
};
