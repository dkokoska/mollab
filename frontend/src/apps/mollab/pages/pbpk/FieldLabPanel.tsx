import React, { useState } from "react";
import { CloudRain, Droplets, TrendingUp } from "lucide-react";
import { SubTabBar } from "../../../../core/components/AlphaTabs";
import { FieldAudienceMode, FormulationSubPanel } from "./FormulationSubPanel";
import { ResistanceDurabilitySubPanel } from "./ResistanceDurabilitySubPanel";
import { SoilLeachingSubPanel } from "./SoilLeachingSubPanel";

interface Props {
  activeSmiles: string;
  activeName: string;
  onChangeActive?: (smiles: string, name: string) => void;
}

type FieldSubTab = "formulation" | "resistance" | "soil";

export const FieldLabPanel: React.FC<Props> = ({
  activeSmiles,
  activeName,
  onChangeActive,
}) => {
  const [subTab, setSubTab] = useState<FieldSubTab>("formulation");
  const [audience, setAudience] = useState<FieldAudienceMode>("dual");

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <SubTabBar
          ariaLabel="Field lab modules"
          activeId={subTab}
          onChange={setSubTab}
          tabs={[
            {
              id: "formulation",
              label: "Formulation & Tank Mix",
              icon: <Droplets className="w-3.5 h-3.5" />,
            },
            {
              id: "resistance",
              label: "Resistance Durability",
              icon: <TrendingUp className="w-3.5 h-3.5" />,
            },
            {
              id: "soil",
              label: "Soil Column & Buffer",
              icon: <CloudRain className="w-3.5 h-3.5" />,
            },
          ]}
        />

        <div
          className="inline-flex items-center bg-[#0d1424] border border-slate-800 rounded-lg p-0.5 text-[11px]"
          role="group"
          aria-label="Explanation readability mode"
        >
          {(
            [
              { id: "dual", label: "Dual View" },
              { id: "plain", label: "Plain English" },
              { id: "chemist", label: "Chemist Detail" },
            ] as const
          ).map((mode) => (
            <button
              key={mode.id}
              type="button"
              onClick={() => setAudience(mode.id)}
              className={`px-2.5 py-1 rounded-md font-medium transition-colors ${
                audience === mode.id
                  ? "bg-emerald-500/20 text-emerald-200 border border-emerald-500/40"
                  : "text-slate-400 hover:text-slate-200 border border-transparent"
              }`}
            >
              {mode.label}
            </button>
          ))}
        </div>
      </div>

      {subTab === "formulation" && (
        <FormulationSubPanel
          activeSmiles={activeSmiles}
          activeName={activeName}
          audience={audience}
          onChangeActive={onChangeActive}
        />
      )}
      {subTab === "resistance" && (
        <ResistanceDurabilitySubPanel
          activeSmiles={activeSmiles}
          activeName={activeName}
          audience={audience}
          onChangeActive={onChangeActive}
        />
      )}
      {subTab === "soil" && (
        <SoilLeachingSubPanel
          activeSmiles={activeSmiles}
          activeName={activeName}
          audience={audience}
          onChangeActive={onChangeActive}
        />
      )}
    </div>
  );
};
