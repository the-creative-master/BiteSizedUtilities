# Code tools: local runtime matrix

`tools-code.js` exports `mountCode(id, root)`. Unknown IDs return `false` without modifying the root. CodeHub returns an **idempotent disposal function** (truthy for existing callers); the other 14 developer utilities return `true`. Call the disposer when navigating away. Remounting a root, removing it from the document, or dispatching `tool-dispose` also cancels jobs and removes listeners/iframes. An unconnected root should be attached before the next DOM mutation.

## Honest coverage

The catalogue has **83 entries: 35 executable + 8 subsets + 40 editor-only**. This is **not 83 executable programming languages**. HTML/CSS/JS is one combined web entry; Node.js is the browser worker with a `process` shim; JSON, YAML, TOML and XML are parsers and validators rather than languages; TypeScript and CoffeeScript compile into JavaScript; Sass and Markdown compile into CSS and HTML; Handlebars, EJS and ERB are template renderers; Lisp, Scheme and Racket share one educational evaluator; Bash and POSIX shell share one WebAssembly shell; and C and C++ share one interpreter.

An earlier revision of this section said **75 entries: 13 executable + 5 subsets + 57 editor-only**, and listed Node.js, C, C++, Ruby, PHP, Haskell, Clojure, Prolog, Racket, WebAssembly text, Sass, YAML, TOML, XML, Markdown, Luau and Java as editor-only with their Run buttons disabled. That was already out of date when it was written: `worker.js` had real cases for most of them and `tools-code.js` already marked them executable. The table below is generated from what the two files do now, not from what this section used to say.

### Executable entries (35)

