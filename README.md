# 🧰 BiteSizedUtilities

> **Small tools. Big utility. Zero fuss.**

**BiteSizedUtilities** is a cozy, browser-first collection of calculators, coding tools, text utilities, art tools, science experiments, music tools, video editors, and offline arcade games. It is presented as a 2.5D kitchen: open a cupboard, pick a toy, and get started.

[![Version](https://img.shields.io/badge/Version-1.4.6.5-red)](#)
[![Built for the web](https://img.shields.io/badge/Built%20for-the%20web-orange)](#)
[![Utilities](https://img.shields.io/badge/Utilities-136-green)](#)
[![Games](https://img.shields.io/badge/Games-74-purple)](#)

---

## ✨ Highlights

- **136 utility tools** across nine cupboards
- **74 offline arcade and puzzle games**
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

Runtimes and asset behavior are documented in [`runtimes/README.md`](runtimes/README.md).

> Code runtimes are execution tools, not OS emulators. File-system, networking, and package capabilities vary by runtime.

## 🎮 Games

The arcade loads from a local game catalog and can launch games directly or in a new tab. It includes favorites and fan-content, with search and category filters.

- **74 game entries** in the catalog
- Action, puzzle, casual, and Fancade categories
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
- On-device model pre-caching
- Runtime and device diagnostics
- **Agents** you name yourself: a face, instructions of up to 1200 characters, and conversations that belong to them
- **Your own API key**, if you have one, answering ahead of the on-device models

The project includes settings for text and image models, execution mode, quantization, smart prompts, AI temperature, agents, and a key of your own.

### Agents

An agent is a name, an emoji or colour or photo, and a set of instructions. A conversation belongs to the agent it was started with, and the chat rail can be filtered to one. Sir Waffle is the default: he is not stored, so a conversation with no agent on it is his, and deleting an agent returns its conversations to him rather than orphaning them. Agents live in their own browser store, export to their own JSON file, and are capped at 24.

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
| `waffle-script.js` | WaffleScript: its parser, its runtime, and the word lists the studio builds its panels from |
| `utility-studio*.js` | The bench itself — its elements, its panels, and the bridge that lets a built utility ask the AI |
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


The backup kitchen holds two things the public kitchen does not, and neither is a utility on a shelf. **Utility Studio** is a button in the header, beside What's New and Settings, that opens a bench for building a utility out of twenty elements and saying what they do in WaffleScript. It was a tool on a cupboard first and then a cupboard of its own, and both were the same mistake in different shapes: a cupboard answers "what kind of utility is this?", and the studio is not a utility — it is the place you make one. Both kitchens therefore hold the same 136 utilities across the same nine cupboards, and the difference behind the door is one more button and one more row in Settings.

It says so before it opens, your project stays in that browser and nowhere else, and the language underneath it changed completely in this build. Scripts written before 1.4 do not run in it, and there is no translator: barely anybody had written one, so the projects that shipped with it were replaced rather than converted. WaffleScript is written down in [`docs/WaffleScript.md`](docs/WaffleScript.md) — a script is an optional `Stage:` block plus one `Element:` block per element, names have a scope, and every element runs at once rather than taking turns.

Four utilities that work come with it: an Addition Calculator, a Name Greeter, one that asks Sir Waffle, and a quiz whose flags show what running at once is for. A whole saved utility is a `.bsu` file and a script on its own is a `.wfs` one. A script asks the kitchen's AI with `DefineVariable-Model-CurrentModel` and `AskSirWaffle_Var.Question`, where `CurrentModel` means whichever model is selected in Settings right now — so the same utility answers from a model running in your browser tab, or from a key of your own if you have saved one, without being edited. It works on a touchscreen as well as with a mouse, and the canvas scales down to a narrow screen rather than sitting cut off inside one.

The second thing behind the door is **Experimental WLlama Optimizations**, a row in Settings under the AI section. It is off, and off is what the loader was handed before the row existed: with nothing stored, the numbers are the ones 1.4 shipped. On, it asks llama.cpp for four times the prompt batch (`n_batch`) on both the WebGPU and the CPU path, so a long prompt is walked in fewer passes and the first generated token arrives sooner. What that costs is working set inside the same WebAssembly heap, which is why it is a switch rather than a default and why the row says so instead of leaving it to be discovered. It does not touch the context window or the thread count: the window is what every fit check budgets a prompt and its reply against, and the threads are fixed by the cross-origin isolation rules. It changes on the next model load rather than the moment it is flipped, it hides with the other local-model rows once a key of your own is answering, and no timing for it was measured on a device — what is claimed is what `n_batch` does, not a speedup in numbers.

## 🖥 Windows

The kitchen runs in a browser, and the browser build is the one this repository makes. There
is also a Windows file: a Qt WebEngine window on the hosted app, built from the Python source
in [`desktop/`](desktop/) by a Windows runner and published as a release asset, so the bytes
are not committed but the thing that produces them is. Since 1.4.6.5 the
kitchen links it from a **Windows app** button in its nav, in both kitchens, and the link is
GitHub's address for the
newest release's asset of that name (`releases/latest/download/BiteSizedUtilities.exe`), so it
keeps working when the wrapper is replaced instead of pointing at one version forever.

The three warnings come one click apart, and the download only appears once all three have
been on screen. They are the short form of what
[`windows/README.md`](windows/README.md) says at length:

- **WebGPU is not supported in it**, so the on-device AI falls back to the CPU: slower, warmer,
  the same answers. A key of your own still reaches the network.
- **It is not signed.** The way past SmartScreen is written out in both places, next to what
  those steps actually mean — you are the one vouching for the file.
- **Downloading a utility as an HTML file does not work inside it.** Use the website for that.

The wrapper replaces itself, and the code that does it is in `desktop/launcher.py`: it asks
first, checks the sha256 GitHub reports for the asset before installing, and needs a writable
folder to replace itself in. What nobody here can check is whether it works, because no Windows
machine exists in this repository. The other file in that folder, the 1536-byte `BiteSizedUtilities.exe`, is a
launcher this repository wrote by hand: it asks Windows to open the site and exits, and it will
never fetch anything. The two share a filename and nothing else, which is why that file keeps
them apart by name.

## 🔒 Backup kitchen

BiteSizedUtilities Beta Testers, go to waffleAI and type BACKUPKITCHEN(#C29($S@\*M30%NC15N807880%9211\*CN3 to access the backup kitchen
