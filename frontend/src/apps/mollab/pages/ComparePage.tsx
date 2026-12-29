import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Activity, AlertTriangle, Box, Brain, Download, GitCompare, Layers, Play, Sparkles, Upload } from "lucide-react";
import { DOMAIN_PROFILES, IS_STANDALONE, mollabApi } from "../api";
import { PageTabBar } from "../../../core/components/AlphaTabs";
import { CompareParetoPanel } from "./compare/CompareParetoPanel";
import { RGroupSarMatrixPanel } from "./compare/RGroupSarMatrixPanel";
import { AudienceModeToggle } from "../useAudienceMode";
import { InfoTooltip } from "../components/InfoTooltip";
import { formatElapsed, useElapsedSeconds } from "../useElapsedSeconds";
import { WorkbenchDecisionStrip } from "../components/WorkbenchDecisionStrip";
import type {
  CalibratedTriageResponse,
  CompareResponse,
  CompareRow,
  DmtaStatus,
  DomainProfileId,
  EnumerationPresetsResponse,
  ProjectRecord,
  QsarModelSummary,
  WorkingSetItem,
} from "../types";
import { SafeSvg } from "../components/SafeSvg";

type MetricKey =
  | "clogp"
  | "mw"
  | "tpsa"
  | "qed"
  | "sa_score"
  | "cns_mpo"
  | "esol_logs"
  | "herg_prob"
  | "dili_prob"
  | "hia_prob"
  | "bbb_prob"
  | "pbpk_bioavail_pct"
  | "herbicide_score"
  | "mammalian_safety_score"
  | "endocrine_risk_score"
  | "bee_tox_prob"
  | "min_aquatic_mg_l"
  | "log_koc"
  | "log_bcf"
  | "qsar_pred"
  | "measured_pchembl";

const PARETO_METRICS: { key: MetricKey; label: string; higherIsBetter: boolean }[] = [
  { key: "measured_pchembl", label: "Measured pChEMBL / pIC50", higherIsBetter: true },
  { key: "qsar_pred", label: "Saved QSAR Prediction", higherIsBetter: true },
  { key: "herbicide_score", label: "Herbicide / Agro Score", higherIsBetter: true },
  { key: "mammalian_safety_score", label: "Mammalian Safety Score", higherIsBetter: true },
  { key: "bee_tox_prob", label: "Honeybee Toxicity Prob (ApisTox)", higherIsBetter: false },
  { key: "min_aquatic_mg_l", label: "EPA ECOTOX Min Aquatic LC50/EC50 (mg/L)", higherIsBetter: true },
  { key: "endocrine_risk_score", label: "Endocrine Disruption (Tox21)", higherIsBetter: false },
  { key: "log_koc", label: "Soil Sorption log Koc", higherIsBetter: false },
  { key: "log_bcf", label: "Bioaccum log BCF", higherIsBetter: false },
  { key: "qed", label: "QED Drug-likeness", higherIsBetter: true },
  { key: "pbpk_bioavail_pct", label: "PBPK Oral F%", higherIsBetter: true },
  { key: "herg_prob", label: "hERG Cardiotox Risk", higherIsBetter: false },
  { key: "dili_prob", label: "DILI Hepatotox Risk", higherIsBetter: false },
  { key: "clogp", label: "cLogP", higherIsBetter: false },
  { key: "tpsa", label: "TPSA (Å²)", higherIsBetter: false },
  { key: "mw", label: "Molecular Weight", higherIsBetter: false },
  { key: "hia_prob", label: "HIA Prob", higherIsBetter: true },
  { key: "bbb_prob", label: "BBB Prob", higherIsBetter: true },
  { key: "cns_mpo", label: "CNS MPO", higherIsBetter: true },
  { key: "sa_score", label: "SA Score", higherIsBetter: false },
];

function getRowMetric(r: CompareRow, key: MetricKey, domainProfile: DomainProfileId): number | null {
  if (key === "herbicide_score") {
    if (!r.agro) return null;
    if (domainProfile === "agro_fungicide") return r.agro.fungicide_score;
    if (domainProfile === "agro_insecticide") return r.agro.insecticide_score;
    return r.agro.herbicide_score;
  }
  if (key === "mammalian_safety_score") return r.agro?.mammalian_safety_score ?? null;
  if (key === "endocrine_risk_score") return r.agro?.endocrine_risk_score ?? null;
  if (key === "bee_tox_prob") return r.bee_tox_prob ?? null;
  if (key === "min_aquatic_mg_l") return r.min_aquatic_mg_l ?? null;
  if (key === "log_koc") return r.agro?.log_koc ?? null;
  if (key === "log_bcf") return r.agro?.log_bcf ?? null;
  const val = r[key];
  return typeof val === "number" ? val : null;
}

interface Props {
  initialCompounds: { name: string; smiles: string }[];
  workingSet?: WorkingSetItem[];
  onUpdateWorkingSetMeta?: (
    smiles: string,
    patch: { dmtaStatus?: DmtaStatus | ""; dmtaNote?: string }
  ) => void;
  domainProfile?: DomainProfileId;
  projects: ProjectRecord[];
  activeProjectId?: number | "";
  requestedLens?: { lens: "matrix" | "pareto" | "mmp" | "rgroup" | "all"; seq: number } | null;
  onUpdateSeeds: (items: { name: string; smiles: string }[]) => void;
  onOpenProfiler: (smiles: string, name: string) => void;
  onOpenPbpkOverlay: (compounds: { name: string; smiles: string }[]) => void;
  onBatchDock?: (items: { name: string; smiles: string }[]) => void;
  onTrainQsar?: (csv: string, name: string) => void;
}