| Entry | Actual local implementation / constraints |
|---|---|
| HTML / CSS / JavaScript | Three distinct editors, real browser preview in an opaque-origin `sandbox="allow-scripts"` iframe; forwarded console and errors; 15-second preview lifetime |
| JavaScript | Disposable classic Web Worker, browser APIs only, `input` string; **not Node.js** |
| Node.js | The same browser worker plus a small `process` shim (`argv`, `env`, `version`, `platform`, `stdout.write`). It reports `v22.0.0` and `platform: "browser"`. There is no Node runtime, no `require`, and no filesystem |
| TypeScript | TypeScript **5.9.3** `transpileModule`, ES2022 → worker; syntax diagnostics only, **no semantic type checker or package resolver** |
| CoffeeScript | CoffeeScript **2.7.0**, genuine local compiler → worker |
| Python | **Pyodide 314.0.7** / CPython WASM, local standard library; fresh module worker each run |
| Lua | **Fengari 0.1.5**, Lua 5.3 semantics in worker; no OS filesystem; `print` captured, `input` global string |
| Luau (Roblox) | `vendor/luau/` ES module, awaited as `LuauState.createAsync({print, warn, input})` then `loadstring(code, 'main.luau', true)`. Version **unknown** — see `vendor/PROVENANCE.md` |
| Ruby | **Opal 1.7.3** targeting **Ruby 3.2.0** semantics. `worker.js` sets `self.window = self`, loads `opal.js`, `pathname.js`, `stringio.js` and `opal-builder.js`, then `Opal.require('opal-builder')` — without the builder, `Opal.eval` throws *"You need to provision opal-parser yourself"*, which is what a bare `opal.js` does |
| ERB (Ruby) | The same Opal runtime driven as a template renderer; the data context is JSON read from the `input` field |
| PHP 8.3 | `vendor/php/` Emscripten build (~13 MB with its `.wasm`), driven through `ccall`: `pib_storage_init`, `pib_init('embed')`, `pib_run(source)`, `pib_flush`. The module and folder are named 8.3; nothing inside the bundle confirms that revision, so "8.3" is the vendor's label |
| Haskell | `vendor/haskell/jshc.js` — JSHC, a Haskell-to-JavaScript compiler and runtime. `worker.js` calls `JSHC.runHaskell(code)`. Version **unknown** |
| C / C++ | `vendor/jscpp.js` — JSCPP, a C/C++ interpreter. `JSCPP.run(code, input, {stdio:{write}})` returns an exit code. It is an interpreter for a large subset, **not a compiler**: no headers beyond what it implements, no linking, no templates beyond what it parses. It bundles a copy of lodash whose own version string appears in the file. Version **unknown** |
| Clojure / ClojureScript | `vendor/scittle.js` — Scittle, a Google Closure-compiled SCI runtime exposing a global `scittle`. Version **unknown** |
| Prolog | `vendor/tau-prolog.js` — Tau Prolog **0.3.4**. Upstream marks that release `status: "beta"`. ISO-flavoured logic engine with `create`, `consult`, `query`, `getAnswer` and `format_answer` |
| WebAssembly (WAT) | `vendor/wabt.js` for `wat2wasm`, then the assembled module is instantiated and run locally. Version **unknown** |
| jq | `vendor/jq/` — jq compiled to WebAssembly, with `jq.wasm` alongside. Version **unknown** |
| Tcl | `vendor/tcl.js` — Tcl-JS, exporting `TclJS.Tcl`. **Async**, and its default `io.write` calls `process.stdout.write`, which does not exist in a worker, so `getIO()` must be replaced before anything can be printed |
| Sass / SCSS | **dart-sass 1.108.2**, compiled by dart2js 3.13.7. `compileString` → CSS |
| YAML | `js-yaml` inside `vendor/markup-bundle.js` → parsed to JSON. Version **unknown** |
| TOML | `smol-toml` inside the same bundle → parsed to JSON. Version **unknown** |
| Markdown | `marked` inside the same bundle → HTML. Version **unknown** |
| XML | `fast-xml-parser` inside the same bundle: `XMLValidator.validate` first, then `XMLParser({ignoreAttributes:false}).parse` → JSON. Version **unknown** |
| Handlebars | **4.7.10**, inside the same bundle. `compile(template)(data)`, where `data` is JSON read from the `input` field |
| EJS | Inside the same bundle. `render(template, data)`, same `input` convention. Version **unknown** |
| CSS | css-tree **3.2.1**, lexical validation then parse and regenerate |
| JSON | Native strict JSON parse and pretty print, not a general language |
| SQLite SQL | **sql.js 1.16.0** WASM; fresh in-memory database per run, all result sets rendered as JSON |
| Brainfuck | 8-bit wrapping cells; fixed 65,536-cell wrapping tape; character I/O, EOF=0; bracket validation and instruction limit |
| Boolfuck | Bit cells on the same bounded wrapping tape; `,`/`;` little-endian byte I/O; EOF=0; non-instructions ignored |
| Ook! | Validates paired Ook tokens, translates the eight canonical instructions into the actual Brainfuck interpreter |
| Whitespace | Stack, heap, arithmetic, labels, branches, calls/return, character and integer I/O; JS-number integers rather than arbitrary-precision spec integers |
| Befunge-93 | 80×25 toroidal grid; stack, arithmetic, branch, string, input, output and self-modification; division by zero is an explicit error rather than implementation-defined behaviour |

### Subset entries (8)

| Entry | Actual local implementation / constraints |
|---|---|
| Java | `runtimes/java-subset.js` — a lexer, a recursive-descent parser and a tree-walking interpreter written for this repository. **Not a JVM.** Classes, fields, constructors, static and instance methods, `main(String[] args)`, `int`/`long`/`double`/`boolean`/`char`/`String` and one-dimensional arrays of them, the full statement set including `switch` with real fallthrough, casts, `String` and `Math`/`Integer`/`Double`/`Boolean`/`Character` methods. No packages, imports, `try`/`throw`, `extends`/`implements`, generics, lambdas, varargs, inner classes, `super`, `instanceof` or multi-dimensional arrays — each refused with a message naming it. Three deliberate divergences are documented at the top of the file: `==` compares String text rather than references, `long` loses precision beyond 2^53, and an object with no `toString` prints as `ClassName@n` with a small counter instead of Java's identity hash. **144 assertions** in `tests/java-subset.test.js` |
| BASIC | Numbered or sequential lines; LET, PRINT with semicolons, INPUT, IF/THEN, GOTO, GOSUB/RETURN, FOR/TO/STEP/NEXT, END/STOP, REM; arithmetic and string expressions with ABS/INT/SQR/LEN/CHR$/ASC/STR$. No arrays, DATA, colon-separated statements, graphics, or full QBASIC |
| Forth | Numbers, stack words, arithmetic, comparisons, bitwise words, definitions, IF/ELSE/THEN, BEGIN/UNTIL, return-stack transfers, emit and printing; no ANS conformance, memory words, DO/LOOP, or input parser words |
| Lisp | Proper lists, quote, lexical lambda and closures, define/defun, if, begin, let, set!, and/or, arithmetic, basic list functions, print/display; not Common Lisp |
| Scheme | Same educational evaluator as Lisp; not R5RS/R7RS, no hygienic macros, continuations, numeric tower, dotted pairs, or module system |
| Racket | The same educational evaluator again, so the same limits; the name is a courtesy, not a conformance claim |
| Bash / POSIX shell | See below |

