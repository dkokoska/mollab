import { sanitizeSvgMarkup } from "../../components/SafeSvg";
import type { NotebookEntryRecord } from "../../types";

const STATUS_LABELS: Record<string, string> = {
  draft: "Draft",
  active_hypothesis: "Active Hypothesis",
  validated: "Validated",
  refuted: "Refuted",
  decision: "Decision",
};

const CATEGORY_LABELS: Record<string, string> = {
  agent_answer: "Agent Answer",
  lab_note: "Lab Note",
  hypothesis: "Hypothesis",
};

function escapeHtml(raw: string): string {
  return String(raw || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function inlineMdToHtml(raw: string): string {
  let out = escapeHtml(raw);
  out = out.replace(/`([^`]+)`/g, "<code>$1</code>");
  out = out.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
  out = out.replace(/\*([^*]+)\*/g, "<em>$1</em>");
  out = out.replace(
    /\[([^\]]+)\]\((https?:\/\/[^)]+)\)/g,
    '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>'
  );
  return out;
}

function markdownToPrintHtml(md: string): string {
  const lines = String(md || "").replace(/\r\n/g, "\n").split("\n");
  const out: string[] = [];
  let inList = false;
  let inCode = false;
  let codeLines: string[] = [];

  const closeList = () => {
    if (inList) {
      out.push("</ul>");
      inList = false;
    }
  };

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (line.trim().startsWith("```")) {
      closeList();
      if (!inCode) {
        inCode = true;
        codeLines = [];
      } else {
        out.push(`<pre class="code-block"><code>${escapeHtml(codeLines.join("\n"))}</code></pre>`);
        inCode = false;
      }
      continue;
    }
    if (inCode) {
      codeLines.push(line);
      continue;
    }

    const trimmed = line.trim();
    if (!trimmed) {
      closeList();
      continue;
    }

    // Markdown table block
    if (
      trimmed.startsWith("|") &&
      i + 1 < lines.length &&
      /^\s*\|[\s:|-]+\|\s*$/.test(lines[i + 1])
    ) {
      closeList();
      const headers = trimmed
        .slice(1, -1)
        .split("|")
        .map((c) => c.trim());
      i += 2;
      const bodyRows: string[][] = [];
      while (i < lines.length && lines[i].trim().startsWith("|")) {
        const cols = lines[i]
          .trim()
          .slice(1, -1)
          .split("|")
          .map((c) => c.trim());
        bodyRows.push(cols);
        i++;
      }
      i--;
      out.push("<table><thead><tr>");
      for (const h of headers) out.push(`<th>${inlineMdToHtml(h)}</th>`);
      out.push("</tr></thead><tbody>");
      for (const row of bodyRows) {
        out.push("<tr>");
        for (const c of row) out.push(`<td>${inlineMdToHtml(c)}</td>`);
        out.push("</tr>");
      }
      out.push("</tbody></table>");
      continue;
    }

    if (trimmed.startsWith("### ")) {
      closeList();
      out.push(`<h4>${inlineMdToHtml(trimmed.slice(4))}</h4>`);
      continue;
    }
    if (trimmed.startsWith("## ")) {
      closeList();
      out.push(`<h3>${inlineMdToHtml(trimmed.slice(3))}</h3>`);
      continue;
    }
    if (trimmed.startsWith("# ")) {
      closeList();
      out.push(`<h3>${inlineMdToHtml(trimmed.slice(2))}</h3>`);
      continue;
    }
    if (/^[-*]\s+/.test(trimmed)) {
      if (!inList) {
        out.push("<ul>");
        inList = true;
      }
      out.push(`<li>${inlineMdToHtml(trimmed.replace(/^[-*]\s+/, ""))}</li>`);
      continue;
    }

    closeList();
    out.push(`<p>${inlineMdToHtml(trimmed)}</p>`);
  }
  closeList();
  return out.join("\n");
}

