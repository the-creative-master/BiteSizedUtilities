import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { cupboards, allTools } from '../catalog.js';
import { toolPropSVG, gamePropSVG } from '../icons-25d.js';

test('Math & Numbers cupboard contains exact 15 utilities, seven others contain 15 each, and Text & Files contains 16', () => {
  // 1.3.5 is the release the ninth cupboard arrives in for real: Fidgets &
  // Gimmicks was built in the 1.4S2 snapshot kitchen and graduated here, so
  // `cupboards` grew and `backupCupboards` went empty in the same commit.
  assert.equal(cupboards.length, 9);
  const math = cupboards.find(c => c.id === 'math');
  assert.ok(math);
  assert.deepEqual(
    math.tools.map(t => t[0]),
    [
      'calculator',
      'graphing-calculator',
      'bodily-calculator',
      'fractions',
      'percentage',
      'dice-roller',
      'roman-numerals',
      'number-base',
      'prime-checker',
      'sequence-playground',
      'equation-solver',
      'statistics-lab',
      'matrix-calculator',
      'geometry-calculator',
      'factors-gcd'
    ]
  );
  const eng = cupboards.find(c => c.id === 'english');
  assert.ok(eng, 'English & Languages cupboard exists');
  assert.equal(eng.star, 'waffle-translate');
  assert.ok(eng.tools.some(t => t[0] === 'sentence-corrector'));

  const music = cupboards.find(c => c.id === 'music');
  assert.ok(music, 'Music & Composing cupboard exists');
  assert.equal(music.star, 'waffle-music-lab');

  const video = cupboards.find(c => c.id === 'video');
  assert.ok(video, 'Videography & Editing cupboard exists');
  assert.equal(video.star, 'waffle-studio');

  const fidgets = cupboards.find(c => c.id === 'fidgets');
  assert.ok(fidgets, 'Fidgets & Gimmicks cupboard exists');
  assert.equal(fidgets.name, 'Fidgets & Gimmicks');
  assert.equal(fidgets.star, 'pop-it', 'and its plinth is the pop-it, chosen by hand when the cupboard shipped');
  assert.deepEqual(fidgets.tools.map(t => t[0]).slice(0, 3),
    ['pop-it', 'bubble-wrap', 'fidget-spinner'], 'fifteen deep, pop-it first');

  /*
    Fifteen each, with one exception that is named rather than absorbed into a new
    uniform number: Text & Files holds sixteen, because Suggest A Utility lives there.
    It is not a text tool — it is the one utility that talks to a server — but it is the
    cupboard where you write things down, so that is where it sits. If a seventeenth
    arrives, this is the line that has to be argued with.
  */
  const HOLDS = { text: 16 };
  for (const c of cupboards) {
    if (c.id === 'math') continue;
    assert.equal(c.tools.length, HOLDS[c.id] || 15, c.name);
  }
  assert.equal(allTools.length, 136);
});

test('every single one of the 136 utilities has its own unique 2.5D SVG icon', () => {
  const svgs = allTools.map(t => toolPropSVG(t.id));
  assert.equal(new Set(svgs).size, 136, 'Every tool across all cupboards must have a distinct SVG');
});

test('tool identifiers are unique and every cupboard has its star', () => {
  assert.equal(new Set(allTools.map(t => t.id)).size, 136);
  for (const c of cupboards) assert.ok(c.tools.some(t => t[0] === c.star));
});

