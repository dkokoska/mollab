import React, { useEffect, useMemo, useState } from "react";
import {
  Award,
  CheckCircle2,
  Eraser,
  Eye,
  FlaskConical,
  HelpCircle,
  Lightbulb,
  ListChecks,
  Moon,
  PenTool,
  Sparkles,
  Sun,
  XCircle,
} from "lucide-react";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { mollabApi } from "../../api";
import { OpenChemLibEditor, type OpenChemLibEditorChange } from "../../components/OpenChemLibEditor";
import type { MysteryCheckResponse, MysteryPuzzleItem } from "../../types";

const MYSTERY_SOLVED_KEY = "mollab_mystery_solved_v1";

interface Props {
  audience: "dual" | "plain" | "chemist";
  onOpenInSpectra: (smiles: string, name: string) => void;
}

export const MysteryGameTab: React.FC<Props> = ({ audience, onOpenInSpectra }) => {
  const [puzzles, setPuzzles] = useState<MysteryPuzzleItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState<string | null>(null);
  const [difficultyFilter, setDifficultyFilter] = useState<string>("All");
  const [activePuzzleId, setActivePuzzleId] = useState<string>("");
  const [hintsShown, setHintsShown] = useState<number>(0);
  const [selectedChoiceSmiles, setSelectedChoiceSmiles] = useState<string>("");
  const [customGuess, setCustomGuess] = useState<string>("");
  const [answerMode, setAnswerMode] = useState<"draw" | "choice">("draw");
  const [drawSeedSmiles, setDrawSeedSmiles] = useState<string>("");
  const [drawLoadSeq, setDrawLoadSeq] = useState<number>(0);
  const [drawnSmiles, setDrawnSmiles] = useState<string>("");
  const [drawnFormula, setDrawnFormula] = useState<string>("");
  const [drawnMw, setDrawnMw] = useState<number | null>(null);
  const [darkCanvas, setDarkCanvas] = useState<boolean>(true);
  const [solutionRevealed, setSolutionRevealed] = useState<boolean>(false);
  const [checking, setChecking] = useState(false);
  const [checkResult, setCheckResult] = useState<MysteryCheckResponse | null>(null);
  const [solvedIds, setSolvedIds] = useState<Record<string, boolean>>(() => {
    try {
      const raw = window.localStorage.getItem(MYSTERY_SOLVED_KEY);
      return raw ? JSON.parse(raw) : {};
    } catch {
      return {};
    }
  });

  useEffect(() => {
    let active = true;
    setLoading(true);
    mollabApi
      .getMysteryPuzzles()
      .then((res) => {
        if (!active) return;
        setPuzzles(res.puzzles);
        if (res.puzzles.length > 0) {
          setActivePuzzleId((prev) => prev || res.puzzles[0].id);
        }
      })
      .catch((e) => {
        if (!active) return;
        setErr(e instanceof Error ? e.message : "Failed to load mystery puzzles.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const filteredPuzzles = useMemo(
    () =>
      difficultyFilter === "All"
        ? puzzles
        : puzzles.filter((p) => p.difficulty === difficultyFilter),
    [puzzles, difficultyFilter]
  );

  const activePuzzle = useMemo(
    () =>
      filteredPuzzles.find((p) => p.id === activePuzzleId) ??
      filteredPuzzles[0] ??
      puzzles[0] ??
      null,
    [filteredPuzzles, activePuzzleId, puzzles]
  );

  const selectPuzzle = (pid: string) => {
    setActivePuzzleId(pid);
    setHintsShown(0);
    setSelectedChoiceSmiles("");
    setCustomGuess("");
    setDrawSeedSmiles("");
    setDrawnSmiles("");
    setDrawnFormula("");
    setDrawnMw(null);
    setDrawLoadSeq((n) => n + 1);
    setSolutionRevealed(false);
    setCheckResult(null);
  };

  const handleDrawChange = (info: OpenChemLibEditorChange) => {
    if (!info.error) {
      setDrawnSmiles(info.smiles);
      setDrawnFormula(info.formula);
      setDrawnMw(info.mw);
    }
  };

  const submitAnswer = async (overrideGuess?: string) => {
    if (!activePuzzle) return;
    const guess = (
      overrideGuess ??
      (answerMode === "draw"
        ? drawnSmiles.trim()
        : customGuess.trim() || selectedChoiceSmiles.trim())
    ).trim();
    if (!guess) return;
    setChecking(true);
    setErr(null);
    try {
      const res = await mollabApi.checkMysteryPuzzle(activePuzzle.id, guess);
      setCheckResult(res);
      if (res.correct) {
        setSolutionRevealed(true);
        setSolvedIds((prev) => {
          const next = { ...prev, [activePuzzle.id]: true };
          try {
            window.localStorage.setItem(MYSTERY_SOLVED_KEY, JSON.stringify(next));
          } catch {
            // ignore
          }
          return next;
        });
      } else {
        setSolutionRevealed(false);
      }
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Could not check guess.");
    } finally {
      setChecking(false);
    }
  };

  const solvedCount = puzzles.filter((p) => solvedIds[p.id]).length;

  if (loading) {
    return (
      <div className="rounded-xl bg-[#0d1424] border border-slate-800 p-8 text-center text-xs text-slate-400">
        Loading Mystery Molecule clues...
      </div>
    );
  }

  if (err && !activePuzzle) {
    return (
      <div className="rounded-xl bg-rose-500/10 border border-rose-500/35 p-4 text-xs text-rose-200">
        {err}
      </div>
    );
  }

  if (!activePuzzle) return null;

  return (
    <div className="space-y-4">
      {/* Progress & Difficulty Bar */}
      <div className="bg-[#0d1424] border border-slate-800 rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 text-xs font-bold text-amber-300">
            <Award className="w-4 h-4" />
            Solved {solvedCount} / {puzzles.length} Unknowns
          </span>
          <div className="inline-flex items-center gap-1 rounded-lg bg-slate-950 border border-slate-800 p-0.5 text-[11px]">
            {["All", "Beginner", "Intermediate", "Advanced"].map((lvl) => (
              <button
                key={lvl}
                type="button"
                onClick={() => setDifficultyFilter(lvl)}
                className={`px-2.5 py-1 rounded font-semibold transition ${
                  difficultyFilter === lvl
                    ? "bg-amber-500/20 text-amber-200 border border-amber-500/40"
                    : "text-slate-400 hover:text-slate-200 border border-transparent"
                }`}
              >
                {lvl}
              </button>
            ))}
          </div>
        </div>

        <div className="text-[11px] text-slate-400">
          Decode the unknown using MS isotope ratios, IR functional bands &amp; ¹H/¹³C NMR symmetry!
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        {/* Left: Puzzle List */}
        <div className="lg:col-span-3 space-y-2">
          {filteredPuzzles.map((p) => {
            const isSel = p.id === activePuzzle.id;
            const isSolved = Boolean(solvedIds[p.id]);
            return (
              <button
                key={p.id}
                type="button"
                onClick={() => selectPuzzle(p.id)}
                className={`w-full text-left rounded-xl border p-3 space-y-1 transition ${
                  isSel
                    ? "bg-amber-500/12 border-amber-500/50 text-slate-100"
                    : "bg-[#0d1424] border-slate-800 hover:border-slate-700 text-slate-300"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="px-1.5 py-0.5 rounded bg-slate-900 border border-slate-700 text-[9.5px] font-bold text-cyan-200">
                    {p.difficulty}
                  </span>
                  {isSolved && (
                    <span className="inline-flex items-center gap-1 text-[10px] font-bold text-emerald-300">
                      <CheckCircle2 className="w-3 h-3" /> Solved
                    </span>
                  )}
                </div>
                <div className="font-bold text-xs text-slate-100">{p.title}</div>
                <div className="text-[10.5px] font-mono text-slate-400">
                  {p.clues.formula} · IHD {p.clues.ihd_unsaturation}
                </div>
              </button>
            );
          })}
        </div>

        {/* Right: Active Mystery Clues + Answer Box */}
        <div className="lg:col-span-9 space-y-4">
          {/* Clue Header */}
          <div className="bg-[#0d1424] border border-slate-800 rounded-xl p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="space-y-0.5">
                <div className="flex items-center gap-2">
                  <HelpCircle className="w-4 h-4 text-amber-300" />
                  <h2 className="text-sm font-bold text-slate-100">{activePuzzle.title}</h2>
                </div>
                <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono">
                  <span className="px-2 py-0.5 rounded bg-slate-900 border border-slate-700 text-cyan-200">
                    Formula: {activePuzzle.clues.formula}
                  </span>
                  <span className="px-2 py-0.5 rounded bg-slate-900 border border-slate-700 text-emerald-200">
                    Exact Mass: {activePuzzle.clues.exact_mass} Da
                  </span>
                  <span className="px-2 py-0.5 rounded bg-slate-900 border border-slate-700 text-amber-200">
                    Unsaturation (IHD / RDB): {activePuzzle.clues.ihd_unsaturation}
                  </span>
                </div>
              </div>

              {hintsShown < activePuzzle.hints.length && (
                <button
                  type="button"
                  onClick={() => setHintsShown((h) => Math.min(activePuzzle.hints.length, h + 1))}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/40 text-amber-200 text-xs font-semibold transition whitespace-nowrap shrink-0"
                >
                  <Lightbulb className="w-3.5 h-3.5" />
                  <span>Reveal Hint ({hintsShown}/{activePuzzle.hints.length})</span>
                </button>
              )}
            </div>

            {hintsShown > 0 && (
              <div className="space-y-1.5 pt-1">
                {activePuzzle.hints.slice(0, hintsShown).map((hint, idx) => (
                  <div
                    key={idx}
                    className="rounded-lg bg-amber-500/10 border-l-2 border-amber-400 px-3 py-2 text-[11.5px] text-amber-100"
                  >
                    <strong>Hint {idx + 1}:</strong> {hint}
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Spectral Clue Grid */}
          <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
            {/* IR Clue */}
            <div className="bg-[#0d1424] border border-slate-800 rounded-xl p-3.5 space-y-2">
              <div className="font-bold text-xs text-cyan-200">IR Spectrum Clue (4000 → 400 cm⁻¹)</div>
              <div className="h-[175px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={activePuzzle.clues.ir.curve} margin={{ top: 6, right: 10, left: 0, bottom: 6 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                    <XAxis dataKey="wavenumber" type="number" domain={[400, 4000]} reversed stroke="#94a3b8" tick={{ fontSize: 10 }} />
                    <YAxis hide />
                    <Tooltip contentStyle={{ backgroundColor: "#0b1426", borderColor: "#334155", fontSize: "10.5px" }} />
                    <Area type="monotone" dataKey="absorbance" stroke="#22d3ee" fill="#22d3ee" fillOpacity={0.2} dot={false} />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {activePuzzle.clues.ir.bands.map((b) => (
                  <span key={b.id} className="px-2 py-0.5 rounded bg-slate-900 border border-slate-800 text-[10.5px] text-slate-300 font-mono">
                    {b.wavenumber_cm1} cm⁻¹ ({b.strength})
                  </span>
                ))}
              </div>
            </div>

            {/* MS Isotope & Fragments Clue */}
            <div className="bg-[#0d1424] border border-slate-800 rounded-xl p-3.5 space-y-2">
              <div className="font-bold text-xs text-emerald-200">MS Isotope Envelope &amp; Key Losses</div>
              <div className="h-[175px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={activePuzzle.clues.ms.isotope_envelope} margin={{ top: 6, right: 10, left: 0, bottom: 6 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                    <XAxis dataKey="label" stroke="#94a3b8" tick={{ fontSize: 10 }} />
                    <YAxis stroke="#94a3b8" tick={{ fontSize: 10 }} domain={[0, 105]} />
                    <Tooltip contentStyle={{ backgroundColor: "#0b1426", borderColor: "#334155", fontSize: "10.5px" }} />
                    <Bar dataKey="relative_intensity" name="Rel. Intensity (%)" fill="#10b981" maxBarSize={36} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
              <div className="space-y-1 text-[10.5px] text-slate-300">
                {activePuzzle.clues.ms.diagnostic_callouts.map((c, idx) => (
                  <div key={idx}>• {c}</div>
                ))}
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {activePuzzle.clues.ms.fragments.slice(0, 5).map((f, idx) => (
                    <span key={idx} className="px-2 py-0.5 rounded bg-slate-900 border border-slate-800 text-[10px] font-mono text-emerald-200">
                      m/z {f.mz} ({f.formula_loss})
                    </span>
                  ))}
                </div>
              </div>
            </div>
          </div>

          {/* 1H & 13C NMR Clue Tables */}
          <div className="bg-[#0d1424] border border-slate-800 rounded-xl p-3.5 grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <div className="font-bold text-xs text-violet-200">
                ¹H NMR Signals ({activePuzzle.clues.nmr.unique_proton_signals} unique resonances)
              </div>
              <div className="space-y-1 text-[11px]">
                {activePuzzle.clues.nmr.proton_signals.map((sig, idx) => (
                  <div key={idx} className="flex items-center justify-between gap-2 px-2.5 py-1 rounded bg-slate-900/70 border border-slate-800/80">
                    <span className="font-mono font-bold text-violet-200">
                      δ {sig.ppm.toFixed(2)} ppm · {sig.multiplicity} · {sig.integration_h}H
                    </span>
                    <span className="text-slate-400 text-[10px]">{sig.environment}</span>
                  </div>
                ))}
              </div>
            </div>
            <div className="space-y-1.5">
              <div className="font-bold text-xs text-amber-200">
                ¹³C NMR Signals ({activePuzzle.clues.nmr.unique_carbon_signals} unique carbons)
              </div>
              <div className="flex flex-wrap gap-1.5">
                {activePuzzle.clues.nmr.carbon_signals.map((c, idx) => (
                  <span key={idx} className="px-2 py-1 rounded bg-slate-900/70 border border-slate-800/80 font-mono text-[10.5px] text-amber-200">
                    {c.ppm.toFixed(1)} ppm ({c.carbon_type}{c.count > 1 ? ` ×${c.count}` : ""})
                  </span>
                ))}
              </div>
            </div>
          </div>

          {/* Answer Section: Draw 2D or Multiple Choice / Type */}
          <div className="bg-[#0d1424] border border-slate-800 rounded-xl p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-bold text-xs text-slate-100">
                {answerMode === "draw"
                  ? "Draw Your Proposed Unknown Structure"
                  : "Choose the Matching Structure (or type a SMILES / IUPAC name)"}
              </span>

              <div className="inline-flex items-center rounded-lg bg-slate-950 border border-slate-800 p-0.5 text-[11px]">
                <button
                  type="button"
                  onClick={() => setAnswerMode("draw")}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md font-semibold transition whitespace-nowrap ${
                    answerMode === "draw"
                      ? "bg-emerald-500/20 text-emerald-200 border border-emerald-500/40"
                      : "text-slate-400 hover:text-slate-200 border border-transparent"
                  }`}
                >
                  <PenTool className="w-3 h-3 shrink-0" />
                  Draw Answer (2D)
                </button>
                <button
                  type="button"
                  onClick={() => setAnswerMode("choice")}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md font-semibold transition whitespace-nowrap ${
                    answerMode === "choice"
                      ? "bg-cyan-500/20 text-cyan-200 border border-cyan-500/40"
                      : "text-slate-400 hover:text-slate-200 border border-transparent"
                  }`}
                >
                  <ListChecks className="w-3 h-3 shrink-0" />
                  Multiple Choice / Type
                </button>
              </div>
            </div>

            {answerMode === "draw" ? (
              <div className="space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                  <div className="flex flex-wrap items-center gap-2 font-mono">
                    <span className="px-2 py-0.5 rounded bg-slate-900 border border-slate-700 text-cyan-200">
                      Target: {activePuzzle.clues.formula}
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded border inline-flex items-center gap-1 ${
                        drawnFormula && drawnFormula === activePuzzle.clues.formula
                          ? "bg-emerald-500/15 border-emerald-500/45 text-emerald-200 font-semibold"
                          : "bg-slate-900 border-slate-700 text-slate-300"
                      }`}
                    >
                      {drawnFormula && drawnFormula === activePuzzle.clues.formula && (
                        <CheckCircle2 className="w-3 h-3 text-emerald-400 shrink-0" />
                      )}
                      Drawing: {drawnFormula || "Empty"}
                      {drawnMw !== null ? ` (${drawnMw} Da)` : ""}
                    </span>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setDrawSeedSmiles("");
                        setDrawnSmiles("");
                        setDrawnFormula("");
                        setDrawnMw(null);
                        setDrawLoadSeq((n) => n + 1);
                      }}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-slate-900 hover:bg-rose-500/20 border border-slate-700 hover:border-rose-500/40 text-slate-300 hover:text-rose-200 font-medium whitespace-nowrap"
                    >
                      <Eraser className="w-3 h-3 shrink-0" />
                      Clear
                    </button>
                    <div className="inline-flex items-center bg-slate-950 border border-slate-800 rounded-lg p-0.5 text-[10.5px]">
                      <button
                        type="button"
                        onClick={() => setDarkCanvas(true)}
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded font-medium ${
                          darkCanvas ? "bg-slate-700 text-slate-100" : "text-slate-400"
                        }`}
                      >
                        <Moon className="w-3 h-3" /> Dark
                      </button>
                      <button
                        type="button"
                        onClick={() => setDarkCanvas(false)}
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded font-medium ${
                          !darkCanvas ? "bg-slate-700 text-slate-100" : "text-slate-400"
                        }`}
                      >
                        <Sun className="w-3 h-3" /> Light
                      </button>
                    </div>
                  </div>
                </div>

                <OpenChemLibEditor
                  smiles={drawSeedSmiles}
                  loadSeq={drawLoadSeq}
                  darkCanvas={darkCanvas}
                  onChange={handleDrawChange}
                />

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[10.5px] font-mono text-slate-400 truncate max-w-[460px]">
                    {drawnSmiles ? `SMILES: ${drawnSmiles}` : "Sketch the structure using the toolbar on the left, then check your answer."}
                  </span>
                  <button
                    type="button"
                    disabled={checking || !drawnSmiles.trim()}
                    onClick={() => void submitAnswer(drawnSmiles)}
                    className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 disabled:opacity-45 text-slate-950 text-xs font-bold transition whitespace-nowrap shrink-0"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>{checking ? "Scoring..." : "Check My Drawing"}</span>
                  </button>
                </div>
              </div>
            ) : (
              <>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                  {activePuzzle.choices.map((ch) => {
                    const picked = selectedChoiceSmiles === ch.smiles;
                    return (
                      <button
                        key={ch.smiles}
                        type="button"
                        onClick={() => {
                          setSelectedChoiceSmiles(ch.smiles);
                          setCustomGuess("");
                        }}
                        className={`rounded-xl border p-2 flex flex-col items-center gap-1.5 transition ${
                          picked
                            ? "bg-emerald-500/15 border-emerald-400 text-emerald-100"
                            : "bg-slate-900/70 hover:bg-slate-800 border-slate-800 text-slate-300"
                        }`}
                      >
                        <div
                          className="mol-svg-dark w-full rounded-lg overflow-hidden border border-slate-800 flex items-center justify-center [&>svg]:max-h-[115px] [&>svg]:w-full"
                          dangerouslySetInnerHTML={{ __html: ch.svg }}
                        />
                        <span className="text-[11px] font-bold text-center">{ch.name}</span>
                      </button>
                    );
                  })}
                </div>

                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <input
                    type="text"
                    value={customGuess}
                    onChange={(e) => setCustomGuess(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") void submitAnswer();
                    }}
                    placeholder="Or enter SMILES / systematic IUPAC name (parsed by OPSIN)..."
                    className="flex-1 min-w-[220px] px-3 py-1.5 rounded-lg bg-slate-950 border border-slate-800 focus:border-emerald-500/50 focus:outline-none text-xs text-slate-100 placeholder:text-slate-500 font-mono"
                  />
                  <button
                    type="button"
                    disabled={checking || (!selectedChoiceSmiles && !customGuess.trim())}
                    onClick={() => void submitAnswer()}
                    className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 disabled:opacity-50 border border-emerald-500/45 text-emerald-200 text-xs font-bold transition whitespace-nowrap shrink-0"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>{checking ? "Checking..." : "Check Answer"}</span>
                  </button>
                </div>
              </>
            )}

            {err && <div className="text-xs text-rose-300">{err}</div>}

            {checkResult && (
              <div
                className={`rounded-xl border p-4 space-y-3 ${
                  checkResult.correct
                    ? "bg-emerald-500/12 border-emerald-500/45"
                    : "bg-amber-500/10 border-amber-500/40"
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 font-bold text-sm">
                    {checkResult.correct ? (
                      <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                    ) : (
                      <XCircle className="w-4 h-4 text-amber-400" />
                    )}
                    <span className={checkResult.correct ? "text-emerald-200" : "text-amber-200"}>
                      {checkResult.message}
                    </span>
                  </div>

                  {!checkResult.correct && !solutionRevealed && (
                    <button
                      type="button"
                      onClick={() => setSolutionRevealed(true)}
                      className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-600 text-slate-200 text-[11px] font-semibold whitespace-nowrap shrink-0"
                    >
                      <Eye className="w-3.5 h-3.5" />
                      <span>Reveal Solution</span>
                    </button>
                  )}

                  {(checkResult.correct || solutionRevealed) && (
                    <button
                      type="button"
                      onClick={() => onOpenInSpectra(checkResult.reveal_smiles, checkResult.reveal_name)}
                      className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-500/45 text-cyan-200 text-[11px] font-semibold whitespace-nowrap shrink-0"
                    >
                      <FlaskConical className="w-3.5 h-3.5" />
                      <span>Explore {checkResult.reveal_name} Full Spectra</span>
                    </button>
                  )}
                </div>

                {/* Closeness Meter */}
                {checkResult.similarity_pct != null && (
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-semibold text-slate-200 tabular-nums">
                          Structural Similarity: {Math.round(checkResult.similarity_pct)}%
                        </span>
                        {checkResult.guess_formula && (
                          <span
                            className={`px-2 py-0.5 rounded border text-[10px] font-mono ${
                              checkResult.formula_match
                                ? "bg-emerald-500/15 border-emerald-500/40 text-emerald-200"
                                : "bg-slate-900 border-slate-700 text-slate-300"
                            }`}
                          >
                            Formula {checkResult.formula_match ? "Match" : "Mismatch"}: {checkResult.guess_formula}
                          </span>
                        )}
                      </div>
                    </div>
                    <div className="w-full h-2 rounded-full bg-slate-900 overflow-hidden border border-slate-800">
                      <div
                        className={`h-full transition-all ${
                          checkResult.correct
                            ? "bg-emerald-400"
                            : checkResult.similarity_pct >= 60
                            ? "bg-cyan-400"
                            : "bg-amber-400"
                        }`}
                        style={{ width: `${Math.max(3, Math.min(100, checkResult.similarity_pct))}%` }}
                      />
                    </div>
                    {checkResult.feedback_hint && (
                      <p className="text-[11.5px] text-slate-200">{checkResult.feedback_hint}</p>
                    )}
                  </div>
                )}

                {(checkResult.correct || solutionRevealed) && (
                  <div className="flex flex-col sm:flex-row items-start gap-4 pt-2 border-t border-slate-800/70">
                    <div
                      className="mol-svg-dark rounded-lg border border-slate-800 p-1 shrink-0 [&>svg]:w-[210px] [&>svg]:h-[135px]"
                      dangerouslySetInnerHTML={{ __html: checkResult.reveal_svg }}
                    />
                    <div className="space-y-1.5 text-xs">
                      <div className="font-bold text-slate-100 text-sm">
                        {checkResult.reveal_name}{" "}
                        <span className="font-mono text-[10.5px] font-normal text-slate-400">
                          ({checkResult.reveal_smiles})
                        </span>
                      </div>
                      {audience !== "chemist" && (
                        <p className="text-slate-200 leading-relaxed">
                          <strong className="text-emerald-300">Why this fits (Plain English): </strong>
                          {checkResult.explanation_plain}
                        </p>
                      )}
                      {audience !== "plain" && (
                        <p className="text-slate-300 leading-relaxed font-mono text-[11px]">
                          <strong className="text-cyan-300 font-sans">Chemist Spectral Key: </strong>
                          {checkResult.explanation_chemist}
                        </p>
                      )}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
