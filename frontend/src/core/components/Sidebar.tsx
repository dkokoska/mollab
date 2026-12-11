import React, { useState } from "react";
import { FlaskConical, PanelLeftClose, PanelLeftOpen, Wrench } from "lucide-react";
import type { AppNavItem } from "../types";

const COLLAPSE_STORAGE_KEY = "mollab_sidebar_collapsed_v1";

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
  const [collapsed, setCollapsed] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem(COLLAPSE_STORAGE_KEY) === "1";
    } catch {
      return false;
    }
  });

  const toggleCollapsed = () => {
    setCollapsed((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem(COLLAPSE_STORAGE_KEY, next ? "1" : "0");
      } catch {
        // ignore storage errors
      }
      return next;
    });
  };

  return (
    <aside
      className={`${
        collapsed ? "w-16" : "w-56"
      } shrink-0 border-r border-slate-800 bg-[#0d1424] flex flex-col justify-between sticky top-9 h-[calc(100vh-2.25rem)] overflow-y-auto overflow-x-hidden transition-[width] duration-200`}
    >
      <div>
        <div
          className={`border-b border-slate-800 h-14 px-2.5 flex items-center ${
            collapsed ? "justify-center" : "justify-between gap-1"
          }`}
        >
          {collapsed ? (
            <button
              type="button"
              onClick={toggleCollapsed}
              title="Expand sidebar"
              aria-label="Expand sidebar"
              className="w-10 h-10 flex items-center justify-center rounded-lg text-slate-300 hover:text-slate-100 hover:bg-slate-800/70 transition shrink-0"
            >
              <PanelLeftOpen className="w-4 h-4" />
            </button>
          ) : (
            <>
              <button
                type="button"
                title="MolLab Home"
                onClick={() => onNavigateHash("#/mollab/home")}
                className="flex items-center gap-2.5 min-w-0 flex-1 px-1 h-10 rounded-lg hover:bg-slate-800/50 transition text-left"
              >
                <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-emerald-400 to-teal-500 text-slate-950 flex items-center justify-center font-bold shrink-0">
                  <FlaskConical className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <div className="text-sm font-bold tracking-tight text-slate-100 truncate">
                    MolLab
                  </div>
                  <div className="text-[10px] text-slate-400 truncate">
                    Molecule Learning Center
                  </div>
                </div>
              </button>

              <button
                type="button"
                onClick={toggleCollapsed}
                title="Collapse sidebar"
                aria-label="Collapse sidebar"
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-100 hover:bg-slate-800/70 transition shrink-0"
              >
                <PanelLeftClose className="w-4 h-4" />
              </button>
            </>
          )}
        </div>

        <nav className="p-2.5 space-y-1">
          {navItems.map((item, idx) => {
            const active = !isSettingsActive && activeTab === item.id;
            const prevGroup = idx > 0 ? navItems[idx - 1].group : undefined;
            const showGroupHeader = Boolean(item.group && item.group !== prevGroup);

            return (
              <React.Fragment key={item.id}>
                {showGroupHeader && (
                  collapsed ? (
                    <div className="my-2 border-t border-slate-800/90" title={item.group} />
                  ) : (
                    <div className="px-2.5 pt-3 pb-1 text-[10px] font-bold uppercase tracking-wider text-slate-500">
                      {item.group}
                    </div>
                  )
                )}
                <button
                  type="button"
                  title={collapsed ? item.label : undefined}
                  onClick={() => onNavigateHash(item.hash)}
                  className={`w-full flex items-center ${
                    collapsed ? "justify-center px-2 py-2.5" : "justify-between px-2.5 py-2"
                  } rounded-lg text-[13px] font-medium text-left transition ${
                    active
                      ? "bg-emerald-500/15 text-emerald-300 border border-emerald-500/30"
                      : "text-slate-400 hover:text-slate-100 hover:bg-slate-800/70 border border-transparent"
                  }`}
                >
                  <span className="flex items-center gap-2.5 min-w-0">
                    <span className="shrink-0">{item.icon}</span>
                    {!collapsed && <span className="leading-snug text-left">{item.label}</span>}
                  </span>
                </button>
              </React.Fragment>
            );
          })}
        </nav>
      </div>

      <div className="mt-auto">
        {!isStandalone && (
          <div className="px-2.5 pb-3">
            <button
              type="button"
              title={collapsed ? "Settings" : undefined}
              onClick={() => onNavigateHash("#/settings")}
              className={`w-full flex items-center ${
                collapsed ? "justify-center px-2 py-2.5" : "justify-between px-2.5 py-2"
              } rounded-lg text-[13px] font-medium text-left transition ${
                isSettingsActive
                  ? "bg-emerald-500/15 text-emerald-300 border border-emerald-500/30"
                  : "text-slate-400 hover:text-slate-100 hover:bg-slate-800/70 border border-transparent"
              }`}
            >
              <span className="flex items-center gap-2.5 min-w-0">
                <span className="shrink-0">
                  <Wrench className="w-4 h-4" />
                </span>
                {!collapsed && <span className="leading-snug text-left">Settings</span>}
              </span>
            </button>
          </div>
        )}

        {!collapsed && (
          <div className="p-4 border-t border-slate-800/80 text-[11px] text-slate-500 space-y-1">
            <div>{isStandalone ? "Offline Learning Pack" : "Educational Sandbox"}</div>
            <div>{isStandalone ? "Non-Commercial · Offline HTML" : "Non-Commercial · Local GPU"}</div>
          </div>
        )}
      </div>
    </aside>
  );
};