test('all utility identifiers have implementation dispatch cases', () => {
  const mathSrc = fs.readFileSync('tools-math-numbers.js', 'utf8');
  const sciSrc = fs.readFileSync('tools-math-science.js', 'utf8');
  const codeSrc = fs.readFileSync('tools-code.js', 'utf8');
  const textArtSrc = fs.readFileSync('tools-text-art.js', 'utf8');
  const engSrc = fs.readFileSync('tools-english.js', 'utf8');
  const musicSrc = fs.readFileSync('tools-music.js', 'utf8');
  const videoSrc = fs.readFileSync('tools-video.js', 'utf8');
  const fidgetsSrc = fs.readFileSync('tools-fidgets.js', 'utf8');
  for (const t of allTools) {
    const source = t.cupboard === 'math'
      ? mathSrc
      : t.cupboard === 'science'
        ? sciSrc
        : t.cupboard === 'code'
          ? codeSrc
          : t.cupboard === 'english'
            ? engSrc
            : t.cupboard === 'music'
              ? musicSrc
              : t.cupboard === 'video'
                ? videoSrc
                : t.cupboard === 'fidgets'
                  ? fidgetsSrc
                  : textArtSrc;
    assert.ok(source.includes(t.id), t.id);
  }
});

test('no site or utility embeds iframes anywhere in the application', () => {
  for (const file of ['games.js', 'app.js', 'waffle-ai.js', 'tools-code.js', 'tools-text-art.js', 'tools-english.js']) {
    const src = fs.readFileSync(file, 'utf8');
    assert.ok(!src.includes('iframe'), `${file} must not iframe any site or preview`);
  }
});

test('all 75 games (including Roper) have valid entrypoints, unique logos, and no iframe embedding', () => {
  const gamesSrc = fs.readFileSync('games.js', 'utf8');
  assert.ok(!gamesSrc.includes('iframe'), 'games.js must not iframe the game sites');
  const games = JSON.parse(fs.readFileSync('games/catalog.json', 'utf8'));
  assert.equal(games.length, 75);
  assert.ok(games.some(g => g.id === 'roper' && g.category === 'Fancade'));
  assert.ok(!fs.existsSync('games/arcade'));
  assert.ok(!fs.existsSync('games/original'));
  assert.ok(!fs.existsSync('games/fetched'));
  assert.ok(fs.existsSync('games/arcade-controls.js'));
  assert.ok(fs.existsSync('games/ATTRIBUTION.md'));
  for (const g of games) {
    assert.equal(g.origin, 'github', g.id + ' must come from GitHub');
    assert.ok(g.repo.startsWith('https://github.com/'), g.id + ' must have GitHub repo');
    assert.ok(g.title);
    assert.ok(g.license);
    assert.ok(fs.existsSync(g.entrypoint), g.id + ' entrypoint exists');
    assert.ok(fs.statSync(g.entrypoint).size > 200, g.id + ' entrypoint nonempty');
  }
  const gameLogos = games.map(g => gamePropSVG(g, g.category));
  assert.equal(new Set(gameLogos).size, games.length,
    'Every game in the arcade must have a unique 2.5D logo');
});

