export const bridge = {
  async insertAtCursor(text: string): Promise<void> {
    try {
      // @ts-ignore
      const ed = (window as any).editorManager?.editor;
      if (ed && typeof ed.insert === "function") {
        ed.insert(text);
        return;
      }
    } catch {
      // ignore
    }
    await this.newFile(text);
  },

  async newFile(content: string, name = "mcp-result.txt"): Promise<void> {
    try {
      // @ts-ignore
      acode.newEditorFile(name, { text: content });
      return;
    } catch {
      // fallback fs
    }
    try {
      // @ts-ignore
      const fs = acode.require("fs");
      const p = await fs("").createFile(name, content);
      (window as any).toast(`Saved ${p}`, 2000);
    } catch (e) {
      (window as any).toast("Could not create file", 2000);
    }
  },

  async saveResult(content: string, filename: string): Promise<void> {
    const safe = (filename || "mcp-result.txt").replace(/[\\/:*?"<>|]+/g, "_").slice(0, 80);
    try {
      // @ts-ignore
      const fs = acode.require("fs");
      const path = await fs("").createFile(safe, content);
      (window as any).toast(`Saved ${path || safe}`, 2000);
      return;
    } catch {
      // fall through to an unsaved editor tab
    }
    try {
      // @ts-ignore
      acode.newEditorFile(safe, { text: content });
      (window as any).toast("Opened as a new file. Save it to a folder.", 2500);
    } catch {
      (window as any).toast("Could not create the file", 2500);
    }
  },
};
