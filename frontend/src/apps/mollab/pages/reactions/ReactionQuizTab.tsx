import React, { useEffect, useMemo, useState } from "react";
import {
  ArrowRight,
  Award,
  BookOpen,
  CheckCircle2,
  Lightbulb,
  Search,
  Sparkles,
  XCircle,
} from "lucide-react";
import { mollabApi } from "../../api";
import type {
  ReactionQuizCheckResponse,
  ReactionQuizItem,
  ReactionTemplateMeta,
} from "../../types";

const RXN_QUIZ_SOLVED_KEY = "mollab_rxn_quiz_solved_v1";

interface Props {
  audience: "dual" | "plain" | "chemist";
  templates: ReactionTemplateMeta[];
  onLoadTemplateInSim: (template: ReactionTemplateMeta) => void;
}

export const ReactionQuizTab: React.FC<Props> = ({
  audience,
  templates,
  onLoadTemplateInSim,
}) => {
  const [quizzes, setQuizzes] = useState<ReactionQuizItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState<string | null>(null);
  const [activeId, setActiveId] = useState<string>("");
  const [diffFilter, setDiffFilter] = useState<string>("All");
  const [hintsShown, setHintsShown] = useState<number>(0);
  const [pickedSmiles, setPickedSmiles] = useState<string>("");
  const [customGuess, setCustomGuess] = useState<string>("");
  const [checking, setChecking] = useState(false);
  const [result, setResult] = useState<ReactionQuizCheckResponse | null>(null);

  const [atlasCategory, setAtlasCategory] = useState<string>("All");
  const [atlasSearch, setAtlasSearch] = useState<string>("");

  const [solved, setSolved] = useState<Record<string, boolean>>(() => {
    try {
      const raw = window.localStorage.getItem(RXN_QUIZ_SOLVED_KEY);
      return raw ? JSON.parse(raw) : {};
    } catch {
      return {};
    }
  });

  useEffect(() => {
    let active = true;
    setLoading(true);
    mollabApi
      .getReactionQuizzes()
      .then((res) => {
        if (!active) return;
        setQuizzes(res.quizzes || []);
        if (res.quizzes?.length) {
          setActiveId((prev) => prev || res.quizzes[0].id);
        }
      })
      .catch((e) => {
        if (active) setErr(e instanceof Error ? e.message : "Could not load quizzes.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const filteredQuizzes = useMemo(
    () =>
      diffFilter === "All"
        ? quizzes
        : quizzes.filter((q) => q.difficulty === diffFilter),
    [quizzes, diffFilter]
  );

  const activeQuiz = useMemo(
    () =>
      filteredQuizzes.find((q) => q.id === activeId) ??
      filteredQuizzes[0] ??
      quizzes[0] ??
      null,
    [filteredQuizzes, quizzes, activeId]
  );

  const selectQuiz = (qid: string) => {
    setActiveId(qid);
    setHintsShown(0);
    setPickedSmiles("");
    setCustomGuess("");
    setResult(null);
  };

  const submitAnswer = async () => {
    if (!activeQuiz) return;
    const guess = customGuess.trim() || pickedSmiles.trim();
    if (!guess) return;
    setChecking(true);
    setErr(null);
    try {
      const res = await mollabApi.checkReactionQuiz(activeQuiz.id, guess);
      setResult(res);
      if (res.correct) {
        setSolved((prev) => {
          const next = { ...prev, [activeQuiz.id]: true };
          try {
            window.localStorage.setItem(RXN_QUIZ_SOLVED_KEY, JSON.stringify(next));
          } catch {
            // ignore
          }
          return next;
        });
      }
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Could not check quiz answer.");
    } finally {
      setChecking(false);
    }
  };

  const solvedCount = quizzes.filter((q) => solved[q.id]).length;
  const atlasCategories = useMemo(
    () => ["All", ...Array.from(new Set(templates.map((t) => t.category)))],
    [templates]
  );
  const filteredTemplates = useMemo(() => {
    const q = atlasSearch.trim().toLowerCase();
    return templates.filter((t) => {
      if (atlasCategory !== "All" && t.category !== atlasCategory) return false;
      if (!q) return true;
      return (
        t.name.toLowerCase().includes(q) ||
        t.category.toLowerCase().includes(q) ||
        t.conditions.toLowerCase().includes(q) ||
        t.plain_english.toLowerCase().includes(q)
      );
    });
  }, [templates, atlasCategory, atlasSearch]);

  return (
    <div className="space-y-5">
      {/* Predict the Product Quiz */}
      <div className="bg-[#0d1424] border border-slate-800 rounded-xl p-4 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <Award className="w-4 h-4 text-amber-300" />
            <span className="font-bold text-xs text-slate-100">
              Predict the Major Product Challenge ({solvedCount} / {quizzes.length} Solved)
            </span>
            <div className="flex items-center gap-1 ml-2">
              {["All", "Beginner", "Intermediate", "Advanced"].map((lvl) => (
                <button
                  key={lvl}
                  type="button"
                  onClick={() => setDiffFilter(lvl)}
                  className={`px-2 py-0.5 rounded text-[10px] font-semibold transition ${
                    diffFilter === lvl
                      ? "bg-cyan-500/20 border border-cyan-400/50 text-cyan-200"
                      : "bg-slate-900 border border-slate-800 text-slate-400 hover:text-slate-200"
                  }`}
                >
                  {lvl}
                </button>
              ))}
            </div>
          </div>
          {activeQuiz && hintsShown < activeQuiz.hints.length && (
            <button
              type="button"
              onClick={() => setHintsShown((h) => Math.min(activeQuiz.hints.length, h + 1))}
              className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/40 text-amber-200 text-[11px] font-semibold whitespace-nowrap shrink-0"
            >
              <Lightbulb className="w-3.5 h-3.5" />
              <span>Hint ({hintsShown}/{activeQuiz.hints.length})</span>
            </button>
          )}
        </div>

        {loading && <div className="text-xs text-slate-400">Loading quizzes...</div>}

        {!loading && activeQuiz && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
            <div className="lg:col-span-3 space-y-2 max-h-[520px] overflow-y-auto pr-1">
              {filteredQuizzes.map((q) => {
                const isSel = q.id === activeQuiz.id;
                const isDone = Boolean(solved[q.id]);
                return (
                  <button
                    key={q.id}
                    type="button"
                    onClick={() => selectQuiz(q.id)}
                    className={`w-full text-left rounded-xl border p-2.5 space-y-1 transition ${
                      isSel
                        ? "bg-amber-500/15 border-amber-400 text-slate-100"
                        : "bg-slate-900/70 hover:bg-slate-800 border-slate-800 text-slate-300"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1 text-[10px]">
                      <span className="px-1.5 py-0.5 rounded bg-slate-950 border border-slate-700 text-cyan-200 font-bold">
                        {q.difficulty}
                      </span>
                      {isDone && (
                        <span className="text-emerald-300 font-bold inline-flex items-center gap-0.5">
                          <CheckCircle2 className="w-3 h-3" /> Solved
                        </span>
                      )}
                    </div>
                    <div className="font-bold text-[11.5px]">{q.title}</div>
                  </button>
                );
              })}
            </div>

            <div className="lg:col-span-9 space-y-3">
              {/* Reactant Scheme */}
              <div className="grid grid-cols-1 md:grid-cols-7 gap-2 items-center bg-slate-950/60 border border-slate-800 rounded-xl p-3">
                <div className="md:col-span-3 space-y-1">
                  <div className="text-[10.5px] font-bold text-cyan-300">
                    {activeQuiz.reactant_a.name}
                  </div>
                  <div
                    className="mol-svg-dark rounded-lg border border-slate-800 overflow-hidden flex items-center justify-center [&>svg]:max-h-[120px] [&>svg]:w-full"
                    dangerouslySetInnerHTML={{ __html: activeQuiz.reactant_a.svg }}
                  />
                </div>
                <div className="md:col-span-1 text-center space-y-1 py-2">
                  <div className="font-bold text-amber-300 text-sm">+</div>
                  <div className="text-[10px] font-mono text-slate-400 leading-snug">
                    {activeQuiz.conditions}
                  </div>
                  <ArrowRight className="w-4 h-4 text-emerald-300 mx-auto" />
                </div>
                <div className="md:col-span-3 space-y-1">
                  <div className="text-[10.5px] font-bold text-emerald-300">
                    {activeQuiz.reactant_b.name}
                  </div>
                  <div
                    className="mol-svg-dark rounded-lg border border-slate-800 overflow-hidden flex items-center justify-center [&>svg]:max-h-[120px] [&>svg]:w-full"
                    dangerouslySetInnerHTML={{ __html: activeQuiz.reactant_b.svg }}
                  />
                </div>
              </div>

              {hintsShown > 0 && (
                <div className="space-y-1.5">
                  {activeQuiz.hints.slice(0, hintsShown).map((h, i) => (
                    <div
                      key={i}
                      className="rounded-lg bg-amber-500/10 border-l-2 border-amber-400 px-3 py-1.5 text-[11px] text-amber-100"
                    >
                      <strong>Hint {i + 1}:</strong> {h}
                    </div>
                  ))}
                </div>
              )}

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {activeQuiz.choices.map((ch) => {
                  const sel = pickedSmiles === ch.smiles;
                  return (
                    <button
                      key={ch.smiles}
                      type="button"
                      onClick={() => {
                        setPickedSmiles(ch.smiles);
                        setCustomGuess("");
                      }}
                      className={`rounded-xl border p-2 flex flex-col items-center gap-1.5 transition ${
                        sel
                          ? "bg-emerald-500/15 border-emerald-400 text-emerald-100"
                          : "bg-slate-900/70 hover:bg-slate-800 border-slate-800 text-slate-300"
                      }`}
                    >
                      <div
                        className="mol-svg-dark w-full rounded-lg border border-slate-800 flex items-center justify-center [&>svg]:max-h-[110px] [&>svg]:w-full"
                        dangerouslySetInnerHTML={{ __html: ch.svg }}
                      />
                      <span className="text-[11px] font-bold text-center leading-snug">
                        {ch.name}
                      </span>
                    </button>
                  );
                })}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="text"
                  value={customGuess}
                  onChange={(e) => setCustomGuess(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") void submitAnswer();
                  }}
                  placeholder="Or type product SMILES / IUPAC name..."
                  className="flex-1 min-w-[220px] px-3 py-1.5 rounded-lg bg-slate-950 border border-slate-800 text-xs text-slate-100 font-mono focus:outline-none focus:border-emerald-500/50"
                />
                <button
                  type="button"
                  disabled={checking || (!pickedSmiles && !customGuess.trim())}
                  onClick={() => void submitAnswer()}
                  className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 disabled:opacity-50 border border-emerald-500/45 text-emerald-200 text-xs font-bold whitespace-nowrap shrink-0"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>{checking ? "Checking..." : "Check Product"}</span>
                </button>
              </div>

              {err && <div className="text-xs text-rose-300">{err}</div>}

              {result && (
                <div
                  className={`rounded-xl border p-3.5 space-y-2 ${
                    result.correct
                      ? "bg-emerald-500/12 border-emerald-500/45"
                      : "bg-amber-500/10 border-amber-500/40"
                  }`}
                >
                  <div className="flex items-center gap-2 font-bold text-xs">
                    {result.correct ? (
                      <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                    ) : (
                      <XCircle className="w-4 h-4 text-amber-400" />
                    )}
                    <span>{result.message}</span>
                  </div>
                  <div className="flex flex-col sm:flex-row gap-3 items-start">
                    <div
                      className="mol-svg-dark rounded-lg border border-slate-800 p-1 shrink-0 [&>svg]:w-[180px] [&>svg]:h-[115px]"
                      dangerouslySetInnerHTML={{ __html: result.reveal_svg }}
                    />
                    <div className="space-y-1 text-[11px]">
                      {audience !== "chemist" && (
                        <p className="text-slate-200">
                          <strong className="text-emerald-300">Plain English: </strong>
                          {result.explanation_plain}
                        </p>
                      )}
                      {audience !== "plain" && (
                        <p className="text-slate-300 font-mono text-[10.5px]">
                          <strong className="text-cyan-300 font-sans">Mechanism Key: </strong>
                          {result.explanation_chemist}
                        </p>
                      )}
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Named Reaction Reference Atlas */}
      <div className="bg-[#0d1424] border border-slate-800 rounded-xl p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 font-bold text-xs text-slate-100">
            <BookOpen className="w-4 h-4 text-cyan-300" />
            <span>
              Built-In ReactionSMARTS Atlas ({filteredTemplates.length} of {templates.length} Transformations)
            </span>
          </div>
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-500 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={atlasSearch}
              onChange={(e) => setAtlasSearch(e.target.value)}
              placeholder="Filter reactions or reagents..."
              className="pl-7 pr-2.5 py-1 rounded-lg bg-slate-950 border border-slate-800 text-[11px] text-slate-100 w-56 focus:outline-none focus:border-cyan-500/50"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {atlasCategories.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setAtlasCategory(cat)}
              className={`px-2.5 py-1 rounded-lg text-[10.5px] font-semibold transition ${
                atlasCategory === cat
                  ? "bg-cyan-500/20 border border-cyan-400/50 text-cyan-200"
                  : "bg-slate-900 border border-slate-800 text-slate-400 hover:text-slate-200"
              }`}
            >
              {cat}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-2.5">
          {filteredTemplates.map((t) => (
            <div
              key={t.id}
              className="rounded-xl bg-slate-900/65 border border-slate-800 p-3 flex flex-col justify-between gap-2"
            >
              <div className="space-y-1">
                <div className="flex items-center justify-between gap-1.5">
                  <span className="px-1.5 py-0.5 rounded bg-cyan-500/15 border border-cyan-500/35 text-cyan-200 text-[9.5px] font-bold">
                    {t.category}
                  </span>
                  <span className="text-[10px] font-mono text-slate-400">
                    {t.arity === 2 ? "2-Component" : "1-Component"}
                  </span>
                </div>
                <div className="font-bold text-xs text-slate-100">{t.name}</div>
                <div className="text-[10.5px] font-mono text-amber-300">{t.conditions}</div>
                {audience !== "chemist" && (
                  <p className="text-[11px] text-slate-300 leading-snug">{t.plain_english}</p>
                )}
                {audience !== "plain" && (
                  <p className="text-[10px] font-mono text-slate-400 leading-snug">{t.chemist_detail}</p>
                )}
              </div>
              <div className="flex items-center justify-between gap-2 pt-1 border-t border-slate-800/80">
                <span className="text-[10px] text-slate-400 truncate">{t.byproduct_label}</span>
                <button
                  type="button"
                  onClick={() => onLoadTemplateInSim(t)}
                  className="px-2 py-1 rounded bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/40 text-emerald-200 text-[10.5px] font-semibold whitespace-nowrap shrink-0"
                >
                  {t.example_a ? "Try Example in Sim" : "Use in Simulator"}
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
