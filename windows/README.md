# BiteSizedUtilities.exe

A Windows executable that opens the kitchen. 1,536 bytes. Built by hand, with no compiler
and no packages.

```
node scripts/make-launcher.mjs --out windows/BiteSizedUtilities.exe
node scripts/make-launcher.mjs --verify-only --file windows/BiteSizedUtilities.exe
```

## What it does

It calls `shell32!ShellExecuteA(NULL, "open", <the site>, NULL, NULL, SW_SHOWNORMAL)` and
then `kernel32!ExitProcess(0)`. That is the entire program, and those are the only two
functions it imports. It opens the kitchen in whichever browser Windows says is the default
and exits. It writes nothing, reads nothing, opens no connection of its own and starts no
process other than asking Windows to handle a URL the way Windows already handles every
other URL.

It does not contain the kitchen. The kitchen is 427 MB of vendored games and AI models, and
a launcher has no business carrying it.

## Read this before you run it

**It will probably be stopped.** It is unsigned, it is 1.5 kilobytes, it has no version
resource, no icon and none of the structure a real compiler leaves behind, and it launches a
browser. That is close to a description of malware written by hand, and scanners know it.
Expect SmartScreen's "Windows protected your PC" the first time, and expect some heuristic
engines to flag it. Click through only if you built it yourself or you know who did.

This was built without npm on purpose, and it is worth being straight about what that did
and did not buy: npm was never the reason a binary gets flagged. Hand-assembling the file
removes the toolchain and leaves every property that triggers a heuristic exactly where it
was. If the goal is something on the desktop that antivirus leaves alone, the two options
below ship nothing new to flag at all.

**It has been run once, and it did not launch.** That single run found more than every check
in this repository put together. The image claimed `DYNAMIC_BASE` (ASLR) with no base
relocation table — and because the code addresses its strings and its import slots
absolutely, a loader that moved the image off `0x400000` would have called into whatever
happened to sit at the old addresses. It also claimed `NX_COMPAT` on a 32-bit image with
neither a SafeSEH table nor `NO_SEH`, and `HIGH_ENTROPY_VA`, which is defined only for
64-bit images. All three are gone, `DllCharacteristics` is now `NO_SEH` and nothing else,
and the verifier weighs every promise in that field against the tables the file actually
contains.

**Nobody has seen the corrected file run.** So the honest state of this program is: it
failed once, three reasons for that failure were found and removed, and it is not confirmed
to work. What exists besides that is a structural proof — `tests/windows-launcher.test.js`
parses the finished file back and checks every header field against the sections, every
import descriptor against the tables it points at, and the entry point against the
instruction bytes, then breaks the file twenty-six different ways and asserts that each
break is detected. That catches arithmetic. It cannot catch a wrong assumption about what
the loader wants, which is exactly what it missed the first time.

If it still does not launch, the exact wording of whatever Windows says is worth more than
any amount of reasoning from this side: a SmartScreen page, "is not a valid Win32
application", an `0xc0000...` code, or nothing at all are four different diagnoses.

## Two things that are better than this file

- **Install it as an app.** The kitchen ships a web manifest and a service worker that the
  build writes to `dist/sw.js`, and in the browsers that allow it, it keeps a copy of itself
  after a visit and survives losing the connection. Install it from the address bar and you
  get an icon on the desktop and its own window with no URL bar. Nothing is downloaded that a
  scanner has not already seen, so there is nothing new to flag.
- **Download one utility as an HTML file.** Any tool in the kitchen can be saved as a single
  self-contained `.html` that opens from the desktop by double-clicking, offline, with no
  server and no executable. On-device AI, the lazily loaded CodeHub runtimes and Games & Fun
  do not work in that file, because they fetch siblings a downloaded document has no origin
  to fetch them from, and the note inside it says so.

## Why there is no self-updater

