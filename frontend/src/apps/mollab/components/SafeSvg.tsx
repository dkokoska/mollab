import React, { useMemo } from "react";

const BLOCKED_TAGS = new Set(["script", "foreignobject", "iframe", "object", "embed", "style"]);

export function sanitizeSvgMarkup(raw: string): string {
  const input = (raw || "").trim();
  if (!input || typeof DOMParser === "undefined" || typeof XMLSerializer === "undefined") {
    return "";
  }
  try {
    const parser = new DOMParser();
    const doc = parser.parseFromString(input, "image/svg+xml");
    if (doc.querySelector("parsererror")) {
      return "";
    }
    const root = doc.documentElement;
    if (!root || root.tagName.toLowerCase() !== "svg") {
      return "";
    }

    const walk = (el: Element) => {
      for (const child of Array.from(el.children)) {
        const tag = child.tagName.toLowerCase();
        if (BLOCKED_TAGS.has(tag)) {
          child.remove();
          continue;
        }
        walk(child);
      }
      for (const attr of Array.from(el.attributes)) {
        const name = attr.name.toLowerCase();
        const val = (attr.value || "").trim().toLowerCase();
        if (name.startsWith("on")) {
          el.removeAttribute(attr.name);
        } else if (
          (name === "href" || name === "xlink:href" || name === "src") &&
          (val.startsWith("javascript:") || val.startsWith("vbscript:") || val.startsWith("data:text/html"))
        ) {
          el.removeAttribute(attr.name);
        }
      }
    };

    walk(root);
    return new XMLSerializer().serializeToString(root);
  } catch {
    return "";
  }
}

export interface SafeSvgProps extends React.HTMLAttributes<HTMLDivElement> {
  svg: string;
}

export const SafeSvg: React.FC<SafeSvgProps> = ({ svg, ...rest }) => {
  const cleanSvg = useMemo(() => sanitizeSvgMarkup(svg), [svg]);
  if (!cleanSvg) return null;
  return <div {...rest} dangerouslySetInnerHTML={{ __html: cleanSvg }} />;
};
