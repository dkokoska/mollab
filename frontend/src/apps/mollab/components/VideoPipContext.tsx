import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import {
  ChevronDown,
  ChevronUp,
  ExternalLink,
  Film,
  GripHorizontal,
  Maximize2,
  Minimize2,
  PlayCircle,
  X,
} from "lucide-react";

export interface VideoPipTrack {
  title: string;
  source?: string;
  youtubeId?: string;
  videoUrl?: string;
  externalUrl?: string;
}

interface VideoPipContextValue {
  track: VideoPipTrack | null;
  openVideo: (next: VideoPipTrack) => void;
  closeVideo: () => void;
}

const VideoPipContext = createContext<VideoPipContextValue | null>(null);

export function useVideoPip(): VideoPipContextValue | null {
  return useContext(VideoPipContext);
}

function clampPos(x: number, y: number, width: number, height: number): { x: number; y: number } {
  const minPad = 8;
  const maxX = Math.max(minPad, window.innerWidth - width - minPad);
  const maxY = Math.max(minPad, window.innerHeight - Math.min(height, 48) - minPad);
  return {
    x: Math.min(Math.max(minPad, x), maxX),
    y: Math.min(Math.max(minPad, y), maxY),
  };
}

export const VideoPipProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [track, setTrack] = useState<VideoPipTrack | null>(null);
  const [expanded, setExpanded] = useState(false);
  const [minimized, setMinimized] = useState(false);
  const [pos, setPos] = useState<{ x: number; y: number } | null>(null);
  const [dragging, setDragging] = useState(false);
  const blobUrlRef = useRef<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const asideRef = useRef<HTMLElement | null>(null);
  const dragOffsetRef = useRef<{ dx: number; dy: number } | null>(null);

  const revokeBlob = useCallback(() => {
    if (blobUrlRef.current) {
      URL.revokeObjectURL(blobUrlRef.current);
      blobUrlRef.current = null;
    }
  }, []);

  useEffect(() => revokeBlob, [revokeBlob]);

  const clampCurrentPos = useCallback(() => {
    const el = asideRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const targetWidth = minimized
      ? rect.width
      : Math.min(expanded ? 640 : 380, window.innerWidth - 32);
    setPos((prev) => {
      if (!prev) return prev;
      const next = clampPos(prev.x, prev.y, targetWidth, rect.height);
      if (next.x === prev.x && next.y === prev.y) return prev;
      return next;
    });
  }, [expanded, minimized]);

  useEffect(() => {
    clampCurrentPos();
    const onResize = () => clampCurrentPos();
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, [clampCurrentPos, track]);

  const openVideo = useCallback(
    (next: VideoPipTrack) => {
      if (!next.videoUrl || next.videoUrl !== blobUrlRef.current) {
        revokeBlob();
      }
      setTrack(next);
      setMinimized(false);
    },
    [revokeBlob]
  );

  const closeVideo = useCallback(() => {
    revokeBlob();
    dragOffsetRef.current = null;
    setDragging(false);
    setPos(null);
    setTrack(null);
    setMinimized(false);
    setExpanded(false);
  }, [revokeBlob]);

  const handleHeaderPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    if ((e.target as HTMLElement).closest("button, a, input")) return;
    const el = asideRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    dragOffsetRef.current = {
      dx: e.clientX - rect.left,
      dy: e.clientY - rect.top,
    };
    setPos((prev) => prev ?? { x: rect.left, y: rect.top });
    setDragging(true);
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handleHeaderPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const offset = dragOffsetRef.current;
    const el = asideRef.current;
    if (!offset || !el) return;
    const rect = el.getBoundingClientRect();
    setPos(clampPos(e.clientX - offset.dx, e.clientY - offset.dy, rect.width, rect.height));
  };

  const endDrag = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragOffsetRef.current) return;
    dragOffsetRef.current = null;
    setDragging(false);
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
  };

  const handleOpenLocalFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    revokeBlob();
    const url = URL.createObjectURL(file);
    blobUrlRef.current = url;
    setTrack({
      title: file.name,
      source: "Local Recording",
      videoUrl: url,
    });
    setMinimized(false);
    e.target.value = "";
  };

  return (
    <VideoPipContext.Provider value={{ track, openVideo, closeVideo }}>
      {children}

      <input
        ref={fileInputRef}
        type="file"
        accept="video/webm,video/mp4,video/*"
        className="hidden"
        onChange={handleOpenLocalFile}
      />

      {track && (
        <aside
          ref={asideRef}
          aria-label="Floating video player"
          style={pos ? { left: pos.x, top: pos.y } : undefined}
          className={`fixed z-50 rounded-xl bg-[#0b1220] border border-cyan-500/40 shadow-2xl shadow-black/60 overflow-hidden ${
            pos ? "" : "bottom-4 right-4"
          } ${dragging ? "" : "transition-all"} ${
            minimized
              ? "w-auto max-w-[340px]"
              : expanded
              ? "w-[640px] max-w-[calc(100vw-2rem)]"
              : "w-[380px] max-w-[calc(100vw-2rem)]"
          }`}
        >
          {/* Compact Title / Control Bar */}
          <div
            onPointerDown={handleHeaderPointerDown}
            onPointerMove={handleHeaderPointerMove}
            onPointerUp={endDrag}
            onPointerCancel={endDrag}
            title="Drag to move video player"
            className="px-3 py-2 bg-slate-950/95 border-b border-slate-800 flex items-center justify-between gap-2 text-xs cursor-grab active:cursor-grabbing select-none touch-none"
          >
            <div className="flex items-center gap-2 min-w-0">
              <GripHorizontal className="w-3.5 h-3.5 text-slate-500 shrink-0" aria-hidden="true" />
              <PlayCircle className="w-3.5 h-3.5 text-rose-400 shrink-0" />
              <div className="min-w-0">
                <div className="font-semibold text-slate-100 truncate text-[11px]">
                  {track.title}
                </div>
                {!minimized && track.source && (
                  <div className="text-[10px] text-slate-400 truncate">{track.source}</div>
                )}
              </div>
            </div>

            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                title="Play a local .webm / .mp4 walkthrough recording"
                className="p-1 rounded hover:bg-slate-800 text-slate-400 hover:text-cyan-300 transition-colors"
              >
                <Film className="w-3.5 h-3.5" />
              </button>

              {track.externalUrl && (
                <a
                  href={track.externalUrl}
                  target="_blank"
                  rel="noreferrer"
                  title="Open on YouTube in a new tab"
                  className="p-1 rounded hover:bg-slate-800 text-slate-400 hover:text-sky-300 transition-colors"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              )}

              {!minimized && (
                <button
                  type="button"
                  onClick={() => setExpanded((v) => !v)}
                  title={expanded ? "Switch to mini player" : "Enlarge player"}
                  className="p-1 rounded hover:bg-slate-800 text-slate-400 hover:text-slate-100 transition-colors"
                >
                  {expanded ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
                </button>
              )}

              <button
                type="button"
                onClick={() => setMinimized((v) => !v)}
                title={minimized ? "Restore video" : "Minimize to pill"}
                className="p-1 rounded hover:bg-slate-800 text-slate-400 hover:text-slate-100 transition-colors"
              >
                {minimized ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
              </button>

              <button
                type="button"
                onClick={closeVideo}
                title="Close video player"
                className="p-1 rounded hover:bg-rose-500/20 text-slate-400 hover:text-rose-200 transition-colors"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {!minimized && (
            <div className={`bg-black aspect-video w-full ${dragging ? "pointer-events-none" : ""}`}>
              {track.youtubeId ? (
                <iframe
                  key={track.youtubeId}
                  src={`https://www.youtube-nocookie.com/embed/${track.youtubeId}?rel=0&modestbranding=1`}
                  title={track.title}
                  className="w-full h-full border-0"
                  allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                  allowFullScreen
                />
              ) : track.videoUrl ? (
                <video
                  key={track.videoUrl}
                  src={track.videoUrl}
                  controls
                  autoPlay
                  className="w-full h-full bg-black"
                />
              ) : null}
            </div>
          )}
        </aside>
      )}
    </VideoPipContext.Provider>
  );
};
