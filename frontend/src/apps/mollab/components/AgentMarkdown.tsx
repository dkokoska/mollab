import React, { useState } from "react";
import { Check, Copy } from "lucide-react";

interface AgentMarkdownProps {
  content: string;
  compact?: boolean;
}

const TOKEN_RE =
  /(\[EXPERIMENTAL[^\]]*\]|\[IN SILICO[^\]]*\]|\[[^\]\n]+\]\(https?:\/\/[^\s)]+\)|https?:\/\/[^\s<>)]+|\*\*[^*\n]+\*\*|`[^`\n]+`|\*[^*\n]+\*)/g;

function renderInline(text: string): React.ReactNode[] {
  const tokens = text.split(TOKEN_RE);
  return tokens.map((tok, i) => {
    if (!tok) return null;
    if (tok.startsWith("[EXPERIMENTAL") && tok.endsWith("]")) {
      return (
        <span
          key={i}
          className="inline-flex items-center px-1.5 py-0.2 rounded bg-emerald-500/18 border border-emerald-500/45 text-emerald-200 font-semibold text-[10px] tracking-wide align-baseline mx-0.5"
        >
          {tok.slice(1, -1)}
        </span>
      );
    }
    if (tok.startsWith("[IN SILICO") && tok.endsWith("]")) {
      return (
        <span
          key={i}
          className="inline-flex items-center px-1.5 py-0.2 rounded bg-sky-500/15 border border-sky-500/35 text-sky-200 font-semibold text-[10px] tracking-wide align-baseline mx-0.5"
        >
          {tok.slice(1, -1)}
        </span>
      );
    }
    const mdLink = tok.match(/^\[([^\]\n]+)\]\((https?:\/\/[^\s)]+)\)$/);
    if (mdLink) {
      return (
        <a
          key={i}
          href={mdLink[2]}
          target="_blank"
          rel="noreferrer"
          className="text-cyan-300 hover:text-cyan-200 underline decoration-cyan-500/50 underline-offset-2"
        >
          {mdLink[1]}
        </a>
      );
    }
    if (/^https?:\/\//.test(tok)) {
      return (
        <a
          key={i}
          href={tok}
          target="_blank"
          rel="noreferrer"
          className="text-cyan-300 hover:text-cyan-200 underline decoration-cyan-500/50 underline-offset-2 break-all"
        >
          {tok}
        </a>
      );
    }
    if (tok.startsWith("**") && tok.endsWith("**") && tok.length > 4) {
      return (
        <strong key={i} className="font-semibold text-white">
          {tok.slice(2, -2)}
        </strong>
      );
    }
    if (tok.startsWith("`") && tok.endsWith("`") && tok.length > 2) {
      return (
        <code
          key={i}
          className="px-1.5 py-0.5 rounded bg-slate-900/95 border border-slate-700/80 font-mono text-[11px] text-emerald-200 break-all"
        >
          {tok.slice(1, -1)}
        </code>
      );
    }
    if (tok.startsWith("*") && tok.endsWith("*") && tok.length > 2) {
      return (
        <em key={i} className="italic text-slate-300">
          {tok.slice(1, -1)}
        </em>
      );
    }
    return <React.Fragment key={i}>{tok}</React.Fragment>;
  });
}

function CodeBlockCard({ lang, code }: { lang: string; code: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="my-2 rounded-xl overflow-hidden border border-slate-700/80 bg-[#080e1c]">
      <div className="px-3 py-1 bg-slate-900/90 border-b border-slate-800 flex items-center justify-between text-[10px] text-slate-400">
        <span className="font-mono uppercase tracking-wider">{lang || "code"}</span>
        <button
          type="button"
          onClick={() => {
            void navigator.clipboard.writeText(code);
            setCopied(true);
            window.setTimeout(() => setCopied(false), 1500);
          }}
          className="inline-flex items-center gap-1 hover:text-slate-200"
        >
          {copied ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
          <span>{copied ? "Copied" : "Copy"}</span>
        </button>
      </div>
      <pre className="p-3 overflow-x-auto text-[11px] font-mono text-emerald-100 leading-relaxed">
        <code>{code}</code>
      </pre>
    </div>
  );
}

function splitTableRow(line: string): string[] {
  const trimmed = line.trim().replace(/^\|/, "").replace(/\|$/, "");
  return trimmed.split("|").map((c) => c.trim());
}

function isTableSeparator(line: string): boolean {
  const trimmed = line.trim();
  if (!trimmed.includes("|") && !trimmed.includes("-")) return false;
  const cells = splitTableRow(trimmed);
  return cells.length > 0 && cells.every((c) => /^:?-{2,}:?$/.test(c));
}

export const AgentMarkdown: React.FC<AgentMarkdownProps> = ({ content, compact = false }) => {
  const lines = (content || "").split(/\r?\n/);
  const blocks: React.ReactNode[] = [];
  let i = 0;

  while (i < lines.length) {
    const raw = lines[i];
    const line = raw.trimEnd();

    if (!line.trim()) {
      i += 1;
      continue;
    }

    // Fenced code block
    const fence = line.match(/^```(\w*)\s*$/);
    if (fence) {
      const lang = fence[1] || "";
      const buf: string[] = [];
      i += 1;
      while (i < lines.length && !lines[i].trimEnd().startsWith("```")) {
        buf.push(lines[i]);
        i += 1;
      }
      i += 1;
      blocks.push(<CodeBlockCard key={`code-${i}`} lang={lang} code={buf.join("\n")} />);
      continue;
    }

    // Horizontal rule
    if (/^(\*\*\*|---|___)\s*$/.test(line.trim())) {
      blocks.push(<hr key={`hr-${i}`} className="border-slate-800 my-2.5" />);
      i += 1;
      continue;
    }

    // Markdown table
    if (line.includes("|") && i + 1 < lines.length && isTableSeparator(lines[i + 1])) {
      const headers = splitTableRow(line);
      i += 2;
      const rows: string[][] = [];
      while (i < lines.length && lines[i].includes("|") && lines[i].trim() !== "") {
        rows.push(splitTableRow(lines[i]));
        i += 1;
      }
      blocks.push(
        <div
          key={`tbl-${i}`}
          className="my-2 overflow-x-auto rounded-xl border border-slate-700/80 bg-[#091021]"
        >
          <table className="w-full text-left border-collapse text-[11px]">
            <thead>
              <tr className="bg-slate-900/90 border-b border-slate-700/80">
                {headers.map((h, hIdx) => (
                  <th
                    key={hIdx}
                    className="px-2.5 py-2 font-semibold uppercase tracking-wider text-[10px] text-emerald-300 whitespace-nowrap"
                  >
                    {renderInline(h)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/80">
              {rows.map((r, rIdx) => (
                <tr key={rIdx} className="hover:bg-slate-900/45 transition-colors">
                  {headers.map((_, cIdx) => (
                    <td key={cIdx} className="px-2.5 py-1.5 text-slate-200 align-top">
                      {renderInline(r[cIdx] ?? "")}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
      continue;
    }

    // Blockquote / Executive Callout
    if (line.trimStart().startsWith(">")) {
      const quoteLines: string[] = [];
      while (i < lines.length && lines[i].trimStart().startsWith(">")) {
        quoteLines.push(lines[i].trimStart().replace(/^>\s?/, ""));
        i += 1;
      }
      blocks.push(
        <blockquote
          key={`q-${i}`}
          className="my-2 pl-3 pr-3 py-2 border-l-2 border-emerald-400 bg-emerald-950/20 rounded-r-lg text-slate-100 space-y-1"
        >
          {quoteLines.map((ql, qi) => (
            <p key={qi}>{renderInline(ql)}</p>
          ))}
        </blockquote>
      );
      continue;
    }

    // Headings
    const hMatch = line.match(/^(#{1,4})\s+(.*)$/);
    if (hMatch) {
      const level = hMatch[1].length;
      const text = hMatch[2];
      const hasPrev = blocks.length > 0;
      if (level === 1) {
        blocks.push(
          <h3
            key={`h-${i}`}
            className="text-sm font-bold text-white border-b border-slate-800 pb-1 pt-2 tracking-tight"
          >
            {renderInline(text)}
          </h3>
        );
      } else if (level === 2) {
        blocks.push(
          <h4
            key={`h-${i}`}
            className={`text-[12.5px] font-bold text-emerald-300 tracking-tight ${
              hasPrev ? "border-t border-slate-800/70 pt-3 mt-2" : "pt-1"
            }`}
          >
            {renderInline(text)}
          </h4>
        );
      } else {
        blocks.push(
          <h5 key={`h-${i}`} className="text-[12px] font-semibold text-cyan-200 pt-1.5">
            {renderInline(text)}
          </h5>
        );
      }
      i += 1;
      continue;
    }

    // Unordered or task list block
    if (/^\s*[-*•]\s+/.test(line)) {
      const items: { indent: number; task: "checked" | "unchecked" | null; text: string }[] = [];
      while (i < lines.length && /^\s*[-*•]\s+/.test(lines[i])) {
        const m = lines[i].match(/^(\s*)[-*•]\s+(.*)$/);
        const rawText = m?.[2] ?? "";
        let task: "checked" | "unchecked" | null = null;
        let text = rawText;
        if (/^\[[xX]\]\s+/.test(rawText)) {
          task = "checked";
          text = rawText.replace(/^\[[xX]\]\s+/, "");
        } else if (/^\[\s\]\s+/.test(rawText)) {
          task = "unchecked";
          text = rawText.replace(/^\[\s\]\s+/, "");
        }
        items.push({ indent: m?.[1]?.length ?? 0, task, text });
        i += 1;
      }
      blocks.push(
        <ul key={`ul-${i}`} className="space-y-1 my-1">
          {items.map((it, idx) => (
            <li
              key={idx}
              style={{ paddingLeft: `${Math.min(24, Math.floor(it.indent / 2) * 12)}px` }}
              className="flex items-start gap-2"
            >
              {it.task === "checked" ? (
                <span className="mt-0.5 inline-flex items-center justify-center w-3.5 h-3.5 rounded bg-emerald-500/20 border border-emerald-500/50 text-emerald-300 text-[9px] shrink-0">
                  ✓
                </span>
              ) : it.task === "unchecked" ? (
                <span className="mt-0.5 inline-block w-3.5 h-3.5 rounded border border-slate-600 bg-slate-900 shrink-0" />
              ) : (
                <span className="text-emerald-400 mt-0.5 shrink-0">•</span>
              )}
              <span className="flex-1 text-slate-200">{renderInline(it.text)}</span>
            </li>
          ))}
        </ul>
      );
      continue;
    }

    // Ordered list block
    if (/^\s*\d+[.)]\s+/.test(line)) {
      const items: { num: string; text: string }[] = [];
      while (i < lines.length && /^\s*\d+[.)]\s+/.test(lines[i])) {
        const m = lines[i].match(/^\s*(\d+[.)])\s+(.*)$/);
        items.push({ num: m?.[1] ?? "1.", text: m?.[2] ?? "" });
        i += 1;
      }
      blocks.push(
        <ol key={`ol-${i}`} className="space-y-1.5 my-1">
          {items.map((it, idx) => (
            <li key={idx} className="flex items-start gap-2 pl-0.5">
              <span className="text-cyan-300 font-semibold tabular-nums shrink-0 min-w-[18px]">
                {it.num}
              </span>
              <span className="flex-1 text-slate-200">{renderInline(it.text)}</span>
            </li>
          ))}
        </ol>
      );
      continue;
    }

    // Paragraph (collect consecutive plain lines)
    const paraLines: string[] = [line];
    i += 1;
    while (
      i < lines.length &&
      lines[i].trim() !== "" &&
      !/^(#{1,4}\s+|```|\s*[-*•]\s+|\s*\d+[.)]\s+|>\s?|(\*\*\*|---|___)\s*$)/.test(lines[i]) &&
      !(lines[i].includes("|") && i + 1 < lines.length && isTableSeparator(lines[i + 1]))
    ) {
      paraLines.push(lines[i].trimEnd());
      i += 1;
    }
    blocks.push(
      <p key={`p-${i}`} className="text-slate-200 leading-relaxed">
        {renderInline(paraLines.join(" "))}
      </p>
    );
  }

  return (
    <div className={`${compact ? "space-y-1.5 text-[11.5px]" : "space-y-2 text-[12.5px]"} leading-relaxed`}>
      {blocks}
    </div>
  );
};
