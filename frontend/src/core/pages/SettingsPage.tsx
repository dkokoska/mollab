import React, { useEffect, useState } from "react";
import { CheckCircle2, Eye, EyeOff, KeyRound, Save, Wrench } from "lucide-react";
import { coreApi } from "../api";
import type { SystemSettingsResponse } from "../types";

interface Props {
  onSettingsSaved?: (updated: SystemSettingsResponse) => void;
}

export const SettingsPage: React.FC<Props> = ({ onSettingsSaved }) => {
  const [settings, setSettings] = useState<SystemSettingsResponse | null>(null);
  const [saving, setSaving] = useState(false);
  const [savedMsg, setSavedMsg] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [showGeminiKey, setShowGeminiKey] = useState(false);
  const [newGeminiKey, setNewGeminiKey] = useState("");
  const [clearGeminiKey, setClearGeminiKey] = useState(false);
  const [geminiModel, setGeminiModel] = useState("gemini-3.5-flash-lite");
  const [geminiLiveModel, setGeminiLiveModel] = useState("gemini-4-live");

  const loadSettings = () => {
    setErrorMsg(null);
    coreApi
      .getSystemSettings()
      .then((res) => {
        setSettings(res);
        setClearGeminiKey(false);
        setGeminiModel(res.gemini_model || "gemini-3.5-flash-lite");
        setGeminiLiveModel(res.gemini_live_model || "gemini-4-live");
      })
      .catch((err) => setErrorMsg(err instanceof Error ? err.message : "Failed to load settings"));
  };

  useEffect(() => {
    loadSettings();
  }, []);

  if (!settings) {
    if (errorMsg) {
      return (
        <div className="max-w-xl py-8 space-y-3">
          <div className="p-4 rounded-xl bg-rose-500/10 border border-rose-500/35 text-xs text-rose-300">
            {errorMsg}
          </div>
          <button
            type="button"
            onClick={loadSettings}
            className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs text-slate-200 font-medium"
          >
            Retry
          </button>
        </div>
      );
    }
    return <div className="py-10 text-center text-sm text-slate-400">Loading MolLab settings...</div>;
  }

  const handleSave = async () => {
    setSaving(true);
    setSavedMsg(false);
    setErrorMsg(null);
    try {
      const trimmedKey = newGeminiKey.trim();
      const updated = await coreApi.saveSystemSettings({
        gemini_api_key: clearGeminiKey ? undefined : trimmedKey || undefined,
        clear_gemini_api_key: clearGeminiKey,
        gemini_model: geminiModel,
        gemini_live_model: geminiLiveModel,
      });
      setSettings(updated);
      setNewGeminiKey("");
      setClearGeminiKey(false);
      setGeminiModel(updated.gemini_model || geminiModel);
      setGeminiLiveModel(updated.gemini_live_model || geminiLiveModel);
      setSavedMsg(true);
      onSettingsSaved?.(updated);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to save settings");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="max-w-3xl space-y-6">
      <div>
        <h1 className="text-xl font-bold text-slate-100 flex items-center gap-2">
          <Wrench className="w-5 h-5 text-emerald-400" />
          <span>MolLab Settings</span>
        </h1>
        <p className="text-xs text-slate-400 mt-1">
          Configure Gemini API credentials and model defaults used by Doc2Mol, Deep Research, Lead Lab, Copilot, and Live Voice.
        </p>
      </div>

      {errorMsg && (
        <div className="p-3 rounded-lg bg-rose-500/10 border border-rose-500/35 text-xs text-rose-300">
          {errorMsg}
        </div>
      )}

      <div className="bg-[#0d1424] border border-slate-800 rounded-xl p-5 space-y-4">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <KeyRound className="w-4 h-4 text-amber-400" />
            <h2 className="text-sm font-semibold text-slate-200">Gemini API Credentials &amp; Models</h2>
          </div>
          {settings.gemini_api_key_configured ? (
            <span className="inline-flex items-center gap-1 text-[11px] px-2 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-500/35 text-emerald-300">
              Configured ({settings.gemini_api_key_masked || "••••"})
            </span>
          ) : (
            <span className="inline-flex items-center gap-1 text-[11px] px-2 py-0.5 rounded-full bg-slate-800 border border-slate-700 text-slate-400">
              Not Set
            </span>
          )}
        </div>

        <div className="space-y-2">
          <label className="text-xs text-slate-400 block">
            {settings.gemini_api_key_configured ? "Replace Gemini API Key" : "Enter Gemini API Key"}
          </label>
          <div className="flex gap-2">
            <input
              type={showGeminiKey ? "text" : "password"}
              value={newGeminiKey}
              onChange={(e) => {
                setNewGeminiKey(e.target.value);
                setClearGeminiKey(false);
              }}
              placeholder={
                settings.gemini_api_key_configured
                  ? `Stored (${settings.gemini_api_key_masked}) — leave blank to keep existing`
                  : "Paste Gemini API key (AIza... / AQ...)"
              }
              className="flex-1 bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-xs text-slate-100 placeholder:text-slate-600 focus:outline-none focus:border-emerald-500"
            />
            <button
              type="button"
              onClick={() => setShowGeminiKey((v) => !v)}
              className="px-3 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-300"
              title={showGeminiKey ? "Hide API Key" : "Show API Key"}
            >
              {showGeminiKey ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
            </button>
          </div>

          {settings.gemini_api_key_configured && (
            <label className="inline-flex items-center gap-2 text-xs text-slate-400 cursor-pointer pt-1">
              <input
                type="checkbox"
                checked={clearGeminiKey}
                onChange={(e) => {
                  setClearGeminiKey(e.target.checked);
                  if (e.target.checked) setNewGeminiKey("");
                }}
                className="rounded border-slate-700 bg-slate-950"
              />
              <span>Clear stored Gemini API key on save</span>
            </label>
          )}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2 border-t border-slate-800/80">
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-slate-300 block">Default Gemini Model</label>
            <select
              value={geminiModel}
              onChange={(e) => setGeminiModel(e.target.value)}
              className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-xs text-slate-100 focus:outline-none focus:border-emerald-500"
            >
              {(settings.available_gemini_models || []).map((m) => (
                <option key={m.id} value={m.id}>
                  {m.label} ({m.tier})
                </option>
              ))}
            </select>
            <p className="text-[11px] text-slate-500">
              {(settings.available_gemini_models || []).find((m) => m.id === geminiModel)?.description || ""}
            </p>
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-medium text-slate-300 block">Gemini Live Voice Model</label>
            <select
              value={geminiLiveModel}
              onChange={(e) => setGeminiLiveModel(e.target.value)}
              className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-xs text-slate-100 focus:outline-none focus:border-emerald-500"
            >
              {(settings.available_gemini_live_models || []).map((m) => (
                <option key={m.id} value={m.id}>
                  {m.label} ({m.tier})
                </option>
              ))}
            </select>
            <p className="text-[11px] text-slate-500">
              Used when clicking Live Voice inside MedChem Agent.
            </p>
          </div>
        </div>
      </div>

      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={handleSave}
          disabled={saving}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold text-xs disabled:opacity-50 transition"
        >
          <Save className="w-4 h-4" />
          <span>{saving ? "Saving..." : "Save Settings"}</span>
        </button>
        {savedMsg && (
          <span className="inline-flex items-center gap-1 text-xs text-emerald-400">
            <CheckCircle2 className="w-4 h-4" />
            <span>Saved to mollab_settings.db</span>
          </span>
        )}
      </div>
    </div>
  );
};
