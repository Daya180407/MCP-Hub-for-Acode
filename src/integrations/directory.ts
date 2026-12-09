export interface DirectoryEntry {
  id: string;
  name: string;
  description: string;
  urlTemplate: string;
  authType: "none" | "bearer";
  scopes: string[];
  category: string;
  homepage: string;
  verified: boolean;
  notes: string;
}

export const TRUSTED_DIRECTORY: DirectoryEntry[] = [
  {
    id: "github-mcp",
    name: "GitHub MCP (hosted)",
    description: "Manage repos, issues, PRs via GitHub MCP.",
    urlTemplate: "https://api.githubcopilot.com/mcp/",
    authType: "bearer",
    scopes: ["repo", "read:org"],
    category: "Developer",
    homepage: "https://github.com/github/github-mcp-server",
    verified: true,
    notes: "Requires GitHub PAT with repo scope.",
  },
  {
    id: "deepwiki",
    name: "DeepWiki MCP",
    description: "Ask questions about any public GitHub repo.",
    urlTemplate: "https://mcp.deepwiki.com/mcp",
    authType: "none",
    scopes: [],
    category: "Docs",
    homepage: "https://deepwiki.com",
    verified: true,
    notes: "No auth required.",
  },
  {
    id: "context7",
    name: "Context7 (Up-to-date docs)",
    description: "Read current library documentation for code help.",
    urlTemplate: "https://mcp.context7.com/mcp",
    authType: "none",
    scopes: [],
    category: "Docs",
    homepage: "https://context7.com",
    verified: true,
    notes: "Works without a key. A key raises limits.",
  },
];