export function exportEntriesToMarkdown(
  entries: NotebookEntryRecord[],
  title: string,
  projectNameById: Record<number, string> = {}
): void {
  const parts: string[] = [
    `# ${title}`,
    "",
    `Exported from MolLab Computational ELN · ${new Date().toISOString()} · Entries: ${entries.length}`,
    "",
    "---",
    "",
  ];

  for (const e of entries) {
    const statusLbl = STATUS_LABELS[e.status || "draft"] || e.status || "Draft";
    const catLbl = CATEGORY_LABELS[e.category] || e.category;
    const projName = e.project_id != null ? projectNameById[e.project_id] || `Project #${e.project_id}` : "Unassigned";

    parts.push(`## ${e.title}`);
    parts.push("");
    parts.push(
      `- **Status:** ${statusLbl} | **Category:** ${catLbl} | **Project:** ${projName} | **Updated:** ${e.updated_at.slice(0, 16).replace("T", " ")}`
    );
    if (e.tags.length > 0) {
      parts.push(`- **Tags:** ${e.tags.map((t) => `#${t}`).join(", ")}`);
    }
    if (e.molecules && e.molecules.length > 0) {
      parts.push("");
      parts.push("### Linked Molecules");
      parts.push("");
      parts.push("| Role | Name | Formula | MW | cLogP | TPSA | QED | Canonical SMILES |");
      parts.push("|---|---|---|---:|---:|---:|---:|---|");
      for (const m of e.molecules) {
        parts.push(
          `| ${m.role || "Lead"} | ${m.name || "Unnamed"} | ${m.formula || "—"} | ${m.mw ?? "—"} | ${m.clogp ?? "—"} | ${m.tpsa ?? "—"} | ${m.qed ?? "—"} | \`${m.canonical_smiles || m.smiles}\` |`
        );
      }
    }
    if (e.metrics && e.metrics.length > 0) {
      parts.push("");
      parts.push("### Key Metrics Snapshot");
      parts.push("");
      parts.push("| Metric | Value |");
      parts.push("|---|---|");
      for (const k of e.metrics) {
        parts.push(`| ${k.label} | ${k.value} |`);
      }
    }
    if (e.prompt?.trim()) {
      parts.push("");
      parts.push(`> **Agent Prompt:** ${e.prompt.trim()}`);
    }
    parts.push("");
    parts.push(e.content.trim());
    parts.push("");
    parts.push("---");
    parts.push("");
  }

  const mdText = parts.join("\n");
  const blob = new Blob([mdText], { type: "text/markdown;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  const safeSlug = title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "mollab-notebook";
  a.download = `${safeSlug}-${new Date().toISOString().slice(0, 10)}.md`;
  a.click();
  URL.revokeObjectURL(url);
}

export function openPrintableNotebookReport(
  entries: NotebookEntryRecord[],
  reportTitle: string,
  projectNameById: Record<number, string> = {}
): void {
  const sectionsHtml = entries
    .map((e) => {
      const statusLbl = STATUS_LABELS[e.status || "draft"] || e.status || "Draft";
      const catLbl = CATEGORY_LABELS[e.category] || e.category;
      const projName =
        e.project_id != null ? projectNameById[e.project_id] || `Project #${e.project_id}` : "General";

      const molsHtml =
        e.molecules && e.molecules.length > 0
          ? `<div class="mol-grid">${e.molecules
              .map(
                (m) => `<div class="mol-card">
                  <div class="mol-head"><span class="role-badge">${escapeHtml(m.role || "Lead")}</span><strong>${escapeHtml(
                  m.name || "Structure"
                )}</strong></div>
                  ${(() => {
                    const cleanSvg = m.svg ? sanitizeSvgMarkup(m.svg) : "";
                    return cleanSvg ? `<div class="mol-svg">${cleanSvg}</div>` : "";
                  })()}
                  <div class="mol-meta">${escapeHtml(m.formula || "")} · MW ${m.mw ?? "—"} · cLogP ${
                  m.clogp ?? "—"
                } · TPSA ${m.tpsa ?? "—"} · QED ${m.qed ?? "—"}</div>
                  <div class="mol-smi">${escapeHtml(m.canonical_smiles || m.smiles)}</div>
                </div>`
              )
              .join("")}</div>`
          : "";

      const metricsHtml =
        e.metrics && e.metrics.length > 0
          ? `<div class="kpi-row">${e.metrics
              .map(
                (m) =>
                  `<div class="kpi"><div class="kpi-lbl">${escapeHtml(m.label)}</div><div class="kpi-val">${escapeHtml(
                    m.value
                  )}</div></div>`
              )
              .join("")}</div>`
          : "";

      const tagsHtml = e.tags.map((t) => `<span class="tag">#${escapeHtml(t)}</span>`).join(" ");

      return `<article class="entry">
        <div class="entry-head">
          <div>
            <h2>${escapeHtml(e.title)}</h2>
            <div class="meta-line">
              <span class="status-pill status-${escapeHtml(e.status || "draft")}">${escapeHtml(statusLbl)}</span>
              <span class="pill">${escapeHtml(catLbl)}</span>
              <span class="pill">${escapeHtml(projName)}</span>
              <span class="muted">Updated ${escapeHtml(e.updated_at.slice(0, 16).replace("T", " "))} UTC</span>
              ${tagsHtml}
            </div>
          </div>
        </div>
        ${metricsHtml}
        ${molsHtml}
        ${
          e.prompt?.trim()
            ? `<div class="prompt-box"><strong>Prompt:</strong> ${escapeHtml(e.prompt.trim())}</div>`
            : ""
        }
        <div class="body-md">${markdownToPrintHtml(e.content)}</div>
      </article>`;
    })
    .join("");

  const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8" />
<title>${escapeHtml(reportTitle)}</title>
<style>
  @page { size: letter; margin: 14mm; }
  * { box-sizing: border-box; }
  body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; color: #0f172a; margin: 22px auto; max-width: 980px; padding: 0 18px; line-height: 1.5; }
  .hero { border: 1px solid #cbd5e1; border-left: 5px solid #059669; border-radius: 8px; padding: 14px 18px; background: #f8fafc; margin-bottom: 18px; display: flex; justify-content: space-between; align-items: center; gap: 12px; }
  h1 { font-size: 20px; margin: 0 0 4px; color: #064e3b; }
  .muted { color: #64748b; font-size: 11px; }
  .entry { border: 1px solid #cbd5e1; border-radius: 8px; padding: 16px 18px; margin-bottom: 16px; break-inside: avoid; }
  .entry-head { border-bottom: 1px solid #e2e8f0; padding-bottom: 10px; margin-bottom: 12px; }
  .entry h2 { font-size: 16px; margin: 0 0 6px; color: #0f172a; }
  .meta-line { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; font-size: 11px; }
  .pill, .status-pill, .tag, .role-badge { display: inline-block; padding: 1px 7px; border-radius: 4px; font-size: 10px; font-weight: 600; border: 1px solid #cbd5e1; background: #f1f5f9; }
  .status-validated { background: #ecfdf5; border-color: #6ee7b7; color: #065f46; }
  .status-active_hypothesis { background: #eff6ff; border-color: #93c5fd; color: #1e40af; }
  .status-decision { background: #fefce8; border-color: #fde047; color: #854d0e; }
  .status-refuted { background: #fef2f2; border-color: #fca5a5; color: #991b1b; }
  .kpi-row { display: grid; grid-template-columns: repeat(auto-fit, minmax(130px, 1fr)); gap: 8px; margin-bottom: 12px; }
  .kpi { border: 1px solid #e2e8f0; border-radius: 6px; padding: 6px 9px; background: #f8fafc; }
  .kpi-lbl { font-size: 9.5px; text-transform: uppercase; color: #64748b; }
  .kpi-val { font-size: 12px; font-weight: 700; color: #0f172a; }
  .mol-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 10px; margin-bottom: 12px; }
  .mol-card { border: 1px solid #e2e8f0; border-radius: 6px; padding: 8px; background: #fff; }
  .mol-head { display: flex; align-items: center; gap: 6px; font-size: 11.5px; margin-bottom: 4px; }
  .mol-svg svg { width: 100%; height: auto; max-height: 115px; display: block; }
  .mol-meta { font-size: 10px; color: #475569; margin-top: 4px; }
  .mol-smi { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 9.5px; color: #64748b; word-break: break-all; margin-top: 2px; }
  .prompt-box { font-size: 11px; background: #f8fafc; border-left: 3px solid #94a3b8; padding: 6px 10px; margin-bottom: 10px; color: #334155; }
  .body-md { font-size: 12.5px; }
  .body-md h3 { font-size: 13.5px; margin: 12px 0 6px; color: #0f172a; border-bottom: 1px solid #e2e8f0; padding-bottom: 2px; }
  .body-md h4 { font-size: 12.5px; margin: 10px 0 4px; color: #334155; }
  .body-md p { margin: 6px 0; }
  .body-md ul { margin: 6px 0 6px 18px; padding: 0; }
  .body-md table { width: 100%; border-collapse: collapse; font-size: 11px; margin: 8px 0; }
  .body-md th, .body-md td { border: 1px solid #e2e8f0; padding: 5px 7px; text-align: left; }
  .body-md th { background: #f1f5f9; font-weight: 600; }
  .body-md code { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 11px; background: #f1f5f9; padding: 1px 4px; border-radius: 3px; }
  .code-block { background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 6px; padding: 8px 10px; overflow-x: auto; font-size: 11px; }
  @media print { .no-print { display: none; } body { margin: 0; padding: 0; } .entry { break-inside: avoid; } }
</style></head>
<body>
  <div class="hero">
    <div>
      <h1>${escapeHtml(reportTitle)}</h1>
      <div class="muted">MolLab Computational Chemistry ELN · ${entries.length} ${
    entries.length === 1 ? "Entry" : "Entries"
  } · Printed ${escapeHtml(new Date().toLocaleString())}</div>
    </div>
    <button class="no-print" onclick="window.print()" style="padding:7px 14px;border-radius:6px;border:1px solid #059669;background:#059669;color:#fff;font-weight:600;cursor:pointer;">Print / Save PDF</button>
  </div>
  ${sectionsHtml}
</body></html>`;

  const win = window.open("", "_blank");
  if (win) {
    win.document.open();
    win.document.write(html);
    win.document.close();
  }
}
