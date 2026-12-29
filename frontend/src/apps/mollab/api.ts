import { request } from "../../core/http";
import {
  exportPortableWorkspaceJson,
  getPortablePackInfo,
  importPortableWorkspaceJson,
  localMolLabApi,
  renderLocalDossierHtml,
  restoreSamplePack,
  startCleanWorkspace,
} from "./standalone/localApi";
import { apiPart01 } from "./api/part01";
import { apiPart02 } from "./api/part02";
import { apiPart03 } from "./api/part03";
import { apiPart04 } from "./api/part04";
import { apiPart05 } from "./api/part05";


import {
  DOMAIN_PROFILES,
  EXAMPLE_AGRO_ACTIVES,
  EXAMPLE_DRUGS,
  LOCAL_SYNONYMS_BY_NAME,
} from "./apiConstants";
export { DOMAIN_PROFILES, EXAMPLE_AGRO_ACTIVES, EXAMPLE_DRUGS };

import { IS_STANDALONE } from "./api/client";
export { IS_STANDALONE };

export const serverMolLabApi = {
  ...apiPart01,
  ...apiPart02,
  ...apiPart03,
  ...apiPart04,
  ...apiPart05,
};

export const mollabApi: typeof serverMolLabApi = IS_STANDALONE ? localMolLabApi : serverMolLabApi;

export async function getCompoundSynonyms(
  smiles: string,
  nameHint?: string
): Promise<{ synonyms: string[]; source: string }> {
  if (IS_STANDALONE) {
    const low = (nameHint || "").trim().toLowerCase();
    for (const [key, list] of Object.entries(LOCAL_SYNONYMS_BY_NAME)) {
      if (low.includes(key)) {
        return { synonyms: list, source: "curated" };
      }
    }
    return { synonyms: [], source: "standalone" };
  }
  return request<{ synonyms: string[]; source: string }>(
    `/api/mollab/synonyms?smiles=${encodeURIComponent(smiles)}`
  );
}

export { getPortablePackInfo };

export async function fetchDossierPackHtml(projectId?: number | ""): Promise<string> {
  if (IS_STANDALONE) {
    return renderLocalDossierHtml();
  }
  const qs = typeof projectId === "number" ? `?project_id=${projectId}` : "";
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 90_000);
  try {
    const resp = await fetch(`/api/mollab/export/dossier-pack${qs}`, {
      signal: controller.signal,
    });
    if (!resp.ok) {
      let detail = `Dossier export failed (${resp.status})`;
      try {
        const j = await resp.json();
        if (j?.detail) detail = String(j.detail);
      } catch {
        // ignore
      }
      throw new Error(detail);
    }
    return await resp.text();
  } catch (err) {
    if (err instanceof DOMException && err.name === "AbortError") {
      throw new Error("Dossier generation timed out");
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

export function openDossierPack(projectId?: number | ""): void {
  if (IS_STANDALONE) {
    const htmlStr = renderLocalDossierHtml();
    const win = window.open("", "_blank");
    if (win) {
      win.document.open();
      win.document.write(htmlStr);
      win.document.close();
    }
    return;
  }
  const qs = typeof projectId === "number" ? `?project_id=${projectId}` : "";
  window.open(`/api/mollab/export/dossier-pack${qs}`, "_blank", "noopener");
}

export function downloadWorkspaceSnapshot(): void {
  const jsonText = exportPortableWorkspaceJson();
  const blob = new Blob([jsonText], { type: "application/json;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `mollab-workspace-${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  URL.revokeObjectURL(url);
}

export async function importWorkspaceSnapshot(file: File): Promise<void> {
  const text = await file.text();
  importPortableWorkspaceJson(text);
}

export function restorePortablePack(): void {
  restoreSamplePack();
}

export function startCleanPortableWorkspace(): void {
  startCleanWorkspace();
}