export const ComparePage: React.FC<Props> = ({
  initialCompounds,
  workingSet = [],
  onUpdateWorkingSetMeta,
  domainProfile = "agro_herbicide",
  projects,
  activeProjectId = "",
  requestedLens = null,
  onUpdateSeeds,
  onOpenProfiler,
  onOpenPbpkOverlay,
  onBatchDock,
  onTrainQsar,
}) => {
  const [batchText, setBatchText] = useState(() =>
    initialCompounds.map((c) => `${c.name},${c.smiles}`).join("\n")
  );
  const [referenceIdx, setReferenceIdx] = useState(0);
  const [includeAdmet, setIncludeAdmet] = useState(true);
  const [includePbpk, setIncludePbpk] = useState(true);
  const [doseMg, setDoseMg] = useState(100);
  const [qsarModels, setQsarModels] = useState<QsarModelSummary[]>([]);
  const [selectedQsarId, setSelectedQsarId] = useState<number | "">("");
  const [compareLens, setCompareLens] = useState<"matrix" | "pareto" | "mmp" | "rgroup" | "all">(
    requestedLens?.lens ?? "matrix"
  );
  useEffect(() => {
    if (requestedLens?.lens) setCompareLens(requestedLens.lens);
  }, [requestedLens]);
  const [selectedProjectId, setSelectedProjectId] = useState<string>(
    activeProjectId ? String(activeProjectId) : ""
  );

  const [data, setData] = useState<CompareResponse | null>(null);
  const [selectedIndices, setSelectedIndices] = useState<number[]>([]);
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const [triageData, setTriageData] = useState<CalibratedTriageResponse | null>(null);
  const [triageLoading, setTriageLoading] = useState(false);
  const [triageObjective, setTriageObjective] = useState(
    () =>
      DOMAIN_PROFILES.find((d) => d.id === domainProfile)?.defaultObjective ??
      "Balanced oral small-molecule lead with clean hERG/DILI safety and good oral F%"
  );

  const fileInputRef = useRef<HTMLInputElement>(null);
  const [showEnum, setShowEnum] = useState(false);
  const [presets, setPresets] = useState<EnumerationPresetsResponse | null>(null);
  const [coreSmiles, setCoreSmiles] = useState("O=C(Nc1ccc([*:1])cc1)c1ccccc1");
  const [selectedR1, setSelectedR1] = useState<string[]>([
    "[*:1][H]",
    "[*:1]C",
    "[*:1]F",
    "[*:1]C(F)(F)F",
    "[*:1]O",
    "[*:1]OC",
    "[*:1]C#N",
    "[*:1]C(=O)N",
  ]);
  const [selectedR2, setSelectedR2] = useState<string[]>(["[*:1][H]", "[*:1]F", "[*:1]C", "[*:1]OC"]);
  const hasDualVector = coreSmiles.includes("[*:2]");
  const [enumLoading, setEnumLoading] = useState(false);
  const [enumErr, setEnumErr] = useState<string | null>(null);
  const screenElapsed = useElapsedSeconds(loading);
  const triageElapsed = useElapsedSeconds(triageLoading);
  const enumElapsed = useElapsedSeconds(enumLoading);

  const [paretoX, setParetoX] = useState<MetricKey>(
    domainProfile.startsWith("agro_") ? "log_bcf" : "herg_prob"
  );
  const [paretoY, setParetoY] = useState<MetricKey>(
    domainProfile.startsWith("agro_") ? "herbicide_score" : "pbpk_bioavail_pct"
  );
  const runSeqRef = useRef(0);
  const isAgroMode = domainProfile.startsWith("agro_");

  const parseLines = (raw: string) => {
    const rawLines = raw
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    let defaultUnit: string | undefined;
    let startIdx = 0;
    if (rawLines.length > 0 && /smiles/i.test(rawLines[0]) && rawLines[0].includes(",")) {
      const hdrCols = rawLines[0].split(",").map((h) => h.trim().toLowerCase());
      if (hdrCols.some((h) => h.includes("nm"))) defaultUnit = "nM";
      else if (hdrCols.some((h) => h.includes("um") || h.includes("µm"))) defaultUnit = "uM";
      else if (hdrCols.some((h) => h.includes("pchembl") || h.includes("pic50") || h.includes("pki") || h.includes("pec50"))) {
        defaultUnit = "pChEMBL";
      }
      startIdx = 1;
    }
    return rawLines
      .slice(startIdx, startIdx + 50)
      .map((line, i) => {
        const parts = line.split(",").map((p) => p.trim());
        if (parts.length >= 3) {
          const maybeNum = Number(parts[parts.length - 1]);
          if (Number.isFinite(maybeNum) && parts[parts.length - 1] !== "") {
            const val = maybeNum;
            const unit = defaultUnit ?? (val > 15 ? "nM" : "pChEMBL");
            const smi = parts[parts.length - 2];
            const name = parts.slice(0, -2).join(", ").trim() || `Analog ${i + 1}`;
            return { name, smiles: smi, measured_value: val, measured_unit: unit };
          }
        }
        const comma = line.lastIndexOf(",");
        if (comma > 0) {
          return {
            name: line.slice(0, comma).trim(),
            smiles: line.slice(comma + 1).trim(),
          };
        }
        return { name: `Analog ${i + 1}`, smiles: line };
      });
  };

  useEffect(() => {
    setBatchText(initialCompounds.map((c) => `${c.name},${c.smiles}`).join("\n"));
  }, [initialCompounds]);

  useEffect(() => {
    if (activeProjectId) {
      setSelectedProjectId(String(activeProjectId));
    }
  }, [activeProjectId]);

  useEffect(() => {
    const match = DOMAIN_PROFILES.find((d) => d.id === domainProfile);
    if (match) {
      setTriageObjective((prev) => {
        const isDefault = DOMAIN_PROFILES.some((d) => d.defaultObjective === prev);
        return isDefault ? match.defaultObjective : prev;
      });
    }
    if (domainProfile.startsWith("agro_")) {
      setParetoX((prev) => (prev === "herg_prob" ? "log_bcf" : prev));
      setParetoY((prev) => (prev === "pbpk_bioavail_pct" ? "herbicide_score" : prev));
    } else {
      setParetoX((prev) => (prev === "log_bcf" ? "herg_prob" : prev));
      setParetoY((prev) => (prev === "herbicide_score" ? "pbpk_bioavail_pct" : prev));
    }
  }, [domainProfile]);

  const runScreen = useCallback(
    async (refOverride?: number) => {
      const list = parseLines(batchText);
      if (list.length === 0) {
        setErr("Paste one SMILES or Name,SMILES per line.");
        return;
      }
      const seq = ++runSeqRef.current;
      onUpdateSeeds(list);
      setLoading(true);
      setErr(null);
      try {
        const res = await mollabApi.compare({
          compounds: list,
          reference_index: refOverride ?? referenceIdx,
          include_admet: includeAdmet,
          include_pbpk: includePbpk,
          dose_mg: doseMg,
          route: "oral",
          domain_profile: domainProfile,
          qsar_model_id: selectedQsarId === "" ? null : Number(selectedQsarId),
        });
        if (seq !== runSeqRef.current) return;
        setData(res);
        setSelectedIndices(res.rows.slice(0, 5).map((r) => r.index));
        const refRow = res.rows.find((r) => r.canonical_smiles === res.reference_smiles);
        if (refRow) setReferenceIdx(refRow.index);
      } catch (e) {
        if (seq === runSeqRef.current) {
          setErr(e instanceof Error ? e.message : "Analog screening failed");
        }
      } finally {
        if (seq === runSeqRef.current) {
          setLoading(false);
        }
      }
    },
    [batchText, referenceIdx, includeAdmet, includePbpk, doseMg, domainProfile, selectedQsarId, onUpdateSeeds]
  );

  useEffect(() => {
    mollabApi
      .listQsarModels()
      .then(setQsarModels)
      .catch(() => {
        // non-fatal
      });
  }, []);

  useEffect(() => {
    if (!data && initialCompounds.length > 0) {
      void runScreen(0);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    mollabApi
      .getEnumerationPresets()
      .then(setPresets)
      .catch(() => {
        // non-fatal
      });
  }, []);

  const handleToggleR1 = (rSmiles: string) => {
    setSelectedR1((prev) =>
      prev.includes(rSmiles) ? prev.filter((x) => x !== rSmiles) : [...prev, rSmiles]
    );
  };

  const handleToggleR2 = (rSmiles: string) => {
    setSelectedR2((prev) =>
      prev.includes(rSmiles) ? prev.filter((x) => x !== rSmiles) : [...prev, rSmiles]
    );
  };

  const handleEnumerateAndScreen = async () => {
    if (selectedR1.length === 0) {
      setEnumErr("Select at least one R-group substituent.");
      return;
    }
    if (hasDualVector && selectedR2.length === 0) {
      setEnumErr("Select at least one R2 substituent for dual-vector enumeration.");
      return;
    }
    setEnumLoading(true);
    setEnumErr(null);
    let enumeratedList: { name: string; smiles: string }[] = [];
    try {
      const res = await mollabApi.enumerateRGroups({
        core_smiles: coreSmiles.trim(),
        r1_groups: selectedR1,
        r2_groups: hasDualVector ? selectedR2 : undefined,
        max_compounds: 48,
      });
      enumeratedList = res.compounds.map((c) => ({ name: c.name, smiles: c.smiles }));
      const text = enumeratedList.map((c) => `${c.name},${c.smiles}`).join("\n");
      setBatchText(text);
      onUpdateSeeds(enumeratedList);
      setReferenceIdx(0);
      setShowEnum(false);
    } catch (e) {
      setEnumErr(e instanceof Error ? e.message : "Enumeration failed");
      setEnumLoading(false);
      return;
    } finally {
      setEnumLoading(false);
    }

    const seq = ++runSeqRef.current;
    setLoading(true);
    setErr(null);
    try {
      const cmpRes = await mollabApi.compare({
        compounds: enumeratedList,
        reference_index: 0,
        include_admet: includeAdmet,
        include_pbpk: includePbpk,
        dose_mg: doseMg,
        route: "oral",
        domain_profile: domainProfile,
      });
      if (seq !== runSeqRef.current) return;
      setData(cmpRes);
      setSelectedIndices(cmpRes.rows.slice(0, 5).map((r) => r.index));
    } catch (e) {
      if (seq === runSeqRef.current) {
        setErr(e instanceof Error ? e.message : "Analog screening failed");
      }
    } finally {
      if (seq === runSeqRef.current) {
        setLoading(false);
      }
    }
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    const parsed: string[] = [];
    if (file.name.toLowerCase().endsWith(".sdf") || text.includes("$$$$")) {
      const records = text.split("$$$$").map((r) => r.trim()).filter(Boolean);
      for (const rec of records) {
        const lines = rec.split(/\r?\n/);
        const name = lines[0]?.trim() || `SDF_${parsed.length + 1}`;
        const smiMatch = rec.match(/>\s*<.*SMILES.*>\s*\r?\n([^\r\n]+)/i);
        if (smiMatch && smiMatch[1]) {
          parsed.push(`${name},${smiMatch[1].trim()}`);
        }
      }
    } else {
      const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
      if (lines.length > 0 && /smiles/i.test(lines[0]) && lines[0].includes(",")) {
        const hdr = lines[0].split(",").map((h) => h.trim().toLowerCase());
        const smiIdx = hdr.findIndex((h) => h.includes("smiles"));
        const nameIdx = hdr.findIndex((h) => h === "name" || h.includes("compound") || h.includes("id"));
        const actIdx = hdr.findIndex((h) =>
          ["ic50_nm", "ki_nm", "ec50_nm", "pic50", "pchembl", "activity", "value"].some((k) => h.includes(k))
        );
        if (smiIdx >= 0) {
          for (const line of lines.slice(1)) {
            const cols = line.split(",").map((c) => c.trim());
            const smi = cols[smiIdx];
            if (!smi) continue;
            const nm = nameIdx >= 0 && cols[nameIdx] ? cols[nameIdx] : `CSV_${parsed.length + 1}`;
            const act = actIdx >= 0 && cols[actIdx] !== "" ? cols[actIdx] : "";
            parsed.push(act ? `${nm},${smi},${act}` : `${nm},${smi}`);
          }
        }
      }
      if (parsed.length === 0) {
        for (const line of lines) {
          if (line.toLowerCase().startsWith("name,smiles") || line.toLowerCase().startsWith("smiles")) {
            continue;
          }
          parsed.push(line);
        }
      }
    }
    if (parsed.length > 0) {
      setBatchText((prev) => {
        const prevLines = prev
          .split(/\r?\n/)
          .map((l) => l.trim())
          .filter(Boolean);
        return [...prevLines, ...parsed].slice(0, 50).join("\n");
      });
    } else {
      setErr("Could not find SMILES entries inside uploaded file (CSV lines or SDF <SMILES> tags).");
    }
    e.target.value = "";
  };

  const orderedParetoMetrics = useMemo(() => {
    const agroKeys: MetricKey[] = [
      "qsar_pred",
      "herbicide_score",
      "mammalian_safety_score",
      "bee_tox_prob",
      "min_aquatic_mg_l",
      "endocrine_risk_score",
      "log_koc",
      "log_bcf",
    ];
    const pharmaKeys: MetricKey[] = [
      "qsar_pred",
      "qed",
      "pbpk_bioavail_pct",
      "herg_prob",
      "dili_prob",
      "cns_mpo",
      "bbb_prob",
      "hia_prob",
      "sa_score",
      "clogp",
      "tpsa",
      "mw",
    ];
    const priority = isAgroMode ? agroKeys : pharmaKeys;
    return [...PARETO_METRICS].sort((a, b) => {
      const ia = priority.indexOf(a.key);
      const ib = priority.indexOf(b.key);
      if (ia >= 0 && ib >= 0) return ia - ib;
      if (ia >= 0) return -1;
      if (ib >= 0) return 1;
      return 0;
    });
  }, [isAgroMode]);

  const paretoPoints = useMemo(() => {
    if (!data || data.rows.length === 0) return [];
    const xMeta = orderedParetoMetrics.find((m) => m.key === paretoX) ?? orderedParetoMetrics[0];
    const yMeta = orderedParetoMetrics.find((m) => m.key === paretoY) ?? orderedParetoMetrics[1];
    const pts = data.rows
      .map((r) => {
        const xVal = getRowMetric(r, paretoX, domainProfile);
        const yVal = getRowMetric(r, paretoY, domainProfile);
        if (xVal == null || yVal == null) return null;
        return {
          row: r,
          name: r.name,
          x: xVal,
          y: yVal,
          isPareto: false,
        };
      })
      .filter((p): p is NonNullable<typeof p> => p !== null);

    for (let i = 0; i < pts.length; i++) {
      let dominated = false;
      for (let j = 0; j < pts.length; j++) {
        if (i === j) continue;
        const xBetterOrEq = xMeta.higherIsBetter ? pts[j].x >= pts[i].x : pts[j].x <= pts[i].x;
        const yBetterOrEq = yMeta.higherIsBetter ? pts[j].y >= pts[i].y : pts[j].y <= pts[i].y;
        const strictlyBetter =
          (xMeta.higherIsBetter ? pts[j].x > pts[i].x : pts[j].x < pts[i].x) ||
          (yMeta.higherIsBetter ? pts[j].y > pts[i].y : pts[j].y < pts[i].y);
        if (xBetterOrEq && yBetterOrEq && strictlyBetter) {
          dominated = true;
          break;
        }
      }
      pts[i].isPareto = !dominated;
    }
    return pts;
  }, [data, paretoX, paretoY, domainProfile]);

  const handleLoadProject = async (pidStr: string) => {
    setSelectedProjectId(pidStr);
    if (!pidStr) return;
    try {
      const cmpds = await mollabApi.listCompounds(Number(pidStr));
      if (cmpds.length > 0) {
        const items = cmpds.slice(0, 50).map((c) => ({ name: c.name, smiles: c.canonical_smiles }));
        onUpdateSeeds(items);
        setBatchText(items.map((c) => `${c.name},${c.smiles}`).join("\n"));
      }
    } catch {
      // non-fatal
    }
  };

  const toggleSelect = (idx: number) => {
    setSelectedIndices((prev) =>
      prev.includes(idx) ? prev.filter((x) => x !== idx) : [...prev, idx]
    );
  };

  const handleRunCalibratedTriage = async (force = false) => {
    const list = parseLines(batchText);
    if (list.length === 0) {
      setErr("Add at least one compound to run calibrated triage.");
      return;
    }
    setTriageLoading(true);
    setErr(null);
    try {
      const res = await mollabApi.runCalibratedTriage({
        compounds: list,
        objective: triageObjective.trim(),
        reference_smiles: data?.reference_smiles || list[0].smiles,
        force,
      });
      setTriageData(res);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Calibrated triage failed");
    } finally {
      setTriageLoading(false);
    }
  };

  const triageBySmiles = useMemo(() => {
    const map = new Map<string, CalibratedTriageResponse["items"][number]>();
    for (const it of triageData?.items ?? []) {
      map.set(it.canonical_smiles, it);
    }
    return map;
  }, [triageData]);

  const handleDownloadCsv = () => {
    if (!data || data.rows.length === 0) return;
    const headers = [
      "Name",
      "Canonical_SMILES",
      "Tanimoto_to_Ref",
      "MW",
      "cLogP",
      "LogD74",
      "TPSA",
      "QED",
      "SA_Score",
      "CNS_MPO",
      "ESOL_LogS",
      "BOILED_Egg",
      "HIA_Prob",
      "BBB_Prob",
      "hERG_Prob",
      "AMES_Prob",
      "DILI_Prob",
      "PPBR_Pct",
      "PBPK_Cmax_ng_mL",
      "PBPK_t1_2_hr",
      "PBPK_F_pct",
      "Bee_Risk",
      "EU_Reg_Flag",
      "EPA_Aquatic_Risk",
      "Min_Aquatic_mg_L",
      "DTXSID",
      "Measured_Value",
      "Measured_Unit",
      "Measured_pChEMBL",
    ];
    const lines = [headers.join(",")];
    for (const r of data.rows) {
      lines.push(
        [
          `"${r.name.replace(/"/g, '""')}"`,
          `"${r.canonical_smiles}"`,
          r.similarity_to_ref,
          r.mw,
          r.clogp,
          r.logd_74,
          r.tpsa,
          r.qed,
          r.sa_score,
          r.cns_mpo,
          r.esol_logs,
          `"${r.boiled_egg.region}"`,
          r.hia_prob ?? "",
          r.bbb_prob ?? "",
          r.herg_prob ?? "",
          r.ames_prob ?? "",
          r.dili_prob ?? "",
          r.ppbr_pct ?? "",
          r.pbpk_cmax_ng_ml ?? "",
          r.pbpk_half_life_hr ?? "",
          r.pbpk_bioavail_pct ?? "",
          `"${(r.bee_tox_risk ?? "").replace(/"/g, '""')}"`,
          `"${(r.regulatory_flag ?? "").replace(/"/g, '""')}"`,
          `"${(r.aquatic_ecotox_level ?? "").replace(/"/g, '""')}"`,
          r.min_aquatic_mg_l ?? "",
          `"${(r.dtxsid ?? "").replace(/"/g, '""')}"`,
          r.measured_value ?? "",
          `"${(r.measured_unit ?? "").replace(/"/g, '""')}"`,
          r.measured_pchembl ?? "",
        ].join(",")
      );
    }
    const blob = new Blob([lines.join("\n")], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "mollab_analog_screen.csv";
    a.click();
    URL.revokeObjectURL(url);
  };

  const fmtDelta = (v?: number | null) => {
    if (v == null || v === 0) return "";
    return v > 0 ? `+${v}` : `${v}`;
  };

  return (
    <div className="space-y-5">
      {/* Batch Input & Controls */}
      <div className="bg-[#0d1424] border border-slate-800 rounded-xl p-4 space-y-3 text-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <GitCompare className="w-4 h-4 text-emerald-400" />
            <div>
              <h2 className="text-sm font-semibold text-slate-100">
                Side-by-Side Analog Matrix &amp; Batch Screener
              </h2>
              <p className="text-[11px] text-slate-400">
                Compare up to 50 analogs against a parent reference with RDKit deltas, GPU ADMET-AI, BOILED-Egg, and PBPK exposure
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setShowEnum((v) => !v)}
              className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border font-semibold ${
                showEnum
                  ? "bg-violet-500/20 border-violet-500/50 text-violet-200"
                  : "bg-slate-900 hover:bg-slate-800 border-slate-700 text-violet-300"
              }`}
            >
              <Sparkles className="w-3.5 h-3.5" />
              R-Group Enumerator
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept=".csv,.smi,.txt,.sdf"
              onChange={(e) => void handleFileUpload(e)}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200"
            >
              <Upload className="w-3.5 h-3.5" />
              Import CSV/SDF
            </button>
            {projects.length > 0 && (
              <select
                value={selectedProjectId}
                onChange={(e) => void handleLoadProject(e.target.value)}
                className="px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-slate-200"
              >
                <option value="">Load Saved Project...</option>
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} ({p.compound_count})
                  </option>
                ))}
              </select>
            )}
            {data && data.rows.length > 0 && (
              <>
                <button
                  type="button"
                  onClick={handleDownloadCsv}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200"
                >
                  <Download className="w-3.5 h-3.5" />
                  CSV
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      await mollabApi.downloadSdf(
                        data.rows.map((r) => ({ name: r.name, smiles: r.canonical_smiles }))
                      );
                    } catch (e) {
                      setErr(e instanceof Error ? e.message : "SDF export failed");
                    }
                  }}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-cyan-200"
                >
                  <Download className="w-3.5 h-3.5" />
                  3D SDF
                </button>
              </>
            )}
          </div>
        </div>

        {showEnum && (
          <div className="bg-slate-900/80 border border-violet-500/35 rounded-xl p-3.5 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <InfoTooltip term="r_group_enum" showIcon>
                <span className="font-semibold text-violet-200">
                  Combinatorial R-Group Enumerator ([*:1] Scaffold → GPU Screen)
                </span>
              </InfoTooltip>
              {presets && (
                <div className="flex flex-wrap gap-1">
                  {presets.templates.map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => setCoreSmiles(t.core_smiles)}
                      title={t.description}
                      className={`px-2 py-0.5 rounded border text-[10px] ${
                        coreSmiles === t.core_smiles
                          ? "bg-violet-500/25 border-violet-400 text-violet-100"
                          : "bg-slate-950 border-slate-700 text-slate-300"
                      }`}
                    >
                      {t.name}
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="flex flex-wrap gap-2">
              <input
                type="text"
                value={coreSmiles}
                onChange={(e) => setCoreSmiles(e.target.value)}
                placeholder="Core SMILES containing [*:1] attachment point"
                className="flex-1 min-w-[260px] px-3 py-1.5 rounded-lg bg-slate-950 border border-slate-700 font-mono text-emerald-200"
              />
              <button
                type="button"
                disabled={enumLoading}
                onClick={() => void handleEnumerateAndScreen()}
                className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-violet-500 hover:bg-violet-400 text-slate-950 font-semibold disabled:opacity-50"
              >
                <Sparkles className="w-3.5 h-3.5" />
                {enumLoading
                  ? `Enumerating... (${formatElapsed(enumElapsed)})`
                  : `Enumerate & Screen (${hasDualVector ? Math.min(48, selectedR1.length * selectedR2.length) : selectedR1.length})`}
              </button>
            </div>

            {presets && (
              <div className="space-y-2">
                <div>
                  <div className="text-[10px] text-slate-400 mb-1 font-semibold">
                    {hasDualVector ? "R1 Substituents ([*:1])" : "Substituents ([*:1])"}
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {presets.r_groups.map((rg) => {
                      const active = selectedR1.includes(rg.smiles);
                      return (
                        <button
                          key={`r1-${rg.smiles}`}
                          type="button"
                          onClick={() => handleToggleR1(rg.smiles)}
                          className={`px-2 py-0.5 rounded border text-[10px] font-mono ${
                            active
                              ? "bg-emerald-500/20 border-emerald-400 text-emerald-200"
                              : "bg-slate-950 border-slate-800 text-slate-400"
                          }`}
                        >
                          {rg.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {hasDualVector && (
                  <div>
                    <div className="text-[10px] text-cyan-300 mb-1 font-semibold">
                      R2 Substituents ([*:2]) — Dual-Vector Matrix
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {presets.r_groups.map((rg) => {
                        const active = selectedR2.includes(rg.smiles);
                        return (
                          <button
                            key={`r2-${rg.smiles}`}
                            type="button"
                            onClick={() => handleToggleR2(rg.smiles)}
                            className={`px-2 py-0.5 rounded border text-[10px] font-mono ${
                              active
                                ? "bg-cyan-500/20 border-cyan-400 text-cyan-200"
                                : "bg-slate-950 border-slate-800 text-slate-400"
                            }`}
                          >
                            {rg.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            )}

            {enumErr && <div className="text-rose-300 text-[11px]">{enumErr}</div>}
          </div>
        )}

        <textarea
          rows={4}
          value={batchText}
          onChange={(e) => setBatchText(e.target.value)}
          placeholder={"One Name,SMILES[,IC50_nM or pChEMBL] per line, e.g.\nCaffeine,CN1C=NC2=C1C(=O)N(C(=O)N2C)C\nBenzamide_Me,Cc1ccc(NC(=O)c2ccccc2)cc1,45.2"}
          className="w-full px-3 py-2 rounded-lg bg-slate-900 border border-slate-700 font-mono text-emerald-200 placeholder:text-slate-500"
        />
        <div className="text-[10.5px] text-slate-400">
          Accepts bare <span className="font-mono text-slate-300">SMILES</span>, <span className="font-mono text-slate-300">Name,SMILES</span>, or <span className="font-mono text-slate-300">Name,SMILES,IC50_nM / pChEMBL</span> (values &gt; 15 auto-convert from nM to pChEMBL).
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-3">
            <label className="inline-flex items-center gap-1.5 text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={includeAdmet}
                onChange={(e) => setIncludeAdmet(e.target.checked)}
                className="rounded border-slate-700 bg-slate-950"
              />
              <span>GPU ADMET-AI</span>
            </label>
            <label className="inline-flex items-center gap-1.5 text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={includePbpk}
                onChange={(e) => setIncludePbpk(e.target.checked)}
                className="rounded border-slate-700 bg-slate-950"
              />
              <span>PBPK (Oral mg):</span>
            </label>
            <input
              type="number"
              min={1}
              max={5000}
              disabled={!includePbpk}
              value={doseMg}
              onChange={(e) => setDoseMg(Number(e.target.value))}
              className="w-20 px-2 py-1 rounded bg-slate-900 border border-slate-700 text-slate-100 disabled:opacity-50"
            />
            {qsarModels.length > 0 && (
              <select
                value={selectedQsarId}
                onChange={(e) => setSelectedQsarId(e.target.value ? Number(e.target.value) : "")}
                className="px-2.5 py-1 rounded bg-slate-900 border border-violet-500/40 text-violet-200 max-w-[240px]"
              >
                <option value="">No Saved QSAR Overlay</option>
                {qsarModels.map((m) => (
                  <option key={m.id} value={m.id}>
                    QSAR: {m.name}
                    {m.target_units ? ` (${m.target_units})` : ""}
                  </option>
                ))}
              </select>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {data && selectedIndices.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  const chosen = data.rows
                    .filter((r) => selectedIndices.includes(r.index))
                    .slice(0, 5)
                    .map((r) => ({ name: r.name, smiles: r.canonical_smiles }));
                  if (chosen.length > 0) onOpenPbpkOverlay(chosen);
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-500/45 text-cyan-200 font-semibold whitespace-nowrap"
              >
                <Layers className="w-3.5 h-3.5 shrink-0" />
                Overlay {Math.min(5, selectedIndices.length)} in PBPK
              </button>
            )}
            {data && data.rows.length > 0 && onBatchDock && (
              <button
                type="button"
                onClick={() => {
                  const targetRows =
                    selectedIndices.length > 0
                      ? data.rows.filter((r) => selectedIndices.includes(r.index))
                      : data.rows;
                  onBatchDock(targetRows.slice(0, 20).map((r) => ({ name: r.name, smiles: r.canonical_smiles })));
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-indigo-500/20 hover:bg-indigo-500/30 border border-indigo-500/45 text-indigo-200 font-semibold whitespace-nowrap"
                title="Send selected analogs (or all screened rows) to Batch Docking"
              >
                <Box className="w-3.5 h-3.5 shrink-0" />
                Batch Dock
              </button>
            )}
            {!IS_STANDALONE && data && data.rows.some((r) => r.measured_pchembl != null) && onTrainQsar && (
              <button
                type="button"
                onClick={() => {
                  const labeled = data.rows.filter((r) => r.measured_pchembl != null);
                  const csv = labeled
                    .map((r) => `${r.canonical_smiles}, ${r.measured_pchembl}, ${r.name}`)
                    .join("\n");
                  onTrainQsar(csv, `${data.reference_name || "Compare Series"} pChEMBL QSAR`);
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 border border-amber-500/45 text-amber-200 font-semibold whitespace-nowrap"
                title="Pre-fill labeled pChEMBL series into QSAR Studio (Paste SMILES)"
              >
                <Brain className="w-3.5 h-3.5 shrink-0" />
                Train QSAR ({data.rows.filter((r) => r.measured_pchembl != null).length})
              </button>
            )}
            <button
              type="button"
              disabled={triageLoading}
              onClick={() => void handleRunCalibratedTriage(Boolean(triageData))}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-violet-500/20 hover:bg-violet-500/30 border border-violet-500/45 text-violet-200 font-semibold disabled:opacity-50"
            >
              <Sparkles className="w-3.5 h-3.5" />
              {triageLoading
                ? `Calibrated Triage... (${formatElapsed(triageElapsed)})`
                : "Calibrated Triage (gemini-decision-1)"}
            </button>
            <button
              type="button"
              disabled={loading}
              onClick={() => void runScreen()}
              className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold disabled:opacity-50"
            >
              <Play className="w-3.5 h-3.5" />
              {loading ? `Screening Batch... (${formatElapsed(screenElapsed)})` : "Run Screen"}
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-400">
          <span>Triage Objective:</span>
          <input
            type="text"
            value={triageObjective}
            onChange={(e) => setTriageObjective(e.target.value)}
            className="flex-1 min-w-[240px] px-2.5 py-1 rounded bg-slate-900 border border-slate-800 text-slate-200"
          />
          {triageData && (
            <span className="px-2 py-0.5 rounded bg-violet-500/15 border border-violet-500/35 text-violet-200 font-mono">
              {triageData.model} · 0 output tokens · {triageData.evaluated_count} ranked
            </span>
          )}
        </div>

        {err && (
          <div className="p-2.5 rounded-lg bg-rose-500/10 border border-rose-500/35 text-rose-300">
            {err}
          </div>
        )}
        {data && data.errors.length > 0 && (
          <div className="p-2.5 rounded-lg bg-amber-500/10 border border-amber-500/35 text-amber-200">
            {data.errors.join(" | ")}
          </div>
        )}
      </div>

      {/* Series Decision & Provenance Strip */}
      {data && data.rows.length > 0 && (() => {
        const cleanCount = data.rows.filter(
          (r) =>
            (r.high_alerts_count ?? 0) === 0 &&
            (r.pains_count ?? 0) === 0 &&
            (r.brenk_count ?? 0) === 0
        ).length;
        const dmtaLeads = workingSet.filter((w) => w.dmtaStatus === "lead").length;
        const paretoCount = paretoPoints.filter((p) => p.isPareto).length;
        const bestRow = [...data.rows].sort((a, b) => (b.qed ?? 0) - (a.qed ?? 0))[0];
        return (
          <WorkbenchDecisionStrip
            verdict={cleanCount > 0 ? "go" : "caution"}
            verdictLabel={`${cleanCount}/${data.rows.length} Alert-Clean`}
            summary={`Series triage anchored to ${data.reference_name}${bestRow ? ` · Highest QED: ${bestRow.name}` : ""}`}
            metrics={[
              { label: "Compounds", value: `${data.rows.length}`, tone: "cyan" },
              { label: "Pareto Frontier", value: `${paretoCount}`, tone: "emerald" },
              { label: "MMP Pairs", value: `${data.mmps?.length ?? 0}`, tone: "slate" },
              { label: "DMTA Leads", value: `${dmtaLeads}`, tone: dmtaLeads > 0 ? "emerald" : "slate" },
            ]}
            provenance={{
              kind: "insilico",
              label: "IN SILICO · SAR MATRIX",
              detail: "RDKit descriptors + ADMET-AI + 1-cut MMP transforms",
            }}
          />
        );
      })()}

      {/* Sticky Alpha Series Lens Tabs */}
      <div className="sticky top-9 z-20 bg-[#0b1120]/95 backdrop-blur-md pt-1">
        <PageTabBar
          ariaLabel="Analog comparison views"
          activeId={compareLens}
          onChange={setCompareLens}
          tabs={[
            {
              id: "matrix",
              label: "Analog Matrix",
              badge: data?.rows.length || undefined,
            },
            {
              id: "pareto",
              label: "Pareto & Permeation",
              badge: data ? paretoPoints.filter((p) => p.isPareto).length : undefined,
            },
            {
              id: "mmp",
              label: "MMP Cliff Transforms",
              badge: data?.mmps?.length ?? undefined,
            },
            {
              id: "rgroup",
              label: "R-Group SAR Grid",
            },
            { id: "all", label: "Show All" },
          ]}
          rightSlot={
            <div className="flex flex-wrap items-center gap-2">
              <AudienceModeToggle ariaLabel="Analog comparison explanation mode" />
              {data ? (
                <span className="text-[11px] text-slate-400">
                  Parent: <strong className="text-slate-200">{data.reference_name}</strong>
                </span>
              ) : (
                <span className="text-[11px] text-slate-400 hidden xl:inline">
                  Open R-Group SAR Grid for instant 3×4 series decomposition
                </span>
              )}
            </div>
          }
        />
      </div>

      {/* Full-Width Analog Matrix */}
      {data && data.rows.length > 0 && (compareLens === "matrix" || compareLens === "all") && (
        <div className="space-y-4">
          <div className="bg-[#0d1424] border border-slate-800 rounded-xl p-4 space-y-3 overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-semibold text-slate-200">
                Analog Matrix ({data.rows.length} compounds · Parent: {data.reference_name})
              </span>
              <span className="text-[11px] text-slate-400">
                Click any Ref badge to swap parent baseline · Check up to 5 rows for PBPK overlay
              </span>
            </div>

            <div className="overflow-x-auto border border-slate-800 rounded-lg">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-900 text-slate-400 uppercase text-[10px] whitespace-nowrap">
                  <tr>
                    <th className="px-2 py-1.5">Sel</th>
                    <th className="px-2 py-1.5">Structure</th>
                    <th className="px-2 py-1.5 sticky left-0 z-10 bg-slate-900 border-r border-slate-800">
                      Compound
                    </th>
                    <th className="px-2 py-1.5">
                      <InfoTooltip term="tanimoto">Sim</InfoTooltip>
                    </th>
                    {data.rows.some((row) => row.measured_pchembl != null) && (
                      <th className="px-2 py-1.5 text-amber-300 whitespace-nowrap">
                        pChEMBL / IC50
                      </th>
                    )}
                    <th className="px-2 py-1.5">
                      <InfoTooltip term="mw">MW</InfoTooltip>
                    </th>
                    <th className="px-2 py-1.5">
                      <InfoTooltip term="clogp">cLogP</InfoTooltip>
                    </th>
                    <th className="px-2 py-1.5">
                      <InfoTooltip term="tpsa">TPSA</InfoTooltip>
                    </th>
                    <th className="px-2 py-1.5">
                      <InfoTooltip term="qed">QED</InfoTooltip> /{" "}
                      <InfoTooltip term="sa_score">SA</InfoTooltip>
                    </th>
                    <th className="px-2 py-1.5">
                      <InfoTooltip term="esol">ESOL</InfoTooltip>
                    </th>
                    <th className="px-2 py-1.5">
                      <InfoTooltip term="structural_alerts">Alerts</InfoTooltip>
                    </th>
                    {(isAgroMode || data.rows.some((row) => row.agro)) && (
                      <>
                        <th className="px-2 py-1.5 text-emerald-300">
                          <InfoTooltip term="tice_agro">Agro</InfoTooltip>
                        </th>
                        <th className="px-2 py-1.5 text-emerald-300">
                          <InfoTooltip term="plant_mobility">Mobility</InfoTooltip>
                        </th>
                        <th className="px-2 py-1.5 text-emerald-300">
                          <InfoTooltip term="soil_koc">Koc / BCF</InfoTooltip>
                        </th>
                        <th className="px-2 py-1.5 text-emerald-300">Mam Safe</th>
                        <th className="px-2 py-1.5 text-amber-300">Ecotox / Reg</th>
                      </>
                    )}
                    {includeAdmet && (
                      <>
                        <th className="px-2 py-1.5">
                          <InfoTooltip term="hia">HIA</InfoTooltip>
                        </th>
                        <th className="px-2 py-1.5">
                          <InfoTooltip term="bbb">BBB</InfoTooltip>
                        </th>
                        <th className="px-2 py-1.5">
                          <InfoTooltip term="herg">hERG</InfoTooltip>
                        </th>
                        <th className="px-2 py-1.5">
                          <InfoTooltip term="dili">DILI</InfoTooltip>
                        </th>
                      </>
                    )}
                    {includePbpk && (
                      <>
                        <th className="px-2 py-1.5">
                          <InfoTooltip term="cmax">Cmax</InfoTooltip>
                        </th>
                        <th className="px-2 py-1.5">
                          <InfoTooltip term="half_life">t1/2</InfoTooltip>
                        </th>
                        <th className="px-2 py-1.5">
                          <InfoTooltip term="bioavailability">F%</InfoTooltip>
                        </th>
                      </>
                    )}
                    {(data.qsar_model || data.rows.some((row) => row.qsar_pred != null)) && (
                      <th className="px-2 py-1.5 text-violet-300">
                        QSAR ({data.qsar_model?.target_units || data.qsar_model?.name || "Pred"})
                      </th>
                    )}
                    {triageData && (
                      <>
                        <th className="px-2 py-1.5 text-violet-300">Rank</th>
                        <th className="px-2 py-1.5 text-violet-300">Adv P%</th>
                        <th className="px-2 py-1.5 text-violet-300">Lead / Risk</th>
                      </>
                    )}
                    <th className="px-2.5 py-1.5 bg-slate-900 border-l border-slate-800 whitespace-nowrap">
                      Actions
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800 tabular-nums">
                  {data.rows.map((r: CompareRow) => {
                    const isRef = r.index === referenceIdx;
                    const wsEntry = workingSet.find((w) => w.smiles === r.canonical_smiles);
                    const dmtaStatus = wsEntry?.dmtaStatus;
                    const dmtaNote = wsEntry?.dmtaNote || "";
                    return (
                      <tr
                        key={`${r.index}-${r.canonical_smiles}`}
                        className={isRef ? "bg-emerald-500/5" : "hover:bg-slate-900/50"}
                      >
                        <td className="px-2 py-1.5">
                          <input
                            type="checkbox"
                            checked={selectedIndices.includes(r.index)}
                            onChange={() => toggleSelect(r.index)}
                            className="rounded border-slate-700 bg-slate-950"
                          />
                        </td>
                        <td className="px-2 py-1.5">
                          <SafeSvg
                            className="w-16 h-12 rounded mol-svg-dark p-0.5 border border-slate-700 overflow-hidden [&>svg]:w-full [&>svg]:h-full"
                            svg={r.svg}
                          />
                        </td>
                        <td
                          className={`px-2 py-1.5 max-w-[175px] sticky left-0 z-10 border-r border-slate-800 ${
                            isRef ? "bg-[#0e1b29]" : "bg-[#0d1424]"
                          }`}
                        >
                          <div className="font-semibold text-slate-100 truncate">{r.name}</div>
                          <div className="text-[10px] text-slate-500 font-mono truncate">
                            {r.canonical_smiles}
                          </div>
                          {onUpdateWorkingSetMeta && (
                            <div className="mt-1 space-y-1">
                              <select
                                aria-label={`DMTA status for ${r.name}`}
                                value={dmtaStatus || ""}
                                onChange={(e) =>
                                  onUpdateWorkingSetMeta(r.canonical_smiles, {
                                    dmtaStatus: e.target.value as DmtaStatus | "",
                                  })
                                }
                                className={`w-full px-1 py-0.5 rounded border text-[9.5px] font-semibold ${
                                  dmtaStatus === "lead"
                                    ? "bg-emerald-500/15 border-emerald-500/45 text-emerald-200"
                                    : dmtaStatus === "followup"
                                    ? "bg-cyan-500/15 border-cyan-500/45 text-cyan-200"
                                    : dmtaStatus === "synthesize"
                                    ? "bg-violet-500/15 border-violet-500/45 text-violet-200"
                                    : dmtaStatus === "dropped"
                                    ? "bg-rose-500/15 border-rose-500/45 text-rose-200"
                                    : "bg-slate-950 border-slate-700 text-slate-400"
                                }`}
                              >
                                <option value="">DMTA Tag...</option>
                                <option value="lead">Lead</option>
                                <option value="followup">Follow-up</option>
                                <option value="synthesize">Synthesize</option>
                                <option value="dropped">Dropped</option>
                              </select>
                              <input
                                type="text"
                                value={dmtaNote}
                                onChange={(e) =>
                                  onUpdateWorkingSetMeta(r.canonical_smiles, {
                                    dmtaNote: e.target.value,
                                  })
                                }
                                placeholder="DMTA note..."
                                className="w-full px-1.5 py-0.5 rounded bg-slate-950 border border-slate-800 text-[9.5px] text-slate-200 placeholder:text-slate-600"
                              />
                            </div>
                          )}
                          {isRef ? (
                            <span className="inline-block mt-0.5 px-1.5 py-0.5 rounded bg-emerald-500/20 border border-emerald-500/40 text-[9px] font-bold text-emerald-200 uppercase">
                              Parent Ref
                            </span>
                          ) : (
                            <button
                              type="button"
                              onClick={() => {
                                setReferenceIdx(r.index);
                                void runScreen(r.index);
                              }}
                              className="mt-0.5 text-[10px] text-cyan-300 hover:underline"
                            >
                              Set Ref
                            </button>
                          )}
                        </td>
                        <td className="px-2 py-1.5 font-mono text-emerald-300 whitespace-nowrap">
                          {(r.similarity_to_ref * 100).toFixed(0)}%
                        </td>
                        {data.rows.some((row) => row.measured_pchembl != null) && (
                          <td className="px-2 py-1.5 whitespace-nowrap">
                            {r.measured_pchembl != null ? (
                              <div>
                                <div className="font-bold text-amber-200">{r.measured_pchembl.toFixed(2)}</div>
                                {r.measured_value != null && r.measured_unit && r.measured_unit.toLowerCase() !== "pchembl" && (
                                  <div className="text-[9.5px] text-slate-400">
                                    {r.measured_value} {r.measured_unit}
                                  </div>
                                )}
                              </div>
                            ) : (
                              <span className="text-slate-500">—</span>
                            )}
                          </td>
                        )}
                        <td className="px-2 py-1.5 whitespace-nowrap">
                          <div>{r.mw}</div>
                          {!isRef && (
                            <div className="text-[10px] text-slate-500">{fmtDelta(r.delta_mw)}</div>
                          )}
                        </td>
                        <td className="px-2 py-1.5 whitespace-nowrap">
                          <div>{r.clogp}</div>
                          {!isRef && (
                            <div className="text-[10px] text-slate-500">{fmtDelta(r.delta_clogp)}</div>
                          )}
                        </td>
                        <td className="px-2 py-1.5 whitespace-nowrap">
                          <div>{r.tpsa}</div>
                          {!isRef && (
                            <div className="text-[10px] text-slate-500">{fmtDelta(r.delta_tpsa)}</div>
                          )}
                        </td>
                        <td className="px-2 py-1.5 whitespace-nowrap">
                          <div>{r.qed}</div>
                          <div className="text-[10px] text-slate-500">SA {r.sa_score}</div>
                        </td>
                        <td className="px-2 py-1.5 text-cyan-300 whitespace-nowrap">{r.esol_logs}</td>
                        <td className="px-2 py-1.5 whitespace-nowrap">
                          {(() => {
                            const totalAlerts = Math.max(
                              r.pains_count + r.brenk_count,
                              r.high_alerts_count ?? 0,
                              r.alert_tags?.length ?? 0
                            );
                            return totalAlerts > 0 ? (
                              <span
                                title={
                                  r.alert_tags && r.alert_tags.length > 0
                                    ? `Structural alerts: ${r.alert_tags.join(", ")}`
                                    : `${totalAlerts} structural alert(s) (PAINS ${r.pains_count}, Brenk ${r.brenk_count})`
                                }
                                className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded border text-[10px] font-semibold cursor-help ${
                                  (r.high_alerts_count ?? 0) > 0
                                    ? "bg-rose-500/20 border-rose-500/45 text-rose-200"
                                    : "bg-amber-500/20 border-amber-500/45 text-amber-200"
                                }`}
                              >
                                <AlertTriangle className="w-2.5 h-2.5" />
                                {r.high_alerts_count ? `${r.high_alerts_count} high` : `${totalAlerts}`}
                              </span>
                            ) : (
                              <span className="px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-300 text-[10px] font-semibold">
                                0
                              </span>
                            );
                          })()}
                        </td>
                        {(isAgroMode || data.rows.some((row) => row.agro)) && (() => {
                          const agro = r.agro;
                          const agroScore = agro
                            ? domainProfile === "agro_fungicide"
                              ? agro.fungicide_score
                              : domainProfile === "agro_insecticide"
                              ? agro.insecticide_score
                              : agro.herbicide_score
                            : null;
                          return agro ? (
                            <>
                              <td className="px-2.5 py-2 font-semibold text-emerald-300">
                                {agroScore != null ? `${Math.round(agroScore)}/100` : "—"}
                              </td>
                              <td className="px-2.5 py-2 text-[10.5px] text-slate-200">
                                {agro.mobility_class}
                              </td>
                              <td className="px-2.5 py-2 text-[10.5px]">
                                <div className="text-slate-200">Koc {agro.log_koc}</div>
                                <div className="text-slate-400">BCF {agro.log_bcf}</div>
                              </td>
                              <td
                                className={`px-2.5 py-2 whitespace-nowrap ${
                                  (agro.mammalian_safety_score ?? 100) >= 65
                                    ? "text-emerald-300"
                                    : (agro.mammalian_safety_score ?? 100) >= 45
                                    ? "text-amber-200"
                                    : "text-rose-300"
                                }`}
                              >
                                <div className="font-semibold">
                                  {agro.mammalian_safety_score != null
                                    ? `${Math.round(agro.mammalian_safety_score)}/100`
                                    : "—"}
                                </div>
                                {((agro.cutoff_flags && agro.cutoff_flags.length > 0) ||
                                  agro.endocrine_risk_level === "High" ||
                                  agro.endocrine_risk_level === "Moderate") && (
                                  <div
                                    title={
                                      agro.cutoff_flags && agro.cutoff_flags.length > 0
                                        ? agro.cutoff_flags.map((f) => `${f.criterion}: ${f.detail}`).join("\n")
                                        : `Tox21 Endocrine: ${agro.endocrine_flags?.join(", ") || agro.endocrine_risk_level}`
                                    }
                                    className={`text-[9.5px] font-semibold cursor-help ${
                                      agro.hazard_summary === "High" || agro.endocrine_risk_level === "High"
                                        ? "text-rose-300"
                                        : "text-amber-200"
                                    }`}
                                  >
                                    {agro.cutoff_flags && agro.cutoff_flags.length > 0
                                      ? `${agro.cutoff_flags.length} cut-off`
                                      : `ED ${agro.endocrine_risk_level}`}
                                  </div>
                                )}
                              </td>
                              <td className="px-2.5 py-2 whitespace-nowrap">
                                <div className="space-y-0.5">
                                  {r.bee_tox_risk && r.bee_tox_risk !== "Not Synced" ? (
                                    <span
                                      title={
                                        r.bee_tox_prob != null
                                          ? `ApisTox Honeybee Toxicity Prob: ${(r.bee_tox_prob * 100).toFixed(0)}%`
                                          : `ApisTox Honeybee Risk: ${r.bee_tox_risk}`
                                      }
                                      className={`inline-block px-1.5 py-0.5 rounded border text-[9.5px] font-semibold cursor-help ${
                                        r.bee_tox_risk === "High"
                                          ? "bg-rose-500/15 border-rose-500/45 text-rose-200"
                                          : r.bee_tox_risk === "Moderate"
                                          ? "bg-amber-500/15 border-amber-500/45 text-amber-200"
                                          : "bg-emerald-500/15 border-emerald-500/40 text-emerald-300"
                                      }`}
                                    >
                                      Bee {r.bee_tox_risk}
                                      {r.bee_tox_prob != null ? ` (${Math.round(r.bee_tox_prob * 100)}%)` : ""}
                                    </span>
                                  ) : (
                                    <span className="text-[10px] text-slate-500">—</span>
                                  )}
                                  {r.aquatic_ecotox_level && (
                                    <div>
                                      <span
                                        title={[
                                          `EPA ECOTOX Aquatic Risk: ${r.aquatic_ecotox_level}`,
                                          r.min_aquatic_mg_l != null ? `Min LC50/EC50: ${r.min_aquatic_mg_l} mg/L` : "",
                                          r.dtxsid ? `DTXSID: ${r.dtxsid}` : "",
                                        ]
                                          .filter(Boolean)
                                          .join(" · ")}
                                        className={`inline-block px-1.5 py-0.5 rounded border text-[9.5px] font-semibold cursor-help ${
                                          r.aquatic_ecotox_level.includes("High")
                                            ? "bg-rose-500/15 border-rose-500/45 text-rose-200"
                                            : r.aquatic_ecotox_level.includes("Moderate")
                                            ? "bg-amber-500/15 border-amber-500/45 text-amber-200"
                                            : "bg-emerald-500/15 border-emerald-500/40 text-emerald-300"
                                        }`}
                                      >
                                        Aq {r.aquatic_ecotox_level.replace("Neighbor ", "~")}
                                        {r.min_aquatic_mg_l != null
                                          ? ` (${r.min_aquatic_mg_l < 0.01 ? r.min_aquatic_mg_l.toExponential(1) : r.min_aquatic_mg_l.toFixed(2)} mg/L)`
                                          : ""}
                                      </span>
                                    </div>
                                  )}
                                  {r.regulatory_flag && (
                                    <div
                                      title={r.regulatory_detail || r.regulatory_flag}
                                      className="text-[9.5px] font-semibold text-rose-300 truncate max-w-[135px] cursor-help"
                                    >
                                      {r.regulatory_flag}
                                    </div>
                                  )}
                                </div>
                              </td>
                            </>
                          ) : (
                            <>
                              <td className="px-2.5 py-2 text-slate-500">—</td>
                              <td className="px-2.5 py-2 text-slate-500">—</td>
                              <td className="px-2.5 py-2 text-slate-500">—</td>
                              <td className="px-2.5 py-2 text-slate-500">—</td>
                              <td className="px-2.5 py-2 text-slate-500">—</td>
                            </>
                          );
                        })()}
                        {includeAdmet && (
                          <>
                            <td className="px-2.5 py-2">
                              {r.hia_prob != null ? r.hia_prob.toFixed(2) : "—"}
                            </td>
                            <td className="px-2.5 py-2">
                              {r.bbb_prob != null ? r.bbb_prob.toFixed(2) : "—"}
                            </td>
                            <td
                              className={`px-2.5 py-2 font-semibold ${
                                r.herg_prob == null
                                  ? "text-slate-500"
                                  : r.herg_prob >= 0.6
                                  ? "text-rose-300"
                                  : r.herg_prob >= 0.35
                                  ? "text-amber-200"
                                  : "text-emerald-300"
                              }`}
                            >
                              {r.herg_prob != null ? r.herg_prob.toFixed(2) : "—"}
                            </td>
                            <td
                              className={`px-2.5 py-2 ${
                                r.dili_prob == null
                                  ? "text-slate-500"
                                  : r.dili_prob >= 0.65
                                  ? "text-rose-300"
                                  : r.dili_prob >= 0.4
                                  ? "text-amber-200"
                                  : "text-emerald-300"
                              }`}
                            >
                              {r.dili_prob != null ? r.dili_prob.toFixed(2) : "—"}
                            </td>
                          </>
                        )}
                        {includePbpk && (
                          <>
                            <td className="px-2.5 py-2 text-slate-200">
                              {r.pbpk_cmax_ng_ml ?? "—"}
                            </td>
                            <td className="px-2.5 py-2 text-slate-300">
                              {r.pbpk_half_life_hr != null ? `${r.pbpk_half_life_hr}h` : "—"}
                            </td>
                            <td className="px-2.5 py-2 text-emerald-300">
                              {r.pbpk_bioavail_pct != null ? `${r.pbpk_bioavail_pct}%` : "—"}
                            </td>
                          </>
                        )}
                        {(data.qsar_model || data.rows.some((row) => row.qsar_pred != null)) && (
                          <td className="px-2.5 py-2 text-[10.5px]">
                            {r.qsar_pred != null ? (
                              <div>
                                <div className="font-bold text-violet-200">
                                  {r.qsar_pred}
                                  {r.qsar_ci_low != null && r.qsar_ci_high != null && (
                                    <span className="ml-1 text-[9.5px] font-normal text-slate-400">
                                      [{r.qsar_ci_low}–{r.qsar_ci_high}]
                                    </span>
                                  )}
                                </div>
                                {r.qsar_ad_status && (
                                  <div
                                    className={`text-[9.5px] ${
                                      r.qsar_ad_status === "In-Domain"
                                        ? "text-emerald-300"
                                        : r.qsar_ad_status === "Borderline"
                                        ? "text-amber-300"
                                        : "text-rose-300"
                                    }`}
                                  >
                                    {r.qsar_ad_status}
                                  </div>
                                )}
                              </div>
                            ) : (
                              <span className="text-slate-500">—</span>
                            )}
                          </td>
                        )}
                        {triageData && (() => {
                          const tri = triageBySmiles.get(r.canonical_smiles);
                          return tri ? (
                            <>
                              <td className="px-2.5 py-2 font-bold text-violet-200">#{tri.rank}</td>
                              <td className="px-2.5 py-2 font-semibold text-emerald-300">
                                {Math.round(tri.advance_prob * 100)}%
                              </td>
                              <td className="px-2.5 py-2 text-[10.5px]">
                                <div className="text-slate-100">{tri.desirability_score}/100</div>
                                <div className="text-violet-300">{tri.risk_class}</div>
                              </td>
                            </>
                          ) : (
                            <>
                              <td className="px-2.5 py-2 text-slate-500">—</td>
                              <td className="px-2.5 py-2 text-slate-500">—</td>
                              <td className="px-2.5 py-2 text-slate-500">—</td>
                            </>
                          );
                        })()}
                        <td className="px-2.5 py-2 border-l border-slate-800 whitespace-nowrap">
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => onOpenProfiler(r.canonical_smiles, r.name)}
                              className="px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 text-[10px]"
                            >
                              Profile
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                onOpenPbpkOverlay([{ name: r.name, smiles: r.canonical_smiles }])
                              }
                              title="Simulate in PBPK"
                              className="p-1 rounded bg-slate-800 hover:bg-slate-700 text-cyan-300"
                            >
                              <Activity className="w-3 h-3" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Series BOILED-Egg Overlay & Pareto Optimization Frontier (Modularity Slice 2) */}
      {data && data.rows.length > 0 && (compareLens === "pareto" || compareLens === "all") && (
        <CompareParetoPanel
          rows={data.rows}
          orderedParetoMetrics={orderedParetoMetrics}
          paretoX={paretoX}
          paretoY={paretoY}
          paretoPoints={paretoPoints}
          onChangeParetoX={(k) => setParetoX(k as MetricKey)}
          onChangeParetoY={(k) => setParetoY(k as MetricKey)}
          onOpenProfiler={onOpenProfiler}
        />
      )}

      {/* Interactive R-Group SAR Matrix (R1 × R2 Grid) */}
      {(compareLens === "rgroup" || compareLens === "all") && (
        <RGroupSarMatrixPanel
          activeItems={
            data && data.rows.length > 0
              ? data.rows.map((r) => ({
                  name: r.name,
                  smiles: r.canonical_smiles,
                  qsar_pred: r.qsar_pred ?? null,
                  herg_prob: r.herg_prob ?? null,
                  dili_prob: r.dili_prob ?? null,
                }))
              : parseLines(batchText)
          }
          domainProfile={domainProfile}
          activeProjectId={activeProjectId}
          onOpenProfiler={onOpenProfiler}
          onLoadPresetBatch={(items) => {
            setBatchText(items.map((c) => `${c.name},${c.smiles}`).join("\n"));
          }}
        />
      )}

      {/* Matched Molecular Pairs (MMP) SAR Transforms */}
      {data && data.rows.length > 1 && (compareLens === "mmp" || compareLens === "all") && (
        <div className="bg-[#0d1424] border border-slate-800 rounded-xl p-4 space-y-3 text-xs">
          <InfoTooltip term="mmp" showIcon>
            <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-300">
              Matched Molecular Pairs (MMP) SAR Transforms ({data.mmps?.length ?? 0})
            </h3>
          </InfoTooltip>

          {!data.mmps || data.mmps.length === 0 ? (
            <div className="text-slate-400 bg-slate-900/60 border border-slate-800 rounded-lg p-3">
              No shared single-cut Matched Molecular Pairs found yet. Use the{" "}
              <strong className="text-violet-300">R-Group Enumerator</strong> or add congeneric analogs differing by one substituent!
            </div>
          ) : (
            <div className="overflow-x-auto max-h-[380px] overflow-y-auto border border-slate-800 rounded-lg">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-900 text-slate-400 uppercase text-[10px] sticky top-0 z-10">
                  <tr>
                    <th className="px-2.5 py-2">Transform (From &gt;&gt; To)</th>
                    <th className="px-2.5 py-2">Example Pair</th>
                    <th className="px-2.5 py-2">N</th>
                    {data.mmps.some((m) => m.mean_delta_pchembl != null) && (
                      <th className="px-2.5 py-2 text-amber-300">ΔpChEMBL</th>
                    )}
                    <th className="px-2.5 py-2">ΔcLogP</th>
                    <th className="px-2.5 py-2">ΔTPSA</th>
                    <th className="px-2.5 py-2">ΔQED</th>
                    <th className="px-2.5 py-2">ΔhERG</th>
                    <th className="px-2.5 py-2">ΔF%</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800 tabular-nums">
                  {data.mmps.map((mmp) => (
                    <tr key={mmp.transform} className="hover:bg-slate-900/50">
                      <td className="px-2.5 py-2">
                        <div className="font-mono font-semibold text-cyan-200">{mmp.transform}</div>
                        {mmp.example_pairs.length > 0 && (
                          <div className="text-[10px] text-slate-500 truncate max-w-[230px]">
                            {mmp.example_pairs[0]}
                          </div>
                        )}
                      </td>
                      <td className="px-2.5 py-1.5">
                        {mmp.example_from_svg && mmp.example_to_svg ? (
                          <div className="flex items-center gap-1.5 whitespace-nowrap">
                            <button
                              type="button"
                              onClick={() => {
                                if (mmp.example_from_smiles) {
                                  onOpenProfiler(mmp.example_from_smiles, mmp.example_from_name || "Analog A");
                                }
                              }}
                              title={`Open ${mmp.example_from_name || "Analog A"} in Profiler`}
                              className="w-[82px] h-[54px] mol-svg-dark rounded border border-slate-700 hover:border-cyan-400 p-0.5 flex items-center justify-center overflow-hidden [&_svg]:w-full [&_svg]:h-auto [&_svg]:max-h-[50px]"
                            >
                              <SafeSvg svg={mmp.example_from_svg} className="w-full h-full flex items-center justify-center" />
                            </button>
                            <span className="text-slate-500 text-xs font-bold">→</span>
                            <button
                              type="button"
                              onClick={() => {
                                if (mmp.example_to_smiles) {
                                  onOpenProfiler(mmp.example_to_smiles, mmp.example_to_name || "Analog B");
                                }
                              }}
                              title={`Open ${mmp.example_to_name || "Analog B"} in Profiler`}
                              className="w-[82px] h-[54px] mol-svg-dark rounded border border-slate-700 hover:border-emerald-400 p-0.5 flex items-center justify-center overflow-hidden [&_svg]:w-full [&_svg]:h-auto [&_svg]:max-h-[50px]"
                            >
                              <SafeSvg svg={mmp.example_to_svg} className="w-full h-full flex items-center justify-center" />
                            </button>
                          </div>
                        ) : (
                          <span className="text-slate-500">—</span>
                        )}
                      </td>
                      <td className="px-2.5 py-2 text-slate-300">{mmp.pair_count}</td>
                      {data.mmps!.some((m) => m.mean_delta_pchembl != null) && (
                        <td
                          className={`px-2.5 py-2 font-bold ${
                            mmp.mean_delta_pchembl == null
                              ? "text-slate-500"
                              : mmp.mean_delta_pchembl > 0
                              ? "text-emerald-300"
                              : mmp.mean_delta_pchembl < 0
                              ? "text-rose-300"
                              : "text-slate-300"
                          }`}
                        >
                          {mmp.mean_delta_pchembl != null
                            ? mmp.mean_delta_pchembl > 0
                              ? `+${mmp.mean_delta_pchembl.toFixed(2)}`
                              : mmp.mean_delta_pchembl.toFixed(2)
                            : "—"}
                        </td>
                      )}
                      <td className="px-2.5 py-2 text-slate-200">
                        {mmp.mean_delta_clogp > 0 ? `+${mmp.mean_delta_clogp}` : mmp.mean_delta_clogp}
                      </td>
                      <td className="px-2.5 py-2 text-slate-200">
                        {mmp.mean_delta_tpsa > 0 ? `+${mmp.mean_delta_tpsa}` : mmp.mean_delta_tpsa}
                      </td>
                      <td
                        className={`px-2.5 py-2 font-semibold ${
                          mmp.mean_delta_qed > 0 ? "text-emerald-300" : "text-amber-200"
                        }`}
                      >
                        {mmp.mean_delta_qed > 0 ? `+${mmp.mean_delta_qed}` : mmp.mean_delta_qed}
                      </td>
                      <td
                        className={`px-2.5 py-2 font-semibold ${
                          mmp.mean_delta_herg == null
                            ? "text-slate-500"
                            : mmp.mean_delta_herg < 0
                            ? "text-emerald-300"
                            : mmp.mean_delta_herg > 0
                            ? "text-rose-300"
                            : "text-slate-300"
                        }`}
                      >
                        {mmp.mean_delta_herg != null
                          ? mmp.mean_delta_herg > 0
                            ? `+${mmp.mean_delta_herg}`
                            : mmp.mean_delta_herg
                          : "—"}
                      </td>
                      <td className="px-2.5 py-2 text-emerald-300">
                        {mmp.mean_delta_bioavail_pct != null
                          ? mmp.mean_delta_bioavail_pct > 0
                            ? `+${mmp.mean_delta_bioavail_pct}%`
                            : `${mmp.mean_delta_bioavail_pct}%`
                          : "—"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
