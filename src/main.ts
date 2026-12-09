import plugin from "../plugin.json";
import { initStorage } from "./storage/state";
import { loadAll } from "./storage/profile-store";
import { applyLanguage } from "./storage/settings-store";
import { initPages, openTab } from "./ui/pages";
import { renderSidebar } from "./ui/sidebar-app";
import { logger } from "./utils/logger";

class AcodePlugin {
  baseUrl = "";

  async init($page: any, cacheFile: any, cacheFileUrl: string, ctx: any): Promise<void> {
    initStorage(this.baseUrl, $page, cacheFile, cacheFileUrl, ctx);
    await loadAll();
    applyLanguage();

    try {
      const iconUrl = await acode.toInternalUrl(`${this.baseUrl}icon.png`);
      acode.addIcon("mcp_hub", iconUrl);
    } catch (e) {
      logger.warn("icon load failed: " + String(e));
    }

    try {
      const sidebarApps = acode.require("sidebarapps") as any;
      sidebarApps.add(
        "mcp_hub",
        "mcp-hub",
        "MCP Hub",
        (container: HTMLElement) => renderSidebar(container, { openTab }),
        true,
      );
    } catch (e) {
      logger.error("sidebar register failed: " + String(e));
    }

    try {
      initPages($page);
    } catch (e) {
      logger.error("page init failed: " + String(e));
    }

    const commands: { name: string; description: string; tab: "home" | "servers" | "tools" | "chat" | "history" | "settings" }[] = [
      { name: "mcp-hub.open", description: "Open MCP Hub", tab: "home" },
      { name: "mcp-hub.servers", description: "MCP Hub: servers", tab: "servers" },
      { name: "mcp-hub.tools", description: "MCP Hub: tools", tab: "tools" },
      { name: "mcp-hub.chat", description: "MCP Hub: chat with tools", tab: "chat" },
      { name: "mcp-hub.settings", description: "MCP Hub: settings", tab: "settings" },
    ];
    for (const cmd of commands) {
      try {
        acode.addCommand({
          name: cmd.name,
          description: cmd.description,
          exec: () => {
            openTab(cmd.tab);
            return true;
          },
        });
      } catch (e) {
        logger.warn("command register failed: " + cmd.name + " " + String(e));
      }
    }
  }

  async destroy(): Promise<void> {
    try {
      const sidebarApps = acode.require("sidebarapps") as any;
      sidebarApps.remove("mcp-hub");
    } catch {
      // ignore
    }
    try {
      acode.removeCommand("mcp-hub.open");
      acode.removeCommand("mcp-hub.servers");
      acode.removeCommand("mcp-hub.tools");
      acode.removeCommand("mcp-hub.chat");
      acode.removeCommand("mcp-hub.settings");
    } catch {
      // ignore
    }
  }
}

if (window.acode) {
  const acodePlugin = new AcodePlugin();

  acode.setPluginInit(plugin.id, async (baseUrl, $page, { cacheFileUrl, cacheFile, ctx }) => {
    acodePlugin.baseUrl = baseUrl.endsWith("/") ? baseUrl : `${baseUrl}/`;
    await acodePlugin.init($page, cacheFile, cacheFileUrl, ctx);
  });

  acode.setPluginUnmount(plugin.id, () => {
    void acodePlugin.destroy();
  });
}
