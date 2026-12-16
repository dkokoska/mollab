import React from "react";
import { ChevronDown, ChevronUp } from "lucide-react";
import { BoiledEggChart } from "../../components/BoiledEggChart";
import { InfoTooltip } from "../../components/InfoTooltip";
import { PhLogDCurve } from "../../components/PhLogDCurve";
import type { CompoundProfileResponse } from "../../types";

interface EnvelopePhyschemLensProps {
  profile: CompoundProfileResponse;
  isAgroMode: boolean;
  showAllDescriptors: boolean;
  setShowAllDescriptors: React.Dispatch<React.SetStateAction<boolean>>;
  showPermeationPanel: boolean;
  setShowPermeationPanel: React.Dispatch<React.SetStateAction<boolean>>;
  onOpenInLeadLab?: (
    smiles: string,
    name: string,
    objectiveOverride?: string,
    sourceLabel?: string
  ) => void;
}

export const EnvelopePhyschemLens: React.FC<EnvelopePhyschemLensProps> = ({
  profile,
  isAgroMode,
  showAllDescriptors,
  setShowAllDescriptors,
  showPermeationPanel,
  setShowPermeationPanel,
  onOpenInLeadLab,
}) => {
  const d = profile.descriptors;

  return (
    <div className="space-y-4">
      {/* Domain-Adaptive Envelope & Physicochemical Grid */}
      {isAgroMode && profile.agro ? (
        <div className="bg-[#0d1424] border border-slate-800 rounded-xl p-4 space-y-3.5">
          {/* Crop Protection Envelope */}
          <div className="bg-emerald-500/8 border border-emerald-500/35 rounded-xl p-3 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-semibold text-emerald-300 uppercase text-[11px] tracking-wider">
                Crop Protection / Agrochemical Envelope
              </span>
              <div className="flex items-center gap-2">
                <span className="px-2 py-0.5 rounded bg-slate-950/70 border border-emerald-500/30 text-[10.5px] text-cyan-200 font-semibold">
                  {profile.agro.mobility_class}
                </span>
                {onOpenInLeadLab &&
                  (!profile.agro.tice_herbicide_pass ||
                    profile.agro.mobility_class.includes("Low")) && (
                    <button
                      type="button"
                      onClick={() =>
                        onOpenInLeadLab(
                          profile.canonical_smiles,
                          profile.name,
                          `Optimize cLogP (0–3.5), TPSA (<=120 A^2), and ionizable acid pKa (3–5) to satisfy Tice Herbicide rules and improve systemic plant translocation (currently ${profile.agro?.mobility_class}).`,
                          "Agro Envelope / Mobility"
                        )
                      }
                      className="px-2 py-0.5 rounded bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/40 text-emerald-200 text-[10px] font-semibold"
                    >
                      Optimize Envelope &rarr;
                    </button>
                  )}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">
              {[
                { label: "Tice Herbicide", ok: profile.agro.tice_herbicide_pass, score: profile.agro.herbicide_score },
                { label: "Tice Fungicide", ok: profile.agro.tice_fungicide_pass, score: profile.agro.fungicide_score },
                { label: "Tice Insecticide", ok: profile.agro.tice_insecticide_pass, score: profile.agro.insecticide_score },
              ].map((t) => (
                <div
                  key={t.label}
                  className={`px-2.5 py-1.5 rounded-lg border flex items-center justify-between gap-1 ${
                    t.ok
                      ? "bg-emerald-500/15 border-emerald-500/40 text-emerald-200"
                      : "bg-slate-900/70 border-slate-800 text-slate-400"
                  }`}
                >
                  <span className="text-[10.5px] font-medium truncate">{t.label}</span>
                  <span className="font-bold tabular-nums">{t.score}/100</span>
                </div>
              ))}
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px]">
              <div
                className="bg-slate-950/60 border border-slate-800 rounded-lg px-2.5 py-1.5"
                title={
                  profile.agro.log_koc_ph5 != null && profile.agro.log_koc_ph75 != null
                    ? `Soil pH 5.0: ${profile.agro.log_koc_ph5} | pH 6.5: ${profile.agro.log_koc} | pH 7.5: ${profile.agro.log_koc_ph75}`
                    : "Estimated Soil log Koc"
                }
              >
                <div className="text-[10px] text-slate-400">Soil Koc &amp; GUS</div>
                <div className="font-semibold text-slate-100 tabular-nums">
                  {profile.agro.log_koc}{" "}
                  <span className="text-[10px] text-slate-400">
                    {profile.agro.gus_score != null ? `(GUS ${profile.agro.gus_score})` : `(${profile.agro.leaching_risk})`}
                  </span>
                </div>
              </div>
              <div className="bg-slate-950/60 border border-slate-800 rounded-lg px-2.5 py-1.5">
                <div className="text-[10px] text-slate-400">Soil DT50 &amp; CLP</div>
                <div
                  className={`font-semibold tabular-nums ${
                    profile.agro.pmt_status && profile.agro.pmt_status !== "Pass"
                      ? "text-amber-200"
                      : "text-slate-100"
                  }`}
                >
                  {profile.agro.soil_dt50_days != null ? `${profile.agro.soil_dt50_days}d` : `BCF ${profile.agro.log_bcf}`}{" "}
                  <span className="text-[10px] text-slate-400">
                    {profile.agro.pmt_status ? `(${profile.agro.pmt_status})` : `(${profile.agro.aquatic_bioaccum_risk})`}
                  </span>
                </div>
              </div>
              <div className="bg-slate-950/60 border border-slate-800 rounded-lg px-2.5 py-1.5">
                <div className="text-[10px] text-slate-400">Mammalian Safety</div>
                <div
                  className={`font-semibold tabular-nums ${
                    profile.agro.mammalian_safety_score == null
                      ? "text-slate-400"
                      : profile.agro.mammalian_safety_score >= 65
                      ? "text-emerald-300"
                      : profile.agro.mammalian_safety_score >= 45
                      ? "text-amber-200"
                      : "text-rose-300"
                  }`}
                >
                  {profile.agro.mammalian_safety_score != null ? `${profile.agro.mammalian_safety_score}/100` : "—"}
                </div>
              </div>
              <div className="bg-slate-950/60 border border-slate-800 rounded-lg px-2.5 py-1.5">
                <div className="text-[10px] text-slate-400">Endocrine (Tox21)</div>
                <div
                  className={`font-semibold ${
                    profile.agro.endocrine_risk_level === "High"
                      ? "text-rose-300"
                      : profile.agro.endocrine_risk_level === "Moderate"
                      ? "text-amber-200"
                      : profile.agro.endocrine_risk_level === "Low"
                      ? "text-emerald-300"
                      : "text-slate-400"
                  }`}
                >
                  {profile.agro.endocrine_risk_level || "Unknown"}
                </div>
              </div>
            </div>
          </div>

          {/* Physicochemical & Solubility Grid */}
          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <h3 className="text-[11px] font-semibold uppercase tracking-wider text-slate-300">
                  Physicochemical &amp; Solubility Profile
                </h3>
                <button
                  type="button"
                  onClick={() => setShowAllDescriptors((v) => !v)}
                  className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-slate-900 hover:bg-slate-800 border border-slate-700 text-[10px] text-cyan-300"
                >
                  {showAllDescriptors ? (
                    <>
                      Compact (6) <ChevronUp className="w-3 h-3" />
                    </>
                  ) : (
                    <>
                      All 12 <ChevronDown className="w-3 h-3" />
                    </>
                  )}
                </button>
              </div>
              <span className="text-[10.5px] text-slate-400">
                {profile.solubility.solubility_class} ·{" "}
                <span className="capitalize text-slate-200">{profile.ionization.ionization_type}</span>
                {profile.ionization.dominant_pka != null ? ` (pKa ${profile.ionization.dominant_pka})` : ""}
              </span>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-xs">
              {(showAllDescriptors
                ? [
                    { label: "MW", val: `${d.mw} g/mol`, term: "mw" },
                    { label: "cLogP", val: `${d.clogp}`, term: "clogp" },
                    { label: "LogD7.4", val: `${d.logd_74}`, term: "logd_74" },
                    { label: "ESOL logS", val: `${profile.solubility.esol_logs} (${profile.solubility.esol_mg_ml} mg/mL)`, term: "esol" },
                    { label: "TPSA", val: `${d.tpsa} Å²`, term: "tpsa" },
                    { label: "SA Score", val: `${d.sa_score} / 10`, term: "sa_score" },
                    { label: "HBD / HBA", val: `${d.hbd} / ${d.hba}`, term: "hbd_hba" },
                    { label: "Rot Bonds", val: `${d.rotb}`, term: "rotb" },
                    { label: "Fsp3", val: `${d.fsp3}`, term: "fsp3" },
                    { label: "Rings (Ar)", val: `${d.rings} (${d.aromatic_rings})`, term: "rings" },
                    { label: "Charge", val: `${d.formal_charge}`, term: "charge" },
                    { label: "QED", val: `${d.qed}`, term: "qed" },
                  ]
                : [
                    { label: "MW", val: `${d.mw} g/mol`, term: "mw" },
                    { label: "cLogP", val: `${d.clogp}`, term: "clogp" },
                    { label: "LogD7.4", val: `${d.logd_74}`, term: "logd_74" },
                    { label: "ESOL logS", val: `${profile.solubility.esol_logs} (${profile.solubility.esol_mg_ml} mg/mL)`, term: "esol" },
                    { label: "TPSA", val: `${d.tpsa} Å²`, term: "tpsa" },
                    { label: "SA Score", val: `${d.sa_score} / 10`, term: "sa_score" },
                  ]
              ).map((m) => (
                <div
                  key={m.label}
                  className="bg-slate-900/70 border border-slate-800 rounded-lg px-2.5 py-1.5"
                >
                  <div className="text-[10px] text-slate-500">
                    <InfoTooltip term={m.term}>{m.label}</InfoTooltip>
                  </div>
                  <div className="font-semibold text-slate-100 tabular-nums truncate" title={m.val}>
                    {m.val}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      ) : (
        <div className="bg-[#0d1424] border border-slate-800 rounded-xl p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-300">
                Physicochemical &amp; MedChem Profile
              </h3>
              <button
                type="button"
                onClick={() => setShowAllDescriptors((v) => !v)}
                className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-slate-900 hover:bg-slate-800 border border-slate-700 text-[10px] text-cyan-300"
              >
                {showAllDescriptors ? (
                  <>
                    Compact (6) <ChevronUp className="w-3 h-3" />
                  </>
                ) : (
                  <>
                    All 12 <ChevronDown className="w-3 h-3" />
                  </>
                )}
              </button>
            </div>
            <div className="flex flex-wrap gap-1 text-[10px]">
              <InfoTooltip term="lipinski">
                <span
                  className={`px-1.5 py-0.5 rounded border font-semibold ${
                    profile.rules.lipinski_pass
                      ? "bg-emerald-500/15 border-emerald-500/40 text-emerald-300"
                      : "bg-rose-500/15 border-rose-500/40 text-rose-300"
                  }`}
                >
                  Ro5 {4 - profile.rules.lipinski_violations}/4
                </span>
              </InfoTooltip>
              <InfoTooltip term="veber">
                <span
                  className={`px-1.5 py-0.5 rounded border font-semibold ${
                    profile.rules.veber_pass
                      ? "bg-emerald-500/15 border-emerald-500/40 text-emerald-300"
                      : "bg-amber-500/15 border-amber-500/40 text-amber-200"
                  }`}
                >
                  Veber
                </span>
              </InfoTooltip>
              <InfoTooltip term="egan">
                <span
                  className={`px-1.5 py-0.5 rounded border font-semibold ${
                    profile.rules.egan_pass
                      ? "bg-emerald-500/15 border-emerald-500/40 text-emerald-300"
                      : "bg-amber-500/15 border-amber-500/40 text-amber-200"
                  }`}
                >
                  Egan
                </span>
              </InfoTooltip>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-xs">
            {(showAllDescriptors
              ? [
                  { label: "MW", val: `${d.mw} g/mol`, term: "mw" },
                  { label: "cLogP", val: `${d.clogp}`, term: "clogp" },
                  { label: "LogD7.4", val: `${d.logd_74}`, term: "logd_74" },
                  { label: "TPSA", val: `${d.tpsa} Å²`, term: "tpsa" },
                  { label: "QED", val: `${d.qed}`, term: "qed" },
                  { label: "SA Score", val: `${d.sa_score} / 10`, term: "sa_score" },
                  { label: "HBD / HBA", val: `${d.hbd} / ${d.hba}`, term: "hbd_hba" },
                  { label: "Rot Bonds", val: `${d.rotb}`, term: "rotb" },
                  { label: "CNS MPO", val: `${d.cns_mpo} / 6`, term: "cns_mpo" },
                  { label: "Fsp3", val: `${d.fsp3}`, term: "fsp3" },
                  { label: "Rings (Ar)", val: `${d.rings} (${d.aromatic_rings})`, term: "rings" },
                  { label: "Charge", val: `${d.formal_charge}`, term: "charge" },
                ]
              : [
                  { label: "MW", val: `${d.mw} g/mol`, term: "mw" },
                  { label: "cLogP", val: `${d.clogp}`, term: "clogp" },
                  { label: "LogD7.4", val: `${d.logd_74}`, term: "logd_74" },
                  { label: "TPSA", val: `${d.tpsa} Å²`, term: "tpsa" },
                  { label: "QED", val: `${d.qed}`, term: "qed" },
                  { label: "SA Score", val: `${d.sa_score} / 10`, term: "sa_score" },
                ]
            ).map((m) => (
              <div
                key={m.label}
                className="bg-slate-900/70 border border-slate-800 rounded-lg px-2.5 py-2"
              >
                <div className="text-[10px] text-slate-500">
                  <InfoTooltip term={m.term}>{m.label}</InfoTooltip>
                </div>
                <div className="font-semibold text-slate-100 tabular-nums">{m.val}</div>
              </div>
            ))}
          </div>

          <div className="bg-slate-900/70 border border-slate-800 rounded-lg p-2.5 space-y-1 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <InfoTooltip term="esol">
                <span className="text-slate-400">ESOL Solubility</span>
              </InfoTooltip>
              <span className="font-semibold text-cyan-300">
                logS {profile.solubility.esol_logs} · {profile.solubility.esol_mg_ml} mg/mL ({profile.solubility.solubility_class})
              </span>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <InfoTooltip term="ionization">
                <span className="text-slate-400">Ionization (pH 7.4)</span>
              </InfoTooltip>
              <span className="text-slate-200 capitalize font-medium">
                {profile.ionization.ionization_type}
                {profile.ionization.dominant_pka != null
                  ? ` (est. pKa ${profile.ionization.dominant_pka})`
                  : ""}
              </span>
            </div>
          </div>
        </div>
      )}

      {/* BOILED-Egg Permeation, Oral Rules & Physiological pH-LogD Explorer */}
      <div className="bg-[#0d1424] border border-slate-800 rounded-xl p-4 space-y-3 text-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <InfoTooltip term="boiled_egg" showIcon>
              <span className="font-semibold uppercase tracking-wider text-slate-200">
                BOILED-Egg Permeation, Oral Rules &amp; Physiological pH-LogD Curve
              </span>
            </InfoTooltip>
            <span
              className={`px-2 py-0.5 rounded border text-[10px] font-semibold ${
                profile.boiled_egg.bbb_in_yolk
                  ? "bg-amber-500/20 border-amber-500/45 text-amber-200"
                  : profile.boiled_egg.hia_in_egg
                  ? "bg-emerald-500/20 border-emerald-500/45 text-emerald-200"
                  : "bg-rose-500/20 border-rose-500/45 text-rose-200"
              }`}
            >
              {profile.boiled_egg.region}
            </span>
          </div>
          <button
            type="button"
            onClick={() => setShowPermeationPanel((v) => !v)}
            className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-slate-900 hover:bg-slate-800 border border-slate-700 text-[10.5px] text-cyan-300"
          >
            {showPermeationPanel ? (
              <>
                Collapse <ChevronUp className="w-3 h-3" />
              </>
            ) : (
              <>
                Expand <ChevronDown className="w-3 h-3" />
              </>
            )}
          </button>
        </div>

        {showPermeationPanel && (
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
            <div className="xl:col-span-5 bg-slate-900/50 border border-slate-800 rounded-xl p-3 space-y-3">
              <BoiledEggChart
                points={[
                  {
                    name: profile.name,
                    tpsa: profile.boiled_egg.tpsa,
                    wlogp: profile.boiled_egg.wlogp,
                    region: profile.boiled_egg.region,
                  },
                ]}
              />
              <div className="flex flex-wrap gap-1.5 text-[10px] pt-1 border-t border-slate-800">
                <InfoTooltip term="lipinski">
                  <span
                    className={`px-2 py-0.5 rounded border font-semibold ${
                      profile.rules.lipinski_pass
                        ? "bg-emerald-500/15 border-emerald-500/40 text-emerald-300"
                        : "bg-rose-500/15 border-rose-500/40 text-rose-300"
                    }`}
                  >
                    Lipinski ({4 - profile.rules.lipinski_violations}/4)
                  </span>
                </InfoTooltip>
                <InfoTooltip term="veber">
                  <span
                    className={`px-2 py-0.5 rounded border font-semibold ${
                      profile.rules.veber_pass
                        ? "bg-emerald-500/15 border-emerald-500/40 text-emerald-300"
                        : "bg-amber-500/15 border-amber-500/40 text-amber-200"
                    }`}
                  >
                    Veber {profile.rules.veber_pass ? "Pass" : "Fail"}
                  </span>
                </InfoTooltip>
                <InfoTooltip term="egan">
                  <span
                    className={`px-2 py-0.5 rounded border font-semibold ${
                      profile.rules.egan_pass
                        ? "bg-emerald-500/15 border-emerald-500/40 text-emerald-300"
                        : "bg-amber-500/15 border-amber-500/40 text-amber-200"
                    }`}
                  >
                    Egan {profile.rules.egan_pass ? "Pass" : "Fail"}
                  </span>
                </InfoTooltip>
                <span className="px-2 py-0.5 rounded bg-slate-900 border border-slate-800 text-slate-300">
                  CNS MPO: <strong className="text-slate-100">{d.cns_mpo}/6</strong>
                </span>
              </div>
            </div>

            <div className="xl:col-span-7">
              <PhLogDCurve
                clogp={d.clogp}
                acidicPka={profile.ionization.acidic_pka}
                basicPka={profile.ionization.basic_pka}
                ionizationType={profile.ionization.ionization_type}
              />
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