### Editor-only entries (40)

C#; Go; Rust; Swift; Kotlin; Scala; R; Julia; Perl; OCaml; F#; Elixir; Erlang; Dart; Groovy; PowerShell; Zsh; Fish; Objective-C; Pascal; Fortran; COBOL; Ada; D; Nim; Zig; V; Crystal; Smalltalk; Elm; PureScript; Reason; Solidity; Vyper; Assembly; MATLAB; VHDL; Verilog; GraphQL; standalone HTML.

These can be edited, copied and downloaded. Their **Run button is disabled** and it reads "Editor Only". Standalone HTML and CSS authors should use the executable combined web entry.

There is **no WebContainer, no Node runtime, no JVM, no C/C++ *compiler*, no remote execution service and no fake transpiler**. Two corrections to what this section used to claim:

- It said an attempted `@chriskoch/jscpp` lookup returned npm 404, "so it was not used or claimed". It **is** used — `worker.js` line 167 loads `vendor/jscpp.js` and the C and C++ entries have been marked executable in `tools-code.js`. The registry lookup failing is true and irrelevant; the file was vendored some other way. JSCPP has no recorded version and no licence file here, and neither was invented. See `vendor/PROVENANCE.md`.
- It listed Java as editor-only. Java is now a **subset** rather than editor-only, because there is still no JVM: `registry.npmjs.org/cheerpj` answers `{"error":"Not found"}` and an npm registry search for a browser Java virtual machine returns nothing usable. So the entry is an interpreter for a stated slice of the language, labelled "Java (subset)" and documented as such, rather than a claim to run Java.

### What was actually loaded and run, and what was not

Written down because "vendored and wired" and "observed working" are different claims, and only the second one belongs in a table like the one above.

Loaded in a sandbox and **observed producing correct output** while writing this: JSCPP (a C++ program printing `hi` and `42`, and one using `if`/`else`), dart-sass (`compileString` on a nested rule with a variable), js-yaml, smol-toml, marked, `XMLValidator.validate`, Handlebars 4.7.10 and EJS (each rendering `Hi Ada!`), Opal (`RUBY_VERSION` → `3.2.0`, `RUBY_ENGINE_VERSION` → `1.7.3`), Tau Prolog (`pl.version` → `0.3.4`), and the Java subset (144 assertions).

Loaded but **not observed completing a program**: Scittle (exposes a global `scittle` whose only key is `core`), JSHC (constructing its parser standalone threw), Tau Prolog (a query threw inside a minimal DOM shim, so the version read is evidence it loaded, not that it resolves goals), Tcl-JS (`set x 7` followed by `expr {$x * 6}` threw *"can't read x: no such variable"*, which suggests the scope needs setting up differently than this probe did), Opal's `eval` (needs `opal-builder`, which `worker.js` does load and this probe did not).

**Not loaded at all** while writing this: Pyodide, Luau, the PHP WASM build, jq, WABT, sql.js, Fengari, BashKit and the prettier/sql-formatter/css-tree bundles. They were not touched by this release, so their rows above describe how `worker.js` calls them and not a fresh observation.

### Bash

