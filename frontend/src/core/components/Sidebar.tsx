import React from "react";
import { FlaskConical, Wrench } from "lucide-react";
import type { AppNavItem } from "../types";

interface Props {
  navItems: AppNavItem[];
  activeTab: string;
  isSettingsActive: boolean;
  isStandalone?: boolean;
  onNavigateHash: (hash: string) => void;
}

export const Sidebar: React.FC<Props> = ({
  navItems,
  activeTab,
  isSettingsActive,
  isStandalone = false,
  onNavigateHash,
}) => {
  return (
    <aside className="w-56 shrink-0 border-r border-slate-800 bg-[#0d1424] flex flex-col justify-between sticky top-0 h-screen overflow-y-auto">
      <div>
        <div className="border-b border-slate-800">
          <button
            type="button"
            onClick={() => onNavigateHash("#/mollab/profiler")}
            className="w-full h-14 px-3.5 flex items-center gap-2.5 hover:bg-slate-800/50 transition text-left"
          >
            <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-emerald-400 to-teal-500 text-slate-950 flex items-center justify-center font-bold shrink-0">
              <FlaskConical className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <div className="text-sm font-bold tracking-tight text-slate-100 truncate">
                MolLab
              </div>
              <div className="text-[10px] text-slate-400 truncate">
                In Silico ADME, PBPK &amp; Discovery
              </div>
            </div>
          </button>
        </div>

        <nav className="p-3 space-y-1">
          {navItems.map((item) => {
            const active = !isSettingsActive && activeTab === item.id;
            return (
              <button
                key={item.id}
                onClick={() => onNavigateHash(item.hash)}
                className={`w-full flex items-center justify-between px-2.5 py-2 rounded-lg text-[13px] font-medium text-left transition ${
                  active
                    ? "bg-emerald-500/15 text-emerald-300 border border-emerald-500/30"
                    : "text-slate-400 hover:text-slate-100 hover:bg-slate-800/70 border border-transparent"
                }`}
              >
                <span className="flex items-center gap-2.5 min-w-0">
                  <span className="shrink-0">{item.icon}</span>
                  <span className="leading-snug text-left">{item.label}</span>
                </span>
              </button>
            );
          })}
        </nav>
      </div>

      <div className="mt-auto">
        {!isStandalone && (
          <div className="px-3 pb-3">
            <button
              onClick={() => onNavigateHash("#/settings")}
              className={`w-full flex items-center justify-between px-2.5 py-2 rounded-lg text-[13px] font-medium text-left transition ${
                isSettingsActive
                  ? "bg-emerald-500/15 text-emerald-300 border border-emerald-500/30"
                  : "text-slate-400 hover:text-slate-100 hover:bg-slate-800/70 border border-transparent"
              }`}
            >
              <span className="flex items-center gap-2.5 min-w-0">
                <span className="shrink-0">
                  <Wrench className="w-4 h-4" />
                </span>
                <span className="leading-snug text-left">Settings</span>
              </span>
            </button>
          </div>
        )}

        <div className="p-4 border-t border-slate-800/80 text-[11px] text-slate-500 space-y-1">
          <div>{isStandalone ? "MolLab Portable Pack" : "MolLab Standalone"}</div>
          <div>{isStandalone ? "Offline HTML + Live PBPK" : "Local SQLite + RTX GPU"}</div>
        </div>
      </div>
    </aside>
  );
};
