import React, { useState } from "react";
import {
  BookOpen,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  GraduationCap,
  Play,
  PlayCircle,
} from "lucide-react";
import type { WatchReadItem, WatchReadKind } from "../watchReadData";
import { useVideoPip } from "./VideoPipContext";

interface Props {
  title?: string;
  items: WatchReadItem[];
  defaultOpen?: boolean;
}

const KIND_STYLE: Record<WatchReadKind, { pillClass: string; ctaLabel: string }> = {
  video: {
    pillClass: "bg-rose-500/15 border-rose-500/40 text-rose-200",
    ctaLabel: "Play Here",
  },
  paper: {
    pillClass: "bg-emerald-500/15 border-emerald-500/40 text-emerald-200",
    ctaLabel: "Read DOI",
  },
  reference: {
    pillClass: "bg-sky-500/15 border-sky-500/40 text-sky-200",
    ctaLabel: "Open Guide",
  },
};

export const WatchReadStrip: React.FC<Props> = ({
  title = "Watch & Read Companions",
  items,
  defaultOpen = false,
}) => {
  const [open, setOpen] = useState(defaultOpen);
  const pip = useVideoPip();

  if (!items || items.length === 0) return null;

  const videoCount = items.filter((i) => i.kind === "video").length;
  const readCount = items.length - videoCount;

  return (
    <div className="bg-[#0d1424] border border-slate-800 rounded-xl overflow-hidden text-xs">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="w-full px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 hover:bg-slate-900/60 transition-colors text-left"
      >
        <div className="flex flex-wrap items-center gap-2 min-w-0">
          <GraduationCap className="w-4 h-4 text-cyan-300 shrink-0" />
          <span className="font-semibold text-slate-200">{title}</span>
          {videoCount > 0 && (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-rose-500/15 border border-rose-500/35 text-[10px] font-semibold text-rose-200">
              <PlayCircle className="w-3 h-3 shrink-0" />
              {videoCount} Video{videoCount > 1 ? "s" : ""}
            </span>
          )}
          {readCount > 0 && (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-sky-500/15 border border-sky-500/35 text-[10px] font-semibold text-sky-200">
              <BookOpen className="w-3 h-3 shrink-0" />
              {readCount} Open Paper{readCount > 1 ? "s" : ""} / Guide{readCount > 1 ? "s" : ""}
            </span>
          )}
        </div>
        <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-cyan-300 shrink-0">
          <span>{open ? "Hide" : "Show"}</span>
          {open ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
        </span>
      </button>

      {open && (
        <div className="p-3.5 pt-2 border-t border-slate-800/80 grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-2.5">
          {items.map((item) => {
            const style = KIND_STYLE[item.kind];
            const canEmbed = item.kind === "video" && Boolean(item.youtubeId) && Boolean(pip);

            if (canEmbed) {
              return (
                <div
                  key={item.id}
                  onClick={() =>
                    pip!.openVideo({
                      title: item.title,
                      source: item.source,
                      youtubeId: item.youtubeId,
                      externalUrl: item.url,
                    })
                  }
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      pip!.openVideo({
                        title: item.title,
                        source: item.source,
                        youtubeId: item.youtubeId,
                        externalUrl: item.url,
                      });
                    }
                  }}
                  className="group cursor-pointer rounded-lg bg-slate-900/75 hover:bg-slate-900 border border-slate-800 hover:border-rose-500/45 p-3 flex flex-col justify-between gap-2 transition-colors"
                >
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center justify-between gap-1.5 text-[10px]">
                      <span className={`px-1.5 py-0.5 rounded border font-semibold ${style.pillClass}`}>
                        {item.badge}
                      </span>
                      <span className="text-slate-400 truncate max-w-[170px]">{item.source}</span>
                    </div>
                    <div className="font-semibold text-slate-100 group-hover:text-rose-200 leading-snug">
                      {item.title}
                    </div>
                    <p className="text-[11px] text-slate-400 leading-relaxed line-clamp-2">
                      {item.summary}
                    </p>
                  </div>

                  <div className="flex items-center justify-between gap-2 text-[10.5px]">
                    <span className="inline-flex items-center gap-1 font-semibold text-rose-300">
                      <Play className="w-3 h-3 shrink-0" />
                      <span>Play Here</span>
                    </span>
                    <a
                      href={item.url}
                      target="_blank"
                      rel="noreferrer"
                      onClick={(e) => e.stopPropagation()}
                      title="Open on YouTube in a new tab"
                      className="inline-flex items-center gap-1 text-slate-400 hover:text-sky-300 transition-colors"
                    >
                      <span>Open</span>
                      <ExternalLink className="w-3 h-3 shrink-0" />
                    </a>
                  </div>
                </div>
              );
            }

            return (
              <a
                key={item.id}
                href={item.url}
                target="_blank"
                rel="noreferrer"
                className="group rounded-lg bg-slate-900/75 hover:bg-slate-900 border border-slate-800 hover:border-cyan-500/45 p-3 flex flex-col justify-between gap-2 transition-colors"
              >
                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-center justify-between gap-1.5 text-[10px]">
                    <span className={`px-1.5 py-0.5 rounded border font-semibold ${style.pillClass}`}>
                      {item.badge}
                    </span>
                    <span className="text-slate-400 truncate max-w-[170px]">{item.source}</span>
                  </div>
                  <div className="font-semibold text-slate-100 group-hover:text-cyan-200 leading-snug">
                    {item.title}
                  </div>
                  <p className="text-[11px] text-slate-400 leading-relaxed line-clamp-2">
                    {item.summary}
                  </p>
                </div>

                <div className="flex items-center justify-end gap-1 text-[10.5px] font-semibold text-cyan-300">
                  <span>{style.ctaLabel}</span>
                  <ExternalLink className="w-3 h-3 shrink-0" />
                </div>
              </a>
            );
          })}
        </div>
      )}
    </div>
  );
};
