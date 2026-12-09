import { getData, saveProfiles, clearPermission, listPermissions } from "../storage/profile-store";
import { getSecret, setSecret, deleteSecret, profileSecretKey } from "../storage/secret-store";
import { connectProfile, disconnectProfile, clientFor } from "../core/server-manager";
import { settings } from "../storage/settings-store";
import { testConnection } from "../core/mcp-client";
import { isAllowedUrl } from "../security/allowlist";
import { TRUSTED_DIRECTORY } from "../integrations/directory";
import { buildAuthUrl, checkState, createPkce, exchangeCode, parseRedirect, randomString, type OAuthConfig } from "../core/oauth";
import { saveOAuthTokens } from "../core/server-manager";
import { uuid } from "../utils/uuid";
import { openPage, closePage } from "./page-manager";
import { btn, card, copyText, el, field, heading, input, note, row, select, textarea, badge } from "./dom";
import { confirmDialog, promptDialog, selectDialog, showToast } from "./dialogs";
import { bigControl, chip, numberField, textTools, withTools } from "./touch";
import { t } from "../i18n/strings";

export type ToolsSegment = "tools" | "resources" | "prompts";

export async function renderServers(
  el: HTMLElement,
  refresh: () => void,
  openTools: (profileId: string, segment: ToolsSegment) => void,
): Promise<void> {
  el.append(heading(t("servers")));
  el.append(
    row(
      btn(t("addServer"), () => openServerForm(null, refresh), { primary: true }),
      btn(t("browseDirectory"), () => void browseDirectory(refresh)),
    ),
  );

  const profiles = getData().profiles || [];
  if (!profiles.length) {
    el.append(note(t("noServers")));
    return;
  }
  for (const profile of profiles) {
    el.append(serverCard(profile, refresh, openTools));
  }
}

function statusDot(on: boolean): HTMLSpanElement {
  return el("span", {
    style: {
      display: "inline-block",
      width: "9px",
      height: "9px",
      borderRadius: "50%",
      marginRight: "6px",
      background: on ? "#22c55e" : "#ef4444",
    },
  });
}

function serverCard(
  profile: any,
  refresh: () => void,
  openTools: (profileId: string, segment: ToolsSegment) => void,
): HTMLElement {
  const box = card();
  const title = el("div", { style: { display: "flex", alignItems: "center", fontWeight: "bold" } });
  title.append(statusDot(!!profile.enabled), el("span", { text: profile.name }));
  title.append(badge(profile.authType || "none", "#8899aa"));
  box.append(title);

  const url = el("div", { text: profile.url, style: { fontSize: "11px", opacity: "0.7", wordBreak: "break-all", margin: "2px 0" } });
  box.append(url);

  const tools = Array.isArray(profile.cachedTools) ? profile.cachedTools.length : 0;
  box.append(
    note(
      `${profile.enabled ? t("connected") : t("disconnected")} · ${tools} ${t("tools")}` +
        (profile.cachedProtocolVersion ? ` · ${profile.cachedProtocolVersion}` : ""),
    ),
  );

  if (profile.lastError) {
    box.append(el("div", { text: profile.lastError, style: { color: "var(--error-color, #f55)", fontSize: "11px", marginBottom: "4px" } }));
  }

  const actions = row();
  const connectBtn = btn(
    profile.enabled ? t("disconnect") : t("connect"),
    async () => {
      connectBtn.disabled = true;
      if (profile.enabled) {
        await disconnectProfile(profile);
        showToast(t("disconnected"));
        refresh();
        return;
      }
      showToast(t("running"));
      const res = await connectProfile(profile);
      connectBtn.disabled = false;
      showToast(res.ok ? `${t("connected")}: ${res.tools} ${t("tools")}` : `${t("failed")}: ${res.error || ""}`, 3000);
      refresh();
    },
    { primary: !profile.enabled },
  );
  actions.append(connectBtn);

  actions.append(
    btn(t("test"), async () => {
      showToast(t("running"));
      const client = await clientFor(profile);
      const res = await testConnection(client);
      showToast(res.ok ? `${t("ok")}: ${res.tools} ${t("tools")}` : `${t("fail")}: ${res.error || ""}`, 3500);
      refresh();
    }),
    btn(t("edit"), () => openServerForm(profile, refresh)),
  );

  if (profile.authType === "oauth") {
    actions.append(
      btn(t("oauthStart"), () => void openOAuthLogin(profile, refresh)),
    );
  }

  if (profile.enabled) {
    actions.append(
      btn(t("tools"), () => openTools(profile.id, "tools"), { small: true }),
      btn(t("resources"), () => openTools(profile.id, "resources"), { small: true }),
      btn(t("prompts"), () => openTools(profile.id, "prompts"), { small: true }),
    );
  }

  actions.append(
    btn(
      t("delete"),
      async () => {
        if (!(await confirmDialog(t("delete"), t("confirmDelete")))) return;
        await deleteSecret(profileSecretKey(profile.id));
        await deleteSecret("oauth:" + profile.id);
        await deleteSecret("oauth-client:" + profile.id);
        const perms = await listPermissions();
        for (const key of Object.keys(perms)) {
          if (key.startsWith(profile.id + "::")) await clearPermission(key);
        }
        getData().profiles = getData().profiles.filter((p: any) => p.id !== profile.id);
        await saveProfiles(getData().profiles);
        showToast(t("serverDeleted"));
        refresh();
      },
      { danger: true },
    ),
  );

  box.append(actions);
  return box;
}

