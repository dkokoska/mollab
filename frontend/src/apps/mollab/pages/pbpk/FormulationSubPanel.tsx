import React, { useCallback, useEffect, useRef, useState } from "react";
import { AlertTriangle, Beaker, CheckCircle2, Droplets, Play } from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { mollabApi } from "../../api";
import { SaveToNotebookButton } from "../../components/SaveToNotebookButton";
import { WorkbenchDecisionStrip } from "../../components/WorkbenchDecisionStrip";
import type { FormulationTankMixResponse } from "../../types";

export type FieldAudienceMode = "dual" | "plain" | "chemist";

interface Props {
  activeSmiles: string;
  activeName: string;
  audience: FieldAudienceMode;
  onChangeActive?: (smiles: string, name: string) => void;
  onOpenBenchFormulation?: () => void;
}

const PRESETS = [
  {
    label: "2,4-D Acid in Hard Water (600 ppm, No AMS)",
    smiles: "O=C(O)COc1ccc(Cl)cc1Cl",
    name: "2,4-D (Free Acid)",
    formulationType: "SL",
    adjuvant: "none",
    waterHardnessPpm: 600,
    tankPh: 7.4,
    tankPartner: "none",
    volumeLHa: 140,
  },
  {
    label: "2,4-D + AMS Conditioner (Hard Water Rescue)",
    smiles: "O=C(O)COc1ccc(Cl)cc1Cl",
    name: "2,4-D (Free Acid)",
    formulationType: "SL",
    adjuvant: "AMS",
    waterHardnessPpm: 600,
    tankPh: 7.4,
    tankPartner: "none",
    volumeLHa: 140,
  },
  {
    label: "2,4-D Ethyl Ester in Alkaline Tank (pH 8.8)",
    smiles: "CCOC(=O)COc1ccc(Cl)cc1Cl",
    name: "2,4-D Ethyl Ester",
    formulationType: "EC",
    adjuvant: "MSO",
    waterHardnessPpm: 150,
    tankPh: 8.8,
    tankPartner: "none",
    volumeLHa: 140,
  },
  {
    label: "Quizalofop-P-ethyl + 2,4-D Antagonism",
    smiles: "CCOC(=O)C(C)Oc1ccc(Oc2nc3ccc(Cl)cc3nc2)cc1",
    name: "Quizalofop-P-ethyl",
    formulationType: "EC",
    adjuvant: "NIS",
    waterHardnessPpm: 120,
    tankPh: 6.8,
    tankPartner: "2,4-D",
    volumeLHa: 140,
  },
];

