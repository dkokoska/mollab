import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import {
  ChevronDown,
  ChevronUp,
  ExternalLink,
  Film,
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

export const VideoPipProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [track, setTrack] = useState<VideoPipTrack | null>(null);
  const [expanded, setExpanded] = useState(false);
  const [minimized, setMinimized] = useState(false);
  const blobUrlRef = useRef<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const revokeBlob = useCallback(() => {
    if (blobUrlRef.current) {
      URL.revokeObjectURL(blobUrlRef.current);
      blobUrlRef.current = null;
    }
  }, []);

  useEffect(() => revokeBlob, [revokeBlob]);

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
    setTrack(null);
    setMinimized(false);
    setExpanded(false);
  }, [revokeBlob]);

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
          aria-label="Floating video player"
          className={`fixed bottom-4 right-4 z-50 rounded-xl bg-[#0b1220] border border-cyan-500/40 shadow-2xl shadow-black/60 overflow-hidden transition-all ${
            minimized
              ? "w-auto max-w-[340px]"
              : expanded
              ? "w-[640px] max-w-[calc(100vw-2rem)]"
              : "w-[380px] max-w-[calc(100vw-2rem)]"
          }`}
        >
          {/* Compact Title / Control Bar */}
          <div className="px-3 py-2 bg-slate-950/95 border-b border-slate-800 flex items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-2 min-w-0">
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
            <div className="bg-black aspect-video w-full">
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
