import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  Loader2,
  MoveVertical,
  Pause,
  Play,
  Sparkles,
  Square,
  Video,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import { mollabApi } from "../api";
import type { FateSubTab, SafetySubTab, StoryLensId } from "../pages/profiler/shared";

export interface WalkthroughStepSpec {
  id: string;
  stage: string;
  title: string;
  bubbleText: string;
  nextHint: string;
  hash: string;
  selector: string;
  ensureSeed?: boolean;
  librarySubView?: "library" | "alerts" | "datasets" | "assays" | "iuclid" | "qsar";
  pbpkEngineMode?: "plant" | "translation" | "field" | "human";
  profilerLens?: {
    lens: StoryLensId;
    safetySubTab?: SafetySubTab;
    fateSubTab?: FateSubTab;
  };
}

export const WALKTHROUGH_STEPS: WalkthroughStepSpec[] = [
  {
    id: "home",
    stage: "START",
    title: "Home Launchpad & Persistent Context",
    bubbleText:
      "Every page keeps your Active Molecule (2,4-D), Working Set cohort tray, and Executive Dossier PDF pinned across the top workspace bar—alongside live GPU and dataset readiness.",
    nextHint: "Next: Screen & hop new scaffolds in Hit Discovery",
    hash: "#/mollab/home",
    selector: '[data-tour="global-header"]',
    ensureSeed: true,
  },
  {
    id: "discovery",
    stage: "DISCOVER",
    title: "Wide-Net Hit Discovery Funnel",
    bubbleText:
      "Start a New Screen Draft with BRICS scaffold hops, 127 HRAC/FRAC/IRAC MoA targets, custom datasets, patent exclusion filters, and inline Local QSAR Scoring—separate from Saved Campaigns below.",
    nextHint: "Next: Profile 2,4-D across 5 scientific lenses",
    hash: "#/mollab/discovery",
    selector: '[data-tour="discovery-funnel"]',
  },
  {
    id: "profiler_envelope",
    stage: "PROFILE",
    title: "Profiler (1 · Envelope) & Molecule Rail",
    bubbleText:
      "The sticky left Molecule Inspector Rail opens in 2D Sketch and keeps highlighted alerts and Triage Verdicts visible while you inspect Crop Protection Tice scores, Soil GUS/Koc, and pH-dependent LogD.",
    nextHint: "Next: Inspect IUCLID & OECD experimental evidence",
    hash: "#/mollab/profiler",
    selector: '[data-tour="profiler-main"]',
    ensureSeed: true,
    profilerLens: { lens: "envelope" },
  },
  {
    id: "profiler_safety",
    stage: "PROVENANCE",
    title: "Safety & Experimental Provenance Calibration",
    bubbleText:
      "Lens 3 unifies structural alerts, 44-endpoint GPU ADMET-AI, OECD QSAR Toolbox 4.9 profilers, and Predicted-vs-Measured checks tagging EXPERIMENTAL vs. IN SILICO provenance.",
    nextHint: "Next: Anchor Environmental Fate to measured lab studies",
    hash: "#/mollab/profiler",
    selector: '[data-tour="profiler-main"]',
    profilerLens: { lens: "safety", safetySubTab: "experimental" },
  },
  {
    id: "profiler_fate",
    stage: "FATE & REG",
    title: "Measured-Anchored Environmental Fate",
    bubbleText:
      "When Measured Anchors is enabled, Klimisch 1–2 IUCLID and OECD measurements override in silico Soil DT50, log Koc, and Aquatic EC50 inside the EU/EPA Tier-1 RQ simulator.",
    nextHint: "Next: Inspect raw IUCLID 6 (.i6z) OHT records",
    hash: "#/mollab/profiler",
    selector: '[data-tour="profiler-main"]',
    profilerLens: { lens: "fate_reg", fateSubTab: "fate" },
  },
  {
    id: "library_iuclid",
    stage: "DATA",
    title: "IUCLID 6 (.i6z) Dossier Ingestion",
    bubbleText:
      "Import real OECD Harmonised Template (OHT) XML archives—or reload the built-in 2,4-D training dossier—keeping Klimisch K1–K4 scores and GLP compliance attached to every endpoint.",
    nextHint: "Next: Test custom SMARTS substructure guardrails",
    hash: "#/mollab/library",
    selector: '[data-tour="library-panel"]',
    librarySubView: "iuclid",
  },
  {
    id: "library_smarts",
    stage: "ALERTS",
    title: "Custom Structural Alerts (SMARTS)",
    bubbleText:
      "Pick a Quick-Try Template or author custom RDKit SMARTS rules with live highlighted 2D verification—every enabled rule runs automatically in Profiler, Hit Discovery, and the Agent.",
    nextHint: "Next: Train & benchmark models in QSAR & ML Studio",
    hash: "#/mollab/library",
    selector: '[data-tour="library-panel"]',
    librarySubView: "alerts",
  },
  {
    id: "library_qsar",
    stage: "ML / QSAR",
    title: "QSAR & ML Models + Dual-Audience Verdict",
    bubbleText:
      "Now a dedicated sidebar workbench: load Klimisch 1–2 IUCLID/OECD rows, benchmark featurizers under Murcko Scaffold CV, inspect conformal 90% intervals, and read Plain English or Chemist model health.",
    nextHint: "Next: Inspect 3D docking, 2D PoseView & Batch Compare",
    hash: "#/mollab/qsar",
    selector: "main",
    librarySubView: "qsar",
  },
  {
    id: "docking",
    stage: "3D BINDING",
    title: "3D Pocket Zoom, 2D PoseView & Batch Compare",
    bubbleText:
      "Dock leads with Pocket Zoom 3D active sites, catalytic Fe²⁺ chelation checks, dark-canvas 2D PoseView contact maps, MMFF94 bound-pose strain, 10-analog Batch Compare, TSR ΔΔG scans, and Boltz-2 jobs.",
    nextHint: "Next: Simulate foliar uptake & plant biokinetics",
    hash: "#/mollab/docking",
    selector: "main",
  },
  {
    id: "pbpk",
    stage: "KINETICS",
    title: "PBPK & Agro Plant Biokinetics",
    bubbleText:
      "Compare systemic phloem trapping (Kleier Index), root xylem uptake (Briggs TSCF), and 6h rainfastness curves alongside multi-dose human PBPK—or overlay Top 5 Working Set compounds.",
    nextHint: "Next: Diagnose In Vitro → In Planta & Crop Safeners",
    hash: "#/mollab/pbpk",
    selector: "main",
    pbpkEngineMode: "plant",
  },
  {
    id: "pbpk_translation",
    stage: "IN PLANTA",
    title: "In Vitro → In Planta, Safeners & Field Lab",
    bubbleText:
      "Pinpoint the 6 physicochemical, vacuole, and detox barriers blocking greenhouse efficacy, pair crops with safeners, and test Field Lab hard-water AMS conditioning, resistance durability, and TFA plumes.",
    nextHint: "Next: Track findings in the Computational Lab Notebook",
    hash: "#/mollab/pbpk",
    selector: "main",
    pbpkEngineMode: "translation",
  },
  {
    id: "notebook",
    stage: "ELN",
    title: "Computational Lab Notebook (ELN)",
    bubbleText:
      "Capture 1-click verdict cards from any workbench with attached dark-canvas 2D structures, track Draft → Validated / Refuted hypotheses, and export Markdown notes or Project Book PDFs.",
    nextHint: "Next: Recall lab memory with the 23-Tool Discovery Agent",
    hash: "#/mollab/notebook",
    selector: "main",
  },
  {
    id: "agent",
    stage: "AI AGENT",
    title: "23-Tool Autonomous Discovery Agent",
    bubbleText:
      "Run multi-step workflows across RDKit, GPU ADMET-AI, 3D docking, In Planta translation, and Field Lab—plus live search_lab_notebook recall—using Cloud Gemini or Local GPU.",
    nextHint: "Next: Export Executive Dossier PDF & downstream packs",
    hash: "#/mollab/agent",
    selector: "main",
  },
  {
    id: "dossier",
    stage: "EXPORT",
    title: "Executive Dossier PDF & Working Set Packs",
    bubbleText:
      "Open the in-app Project Executive Dossier preview (with Experimental Evidence, OECD headlines, MMP tables, and Provenance Legend) or export Working Set ZIPs for CROs, CADD, or FOCUS/EPA.",
    nextHint: "Walkthrough complete — replay, record, or explore live!",
    hash: "#/mollab/home",
    selector: '[data-tour="dossier-btn"]',
    ensureSeed: true,
  },
];

