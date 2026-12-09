import { ToolDef } from "../models/tool-def";

const HIGH_NAME = /write|delete|create|update|remove|push|commit|merge|drop|execute|destroy|modify|rename|move|install|uninstall|send|post|put|patch/i;

export function classifyRisk(tool: ToolDef): "low" | "medium" | "high" {
  const ann = tool.annotations || {};
  if (ann.readOnlyHint === true) {
    // still escalate if name suggests mutation
    if (HIGH_NAME.test(tool.name)) return "high";
    return "low";
  }
  if (ann.destructiveHint === true) return "high";
  if (HIGH_NAME.test(tool.name)) return "high";
  if (ann.openWorldHint === true) return "medium";
  return "medium";
}
