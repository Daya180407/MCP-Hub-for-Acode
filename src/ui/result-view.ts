import { el } from "./dom";
import { t } from "../i18n/strings";

export function resultToText(result: any): string {
  if (result == null) return "";
  if (typeof result === "string") return result;
  if (Array.isArray(result.content)) {
    return result.content
      .map((c: any) => (c?.type === "text" ? c.text : JSON.stringify(c)))
      .join("\n");
  }
  try {
    return JSON.stringify(result, null, 2);
  } catch {
    return String(result);
  }
}

export function renderResult(result: any, capKB = 50): HTMLElement {
  const container = el("div", {
    style: {
      border: "1px solid var(--border-color, #444)",
      borderRadius: "6px",
      padding: "8px",
      marginTop: "8px",
      maxHeight: "45vh",
      overflow: "auto",
      fontSize: "12px",
    },
  });

  if (result == null) {
    container.textContent = t("noResult");
    return container;
  }

  if (result.isError) {
    container.append(el("div", { text: t("error"), style: { color: "var(--error-color, #f55)", fontWeight: "bold" } }));
  }

  const cap = Math.max(4, capKB) * 1024;
  const fullText = resultToText(result);
  if (fullText.length > cap) {
    container.append(
      el("pre", {
        text: fullText.slice(0, cap) + "\n… (truncated)",
        style: { whiteSpace: "pre-wrap", wordBreak: "break-word", margin: "0" },
      }),
    );
    return container;
  }

  const content = Array.isArray(result.content) ? result.content : null;
  if (content) {
    for (const c of content) {
      if (!c || typeof c !== "object") continue;
      if (c.type === "text") {
        container.append(el("pre", { text: String(c.text ?? ""), style: { whiteSpace: "pre-wrap", wordBreak: "break-word", margin: "0 0 6px" } }));
      } else if (c.type === "image" && typeof c.data === "string") {
        const mime = String(c.mimeType || "image/png");
        if (mime.startsWith("image/")) {
          const img = el("img", { style: { maxWidth: "100%", borderRadius: "4px" } });
          img.src = `data:${mime};base64,${c.data}`;
          container.append(img);
        } else {
          container.append(el("div", { text: `[image ${mime}]` }));
        }
      } else if (c.type === "audio") {
        container.append(el("div", { text: `[audio ${c.mimeType || ""}]` }));
      } else if (c.type === "resource") {
        container.append(el("pre", { text: JSON.stringify(c.resource || c, null, 2), style: { whiteSpace: "pre-wrap" } }));
      } else {
        container.append(el("pre", { text: JSON.stringify(c, null, 2), style: { whiteSpace: "pre-wrap" } }));
      }
    }
  } else {
    container.append(el("pre", { text: JSON.stringify(result, null, 2), style: { whiteSpace: "pre-wrap", wordBreak: "break-word" } }));
  }

  if (result.structuredContent) {
    container.append(el("div", { text: "Structured:", style: { fontWeight: "bold", marginTop: "6px" } }));
    container.append(el("pre", { text: JSON.stringify(result.structuredContent, null, 2), style: { whiteSpace: "pre-wrap" } }));
  }
  return container;
}
