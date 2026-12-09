# MCP Hub for Acode

MCP client plugin for Acode on Android. It connects to remote MCP servers, shows their tools, resources and prompts, and lets you run them from inside Acode. The plugin is a client only: no server, no stdio, no local runtime.

Developer: Dayasagar Kumar
Support and community: https://t.me/dayasagar_support
Repository: https://github.com/Daya180407/MCP-Hub-for-Acode

Version: 1.0.5

## Features

### Servers

- Add, edit, delete, connect, disconnect and test a server.
- Auth types: none, bearer token, OAuth (PKCE).
- Custom headers, request timeout, tags.
- Trusted directory: GitHub MCP, DeepWiki, Context7.
- Export servers to JSON and import them on another device (no secrets are exported).
- Connection state, tool count and protocol version on each card.

### Tools

- Tools from one server or from all connected servers together.
- Search by name and description.
- Risk badge for each tool (low, medium, high).
- Run form built from the tool input schema, with required field checks.
- Run form works without the keyboard: on/off switch, −/+ steppers, pick list for choices, paste button, current file button and value chips.
- Results: text, JSON, images, resources, errors.
- Copy, save to a file, insert at the cursor, cancel a running call.
- Result size is capped (default 1 MB) and display is capped (default 50 KB).

### Resources and prompts

- List resources and read them.
- List prompts, fill arguments in a tap form and get the prompt messages.

### AI chat

- Chat with an OpenAI-compatible API (OpenAI, OpenRouter, Groq, a local server).
- The model can call MCP tools from all connected servers.
- Tool use follows the same permission rules as manual runs.
- Stop button, tool call status, new chat.
- Model, base URL, API key and system prompt are in Settings.
- Quick ask chips and a paste button, so a message can be sent with taps only.

### Security and control

- Server URLs are checked: https only, plain http only for localhost.
- Tokens and API keys stay in Acode encrypted storage.
- Token masking and argument redaction.
- Safe mode: ask before a medium-risk tool runs.
- Saved permission per server and tool: allow once, always allow, deny.
- Rate limit per server (default 30 calls per minute).
- Audit log with time, tool, server, risk, permission, duration, status and redacted arguments.
- Request cancellation and timeouts.

### Keyboard-free use

- No field needs typing. Text fields stay closed against the keyboard and have Type, Paste and Clear buttons.
- Number fields have − and + buttons. On/off fields are large switches. Choice fields use the Android picker.
- Tool fields that need a path have a Current file button that fills the open file path.
- Server form chips fill the name and URL of GitHub MCP, DeepWiki or Context7.
- Settings number fields have − and + buttons. API base URL and model have preset chips.
- Save file uses a default name. Use Save as when you want a different name.
- The keyboard opens only when you tap Type.

### Other

- Sidebar app with quick actions.
- Commands: open, servers, tools, chat, settings.
- English and Hindi UI.
- History of 10 to 500 calls, filter, details, export, clear.
- Log viewer in Settings.
- Offline cache of the last tool list.

## Protocol support

- Modern MCP 2026-07-28: stateless requests with `_meta` version, client info and capabilities, `Mcp-Method` and `Mcp-Name` headers, and `x-mcp-header` parameter mirroring.
- Legacy MCP 2025-11-25, 2025-06-18, 2025-03-26 and 2024-11-05: `initialize` handshake, session id.
- Deprecated HTTP+SSE transport (2024-11-05): endpoint event probe.
- Streamable HTTP only. No stdio and no WebSocket.

## Install in Acode

1. Build the plugin (see below) or download `plugin.zip`.
2. In Acode: Plugins, plus button, Remote, paste the plugin.zip URL.
3. Open the MCP Hub sidebar or run the command `mcp-hub.open`.

## Build and test

```sh
npm ci
npm run typecheck
npm run build     # writes dist/main.js and plugin.zip
npm test          # builds and runs the test suite
```

`npm test` needs `jsdom` (a dev dependency) to test the UI in Node.

## Test coverage

The suite has 33 tests:

- MCP transport against a local mock server: modern, legacy handshake, legacy-only version fallback, old SSE, header validation, `x-mcp-header` mirroring (with and without a tool list), SSE tool results, cancellation, unknown methods, 401 handling.
- Security: URL allowlist, redaction, risk classifier, safe mode, permissions, rate limit.
- Data: schema validation, history limit, storage, config import/export, tool runner.
- UI: all six tabs render, tool form, tap-only tool form fill, result view, servers list, full chat flow with one MCP tool call.

## Limits and notes

- Chat needs an OpenAI-compatible API. Some hosts may block requests from the Android WebView (CORS).
- OAuth uses a manual PKCE step: open the login link, sign in, then paste the full redirect URL. There is no deep-link callback on Android.
- Local stdio MCP servers are not supported by design.
- The plugin is tested with the automated suite. On-device behavior still needs a check on a real device.