function openServerForm(existing: any, refresh: () => void): void {
  const isEdit = !!existing;
  const profile = isEdit
    ? existing
    : {
        id: uuid(),
        name: "",
        url: "",
        transportHint: "auto",
        authType: "bearer",
        secretKeys: [],
        headers: {},
        timeoutSec: 30,
        enabled: false,
        createdAt: Date.now(),
        lastConnectedAt: null,
        lastError: null,
        cachedTools: [],
        cachedProtocolVersion: null,
        tags: [],
        permissionOverrides: {},
        oauth: null,
      };

  openPage("server-form", isEdit ? t("editServer") : t("addServer"), (body) => {
    const name = input(profile.name || "", "My MCP Server");
    const url = input(profile.url || "", "https://example.com/mcp", "url");
    const auth = bigControl(
      select(
        [
          { value: "none", label: t("none") },
          { value: "bearer", label: t("bearer") },
          { value: "oauth", label: t("oauth") },
        ],
        profile.authType || "bearer",
      ),
    ) as HTMLSelectElement;
    const token = input("", isEdit ? "(leave empty to keep)" : "", "password");
    const headers = textarea(JSON.stringify(profile.headers || {}, null, 2), 3, "{}");
    const timeout = input(String(profile.timeoutSec || settings().timeoutSec || 30), "30", "number");
    const tags = input((profile.tags || []).join(", "), "dev, docs");

    const oauthBox = el("div", { style: { display: "none" } });
    const authUrl = input(profile.oauth?.authorizationEndpoint || "", "https://provider/authorize", "url");
    const tokenUrl = input(profile.oauth?.tokenEndpoint || "", "https://provider/token", "url");
    const clientId = input(profile.oauth?.clientId || "", "client id");
    const clientSecret = input("", profile.oauth ? "(leave empty to keep)" : "client secret (optional)", "password");
    const scopes = input((profile.oauth?.scopes || []).join(" "), "repo read:org");
    const redirect = input(profile.oauth?.redirectUri || "http://localhost/oauth/callback", "redirect URI", "url");
    oauthBox.append(
      field(t("authorizeUrl"), withTools(authUrl, textTools(authUrl, { presets: ["https://"] }))),
      field(t("tokenRequestUrl"), withTools(tokenUrl, textTools(tokenUrl, { presets: ["https://"] }))),
      field(t("clientId"), withTools(clientId, textTools(clientId))),
      field(t("clientSecret"), withTools(clientSecret, textTools(clientSecret))),
      field(t("scopes"), withTools(scopes, textTools(scopes, { presets: ["repo", "read:org", "openid"] }))),
      field(t("redirectUri"), withTools(redirect, textTools(redirect, { presets: ["http://localhost/oauth/callback"] }))),
    );

    const urlPresets = el("div", { style: { display: "flex", flexWrap: "wrap" } });
    for (const entry of TRUSTED_DIRECTORY) {
      urlPresets.append(
        chip(entry.name, () => {
          url.value = entry.urlTemplate;
          if (!name.value.trim()) name.value = entry.name;
        }, entry.urlTemplate),
      );
    }

    const toggleOAuth = () => {
      oauthBox.style.display = auth.value === "oauth" ? "block" : "none";
    };
    auth.addEventListener("change", toggleOAuth);
    toggleOAuth();

    body.append(
      heading(isEdit ? t("editServer") : t("addServer"), 3),
      note(t("tapToFill")),
      field(t("serverName"), withTools(name, textTools(name, { presets: TRUSTED_DIRECTORY.map((d) => d.name) }))),
      field(t("serverUrl"), withTools(url, textTools(url, { presets: ["https://"] }), urlPresets)),
      field(t("authType"), auth),
      field(t("tokenOptional"), withTools(token, textTools(token))),
      field(t("headersJson"), withTools(headers, textTools(headers, { templates: ["{}", "{\"X-Api-Version\":\"1\"}"], quietBox: false }))),
      field(t("timeout"), numberField(timeout, { min: 5, max: 120, step: 5 })),
      field("Tags", withTools(tags, textTools(tags, { presets: ["dev", "docs", "prod"] }))),
      oauthBox,
    );

    body.append(
      row(
        btn(
          t("save"),
          async () => {
            const nm = name.value.trim();
            const link = url.value.trim();
            if (!nm) {
              showToast(t("serverName") + " " + t("failed"));
              return;
            }
            const check = isAllowedUrl(link);
            if (!check.ok) {
              showToast(check.reason || t("invalidUrl"), 3000);
              return;
            }
            let headerObj: Record<string, string> = {};
            const rawHeaders = headers.value.trim();
            if (rawHeaders) {
              try {
                const parsed = JSON.parse(rawHeaders);
                if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error("bad");
                for (const [k, v] of Object.entries(parsed)) headerObj[k] = String(v);
              } catch {
                showToast(t("invalidJson"), 2500);
                return;
              }
            }
            const oauthCfg: OAuthConfig | null =
              auth.value === "oauth"
                ? {
                    authorizationEndpoint: authUrl.value.trim(),
                    tokenEndpoint: tokenUrl.value.trim(),
                    clientId: clientId.value.trim(),
                    scopes: scopes.value.trim() ? scopes.value.trim().split(/\s+/) : [],
                    redirectUri: redirect.value.trim() || "http://localhost/oauth/callback",
                    clientSecret: "",
                  }
                : null;
            if (oauthCfg) {
              for (const endpoint of [oauthCfg.authorizationEndpoint, oauthCfg.tokenEndpoint]) {
                const ok = isAllowedUrl(endpoint);
                if (!ok.ok) {
                  showToast("OAuth: " + (ok.reason || t("invalidUrl")), 3000);
                  return;
                }
              }
              if (!oauthCfg.clientId) {
                showToast("Client ID is empty");
                return;
              }
            }

            profile.name = nm;
            profile.url = link;
            profile.authType = auth.value;
            profile.headers = headerObj;
            profile.timeoutSec = Math.max(5, Math.min(120, Number(timeout.value) || 30));
            profile.tags = tags.value.split(",").map((s) => s.trim()).filter(Boolean);
            profile.oauth = oauthCfg;
            profile.lastError = null;

            if (!isEdit) getData().profiles.push(profile);
            await saveProfiles(getData().profiles);
            try {
              if (token.value.trim()) {
                await setSecret(profileSecretKey(profile.id), token.value.trim());
              }
              if (oauthCfg && clientSecret.value.trim()) {
                await setSecret("oauth-client:" + profile.id, clientSecret.value.trim());
              }
            } catch (e: any) {
              showToast(t("failed") + " (secret): " + (e?.message || String(e)), 3500);
            }
            showToast(isEdit ? t("saved") : t("serverAdded"));
            refresh();
          },
          { primary: true },
        ),
        btn(t("cancel"), () => closePage("server-form")),
      ),
    );
  });
}

