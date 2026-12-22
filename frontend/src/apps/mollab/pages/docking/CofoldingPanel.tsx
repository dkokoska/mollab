import React from "react";
import { Download, FileUp, Loader2, Play, ShieldAlert } from "lucide-react";
import { mollabApi } from "../../api";
import { Viewer3D } from "../../components/Viewer3D";
import { useTrackComputeJob } from "../../computeTracker";
import { formatElapsed, useElapsedSeconds } from "../../useElapsedSeconds";
import type {
  CofoldingJobResponse,
  CofoldingPrepareResponse,
  CofoldingSelectivityPairPreset,
  CofoldingSelectivityPairResponse,
  GpuEnginesStatusResponse,
} from "../../types";

interface Props {
  smilesInput: string;
  nameInput: string;
  effectivePdb: string;
  isAgroDomain: boolean;
  gpuStatus: GpuEnginesStatusResponse | null;
  cofoldEngine: "boltz2" | "af3";
  setCofoldEngine: (v: "boltz2" | "af3") => void;
  cofoldSeq: string;
  setCofoldSeq: (v: string) => void;
  cofoldPrep: CofoldingPrepareResponse | null;
  cofoldJobs: CofoldingJobResponse[];
  setCofoldJobs: React.Dispatch<React.SetStateAction<CofoldingJobResponse[]>>;
  activeCofoldJob: CofoldingJobResponse | null;
  setActiveCofoldJob: (j: CofoldingJobResponse | null) => void;
  cofoldLoading: boolean;
  cofoldElapsed: number;
  cofoldErr: string | null;
  selectivityPairs: CofoldingSelectivityPairPreset[];
  orderedSelectivityPairs: {
    primary: CofoldingSelectivityPairPreset[];
    secondary: CofoldingSelectivityPairPreset[];
  };
  selectedPairTarget: string;
  setSelectedPairTarget: (v: string) => void;
  pairRes: CofoldingSelectivityPairResponse | null;
  setPairRes: (r: CofoldingSelectivityPairResponse | null) => void;
  pairLoading: boolean;
  setPairLoading: (v: boolean) => void;
  pairErr: string | null;
  setPairErr: (v: string | null) => void;
  cofoldFileRef: React.RefObject<HTMLInputElement>;
  importIptm: string;
  setImportIptm: (v: string) => void;
  importPlddt: string;
  setImportPlddt: (v: string) => void;
  showCartoon: boolean;
  showSurface: boolean;
  showPocketSticks: boolean;
  showHbonds: boolean;
  onPrepareCofolding: () => void;
  onRunCofolding: () => void;
  onImportComplex: (e: React.ChangeEvent<HTMLInputElement>) => void;
  downloadTextFile: (content: string, filename: string, mime?: string) => void;
}