Because there is nothing in it to update. This exe does not contain the kitchen; it asks
Windows to open the kitchen. The site is the app, so the launcher cannot go stale, and the
site already updates itself: `dist/sw.js` versions its cache per build, calls `skipWaiting()`,
drops every older `bite-*` cache on activate, and `app.js` reloads any open tab on
`controllerchange`. A new deploy reaches every running copy on its own. That is the one
respect in which a 1.5 kB launcher is genuinely better than a bundle that carries its own
copy of the app — the bundle is the thing that needs an updater.

Since 1.4.6.5 there is a second file with this kitchen's name on it, and this section is not
about it. The Windows app button in the kitchen's nav links a Qt WebEngine wrapper built from
`desktop/launcher.py` on a Windows runner, and that one does replace itself — not on anybody's
account but by its source, which is in this repository and is read in the section below: it
asks first, checks the sha256 GitHub reports for the asset, and copies over itself once its own
process has exited. Everything argued here still holds for this file, and still applies to that
one: an updater is a channel, and the only safe channel is releases or tags, never pull
requests, because anybody can open a pull request on a public repository. The digest check ties
an update to the release rather than to an identity, which is why the dialog hands over its
warnings before the download instead of recommending it.

Adding one anyway would also be the worst possible choice given why this file exists. "Check
a server, download a binary, replace myself" is the canonical description of malware
behaviour and is what heuristic engines are built to catch; it would guarantee the warnings
this file was written to avoid. And "check GitHub for PRs" specifically would be a remote
code execution hole with a distribution list: anybody on the internet can open a pull request
on a public repository, so an exe that installs from PRs lets anybody push an executable to
every machine running it. A release channel is releases or tags, never pull requests.

## How it is built

`scripts/make-launcher.mjs` writes the bytes itself: DOS header, PE signature, COFF header,
a 224-byte PE32 optional header, two section headers, thirty-two bytes of 32-bit x86, an
import table for two functions, and the strings they need. Every offset is computed rather
than copied from a working file. It imports `node:fs` and nothing else, and shells out to
nothing.

It is 32-bit on purpose: 64-bit Windows runs 32-bit exes through WOW64, and 32-bit Windows
cannot run a 64-bit exe at all, so one file covers every machine the kitchen might be opened
on. The build records no timestamp, so two runs produce the same bytes and the file in this
directory can be proved to be the one the script makes rather than trusted to be.

The obvious next step, for somebody with a Windows machine, is a version resource and an
icon — the cheapest thing that makes a PE look less hand-rolled. It was not added here
because a resource directory is a nested tree of RVA-linked tables that cannot be verified
by running anything in this environment, and getting it wrong can stop the image loading at
all, which is a worse failure than a missing product name.

## If you run this file, you are a beta tester

This exe has been run once, by the person it was built for, and it did not launch. Three
header promises it could not keep were found and removed; nobody has seen the corrected
file run. So the most useful thing anybody can do with it is run it and say what happened.

What to send back, in order of usefulness:

1. The exact wording of anything Windows shows. A SmartScreen page, "is not a valid Win32
   application", an `0xc0000...` code, and a silent nothing are four different diagnoses,
   and only the first three leave a trace.
2. Whether the browser opened at all, and which one.
3. The Windows build, if you know it: `winver` says.

There is no telemetry in this file and none will be added — it imports two functions and
neither of them phones home. The report is you, typing. Beta testers for the kitchen itself
are in the root README, behind the door it describes; this section is only about the exe,
because the exe is the part that has never been seen working.

## The app you can download is not this file

Since 1.4.6.5 the kitchen has a **Windows app** button in its nav, in both kitchens, which
opens a dialog linking a Windows build of the kitchen. That build is not this file, and the
difference is the whole point:

