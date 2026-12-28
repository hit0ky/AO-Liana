# Security Policy / Политика безопасности

AO Liana is an independent, fan-made desktop companion for Albion Online. This document describes its security model, network access, integrity checks and how to report a vulnerability.

AO Liana — независимый фанатский настольный помощник для Albion Online. Здесь описаны модель безопасности, сетевые запросы, проверка целостности и порядок сообщения об уязвимостях.

## Supported versions / Поддерживаемые версии

Security fixes are provided for the latest released version and the `main` branch. Older versions may not receive fixes.

Исправления безопасности выпускаются для последней версии и ветки `main`. Старые версии могут не получать исправления.

## Security model / Модель безопасности

- **No game memory reading, client injection or modification, or game file changes.** AO Liana reads network traffic passively and uses public web APIs plus local UI state. The optional Scripts section sends keyboard presses through Windows input while Albion Online is active; it is off by default and described below.
- **No telemetry, analytics, advertising or webhooks.** Credentials, passwords, cookies, Discord tokens, browser profiles and other secrets are not collected or stored.
- **Local-only server.** The Node.js backend listens on loopback (`127.0.0.1`) and serves the bundled WebView2 UI. It is not exposed to the network. State-changing POST requests require same-origin `application/json` requests and have a 64 KB body limit.
- **Isolated storage.** The app has its own WebView2 profile and does not open or read your regular browser profile.
- **No obfuscation or hidden scripts.** The application is plain JavaScript/HTML/CSS and C# compiled from the visible `desktop/` sources. There are no npm runtime dependencies; Node.js and WebView2 libraries are bundled with their licenses.

## Network access / Сетевые запросы

All outbound requests go to the public hosts below over HTTPS (HTTP is allowed only for localhost in tests/custom local feeds):

| Domain | Purpose |
| --- | --- |
| `api.github.com` | Check `hit0ky/AO-Liana` latest GitHub Release for in-app updates |
| `github.com` | Update download links, fallback update checks via the releases Atom feed and `SHA256SUMS.txt`, release links opened in the browser |
| `raw.githubusercontent.com` | Download public game data from `xxWiFixx/avalon-mapper`, `Vader773/Albion-Online-Calculator`, `ao-data/ao-bin-dumps`; fallback Discord invite from `hit0ky/AO-Liana/main/discord.json` only if live Discord discovery fails |
| `gameinfo-ams.albiononline.com`, `gameinfo.albiononline.com`, `gameinfo-sgp.albiononline.com` | Albion Online public game API (Europe, Americas, Asia) |
| `europe.albion-online-data.com`, `west.albion-online-data.com`, `east.albion-online-data.com` | Albion Online Data Project market prices |
| `killboard-1.com` | Kill/death details and victim inventory |
| `render.albiononline.com` | Item and spell icons |
| `npcap.com` | Official Npcap homepage and installer downloads (`/dist/`) |
| `discord.com` / `discord.gg` | Public Discord server widget and invite validation to resolve the current AO Liana server invite (anonymous, no token); invite pages open only when the user clicks the sidebar Discord card |
| `127.0.0.1` / `localhost` | Local backend loopback only |

`wiki.albiononline.com` appears only as an attribution URL inside bundled data and is not requested. Microsoft Edge WebView2 Runtime may perform its own Microsoft update checks; that is the third-party runtime, not AO Liana code.

## Scripts / Скрипты

- The Scripts section is optional and disabled by default. It does not read game memory, inject into the game client or modify game files.
- The desktop host (`desktop/AtlasHost.cs`) polls `GetAsyncKeyState` for the configured hotkeys only while the Albion Online window is in the foreground, resets runtime state when you leave the game and injects key taps with Windows `SendInput` using scan codes. Injected keys are suppressed briefly to avoid feedback loops. No mouse input is generated.
- The configuration is stored locally in `macros.json`. Enabling the Q spammer or any rotation shows a warning that this may be considered cheating, may violate the rules of Albion Online and lead to an account ban; you use it at your own risk and take full responsibility.

## Npcap capture / Захват Npcap

- The capture helper (`desktop/CaptureHost.cs`) uses Npcap `wpcap.dll` in passive read-only mode (`pcap_open_live` with promiscuous mode off, Ethernet and raw-IP/TUN/loopback link types).
- The BPF filter is fixed in code: `udp and (port 4535 or port 5055 or port 5056 or port 5057 or port 5058)`. It cannot be overridden by command-line arguments. For raw-IP/TUN link types the same Albion port check is additionally enforced in user space.
- Only UDP payload records with a 4-byte length prefix and a 12-byte local header are passed from the helper to the local Node.js process over stdout (buffered in 128 KB chunks flushed every 30 ms). Packets are parsed locally (Photon protocol) to build loot/trade/DPS/overlay state; **raw dumps are never uploaded or sent to any external server**.
- The overlay OCR script captures only a small screen region while the overlay is active and the game is foreground, uses Windows OCR locally, stores temporary BMPs in `%TEMP%` and removes them on exit. Recognized zone names, portal type and the tooltip closing time are sent only to the local loopback backend; screenshots and pixels never leave the PC.

## Npcap automatic installation / Автоустановка Npcap