async function browseDirectory(refresh: () => void): Promise<void> {
  const items = TRUSTED_DIRECTORY.map((d) => `${d.name} — ${d.description}`);
  const choice = await selectDialog(t("browseDirectory"), items);
  if (!choice) return;
  const entry = TRUSTED_DIRECTORY.find((d) => choice.startsWith(d.name));
  if (!entry) return;
  const url = entry.urlTemplate;
  const check = isAllowedUrl(url);
  if (!check.ok) {
    showToast(check.reason || t("invalidUrl"), 2500);
    return;
  }
  let token = "";
  if (entry.authType === "bearer") {
    const wantsToken = await confirmDialog(t("tokenOptional"), t("tokenOptional") + "?");
    if (wantsToken) token = (await promptDialog(t("tokenOptional"), "")) || "";
  }
  const profile: any = {
    id: uuid(),
    name: entry.name,
    url,
    transportHint: "auto",
    authType: entry.authType,
    secretKeys: [],
    headers: {},
    timeoutSec: 30,
    enabled: false,
    createdAt: Date.now(),
    lastConnectedAt: null,
    lastError: null,
    cachedTools: [],
    cachedProtocolVersion: null,
    tags: [entry.id],
    permissionOverrides: {},
    oauth: null,
  };
  getData().profiles.push(profile);
  await saveProfiles(getData().profiles);
  if (token) await setSecret(profileSecretKey(profile.id), token);
  showToast(t("serverAdded"));
  refresh();
}

