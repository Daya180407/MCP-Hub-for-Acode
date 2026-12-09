import { el } from "./dom";
import { logger } from "../utils/logger";

const pages = new Map<string, any>();

export function openPage(
  key: string,
  title: string,
  build: (body: HTMLElement) => void,
  onHide?: () => void,
): any {
  let page = pages.get(key);
  if (!page) {
    const factory = (window as any).acode?.page;
    if (typeof factory !== "function") throw new Error("Page API not available");
    page = factory(title, {});
    pages.set(key, page);
  }
  const previousHide = page.__mcpOnHide;
  if (typeof previousHide === "function") {
    try {
      previousHide();
    } catch {
      // ignore
    }
  }
  try {
    if (typeof page.settitle === "function") page.settitle(title);
    if (page.body) page.body.innerHTML = "";
  } catch {
    // ignore
  }
  const body = el("div", { style: { padding: "10px", paddingBottom: "40px" } });
  build(body);
  try {
    page.appendBody(body);
  } catch (e) {
    logger.error("appendBody failed: " + String(e));
  }
  page.onhide = () => {
    try {
      onHide?.();
    } finally {
      page.__mcpOnHide = null;
      try {
        (window as any).acode?.require?.("actionstack")?.remove?.(key);
      } catch {
        // ignore
      }
      try {
        if (page.body) page.body.innerHTML = "";
      } catch {
        // ignore
      }
    }
  };
  try {
    const stack = (window as any).acode?.require?.("actionstack");
    if (stack && typeof stack.has === "function" && !stack.has(key)) {
      stack.push({
        id: key,
        action: () => {
          try {
            page.hide();
          } catch {
            // ignore
          }
        },
      });
    }
  } catch {
    // ignore
  }
  page.__mcpOnHide = onHide || null;
  try {
    page.show();
  } catch {
    // ignore
  }
  return page;
}

export function closePage(key: string): void {
  const page = pages.get(key);
  if (!page) return;
  try {
    page.hide();
  } catch {
    // ignore
  }
}
