<p align="center">
  <img src="site/assets/mark.svg" width="72" height="72" alt="">
</p>
<h1 align="center">StudyGuard</h1>
<p align="center"><strong>Make room for real focus.</strong> Count the time you spend on the work you choose.</p>
<p align="center">
  <a href="https://mobin14012.github.io/StudyGuard/">Website &amp; demo</a> ·
  <a href="https://github.com/mobin14012/StudyGuard/releases/latest">Download</a> ·
  <a href="#install-on-windows">Install</a> ·
  <a href="#set-up-chrome-or-edge-website-tracking">Browser setup</a> ·
  <a href="#troubleshooting">Troubleshooting</a>
</p>

![StudyGuard dashboard with a session timer, a daily goal, a weekly bar chart, and recent activity. The screenshot uses sample study data.](site/assets/overview.png)

StudyGuard is a study timer for **Windows 10 and 11 (64-bit)**. Start a session, then work in the apps and websites you’ve approved. The timer waits when you switch to an unapproved resource. Keep the floating timer beside your notes, or open Analytics to see where your time went. **Your study history stays on your PC. No account required.**

## Install on Windows

**The installer includes the desktop app and both Chrome and Edge extensions. You don’t need Node.js to install it.**

1. Open the [latest release](https://github.com/mobin14012/StudyGuard/releases/latest) and download the Windows `.exe` under **Assets**. For v1.1.0, the file is [`StudyGuard.Setup.1.1.0.exe`](https://github.com/mobin14012/StudyGuard/releases/download/v1.1.0/StudyGuard.Setup.1.1.0.exe).
2. Run the installer and follow the prompts. It installs for your Windows user without requiring administrator access.
3. Open **StudyGuard** from the Start menu or desktop shortcut. If you want to track websites, [load the extension for your browser](#set-up-chrome-or-edge-website-tracking).

<details>
<summary><strong>Verify the installer or update an existing copy</strong></summary>

The installer is unsigned, so Windows may show a SmartScreen warning. Compare your file’s SHA-256 result with the checksum in the [v1.1.0 release notes](https://github.com/mobin14012/StudyGuard/releases/tag/v1.1.0):

```powershell
Get-FileHash "$env:USERPROFILE\Downloads\StudyGuard.Setup.1.1.0.exe" -Algorithm SHA256
```

To update, finish any active session, exit StudyGuard from the tray, and run the new installer. Settings, approvals, and history live separately under `%LOCALAPPDATA%\StudyGuard`. You can copy that folder for a backup while the app is closed.

</details>

## Start tracking

1. In **Approved Resources → Applications**, click **Add application** and select the `.exe` you use to study. For websites, follow the browser setup below.
2. Click **Start study** on Overview and return to your approved resource.
3. Click **Finish session** when you’re done. Open **Sessions** to see the approved time and recorded intervals.

| Control | What it does |
| --- | --- |
| **Start study** | Starts a session. The total only advances while an approved foreground resource qualifies. |
| **Pause / Resume** | Pause manually and continue the same session later. |
| **Open mini timer** | Keep a compact, always-on-top timer nearby. Start, pause, resume, finish, or open the dashboard from it. |
| **Analytics** | See daily goals, streaks, a calendar heatmap, time by resource, and trends over a selected date range. |
| **Sessions** | Browse completed and recovered sessions, inspect their intervals, or export your records. |

<details>
<summary><strong>See the floating timer and analytics</strong></summary>

<p align="center"><img src="site/assets/mini.png" width="259" alt="Floating StudyGuard timer paused, with Resume, Finish, and dashboard controls."></p>
<p align="center"><img src="site/assets/analytics.png" width="650" alt="StudyGuard analytics showing a weekly study-time bar chart and a monthly activity calendar."></p>

</details>

## Set up Chrome or Edge website tracking

Both extensions are **bundled with the installer**. Load the one you want to use once in each browser:

1. Start StudyGuard. In **Approved Resources → Browser tracking**, click **Open extension folder** next to Chrome or Edge.
2. In your browser, open `chrome://extensions` or `edge://extensions`. Turn on **Developer mode**, choose **Load unpacked**, and select the folder StudyGuard opened. Select the browser’s folder itself, not its parent.
3. Open the StudyGuard extension popup and check for **Desktop connected**.
4. On a regular website, click **Approve this hostname** in the popup. The rule appears under **Approved Resources → Websites**. Visiting a site alone never approves it.

You can also add an exact hostname manually, optionally limiting it to a path or including subdomains. Under **Websites**, you can edit, disable, or remove a rule. Removing a rule keeps your previously recorded time.

| Browser policy | What counts |
| --- | --- |
| **Specific websites only** (default) | Approved sites in a focused tab with a live extension connection. Recognized PDFs, including supported local PDFs, count automatically without a hostname rule. Private tabs are excluded. |
| **Entire browser approved** | Counts the foreground browser application without checking individual tabs or website rules. Choose this only if you want that behavior. |

## Privacy

StudyGuard stores sessions, approved resources, and settings in `%LOCALAPPDATA%\StudyGuard\studyguard.sqlite`. Core tracking requires no account or cloud sync. The optional extensions share active-tab metadata with the local desktop app; query strings and fragments are excluded from activity reports. They use response headers to recognize web PDFs and do not collect screenshots, keystrokes, or page contents.

Open **Settings → Data and Export** to export CSV or JSON, or delete study history without removing your approvals.

## Troubleshooting

| What you see | What to do |
| --- | --- |
| **Desktop disconnected** in the extension | Start StudyGuard and confirm the correct Chrome or Edge folder was loaded. If the ID differs, copy it from the popup to the matching field in **Browser tracking → Connect a locally installed extension**, click **Save IDs**, and reload the extension. |
| The timer says **Waiting** | Start or resume a session and bring an enabled resource to the foreground. For websites, check that the extension is connected and that the hostname and path match your rule. |
| The timer stops while you’re reading | The default idle cutoff pauses counting. For hands-free reading or lectures, adjust the timeout or enable **Passive study mode** under **Settings → Tracking**. Foreground approval still applies. |
| The dashboard says **Monitor offline** | Restart StudyGuard. If the monitor still can’t start, check that the .NET Framework 4.8 runtime is available on the PC. |

## Build and test

For development on Windows, use Node.js 20+ and the .NET Framework 4.8 developer tools. The prebuilt installer does not require this setup.

```powershell
npm install
npm test
npm run package
npm run test:native
npm run test:desktop
npm run test:ui
```

The installer is written to `release/`. UI tests run with isolated sample data and save screenshots to `test-results/`.

## How it works

- [`native/`](native/) monitors foreground Windows activity, idle time, and lock and sleep state.
- [`extensions/`](extensions/) reports foreground browser activity through a local connection with the desktop app.
- [`desktop/`](desktop/) applies approval rules, runs the timer, and stores approved intervals in SQLite.
- [`src/`](src/) renders the dashboard, mini timer, resources, history, and settings.
- [`site/`](site/) contains the public website and its interactive demo.

See [Architecture](docs/ARCHITECTURE.md) and [Setup notes](docs/SETUP.md) for more detail.

## License

[MIT](LICENSE)
