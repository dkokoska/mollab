import React from "react";

export type AlphaTabDotTone = "amber" | "emerald" | "rose" | "cyan";

export interface AlphaTabItem<T extends string = string> {
  id: T;
  label: string;
  icon?: React.ReactNode;
  badge?: string | number | null;
  dot?: AlphaTabDotTone | null;
  title?: string;
  disabled?: boolean;
}

const DOT_TONES: Record<AlphaTabDotTone, string> = {
  amber: "bg-amber-400",
  emerald: "bg-emerald-400",
  rose: "bg-rose-400",
  cyan: "bg-cyan-400",
};

interface PageTabBarProps<T extends string> {
  tabs: AlphaTabItem<T>[];
  activeId: T;
  onChange: (id: T) => void;
  rightSlot?: React.ReactNode;
  ariaLabel?: string;
  className?: string;
  wrap?: boolean;
  compact?: boolean;
}

export function PageTabBar<T extends string>({
  tabs,
  activeId,
  onChange,
  rightSlot,
  ariaLabel = "Page sections",
  className = "",
  wrap = false,
  compact = false,
}: PageTabBarProps<T>) {
  return (
    <div
      className={`flex flex-wrap items-end justify-between gap-2 border-b border-slate-800/90 ${className}`}
    >
      <div
        role="tablist"
        aria-label={ariaLabel}
        className={
          wrap
            ? "flex flex-wrap items-center gap-1.5 pb-2"
            : "flex items-center gap-1 overflow-x-auto no-scrollbar -mb-px"
        }
      >
        {tabs.map((tab) => {
          const active = tab.id === activeId;
          const hasBadge =
            tab.badge !== undefined && tab.badge !== null && tab.badge !== "";
          const sizeCls = compact
            ? "px-2.5 py-2 text-[11.5px] gap-1.5"
            : "px-3 py-2.5 text-[12.5px] gap-2";
          const shapeStateCls = wrap
            ? active
              ? "rounded-md bg-slate-800/75 text-slate-50 font-semibold border border-slate-700/80 border-b-2 border-b-cyan-400"
              : "rounded-md bg-transparent text-slate-400 font-medium hover:text-slate-100 hover:bg-slate-800/40 border border-transparent"
            : active
            ? "rounded-t-lg bg-slate-800/45 text-slate-50 font-semibold border-t border-x border-slate-800/80 border-b-2 border-b-cyan-400"
            : "rounded-t-lg bg-transparent text-slate-400 font-medium hover:text-slate-100 hover:bg-slate-800/35 border border-transparent";
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={active}
              disabled={tab.disabled}
              title={tab.title}
              onClick={() => onChange(tab.id)}
              className={`relative inline-flex items-center ${sizeCls} ${shapeStateCls} whitespace-nowrap shrink-0 transition focus:outline-none focus-visible:ring-1 focus-visible:ring-cyan-400/70 disabled:opacity-45 disabled:cursor-not-allowed`}
            >
              {tab.icon && (
                <span
                  className={`shrink-0 ${
                    active ? "text-cyan-300" : "text-slate-400"
                  }`}
                >
                  {tab.icon}
                </span>
              )}
              <span>{tab.label}</span>
              {hasBadge && (
                <span
                  className={`px-1.5 py-0.5 rounded text-[10px] font-medium leading-none tabular-nums ${
                    active
                      ? "bg-slate-950/70 text-slate-200"
                      : "bg-slate-900/60 text-slate-400"
                  }`}
                >
                  {tab.badge}
                </span>
              )}
              {tab.dot && (
                <span
                  className={`w-2 h-2 rounded-full shrink-0 ${DOT_TONES[tab.dot]}`}
                  aria-hidden="true"
                />
              )}
            </button>
          );
        })}
      </div>

      {rightSlot && <div className="pb-2 flex items-center gap-2">{rightSlot}</div>}
    </div>
  );
}

interface SubTabBarProps<T extends string> {
  tabs: AlphaTabItem<T>[];
  activeId: T;
  onChange: (id: T) => void;
  rightSlot?: React.ReactNode;
  ariaLabel?: string;
  className?: string;
}

export function SubTabBar<T extends string>({
  tabs,
  activeId,
  onChange,
  rightSlot,
  ariaLabel = "Subsection navigation",
  className = "",
}: SubTabBarProps<T>) {
  return (
    <div
      className={`flex flex-wrap items-center justify-between gap-2 border-b border-slate-800/60 ${className}`}
    >
      <div
        role="tablist"
        aria-label={ariaLabel}
        className="flex flex-wrap items-center gap-0.5 -mb-px"
      >
        {tabs.map((tab) => {
          const active = tab.id === activeId;
          const hasBadge =
            tab.badge !== undefined && tab.badge !== null && tab.badge !== "";
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={active}
              disabled={tab.disabled}
              title={tab.title}
              onClick={() => onChange(tab.id)}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-[11.5px] whitespace-nowrap shrink-0 transition focus:outline-none focus-visible:ring-1 focus-visible:ring-cyan-400/60 disabled:opacity-45 border-b-2 ${
                active
                  ? "border-b-cyan-400 text-slate-50 font-semibold bg-slate-800/35"
                  : "border-b-transparent text-slate-400 font-medium hover:text-slate-100 hover:bg-slate-800/25"
              }`}
            >
              {tab.icon && (
                <span className={active ? "text-cyan-300" : "text-slate-500"}>
                  {tab.icon}
                </span>
              )}
              <span>{tab.label}</span>
              {hasBadge && (
                <span
                  className={`px-1.5 py-0 rounded text-[9.5px] font-mono tabular-nums ${
                    active ? "bg-slate-950/70 text-slate-200" : "text-slate-500"
                  }`}
                >
                  {tab.badge}
                </span>
              )}
              {tab.dot && (
                <span
                  className={`w-1.5 h-1.5 rounded-full shrink-0 ${DOT_TONES[tab.dot]}`}
                  aria-hidden="true"
                />
              )}
            </button>
          );
        })}
      </div>

      {rightSlot && <div className="flex items-center gap-2">{rightSlot}</div>}
    </div>
  );
}
