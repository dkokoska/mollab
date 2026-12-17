import React, { useMemo, useState } from "react";
import { Atom, Cpu, Droplets, Flame, RefreshCw, Sun, Zap } from "lucide-react";
import { SaveToNotebookButton } from "../../components/SaveToNotebookButton";
import { Viewer3D } from "../../components/Viewer3D";
import type { QuantumProfileResponse } from "../../types";
import type { ProfilerAudienceMode } from "./shared";

interface Props {
  activeName: string;
  activeSmiles: string;
  audience: ProfilerAudienceMode;
  solvent: "water" | "gas";
  onChangeSolvent: (next: "water" | "gas") => void;
  data: QuantumProfileResponse | null;
  loading: boolean;
  err: string | null;
  onRun: (force?: boolean, solventOverride?: "water" | "gas") => void;
}

type SurfaceMode = "esp" | "f_minus" | "f_plus" | "f_zero" | "none";
type AtomSortKey = "f_minus" | "f_plus" | "f_zero" | "abs_q";

const SURFACE_OPTIONS: {
  id: SurfaceMode;
  label: string;
  hint: string;
  legendLeft: string;
  legendRight: string;
  gradientBar: string;
}[] = [
  {
    id: "esp",
    label: "3D ESP (Red/Blue)",
    hint: "Red = electron-rich (O/N metal/H-bond acceptors); Blue = electron-poor; cyan arrow = dipole vector",
    legendLeft: "-0.45 e (Rich)",
    legendRight: "+0.45 e (Poor)",
    gradientBar: "from-rose-500 via-slate-200 to-blue-500",
  },
  {
    id: "f_minus",
    label: "CYP / Oxidative (f⁻)",
    hint: "HOMO Fukui density highlighting electron-donating carbons/heteroatoms most susceptible to CYP450 attack",
    legendLeft: "Hotspot (High f⁻)",
    legendRight: "Quiet",
    gradientBar: "from-rose-500 via-amber-200 to-blue-500",
  },
  {
    id: "f_plus",
    label: "Hydrolysis / GSH (f⁺)",
    hint: "LUMO Fukui density showing electrophilic sites targeted by water hydrolysis or glutathione (GST)",
    legendLeft: "Quiet",
    legendRight: "Hotspot (High f⁺)",
    gradientBar: "from-rose-500 via-slate-200 to-cyan-400",
  },
  {
    id: "f_zero",
    label: "UV Radical (f⁰)",
    hint: "Average frontier sensitivity (f⁰) showing bonds/atoms prone to radical cleavage & solar photolysis",
    legendLeft: "Hotspot (High f⁰)",
    legendRight: "Quiet",
    gradientBar: "from-amber-400 via-slate-200 to-blue-500",
  },
  {
    id: "none",
    label: "3D Sticks Only",
    hint: "Clean 3D geometry without surface mesh",
    legendLeft: "",
    legendRight: "",
    gradientBar: "",
  },
];

