# Vendored runtime provenance

`vendor/versions.json` lists every package this folder ships. A version is written
down only when something in the shipped file itself reported it, or when a release
archive was downloaded from a named URL. Where neither happened the entry reads
`"unknown"`.

`"unknown"` is not a placeholder for a number nobody typed yet. It is a claim: the
file is here, it is loaded by `worker.js`, it was seen to produce output — and
nobody has established which upstream revision it came from. A plausible-looking
version number would be worse, because it would be believed.

## How each recorded version was established

| Package | Version | Evidence |
|---|---|---|
| prettier | 3.10.1 | Recorded before this file existed; carried forward unchanged |
| sql-formatter | 15.9.0 | Recorded before this file existed; carried forward unchanged |
| css-tree | 3.2.1 | Recorded before this file existed; carried forward unchanged |
| typescript | 5.9.3 | Recorded before this file existed; carried forward unchanged |
| coffeescript | 2.7.0 | Recorded before this file existed; carried forward unchanged |
| sql.js | 1.16.0 | Recorded before this file existed; carried forward unchanged |
| fengari | 0.1.5 | Recorded before this file existed; carried forward unchanged |
| @everruns/bashkit-wasm | 0.21.0 | `vendor/bashkit/build-info.json`, plus `LICENSE` in the same folder |
| tau-prolog | 0.3.4 | `pl.version` after loading `tau-prolog.js` in a sandbox: `{major:0, minor:3, patch:4, status:"beta"}`. Upstream calls this release **beta**; that word is upstream's, and `runtimes/` is exempt from this repo's own "no beta wording" sweep |
| handlebars | 4.7.10 | `MarkupTools.Handlebars.version` after loading `markup-bundle.js` |
| dart-sass | 1.108.2 | `DartSass.info` after loading `sass.js`: `dart-sass 1.108.2 (Sass Compiler) [Dart]`, compiled by `dart2js 3.13.7` |
| opal | 1.7.3 | `Opal.RUBY_ENGINE_VERSION` after loading `ruby/opal.js`. The same bundle reports `Opal.RUBY_VERSION` as `3.2.0`, which is the Ruby language version it targets and **not** the Opal version. `tools-code.js` used to show "Opal 3.0", which was neither number |
| pyodide | 314.0.7 | Downloaded from `github.com/pyodide/pyodide/releases/download/314.0.7/pyodide-core-314.0.7.tar.bz2`, 6,757,104 compressed bytes; the tag was confirmed to exist through the public GitHub API on 2026-11-15. See `README.md` |

## The entries that read `unknown`

`jscpp`, `tcl-js`, `scittle`, `jshc`, `wabt`, `luau`, `jq-web`, `marked`, `ejs`,
`js-yaml`, `smol-toml`, `fast-xml-parser`, `php-wasm`.

None of these exposes a version through a property, and none was installed from a
registry in a way that left a lockfile entry, so there is nothing to read. They
arrived already minified in commit `2a9d233`. Each was loaded in a sandbox and
asked for `version` / `VERSION` / `info`; every one answered with nothing.

What is known about them anyway, from loading and running them:

- **jscpp** (`vendor/jscpp.js`, ~409 KB) exports `JSCPP`. `JSCPP.run(source, input, {stdio})` was observed to compile and run a C++ program that printed `hi` and `42`, and one using `if`/`else`. It bundles a copy of lodash whose own version string (`4.18.1`) appears in the file and is **not** JSCPP's version — reading that string as the package version is how a wrong number would end up in a manifest.
- **tcl-js** (`vendor/tcl.js`, ~61 KB) exports `TclJS.Tcl`. A constructed interpreter has `run`, `runFile`, `addSimpleProcedure`, `addAdvancedProcedure`, `setVariable`, `getVariable`, `getDisabledCommands` and `getIO`. It is **async** and its default `io.write` calls `process.stdout.write`, which does not exist in a browser worker, so the caller must replace `getIO()` first. This release did not get a working Tcl program out of it and does not claim one.
- **scittle** (`vendor/scittle.js`, ~972 KB) exposes a global `scittle` whose only key is `core`. It is a Google Closure-compiled bundle. Whether it evaluates a Clojure form in this worker was not observed.
- **jshc** (`vendor/haskell/jshc.js`, ~532 KB) exposes `JSHC`, `JSHCparser`, `JSHCparserExp`. `worker.js` calls `JSHC.runHaskell(code)`. Constructing the parser standalone threw; running it through the worker was not observed.
- **wabt** (`vendor/wabt.js`) is used for `wat2wasm` by the WebAssembly entry.
- **luau** (`vendor/luau/`, ~2.1 MB) is an ES module exporting `LuauState`; `worker.js` awaits `LuauState.createAsync({print, warn, input})` and then `state.loadstring(code, 'main.luau', true)`. Loading it with `importScripts` fails by design — it has to be `await import`ed.
- **jq-web** (`vendor/jq/`, ~2.9 MB including `jq.wasm`).
- **marked**, **ejs**, **js-yaml**, **smol-toml**, **fast-xml-parser** are all inside `vendor/markup-bundle.js` behind one global, `MarkupTools`, whose keys are `Handlebars`, `XMLParser`, `XMLValidator`, `ejs`, `marked`, `toml`, `yaml`. Only `Handlebars` reports a version. The bundle exposes no manifest of its own.
- **php-wasm** (`vendor/php/`, ~13 MB: `php8.3-web.mjs` plus one `.wasm` named by content hash). `worker.js` calls `pib_storage_init`, `pib_init('embed')`, `pib_run(source)` and `pib_flush` through Emscripten's `ccall`. The directory and module names say 8.3; nothing inside the file was found that confirms it, so the "8.3" in the UI is the vendor's label and not a verified revision.

## Licences

`vendor/licenses/` holds upstream licence text for: coffeescript, css-tree, fengari,
fengari-interop, prettier, readline-sync, sprintf-js, sql-formatter, sql.js, tmp,
typescript. `vendor/bashkit/LICENSE` covers BashKit and `pyodide/LICENSE` covers
Pyodide.

**The thirteen `unknown` packages above have no licence file in this repository.**
That is a gap, and it is recorded here rather than papered over: shipping third-party
code without its licence text is a problem whether or not the code works. This
release adds no new vendored binary; the Java entry is source written for this
repository, so it carries no such gap.

## What this release added, and what it did not

Added: `runtimes/java-subset.js`, an interpreter for a stated slice of Java, written
for this repository, with the slice and its divergences documented at the top of that
file and in `tests/java-subset.test.js`.

Not added: a JVM. `registry.npmjs.org/cheerpj` answers `{"error":"Not found"}`, and
searches of the npm registry for a browser Java virtual machine returned nothing
usable. There is still no JVM here, and the Java entry says "subset" for that reason.

Deliberately not claimed: the C and C++ entries were already wired to `jscpp.js`
before this release while `README.md` said that no C/C++ compiler existed and that
JSCPP "was not used or claimed". The code was the truth and the README was not, so
the README was corrected. JSCPP was observed to run real C++ in a sandbox, but it has
no recorded version and no licence file, and neither was invented here.
