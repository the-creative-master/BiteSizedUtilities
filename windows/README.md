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
about it. The Windows app button in the kitchen's nav links a wrapper its author publishes as
a release asset; that one does replace itself, by its author's account. Everything argued here
still holds for this file, and still applies to that one: an updater is a channel, and the
only safe channel is releases or tags, never pull requests, because anybody can open a pull
request on a public repository. Nobody working on this repository can say which channel the
wrapper uses, which is one more reason the dialog hands over its warnings before the download
rather than recommending it.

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
opens a dialog linking a wrapper its author publishes as a release asset on this project's
GitHub, at
`releases/latest/download/BiteSizedUtilities.exe`. That file is not this file, and the
difference is the whole point:

| | this folder's `BiteSizedUtilities.exe` | the wrapper the row links |
| --- | --- | --- |
| size | 1536 bytes | not measured here |
| contains the kitchen | no — it asks Windows to open the site | yes |
| built by this repository | yes, by hand, byte by byte | no |
| held by this repository | yes, committed | no, a release asset |
| updates itself | never | yes, per its author |
| run by anybody here | once, and it did not launch | never |

The dialog hands over three warnings one click apart, and the download is not on screen until
all three have been. A warning beside a button gets clicked past; a warning that is the only
thing on screen gets read. Closing the dialog starts again at warning one:

1. **WebGPU is not supported in it.** The on-device AI falls back to the CPU: slower, warmer,
   the same answers. A key of your own still reaches the network, and the utilities that never
   ask an AI for anything do not care.
2. **It is not signed.** To run it anyway: choose *Keep* if the browser holds the download;
   then in SmartScreen, when it says Windows protected your PC, choose *More info* and then
   *Run anyway*; and if the file still will not start, right-click it, open *Properties*, tick
   *Unblock* and press OK. None of those steps make a file safe. They record that you are the
   one vouching for it.
3. **Downloading a utility as an HTML file does not work inside it.** That button builds a
   blob and clicks a hidden anchor (`standalone.js`), and that shell does not hand the result
   to your disk. Use the website for it. The gift download goes through the same path, so
   treat it as untried in the wrapper rather than as working.

Publishing the wrapper is one action, done on GitHub: create a release and attach the file
named exactly `BiteSizedUtilities.exe`. Until a release carries that name the download link
answers 404, which is why the dialog also links the release list. The kitchen cannot check
first whether the asset exists — a browser asking GitHub that question is refused by CORS — so
a button that hid itself on a failed check would be hiding on the check and not on the answer.

The file cannot be fetched into it from here, and that is a limit rather than a choice: the
machine that edits this kitchen can reach GitHub, npm and PyPI and nothing else, so a transfer
link dies at the boundary before it is ever refused — the TLS handshake is dropped, which is
what it looks like from the inside. The bytes arrive one of two ways instead: as an attachment
to the conversation, which lands in the workspace directly, or as a commit pushed to this
repository, which `git fetch` can bring in because GitHub is the one host that is reachable.
Either way the file is published on GitHub by whoever holds it, and the button points at the
release asset rather than at a blob this repository would have to carry in its history forever.

The third route is the one that needs nobody to hold the file at all: a runner has the whole
internet, so a runner can do the fetch. `.github/workflows/windows-app.yml` takes the transfer
link as a visible input and calls `scripts/fetch-windows-app.sh`, which follows the link,
refuses to publish anything that is not a PE of at least 200 kB, prints the size and SHA-256
into the run log, and attaches the file to the release under the name the button asks for. It
runs on dispatch and nothing else. Not on a push, because a transfer link expires and a
workflow that re-fetches an expired link fails on every commit — and a red tick on every
commit is how a real failure gets ignored. And never reachable from a pull request, for the
reason argued two sections up: this job downloads a binary from a URL and publishes it to
everybody who presses a button in the kitchen, so the only thing between that and a stranger
is who is allowed to press it. The run log is the audit trail, which is why the inputs are
visible rather than baked in.