async function openOAuthLogin(profile: any, refresh: () => void): Promise<void> {
  if (!profile.oauth) {
    showToast(t("editServer") + ": OAuth");
    openServerForm(profile, refresh);
    return;
  }
  const clientSecret = await getSecret("oauth-client:" + profile.id);
  const cfg: OAuthConfig = {
    authorizationEndpoint: profile.oauth.authorizationEndpoint,
    tokenEndpoint: profile.oauth.tokenEndpoint,
    clientId: profile.oauth.clientId,
    scopes: profile.oauth.scopes || [],
    redirectUri: profile.oauth.redirectUri || "http://localhost/oauth/callback",
    clientSecret: clientSecret || profile.oauth.clientSecret || "",
  };
  const pkce = await createPkce();
  const state = randomString(16);
  const loginUrl = buildAuthUrl(cfg, state, pkce);

  openPage("oauth", t("oauthStart") + " · " + profile.name, (body) => {
    body.append(note(t("oauthHint")));
    const area = textarea(loginUrl, 4);
    body.append(field(t("openAuthUrl"), area));
    body.append(
      row(
        btn(t("copyUrl"), async () => {
          const ok = await copyText(loginUrl);
          showToast(ok ? t("copied") : t("failed"));
        }),
      ),
    );
    const redirect = textarea("", 3, "http://localhost/oauth/callback?code=...&state=...");
    body.append(field(t("pasteRedirect"), withTools(redirect, textTools(redirect, { quietBox: false }))));
    const status = el("div", { style: { fontSize: "12px", marginTop: "6px" } });
    body.append(
      btn(
        t("apply"),
        async () => {
          const parsed = parseRedirect(redirect.value);
          if (parsed.error) {
            status.textContent = parsed.error;
            return;
          }
          if (!checkState(parsed, state)) {
            status.textContent = t("stateMismatch");
            return;
          }
          status.textContent = t("running");
          try {
            const tokens = await exchangeCode(cfg, parsed.code || "", pkce.verifier);
            await saveOAuthTokens(profile.id, tokens);
            status.textContent = t("loginDone");
            showToast(t("loginDone"));
            await connectProfile(profile);
            refresh();
          } catch (e: any) {
            status.textContent = t("failed") + ": " + (e?.message || String(e));
          }
        },
        { primary: true },
      ),
      status,
    );
  });
}
