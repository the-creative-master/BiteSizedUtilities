# Windows desktop app (Python + PyInstaller)

This folder is `desktop/` in the repository. `.github/workflows/desktop-release.yml` builds and
publishes the same exe on a Windows runner, pinned to Python 3.15.2 and to the versions in
`requirements-desktop.txt`, and it compares the sha256 it computed on the runner with the digest
GitHub reports for the published asset before it calls the run a success. `windows/README.md`
keeps this app apart from the 1536-byte launcher in that folder, which is a different file with
the same name.

This is a small native Qt window that displays the existing BiteSized Utilities app using
PySide6-WebEngine. It does not open a separate browser window or iframe the public site, and it
requires no Node.js, .NET, winget, or PowerShell on your PC. On first launch it fetches the
published site into a folder on disk, shows a progress bar while anything that changed
downloads, and then serves that local copy from a loopback address inside its own window:
after the first fetch it runs fully offline, checking once per launch whether the hosted
copy has moved (see *The offline copy* below). The launcher opts QtWebEngine Chromium
into GPU acceleration at startup — GPU rasterization, accelerated 2d canvas and an
unblocked GPU list — and deliberately never asks for WebGPU, so paint, compositing and
WebGL get the GPU while the on-device AI keeps its CPU fallback. Downloads the page
offers (a utility saved as one HTML file included) get a save dialog inside the window.

## Build it here

1. Put Python 3.15.2 on `PATH`, and check with `python --version`.
2. Run `build_windows.bat` from this folder. It makes `.venv-desktop`, installs
   `requirements-desktop.txt` into it, and runs PyInstaller from it.
3. Two downloads land in `desktop\dist\`: the single-file `BiteSizedUtilities.exe` (run it as-is) and `BiteSizedUtilities-win64.zip`, the app folder zipped — unzip that anywhere and run the exe inside the folder.

Nothing in `dist\`, `build\`, `.venv-desktop\` or the generated `*.spec` is committed;
`desktop-assets\` is, because a build cannot invent the icon. The first build downloads a couple
of hundred megabytes of Qt, which is why the result is large and why a build takes a few minutes. On Python 3.15 specifically, what makes this work is the wheel rather than
luck: PySide6-WebEngine 6.12.1.140 ships `cp310-abi3` wheels with `requires_python <3.16,>=3.10`,
and a stable-ABI wheel is built once for 3.10 and loaded by every interpreter up to 3.15.

## Build it on a runner

Push a tag matching `desktop-v*`, or press *Run workflow* on **Build and publish the Windows
desktop app** and give it a version such as `0.1.1`. A version may carry an `-rcN` suffix
(for example `1.0.0-rc1`): an rc is published as a GitHub *prerelease* and never becomes
`releases/latest`, so neither the kitchen's Windows app button nor the updater hands it out
until a full release is cut. Either way the workflow writes
`desktop_version.py`, builds both shapes with the same PyInstaller commands as the batch file, checks
that each exe starts with `MZ` and is at least 20 MB (the folder measured whole), zips the folder,
publishes both assets (as the newest release, unless it is an rc), and
then reads the asset's name and digest back from GitHub before it lets the run go green.

Actions has to be enabled on the repository and allowed to create releases for any of that to
happen; until a release carrying both assets exists, there is nothing for the updater to install and
nothing for the button to serve. And there is no local Windows machine in this repository and
nobody here has run a built exe, so a green run says the file was built, measured and published
— not that it launches.

## The offline copy

The exe carries no copy of the kitchen. On every launch the wrapper fetches
`offline-manifest.json` from the hosted site \u2014 the build writes it into `dist/` listing
every shipped file with its sha256, split into the application shell ("core", a few MB)
and the heavy payloads ("extras": the games cabinet, the CodeHub runtimes, the ONNX
builds, self-hosted model weights) \u2014 and compares digests before it downloads anything:

- **Same core digest** (and every core file present): the window opens on the saved copy
  immediately. This is the normal launch, and an unreachable host lands in the same place
  via the saved copy.
- **Different**: a progress bar while the changed core files download, each verified
  against the manifest's sha256 before it replaces anything, then the window opens.
- **Extras** follow in the background after first paint, with progress on the status line,
  so hundreds of megabytes never stand between a double-click and the kitchen. Offline,
  they simply wait for the next launch.

The synced copy lives in `%LOCALAPPDATA%\BiteSizedUtilities\site\`, served to the window
over `http://127.0.0.1:18741/` (falling back to the next free port in 18741\u201318760): a
stable loopback origin matters because the kitchen's settings, threads and keys sit in
localStorage keyed by origin. The profile (storage and cache) stays where it always was,
beside it. `desktop/test-offline-sync.py` exercises the whole sync flow headlessly against
a throwaway server (`python test-offline-sync.py` in this folder) \u2014 what it cannot prove
is the Qt half, for the same reason as everywhere else in this file: no Windows machine here.

## Updates

At startup, the app checks the repository's latest GitHub Release. If it contains a newer
`BiteSizedUtilities-win64.zip` or `BiteSizedUtilities.exe` — a release carries both shapes — the app
asks before downloading and checks GitHub's SHA-256 asset digest when available. Offered both, it
takes the zip: it extracts the folder it carries, then — once it has exited — swaps the whole app
folder for the new one and restarts it. Offered only the exe, it copies the new exe over itself
instead, as updates worked before the folder build existed. It will only replace itself when it is
running as the packaged exe on Windows, in a folder it can write to.

## Releases belong to the desktop app

The kitchen's **Windows app** button resolves
`releases/latest/download/BiteSizedUtilities.exe` and its sibling
`BiteSizedUtilities-win64.zip` — the stable latest addresses desktop 1.0.0 made safe by
promoting a full release carrying both shapes to Latest (while the newest full release
was the older exe alone, a latest zip address would have 404'd and the exe address would
have handed out that old build, so the button named its release by tag) — and `UpdateChecker` in `launcher.py` reads
`releases/latest` and parses a version out of its tag. So the newest release on this repository
has to be a desktop release carrying both assets, and kitchen versions stay in `app-version.js` and
the README badge rather than becoming releases.

That rule exists because breaking it was tried. A release tagged `v1.4.6.5` — a kitchen version,
holding a binary fetched rather than built — made the app think an update existed, because
`version_tuple` finds the digits in a tag and `(1, 4, 6, 5)` is greater than this app's own
`(0, 1, 0)`. Every launch would have offered to download a couple of hundred megabytes the user
already had, and any later kitchen release without the exe would have 404'd the button while the
updater reported that there was nothing to install. `desktop-v*` is a separate namespace so that
cannot happen again: the workflow refuses a version that is not `\d+\.\d+\.\d+` (an `-rcN` suffix is allowed and publishes as a prerelease instead), and the updater
ignores everything around the digits.
