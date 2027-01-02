# 🧰 BiteSizedUtilities

> **Small tools. Big utility. Zero fuss.**

**BiteSizedUtilities** is a cozy, browser-first collection of calculators, coding tools, text utilities, art tools, science experiments, music tools, video editors, and offline arcade games. It is presented as a 2.5D kitchen: open a cupboard, pick a toy, and get started.

[![Version](https://img.shields.io/badge/Version-1.4.8.5-red)](#)
[![Built for the web](https://img.shields.io/badge/Built%20for-the%20web-orange)](#)
[![Utilities](https://img.shields.io/badge/Utilities-151-green)](#)
[![Games](https://img.shields.io/badge/Games-74-purple)](#)

---

## ✨ Highlights

- **151 utility tools** across ten cupboards
- **75 offline arcade and puzzle games**
- **No account required** and mostly browser-powered
- **Favorites and recently opened tools** saved in local browser storage
- **Search, surprise picks, and 14 kitchen themes**
- **Multiple languages** for the interface
- **Keyboard-friendly controls, sound effects, and responsive layouts**
- **Waffle AI** chat, image generation, web search, file analysis, named agents, and model settings
- **Bring your own key** for any OpenAI-compatible provider, or Anthropic's, or a local server
- **Art, music, video, code, and game experiences** that work directly in the browser

## 🗂️ The kitchen

| Cupboard | What you'll find |
|---|---|
| **Math & Numbers** | Calculators, graphing, fractions, percentages, dice, Roman numerals, number bases, primes, and sequences |
| **Coding & Developing** | CodeHub, formatters, converters, regex tools, UUID tools, timestamp tools, and browser runtimes |
| **Text & Files** | File conversion, text tools, ASCII and text-art utilities |
| **Art & Coloring** | Layered art studio, brushes, canvas tools, and image editing |
| **Science & Physics** | Physics calculators and interactive science tools |
| **English & Languages** | Translation, grammar, tone rewriting, summarizing, vocabulary, flashcards, conversation practice, and more |
| **Music & Composing** | Drum sequencer, synth, chords, metronome, tuner, visualizers, SFX, and songwriter tools |
| **Video & Editing** | Waffle Studio, teleprompter, subtitles, chroma key, timelapse, LUTs, frame grabbing, bitrate and exposure tools |
| **Fidgets & Gimmicks** | Pop-it, bubble wrap, spinner, fidget cube, Newton's cradle, zen garden, gear train, sand timer, magnetic putty, and kaleidoscope |
| **Games & Fun** | Offline arcade titles, puzzles, Fancade collection, and original games |

## 💻 CodeHub and runtimes

CodeHub can edit, run, format, or preview a wide range of code entries.

- Real execution: HTML/CSS/JavaScript, JavaScript, TypeScript, CoffeeScript, Python, Lua, SQLite SQL, Brainfuck, Boolfuck, Ook!, Whitespace, Befunge-93, and Bash
- Local educational subsets: BASIC, Forth, Lisp, and Scheme
- Browser preview in a sandboxed iframe
- Python powered by locally vendored Pyodide WebAssembly
- Lua powered by Fengari and SQL powered by sql.js
- Numerous editor-only language entries for editing and downloading code
- Disposable workers and execution bounds isolate and stop untrusted snippets
- Runtimes are fetched once and then work offline: each one is kept in a cache of its own, served from there first, refreshed in the background once the copy is more than a week old, kept across deploys, and not stored at all on a device that says there is no room

Runtimes and asset behavior are documented in [`runtimes/README.md`](runtimes/README.md).

> Code runtimes are execution tools, not OS emulators. File-system, networking, and package capabilities vary by runtime.

## 🎮 Games

The arcade loads from a local game catalog and can launch games directly or in a new tab. It includes favorites and fan-content, with search and category filters.

- **75 game entries** in the catalog
- Fourteen categories, read off the catalog with the biggest shelf first
- A 🧇 **Handmade** filter for the eight games written and drawn for this repository, and a ★ Favourites filter beside it — neither is a category
- Direct local launch without iframe embedding
- Offline assets where included
- Age-gated entries with a fresh warning shown before each launch
- Attribution information in [`games/ATTRIBUTION.md`](games/ATTRIBUTION.md)

## 🧇 Waffle AI

Waffle AI is the assistant built into the kitchen:

- Chat and text generation
- Image generation
- Web-search-assisted answers
- Uploaded text, document, code, and image analysis
- Browser WebGPU/WASM and fallback runtimes
- Downloadable chat replies, Markdown, DOCX, source code, and images
- The whole conversation saved as one HTML file — no script in it, so it cannot fetch or phone home, and no key in it either
- On-device model pre-caching
- Runtime and device diagnostics
- **Agents** you name yourself: a face, instructions of up to 1200 characters, and conversations that belong to them
- **Your own API key**, if you have one, answering ahead of the on-device models

The project includes settings for text and image models, execution mode, quantization, smart prompts, AI temperature, agents, and a key of your own.

### Agents

An agent is a name, an emoji or colour or photo, and a set of instructions. A conversation belongs to the agent it was started with, and the chat rail can be filtered to one. Sir Waffle is the default: he is not stored, so a conversation with no agent on it is his, and deleting an agent returns its conversations to him rather than orphaning them. Agents live in their own browser store, export to their own JSON file, and are capped at 24.

### AI models: a search in Waffle AI, and no menu

There is no model picker. The grid of pills in Settings is gone, and what replaces it is
a search inside **Waffle AI** — the 🤖 button in the header opens it, and Settings keeps
two doors into it rather than a second copy, because the moment somebody needs a
different model is the moment this kitchen failed to answer, and that happens in the
chat window.

The search asks **Hugging Face** for AI text models and AI image models, one kind at a
time, most-downloaded first, and for nothing else. A repository has to publish **GGUF
and not safetensors** to be listed: a repository tagged as having a GGUF often carries
the safetensors original beside it, and a loader pointed at both has to guess which file
it wants. There is no cap on the list — it asks for a page of a hundred and offers *More
results*, following the cursor the host sends in its `Link` header, so a model published
last week is reachable without anybody here editing a table first. An empty search box
lists what the host has most.

Picking a row saves its repository id in that browser and loads it through the path a
pasted id already used: the quants this kitchen prefers, chosen from the files that
repository actually has, with nothing downloaded until a turn asks for it. Image rows
are pickable too, and picking one drops the engine that is resident so the next picture
is drawn by the weights just chosen. The caveat is on every image row rather than in a
footnote: this engine is one port of FLUX.2 Klein 4B streaming weights from a base
address, so a repository laid out differently fails at load.

**Qwen 3 0.6B is the default**, and choosing anything else is a search away. It is the
model this repository has watched answer on real hardware, and at four bit it is 385 MB,
inside the ceiling a deploy applies to one model. The same device log is the reason the
browser path asks it not to think: it is a reasoning model, its thinking arrives in a
field the stream reader counts and does not show, and that is how one turn came back
with 34 chunks and no reply characters. Typing `/think` in a message keeps the thinking;
the switch only applies where nobody asked for it, and only to the models that need it.

Two limits are stated on every row rather than left to be discovered. A size in that
list is **read off the repository name**, because the list endpoint does not return bytes
and pricing a page of a hundred repositories is a hundred requests for a guess; the
measured number arrives when the loader picks a file. And a search from inside a page can
be refused before any code sees a status — CORS, a privacy extension, a firewall, no
network — which the card reports as an unreachable host rather than as a search that
found nothing.

The twelve models this repository has measured are a **catalogue, not a menu**: what a
deploy prices and can put on a device, and what the runtime falls back to when nothing
has been chosen. A stored choice is validated against that catalogue rather than against
the device, so clearing a cache does not silently move somebody to a different model, and
an id nothing can load falls back to the default. Because the default is no longer the
cheapest model on the list, the deploy fetches it first and then the smallest that fit:
the budget takes models in the order it is given, so cheapest-first would have been a way
to ship a site with no copy of the model its own first turn asks for. While a key of your
own is answering, Settings names no local model at all — the point of hiding the local
rows is that a page about your key should not turn back into a page about local models
one line at a time.

Image generation is **gated on the device, not paused for everybody**. It was paused in
a release where the reason was true — the engine needs WebGPU and has no fallback — and
the shape was wrong, because a switch flipped for everybody tells every browser that
could always draw that it cannot. A browser with no WebGPU gets one sentence saying what
is missing, that there is no smaller or slower path behind it, and that the button stays;
a browser with WebGPU gets a picture.

A model that does not work has a button. It opens a **GitHub issue form** with the model,
the exact words on screen, the device pill this window drew, the browser's own name and
version, and which kitchen and release this is already filled in — and never a message
from the chat, never a key, never anything typed into a field, because a URL goes through
browser history, a proxy and a public issue tracker. There are two forms
(`ai-text-model-not-working.yml` and `ai-image-model-not-working.yml`), since a text model
that fails has a quant and a runtime chain behind it and an image model has an adapter and
a weight stream.

### Bring your own key

Settings, under AI Models, has a row for a key of your own. Fifteen provider presets are offered, most of them OpenAI-compatible, plus Anthropic's own wire, plus any endpoint that answers `POST {base}/chat/completions` — a proxy, a gateway, or a server such as Ollama, LM Studio or llama.cpp on your own machine.

Model names are never hardcoded. The list is fetched from the provider with `GET {base}/models`, and a name can be typed in by hand where an endpoint has no list. Your key is tried **first**, ahead of the on-device models, so a key that runs out of credit or a host that is down still gets an answer from this device behind it. A turn carrying an image does not go to your key, because that request carries text only.

Plain `http` is accepted only for `localhost`, `127.0.0.1`, `[::1]` and `*.localhost`. Everywhere else the endpoint must be `https`.

## 🚀 Run locally

### Requirements

- A current browser
- [Node.js](https://nodejs.org/) and npm

### Start the development server

```bash
git clone https://github.com/the-creative-master/BiteSizedUtilities.git
cd BiteSizedUtilities
npm install
npm run dev
```

Vite prints the local address, usually `http://localhost:5173`.

### Build for production

```bash
npm run build
npm run preview
```

The production build is written to `dist/`.

> Use HTTP or HTTPS rather than opening files with `file://`. Features such as Clipboard access, Web Crypto, WebGPU, workers, and secure-context APIs work most reliably on localhost or HTTPS.

## 🧪 Testing

The repository has Node tests and browser smoke tests covering catalog counts, utility mounting, code runtimes, the games cabinet, AI UI, backups, and art tools.

```bash
npm test
```

Useful focused checks include:

```bash
node --test tests/catalog.test.js
node --test tests/code-runtime.test.js
node --test tests/cabinet-games.test.js
node --test tests/all-tools-ui.test.js
```

Browser and runtime smoke tests may require the Vite server or a successful production build.

## 🗃️ Project structure

| Path | Purpose |
|---|---|
| `index.html` | App entry document and metadata |
| `app.js` | Kitchen navigation, cupboards, routing, settings, and UI |
| `catalog.js` | Public utility catalog |
| `tools-*.js` | Tool-family mount functions and implementations |
| `games.js` / `games/` | Arcade catalog and offline game assets |
| `runtimes/` | Code execution runtimes and runtime documentation |
| `waffle-ai.js` | Waffle AI chat and assistant interface |
| `waffle-agents.js` | Agent records, their store, and their export format |
| `waffle-persona.js` | The system prompt every engine is handed |
| `waffle-byok.js` | Bring-your-own-key providers, validation, and the two wire formats |
| `waffle-chat-store.js` | Conversation persistence, shared by chats and agents |
| `waffle-browser-ai.js` | Browser model selection and inference fallbacks |
| `waffle-image-gen.js` | Browser image-generation integrations |
| `waffle-script.js` | WaffleScript: its parser, its runtime and its word lists. Nothing has imported it since 1.4.7 — kept under test, because a language that is written down is cheap to revive |
| `docs/` | Language documentation; `WaffleScript.md` is the guide the parser is written against |
| `style.css` | 2.5D kitchen, cupboard, and modal styling |
| `tests/` | Node and browser test suite |
| `public/` | Static manifest, favicon, and public assets |

## 🎨 Settings and personalization

Open the gear in the kitchen to customize:

- Kitchen sounds
- Fourteen kitchen themes
- App language
- Waffle AI text and image models
- Your own API key, and which of its models answers
- Execution/fallback mode
- Quantization and model pre-caching
- Device and WebGPU information
- Advanced AI temperature controls

Preferences and favorites are stored locally in the browser.

## 🤝 Contributing

Contributions are welcome.

1. Search open issues or create a focused issue.
2. Fork the repository and create a descriptive branch.
3. Keep changes small and verify affected tests.
4. Run `npm run build` before submitting UI or runtime changes.
5. Include screenshots or recording links for visual changes.
6. Document new runtimes, dependencies, or browser requirements.

Please include clear reproduction steps, expected behavior, actual behavior, and relevant browser/device information for bugs.

## 📄 Credits

- Some games and runtime assets are bundled from third-party open-source projects.
- Attribution and original-source details live in [`games/ATTRIBUTION.md`](games/ATTRIBUTION.md) and relevant source files.
- Refer to the corresponding upstream licenses before redistribution or modification.

## 🔒 Privacy

This is a mostly static, client-side project. Favorites, recent tools, preferences, and settings are stored in browser storage. Waffle AI features may read user-selected files and make network requests to model or search providers when used.

If you add a key of your own, it is stored **in plain text in this browser's storage** and sent only to the endpoint you name — there is no server belonging to this project for it to be sent to, and it is not part of any export. It is masked on screen, kept out of logs and error messages, and scrubbed out of anything a provider says before that reaches a screen or a log. Clearing site data removes it, and anyone else using the same browser profile can read it, so it is not the place for a key you cannot afford to rotate. Nothing about the kitchen requires one.

Conversations and agents are stored in this browser and can be exported as JSON. Neither export contains a key.

See the project UI and source for the specific model, provider, and data-storage behavior before using AI features.


Behind the backup door there is nothing the public kitchen lacks on a shelf, and since 1.4.7 nothing in Settings either. Until that release there were two such things, and one of them was **Utility Studio**: a bench for building a utility out of twenty elements and saying what they do in WaffleScript. It was a tool on somebody else's cupboard first, then a cupboard of its own, then a button in the header beside What's New and Settings, and all three shapes were the same mistake in different sizes — a cupboard answers "what kind of utility is this?", and the studio was never a utility but the place you made one, so every filing of it answered a question nobody had asked. It is deleted rather than hidden: an experiment that needs more building than it is worth should not sit in a repository looking maintained. Both kitchens hold the same 151 utilities across the same ten cupboards. What the door adds now is a label of its own and release notes of its own, a banner saying the build is unfinished on purpose, the route diagnostics in the AI panel that name which engine answered and why, a list of offered models that is its own list rather than the public one plus extras, and a console log.

What stayed is the language. `waffle-script.js` is still here — the parser, the scheduler and the word lists, DOM-free, with its tests still running — and [`docs/WaffleScript.md`](docs/WaffleScript.md) still writes down how it works. Nothing imports it and no button reaches it, so it is not a feature and the kitchen does not claim it anywhere; it is the part of the experiment that costs nothing to keep and would be expensive to reconstruct. Scripts written for the studio have nowhere to run in this build, and there is no translator.

**Bigger prompt batches are on for everybody, in both kitchens, and there is no button for them.** Until 1.4.7 this was a switch in Settings labelled experimental and shipped off, which made it a setting almost nobody knew existed while every device that could have taken it went without. The loader is now asked for four times the prompt batch (`n_batch`) llama.cpp ships with — 1024 tokens a pass on the WebGPU path, 512 on the single-threaded CPU one — so a long prompt is walked in fewer passes and its first generated token arrives sooner.

What makes that safe is not the number, it is the retry: a bigger batch is a bigger working set inside the same WebAssembly heap, and a heap that cannot hold it fails the load rather than slowing down. So a load that fails in a way that reads as the heap not fitting is attempted again in the same turn with the batch the loader ships with, and the notice says so out loud. The load loop has three attempts and each one gives something up instead of repeating the last — the GPU backend first, then the batch. It does not touch the context window or the thread count: the window (`n_ctx`) is what every fit check budgets a prompt and its reply against, and the threads are fixed by the cross-origin isolation rules.

Battery is not a reason this kitchen holds itself back. It has never read a battery API and does not start now; what it reads is whether the load worked. A phone that is plugged in, a laptop, a desktop and a tablet with thermal headroom are most of the people here, and none of them asked to be throttled — so the throttle is gone and the recovery stays. No timing for any of it was measured on a device: what is claimed is what a bigger batch does, not a speedup in numbers, and the retry has never been witnessed either, because there is no browser where this repository is built.

## 🖥 Windows

The kitchen runs in a browser, and the browser build is the one this repository makes. There
is also a Windows app: a Qt WebEngine window on a copy of the hosted app synced to disk, in two
shapes — a single exe, or a folder downloaded as a zip. It is built from the Python source
in [`desktop/`](desktop/) by a Windows runner and published as release assets, so the bytes are not
committed but the thing that produces them is. Since 1.4.6.5 the
kitchen links it from a **Windows app** button in its nav, in both kitchens. The link uses
the stable latest addresses — `releases/latest/download/BiteSizedUtilities.exe` for the
single file and the same address's `BiteSizedUtilities-win64.zip` for the folder — safe
since desktop 1.0.0 promoted a full release carrying both shapes to Latest (while the
newest full release was the older exe alone, the link named its release by tag, because
a `releases/latest/download/` zip address would have 404'd, the exe address would have
handed out that older build, and prereleases are never Latest), and it keeps working
when the wrapper is replaced instead of pointing at one version forever.

The two warnings come one click apart, and the download only appears once both have
been on screen. They are the short form of what
[`windows/README.md`](windows/README.md) says at length:

- **WebGPU is still not supported in it**, so the on-device AI falls back to the CPU:
  slower, warmer, the same answers — while GPU rasterization, accelerated canvas and
  WebGL are on. A key of your own still reaches the network. Downloads inside the app,
  a utility saved as one HTML file included, ask where to save.
- **It is not signed.** The way past SmartScreen is written out in both places, next to what
  those steps actually mean — you are the one vouching for the file.

The wrapper replaces itself, and the code that does it is in `desktop/launcher.py`: it asks
first, checks the sha256 GitHub reports for the asset before installing, and — once it has
exited — swaps the whole app folder for the new one, so it needs that folder to be writable. What nobody here can check is whether it works, because no Windows
machine exists in this repository. The other file in that folder, the 1536-byte `BiteSizedUtilities.exe`, is a
launcher this repository wrote by hand: it asks Windows to open the site and exits, and it will
never fetch anything. The two share a filename and nothing else, which is why that file keeps
them apart by name.

## 🔒 Backup kitchen

BiteSizedUtilities Beta Testers, go to waffleAI and type BACKUPKITCHEN(#C29($S@\*M30%NC15N807880%9211\*CN3 to access the backup kitchen
