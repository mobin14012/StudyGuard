# StudyGuard — Smart Study Time Tracker

StudyGuard is a Windows study timer that counts time spent in approved foreground applications and websites. It includes a dashboard, compact floating timer, activity history, and optional Chrome and Edge extensions. Study records stay on your PC.

[Visit the StudyGuard website](https://mobin14012.github.io/StudyGuard/) to see the app, try the focus demo, and download the current Windows release.

## Install on Windows

**Requirements:** Windows 10 or 11 (64-bit). You do **not** need Node.js or a development environment to install the app. Google Chrome or Microsoft Edge is needed only if you want browser tracking.

1. Open the [latest StudyGuard release](https://github.com/mobin14012/StudyGuard/releases/latest).
2. Under **Assets**, download **`StudyGuard.Setup.1.1.0.exe`**. The automatically generated **Source code** ZIP/TAR files are *not* installers.
3. Run the downloaded installer and follow its prompts. It installs for your Windows user without administrator access. Launch **StudyGuard** from the desktop shortcut or Start menu.
4. The installer is currently **not digitally signed**. Windows may show a SmartScreen warning. Only run a file downloaded from this repository's release if you trust it. To verify it, compare its SHA-256 hash with the value in the release notes:

   ```powershell
   Get-FileHash "$env:USERPROFILE\Downloads\StudyGuard.Setup.1.1.0.exe" -Algorithm SHA256
   ```

To update, download the newest installer from the same [Releases page](https://github.com/mobin14012/StudyGuard/releases) and install it over the existing app. Your local study history and approval rules are stored separately from the program under `%LOCALAPPDATA%\StudyGuard`. Back up that folder before a major update or uninstall.

## Start tracking

1. Open StudyGuard and click **Start study** on the Overview page. A session must be active before time can count.
2. For desktop apps, open **Approved resources → Applications → Add application** and select the executable you want to count.
3. For websites, complete the browser setup below, then approve a site using the extension popup or add its hostname under **Approved resources → Websites**. Visiting a site alone does **not** approve it.
4. Only approved foreground activity counts. In *Specific websites only* mode, private/incognito windows, disconnected extensions, and unapproved sites do not count, except that supported PDFs are automatically approved. Idle time (unless you enable Passive study mode), lock, and sleep do not count. You can pause, resume, or finish a session from the dashboard, mini timer, or tray menu.

### Set up Chrome or Edge website tracking

The browser extensions are included with the Windows installer, but you must load each one you want to use. Repeat these steps separately for Chrome and Edge:

1. **Launch StudyGuard first.** Open **Approved resources → Browser tracking**.
2. Click **Open extension folder** for the browser you are setting up. Keep that folder open.
3. In Chrome visit `chrome://extensions`; in Edge visit `edge://extensions`. Turn on **Developer mode**, click **Load unpacked**, and select the folder opened in step 2 (the `chrome` or `edge` folder itself, not its parent). These are locally loaded, unpacked extensions; they are not installed from the browser store.
4. Open the **StudyGuard extension popup** in that browser. Check that it says **Desktop connected**. If it says **Desktop disconnected**, copy the **Extension ID** shown in the popup. In StudyGuard go to **Approved resources → Browser tracking → Connect a locally installed extension**, paste the ID into the matching Chrome or Edge field, and click **Save IDs**. Reload the extension and reopen the popup. Do not swap the two browser IDs. The prefilled IDs may already match; in that case, no change is needed.
5. Navigate to a normal (not private/incognito) website, keep that tab in the foreground, and click **Approve this hostname** in the extension popup. It will appear in **Approved resources → Websites**. Click **Remove → Yes, remove** there to stop approving it; **Cancel** keeps it. Removing an approval does not delete previously recorded study history.

Website approval matches the hostname. You can also add a rule manually under **Websites**, with an optional path or subdomain setting. In **Browser tracking**, *Specific websites only* is the default; *Entire browser approved* is a separate setting that counts other websites too, so enable it only if you intend that behavior. PDFs opened in Chrome or Edge count automatically while a study session is active, including local PDFs; they do not need website approval and do not appear in the website list.

### Troubleshooting

- **Extension disconnected?** Keep StudyGuard running, confirm you loaded the correct browser folder and the popup's Extension ID matches the ID saved for that browser. After saving IDs, reload the extension. Start the desktop app before opening the extension.
- **Website not counting?** Start a study session, select the website tab in the foreground, make sure the extension says **Desktop connected**, and approve its hostname in the popup. Check that the rule is **Enabled** under **Websites** and that **Browser tracking** is set to the intended mode. Private/incognito pages do not count.
- **Nothing counting?** Check that the dashboard says **Windows monitor online** and that the resource is approved. If the Windows monitor cannot start, make sure the .NET Framework 4.8 runtime is available on your PC. The timer stops counting when the computer is idle, locked, or asleep.
- **Need to see your data?** Study records are stored locally in `%LOCALAPPDATA%\StudyGuard\studyguard.sqlite`. Use **Settings → Export JSON/CSV** for a readable export; copying the local data folder before updating provides a separate backup.

## Build from source (optional)

This is **not required** to install the release above. To build on Windows, install Node.js 20+ and the .NET Framework 4.8 developer tools (the build uses `C:\Windows\Microsoft.NET\Framework64\v4.0.30319\csc.exe`), then run:

```powershell
git clone https://github.com/mobin14012/StudyGuard.git
cd StudyGuard
npm install
npm test
npm run package
npm run test:native
npm run test:desktop
npm run test:ui
```

The generated installer is `release\StudyGuard Setup 1.1.0.exe`. The `npm run package` command builds the native Windows monitor, browser extensions, and desktop app before packaging. For implementation details, see [Architecture](docs/ARCHITECTURE.md) and [Setup notes](docs/SETUP.md).

## Privacy

Core tracking and study records are local. StudyGuard does not collect keystrokes, screenshots, page content, or unnecessary browsing history. The extensions send active-tab metadata for approved-site checks; query strings and fragments are discarded. The app uses exact extension IDs for its local native-messaging connection.
