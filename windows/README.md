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

**It has never been run.** There is no Windows machine and no emulator where it was written.
What has been done to it is a structural proof — `tests/windows-launcher.test.js` parses the
finished file back and checks every header field against the sections, every import
descriptor against the tables it points at, and the entry point against the instruction
bytes, and then breaks the file twenty-three different ways and asserts that each break is
detected. That catches arithmetic. It cannot catch a wrong assumption about what the loader
wants, and only running it can.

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