interface HighlightRect {
  top: number;
  left: number;
  width: number;
  height: number;
}

interface Props {
  open: boolean;
  onClose: () => void;
  onNavigateStep: (step: WalkthroughStepSpec) => void;
}

const STUDIO_VOICES = [
  { id: "Sadaltager", label: "Sadaltager (Clear Guide)" },
  { id: "Sulafat", label: "Sulafat (Warm Presenter)" },
  { id: "Charon", label: "Charon (Calm Explainer)" },
  { id: "Kore", label: "Kore (Crisp Studio)" },
  { id: "Zephyr", label: "Zephyr (Bright Narrator)" },
  { id: "Aoede", label: "Aoede (Conversational)" },
] as const;

const VOICE_STORAGE_KEY = "mollab_walkthrough_voice_v1";

function hasSpeechSupport(): boolean {
  return typeof window !== "undefined" && "speechSynthesis" in window;
}

function pickBestVoice(synth: SpeechSynthesis): SpeechSynthesisVoice | null {
  const voices = synth.getVoices();
  if (!voices.length) return null;
  const preferredKeywords = ["Natural", "Google US English", "Aria", "Guy", "Jenny"];
  for (const kw of preferredKeywords) {
    const found = voices.find((v) => v.lang.startsWith("en") && v.name.includes(kw));
    if (found) return found;
  }
  return (
    voices.find((v) => v.lang === "en-US") ||
    voices.find((v) => v.lang === "en-GB") ||
    voices.find((v) => v.lang.startsWith("en")) ||
    null
  );
}

