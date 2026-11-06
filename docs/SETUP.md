# StudyGuard Windows setup

## Build

Install Node.js 20+ and the .NET Framework 4.8 developer tools (the build uses `C:\Windows\Microsoft.NET\Framework64\v4.0.30319\csc.exe`). In this project directory:

```powershell
npm install
npm test
npm run native
npm run build
npm run package
```

The NSIS installer is written to `release/`. It installs the Electron app and the native helper. Native messaging registration is created on first app start in the current user's `%LOCALAPPDATA%\StudyGuard` directory. No administrator permission is required.

## Browser setup

1. Start StudyGuard.
2. Open Approved resources → Browser tracking.
3. Click “Open extension folder” for Chrome or Edge.
4. Go to `chrome://extensions` or `edge://extensions`, enable Developer mode, choose **Load unpacked**, and choose that folder.
5. Copy the extension ID shown in the extension popup into StudyGuard’s Browser tracking setup for the matching browser and save it. IDs are validated and registered as exact native-messaging origins; wildcards are not used.
6. Add a domain under Websites. The popup can request approval for the active hostname when the desktop app is connected.
7. PDFs opened in Chrome or Edge count automatically in specific-websites mode. No hostname approval is required, including for local PDF files.

The extension sends only active-tab metadata (hostname/path, focus, incognito flag, browser window/tab IDs, and a PDF marker). It strips query and fragment data. To recognize PDFs, it reads only the main-frame `Content-Type` response header; page content and browsing history are not inspected. Unsupported pages, private windows, disconnected extensions, multiple ambiguous reports, and stale reports fail closed.

## Usage

Add executable files under Approved resources → Applications. Chrome and Edge must be configured separately and are never approved by adding the browser executable. Start a session, then minimize the window; the tray menu controls the session. “Entire browser approved” is an explicit setting for each browser. PDF documents opened in either browser count automatically while the browser is the foreground application; other websites still require a matching website rule. Passive study mode bypasses idle cutoff and should only be used when the user intentionally chooses it.

## Verification

`npm test` exercises domain safety, fail-closed browser policy, idle handling, monotonic engine behavior, migrations, persistence and local-day splitting. `npm run test:native` checks the compiled Win32 helper identity path. `npm run test:desktop` starts the packaged desktop process briefly. Hands-on Windows acceptance remains necessary for lock/sleep, multiple browser profiles/windows, tray behavior, installer uninstall, Store-packaged WhatsApp identity, and actual Chrome/Edge native messaging.

## Limitations

Native messaging host registration uses the extension IDs entered by the user because unpacked extensions and browser-store packages have different identities. A store-published release should ship fixed store IDs and move registration to the installer. The monitor samples every 100 ms rather than using a full event-hook service; timer authority remains monotonic and bounded, and CPU impact is intentionally small. A crash preserves through the most recent one-second checkpoint and does not fabricate time during the outage.