- Installation is **optional and user-initiated** from the app UI or the launch reminder. You can always install Npcap manually from the official site [npcap.com](https://npcap.com/) ("Install Npcap in WinPcap API-compatible Mode").
- Auto-install downloads the pinned official installer `https://npcap.com/dist/npcap-1.88.exe` (1.90 has a known driver-service creation bug, `0x800700b7`) and requires a minimum file size.
- Before running anything, `src/npcap-install.ps1` verifies the Windows Authenticode signature with `Get-AuthenticodeSignature`: status must be valid and the signer subject must match `Nmap Software LLC`. It then launches the installer with UAC (`Start-Process ... -Verb RunAs`) and `/winpcap_mode=enforced /admin_only=disabled /loopback_support=disabled /dot11_support=disabled /force`, so the app (which runs as a standard user) can capture without running as administrator.
- Uninstall is user-initiated from the same panel: the app stops capture and runs the official Npcap uninstaller (`QuietUninstallString` from the `NpcapInst` uninstall registry key, or `Uninstall.exe` in the Npcap folder) elevated with `/S` through UAC, then waits until the uninstall entry is gone.
- The installer is not pinned by an independent SHA-256 in the app; trust relies on HTTPS `npcap.com` plus the Authenticode signature check.

## Auto-update / Автообновление

- Releases are read from `https://api.github.com/repos/hit0ky/AO-Liana/releases/latest`; if that API is unavailable or rate-limited, AO Liana falls back to `https://github.com/hit0ky/AO-Liana/releases.atom`, reads `SHA256SUMS.txt` from the release download URL and downloads `AO-Liana-<version>-Windows-x64.zip` directly.
- A SHA-256 checksum is required: it is taken from the GitHub Release asset `digest` (`sha256:...`) or from lines in the release body (the workflow writes the same values into `SHA256SUMS.txt`). If no checksum is found, the update is refused (`update-no-checksum`).
- The archive size is capped at 300 MB. After download the file is hashed with SHA-256 and compared before extraction; a mismatch aborts and deletes the archive (`update-checksum-mismatch`). Only then is the staged update validated and applied with a restart via `update-install.ps1`.
- Automatic checks at startup and every 30 minutes can be disabled in **Settings → Updates → Check for updates automatically**. Manual **Check for updates** always remains available. Settings are stored in `desktop.json` under the legacy data folder.
- Downloading, checksum verification and extraction can be cancelled from **Settings → Updates**; partial files and the staged version are removed. Installation after the restart signal has been sent is not cancellable.
- Trust is anchored in HTTPS to GitHub and the repository's release permissions; there is no separate code-signing key for the update feed.

## Data folder / Папка данных

AO Liana stores local data in `%LOCALAPPDATA%\AvalonAtlas` (settings `desktop.json`, overlay `overlay.json`, Scripts `macros.json`, saved routes, timers and portal trip history with entry/exit zones and closing deadlines `routes.json`, capture name cache `capture-names.json`, trade history `trade-history.json`, downloaded updates in `updates\`, and the isolated `WebView2\` profile) and the downloaded data cache in `%LOCALAPPDATA%\.avalon-atlas\data-cache`.

`AvalonAtlas` (and `.avalon-atlas`) are **legacy folder names from earlier builds** of the same app (previously called Avalon Atlas). They are intentionally kept for backward compatibility so existing settings and history survive updates. Both paths are local-only and the uninstaller removes them. Other than the optional `HKCU\Software\Microsoft\Windows\CurrentVersion\Run` value `AOLiana` for autostart and temporary OCR files in `%TEMP%`, AO Liana does not write to user profile or system locations.

## Verifying releases / Проверка релизов

- Windows x64 builds are produced by GitHub Actions (`.github/workflows/release.yml`) on `windows-latest` from a pushed `v*` tag that matches `package.json`. The workflow runs `node --test`, builds with `desktop/Build-Desktop.ps1` (Node.js 24 bundled, .NET Framework `csc.exe`, vendored WebView2 DLLs), creates `AO-Liana-<version>-Windows-x64.zip` and `AO-Liana-<version>-Source.zip`, generates `SHA256SUMS.txt` and attaches all files to the GitHub Release.
- Verify a download with PowerShell:

```powershell
Get-FileHash -Algorithm SHA256 .\AO-Liana-<version>-Windows-x64.zip
Get-Content .\SHA256SUMS.txt
```

Compare the SHA-256 with `SHA256SUMS.txt` from the same release (and with the checksum in the release body/asset digest). `SHA256SUMS.txt` is included starting with workflow-built releases; older releases list checksums in the README/release notes.
- The Windows executable is **unsigned** (there is no paid code-signing certificate). SmartScreen warnings are expected; the SHA-256 match proves the file matches the published archive, and building from `src/` lets you verify the source yourself.
- Build from source on Windows with Node.js 24 and .NET Framework 4.x:

```powershell
git clone https://github.com/hit0ky/AO-Liana.git
cd AO-Liana
node --test
powershell -ExecutionPolicy Bypass -File .\desktop\Build-Desktop.ps1
```

Output: `dist\AO Liana <version>\AO Liana.exe`.

## Reporting a vulnerability / Сообщение об уязвимости

Please report security issues privately through GitHub Security Advisories ("Report a vulnerability" on the repository's **Security** tab) if available, or contact the maintainer on Discord (`hit0ky`). Include the AO Liana version, Windows version, reproduction steps, impact and any relevant logs. Do not include passwords, tokens or other secrets. Do not publish exploit details before a fix is released.

Пожалуйста, сообщайте об уязвимостях приватно через GitHub Security Advisories (кнопка «Report a vulnerability» на вкладке **Security** репозитория) или свяжитесь с автором в Discord (`hit0ky`). Укажите версию AO Liana, версию Windows, шаги воспроизведения, последствия и логи. Не присылайте пароли, токены и другие секреты и не публикуйте детали эксплойта до выхода исправления.
