# Changelogs

## 1.0.6

Repository link fix. Automated tests: 33.

- Fixed: the market rejected 1.0.5 with "Invalid repository link". The GitHub repository was private, so the link showed a 404 error. The repository is now public and the link opens for everyone.
- No code change.

## 1.0.5

New plugin icon. Automated tests: 33.

- Changed: the icon is an original MCP Hub mark, a cyan hub with eight nodes on a dark rounded square. It is no longer the Acode logo.
- No code or behaviour change.

## 1.0.4

Keyboard-free use. Automated tests: 33.

- Added: every tool form field has tap controls. Boolean fields are large on/off switches, numbers have − and + buttons, choices use the Android picker.
- Added: Type, Paste and Clear buttons on text fields. The keyboard stays closed until Type is tapped.
- Added: Current file button for path, file, folder and glob fields.
- Added: value chips from the schema default, examples and format.
- Added: server form chips fill the name and URL of a directory server.
- Added: prompt arguments use the tap form instead of one keyboard prompt per argument.
- Added: quick ask chips, paste and clear buttons in chat.
- Added: − and + buttons in Settings, plus preset chips for the API base URL and model.
- Added: Settings import reads the clipboard first.
- Changed: Save file uses a default name, and Save as asks for a name.
- Changed: adding a server from the directory uses the directory name and URL, so no typing is needed.

## 1.0.3

Review fixes and hardening. Automated tests: 32.

- Fixed: a server that lists only legacy protocol versions now falls back to the initialize handshake.
- Fixed: a second tap on Send cannot start a second chat turn.
- Fixed: after a stopped chat turn, incomplete tool history is removed before the next request.
- Fixed: the chat tool loop stops after the Stop button is pressed.
- Fixed: stale tool and prompt lists can no longer overwrite a newer list.
- Fixed: a closed permission dialog denies the call instead of throwing.
- Fixed: deleting a server no longer fails when secret storage is absent.
- Fixed: OAuth token requests and imported OAuth settings must pass the URL allowlist.
- Fixed: OAuth redirect state is always checked; Basic auth supports UTF-8 client secrets.
- Fixed: imported OAuth profiles with unsafe endpoints lose their OAuth settings.
- Fixed: custom headers cannot override MCP protocol headers.
- Fixed: duplicate x-mcp-header names reject the tool, as the protocol requires.
- Added: http for local IPv6 (::1) servers.
- Changed: Save result falls back to an unsaved editor tab when a new file cannot be created.
- Changed: settings, server secrets and file saves show errors instead of failing silently.

## 1.0.2

- Removed a no-op page hide handler from the shipped plugin.
- Removed a test-only storage reset helper from the shipped source.
- No feature or behaviour change. Automated tests: 28.

## 1.0.1

- Fixed: number and integer fields in the tool form had no input box.
- Fixed: cache file is read as UTF-8 text and then parsed, which works with Acode cache files.
- Added: the max result size setting is now enforced (default 1 MB).
- Changed: network errors fail fast instead of trying every transport.
- Added: automated test suite (28 tests) for transport, security, storage, UI and chat.
- Changed: exported server config drops authorization, token, secret, API key and cookie headers.
- Added: clear 401 and 403 messages; tool header mirroring works even without a fresh tool list.

## 1.0.0 (all phases)

- Phase 2: multi-server tool list, resources, prompts, permission centre, audit details, settings, English and Hindi UI, server import and export, result actions.
- Phase 3: AI chat with MCP tool calling, OAuth PKCE login, safe mode, per-tool permissions, rate limit, request cancel.
- Protocol: modern MCP 2026-07-28, legacy initialize fallback and old HTTP+SSE fallback.
- Developer: Dayasagar Kumar. Support: https://t.me/dayasagar_support

## 0.1.0 (Phase 1 MVP)

- First release: MCP client over Streamable HTTP, tool discovery, dynamic forms, history, security layer.