| | this folder's `BiteSizedUtilities.exe` | the app the button links |
| --- | --- | --- |
| size | 1536 bytes | a couple of hundred MB; it carries QtWebEngine |
| contains the kitchen | no — it asks Windows to open the site | no either — a Qt WebEngine window on a copy synced from the hosted site and served from loopback; offline once fetched |
| source | none; hand-assembled bytes, described above | `desktop/launcher.py`, 670 lines of Python, in this repository |
| built by | this repository, by hand | a Windows runner, via `.github/workflows/desktop-release.yml` |
| held by | committed here | a release asset; the bytes are not committed |
| updates itself | never | yes, and the code that does it is readable |
| run by anybody here | once, and it did not launch | never; no Windows machine exists here |

Nothing can be fetched into the machine that edits this repository — it can reach GitHub, npm
and PyPI and nothing else, and a transfer link dies at the TLS handshake rather than being
refused — which is why the source is committed and the build runs on a runner. The kitchen
cannot check whether the asset exists before offering it either: a browser asking GitHub that
question is refused by CORS, so a button that hid itself on a failed check would be hiding on
the check and not on the answer. What the button does instead is answer 404 on an asset that is
not there, and the dialog says the file may not be published yet.

The dialog hands over two warnings one click apart, and the download is not on screen until
both have been. A warning beside a button gets clicked past; a warning that is the only
thing on screen gets read. Closing the dialog starts again at warning one:

1. **WebGPU is still not supported in it.** The GPU is on — the wrapper asks
   QtWebEngine's Chromium for GPU rasterization, accelerated 2d canvas and an unblocked
   GPU list at startup, set before Qt is imported, so paint, compositing and WebGL get
   the graphics card — but it deliberately never asks for WebGPU, so the on-device AI
   falls back to the CPU: slower, warmer, the same answers. A key of your own still
   reaches the network. Downloads inside the app work in 1.0.0: anything the page offers
   to save — a utility as one HTML file included — asks where to save it, in the window.
2. **It is not signed.** To run it anyway: choose *Keep* if the browser holds the download;
   then in SmartScreen, when it says Windows protected your PC, choose *More info* and then
   *Run anyway*; and if the file still will not start, right-click it, open *Properties*, tick
   *Unblock* and press OK. None of those steps make a file safe. They record that you are the
   one vouching for it.

## What the window keeps

The wrapper holds no kitchen. It opens a Qt WebEngine window on the hosted site, so everything
the app needs to start is fetched: the stylesheet, the fonts, and a JavaScript bundle of over a
megabyte. Since 1.4.8 it keeps what it fetches.

`build_profile()` makes a named `QWebEngineProfile` and points it at two folders under
`%LOCALAPPDATA%\BiteSizedUtilities` — `cache` for the HTTP cache, on disk rather than in memory,
and `storage` for everything the page stores, with cookies forced persistent rather than
session-only. Persisted, a second launch revalidates a bundle it already has instead of
downloading it again, and the kitchen's own storage survives being closed: the settings, the
saved threads, the keys somebody pasted in, and the service worker's copy of the app, which is
the thing that makes the website survive losing the connection.

How many seconds that is worth on a Windows machine has not been measured here and cannot be —
no Windows machine exists within reach of this repository, and the table above says which of the
two files has ever been run. What is written down is the mechanism, and the reason the paths are
set rather than inherited: a wrapper that relied on a location Qt derives for a PyInstaller
one-file exe would be relying on a default nobody here can observe.

Nor does any of it reach anybody on its own. The published 1.0.0 asset is built from this
source by the release workflow, which writes the number into `desktop_version.py` from
the `desktop-v*` tag rather than from a hand edit — the copy in the repository reads
`1.0.0` to match. The source is what changed; the download somebody gets changes when a
desktop build runs.

## What the updater does, read rather than reported

The wrapper's source is in this repository, so this is a reading of `desktop/launcher.py`:

