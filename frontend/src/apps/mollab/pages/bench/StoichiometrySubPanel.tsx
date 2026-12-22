import React, { useEffect, useMemo, useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { InfoTooltip } from "../../components/InfoTooltip";
import { SaveToNotebookButton } from "../../components/SaveToNotebookButton";
import type { StoichiometryHandoff, StoichiometryReagentRow } from "../../types";

type AudienceMode = "dual" | "plain" | "chemist";

interface StoichPreset {
  id: string;
  label: string;
  domain: "pharma" | "agro";
  title: string;
  scaleMmol: number;
  solvent: string;
  concM: number;
  productName: string;
  productMw: number;
  isolatedG: string;
  rows: StoichiometryReagentRow[];
}

const PRESETS: StoichPreset[] = [
  {
    id: "pharma_suzuki",
    label: "Pharma: Suzuki-Miyaura (1.0 mmol)",
    domain: "pharma",
    title: "Suzuki-Miyaura Biaryl Coupling",
    scaleMmol: 1.0,
    solvent: "1,4-Dioxane / H2O (4:1)",
    concM: 0.2,
    productName: "4-Methoxybiphenyl",
    productMw: 184.23,
    isolatedG: "0.158",
    rows: [
      { name: "4-Bromoanisole", mw: 187.03, eq: 1.0, role: "limiting", purityPct: 99, density: 1.494 },
      { name: "Phenylboronic acid", mw: 121.93, eq: 1.2, role: "reagent", purityPct: 98 },
      { name: "K2CO3", mw: 138.21, eq: 2.5, role: "reagent", purityPct: 99 },
      { name: "Pd(dppf)Cl2", mw: 731.7, eq: 0.03, role: "catalyst", purityPct: 98 },
    ],
  },
  {
    id: "pharma_hatu",
    label: "Pharma: HATU Amide (2.5 mmol)",
    domain: "pharma",
    title: "HATU Amide Coupling",
    scaleMmol: 2.5,
    solvent: "DMF",
    concM: 0.25,
    productName: "N-Benzylbenzamide",
    productMw: 211.26,
    isolatedG: "0.472",
    rows: [
      { name: "Benzoic acid", mw: 122.12, eq: 1.0, role: "limiting", purityPct: 99 },
      { name: "Benzylamine", mw: 107.15, eq: 1.1, role: "reagent", purityPct: 99, density: 0.981 },
      { name: "HATU", mw: 380.23, eq: 1.2, role: "reagent", purityPct: 98 },
      { name: "DIPEA", mw: 129.24, eq: 3.0, role: "reagent", purityPct: 99, density: 0.742 },
    ],
  },
  {
    id: "agro_triketone",
    label: "Agro: HPPD Triketone Acylation (5.0 mmol)",
    domain: "agro",
    title: "Benzoylcyclohexanedione (Mesotrione-type)",
    scaleMmol: 5.0,
    solvent: "MeCN",
    concM: 0.4,
    productName: "Triketone HPPD Intermediate",
    productMw: 339.32,
    isolatedG: "1.39",
    rows: [
      { name: "2-NO2-4-SO2Me-Benzoic acid", mw: 245.21, eq: 1.0, role: "limiting", purityPct: 98 },
      { name: "1,3-Cyclohexanedione", mw: 112.13, eq: 1.05, role: "reagent", purityPct: 98 },
      { name: "DCC", mw: 206.33, eq: 1.15, role: "reagent", purityPct: 99 },
      { name: "Et3N + Acetone cyanohydrin (cat.)", mw: 101.19, eq: 1.5, role: "catalyst", purityPct: 99, density: 0.726 },
    ],
  },
];

interface Props {
  activeProjectId?: number | "";
  audience: AudienceMode;
  incomingHandoff?: StoichiometryHandoff | null;
}

export const StoichiometrySubPanel: React.FC<Props> = ({
  activeProjectId,
  audience,
  incomingHandoff = null,
}) => {
  const [title, setTitle] = useState(PRESETS[0].title);
  const [scaleMmol, setScaleMmol] = useState(PRESETS[0].scaleMmol);
  const [solvent, setSolvent] = useState(PRESETS[0].solvent);
  const [concM, setConcM] = useState(PRESETS[0].concM);
  const [productName, setProductName] = useState(PRESETS[0].productName);
  const [productMw, setProductMw] = useState(PRESETS[0].productMw);
  const [isolatedG, setIsolatedG] = useState(PRESETS[0].isolatedG);
  const [rows, setRows] = useState<StoichiometryReagentRow[]>(PRESETS[0].rows);
  const [handoffNote, setHandoffNote] = useState<string | null>(null);

  useEffect(() => {
    if (!incomingHandoff) return;
    setTitle(incomingHandoff.title || "Synthesis Step Scaling");
    setProductName(incomingHandoff.productName || "Target Product");
    if (incomingHandoff.productMw && incomingHandoff.productMw > 0) {
      setProductMw(Number(incomingHandoff.productMw.toFixed(2)));
    }
    if (incomingHandoff.solvent) setSolvent(incomingHandoff.solvent);
    if (incomingHandoff.reagents.length > 0) setRows(incomingHandoff.reagents);
    setIsolatedG("");
    setHandoffNote(`Pre-loaded from ${incomingHandoff.title}`);
  }, [incomingHandoff]);

  const applyPreset = (p: StoichPreset) => {
    setTitle(p.title);
    setScaleMmol(p.scaleMmol);
    setSolvent(p.solvent);
    setConcM(p.concM);
    setProductName(p.productName);
    setProductMw(p.productMw);
    setIsolatedG(p.isolatedG);
    setRows(p.rows.map((r) => ({ ...r })));
    setHandoffNote(null);
  };

  const calc = useMemo(() => {
    const safeScale = Math.max(0.001, Number(scaleMmol) || 0);
    const computedRows = rows.map((r) => {
      const eq = Math.max(0, Number(r.eq) || 0);
      const mw = Math.max(0, Number(r.mw) || 0);
      const pur = Math.max(1, Math.min(100, Number(r.purityPct ?? 100))) / 100;
      const mmol = safeScale * eq;
      const massG = (mmol * mw) / 1000 / pur;
      const volMl = r.density && r.density > 0 ? massG / r.density : null;
      return { ...r, mmol, massG, volMl };
    });

    const theoG = (safeScale * Math.max(0, Number(productMw) || 0)) / 1000;
    const actG = isolatedG.trim() !== "" ? Math.max(0, Number(isolatedG) || 0) : null;
    const yieldPct = actG !== null && theoG > 0 ? (actG / theoG) * 100 : null;
    const solventMl = concM > 0 ? safeScale / concM : 0;
    const totalInputMassG =
      computedRows.reduce((acc, r) => acc + r.massG, 0) + solventMl * 0.9; // approx solvent density 0.9 g/mL
    const pmi = actG && actG > 0 ? totalInputMassG / actG : theoG > 0 ? totalInputMassG / theoG : null;
    const stoichReactantMws = rows
      .filter((r) => r.role === "limiting" || r.role === "reagent")
      .reduce((acc, r) => acc + Math.max(0, Number(r.mw) || 0), 0);
    const atomEconPct = stoichReactantMws > 0 ? Math.min(100, (productMw / stoichReactantMws) * 100) : null;

    return { computedRows, theoG, actG, yieldPct, solventMl, pmi, atomEconPct };
  }, [rows, scaleMmol, productMw, isolatedG, concM]);

  const updateRow = (idx: number, patch: Partial<StoichiometryReagentRow>) => {
    setRows((prev) => prev.map((r, i) => (i === idx ? { ...r, ...patch } : r)));
  };

  return (
    <div className="space-y-4 text-xs">
      <div className="bg-[#0d1424] border border-slate-800 rounded-xl p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <InfoTooltip term="limiting_reagent_stoich" showIcon>
              <h3 className="text-sm font-semibold text-slate-100">
                Reaction Stoichiometry, Limiting-Reagent &amp; Yield Table
              </h3>
            </InfoTooltip>
            <p className="text-[11px] text-slate-400">
              Scales reagents/catalysts/solvents from limiting mmol &amp; purity with live Theoretical Yield, % Yield, Atom Economy &amp; PMI
            </p>
          </div>
          <SaveToNotebookButton
            entryKey={`stoich-${title}-${scaleMmol}-${productName}`}
            buildPayload={() => ({
              project_id: activeProjectId ? Number(activeProjectId) : null,
              category: "lab_note",
              title: `Stoichiometry: ${title} (${scaleMmol} mmol)`,
              content: [
                `### ${title} — ${scaleMmol} mmol scale`,
                `- **Product:** ${productName} (MW ${productMw})`,
                `- **Solvent:** ${solvent} (${calc.solventMl.toFixed(2)} mL at ${concM} M)`,
                `- **Theoretical Yield:** ${calc.theoG.toFixed(3)} g` +
                  (calc.yieldPct !== null ? ` · **Isolated:** ${calc.actG?.toFixed(3)} g (${calc.yieldPct.toFixed(1)}%)` : ""),
                `- **Atom Economy:** ${calc.atomEconPct?.toFixed(1) ?? "—"}% · **Est. PMI:** ${calc.pmi?.toFixed(1) ?? "—"}`,
                "",
                "| Reagent | Role | MW | Equiv | Purity | mmol | Mass (g) | Vol (mL) |",
                "|---|---|---:|---:|---:|---:|---:|---:|",
                ...calc.computedRows.map(
                  (r) =>
                    `| ${r.name} | ${r.role} | ${r.mw} | ${r.eq} | ${r.purityPct ?? 100}% | ${r.mmol.toFixed(2)} | ${r.massG.toFixed(3)} | ${r.volMl != null ? r.volMl.toFixed(3) : "—"} |`
                ),
              ].join("\n"),
              tags: ["stoichiometry", "synthesis", "eln"],
            })}
          />
        </div>

        {/* Presets */}
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-[10px] uppercase tracking-wider text-slate-500 font-semibold mr-1">Presets:</span>
          {PRESETS.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => applyPreset(p)}
              className="px-2.5 py-1 rounded-md bg-slate-900 hover:bg-slate-800 border border-slate-700/80 text-[11px] text-slate-200"
            >
              {p.label}
            </button>
          ))}
        </div>

        {handoffNote && (
          <div className="px-3 py-1.5 rounded-lg bg-cyan-500/10 border border-cyan-500/35 text-cyan-200 text-[11px]">
            {handoffNote} — verify exact MWs, equivalents, and densities before weighing at the bench.
          </div>
        )}

        {/* Reaction Setup Grid */}
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-2.5">
          <label className="col-span-2 text-slate-400 text-[10.5px]">
            Reaction Name
            <input value={title} onChange={(e) => setTitle(e.target.value)} className="mt-1 w-full px-2.5 py-1.5 rounded bg-slate-950 border border-slate-700 text-slate-100" />
          </label>
          <label className="text-slate-400 text-[10.5px]">
            Limiting Scale (mmol)
            <input type="number" step={0.1} min={0.01} value={scaleMmol} onChange={(e) => setScaleMmol(Number(e.target.value) || 0)} className="mt-1 w-full px-2.5 py-1.5 rounded bg-slate-950 border border-emerald-500/50 text-emerald-200 font-mono" />
          </label>
          <label className="text-slate-400 text-[10.5px]">
            Solvent
            <input value={solvent} onChange={(e) => setSolvent(e.target.value)} className="mt-1 w-full px-2.5 py-1.5 rounded bg-slate-950 border border-slate-700 text-slate-100" />
          </label>
          <label className="text-slate-400 text-[10.5px]">
            Conc (M)
            <input type="number" step={0.05} min={0.01} value={concM} onChange={(e) => setConcM(Number(e.target.value) || 0.1)} className="mt-1 w-full px-2.5 py-1.5 rounded bg-slate-950 border border-slate-700 text-slate-100 font-mono" />
          </label>
          <div className="p-2 rounded bg-slate-950/70 border border-slate-800 flex flex-col justify-center">
            <span className="text-[9.5px] text-slate-400">Solvent Volume</span>
            <span className="font-mono font-bold text-cyan-200 text-sm">{calc.solventMl.toFixed(2)} mL</span>
          </div>
        </div>

        {/* Product & Yield KPIs */}
        <div className="grid grid-cols-2 md:grid-cols-6 gap-2.5 pt-1 border-t border-slate-800/80">
          <label className="col-span-2 text-slate-400 text-[10.5px]">
            Target Product Name
            <input value={productName} onChange={(e) => setProductName(e.target.value)} className="mt-1 w-full px-2.5 py-1.5 rounded bg-slate-950 border border-slate-700 text-slate-100" />
          </label>
          <label className="text-slate-400 text-[10.5px]">
            Product MW (g/mol)
            <input type="number" step={0.1} value={productMw} onChange={(e) => setProductMw(Number(e.target.value) || 0)} className="mt-1 w-full px-2.5 py-1.5 rounded bg-slate-950 border border-slate-700 text-slate-100 font-mono" />
          </label>
          <label className="text-slate-400 text-[10.5px]">
            Actual Isolated (g)
            <input type="number" step={0.001} placeholder="optional" value={isolatedG} onChange={(e) => setIsolatedG(e.target.value)} className="mt-1 w-full px-2.5 py-1.5 rounded bg-slate-950 border border-slate-700 text-amber-200 font-mono" />
          </label>
          <div className="p-2 rounded bg-slate-950/70 border border-slate-800 flex flex-col justify-center">
            <span className="text-[9.5px] text-slate-400">Theoretical Yield</span>
            <span className="font-mono font-bold text-slate-100 text-sm">{calc.theoG.toFixed(3)} g</span>
          </div>
          <div className="p-2 rounded bg-emerald-500/10 border border-emerald-500/35 flex flex-col justify-center">
            <span className="text-[9.5px] text-emerald-300">Isolated % Yield</span>
            <span className="font-mono font-bold text-emerald-200 text-sm">
              {calc.yieldPct !== null ? `${calc.yieldPct.toFixed(1)}%` : "—"}
            </span>
          </div>
        </div>

        {/* Editable Reagent Table */}
        <div className="overflow-x-auto border border-slate-800 rounded-lg">
          <table className="w-full text-[11px] text-left tabular-nums">
            <thead className="bg-slate-900 text-slate-400 uppercase text-[9.5px]">
              <tr>
                <th className="px-2.5 py-2">Reagent / Substrate</th>
                <th className="px-2 py-2">Role</th>
                <th className="px-2 py-2 text-right">MW</th>
                <th className="px-2 py-2 text-right">Equiv.</th>
                <th className="px-2 py-2 text-right">Purity %</th>
                <th className="px-2 py-2 text-right">Density</th>
                <th className="px-2 py-2 text-right text-cyan-300">mmol</th>
                <th className="px-2 py-2 text-right text-emerald-300">Mass</th>
                <th className="px-2 py-2 text-right text-amber-300">Vol</th>
                <th className="px-2 py-2"></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800">
              {calc.computedRows.map((r, i) => (
                <tr key={i} className="hover:bg-slate-900/50">
                  <td className="px-2 py-1.5">
                    <input value={r.name} onChange={(e) => updateRow(i, { name: e.target.value })} className="w-full min-w-[140px] px-1.5 py-1 rounded bg-slate-950 border border-slate-800 text-slate-100" />
                  </td>
                  <td className="px-2 py-1.5">
                    <select value={r.role} onChange={(e) => updateRow(i, { role: e.target.value as any })} className="px-1.5 py-1 rounded bg-slate-950 border border-slate-800 text-slate-200 text-[10.5px]">
                      <option value="limiting">Limiting</option>
                      <option value="reagent">Reagent</option>
                      <option value="catalyst">Catalyst</option>
                      <option value="solvent">Solvent</option>
                    </select>
                  </td>
                  <td className="px-1.5 py-1.5">
                    <input type="number" step={0.1} value={r.mw} onChange={(e) => updateRow(i, { mw: Number(e.target.value) || 0 })} className="w-20 text-right px-1.5 py-1 rounded bg-slate-950 border border-slate-800 text-slate-100 font-mono" />
                  </td>
                  <td className="px-1.5 py-1.5">
                    <input type="number" step={0.05} value={r.eq} onChange={(e) => updateRow(i, { eq: Number(e.target.value) || 0 })} className="w-16 text-right px-1.5 py-1 rounded bg-slate-950 border border-slate-800 text-slate-100 font-mono" />
                  </td>
                  <td className="px-1.5 py-1.5">
                    <input type="number" step={1} value={r.purityPct ?? 100} onChange={(e) => updateRow(i, { purityPct: Number(e.target.value) || 100 })} className="w-14 text-right px-1.5 py-1 rounded bg-slate-950 border border-slate-800 text-slate-100 font-mono" />
                  </td>
                  <td className="px-1.5 py-1.5">
                    <input type="number" step={0.01} placeholder="—" value={r.density ?? ""} onChange={(e) => updateRow(i, { density: e.target.value ? Number(e.target.value) : undefined })} className="w-16 text-right px-1.5 py-1 rounded bg-slate-950 border border-slate-800 text-slate-300 font-mono" />
                  </td>
                  <td className="px-2 py-1.5 text-right font-mono text-cyan-200 whitespace-nowrap">{r.mmol.toFixed(2)}</td>
                  <td className="px-2 py-1.5 text-right font-mono font-bold text-emerald-200 whitespace-nowrap">
                    {r.massG >= 1 ? `${r.massG.toFixed(3)} g` : `${(r.massG * 1000).toFixed(1)} mg`}
                  </td>
                  <td className="px-2 py-1.5 text-right font-mono text-amber-200 whitespace-nowrap">
                    {r.volMl != null ? (r.volMl >= 1 ? `${r.volMl.toFixed(2)} mL` : `${(r.volMl * 1000).toFixed(0)} µL`) : "—"}
                  </td>
                  <td className="px-1.5 py-1.5">
                    <button
                      type="button"
                      onClick={() => setRows((prev) => prev.filter((_, j) => j !== i))}
                      className="p-1 rounded hover:bg-rose-500/20 text-slate-500 hover:text-rose-300"
                      title="Remove reagent"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <button
            type="button"
            onClick={() =>
              setRows((prev) => [...prev, { name: "New Reagent", mw: 100, eq: 1.0, role: "reagent", purityPct: 99 }])
            }
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200 text-[11px] font-semibold"
          >
            <Plus className="w-3.5 h-3.5" /> Add Reagent Row
          </button>

          <div className="flex flex-wrap items-center gap-3 text-[11px] font-mono">
            <span className="text-slate-300">
              Atom Economy: <strong className="text-emerald-300">{calc.atomEconPct != null ? `${calc.atomEconPct.toFixed(1)}%` : "—"}</strong>
            </span>
            <span className="text-slate-300">
              Est. PMI: <strong className="text-cyan-300">{calc.pmi != null ? `${calc.pmi.toFixed(1)} kg/kg` : "—"}</strong>
            </span>
          </div>
        </div>

        {audience !== "chemist" && (
          <div className="text-[11px] text-slate-400">
            All quantities automatically account for purity % and convert liquid reagents into mL/µL when density is entered.
          </div>
        )}
      </div>
    </div>
  );
};