export const QuantumElectronicsLens: React.FC<Props> = ({
  activeName,
  activeSmiles,
  audience,
  solvent,
  onChangeSolvent,
  data,
  loading,
  err,
  onRun,
}) => {
  const [surfaceMode, setSurfaceMode] = useState<SurfaceMode>("esp");
  const [sortKey, setSortKey] = useState<AtomSortKey>("f_minus");

  const atomScalars = useMemo(() => {
    if (!data || surfaceMode === "none") return null;
    if (surfaceMode === "esp") return data.atoms.map((a) => a.partial_charge);
    if (surfaceMode === "f_minus") return data.atoms.map((a) => a.f_minus);
    if (surfaceMode === "f_plus") return data.atoms.map((a) => a.f_plus);
    return data.atoms.map((a) => a.f_zero);
  }, [data, surfaceMode]);

  const sortedHeavyAtoms = useMemo(() => {
    if (!data) return [];
    const heavy = data.atoms.filter((a) => a.is_heavy);
    return [...heavy].sort((a, b) => {
      if (sortKey === "abs_q") {
        return Math.abs(b.partial_charge) - Math.abs(a.partial_charge);
      }
      return b[sortKey] - a[sortKey];
    });
  }, [data, sortKey]);

  const activeSurfaceMeta =
    SURFACE_OPTIONS.find((s) => s.id === surfaceMode) ?? SURFACE_OPTIONS[0];

  const photoPill =
    data?.photostability_band === "High Photostability"
      ? "bg-emerald-500/15 border-emerald-500/40 text-emerald-200"
      : data?.photostability_band === "Moderate UV Absorption"
      ? "bg-amber-500/15 border-amber-500/40 text-amber-200"
      : "bg-rose-500/15 border-rose-500/40 text-rose-200";

  return (
    <div className="space-y-4 text-xs">
      {/* Quantum Control Bar */}
      <div className="bg-[#0d1424] border border-cyan-500/25 rounded-xl p-3.5 flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 text-sm font-bold text-slate-100">
            <Atom className="w-4 h-4 text-cyan-300" />
            Quantum Electronics &amp; 3D Electrostatic Surfaces
          </span>
          {data ? (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-500/40 text-emerald-200 text-[10px] font-semibold">
              <Cpu className="w-3 h-3" />
              {data.engine_label} · {data.runtime_ms.toFixed(0)} ms
            </span>
          ) : loading ? (
            <span className="px-2 py-0.5 rounded-full bg-cyan-500/15 border border-cyan-500/35 text-cyan-200 text-[10px] font-semibold">
              Computing quantum orbitals...
            </span>
          ) : null}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center rounded-lg bg-slate-950 border border-slate-800 p-0.5 text-[10.5px]">
            {(
              [
                { id: "water", label: "ALPB Water", icon: Droplets },
                { id: "gas", label: "Gas Phase", icon: Flame },
              ] as const
            ).map((opt) => {
              const Icon = opt.icon;
              const active = solvent === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  disabled={loading}
                  onClick={() => {
                    onChangeSolvent(opt.id);
                    onRun(false, opt.id);
                  }}
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md font-semibold transition ${
                    active
                      ? "bg-cyan-500/20 border border-cyan-500/45 text-cyan-100"
                      : "text-slate-400 hover:text-slate-200 border border-transparent"
                  }`}
                >
                  <Icon className="w-3 h-3" />
                  {opt.label}
                </button>
              );
            })}
          </div>

          <button
            type="button"
            disabled={loading}
            onClick={() => onRun(true)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200 text-[11px] font-semibold disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
            {loading ? "Computing..." : "Recompute"}
          </button>

          {data && (
            <SaveToNotebookButton
              entryKey={`qm:${data.canonical_smiles}:${data.solvent}:${data.engine}`}
              label="Save Quantum Note"
              savedLabel="Saved Note"
              buildPayload={() => ({
                title: `${data.name || activeName} — ${data.engine} Quantum & ESP Profile`,
                category: "lab_note",
                status: data.photostability_band === "High Photostability" ? "validated" : "active_hypothesis",
                active_smiles: data.canonical_smiles,
                active_name: data.name || activeName,
                tags: ["quantum", data.engine.toLowerCase(), data.solvent, "esp-fukui"],
                molecules: [
                  {
                    smiles: data.canonical_smiles,
                    name: data.name || activeName,
                    role: "Lead",
                  },
                ],
                metrics: [
                  {
                    label: "HOMO-LUMO Gap",
                    value: `${data.gap_ev.toFixed(2)} eV (${data.photostability_band})`,
                    tone: data.photostability_band === "High Photostability" ? "emerald" : "amber",
                  },
                  { label: "Dipole Moment", value: `${data.dipole_debye.toFixed(2)} D`, tone: "cyan" },
                  {
                    label: "ESP Range",
                    value: `${data.min_charge_e.toFixed(2)} to ${data.max_charge_e >= 0 ? "+" : ""}${data.max_charge_e.toFixed(2)} e`,
                    tone: "cyan",
                  },
                ],
                content: `## Quantum Electronics & Reactivity — ${data.name || activeName}\n\n- **Engine / Medium:** ${data.engine_label} (${data.solvent})\n- **Orbitals:** HOMO ${data.homo_ev.toFixed(2)} eV | LUMO ${data.lumo_ev.toFixed(2)} eV | Gap ${data.gap_ev.toFixed(2)} eV (${data.photostability_band})\n- **Dipole:** ${data.dipole_debye.toFixed(2)} D${data.solvation_kcal_mol != null ? ` | ΔG_solv: ${data.solvation_kcal_mol} kcal/mol` : ""}\n- **Plain English:** ${data.plain_summary}\n- **Chemist Readout:** \`${data.chemist_summary}\``,
              })}
            />
          )}
        </div>
      </div>

      {err && (
        <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/35 text-rose-300 text-[11px]">
          {err}
        </div>
      )}

      {data && (
        <>
          {/* 4 Quantum KPI Cards */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
            <div className="bg-[#0d1424] border border-slate-800 rounded-xl p-3 space-y-1">
              <div className="flex items-center justify-between gap-1 text-[10px] uppercase tracking-wider text-slate-400 font-semibold">
                <span>HOMO–LUMO Gap</span>
                <Sun className="w-3.5 h-3.5 text-amber-300" />
              </div>
              <div className="text-lg font-bold font-mono text-slate-100 tabular-nums">
                {data.gap_ev.toFixed(2)} eV
              </div>
              <span className={`inline-block px-1.5 py-0.5 rounded border text-[9.5px] font-semibold ${photoPill}`}>
                {data.photostability_band}
              </span>
            </div>

            <div className="bg-[#0d1424] border border-slate-800 rounded-xl p-3 space-y-1">
              <div className="flex items-center justify-between gap-1 text-[10px] uppercase tracking-wider text-slate-400 font-semibold">
                <span>Frontier Orbitals</span>
                <Zap className="w-3.5 h-3.5 text-cyan-300" />
              </div>
              <div className="text-sm font-bold font-mono text-cyan-200 tabular-nums">
                HOMO {data.homo_ev.toFixed(2)} eV
              </div>
              <div className="text-[11px] font-mono text-slate-300 tabular-nums">
                LUMO {data.lumo_ev.toFixed(2)} eV
              </div>
            </div>

            <div className="bg-[#0d1424] border border-slate-800 rounded-xl p-3 space-y-1">
              <div className="text-[10px] uppercase tracking-wider text-slate-400 font-semibold">
                Dipole &amp; Solvation
              </div>
              <div className="text-lg font-bold font-mono text-emerald-300 tabular-nums">
                {data.dipole_debye.toFixed(2)} D
              </div>
              <div className="text-[10.5px] text-slate-400 font-mono">
                {data.solvation_kcal_mol != null
                  ? `ΔG_solv: ${data.solvation_kcal_mol.toFixed(1)} kcal/mol`
                  : `Charge: ${data.net_charge >= 0 ? `+${data.net_charge}` : data.net_charge}`}
              </div>
            </div>

            <div className="bg-[#0d1424] border border-slate-800 rounded-xl p-3 space-y-1">
              <div className="text-[10px] uppercase tracking-wider text-slate-400 font-semibold">
                Atomic ESP Charge Span
              </div>
              <div className="text-sm font-bold font-mono text-slate-100 tabular-nums">
                <span className="text-rose-300">{data.min_charge_e.toFixed(2)}</span>
                {" → "}
                <span className="text-blue-300">
                  {data.max_charge_e >= 0 ? "+" : ""}
                  {data.max_charge_e.toFixed(2)} e
                </span>
              </div>
              <div className="text-[10.5px] text-slate-400 truncate" title={data.photostability_note}>
                {data.photostability_note}
              </div>
            </div>
          </div>

          {/* 3D ESP / Fukui Surface + 2D Reactivity Hotspots */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
            {/* Left 7 cols: 3D ESP Viewer */}
            <div className="lg:col-span-7 bg-[#0d1424] border border-slate-800 rounded-xl p-3.5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-bold text-slate-100">
                  Interactive 3D Surface ({data.name || activeSmiles})
                </span>
                <div className="flex flex-wrap items-center gap-1">
                  {SURFACE_OPTIONS.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setSurfaceMode(opt.id)}
                      className={`px-2 py-1 rounded-md border text-[10px] font-semibold transition ${
                        surfaceMode === opt.id
                          ? "bg-cyan-500/20 border-cyan-500/50 text-cyan-100"
                          : "bg-slate-950 border-slate-800 text-slate-400 hover:text-slate-200"
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <Viewer3D
                ligandMolblock={data.molblock_3d}
                atomScalars={atomScalars}
                surfaceMode={surfaceMode}
                dipoleVector={data.dipole_vector}
                height={420}
                showSurface={false}
              />

              <div className="rounded-lg bg-slate-950/75 border border-slate-800 px-3 py-2 space-y-1.5">
                {surfaceMode !== "none" && (
                  <div className="flex items-center gap-2 text-[10px] font-mono text-slate-300">
                    <span className="shrink-0">{activeSurfaceMeta.legendLeft}</span>
                    <div
                      className={`flex-1 h-2 rounded-full bg-gradient-to-r ${activeSurfaceMeta.gradientBar}`}
                    />
                    <span className="shrink-0">{activeSurfaceMeta.legendRight}</span>
                  </div>
                )}
                <p className="text-[11px] text-slate-300 leading-relaxed">
                  {audience === "chemist"
                    ? `${activeSurfaceMeta.hint}.`
                    : `${activeSurfaceMeta.hint} — spin & zoom to inspect steric accessibility around each hotspot.`}
                </p>
              </div>
            </div>

            {/* Right 5 cols: 2D Reactivity Hotspot Map + Atom Table */}
            <div className="lg:col-span-5 space-y-3">
              <div className="bg-[#0d1424] border border-slate-800 rounded-xl p-3.5 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-bold text-slate-100">
                    2D Quantum Reactivity Map
                  </span>
                  <div className="flex items-center gap-1.5 text-[9.5px] font-semibold">
                    <span className="px-1.5 py-0.5 rounded bg-rose-500/15 border border-rose-500/40 text-rose-200">
                      f⁻ CYP / e⁻ Donor
                    </span>
                    <span className="px-1.5 py-0.5 rounded bg-cyan-500/15 border border-cyan-500/40 text-cyan-200">
                      f⁺ Hydrolysis
                    </span>
                    <span className="px-1.5 py-0.5 rounded bg-amber-500/15 border border-amber-500/40 text-amber-200">
                      f⁰ UV Radical
                    </span>
                  </div>
                </div>
                <div
                  className="w-full h-44 rounded-lg mol-svg-dark p-2 border border-slate-800 flex items-center justify-center [&>svg]:max-w-full [&>svg]:max-h-full"
                  dangerouslySetInnerHTML={{ __html: data.reactivity_svg }}
                />
              </div>

              <div className="bg-[#0d1424] border border-slate-800 rounded-xl p-3.5 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-bold text-slate-100">
                    Atomic Charges &amp; Fukui Indices
                  </span>
                  <div className="inline-flex items-center rounded bg-slate-950 border border-slate-800 p-0.5 text-[9.5px]">
                    {(
                      [
                        { id: "f_minus", label: "f⁻" },
                        { id: "f_plus", label: "f⁺" },
                        { id: "f_zero", label: "f⁰" },
                        { id: "abs_q", label: "|q|" },
                      ] as const
                    ).map((s) => (
                      <button
                        key={s.id}
                        type="button"
                        onClick={() => setSortKey(s.id)}
                        className={`px-1.5 py-0.5 rounded font-mono font-semibold ${
                          sortKey === s.id
                            ? "bg-cyan-500/20 text-cyan-200"
                            : "text-slate-400 hover:text-slate-200"
                        }`}
                      >
                        {s.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="max-h-60 overflow-y-auto border border-slate-800/80 rounded-lg">
                  <table className="w-full text-[10.5px] text-left">
                    <thead className="bg-slate-900 text-slate-400 uppercase text-[9.5px] sticky top-0">
                      <tr>
                        <th className="px-2 py-1.5">Atom</th>
                        <th className="px-2 py-1.5 text-right">q (e)</th>
                        <th className="px-2 py-1.5 text-right">f⁻</th>
                        <th className="px-2 py-1.5 text-right">f⁺</th>
                        <th className="px-2 py-1.5 text-right">f⁰</th>
                        <th className="px-2 py-1.5">Role</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800/80">
                      {sortedHeavyAtoms.map((a) => (
                        <tr key={a.idx} className="hover:bg-slate-900/50">
                          <td className="px-2 py-1 font-mono font-bold text-slate-100">
                            #{a.idx + 1} {a.symbol}
                          </td>
                          <td
                            className={`px-2 py-1 text-right font-mono tabular-nums ${
                              a.partial_charge <= -0.2
                                ? "text-rose-300"
                                : a.partial_charge >= 0.2
                                ? "text-blue-300"
                                : "text-slate-300"
                            }`}
                          >
                            {a.partial_charge >= 0 ? "+" : ""}
                            {a.partial_charge.toFixed(2)}
                          </td>
                          <td className="px-2 py-1 text-right font-mono text-rose-200 tabular-nums">
                            {a.f_minus.toFixed(3)}
                          </td>
                          <td className="px-2 py-1 text-right font-mono text-cyan-200 tabular-nums">
                            {a.f_plus.toFixed(3)}
                          </td>
                          <td className="px-2 py-1 text-right font-mono text-amber-200 tabular-nums">
                            {a.f_zero.toFixed(3)}
                          </td>
                          <td className="px-2 py-1 text-[9.5px] text-slate-400 truncate max-w-[115px]" title={a.role_tag}>
                            {a.role_tag || "—"}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
};