export const CofoldingPanel: React.FC<Props> = ({
  smilesInput,
  nameInput,
  effectivePdb,
  isAgroDomain,
  gpuStatus,
  cofoldEngine,
  setCofoldEngine,
  cofoldSeq,
  setCofoldSeq,
  cofoldPrep,
  cofoldJobs,
  setCofoldJobs,
  activeCofoldJob,
  setActiveCofoldJob,
  cofoldLoading,
  cofoldElapsed,
  cofoldErr,
  selectivityPairs,
  orderedSelectivityPairs,
  selectedPairTarget,
  setSelectedPairTarget,
  pairRes,
  setPairRes,
  pairLoading,
  setPairLoading,
  pairErr,
  setPairErr,
  cofoldFileRef,
  importIptm,
  setImportIptm,
  importPlddt,
  setImportPlddt,
  showCartoon,
  showSurface,
  showPocketSticks,
  showHbonds,
  onPrepareCofolding,
  onRunCofolding,
  onImportComplex,
  downloadTextFile,
}) => {
  const pairElapsed = useElapsedSeconds(pairLoading);
  useTrackComputeJob(cofoldLoading, "docking-cofold", "Boltz-2 Co-Fold", "#/mollab/docking");
  useTrackComputeJob(pairLoading, "docking-pair-cofold", "Paired Co-Fold", "#/mollab/docking");
  const activePairPreset = selectivityPairs.find((p) => p.target_pdb_id === selectedPairTarget);
  return (
    <div className="space-y-3 pt-1 border-t border-slate-800/80">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <select
            value={cofoldEngine}
            onChange={(e) => setCofoldEngine(e.target.value as "boltz2" | "af3")}
            className="px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-violet-200 font-semibold"
          >
            <option value="boltz2">Boltz-2 (MIT · Commercial OK)</option>
            <option value="af3">AlphaFold 3 (CC-BY-NC-SA 4.0 · Non-Commercial)</option>
          </select>
          {gpuStatus && (
            <span className="px-2.5 py-1 rounded-full bg-slate-900 border border-slate-700 text-[10.5px] text-slate-300">
              {cofoldEngine === "af3"
                ? "AF3 JSON Export → AlphaFold Server + .cif Import"
                : gpuStatus.boltz_installed
                ? "Local GPU Boltz-2 CLI Ready"
                : "Boltz-2 CLI Not Installed · YAML/AF3 Export + .cif/.pdb Import Ready"}
            </span>
          )}
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={cofoldLoading}
            onClick={onPrepareCofolding}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-500/45 text-cyan-200 font-semibold disabled:opacity-50"
          >
            <Download className="w-3.5 h-3.5" />
            Preview YAML &amp; AF3 JSON
          </button>
          <button
            type="button"
            disabled={cofoldLoading}
            onClick={onRunCofolding}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-violet-500 hover:bg-violet-400 text-slate-950 font-semibold disabled:opacity-50"
          >
            <Play className="w-3.5 h-3.5" />
            {cofoldLoading
              ? cofoldEngine === "af3"
                ? "Preparing AF3 Job..."
                : `Running Boltz-2... (${formatElapsed(cofoldElapsed)})`
              : cofoldEngine === "af3"
              ? "Create AF3 Export Job"
              : gpuStatus?.boltz_installed
              ? "Run Boltz-2 on Local GPU"
              : "Save Prepared Job"}
          </button>
        </div>
      </div>

      <textarea
        rows={2}
        value={cofoldSeq}
        onChange={(e) => setCofoldSeq(e.target.value)}
        placeholder={`Optional custom protein FASTA sequence (leave blank to auto-extract sequence from ${effectivePdb})`}
        className="w-full px-3 py-1.5 rounded-lg bg-slate-900 border border-slate-700 font-mono text-[11px] text-slate-200 placeholder:text-slate-500"
      />

      <div className="flex flex-wrap items-center gap-2 bg-slate-900/60 border border-slate-800 rounded-lg p-2.5 text-[11px]">
        <input
          ref={cofoldFileRef}
          type="file"
          accept=".cif,.mmcif,.pdb"
          onChange={onImportComplex}
          className="hidden"
        />
        <button
          type="button"
          onClick={() => cofoldFileRef.current?.click()}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-500/45 text-emerald-200 font-semibold"
        >
          <FileUp className="w-3.5 h-3.5" />
          Import Co-Folded Complex (.cif / .pdb)
        </button>
        <input
          type="number"
          step={0.01}
          placeholder="ipTM (e.g. 0.88)"
          value={importIptm}
          onChange={(e) => setImportIptm(e.target.value)}
          className="w-28 px-2 py-1 rounded bg-slate-950 border border-slate-700 text-slate-200"
        />
        <input
          type="number"
          step={0.1}
          placeholder="pLDDT (e.g. 89.4)"
          value={importPlddt}
          onChange={(e) => setImportPlddt(e.target.value)}
          className="w-28 px-2 py-1 rounded bg-slate-950 border border-slate-700 text-slate-200"
        />
        <span className="text-slate-400">
          Renders predicted protein-ligand structure in 3Dmol.js &amp; computes 3D PLIF contacts.
        </span>
      </div>

      {cofoldErr && (
        <div className="p-2.5 rounded-lg bg-rose-500/10 border border-rose-500/35 text-rose-300">
          {cofoldErr}
        </div>
      )}

      <div className="bg-slate-900/60 border border-indigo-500/35 rounded-lg p-3 space-y-2 text-[11px]">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <span className="font-semibold text-indigo-200 uppercase text-[10.5px] tracking-wider">
              Target vs. Off-Target Co-Fold Selectivity Validation (Boltz-2)
            </span>
            <div className="text-[10.5px] text-slate-400">
              Runs or prepares paired Boltz-2 inputs for primary on-target vs. paralog/off-target homolog to measure ΔipTM selectivity margin.
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={selectedPairTarget}
              onChange={(e) => setSelectedPairTarget(e.target.value)}
              className="px-2.5 py-1 rounded bg-slate-950 border border-slate-700 text-indigo-100 text-[11px]"
            >
              {selectivityPairs.length > 0 ? (
                <>
                  {orderedSelectivityPairs.primary.length > 0 && (
                    <optgroup label={isAgroDomain ? "Agro / Crop Protection Pairs" : "Pharma / MedChem Pairs"}>
                      {orderedSelectivityPairs.primary.map((p) => (
                        <option key={p.target_pdb_id} value={p.target_pdb_id}>
                          {p.target_pdb_id} ({p.target_label}) vs {p.offtarget_pdb_id} ({p.offtarget_label})
                        </option>
                      ))}
                    </optgroup>
                  )}
                  {orderedSelectivityPairs.secondary.length > 0 && (
                    <optgroup label={isAgroDomain ? "Pharma / MedChem Pairs" : "Agro / Crop Protection Pairs"}>
                      {orderedSelectivityPairs.secondary.map((p) => (
                        <option key={p.target_pdb_id} value={p.target_pdb_id}>
                          {p.target_pdb_id} ({p.target_label}) vs {p.offtarget_pdb_id} ({p.offtarget_label})
                        </option>
                      ))}
                    </optgroup>
                  )}
                </>
              ) : (
                <option value={isAgroDomain ? "6J63" : "3LN1"}>
                  {isAgroDomain
                    ? "6J63 (Plant HPPD (HRAC 27)) vs 3ISQ (Human HPPD Homolog)"
                    : "3LN1 (COX-2) vs 1EQG (COX-1)"}
                </option>
              )}
            </select>
            <button
              type="button"
              disabled={pairLoading}
              onClick={async () => {
                setPairLoading(true);
                setPairErr(null);
                try {
                  const res = await mollabApi.runCofoldingSelectivityPair({
                    ligand_smiles: smilesInput.trim(),
                    ligand_name: nameInput.trim(),
                    target_pdb_id: selectedPairTarget,
                    engine: cofoldEngine,
                  });
                  setPairRes(res);
                  setCofoldJobs((prev) => [res.target_job, res.offtarget_job, ...prev]);
                  if (res.target_job.complex_text) {
                    setActiveCofoldJob(res.target_job);
                  }
                } catch (e) {
                  setPairErr(e instanceof Error ? e.message : "Selectivity pair co-folding failed.");
                } finally {
                  setPairLoading(false);
                }
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1 rounded bg-indigo-500 hover:bg-indigo-400 text-slate-950 font-semibold disabled:opacity-60 whitespace-nowrap"
            >
              {pairLoading ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
              ) : (
                <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
              )}
              {pairLoading
                ? `Running Paired Co-Fold... (${formatElapsed(pairElapsed)})`
                : "Run / Prepare Selectivity Pair"}
            </button>
          </div>
        </div>
        {pairLoading && (
          <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-lg bg-indigo-950/50 border border-indigo-500/40 text-[11px] text-indigo-100">
            <div className="flex items-center gap-2">
              <Loader2 className="w-3.5 h-3.5 animate-spin text-indigo-300 shrink-0" />
              <span>
                Folding{" "}
                <strong>
                  {activePairPreset
                    ? `${activePairPreset.target_pdb_id} vs. ${activePairPreset.offtarget_pdb_id}`
                    : selectedPairTarget}
                </strong>{" "}
                sequentially via {cofoldEngine === "af3" ? "AlphaFold 3 export" : "Boltz-2 on local GPU"}...
              </span>
            </div>
            <span className="font-mono font-semibold text-indigo-200 tabular-nums px-2 py-0.5 rounded bg-slate-950/70 border border-indigo-500/35">
              Elapsed: {formatElapsed(pairElapsed)}
            </span>
          </div>
        )}
        {pairErr && (
          <div className="p-2 rounded bg-rose-500/10 border border-rose-500/35 text-rose-300">{pairErr}</div>
        )}
        {pairRes && (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-2 pt-1">
            <div className="p-2 rounded bg-slate-950/70 border border-slate-800">
              <div className="text-[10px] text-slate-400">Primary ({pairRes.target_pdb_id})</div>
              <div className="font-semibold text-emerald-200">{pairRes.target_job.target_name}</div>
              <div className="text-[10px] font-mono text-slate-300 mt-0.5">
                ipTM: {pairRes.target_job.iptm ?? "—"} · pLDDT: {pairRes.target_job.plddt ?? "—"}
              </div>
            </div>
            <div className="p-2 rounded bg-slate-950/70 border border-slate-800">
              <div className="text-[10px] text-slate-400">Off-Target ({pairRes.offtarget_pdb_id})</div>
              <div className="font-semibold text-amber-200">{pairRes.offtarget_job.target_name}</div>
              <div className="text-[10px] font-mono text-slate-300 mt-0.5">
                ipTM: {pairRes.offtarget_job.iptm ?? "—"} · pLDDT: {pairRes.offtarget_job.plddt ?? "—"}
              </div>
            </div>
            <div className="p-2 rounded bg-slate-950/70 border border-indigo-500/35 flex flex-col justify-between">
              <div className="text-[10px] text-slate-400">Selectivity Verdict</div>
              <div className="font-bold text-indigo-200">{pairRes.selectivity_verdict}</div>
              <div className="text-[10px] font-mono text-cyan-200">
                {pairRes.delta_iptm != null
                  ? `ΔipTM: ${pairRes.delta_iptm >= 0 ? "+" : ""}${pairRes.delta_iptm}`
                  : "Download YAMLs in Prep/Jobs"}
              </div>
            </div>
          </div>
        )}
      </div>

      {cofoldPrep && (
        <div className="bg-slate-900/70 border border-slate-800 rounded-lg p-3 space-y-2 text-[11px]">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-semibold text-slate-100">
              Prepared Inputs: {cofoldPrep.target_name} ({cofoldPrep.sequence_length} aa) + {cofoldPrep.ligand_name}
            </span>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() =>
                  downloadTextFile(cofoldPrep.boltz_yaml, `${cofoldPrep.pdb_id || "target"}_boltz2.yaml`, "text/yaml")
                }
                className="px-2.5 py-1 rounded bg-emerald-500/20 border border-emerald-500/40 text-emerald-200 font-semibold"
              >
                Download Boltz-2 YAML
              </button>
              <button
                type="button"
                onClick={() =>
                  downloadTextFile(cofoldPrep.af3_json, `${cofoldPrep.pdb_id || "target"}_af3.json`, "application/json")
                }
                className="px-2.5 py-1 rounded bg-violet-500/20 border border-violet-500/40 text-violet-200 font-semibold"
              >
                Download AF3 JSON
              </button>
            </div>
          </div>
          <pre className="p-2 rounded bg-slate-950 border border-slate-800 text-[10px] text-emerald-200 overflow-x-auto max-h-36">
            {cofoldPrep.boltz_yaml}
          </pre>
        </div>
      )}

      {activeCofoldJob && (
        <div className="bg-[#0d1424] border border-violet-500/35 rounded-xl p-4 space-y-3 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-slate-100">
                {activeCofoldJob.target_name} · {activeCofoldJob.engine.toUpperCase()} ({activeCofoldJob.status})
              </h3>
              <div className="text-[10.5px] text-slate-400">{activeCofoldJob.license_notice}</div>
            </div>
            <div className="flex flex-wrap gap-2">
              {activeCofoldJob.iptm != null && (
                <span className="px-2 py-0.5 rounded bg-emerald-500/15 border border-emerald-500/40 text-emerald-200 font-mono">
                  ipTM {activeCofoldJob.iptm}
                </span>
              )}
              {activeCofoldJob.plddt != null && (
                <span className="px-2 py-0.5 rounded bg-cyan-500/15 border border-cyan-500/40 text-cyan-200 font-mono">
                  pLDDT {activeCofoldJob.plddt}
                </span>
              )}
            </div>
          </div>

          {activeCofoldJob.notes && (
            <div className="text-slate-300 bg-slate-900/60 border border-slate-800 rounded-lg px-3 py-2">
              {activeCofoldJob.notes}
            </div>
          )}

          {activeCofoldJob.complex_text && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
              <div className="lg:col-span-7">
                <Viewer3D
                  receptorPdb={activeCofoldJob.complex_text}
                  receptorFormat={activeCofoldJob.complex_format === "cif" ? "cif" : "pdb"}
                  pocketCenter={activeCofoldJob.pocket_center}
                  interactions={activeCofoldJob.plif}
                  height={380}
                  showCartoon={showCartoon}
                  showSurface={showSurface}
                  showPocketSticks={showPocketSticks}
                  showHbonds={showHbonds}
                />
              </div>
              <div className="lg:col-span-5 space-y-2">
                <h4 className="font-semibold uppercase text-[11px] text-slate-300">
                  Co-Folded Complex 3D PLIF ({activeCofoldJob.plif.length})
                </h4>
                <div className="overflow-x-auto max-h-[340px] overflow-y-auto border border-slate-800 rounded-lg">
                  <table className="w-full text-xs text-left">
                    <thead className="bg-slate-900 text-slate-400 uppercase text-[10px] sticky top-0">
                      <tr>
                        <th className="px-2 py-1.5">Residue</th>
                        <th className="px-2 py-1.5">Type</th>
                        <th className="px-2 py-1.5">Dist</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800">
                      {activeCofoldJob.plif.map((inter, i) => (
                        <tr key={i}>
                          <td className="px-2 py-1.5 font-semibold text-slate-100">{inter.residue}</td>
                          <td className="px-2 py-1.5 text-cyan-200">{inter.interaction_type}</td>
                          <td className="px-2 py-1.5 text-slate-300">{inter.distance_angstrom} Å</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {cofoldJobs.length > 1 && (
            <div className="flex flex-wrap gap-1.5 pt-2 border-t border-slate-800">
              <span className="text-[10.5px] text-slate-400 mr-1">History:</span>
              {cofoldJobs.slice(0, 8).map((j) => (
                <button
                  key={j.id}
                  type="button"
                  onClick={() => setActiveCofoldJob(j)}
                  className={`px-2 py-0.5 rounded border text-[10.5px] ${
                    activeCofoldJob.id === j.id
                      ? "bg-violet-500/20 border-violet-400 text-violet-100"
                      : "bg-slate-900 border-slate-800 text-slate-400"
                  }`}
                >
                  #{j.id} {j.engine} ({j.status === "completed" ? "3D" : "prep"})
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
