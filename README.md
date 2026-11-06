# StudyGuard — Smart Study Time Tracker

StudyGuard is a Windows desktop study timer that counts only approved foreground applications and approved foreground websites. It is built for Windows 10/11 with Electron + React, a C# Win32 monitoring helper, SQLite (sql.js), and Chromium Manifest V3 extensions for Chrome and Edge.

## What is implemented

- Native foreground executable and packaged-application identity detection.
- Monotonic, crash-conscious timer engine with disjoint activity intervals.
- Fail-closed idle, stale monitor, lock, sleep, browser disconnect, unsupported URL and ambiguous-tab handling.
- Exact hostname, optional subdomain and optional path website rules.
- Separate “specific websites only” and explicit “entire browser approved” modes for Chrome and Edge.
- Automatic counting for PDFs opened in Chrome or Edge, including local PDF files, without approving each PDF hostname.
- Secure native messaging registration with exact extension allowlists and a per-user random named-pipe token.
- SQLite schema/migration, atomic persistence, last-good backup recovery, reports and local-day splitting.
- Dashboard, live state, goal ring, weekly activity, analytics, resource management, settings, exports, tray menu and mini timer.
- Chrome and Edge unpacked MV3 extensions with active tab/window/focus/navigation updates and reconnection.
- NSIS Windows installer configuration.

## Build and test

```powershell
npm install
npm test
npm run native
npm run build
npm run package
```

The installer is generated at `release/StudyGuard Setup 1.0.0.exe` after `npm run package`. Detailed browser setup, permissions, test scope, and limitations are in [`docs/SETUP.md`](docs/SETUP.md). Architecture and security boundaries are in [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md).

## Privacy

Core operation is offline and local. StudyGuard does not collect keystrokes, screenshots, page content, account data, advertising identifiers or unnecessary browser history. Website records store domain/path rules and activity intervals; query strings and fragments are discarded.

## Validation status

Automated Node tests cover the tracking policy, timer state behavior, website matching, idle handling, persistence, migrations and report boundaries. The native helper builds and has an identity smoke test. The Windows installer was generated successfully in this workspace. A final hands-on run on a target Windows machine is still required for OS lock/sleep, multiple browser profiles/windows, Microsoft Store app identity, native-messaging extension installation and installer uninstall behavior.