export const FormulationSubPanel: React.FC<Props> = ({
  activeSmiles,
  activeName,
  audience,
  onChangeActive,
  onOpenBenchFormulation,
}) => {
  const [formulationType, setFormulationType] = useState("auto");
  const [adjuvant, setAdjuvant] = useState("none");
  const [waterHardnessPpm, setWaterHardnessPpm] = useState(180);
  const [tankPh, setTankPh] = useState(7.0);
  const [tankPartner, setTankPartner] = useState("none");
  const [volumeLHa, setVolumeLHa] = useState(140);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<FormulationTankMixResponse | null>(null);
  const seqRef = useRef(0);

  const runOptimization = useCallback(
    async (overrides?: {
      smiles?: string;
      formulationType?: string;
      adjuvant?: string;
      waterHardnessPpm?: number;
      tankPh?: number;
      tankPartner?: string;
      volumeLHa?: number;
    }) => {
      const targetSmiles = (overrides?.smiles ?? activeSmiles).trim();
      if (!targetSmiles) return;
      const seq = ++seqRef.current;
      setLoading(true);
      setError(null);
      try {
        const res = await mollabApi.optimizeFormulationTankMix({
          smiles: targetSmiles,
          formulation_type: overrides?.formulationType ?? formulationType,
          adjuvant: overrides?.adjuvant ?? adjuvant,
          water_hardness_ppm: overrides?.waterHardnessPpm ?? waterHardnessPpm,
          tank_ph: overrides?.tankPh ?? tankPh,
          tank_partner: overrides?.tankPartner ?? tankPartner,
          application_volume_l_ha: overrides?.volumeLHa ?? volumeLHa,
        });
        if (seq !== seqRef.current) return;
        setResult(res);
      } catch (err) {
        if (seq !== seqRef.current) return;
        setError(err instanceof Error ? err.message : String(err));
      } finally {
        if (seq === seqRef.current) setLoading(false);
      }
    },
    [activeSmiles, adjuvant, formulationType, tankPartner, tankPh, volumeLHa, waterHardnessPpm]
  );

  useEffect(() => {
    if (activeSmiles.trim()) {
      void runOptimization({ smiles: activeSmiles });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeSmiles]);

  const verdictKind =
    result?.verdict === "go"
      ? "go"
      : result?.verdict === "stop"
      ? "stop"
      : "caution";

  return (
    <div className="space-y-4">
      {/* Header & Presets */}
      <div className="bg-[#0d1424] border border-slate-800 rounded-xl p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold text-white flex items-center gap-2">
              <Droplets className="w-4 h-4 text-sky-400" />
              Formulation & Spray-Tank Compatibility Optimizer
            </h3>
            <p className="text-[11px] text-slate-400 mt-0.5">
              Tests formulation type (SL, EC, SC, WDG), adjuvants, hard-water Ca²⁺/Mg²⁺ chelation, tank pH hydrolysis, and tank-mix partner antagonism for{" "}
              <span className="text-slate-200 font-medium">{activeName || activeSmiles}</span>.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {onOpenBenchFormulation && (
              <button
                type="button"
                onClick={onOpenBenchFormulation}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-sky-200 text-[11px] font-medium whitespace-nowrap"
                title="Jump to Bench → Formulation & Salts for salt selection (ΔpKa) and pH–solubility curves"
              >
                <Beaker className="w-3.5 h-3.5 shrink-0" />
                Bench → Salts &amp; pH Curves
              </button>
            )}
            <button
              type="button"
              onClick={() => void runOptimization()}
              disabled={loading}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-medium transition-colors disabled:opacity-50"
            >
              <Play className="w-3.5 h-3.5" />
              {loading ? "Evaluating..." : "Run Tank-Mix Check"}
            </button>
          </div>
        </div>

        {/* Presets */}
        <div className="flex flex-wrap items-center gap-1.5 pt-1">
          <span className="text-[10px] uppercase tracking-wider text-slate-500 font-semibold mr-1">
            Presets:
          </span>
          {PRESETS.map((p) => (
            <button
              key={p.label}
              type="button"
              onClick={() => {
                setFormulationType(p.formulationType);
                setAdjuvant(p.adjuvant);
                setWaterHardnessPpm(p.waterHardnessPpm);
                setTankPh(p.tankPh);
                setTankPartner(p.tankPartner);
                setVolumeLHa(p.volumeLHa);
                if (onChangeActive) onChangeActive(p.smiles, p.name);
                void runOptimization({
                  smiles: p.smiles,
                  formulationType: p.formulationType,
                  adjuvant: p.adjuvant,
                  waterHardnessPpm: p.waterHardnessPpm,
                  tankPh: p.tankPh,
                  tankPartner: p.tankPartner,
                  volumeLHa: p.volumeLHa,
                });
              }}
              className="px-2.5 py-1 rounded-md text-[11px] bg-slate-900 hover:bg-slate-800 border border-slate-700/80 text-slate-200 transition-colors"
            >
              {p.label}
            </button>
          ))}
        </div>

        {/* Controls Grid */}
        <div className="grid grid-cols-2 md:grid-cols-6 gap-3 pt-1">
          <label className="block text-[11px] text-slate-400">
            Formulation
            <select
              value={formulationType}
              onChange={(e) => {
                const v = e.target.value;
                setFormulationType(v);
                void runOptimization({ formulationType: v });
              }}
              className="mt-1 w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-slate-100"
            >
              <option value="auto">Auto-Recommend Best</option>
              <option value="SL">SL (Soluble Liquid)</option>
              <option value="EC">EC (Emulsifiable Conc.)</option>
              <option value="SC">SC (Suspension Conc.)</option>
              <option value="WDG">WDG (Water-Disp. Granule)</option>
            </select>
          </label>

          <label className="block text-[11px] text-slate-400">
            Adjuvant / Conditioner
            <select
              value={adjuvant}
              onChange={(e) => {
                const v = e.target.value;
                setAdjuvant(v);
                void runOptimization({ adjuvant: v });
              }}
              className="mt-1 w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-slate-100"
            >
              <option value="none">None</option>
              <option value="AMS">AMS (Ammonium Sulfate)</option>
              <option value="MSO">MSO (Methylated Seed Oil)</option>
              <option value="COC">COC (Crop Oil Concentrate)</option>
              <option value="NIS">NIS (Non-Ionic Surfactant)</option>
              <option value="AMS+MSO">AMS + MSO Tank Rescue</option>
            </select>
          </label>

          <label className="block text-[11px] text-slate-400">
            Tank-Mix Partner
            <select
              value={tankPartner}
              onChange={(e) => {
                const v = e.target.value;
                setTankPartner(v);
                void runOptimization({ tankPartner: v });
              }}
              className="mt-1 w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-slate-100"
            >
              <option value="none">Solo Spray (No Partner)</option>
              <option value="2,4-D">2,4-D (Auxin)</option>
              <option value="dicamba">Dicamba (Auxin)</option>
              <option value="glyphosate">Glyphosate (EPSPS)</option>
              <option value="glufosinate">Glufosinate (GS)</option>
              <option value="atrazine">Atrazine (PSII)</option>
              <option value="mesotrione">Mesotrione (HPPD)</option>
            </select>
          </label>

          <label className="block text-[11px] text-slate-400">
            Water Hardness (ppm CaCO₃)
            <input
              type="number"
              min={0}
              max={1500}
              step={25}
              value={waterHardnessPpm}
              onChange={(e) => {
                const v = Number(e.target.value) || 0;
                setWaterHardnessPpm(v);
                void runOptimization({ waterHardnessPpm: v });
              }}
              className="mt-1 w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-slate-100"
            />
          </label>

          <label className="block text-[11px] text-slate-400">
            Spray Water pH
            <input
              type="number"
              min={3.5}
              max={10.0}
              step={0.1}
              value={tankPh}
              onChange={(e) => {
                const v = Number(e.target.value) || 7.0;
                setTankPh(v);
                void runOptimization({ tankPh: v });
              }}
              className="mt-1 w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-slate-100"
            />
          </label>

          <label className="block text-[11px] text-slate-400">
            Carrier Vol (L/ha)
            <input
              type="number"
              min={30}
              max={500}
              step={10}
              value={volumeLHa}
              onChange={(e) => {
                const v = Number(e.target.value) || 140;
                setVolumeLHa(v);
                void runOptimization({ volumeLHa: v });
              }}
              className="mt-1 w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-slate-100"
            />
          </label>
        </div>
      </div>

      {error && (
        <div className="bg-rose-500/10 border border-rose-500/40 rounded-xl p-3 text-xs text-rose-200">
          {error}
        </div>
      )}

      {result && (
        <>
          <WorkbenchDecisionStrip
            verdict={verdictKind}
            verdictLabel={result.verdict_label}
            summary={`Selected ${result.selected_formulation} (${result.effective_delivery_pct.toFixed(1)}% effective delivery); optimal formulation=${result.recommended_formulation}, best adjuvant=${result.recommended_adjuvant}.`}
            provenance={{ kind: "insilico", label: "Mechanistic Tank Model" }}
            metrics={[
              {
                label: "Effective Delivery",
                value: `${result.effective_delivery_pct.toFixed(1)}%`,
                tone: result.effective_delivery_pct >= 75 ? "emerald" : result.effective_delivery_pct >= 55 ? "amber" : "rose",
              },
              {
                label: "Hard-Water Loss",
                value: `${result.hard_water_loss_pct.toFixed(1)}%`,
                tone: result.hard_water_loss_pct >= 10 ? "rose" : "slate",
              },
              {
                label: "pH / Hydrolysis Loss",
                value: `${result.ph_stability_loss_pct.toFixed(1)}%`,
                tone: result.ph_stability_loss_pct >= 8 ? "rose" : "slate",
              },
              {
                label: "Partner Antagonism",
                value: `${result.partner_antagonism_loss_pct.toFixed(1)}%`,
                tone: result.partner_antagonism_loss_pct >= 10 ? "rose" : "slate",
              },
            ]}
          />

          {/* Dual Audience Summary */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
            {(audience === "dual" || audience === "plain") && (
              <div className="bg-emerald-950/20 border border-emerald-500/30 rounded-xl p-3.5 space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-emerald-300 flex items-center gap-1.5">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    In Plain English (Applicator &amp; Grower Takeaway)
                  </div>
                  <SaveToNotebookButton
                    entryKey={`form:${result.canonical_smiles}:${result.selected_formulation}:${result.effective_delivery_pct}`}
                    buildPayload={() => ({
                      title: `${activeName || "Compound"} — Tank Mix & Formulation (${result.selected_formulation})`,
                      category: "lab_note",
                      status: result.effective_delivery_pct >= 75 ? "validated" : "active_hypothesis",
                      active_smiles: result.canonical_smiles,
                      active_name: activeName || "",
                      tags: ["field-lab", "formulation", result.selected_formulation],
                      molecules: [{ smiles: result.canonical_smiles, name: activeName || "Compound", role: "Lead" }],
                      metrics: [
                        { label: "Effective Delivery", value: `${result.effective_delivery_pct.toFixed(1)}%`, tone: result.effective_delivery_pct >= 75 ? "emerald" : "amber" },
                        { label: "Best Formulation", value: result.recommended_formulation, tone: "cyan" },
                        { label: "Best Adjuvant", value: result.recommended_adjuvant, tone: "slate" },
                      ],
                      content: `## Formulation & Tank Mix Simulation — ${activeName || result.canonical_smiles}\n\n- **Selected Formulation:** ${result.selected_formulation} (${result.effective_delivery_pct.toFixed(1)}% effective delivery)\n- **Recommended Setup:** ${result.recommended_formulation} + ${result.recommended_adjuvant}\n- **Plain English:** ${result.layperson_summary}\n- **Chemist Readout:** ${result.chemist_summary}`,
                    })}
                  />
                </div>
                <p className="text-xs text-slate-200 leading-relaxed">{result.layperson_summary}</p>
              </div>
            )}
            {(audience === "dual" || audience === "chemist") && (
              <div className="bg-slate-900/70 border border-slate-700/80 rounded-xl p-3.5 space-y-1.5">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-sky-300 flex items-center gap-1.5">
                  <Beaker className="w-3.5 h-3.5" />
                  Chemist & Formulation Readout
                </div>
                <p className="text-[11px] font-mono text-slate-200 leading-relaxed break-words">
                  {result.chemist_summary}
                </p>
              </div>
            )}
          </div>

          {/* Warnings & Actionable Recommendations */}
          {(result.warnings.length > 0 || result.recommendations.length > 0) && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
              {result.warnings.length > 0 && (
                <div className="bg-amber-950/20 border border-amber-500/30 rounded-xl p-3.5 space-y-1.5">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-amber-300 flex items-center gap-1.5">
                    <AlertTriangle className="w-3.5 h-3.5" />
                    Tank Mix Alerts
                  </div>
                  <ul className="space-y-1 text-xs text-amber-100 list-disc pl-4">
                    {result.warnings.map((w, i) => (
                      <li key={i}>{w}</li>
                    ))}
                  </ul>
                </div>
              )}
              {result.recommendations.length > 0 && (
                <div className="bg-sky-950/20 border border-sky-500/30 rounded-xl p-3.5 space-y-1.5">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-sky-300">
                    Recommended Fixes
                  </div>
                  <ul className="space-y-1 text-xs text-sky-100 list-disc pl-4">
                    {result.recommendations.map((r, i) => (
                      <li key={i}>{r}</li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}

          {/* Charts */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="bg-[#0d1424] border border-slate-800 rounded-xl p-4">
              <div className="text-xs font-semibold text-slate-200 mb-3">
                Effective Field Delivery (%) by Formulation Type
              </div>
              <div className="h-56">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={result.formulation_comparison} margin={{ top: 8, right: 12, left: 0, bottom: 4 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                    <XAxis dataKey="formulation_type" stroke="#94a3b8" fontSize={11} />
                    <YAxis domain={[0, 100]} stroke="#94a3b8" fontSize={11} unit="%" />
                    <Tooltip
                      contentStyle={{ backgroundColor: "#0f172a", border: "1px solid #334155", fontSize: 12 }}
                    />
                    <ReferenceLine y={75} stroke="#10b981" strokeDasharray="4 4" />
                    <Bar dataKey="effective_delivery_pct" name="Effective Delivery (%)" radius={[4, 4, 0, 0]}>
                      {result.formulation_comparison.map((entry) => (
                        <Cell
                          key={entry.formulation_type}
                          fill={
                            entry.formulation_type === result.selected_formulation
                              ? "#38bdf8"
                              : entry.formulation_type === result.recommended_formulation
                              ? "#10b981"
                              : "#475569"
                          }
                        />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="bg-[#0d1424] border border-slate-800 rounded-xl p-4">
              <div className="text-xs font-semibold text-slate-200 mb-3">
                Delivery Losses Breakdown (%) — Selected ({result.selected_formulation})
              </div>
              <div className="h-56">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={result.loss_breakdown} layout="vertical" margin={{ top: 8, right: 20, left: 30, bottom: 4 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                    <XAxis type="number" domain={[0, 60]} stroke="#94a3b8" fontSize={11} unit="%" />
                    <YAxis type="category" dataKey="stage" width={135} stroke="#94a3b8" fontSize={11} />
                    <Tooltip
                      contentStyle={{ backgroundColor: "#0f172a", border: "1px solid #334155", fontSize: 12 }}
                    />
                    <Bar dataKey="loss_pct" name="Potency Loss (%)" fill="#f43f5e" radius={[0, 4, 4, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
};