test('CodeHub runtimes (Luau, Haskell, Ruby, PHP, SQL, C++, Clojure, Prolog, Wasm, etc.) and instant tool loading are wired', () => {
  const workerSrc = fs.readFileSync('runtimes/worker.js', 'utf8');
  const codeSrc = fs.readFileSync('tools-code.js', 'utf8');
  const appSrc = fs.readFileSync('app.js', 'utf8');
  const requiredLangs = [
    'luau', 'haskell', 'ruby', 'php', 'sql', 'c', 'cpp', 'clojure',
    'prolog', 'wasm', 'jq', 'tcl', 'sass', 'yaml', 'toml', 'markdown',
    'xml', 'handlebars', 'ejs', 'erb', 'javascript', 'typescript', 'python', 'lua', 'bash'
  ];
  for (const lang of requiredLangs) {
    assert.ok(codeSrc.includes(`'${lang}'`), `tools-code.js has ${lang}`);
    assert.ok(workerSrc.includes(`'${lang}'`) || workerSrc.includes(`${lang}:`), `worker.js handles ${lang}`);
  }
  const vendoredFiles = [
    'runtimes/vendor/luau/lib/Luau.Web.Asyncify.js',
    'runtimes/vendor/haskell/jshc.js',
    'runtimes/vendor/ruby/opal.js',
    'runtimes/vendor/ruby/opal-builder.js',
    'runtimes/vendor/php/php8.3-web.mjs',
    'runtimes/vendor/php/1b0372a2c42bfce11af8ba65b5cf84b7ef4c15ee.wasm',
    'runtimes/vendor/jscpp.js',
    'runtimes/vendor/scittle.js',
    'runtimes/vendor/tau-prolog.js',
    'runtimes/vendor/wabt.js',
    'runtimes/vendor/jq/jq.js',
    'runtimes/vendor/sass.js',
    'runtimes/vendor/tcl.js',
    'runtimes/vendor/markup-bundle.js'
  ];
  for (const file of vendoredFiles) assert.ok(fs.existsSync(file), `${file} exists`);
  // 1.2.1 pinned CodeHub's diagnostics to one small model instead of borrowing the
  // largest one in the kitchen, which on a CPU-only tablet meant a ~700 MB download
  // before it could say anything. The model it named was never shipped by anybody, so
  // the pin pointed at nothing for four releases and the helper could only apologise.
  // 1.3.5 pointed it at the Granite IBM actually released, and the helper answered.
  // 1.3.10 moves the job up to a model that can explain an error rather than only
  // complete a line, and keeps the device-fit problem solved with a tier instead of
  // with a smaller pin — so both ids are here, and the 350M is not.
  assert.ok(codeSrc.includes("'k2-horizon-0.9b'") && codeSrc.includes("'falcon3-1b'")
    && codeSrc.includes('AI Error Diagnostics'),
    'CodeHub diagnoses with K2 Horizon, or with Falcon 3 on a device that cannot carry it');
  // 1.4.9 moved this job off the coder. The coder stays in TEXT_MODELS and stays loadable by id,
  // so the pin below is that it was not deleted \u2014 not that it is still what the helper asks for.
  assert.ok(!codeSrc.includes("'granite-4.0-h-350m'"), 'and no longer asks a 350M model to explain a stack trace');
  assert.ok(!codeSrc.includes("'granite-code-0.5b'"), 'nor the 0.5B that was never released');
  // Read off the table's own source, because this test is synchronous and an import would
  // not be legal here \\u2014 and because the fact being pinned is "the row was not deleted", which
  // is a fact about the file. 1.4.9 moved the helper off the coder; nothing here deletes a
  // model, since a stored preference and the source reports both read the table by id.
  const tableSrc = fs.readFileSync('waffle-browser-ai.js', 'utf8');
  assert.ok(tableSrc.includes("id: 'qwen2.5-coder-1.5b'"), 'and the coder the helper used to pin is still in the table, loadable by id');
  assert.ok(tableSrc.includes("id: 'k2-horizon-0.9b'"), 'and K2 Horizon has a row of its own');
  // Instant loading is still the rule, and this is the rule stated precisely: no tool
  // waits on a fetch. Every mounter is a static import, so opening a cupboard or a game
  // costs nothing that was not already paid at boot. The one thing app.js loads on demand
  // is the release notes, which are over half a megabyte of prose that used to sit in the
  // entry chunk and be parsed on every launch before the kitchen could paint a tile —
  // 512,678 of the 1,469,838 bytes the entry was, measured. A window nobody has opened
  // yet is not a tool somebody is waiting on, and the notes arrive from cache after the
  // first press.
  assert.deepEqual([...appSrc.matchAll(/await import\('([^']+)'\)/g)].map(m => m[1]), ['./changelog.js'],
    'the release notes are the only module app.js loads on demand');
  assert.ok(!/await import\('\.\/(tools-|games)/.test(appSrc), 'no tool mounter is behind one');
});

test('Waffle AI chatbot, streaming code boxes, DOCX creation/parsing, single Waffle button, and AI wall bounce are wired', async () => {
  const appSrc = fs.readFileSync('app.js', 'utf8');
  const viteSrc = fs.readFileSync('vite.config.js', 'utf8');
  const serverSrc = fs.readFileSync('waffle-ai-server.js', 'utf8');
  const uiSrc = fs.readFileSync('waffle-ai.js', 'utf8');
  assert.ok(appSrc.includes('openWaffleAI'), 'app.js opens Waffle AI when touching the waffle');
  assert.ok(!appSrc.includes('waffle-hud-btn'), 'Only one Waffle AI button should exist (Sir Waffle)');
  assert.ok(appSrc.includes('/api/waffle-ai/wall-quip'), 'Bouncing the wall triggers AI-powered quips');
  assert.ok(viteSrc.includes('attachWaffleAiMiddleware'), 'vite.config.js attaches Waffle AI middleware');
  assert.ok(serverSrc.includes('node-llama-cpp'), 'waffle-ai-server.js uses node-llama-cpp');
  assert.ok(uiSrc.includes('/api/waffle-ai/chat'), 'waffle-ai.js streams from /api/waffle-ai/chat');

  const { getWaffleStatus } = await import('../waffle-ai-server.js');
  const status = getWaffleStatus();
  assert.equal(status.engine, 'node-llama.cpp');
  assert.equal(status.model, 'Qwen 2.5 1.5B');
  assert.equal(typeof status.preCached, 'boolean');
  const hasLocalModels = fs.existsSync('.cache/waffle-ai/qwen2.5-1.5b.gguf');
  if (hasLocalModels) {
    assert.equal(status.preCached, true, 'Qwen 2.5 1.5B GGUF model must be pre-cached when local cache is present');
  }

  const { formatWaffleMarkdown } = await import('../waffle-ai.js');
  const partial = formatWaffleMarkdown('Here is code:\n```python\nprint("hi")', true);
  assert.ok(partial.includes('waffle-code-box') && partial.includes('python'), 'Streaming unclosed fence renders inside a live code box');
  const fileCard = formatWaffleMarkdown('```file:notes.docx\n# Hello\nWorld\n```', false);
  assert.ok(fileCard.includes('waffle-file-box') && fileCard.includes('notes.docx'), 'File fence renders downloadable file card');

  const { createDocxBytes, extractTextFromDocxBuffer } = await import('../file-tools-client.js');
  const docx = createDocxBytes('# Cozy Test\n\nHello **Waffle**!', 'Cozy Test');
  const parsed = await extractTextFromDocxBuffer(docx.buffer);
  assert.ok(parsed.includes('Cozy Test') && parsed.includes('Hello Waffle!'));

  const englishSrc = fs.readFileSync('tools-english.js', 'utf8');
  assert.ok(englishSrc.includes('translate.googleapis.com/translate_a/single'), 'Waffle Translate uses Google Translate API');
  assert.ok(englishSrc.includes('(Speak in ${appLang})'), 'English utilities silently append Speak-in language hint');

  const { SERVER_MODELS } = await import('../waffle-ai-server.js');
  assert.ok(SERVER_MODELS['qwen2.5-coder-1.5b'] && SERVER_MODELS['qwen3-0.6b'], 'Server exposes Qwen 2.5 Coder 1.5B and Qwen 3 0.6B');
  if (hasLocalModels) {
    assert.ok(fs.existsSync('.cache/waffle-ai/qwen3-0.6b.gguf'), 'Qwen 3 0.6B GGUF is pre-cached on disk');
  }

  const { TEXT_MODELS, EXECUTION_MODES, QUANT_PRESETS, AI_DISCLAIMER_TEXT } = await import('../waffle-browser-ai.js');
  assert.ok(TEXT_MODELS.some(m => m.id === 'llama3.2-1b'), 'Llama 3.2 1B available');
  assert.ok(TEXT_MODELS.some(m => m.id === 'smollm2-135m'), 'Compact SmolLM2 135M available for low-RAM Chromium');
  assert.ok(QUANT_PRESETS.some(q => q.id === 'compact' && q.ggufQuants.includes('Q3_K_L')), 'Compact Q3_K_L quantization preset is wired');
  const browserAiSrc = fs.readFileSync('waffle-browser-ai.js', 'utf8');
  assert.ok(browserAiSrc.includes('Qwen3_5ForCausalLM') && browserAiSrc.includes('decoder_model_merged'), 'Qwen 3.5 0.8B uses Qwen3_5ForCausalLM with split ONNX dtype');
  assert.ok(TEXT_MODELS.some(m => m.id === 'qwen2.5-coder-1.5b'), 'Qwen 2.5 Coder 1.5B available');
  // GGUF-only on purpose: a guessed repo costs a failed attempt on the device
  // before the runtime that would have worked gets its turn. falcon3-1b set the
  // precedent; 1.3.1 adds two more, both with repositories read rather than
  // reconstructed. 1.3.5 adds the diagnostics model, and its case is the sharpest
  // of the four: an ONNX build of Granite 4.0 H-350M does exist, but it publishes
  // one merged model_q4.onnx while this kitchen asks transformers.js for the split
  // embed_tokens / decoder_model_merged pair, so naming it would fail on every
  // device that tried the ONNX steps first.
  const GGUF_ONLY = new Set(['falcon3-1b', 'granite-4.0-h-350m', 'k2-horizon-0.9b', 'minicpm-v-4.6', 'smollm3-3b']);
  for (const m of TEXT_MODELS) {
    // Two kinds of exception, both deliberate and both documented where they are
    // written: the GGUF-only models above, and the reserved entry that used to sit
    // beside them — see the `arrivesIn` assertion below for why that is gone.
    if (GGUF_ONLY.has(m.id)) {
      assert.ok(!m.hfId && m.hfGgufRepo && m.ggufFile, `${m.id} is GGUF-only on purpose`);
      if (m.id === 'minicpm-v-4.6') {
        assert.equal(m.mmprojFile, 'mmproj-model-f16.gguf',
          'and the vision model names the projector it cannot see without');
        assert.equal(m.hfGgufRepo, 'openbmb/MiniCPM-V-4.6-gguf', 'from the maker, not a mirror');
        assert.ok(m.mmprojMB > 0 && m.ggufMB > m.mmprojMB,
          'its budget counts the projector: a vision model priced as its language file alone under-states what the device has to hold');
      }
      if (m.id === 'k2-horizon-0.9b') {
        // Added in 1.4.9 as the model CodeHub's error helper asks for. GGUF-only is not a
        // shortcut here: a repository-API search for a K2 Horizon ONNX build answers with an
        // empty list, and the upstream weights need trust_remote_code, which a browser cannot
        // grant. Naming an hfId that does not exist would spend ten seconds of spinner on every
        // ONNX-first device before the runtime that works is reached.
        assert.equal(m.hfGgufRepo, 'IFM/K2-Horizon-0.9B-GGUF', 'from IFM, the maker, not a mirror');
        assert.equal(m.hfGgufQuant, 'Q4_K_M', 'leading with the quant its size is quoted at');
        assert.equal(m.sizeSource, 'measured', 'read off the repository tree in bytes');
        assert.deepEqual(m.ggufQuants, ['Q4_K_M', 'Q5_K_M', 'Q6_K'],
          'and only quants that repository publishes: it has no Q3 of any kind');
        assert.equal(m.evidence, 'repo', 'not run on a device here yet, and the row says so');
      }

      if (m.id === 'smollm3-3b') {
        assert.equal(m.hfGgufRepo, 'bartowski/HuggingFaceTB_SmolLM3-3B-GGUF', 'imatrix quants of the HuggingFaceTB original');
      }
      if (m.id === 'granite-4.0-h-350m') {
        assert.equal(m.hfGgufRepo, 'ibm-granite/granite-4.0-h-350m-GGUF', 'from IBM, not a mirror');
        assert.equal(m.hfGgufQuant, 'Q4_K_M', 'leading with the quant its size is quoted at');
        assert.equal(m.sizeSource, 'measured', 'and that size was read off the tree, not computed from parameters');
        assert.ok(m.ggufMB <= 300,
          'small enough to be the point: the 700 MB download is why the 1.5B coder lost this job');
      }
      continue;
    }
    // No entry may wait for weights. This used to be an exception rather than a
    // prohibition — granite-code-0.5b carried `arrivesIn` and named no source at
    // all, which was honest and still shipped a feature that did not work: the
    // toggle beside it stayed on and looked live, and everybody who hit an error
    // in CodeHub got an apology instead of a diagnosis. Restoring a reservation
    // means rewriting this line on purpose and saying why the model will arrive.
    assert.ok(!m.arrivesIn, `${m.id} is not waiting for weights that may never arrive`);
    assert.ok(m.hfId && m.hfGgufRepo, `${m.id} has its own browser ONNX (hfId) and GGUF (hfGgufRepo) fallback so it never falls back to a different model`);
  }
  assert.ok(!/attempts\.push\(\{\s*kind:\s*'browser',\s*id:\s*'qwen3\.5-0\.8b',\s*dev:\s*'webgpu'\s*\}\)/.test(uiSrc), 'Text chat fallback does not force server models onto qwen3.5-0.8b');
  assert.ok(['auto', 'server', 'webgpu', 'wllama', 'wasm'].every(id => EXECUTION_MODES.some(m => m.id === id)), 'All fallback modes wired');
  assert.ok(AI_DISCLAIMER_TEXT.includes('iOS 26') && AI_DISCLAIMER_TEXT.includes('WebGPU'), 'AI disclaimer warns about iOS 26 and WebGPU');
  assert.ok(!/tier\s*[123]|diagram/i.test(AI_DISCLAIMER_TEXT), 'AI disclaimer does not mention tier numbers or diagrams');
  assert.ok(fs.existsSync('node_modules/@wllama/wllama/esm/wasm/wllama.wasm'), 'WLlama WASM binary installed locally');
  assert.ok(fs.existsSync('node_modules/@wllama/wllama-compat/wasm/wllama.wasm'), 'WLlama compat WASM binary installed locally');
  assert.ok(viteSrc.includes('/wllama/') && viteSrc.includes('/wllama-compat/') && viteSrc.includes('/api/waffle-ai/gguf/'), 'Vite serves self-hosted WLlama, compat WASM, and local GGUF ranges');
  assert.ok(uiSrc.includes('bite-open-model-search') && uiSrc.includes('streamWllamaChat'), 'Waffle AI opens its own model search — and listens for the door Settings keeps — and supports WLlama fallback');

  const { APP_LANGUAGES, tUI } = await import('../i18n.js');
  const { EN_KEYS, NATIVE_DICTS } = await import('../i18n-dicts.js');
  assert.ok(APP_LANGUAGES.length >= 12, 'Settings supports many languages');
  const i18nSrc = fs.readFileSync('i18n.js', 'utf8');
  assert.ok(i18nSrc.includes('#waffle-ai-overlay'), 'i18n skips Waffle AI modal');
  assert.ok(!i18nSrc.includes('translate.googleapis.com'), 'i18n uses native translations instead of Google Translate API');
  for (const lang of APP_LANGUAGES.filter(l => l.code !== 'en')) {
    assert.equal(NATIVE_DICTS[lang.code]?.length, EN_KEYS.length, `Native dictionary complete for ${lang.code}`);
  }
  assert.equal(tUI('Settings', 'es'), 'Ajustes');
  assert.equal(tUI('10 UTILITIES', 'fr'), '10 OUTILS');

  // The three assertions that used to sit here checked for pre-cached Stable
  // Diffusion chunk files inside `if (fs.existsSync(...))`. The folder never
  // existed, so they never ran, and the image engine they described 404'd on
  // every device. The replacement is tested without an escape hatch: either the
  // model menu and its engine are what they claim to be, or this fails.
  const { IMAGE_MODELS } = await import('../waffle-image-gen.js');
  assert.ok(IMAGE_MODELS.length >= 1, 'Waffle AI still exposes image generation');
  for (const m of IMAGE_MODELS) {
    assert.ok(m.id && m.name && m.badge && m.sizeLabel, `${m.id} carries everything the Settings pill renders`);
    assert.ok(['auto', 'desktop', 'mobile'].includes(m.mode), `${m.id} names an engine build that exists`);
    assert.equal(m.requiresWebGPU, true, `${m.id} says so, because a WGSL transformer has no CPU path`);
    assert.ok(m.defaultSteps >= 2, `${m.id} asks for a step count the engine can do without the optional LoRA`);
  }
  assert.ok(viteSrc.includes('flux-klein-tokenizer'), 'the build serves the tokenizer the engine cannot resolve on its own');
  assert.ok(!viteSrc.includes('sd-models/\', sdRoot') && !fs.existsSync('.cache/waffle-ai/sd-models'),
    'and nothing still routes to the model directory no build ever produced');

  const uiKitSrc = fs.readFileSync('ui-kit.js', 'utf8');
  assert.ok(uiKitSrc.includes('export async function copyToClipboard') && uiKitSrc.includes("execCommand('copy')"), 'copyToClipboard includes execCommand fallback for iframes');
  for (const f of ['waffle-ai.js', 'tools-code.js', 'tools-text-art.js', 'tools-math-science.js', 'tools-english.js']) {
    assert.ok(!fs.readFileSync(f, 'utf8').includes('navigator.clipboard?.writeText'), `${f} uses copyToClipboard instead of raw clipboard API`);
  }

  const fileToolsSrc = fs.readFileSync('file-tools-client.js', 'utf8');
  assert.ok(fileToolsSrc.includes('FlateDecode') && fileToolsSrc.includes('slides') && fileToolsSrc.includes('sharedStrings') && fileToolsSrc.includes('extractFilePayload'), 'file-tools-client supports PDF FlateDecode, PPTX, XLSX, and image payloads');
  assert.ok(browserAiSrc.includes('Qwen3_5ForConditionalGeneration') && browserAiSrc.includes('AutoProcessor') && browserAiSrc.includes('RawImage'), 'waffle-browser-ai supports multimodal image vision via Qwen3_5ForConditionalGeneration');
  // 1.2.5 moved the marker description out of the standing server persona and
  // into the shared module, where it is only sent with a message that really
  // carries a file. The UI is what writes the markers.
  const personaSrc = fs.readFileSync('waffle-persona.js', 'utf8');
  assert.ok(personaSrc.includes('BEGIN FILE') && uiSrc.includes('extractFilePayload') && uiSrc.includes('waffle-msg-img'), 'Persona and UI explicitly handle inline file blocks and image previews');
  assert.ok(uiSrc.includes('--- BEGIN FILE: ${f.name} ---') && uiSrc.includes('--- END FILE: ${f.name} ---'), 'and the UI writes the filename form the persona describes');
  assert.ok(!serverSrc.includes('BEGIN FILE'), 'the standing server persona no longer describes markers on every turn');
  const { WAFFLE_SYSTEM_PROMPT } = await import('../waffle-ai-server.js');
  assert.ok(!/maple syrup|crispy waffle|golden waffle/i.test(WAFFLE_SYSTEM_PROMPT), 'System prompt does not bias models with waffle/syrup roleplay');
  assert.ok(uiSrc.includes('!m.isWelcome') && uiSrc.includes('A text-only model is still not offered the turn'), 'Welcome message is excluded from LLM history and images never fall back to blind text models');

  assert.ok(serverSrc.includes('/api/waffle-ai/web-search') && uiSrc.includes('waffle-ai-web-toggle'), 'Web Search Mode is wired on server and UI');
  assert.ok(appSrc.includes('english-warning-overlay') && appSrc.includes('showEnglishEntryWarning'), 'English warning appears as cupboard-entry popup');
  assert.ok(!englishSrc.includes('english-disclaimer-card'), 'Individual English tools do not show big inline disclaimer card');
  assert.ok(appSrc.includes('exp-warning-overlay') && appSrc.includes('Experienced Users Only') && browserAiSrc.includes('getAiTemperature'), 'Temperature tweaking is gated behind Experienced Users Only popup');
  assert.ok(['butter', 'matcha', 'berry', 'midnight', 'blueberry', 'citrus', 'lavender', 'mintchoco'].every(t => appSrc.includes(`id: '${t}'`)), 'All 8 Kitchen Mood themes exist in app.js');
});

/*
  The cupboard headers carry numbers, and those numbers are translated — which means a
  stale one is a false claim in fifteen languages rather than in one. That happened twice:
  the arcade grew from 51 games to 67 and the dictionaries kept saying 51 in every
  language, and Math & Numbers grew from ten tools to fifteen while its tagline went on
  saying ten, spelled out in fourteen languages.

  Digits do not need translating, so those are checked against every language. A number
  written as a word does, and guessing at "fifteen" in fourteen languages is not a thing
  to do in a commit, so that entry is deliberately left empty and the English shows; the
  assertion below pins that decision so it cannot quietly become a wrong word again.
*/
test('a number rendered on a cupboard agrees with its translation in all fourteen languages', async () => {
  const { EN_KEYS, NATIVE_DICTS } = await import('../i18n-dicts.js');
  const appSrc = fs.readFileSync('app.js', 'utf8');
  const digits = str => (String(str).match(/\d+/g) || []).join(',');

  const taglines = [...appSrc.matchAll(/tagline: '([^']+)'/g)].map(m => m[1]);
  const counts = [...appSrc.matchAll(/'(\d+ GAMES)'/g)].map(m => m[1]);
  const loading = [...appSrc.matchAll(/<p class="empty-msg">(Loading \d+[^<]*)<\/p>/g)].map(m => m[1]);
  assert.ok(taglines.length >= 10, `found the cupboard taglines (${taglines.length})`);
  const arcade = JSON.parse(fs.readFileSync('games/catalog.json', 'utf8')).length;
  assert.ok(counts.includes(`${arcade} GAMES`),
    `the cupboard counts the ${arcade} games in the catalog (found ${counts.join(', ')})`);
  assert.equal(loading.length, 1, 'found the arcade loading line');
  assert.match(loading[0], new RegExp(`^Loading ${arcade} `),
    'and the loading line says the same number the catalog does');

  const untranslated = [];
  for (const str of [...taglines, ...counts, ...loading]) {
    const i = EN_KEYS.indexOf(str);
    if (i < 0) { untranslated.push(str); continue; }
    for (const [code, list] of Object.entries(NATIVE_DICTS)) {
      const dst = list[i];
      if (!dst) continue; // empty means "show the English", which getDict skips
      assert.equal(digits(dst), digits(str),
        `${code} renders "${str}" as "${dst}" — the number disagrees with what the cupboard says`);
    }
  }

  // Three taglines were never in the table, so those cupboards show theirs in English.
  // That is a gap and not a falsehood, and it is named here so it cannot grow quietly.
  //
  // There were four until 1.4. The fourth was the Utility Workshop's, added in 1.4KC2
  // when the studio got a shelf of its own; the shelf is gone — the studio is a button
  // in the header now, and a button has no door and therefore no tagline to translate.
  // Growing this array is the loud part, and so is shrinking it: both are a change to a
  // test that says "and only those".
  assert.deepEqual(untranslated.sort(), [
    'COMPOSE. PLAY. GROOVE.',
    'EDIT. GRADE. RENDER.',
    'FIFTEEN THINGS FOR YOUR HANDS.'
  ].sort(), 'the cupboard strings that show in English, and only those');

  const mathIdx = EN_KEYS.indexOf('ONE CUPBOARD. FIFTEEN TOOLS.');
  assert.ok(mathIdx >= 0, 'the corrected math tagline is in the table');
  for (const [code, list] of Object.entries(NATIVE_DICTS)) {
    assert.equal(list[mathIdx], '',
      `${code} translates the math tagline as "${list[mathIdx]}"; it was blanked because it said ten. Replace this assertion with a real translation of fifteen — do not just fill the slot in.`);
  }
});
