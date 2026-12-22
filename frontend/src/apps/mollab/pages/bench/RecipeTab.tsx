import React, { useCallback, useEffect, useState } from "react";
import { AlertTriangle, Beaker, Calculator, Scale } from "lucide-react";
import { SubTabBar } from "../../../../core/components/AlphaTabs";
import { mollabApi } from "../../api";
import { SaveToNotebookButton } from "../../components/SaveToNotebookButton";
import { StoichiometrySubPanel } from "./StoichiometrySubPanel";
import type {
  BenchBufferRecipeResponse,
  BenchBufferSystem,
  BenchStockRecipeResponse,
  StoichiometryHandoff,
} from "../../types";

type AudienceMode = "dual" | "plain" | "chemist";

interface Props {
  activeSmiles: string;
  activeName: string;
  activeProjectId?: number | "";
  audience: AudienceMode;
  buffers: BenchBufferSystem[];
  requestedRecipeMode?: { mode: "stock" | "stoich"; handoff?: StoichiometryHandoff; seq: number } | null;
}

export const RecipeTab: React.FC<Props> = ({
  activeSmiles,
  activeName,
  activeProjectId,
  audience,
  buffers,
  requestedRecipeMode = null,
}) => {
  const [subMode, setSubMode] = useState<"stock" | "stoich">(requestedRecipeMode?.mode ?? "stock");
  const [stoichHandoff, setStoichHandoff] = useState<StoichiometryHandoff | null>(
    requestedRecipeMode?.handoff ?? null
  );
  useEffect(() => {
    if (!requestedRecipeMode) return;
    setSubMode(requestedRecipeMode.mode);
    if (requestedRecipeMode.handoff) setStoichHandoff(requestedRecipeMode.handoff);
  }, [requestedRecipeMode]);
  // Stock + Serial dilution inputs
  const [targetConc, setTargetConc] = useState(10);
  const [concUnit, setConcUnit] = useState("mM");
  const [targetVol, setTargetVol] = useState(1.0);
  const [volUnit, setVolUnit] = useState("mL");
  const [purityPct, setPurityPct] = useState(98);
  const [saltFactor, setSaltFactor] = useState(1.0);
  const [solvent, setSolvent] = useState("DMSO");
  const [topAssayUm, setTopAssayUm] = useState(100);
  const [dilFactor, setDilFactor] = useState(3);
  const [dilSteps, setDilSteps] = useState(8);
  const [wellUl, setWellUl] = useState(100);
  const [stockRes, setStockRes] = useState<BenchStockRecipeResponse | null>(null);

  // Buffer inputs
  const [bufferId, setBufferId] = useState("phosphate");
  const [bufferPh, setBufferPh] = useState(7.4);
  const [bufferMm, setBufferMm] = useState(50);
  const [bufferVolMl, setBufferVolMl] = useState(500);
  const [bufRes, setBufRes] = useState<BenchBufferRecipeResponse | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const calcStock = useCallback(async () => {
    setErr(null);
    try {
      const r = await mollabApi.computeBenchRecipe({
        mode: "stock",
        smiles: activeSmiles,
        name: activeName,
        target_conc: targetConc,
        conc_unit: concUnit,
        target_volume: targetVol,
        volume_unit: volUnit,
        purity_pct: purityPct,
        salt_factor: saltFactor,
        stock_solvent: solvent,
        top_assay_conc_um: topAssayUm,
        dilution_factor: dilFactor,
        dilution_steps: dilSteps,
        well_volume_ul: wellUl,
      });
      if (r.mode === "stock") setStockRes(r);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Failed to compute stock recipe.");
    }
  }, [activeSmiles, activeName, targetConc, concUnit, targetVol, volUnit, purityPct, saltFactor, solvent, topAssayUm, dilFactor, dilSteps, wellUl]);

  const calcBuffer = useCallback(async () => {
    setErr(null);
    try {
      const r = await mollabApi.computeBenchRecipe({
        mode: "buffer",
        buffer_id: bufferId,
        buffer_ph: bufferPh,
        buffer_molarity_mm: bufferMm,
        buffer_volume_ml: bufferVolMl,
      });
      if (r.mode === "buffer") setBufRes(r);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Failed to compute buffer recipe.");
    }
  }, [bufferId, bufferPh, bufferMm, bufferVolMl]);

  useEffect(() => {
    void calcStock();
  }, [calcStock]);

  useEffect(() => {
    void calcBuffer();
  }, [calcBuffer]);

  return (
    <div className="space-y-4">
      <SubTabBar
        ariaLabel="Bench recipe and stoichiometry modes"
        activeId={subMode}
        onChange={setSubMode}
        tabs={[
          { id: "stock", label: "Stock & Buffer Prep", icon: <Beaker className="w-3.5 h-3.5" /> },
          { id: "stoich", label: "Reaction Stoichiometry & Yield", icon: <Scale className="w-3.5 h-3.5" /> },
        ]}
      />

      {subMode === "stoich" ? (
        <StoichiometrySubPanel
          activeProjectId={activeProjectId}
          audience={audience}
          incomingHandoff={stoichHandoff}
        />
      ) : (
        <>
          {err && (
            <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/35 text-xs text-rose-200">{err}</div>
          )}

          <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
        {/* Left: MW-Aware Stock & Serial Dilution Plate Planner */}
        <div className="xl:col-span-7 bg-[#0d1424] border border-slate-800 rounded-xl p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-semibold text-white">
              <Calculator className="w-4 h-4 text-cyan-400" />
              <span>MW-Aware Stock &amp; Serial Dilution Planner — {stockRes?.name || activeName}</span>
            </div>
            {stockRes && (
              <SaveToNotebookButton
                entryKey={`bench-stock-${stockRes.canonical_smiles}-${stockRes.mass_mg}`}
                buildPayload={() => ({
                  title: `Stock Prep: ${stockRes.name} (${stockRes.target_conc} ${stockRes.conc_unit} in ${stockRes.target_volume} ${stockRes.volume_unit} ${stockRes.stock_solvent})`,
                  content: `${stockRes.plain_english}\n\n${stockRes.chemist_detail}`,
                  category: "lab_note",
                  status: "validated",
                  active_smiles: stockRes.canonical_smiles || activeSmiles,
                  active_name: stockRes.name,
                  project_id: typeof activeProjectId === "number" ? activeProjectId : null,
                  tags: ["bench-stock", "serial-dilution"],
                  metrics: [
                    { label: "Weigh Mass", value: `${stockRes.mass_mg.toFixed(3)} mg` },
                    { label: "MW", value: `${stockRes.mw} g/mol` },
                    { label: "Top DMSO %", value: `${stockRes.top_dmso_pct}%` },
                  ],
                })}
              />
            )}
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            <div>
              <label className="text-[10px] text-slate-400 block mb-0.5">Target Conc</label>
              <div className="flex gap-1">
                <input
                  type="number"
                  step="any"
                  value={targetConc}
                  onChange={(e) => setTargetConc(Number(e.target.value) || 0)}
                  className="w-full px-2 py-1 rounded bg-slate-950 border border-slate-700 text-xs text-slate-100 font-mono"
                />
                <select
                  value={concUnit}
                  onChange={(e) => setConcUnit(e.target.value)}
                  className="px-1.5 py-1 rounded bg-slate-950 border border-slate-700 text-xs text-slate-100"
                >
                  <option value="M">M</option>
                  <option value="mM">mM</option>
                  <option value="µM">µM</option>
                  <option value="mg/mL">mg/mL</option>
                </select>
              </div>
            </div>

            <div>
              <label className="text-[10px] text-slate-400 block mb-0.5">Volume</label>
              <div className="flex gap-1">
                <input
                  type="number"
                  step="any"
                  value={targetVol}
                  onChange={(e) => setTargetVol(Number(e.target.value) || 0)}
                  className="w-full px-2 py-1 rounded bg-slate-950 border border-slate-700 text-xs text-slate-100 font-mono"
                />
                <select
                  value={volUnit}
                  onChange={(e) => setVolUnit(e.target.value)}
                  className="px-1.5 py-1 rounded bg-slate-950 border border-slate-700 text-xs text-slate-100"
                >
                  <option value="mL">mL</option>
                  <option value="µL">µL</option>
                  <option value="L">L</option>
                </select>
              </div>
            </div>

            <div>
              <label className="text-[10px] text-slate-400 block mb-0.5">Purity (%) / Salt Ratio</label>
              <div className="flex gap-1">
                <input
                  type="number"
                  value={purityPct}
                  onChange={(e) => setPurityPct(Number(e.target.value) || 100)}
                  title="Purity %"
                  className="w-1/2 px-2 py-1 rounded bg-slate-950 border border-slate-700 text-xs text-slate-100 font-mono"
                />
                <input
                  type="number"
                  step="0.05"
                  value={saltFactor}
                  onChange={(e) => setSaltFactor(Number(e.target.value) || 1)}
                  title="Salt MW Factor"
                  className="w-1/2 px-2 py-1 rounded bg-slate-950 border border-slate-700 text-xs text-slate-100 font-mono"
                />
              </div>
            </div>

            <div>
              <label className="text-[10px] text-slate-400 block mb-0.5">Solvent</label>
              <select
                value={solvent}
                onChange={(e) => setSolvent(e.target.value)}
                className="w-full px-2 py-1 rounded bg-slate-950 border border-slate-700 text-xs text-slate-100"
              >
                <option value="DMSO">DMSO</option>
                <option value="EtOH">Ethanol</option>
                <option value="H2O">Water / Buffer</option>
                <option value="MeOH">Methanol</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1 border-t border-slate-800/80">
            <div>
              <label className="text-[10px] text-slate-400 block mb-0.5">Top Well (µM)</label>
              <input
                type="number"
                step="any"
                value={topAssayUm}
                onChange={(e) => setTopAssayUm(Number(e.target.value) || 1)}
                className="w-full px-2 py-1 rounded bg-slate-950 border border-slate-700 text-xs text-slate-100 font-mono"
              />
            </div>
            <div>
              <label className="text-[10px] text-slate-400 block mb-0.5">Fold Dilution</label>
              <input
                type="number"
                step="0.5"
                value={dilFactor}
                onChange={(e) => setDilFactor(Number(e.target.value) || 2)}
                className="w-full px-2 py-1 rounded bg-slate-950 border border-slate-700 text-xs text-slate-100 font-mono"
              />
            </div>
            <div>
              <label className="text-[10px] text-slate-400 block mb-0.5">Points (Steps)</label>
              <input
                type="number"
                min={2}
                max={12}
                value={dilSteps}
                onChange={(e) => setDilSteps(Number(e.target.value) || 8)}
                className="w-full px-2 py-1 rounded bg-slate-950 border border-slate-700 text-xs text-slate-100 font-mono"
              />
            </div>
            <div>
              <label className="text-[10px] text-slate-400 block mb-0.5">Well Vol (µL)</label>
              <input
                type="number"
                value={wellUl}
                onChange={(e) => setWellUl(Number(e.target.value) || 100)}
                className="w-full px-2 py-1 rounded bg-slate-950 border border-slate-700 text-xs text-slate-100 font-mono"
              />
            </div>
          </div>

          {stockRes && (
            <div className="space-y-2.5 pt-1">
              <div className="grid grid-cols-3 gap-2">
                <div className="rounded-lg bg-cyan-500/10 border border-cyan-500/35 p-2.5">
                  <div className="text-[10px] text-cyan-200 uppercase">Weigh Solid Mass</div>
                  <div className="text-lg font-bold font-mono text-white">{stockRes.mass_mg.toFixed(3)} mg</div>
                </div>
                <div className="rounded-lg bg-slate-950 border border-slate-800 p-2.5">
                  <div className="text-[10px] text-slate-400 uppercase">Effective MW</div>
                  <div className="text-sm font-bold font-mono text-slate-100">{stockRes.effective_mw} g/mol</div>
                </div>
                <div className="rounded-lg bg-slate-950 border border-slate-800 p-2.5">
                  <div className="text-[10px] text-slate-400 uppercase">Top Assay Carryover</div>
                  <div className="text-sm font-bold font-mono text-emerald-300">
                    {stockRes.top_dmso_pct}% {stockRes.stock_solvent}
                  </div>
                </div>
              </div>

              {stockRes.warnings.map((w, i) => (
                <div
                  key={i}
                  className="flex items-start gap-2 text-[11px] text-amber-200 bg-amber-500/10 border border-amber-500/35 rounded-lg p-2"
                >
                  <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                  <span>{w}</span>
                </div>
              ))}

              {(audience === "dual" || audience === "plain") && (
                <p className="text-xs text-slate-200 bg-slate-950/60 border border-slate-800 rounded-lg px-3 py-2">
                  {stockRes.plain_english}
                </p>
              )}

              <div className="max-h-[210px] overflow-y-auto">
                <table className="w-full text-left text-[11px]">
                  <thead>
                    <tr className="border-b border-slate-800 text-slate-400">
                      <th className="py-1 pr-2">Well</th>
                      <th className="py-1 pr-2">Final Conc (µM)</th>
                      <th className="py-1">Pipetting Step</th>
                    </tr>
                  </thead>
                  <tbody>
                    {stockRes.serial_dilutions.map((row) => (
                      <tr key={row.step} className="border-b border-slate-900 text-slate-300">
                        <td className="py-1 pr-2 font-semibold text-cyan-200">{row.label}</td>
                        <td className="py-1 pr-2 font-mono">{row.conc_um.toPrecision(3)}</td>
                        <td className="py-1 font-mono text-[10.5px]">{row.source}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>

        {/* Right: Henderson-Hasselbalch Buffer Builder */}
        <div className="xl:col-span-5 bg-[#0d1424] border border-slate-800 rounded-xl p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-semibold text-white">
              <Beaker className="w-4 h-4 text-violet-400" />
              <span>Henderson–Hasselbalch Buffer Builder</span>
            </div>
            {bufRes && (
              <SaveToNotebookButton
                entryKey={`bench-buffer-${bufRes.buffer.id}-${bufRes.target_ph}`}
                buildPayload={() => ({
                  title: `Buffer Recipe: ${bufRes.molarity_mm} mM ${bufRes.buffer.name} @ pH ${bufRes.target_ph}`,
                  content: `${bufRes.plain_english}\n\n${bufRes.chemist_detail}`,
                  category: "lab_note",
                  status: "validated",
                  active_smiles: activeSmiles,
                  active_name: activeName,
                  project_id: typeof activeProjectId === "number" ? activeProjectId : null,
                  tags: ["bench-buffer", bufRes.buffer.id],
                  metrics: [
                    { label: "Acid Weight", value: `${bufRes.acid_grams} g` },
                    { label: "Base Weight", value: `${bufRes.base_grams} g` },
                    { label: "Capacity β", value: `${bufRes.buffer_capacity_mm} mM/pH` },
                  ],
                })}
              />
            )}
          </div>

          <div className="space-y-2">
            <div>
              <label className="text-[10px] text-slate-400 block mb-0.5">Buffer System</label>
              <select
                value={bufferId}
                onChange={(e) => setBufferId(e.target.value)}
                className="w-full px-2.5 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-xs text-slate-100"
              >
                {buffers.length > 0 ? (
                  buffers.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name} (pKa {b.pka})
                    </option>
                  ))
                ) : (
                  <>
                    <option value="phosphate">Sodium Phosphate (pKa 7.20)</option>
                    <option value="hepes">HEPES (pKa 7.55)</option>
                    <option value="tris">Tris-HCl (pKa 8.07)</option>
                    <option value="acetate">Acetate (pKa 4.76)</option>
                  </>
                )}
              </select>
            </div>

            <div className="grid grid-cols-3 gap-2">
              <div>
                <label className="text-[10px] text-slate-400 block mb-0.5">Target pH</label>
                <input
                  type="number"
                  step="0.1"
                  value={bufferPh}
                  onChange={(e) => setBufferPh(Number(e.target.value) || 7.4)}
                  className="w-full px-2 py-1 rounded bg-slate-950 border border-slate-700 text-xs text-slate-100 font-mono"
                />
              </div>
              <div>
                <label className="text-[10px] text-slate-400 block mb-0.5">Strength (mM)</label>
                <input
                  type="number"
                  value={bufferMm}
                  onChange={(e) => setBufferMm(Number(e.target.value) || 50)}
                  className="w-full px-2 py-1 rounded bg-slate-950 border border-slate-700 text-xs text-slate-100 font-mono"
                />
              </div>
              <div>
                <label className="text-[10px] text-slate-400 block mb-0.5">Final Vol (mL)</label>
                <input
                  type="number"
                  value={bufferVolMl}
                  onChange={(e) => setBufferVolMl(Number(e.target.value) || 500)}
                  className="w-full px-2 py-1 rounded bg-slate-950 border border-slate-700 text-xs text-slate-100 font-mono"
                />
              </div>
            </div>
          </div>

          {bufRes && (
            <div className="space-y-2.5 pt-1">
              <div className="grid grid-cols-2 gap-2">
                <div className="rounded-lg bg-violet-500/10 border border-violet-500/35 p-2.5">
                  <div className="text-[10px] text-violet-200 truncate" title={bufRes.buffer.acid_name}>
                    {bufRes.buffer.acid_name}
                  </div>
                  <div className="text-base font-bold font-mono text-white">{bufRes.acid_grams.toFixed(4)} g</div>
                  <div className="text-[10px] text-slate-400">{bufRes.acid_mg} mg ({bufRes.frac_acid_pct}%)</div>
                </div>
                <div className="rounded-lg bg-emerald-500/10 border border-emerald-500/35 p-2.5">
                  <div className="text-[10px] text-emerald-200 truncate" title={bufRes.buffer.base_name}>
                    {bufRes.buffer.base_name}
                  </div>
                  <div className="text-base font-bold font-mono text-white">{bufRes.base_grams.toFixed(4)} g</div>
                  <div className="text-[10px] text-slate-400">{bufRes.base_mg} mg ({bufRes.frac_base_pct}%)</div>
                </div>
              </div>

              <div className="flex flex-wrap gap-2 text-[11px] font-mono">
                <span className="px-2 py-0.5 rounded bg-slate-950 border border-slate-800 text-slate-200">
                  [Base]/[Acid] = {bufRes.ratio_base_to_acid}
                </span>
                <span className="px-2 py-0.5 rounded bg-slate-950 border border-slate-800 text-cyan-300">
                  Capacity β = {bufRes.buffer_capacity_mm} mM/pH
                </span>
              </div>

              {bufRes.warning && (
                <div className="flex items-start gap-2 text-[11px] text-amber-200 bg-amber-500/10 border border-amber-500/35 rounded-lg p-2">
                  <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                  <span>{bufRes.warning}</span>
                </div>
              )}

              {(audience === "dual" || audience === "plain") && (
                <p className="text-xs text-slate-200 bg-slate-950/60 border border-slate-800 rounded-lg px-3 py-2">
                  {bufRes.plain_english}
                </p>
              )}
              {(audience === "dual" || audience === "chemist") && (
                <p className="text-[11px] font-mono text-slate-300 bg-slate-950/60 border border-slate-800 rounded-lg px-3 py-2">
                  {bufRes.chemist_detail}
                </p>
              )}
            </div>
          )}
        </div>
      </div>
        </>
      )}
    </div>
  );
};
