import React, { useEffect, useState } from "react";

export type AudienceMode = "dual" | "plain" | "chemist";

export const GLOBAL_AUDIENCE_KEY = "mollab_global_audience_v1";
const LEGACY_KEYS = [
  "mollab_profiler_audience_v1",
  "mollab_bench_audience_v1",
  "mollab_docking_audience_v1",
  "mollab_qsar_audience_v1",
  "mollab_leadlab_audience_v1",
  "mollab_spectra_audience_v1",
  "mollab_reactions_audience_v1",
  "mollab_physorg_audience_v1",
  "mollab_discovery_audience_v1",
  "mollab_learn_audience_v1",
];

const AUDIENCE_EVENT = "mollab:audience-change";

export function readGlobalAudience(): AudienceMode {
  try {
    const direct = window.localStorage.getItem(GLOBAL_AUDIENCE_KEY);
    if (direct === "dual" || direct === "plain" || direct === "chemist") return direct;
    for (const key of LEGACY_KEYS) {
      const legacy = window.localStorage.getItem(key);
      if (legacy === "dual" || legacy === "plain" || legacy === "chemist") {
        window.localStorage.setItem(GLOBAL_AUDIENCE_KEY, legacy);
        return legacy;
      }
    }
  } catch {
    // ignore storage errors
  }
  return "dual";
}

export function setGlobalAudience(mode: AudienceMode): void {
  try {
    window.localStorage.setItem(GLOBAL_AUDIENCE_KEY, mode);
  } catch {
    // ignore storage errors
  }
  try {
    window.dispatchEvent(new CustomEvent<AudienceMode>(AUDIENCE_EVENT, { detail: mode }));
  } catch {
    // ignore
  }
}

export function useAudienceMode(): [AudienceMode, (mode: AudienceMode) => void] {
  const [audience, setAudienceState] = useState<AudienceMode>(() => readGlobalAudience());

  useEffect(() => {
    const onCustom = (evt: Event) => {
      const next = (evt as CustomEvent<AudienceMode>).detail;
      if (next === "dual" || next === "plain" || next === "chemist") {
        setAudienceState(next);
      }
    };
    const onStorage = (evt: StorageEvent) => {
      if (evt.key === GLOBAL_AUDIENCE_KEY && evt.newValue) {
        if (evt.newValue === "dual" || evt.newValue === "plain" || evt.newValue === "chemist") {
          setAudienceState(evt.newValue);
        }
      }
    };
    window.addEventListener(AUDIENCE_EVENT, onCustom);
    window.addEventListener("storage", onStorage);
    return () => {
      window.removeEventListener(AUDIENCE_EVENT, onCustom);
      window.removeEventListener("storage", onStorage);
    };
  }, []);

  return [audience, setGlobalAudience];
}

export const AudienceModeToggle: React.FC<{
  value?: AudienceMode;
  onChange?: (mode: AudienceMode) => void;
  ariaLabel?: string;
}> = ({ value, onChange, ariaLabel = "Explanation mode" }) => {
  const [globalVal, setGlobalVal] = useAudienceMode();
  const active = value ?? globalVal;
  const handleChange = onChange ?? setGlobalVal;

  return (
    <div
      className="inline-flex items-center bg-slate-950 border border-slate-800 rounded-lg p-0.5 text-[10.5px] shrink-0"
      role="group"
      aria-label={ariaLabel}
      title="Synced across all MolLab workbenches"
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
          onClick={() => handleChange(m.id)}
          className={`px-2 py-0.5 rounded font-semibold transition-colors whitespace-nowrap ${
            active === m.id
              ? "bg-emerald-500/20 text-emerald-200 border border-emerald-500/40"
              : "text-slate-400 hover:text-slate-200 border border-transparent"
          }`}
        >
          {m.label}
        </button>
      ))}
    </div>
  );
};