- before anything loads, on every launch, it fetches `offline-manifest.json` from the hosted site and compares its core digest with the copy last synced into `%LOCALAPPDATA%\BiteSizedUtilities\site\`: identical (or unreachable) means the window opens on the saved copy at once; different means a progress bar while the changed core files download, each verified against the manifest's sha256 before it replaces anything. The heavy extras \u2014 games cabinet, CodeHub runtimes, ONNX builds, self-hosted weights \u2014 follow in the background after the window is up, progress on the status line. The copy is served over `http://127.0.0.1:18741/` (next free port in 18741\u201318760 as fallback), because the kitchen's localStorage needs a stable loopback origin.
- once the kitchen has painted — not at startup, where it would compete with the page for the same connection — a `QThread` asks `api.github.com/repos/the-creative-master/BiteSizedUtilities/releases/latest`, and asks only once per run;
- it parses a version out of the tag and compares it with `desktop_version.py`'s `VERSION`, and offers nothing unless the tag is newer;
- it requires an asset named `BiteSizedUtilities-win64.zip` or `BiteSizedUtilities.exe` — a release carries both shapes — whose download URL starts with `https://github.com/`; offered both, it takes the zip, because the folder swap can put the old folder back if the new one does not land;
- it asks, with a modal yes/no, before it downloads anything;
- it refuses a `Content-Length` outside 1 MB–600 MB, reads at most 600 MB, and verifies the bytes against the asset's `sha256:` digest when GitHub reports one;
- it stages into `%TEMP%` (extracting the zip there first, for a onedir release), then writes a `.cmd` that waits for the app's own PID to disappear, swaps the whole app folder for the new one — the old folder is kept as `.old` until the new one is in place, and put back if the swap fails — and restarts it. An exe update copies over the exe instead;
- it needs the app folder to sit somewhere writable, and if it does not, it says so and changes nothing.

What that does not get you: the digest ties an update to the release, not to an identity.
There is no signature, so what you are trusting is whoever can publish a release — which is
why the workflow that publishes one runs on a `desktop-v*` tag or on a dispatch by somebody
with write access, and never on a pull request.

## Releases on this repository belong to the desktop app

The button resolves both shapes at the stable latest addresses —
`releases/latest/download/BiteSizedUtilities.exe` and
`releases/latest/download/BiteSizedUtilities-win64.zip` — safe since desktop 1.0.0
promoted a full release carrying both shapes to Latest (while the newest full release
was the older exe alone, the button named its release by tag, because a latest-download
zip address would have 404'd, the exe address would have handed out that old build, and
prereleases are never Latest) — and the updater
reads `releases/latest`, so whatever release is newest has to carry both. Kitchen versions
therefore live in `app-version.js` and the README badge, and are not published as releases.

That rule has a scar on it. The first release this repository ever published was `v1.4.6.5`,
holding a 210 MB binary fetched from a transfer link by a workflow that has since been
deleted. The link is dead and the bytes are not committed, so what is still checkable about
that file is its digest: 220,020,912 bytes, sha256
`374577a2ca0dad201b5594c3777203d981749312d2eddbb3bac92edac5dd58da`. Compare it with the
sha256 a `desktop-v*` run prints and you know whether the built wrapper and the fetched one
were ever the same file. Its tag parsed as 1.4.6.5, which is greater than the wrapper's own `0.1.0`, so every
launch of the app would have offered to download 210 MB it already had — and the button would
have 404'd the moment any kitchen release became the newest. That release is gone. What the
button serves is built from `desktop/` by the workflow above, which compares the sha256 it
computed on the runner with the digest GitHub reports for the asset before it calls the run a
success.

## Building it yourself

`desktop/DESKTOP-BUILD.md` has the local recipe: Python 3.15.2 on PATH, then
`desktop\build_windows.bat`, then `desktop\dist\BiteSizedUtilities.exe` and `desktop\dist\BiteSizedUtilities-win64.zip` (unzip the zip and run the exe inside the folder). What makes 3.15
work is the wheel rather than luck — `PySide6-WebEngine==6.12.1.140` ships `cp310-abi3`
wheels with `requires_python <3.16,>=3.10`, and a stable-ABI wheel is built once for 3.10 and
loaded by everything up to 3.15. The first build downloads a couple of hundred megabytes of
Qt, and the result is a single portable file.