A genuine **Bash-compatible shell subset, BashKit 0.21.0 WebAssembly**, is vendored under `vendor/bashkit/` (~7.5 MiB `.wasm`, ~3.0 MiB gzip). It was tested in the actual worker and runs local Bash-compatible pipelines; Bash variables, arithmetic, conditionals, loops and core builtins work. It uses a virtual in-memory filesystem — no host OS or persistence — and is not a complete native Bash distribution. Outputs are limited to 100,000 bytes. No network-providing custom builtins are registered. MIT licence, exact upstream revision and features in `vendor/bashkit/README.md` and `build-info.json`; copyright licence at `vendor/bashkit/LICENSE`. Worker termination bounds individual runs. The package documents itself as browser-ready without COOP/COEP. Assets are loaded from the same-origin vendored bundle for offline support.

`sh` and `bash` are the same engine, so "POSIX Shell" is a label on the same interpreter rather than a second implementation.

## Pyodide version verification and assets

Verified with unauthenticated public GitHub API requests on 2026-11-15:

- Requested **314.0.7 really exists**: https://api.github.com/repos/pyodide/pyodide/releases/tags/314.0.7
- Release: https://github.com/pyodide/pyodide/releases/tag/314.0.7
- Latest stable API returned **314.0.8**, not 314.0.7: https://api.github.com/repos/pyodide/pyodide/releases/latest
- Vendored the **requested 314.0.7** core archive: https://github.com/pyodide/pyodide/releases/download/314.0.7/pyodide-core-314.0.7.tar.bz2 (6,757,104 compressed bytes).

The usable browser files are vendored in `pyodide/` (~13 MB uncompressed). There is **no automatic CDN install or optional remote download**: the runtime is already installed and clicking Run loads same-origin files. Extra Python packages are **not** bundled; package installation is not offered. Manually importing package installers in user code can access the network; do not assume worker code is a network security sandbox.

Pyodide 314 requires a **module worker**. `python-worker.js` is used directly by the UI; `worker.js` also delegates Python requests to a nested module worker for callers using the common dispatcher API. Terminating a parent worker terminates its child.

## Other utilities

All 15 requested IDs are implemented. Real dependencies: Prettier **3.10.1** with Babel/ESTree/TypeScript parsers; sql-formatter **15.9.0**; CSS Tree **3.2.1** (AST-based whitespace minification, not semantic optimization).

Version manifest: `vendor/versions.json`. It now lists **25 packages**, and an entry reads `"unknown"` when nothing in the shipped file reports a version and no release archive was downloaded from a named URL. Thirteen packages are in that state. `vendor/PROVENANCE.md` records how every other number was established, what each `unknown` package was nonetheless observed to do, and — stated plainly rather than left to be discovered — that **those thirteen have no licence file in this repository**. Shipping third-party code without its licence text is a gap whether or not the code works; it is recorded because papering over it with a plausible version number would be worse.

Upstream licences that are present: `vendor/licenses/` (coffeescript, css-tree, fengari, fengari-interop, prettier, readline-sync, sprintf-js, sql-formatter, sql.js, tmp, typescript), `vendor/bashkit/LICENSE`, `pyodide/LICENSE`.

UUID v4 and v7 use Web Crypto; v7 is not monotonic within a millisecond. Timestamp conversion is millisecond-precision, including explicit numeric unit selection and timezone-bearing ISO input. Base conversion is BigInt-based (2–36). JWT decoding **does not verify signatures**. HTML entity output is always text. Hashes use SubtleCrypto SHA-1/256/384/512, not MD5, encryption, or password hashing. Color tokens use a fixed-lightness HSL ramp, not a perceptually uniform algorithm. Git and HTTP references are searchable; dangerous Git commands and nonstandard HTTP codes are labeled.

## Isolation, bounds, and known limits