export const LiveWalkthroughPlayer: React.FC<Props> = ({
  open,
  onClose,
  onNavigateStep,
}) => {
  const [stepIdx, setStepIdx] = useState(0);
  const [autoPlay, setAutoPlay] = useState(true);
  const [voiceEnabled, setVoiceEnabled] = useState(true);
  const [studioVoice, setStudioVoice] = useState<string>(() => {
    try {
      return localStorage.getItem(VOICE_STORAGE_KEY) || "Sadaltager";
    } catch {
      return "Sadaltager";
    }
  });
  const [speaking, setSpeaking] = useState(false);
  const [loadingVoice, setLoadingVoice] = useState(false);
  const [voiceSource, setVoiceSource] = useState<"gemini" | "browser" | null>(null);
  const [bubbleDock, setBubbleDock] = useState<"center" | "bottom">("center");
  const [stepSeconds, setStepSeconds] = useState<6 | 9>(6);
  const [highlightRect, setHighlightRect] = useState<HighlightRect | null>(null);
  const [progressPct, setProgressPct] = useState(0);

  // Audio playback + client-side session blob cache for Gemini Studio TTS
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const audioUrlCacheRef = useRef<Map<string, string>>(new Map());
  const inflightFetchRef = useRef<Map<string, Promise<string>>>(new Map());

  // Built-in browser tab video recording state (MediaRecorder + getDisplayMedia)
  const [recording, setRecording] = useState(false);
  const [recSeconds, setRecSeconds] = useState(0);
  const [recNotice, setRecNotice] = useState<string | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<BlobPart[]>([]);
  const wasAutoStopRef = useRef(false);

  const step = WALKTHROUGH_STEPS[stepIdx] ?? WALKTHROUGH_STEPS[0];

  const cancelSpeech = useCallback(() => {
    if (audioRef.current) {
      try {
        audioRef.current.onplaying = null;
        audioRef.current.onended = null;
        audioRef.current.onerror = null;
        audioRef.current.pause();
        audioRef.current.currentTime = 0;
        audioRef.current.src = "";
      } catch {
        // ignore
      }
      audioRef.current = null;
    }
    if (hasSpeechSupport()) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // ignore
      }
    }
    setSpeaking(false);
    setLoadingVoice(false);
  }, []);

  const fetchStepAudioUrl = useCallback((targetIdx: number, voiceId: string): Promise<string> => {
    const targetStep = WALKTHROUGH_STEPS[targetIdx];
    if (!targetStep) {
      return Promise.reject(new Error("Invalid walkthrough step"));
    }
    const cacheKey = `${voiceId}::${targetStep.id}`;
    const existing = audioUrlCacheRef.current.get(cacheKey);
    if (existing) {
      return Promise.resolve(existing);
    }
    const pending = inflightFetchRef.current.get(cacheKey);
    if (pending) {
      return pending;
    }
    const spokenText = `${targetStep.title.replace(/·/g, ",")}. ${targetStep.bubbleText}`;
    const req = mollabApi
      .speakTts({
        text: spokenText,
        voice: voiceId,
        model: "gemini-3.8-flash-tts",
      })
      .then((blob) => {
        const objUrl = URL.createObjectURL(blob);
        audioUrlCacheRef.current.set(cacheKey, objUrl);
        return objUrl;
      })
      .finally(() => {
        inflightFetchRef.current.delete(cacheKey);
      });
    inflightFetchRef.current.set(cacheKey, req);
    return req;
  }, []);

  const handleVoiceChange = (nextVoice: string) => {
    setStudioVoice(nextVoice);
    try {
      localStorage.setItem(VOICE_STORAGE_KEY, nextVoice);
    } catch {
      // ignore
    }
  };

  const stopRecording = useCallback((saveFile = true) => {
    wasAutoStopRef.current = saveFile;
    try {
      if (recorderRef.current && recorderRef.current.state !== "inactive") {
        recorderRef.current.stop();
      } else if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
        setRecording(false);
      }
    } catch {
      setRecording(false);
    }
  }, []);

  // Reset to Step 1 + Auto-Play enabled whenever launched; clean up on close
  useEffect(() => {
    if (!open) {
      cancelSpeech();
      setAutoPlay(false);
      if (recorderRef.current && recorderRef.current.state !== "inactive") {
        stopRecording(false);
      }
      return;
    }
    setStepIdx(0);
    setAutoPlay(true);
    setRecNotice(null);
  }, [open, cancelSpeech, stopRecording]);

  useEffect(() => {
    const cachedUrls = audioUrlCacheRef.current;
    return () => {
      cancelSpeech();
      cachedUrls.forEach((url) => {
        try {
          URL.revokeObjectURL(url);
        } catch {
          // ignore
        }
      });
      cachedUrls.clear();
      if (recorderRef.current && recorderRef.current.state !== "inactive") {
        try {
          recorderRef.current.stop();
        } catch {
          // ignore
        }
      }
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
      }
    };
  }, [cancelSpeech]);

  // Trigger app navigation whenever step changes while open
  useEffect(() => {
    if (!open) return;
    onNavigateStep(step);
  }, [open, step, onNavigateStep]);

  // Measure target selector bounding box for live spotlight highlight
  useEffect(() => {
    if (!open || step.selector === "main") {
      setHighlightRect(null);
      return;
    }

    const updateRect = () => {
      try {
        const el = document.querySelector(step.selector);
        if (!el) {
          setHighlightRect(null);
          return;
        }
        const rect = el.getBoundingClientRect();
        if (rect.width < 12 || rect.height < 12) {
          setHighlightRect(null);
          return;
        }
        const pad = 6;
        const vw = window.innerWidth;
        const vh = window.innerHeight;
        const top = Math.max(4, rect.top - pad);
        const left = Math.max(4, rect.left - pad);
        const right = Math.min(vw - 4, rect.right + pad);
        const bottom = Math.min(vh - 4, rect.bottom + pad);
        if (bottom <= top || right <= left) {
          setHighlightRect(null);
          return;
        }
        setHighlightRect({
          top,
          left,
          width: right - left,
          height: bottom - top,
        });
      } catch {
        setHighlightRect(null);
      }
    };

    const t1 = window.setTimeout(updateRect, 140);
    const t2 = window.setTimeout(updateRect, 550);
    window.addEventListener("resize", updateRect);
    window.addEventListener("scroll", updateRect, true);
    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
      window.removeEventListener("resize", updateRect);
      window.removeEventListener("scroll", updateRect, true);
    };
  }, [open, step]);

  // Voice narration + synced Auto-Play advancement
  useEffect(() => {
    if (!open) {
      cancelSpeech();
      setProgressPct(0);
      return;
    }

    let cancelled = false;
    let advanced = false;
    let postSpeechTimer: number | null = null;
    let fallbackTimer: number | null = null;

    const advanceNow = () => {
      if (cancelled || advanced || !autoPlay) return;
      advanced = true;
      if (stepIdx < WALKTHROUGH_STEPS.length - 1) {
        setStepIdx((i) => i + 1);
      } else {
        setAutoPlay(false);
        if (recording) {
          stopRecording(true);
        }
      }
    };

    const spokenText = `${step.title.replace(/·/g, ",")}. ${step.bubbleText}`;
    const wordCount = spokenText.split(/\s+/).filter(Boolean).length;
    const estSpeechMs = Math.max(stepSeconds * 1000, Math.round((wordCount / 2.5) * 1000) + 1200);
    const activeDurationMs = voiceEnabled ? estSpeechMs : stepSeconds * 1000;

    // Progress bar animation synced to actual HTMLAudioElement playback when available
    let progressInterval: number | null = null;
    if (autoPlay) {
      const startMs = Date.now();
      setProgressPct(0);
      progressInterval = window.setInterval(() => {
        if (cancelled) return;
        const activeAudio = audioRef.current;
        if (activeAudio && Number.isFinite(activeAudio.duration) && activeAudio.duration > 0) {
          setProgressPct(Math.min(100, (activeAudio.currentTime / activeAudio.duration) * 100));
          return;
        }
        const elapsed = Date.now() - startMs;
        setProgressPct(Math.min(96, (elapsed / activeDurationMs) * 100));
      }, 100);
    } else {
      setProgressPct(0);
    }

    const startBrowserSpeechFallback = () => {
      if (cancelled) return;
      if (!hasSpeechSupport()) {
        setSpeaking(false);
        setVoiceSource(null);
        fallbackTimer = window.setTimeout(advanceNow, stepSeconds * 1000);
        return;
      }
      try {
        window.speechSynthesis.cancel();
        const utt = new SpeechSynthesisUtterance(spokenText);
        const voice = pickBestVoice(window.speechSynthesis);
        if (voice) utt.voice = voice;
        utt.rate = 1.02;
        utt.pitch = 1.0;

        utt.onstart = () => {
          if (!cancelled) {
            setVoiceSource("browser");
            setSpeaking(true);
          }
        };
        utt.onend = () => {
          if (cancelled) return;
          setSpeaking(false);
          if (autoPlay) {
            postSpeechTimer = window.setTimeout(advanceNow, 1000);
          }
        };
        utt.onerror = () => {
          if (cancelled) return;
          setSpeaking(false);
          if (autoPlay) {
            postSpeechTimer = window.setTimeout(advanceNow, stepSeconds * 1000);
          }
        };

        window.speechSynthesis.speak(utt);
        fallbackTimer = window.setTimeout(advanceNow, estSpeechMs + 4500);
      } catch {
        setSpeaking(false);
        fallbackTimer = window.setTimeout(advanceNow, stepSeconds * 1000);
      }
    };

    const shouldSpeak = voiceEnabled && autoPlay;
    if (shouldSpeak) {
      cancelSpeech();
      const cacheKey = `${studioVoice}::${step.id}`;
      const cachedHit = audioUrlCacheRef.current.has(cacheKey);
      if (!cachedHit) {
        setLoadingVoice(true);
      }

      fetchStepAudioUrl(stepIdx, studioVoice)
        .then((objUrl) => {
          if (cancelled) return;
          setLoadingVoice(false);
          const audio = new Audio(objUrl);
          audioRef.current = audio;

          audio.onplaying = () => {
            if (cancelled) return;
            setVoiceSource("gemini");
            setSpeaking(true);
            // Quietly pre-warm the next stop so transitions feel instantaneous
            if (stepIdx + 1 < WALKTHROUGH_STEPS.length) {
              void fetchStepAudioUrl(stepIdx + 1, studioVoice).catch(() => {});
            }
          };

          audio.onended = () => {
            if (cancelled) return;
            setSpeaking(false);
            if (audioRef.current === audio) {
              audioRef.current = null;
            }
            if (autoPlay) {
              postSpeechTimer = window.setTimeout(advanceNow, 950);
            }
          };

          audio.onerror = () => {
            if (cancelled) return;
            if (audioRef.current === audio) {
              audioRef.current = null;
            }
            setSpeaking(false);
            startBrowserSpeechFallback();
          };

          // Safety ceiling in case playback stalls
          fallbackTimer = window.setTimeout(advanceNow, estSpeechMs + 10000);
          void audio.play().catch(() => {
            if (!cancelled) {
              if (audioRef.current === audio) {
                audioRef.current = null;
              }
              setSpeaking(false);
              startBrowserSpeechFallback();
            }
          });
        })
        .catch(() => {
          if (cancelled) return;
          setLoadingVoice(false);
          startBrowserSpeechFallback();
        });
    } else {
      cancelSpeech();
      if (autoPlay) {
        fallbackTimer = window.setTimeout(advanceNow, stepSeconds * 1000);
      }
    }

    return () => {
      cancelled = true;
      if (progressInterval !== null) window.clearInterval(progressInterval);
      if (postSpeechTimer !== null) window.clearTimeout(postSpeechTimer);
      if (fallbackTimer !== null) window.clearTimeout(fallbackTimer);
      cancelSpeech();
    };
  }, [
    open,
    step,
    stepIdx,
    autoPlay,
    voiceEnabled,
    studioVoice,
    stepSeconds,
    recording,
    cancelSpeech,
    fetchStepAudioUrl,
    stopRecording,
  ]);

  // Recording elapsed timer
  useEffect(() => {
    if (!recording) {
      setRecSeconds(0);
      return;
    }
    const id = window.setInterval(() => setRecSeconds((s) => s + 1), 1000);
    return () => window.clearInterval(id);
  }, [recording]);

  const handleStartRecording = async () => {
    setRecNotice(null);
    if (!navigator.mediaDevices?.getDisplayMedia || typeof MediaRecorder === "undefined") {
      setRecNotice("Browser tab recording is unsupported here; use Auto-Play with an external screen recorder.");
      return;
    }
    try {
      let stream: MediaStream;
      try {
        stream = await navigator.mediaDevices.getDisplayMedia({
          video: { frameRate: 30 },
          audio: true,
          preferCurrentTab: true,
        } as DisplayMediaStreamOptions);
      } catch {
        stream = await navigator.mediaDevices.getDisplayMedia({
          video: { frameRate: 30 },
          audio: false,
          preferCurrentTab: true,
        } as DisplayMediaStreamOptions);
      }
      streamRef.current = stream;
      chunksRef.current = [];

      const preferredTypes = [
        "video/webm;codecs=vp9,opus",
        "video/webm;codecs=vp9",
        "video/webm;codecs=vp8",
        "video/webm",
      ];
      const mimeType = preferredTypes.find((t) => MediaRecorder.isTypeSupported(t)) || "";
      const recorder = mimeType
        ? new MediaRecorder(stream, { mimeType })
        : new MediaRecorder(stream);
      recorderRef.current = recorder;
      wasAutoStopRef.current = true;

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) {
          chunksRef.current.push(ev.data);
        }
      };

      recorder.onstop = () => {
        const shouldSave = wasAutoStopRef.current;
        if (streamRef.current) {
          streamRef.current.getTracks().forEach((t) => t.stop());
          streamRef.current = null;
        }
        setRecording(false);
        if (shouldSave && chunksRef.current.length > 0) {
          const blob = new Blob(chunksRef.current, { type: mimeType || "video/webm" });
          const url = URL.createObjectURL(blob);
          const a = document.createElement("a");
          a.href = url;
          a.download = "mollab-walkthrough.webm";
          a.click();
          URL.revokeObjectURL(url);
          setRecNotice("Saved mollab-walkthrough.webm");
        }
        chunksRef.current = [];
      };

      const videoTrack = stream.getVideoTracks()[0];
      if (videoTrack) {
        videoTrack.onended = () => {
          stopRecording(true);
        };
      }

      if (stepIdx >= WALKTHROUGH_STEPS.length - 1) {
        setStepIdx(0);
      }
      recorder.start(500);
      setRecording(true);
      setAutoPlay(true);
    } catch (err) {
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
      }
      setRecording(false);
      setRecNotice(
        err instanceof Error && err.name === "NotAllowedError"
          ? "Tab capture cancelled. Click Record again and select this MolLab tab."
          : "Could not start browser tab recording."
      );
    }
  };

  if (!open) return null;

  const isFirst = stepIdx === 0;
  const isLast = stepIdx === WALKTHROUGH_STEPS.length - 1;
  const recMins = String(Math.floor(recSeconds / 60)).padStart(2, "0");
  const recRem = String(recSeconds % 60).padStart(2, "0");

  const dockClass =
    bubbleDock === "center"
      ? "fixed top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 z-50 w-[460px] max-w-[calc(100vw-2rem)] shadow-[0_24px_70px_rgba(2,6,23,0.88)]"
      : "fixed bottom-5 left-1/2 -translate-x-1/2 z-50 w-[460px] max-w-[calc(100vw-2rem)] shadow-2xl shadow-cyan-950/70";

  return (
    <>
      {/* Non-blocking Spotlight Frame around the target section */}
      {highlightRect && (
        <div
          aria-hidden="true"
          style={{
            top: `${highlightRect.top}px`,
            left: `${highlightRect.left}px`,
            width: `${highlightRect.width}px`,
            height: `${highlightRect.height}px`,
          }}
          className="fixed z-40 pointer-events-none rounded-xl border-2 border-cyan-400/80 shadow-[0_0_28px_rgba(34,211,238,0.32)] transition-all duration-300"
        />
      )}

      {/* Floating Onscreen Flow Callout Bubble */}
      <aside
        aria-label="Live Guided Walkthrough"
        className={`${dockClass} rounded-2xl bg-[#0b1324]/95 backdrop-blur-md border border-cyan-400/55 overflow-hidden text-xs transition-all duration-300`}
      >
        {/* Top Accent & Auto-Play Progress Bar */}
        <div className="h-1.5 w-full bg-slate-800/90">
          <div
            style={{ width: `${autoPlay ? progressPct : ((stepIdx + 1) / WALKTHROUGH_STEPS.length) * 100}%` }}
            className="h-full bg-gradient-to-r from-emerald-400 to-cyan-400 transition-all duration-100"
          />
        </div>

        <div className="p-4 sm:p-5 space-y-3">
          {/* Bubble Header */}
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 flex-wrap">
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-cyan-500/20 border border-cyan-400/45 text-cyan-200 font-bold text-[10.5px] uppercase tracking-wider">
                <Sparkles className="w-3 h-3" />
                Step {stepIdx + 1} / {WALKTHROUGH_STEPS.length} · {step.stage}
              </span>
              {loadingVoice && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-cyan-500/15 border border-cyan-500/40 text-cyan-200 text-[10px] font-semibold">
                  <Loader2 className="w-3 h-3 animate-spin" />
                  Loading voice...
                </span>
              )}
              {speaking && !loadingVoice && (
                <span
                  title={
                    voiceSource === "gemini"
                      ? `Gemini 3.8 Studio Voice (${studioVoice})`
                      : "Browser Speech Synthesis fallback"
                  }
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-500/20 border border-emerald-500/45 text-emerald-200 text-[10px] font-semibold"
                >
                  <Volume2 className="w-3 h-3 animate-pulse" />
                  {voiceSource === "gemini" ? studioVoice : "Speaking"}
                </span>
              )}
              {recording && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-rose-500/20 border border-rose-500/50 text-rose-200 font-mono text-[10px] font-semibold">
                  <span className="w-1.5 h-1.5 rounded-full bg-rose-400 animate-pulse" />
                  REC {recMins}:{recRem}
                </span>
              )}
            </div>

            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => setVoiceEnabled((v) => !v)}
                title={voiceEnabled ? "Mute voice narration" : "Enable voice narration"}
                className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg border text-[10px] font-semibold transition ${
                  voiceEnabled
                    ? "bg-emerald-500/15 border-emerald-500/40 text-emerald-200 hover:bg-emerald-500/25"
                    : "bg-slate-900 border-slate-700 text-slate-400 hover:text-slate-200"
                }`}
              >
                {voiceEnabled ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
                <span>{voiceEnabled ? "Voice" : "Muted"}</span>
              </button>
              {voiceEnabled && (
                <select
                  aria-label="Narrator Voice"
                  value={studioVoice}
                  onChange={(e) => handleVoiceChange(e.target.value)}
                  className="px-1.5 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-[10px] text-slate-200 focus:outline-none focus:border-cyan-400"
                >
                  {STUDIO_VOICES.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.label}
                    </option>
                  ))}
                </select>
              )}
              <button
                type="button"
                onClick={() => setBubbleDock((d) => (d === "center" ? "bottom" : "center"))}
                title={bubbleDock === "center" ? "Dock bubble to bottom" : "Center bubble on screen"}
                className="p-1 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-300 hover:text-white transition"
              >
                <MoveVertical className="w-3.5 h-3.5" />
              </button>
              {!voiceEnabled && (
                <button
                  type="button"
                  onClick={() => setStepSeconds((s) => (s === 6 ? 9 : 6))}
                  title="Toggle auto-advance step duration (6s / 9s)"
                  className="px-1.5 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-[10px] text-slate-300 font-mono"
                >
                  {stepSeconds}s
                </button>
              )}
              <button
                type="button"
                onClick={onClose}
                title="Close walkthrough"
                className="p-1 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-400 hover:text-white transition"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {/* Step Title & Callout Narrative */}
          <div className="space-y-1.5">
            <h3 className="text-[15px] font-bold text-white tracking-tight leading-snug">
              {step.title}
            </h3>
            <p className="text-[12px] text-slate-300 leading-relaxed">
              {step.bubbleText}
            </p>
          </div>

          {/* Next-Step Flow Pill */}
          <div className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-emerald-500/10 border border-emerald-500/30 text-[11px] text-emerald-200 font-medium">
            <ArrowRight className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
            <span className="truncate">{step.nextHint}</span>
          </div>

          {/* Clickable Step Progress Dots */}
          <div className="flex items-center justify-center gap-1.5 pt-0.5">
            {WALKTHROUGH_STEPS.map((s, idx) => {
              const active = idx === stepIdx;
              const visited = idx < stepIdx;
              return (
                <button
                  key={s.id}
                  type="button"
                  title={`${idx + 1}. ${s.title}`}
                  onClick={() => setStepIdx(idx)}
                  className={`h-2 rounded-full transition-all ${
                    active
                      ? "w-6 bg-cyan-400"
                      : visited
                      ? "w-2 bg-emerald-400/70 hover:bg-emerald-300"
                      : "w-2 bg-slate-700 hover:bg-slate-500"
                  }`}
                />
              );
            })}
          </div>

          {/* Playback + Video Capture Controls */}
          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-800/90">
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={isFirst}
                onClick={() => setStepIdx((i) => Math.max(0, i - 1))}
                className="inline-flex items-center gap-0.5 px-2.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200 font-semibold text-[11px] disabled:opacity-40"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
                Back
              </button>
              <button
                type="button"
                onClick={() => {
                  setAutoPlay((p) => {
                    if (p) cancelSpeech();
                    return !p;
                  });
                }}
                className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border font-semibold text-[11px] transition ${
                  autoPlay
                    ? "bg-amber-500/20 hover:bg-amber-500/30 border-amber-500/45 text-amber-200"
                    : "bg-emerald-500/20 hover:bg-emerald-500/30 border-emerald-500/45 text-emerald-200"
                }`}
              >
                {autoPlay ? (
                  <>
                    <Pause className="w-3 h-3" /> Pause
                  </>
                ) : (
                  <>
                    <Play className="w-3 h-3" /> Auto-Play
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={() => {
                  if (isLast) {
                    if (recording) stopRecording(true);
                    onClose();
                  } else {
                    setStepIdx((i) => i + 1);
                  }
                }}
                className="inline-flex items-center gap-0.5 px-2.5 py-1.5 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-semibold text-[11px]"
              >
                {isLast ? "Finish" : "Next"}
                {!isLast && <ChevronRight className="w-3.5 h-3.5" />}
              </button>
            </div>

            {recording ? (
              <button
                type="button"
                onClick={() => stopRecording(true)}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-rose-500 hover:bg-rose-400 text-slate-950 font-semibold text-[11px]"
              >
                <Square className="w-3 h-3" />
                Stop &amp; Save
              </button>
            ) : (
              <button
                type="button"
                onClick={() => void handleStartRecording()}
                title="Record live browser walkthrough video (.webm)"
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/45 text-rose-200 font-semibold text-[11px] transition"
              >
                <Video className="w-3.5 h-3.5" />
                Record .webm
              </button>
            )}
          </div>

          {recNotice && (
            <div className="text-[10.5px] text-cyan-200 bg-slate-900/90 border border-slate-800 rounded-lg px-2.5 py-1.5">
              {recNotice}
            </div>
          )}
        </div>
      </aside>
    </>
  );
};
