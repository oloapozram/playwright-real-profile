# playwright-real-profile

Drive [Playwright](https://playwright.dev/) against your **real** Chrome
profile — with your existing cookies, logins, sessions, and extensions all
present — instead of a throwaway clean profile.

## Why

Chrome refuses to enable remote debugging when `--user-data-dir` points
directly at the canonical *User Data* directory:

> DevTools remote debugging requires a non-default user-data-dir.

The fix is small and reliable: point Chrome at a **junction** (Windows) or
**symlink** (macOS/Linux) that resolves to the same directory. Chrome checks
the literal path you pass, not the link's target, so debugging is allowed —
yet because the link resolves to your real profile, all your logins and
extensions are still loaded.

This avoids re-authenticating, clearing 2FA prompts, or rebuilding extension
state every time you automate something against a site you're already logged
into.

## Install

```sh
npm install playwright-real-profile
# Playwright is a peer dependency — install it if you haven't already:
npm install playwright
```

Requires Node 18+ and a locally installed Google Chrome (`channel: 'chrome'`).

## Usage

### Launch your real profile

```js
import { launchRealChrome } from 'playwright-real-profile';

const context = await launchRealChrome({ profile: 'Default' });
const page = context.pages()[0] ?? (await context.newPage());

await page.goto('https://example.com');
// ... your automation ...

await context.close();
```

`launchRealChrome(options)` returns a Playwright
[`BrowserContext`](https://playwright.dev/docs/api/class-browsercontext).

| Option        | Default                  | Description                                       |
| ------------- | ------------------------ | ------------------------------------------------- |
| `profile`     | `'Default'`              | Chrome profile directory name (e.g. `Profile 1`). |
| `headless`    | `false`                  | Run headless (uses `--headless=new`).             |
| `shimPath`    | `~/.playwright-real-profile-link` | Override the link-shim location.         |
| `userDataDir` | OS-detected (see below)  | Override the canonical user-data directory.       |

### Attach to an already-running Chrome (CDP)

```js
import { attachOverCDP } from 'playwright-real-profile/attach';

const result = await attachOverCDP({ endpoint: 'ws://127.0.0.1:9222' });
// -> { ok: true, endpoint, contexts, pages: [{ i, url, title }, ...] }
```

`attachOverCDP` returns a structured `{ ok, ... }` object rather than throwing,
so it's easy to use in scripts. The endpoint defaults to the `CDP_URL`
environment variable, then `ws://127.0.0.1:9222`. Both `ws://` and `http://`
forms work.

### CLI

```sh
# Launch your real profile and keep it open until you close the window
npx playwright-real-profile open --profile "Default"

# Inspect the tabs of an already-running Chrome over CDP
npx playwright-real-profile attach --endpoint ws://127.0.0.1:9222
```

### Start Chrome with a CDP port (Windows helper)

To attach, Chrome must be started with a debugging port. A parameterized
PowerShell helper is included:

```powershell
.\scripts\start-chrome-with-cdp.ps1                       # port 9222, Default profile
.\scripts\start-chrome-with-cdp.ps1 -Port 9333 -Profile "Profile 1"
```

It creates the junction shim if needed, launches Chrome with
`--remote-debugging-port` and `--remote-allow-origins=*`, then probes
`/json/version` to confirm the port is up.

## Important caveat: close Chrome first

**Fully close Chrome before launching or starting the debug port.** If any
`chrome.exe` (or the macOS/Linux equivalent) is still running, the new process
hands off to the existing instance and exits immediately — Playwright never
gets control and no debug port opens. On Windows, confirm no `chrome.exe`
remains in Task Manager; on macOS/Linux, check with `pgrep -i chrome`.

## How the OS detection works

The canonical Chrome *User Data* directory is resolved per platform:

| OS      | Path                                                          |
| ------- | ------------------------------------------------------------- |
| Windows | `%LOCALAPPDATA%\Google\Chrome\User Data`                      |
| macOS   | `~/Library/Application Support/Google/Chrome`                 |
| Linux   | `~/.config/google-chrome`                                     |

The link shim is created at `~/.playwright-real-profile-link` by default and
is repaired automatically if it's missing or points somewhere stale. On
Windows a directory **junction** is used (no admin rights required); on
macOS/Linux a directory **symlink** is used.

## Chrome 132+ note

From Chrome 132, launching with a remote-debugging port generally also
requires `--remote-allow-origins=*` (or a specific origin) or Chrome rejects
the WebSocket upgrade. The included PowerShell helper already passes this.
Chrome 132+ also supports an in-browser *Allow remote debugging* toggle at
`chrome://inspect/#remote-debugging`, which exposes a direct WebSocket
endpoint without the `/json/*` discovery routes — pass that `ws://` URL
straight to `attachOverCDP`.

## License

MIT