- Host code never evaluates user snippets. JS uses `new Function` **only inside a disposable worker**; HTML/CSS/JS execute only in the sandboxed iframe.
- Worker timeout: **5 seconds** normally, **45 seconds** Python cold start; regex **2 seconds**. Stop/dispose terminates workers, not merely a timer flag. No persisted sessions across runs.
- Inputs: 1 MB for worker jobs; regex text 100,000 chars, pattern 10,000; 1,000 regex matches. Output 100,000 characters, with instruction/call limits for embedded interpreters. BASIC/Lisp/Whitespace/Forth use JavaScript number arithmetic, so very large integers lose precision.
- The Java subset bounds itself the same way: **20,000,000 steps**, **800 nested calls**, **100,000 characters of output**, **1 MB of source**, and no single array larger than **20,000,000 elements**. Each limit throws a message that quotes the number it enforced, so a stopped program says why. Its `int` arithmetic wraps at 32 bits as Java specifies; its `long` is a JavaScript number and loses precision beyond 2^53, which is a divergence and is documented as one at the top of `java-subset.js`.
- The web iframe disallows same-origin privileges, forms, popups, frames, and fetch connections via sandbox/CSP. Console messages require matching source window and random channel. Snippets cannot access the parent DOM. This is **not a comprehensive hostile-code security product**: browsers may share iframe and parent threads; `while(true){}` in preview can hang the tab before its 15s removal timer runs. Browser reload may be necessary. DOM allocations can exhaust memory.
- Worker execution is responsive isolation, **not a network/credential security boundary**. Browser workers have same-origin capabilities, can fetch, and deliberately malicious code can tamper with its own runtime/protocol. Do not run hostile code on an origin containing sensitive data. A separate execution origin would be needed for that threat model.
- Serve via HTTP(S), not `file://`. Clipboard and SubtleCrypto require HTTPS or localhost. Supported browsers need modern Worker, WebAssembly, BigInt, TextDecoder, and AbortController.
- Offline means assets are served locally or already cached. An uncached remote deployment does not magically work without connectivity.

## Vite integration

URLs resolve from `new URL('runtimes/', document.baseURI)`, not `import.meta.url`, so production asset hashing does not redirect them. Existing build plugin copies the complete directory to `dist/runtimes`. Its small `configureServer` addition streams runtime assets byte-for-byte with correct JS/MJS/WASM MIME types. This is essential: Vite's dev HTML/HMR transform otherwise injects an `import '/@vite/client'` into **classic workers and importScripts bundles** and breaks them. No duplicate `public/runtimes` tree.

## Verification

From repository root:

```sh
node --check tools-code.js
node --check runtimes/worker.js
node --check runtimes/python-worker.js
node --test tests/code-runtime.test.js
# Test actual Vite dev asset delivery, assuming the server is already running:
CODE_TEST_ORIGIN=http://localhost:4173 node --test tests/code-runtime.test.js
# Test copied production runtime tree after a successful build:
CODE_TEST_ASSETS="$PWD/dist" node --test tests/code-runtime.test.js
```

Tests use real Chromium via the project's Playwright dependency, not mocked interpreter output. Coverage includes the dispatcher's modes (there are **48** `case` labels in `worker.js`'s `switch(op)`, `java` among them), all 15 mounted tool IDs, sandbox execution and console forwarding, invalid programs, real SHA-256, HTML entity safety, formatter correctness, timeouts, and disposal.

The Java subset does not need Chromium, because it is plain source with no DOM or worker dependency, so it is covered directly:

```sh
node --test tests/java-subset.test.js
```

That suite is **144 assertions**: 119 whole-program cases grouped by feature, each asserting the exact text the program prints or the exact refusal message it produces, plus lexer, parser, limit, `String.valueOf` and interpreter-isolation cases. Every expectation was checked against what `javac` does with the same source. Nine of them were written down wrong first and are listed in the commit message with the reason each changed, so the difference between "the interpreter is right" and "I assumed" stays visible.

The Playwright suites cannot run in every environment: where `~/.cache/ms-playwright` has no browser, `tests/code-runtime.test.js` and `tests/sw-runtime-worker.test.js` fail with *"Executable doesn't exist"* and nothing else does. That is environmental, and it is the reason the Java suite was written to run without a browser. `tests/runtime-smoke.mjs` (integration owner's independent suite) also passed its 12 runtimes, including classic-dispatcher Python delegation.
