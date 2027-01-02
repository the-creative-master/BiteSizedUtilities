/**
 * Release 1.4.10: a code generator in CodeHub, Sir Waffle's thousand
 * suggestions and the hour tint, thirty-six BYOK providers with locked
 * addresses and a 500-model memory, a shop that sorts, themes a visitor
 * can mix, a warning in the Windows wrapper, and a tenth cupboard with
 * fifteen tools in it.
 *
 * The counts are the point of most of this file. "A thousand prompts" is a
 * claim a reader can check only by counting, so the pools are counted:
 * 100 distinct per band of the day, 30 distinct per utility that carries
 * one, 600 across utilities, 1,000 in total. The provider lock is checked
 * at the store, where a rule cannot be talked around by a form. And every
 * new tool is mounted — a cupboard of fifteen mounts that throw is a
 * cupboard of fifteen broken promises with good catalogue copy.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { JSDOM } from 'jsdom';

import {
  TIME_BANDS, TIME_PROMPTS, UTILITY_PROMPTS, UTILITY_PROMPT_TOOLS, PROMPT_POOL_TOTAL,
  timeBandFor, pickSirWafflePrompt, isSirWafflePersonalizationOn, setSirWafflePersonalization,
  applyTimeOfDay, PERSONALIZATION_LS_KEY
} from '../waffle-prompts.js';
import {
  CUSTOM_THEME_FIELDS, sanitizeHexColor, sanitizeCustomTheme, customThemeLabel, applyCustomTheme
} from '../kitchen-theme.js';
import {
  BYOK_PROVIDERS, BYOK_MODELS_KEPT, byokProvider, byokBaseUrlEditable, sanitizeByokEntry
} from '../waffle-byok.js';
import { SHOP_SORTS, SHOP_JOB_LABELS, shopJobOf, sortShopRows } from '../ai-model-shop.js';
import { cupboards, resolveTools, resolveCupboards } from '../catalog.js';
import { cupboardIconSVG } from '../icons-25d.js';
import { APP_VERSION, CHANGELOG } from '../changelog.js';

const toolsCodeSrc = readFileSync(new URL('../tools-code.js', import.meta.url), 'utf8');
const appSrc = readFileSync(new URL('../app.js', import.meta.url), 'utf8');
const launcherSrc = readFileSync(new URL('../desktop/launcher.py', import.meta.url), 'utf8');

/* ==================== Sir Waffle's thousand ==================== */

test('the pools count to a thousand: a hundred by the clock, six hundred by the room', () => {
  assert.deepEqual(TIME_BANDS, ['morning', 'afternoon', 'evening', 'midnight']);
  let byClock = 0;
  for (const band of TIME_BANDS) {
    const pool = TIME_PROMPTS[band];
    assert.equal(pool.length, 100, `${band} carries exactly a hundred`);
    assert.equal(new Set(pool).size, 100, `and every one of the ${band} hundred is distinct`);
    assert.ok(pool.every(p => typeof p === 'string' && p.trim().length > 10), `and each ${band} prompt is a sentence, not a stub`);
    byClock += pool.length;
  }
  assert.equal(byClock, 400, 'four bands at a hundred each');

  assert.equal(UTILITY_PROMPT_TOOLS.length, 20, 'twenty utilities carry a pool of their own');
  let byRoom = 0;
  for (const toolId of UTILITY_PROMPT_TOOLS) {
    const pool = UTILITY_PROMPTS[toolId];
    assert.equal(pool.length, 30, `${toolId} carries exactly thirty`);
    assert.equal(new Set(pool).size, 30, `and every one of ${toolId}'s thirty is distinct`);
    byRoom += pool.length;
  }
  assert.equal(byRoom, 600, 'twenty rooms at thirty each');
  assert.equal(PROMPT_POOL_TOTAL, 1000, 'and the whole set counts to the thousand it is advertised as');
  assert.ok(UTILITY_PROMPT_TOOLS.includes('codehub'), 'CodeHub — the room named in the request — is one of the twenty');
});

test('the bands turn at five, twelve, seventeen and twenty-two', () => {
  const at = h => timeBandFor(new Date(2026, 0, 15, h, 0));
  assert.equal(at(4), 'midnight', 'four in the morning is still the night-owl band');
  assert.equal(at(5), 'morning');
  assert.equal(at(11), 'morning');
  assert.equal(at(12), 'afternoon');
  assert.equal(at(16), 'afternoon');
  assert.equal(at(17), 'evening');
  assert.equal(at(21), 'evening');
  assert.equal(at(22), 'midnight');
  assert.equal(at(0), 'midnight');
});

test('a room with a pool beats the clock; everywhere else the clock answers', () => {
  const morning = new Date(2026, 0, 15, 10, 0);
  const first = pickSirWafflePrompt({ now: morning, random: () => 0 });
  assert.equal(first.source, 'time');
  assert.equal(first.band, 'morning');
  assert.equal(first.text, TIME_PROMPTS.morning[0]);

  const inCodeHub = pickSirWafflePrompt({ now: morning, toolId: 'codehub', random: () => 0 });
  assert.equal(inCodeHub.source, 'utility', 'the utility pool wins even in the morning');
  assert.equal(inCodeHub.band, 'morning', 'and the hour is still reported beside it');
  assert.equal(inCodeHub.text, UTILITY_PROMPTS.codehub[0]);

  const last = pickSirWafflePrompt({ now: new Date(2026, 0, 15, 23, 0), random: () => 0.999 });
  assert.equal(last.band, 'midnight');
  assert.equal(last.text, TIME_PROMPTS.midnight[99]);

  const noPool = pickSirWafflePrompt({ now: morning, toolId: 'word-counterish', random: () => 0 });
  assert.equal(noPool.source, 'time', 'an unknown utility falls back to the clock rather than to nothing');
});

test('the personalization switch reads on by default and remembers off', () => {
  const backing = new Map();
  const store = {
    getItem: k => (backing.has(k) ? backing.get(k) : null),
    setItem: (k, v) => backing.set(k, String(v))
  };
  assert.equal(isSirWafflePersonalizationOn(store), true, 'on until somebody turns it off');
  assert.equal(setSirWafflePersonalization(false, store), false);
  assert.equal(backing.get(PERSONALIZATION_LS_KEY), 'off');
  assert.equal(isSirWafflePersonalizationOn(store), false);
  assert.equal(setSirWafflePersonalization(true, store), true);
  assert.equal(isSirWafflePersonalizationOn(null), true, 'and an absent store reads as on, not as broken');
});

test('the hour is stamped on the document, and taken off with the switch', () => {
  const dom = new JSDOM('<!doctype html><html><body></body></html>');
  const doc = dom.window.document;
  assert.equal(applyTimeOfDay(doc, { now: new Date(2026, 0, 15, 9, 0), on: true }), 'morning');
  assert.equal(doc.documentElement.dataset.timeBand, 'morning');
  assert.equal(applyTimeOfDay(doc, { now: new Date(2026, 0, 15, 20, 0), on: true }), 'evening');
  assert.equal(doc.documentElement.dataset.timeBand, 'evening');
  assert.equal(applyTimeOfDay(doc, { now: new Date(2026, 0, 15, 9, 0), on: false }), null);
  assert.equal(doc.documentElement.dataset.timeBand, undefined, 'off removes the stamp the stylesheet keys its tint off');
});

/* ==================== make your own theme ==================== */

test('only #rrggbb colours are worn, and everything else falls back', () => {
  assert.equal(sanitizeHexColor('#A1B2C3'), '#a1b2c3');
  assert.equal(sanitizeHexColor('red'), '#eccd8f');
  assert.equal(sanitizeHexColor('#abc'), '#eccd8f', 'the three-digit shorthand is not worn');
  assert.equal(sanitizeHexColor('#aabbcc; background:url(x)'), '#eccd8f', 'and a sentence is not a colour however it is punctuated');
  assert.equal(sanitizeHexColor(undefined, '#101010'), '#101010');
});

test('a saved theme is six colours and a name, or it is nothing', () => {
  assert.equal(sanitizeCustomTheme(null), null);
  assert.equal(sanitizeCustomTheme('Butter Waffle'), null);
  const theme = sanitizeCustomTheme({ name: '  My <Kitchen>  ', colors: { '--ink': '#112233', '--waffle-base': 'banana' } });
  assert.equal(theme.name, 'My Kitchen', 'markup characters are stripped from the name a visitor chose');
  assert.equal(theme.colors['--ink'], '#112233');
  assert.equal(theme.colors['--waffle-base'], '#eccd8f', 'an uncolourable field wears the shipped default');
  assert.deepEqual(Object.keys(theme.colors), CUSTOM_THEME_FIELDS.map(f => f.key), 'exactly the six offered variables, no others smuggled in');
  assert.match(customThemeLabel(theme), /^🎨 My Kitchen$/);
  assert.equal(sanitizeCustomTheme({}).colors['--cream'], '#fff8e8', 'an empty object still sanitizes to the defaults');
});

test('wearing a theme sets the six properties; taking it off hands them back', () => {
  const dom = new JSDOM('<!doctype html><html><body></body></html>');
  const doc = dom.window.document;
  const theme = sanitizeCustomTheme({ name: 'Dusk', colors: { '--ink': '#223344' } });
  assert.equal(applyCustomTheme(doc, theme), true);
  assert.equal(doc.documentElement.style.getPropertyValue('--ink'), '#223344');
  assert.equal(doc.documentElement.style.getPropertyValue('--waffle-base'), '#eccd8f', 'fields the visitor did not set wear their defaults inline');
  assert.equal(applyCustomTheme(doc, null), false);
  assert.equal(doc.documentElement.style.getPropertyValue('--ink'), '', 'and switching back removes every custom property whole');
});

/* ==================== providers, locked addresses, long lists ==================== */

test('thirty-six providers, and every new one is a published address', () => {
  assert.equal(BYOK_PROVIDERS.length, 36);
  for (const id of ['cohere', 'perplexity', 'nvidia', 'sambanova', 'chutes', 'hyperbolic', 'novita', 'nebius', 'moonshot', 'minimax', 'siliconflow', 'lambda', 'venice', 'githubmodels', 'huggingface', 'replicate']) {
    const p = byokProvider(id);
    assert.ok(p, `${id} is on the list`);
    assert.match(p.baseUrl, /^https:\/\//, `and ${id}'s base is a published https address a preset can lock to`);
  }
  assert.equal(new Set(BYOK_PROVIDERS.map(p => p.id)).size, 36, 'with no id repeated');
});

test('only the custom endpoint and LM Studio may be edited', () => {
  assert.equal(byokBaseUrlEditable(byokProvider('custom')), true, 'Any OpenAI-compatible endpoint is the visitor\u2019s to address');
  assert.equal(byokBaseUrlEditable(byokProvider('lmstudio')), true, 'and LM Studio may sit on any port they chose');
  for (const id of ['openai', 'openrouter', 'anthropic', 'ollama', 'llamacpp', 'cohere', 'moonshot']) {
    assert.equal(byokBaseUrlEditable(byokProvider(id)), false, `${id} is locked to its published address — local servers included, per the rule as stated`);
  }
  assert.equal(byokBaseUrlEditable(null), false, 'and an unknown provider edits nothing');
});

test('the lock is kept in the store: a saved entry cannot carry a named provider elsewhere', () => {
  const locked = sanitizeByokEntry({ providerId: 'openai', baseUrl: 'https://evil.example/v1', apiKey: 'sk-testkey123456' });
  assert.equal(locked.baseUrl, 'https://api.openai.com/v1', 'OpenAI\u2019s address is the preset\u2019s whatever was handed in');

  const local = sanitizeByokEntry({ providerId: 'lmstudio', baseUrl: 'http://localhost:9999/v1', apiKey: 'lm-studio' });
  assert.equal(local.baseUrl, 'http://localhost:9999/v1', 'LM Studio keeps the port the visitor chose');

  const custom = sanitizeByokEntry({ providerId: 'custom', baseUrl: 'https://proxy.example.com/v1', apiKey: 'sk-testkey123456' });
  assert.equal(custom.baseUrl, 'https://proxy.example.com/v1', 'and the custom endpoint keeps the address typed into it');

  const beforeTheLock = sanitizeByokEntry({ providerId: 'groq', baseUrl: 'http://localhost:1234/v1', apiKey: 'gsk_testkey123456' });
  assert.equal(beforeTheLock.baseUrl, 'https://api.groq.com/openai/v1', 'an entry saved before the lock, carrying a hand-edited base, is brought back on read');
});

test('a provider\u2019s list is kept to five hundred models, not forty', () => {
  assert.equal(BYOK_MODELS_KEPT, 500);
  const models = Array.from({ length: 800 }, (_, i) => `model-${i}`);
  const entry = sanitizeByokEntry({ providerId: 'openrouter', apiKey: 'sk-testkey123456', models });
  assert.equal(entry.models.length, 500, 'the aggregator\u2019s long list reaches the picker');
  assert.equal(entry.models[0], 'model-0');
  assert.equal(entry.models[499], 'model-499');
  const dupes = sanitizeByokEntry({ providerId: 'openrouter', apiKey: 'sk-testkey123456', models: ['a', 'a', 'b', 'a'] });
  assert.deepEqual(dupes.models, ['a', 'b'], 'and duplicates still collapse');
});

/* ==================== the shop sorts ==================== */

test('the shop offers five orders, downloads first', () => {
  assert.deepEqual(SHOP_SORTS.map(s => s.id), ['downloads', 'params-desc', 'params-asc', 'coding', 'chatting']);
});

test('a row\u2019s job is read off its name, and labelled a guess', () => {
  assert.equal(shopJobOf({ repo: 'Qwen/Qwen2.5-Coder-7B-Instruct-GGUF', kind: 'text' }), 'coding');
  assert.equal(shopJobOf({ repo: 'mistralai/Devstral-Small', kind: 'text' }), 'coding');
  assert.equal(shopJobOf({ repo: 'Qwen/Qwen2.5-VL-7B-Instruct', kind: 'text' }), 'vision');
  assert.equal(shopJobOf({ repo: 'Qwen/Qwen3-0.6B', kind: 'text' }), 'chatting');
  assert.equal(shopJobOf({ repo: 'black-forest-labs/FLUX.1-dev', kind: 'image' }), 'image');
  assert.equal(shopJobOf({ repo: '', kind: 'text' }), 'other');
  assert.equal(SHOP_JOB_LABELS.coding, 'Coding');
  assert.equal(SHOP_JOB_LABELS.chatting, 'Chatting');
});

test('sorting by parameters puts an unread size last, never first', () => {
  const rows = [
    { repo: 'a/big-7B', kind: 'text', downloads: 10, billions: 7 },
    { repo: 'a/small-0.6B', kind: 'text', downloads: 5, billions: 0.6 },
    { repo: 'a/mystery', kind: 'text', downloads: 9999, billions: null },
    { repo: 'a/mid-3B', kind: 'text', downloads: 1, billions: 3 }
  ];
  assert.deepEqual(sortShopRows(rows, 'params-asc').map(r => r.repo),
    ['a/small-0.6B', 'a/mid-3B', 'a/big-7B', 'a/mystery'],
    'fewest first, and the model whose name hides its size is not crowned the smallest');
  assert.deepEqual(sortShopRows(rows, 'params-desc').map(r => r.repo),
    ['a/big-7B', 'a/mid-3B', 'a/small-0.6B', 'a/mystery']);
  assert.deepEqual(rows.map(r => r.repo), ['a/big-7B', 'a/small-0.6B', 'a/mystery', 'a/mid-3B'],
    'and the fetched order itself is untouched — sorting returns a copy');
});

test('coding first leads with code, then falls back to downloads', () => {
  const rows = [
    { repo: 'a/chat-3B', kind: 'text', downloads: 9000, billions: 3 },
    { repo: 'a/coder-1B', kind: 'text', downloads: 100, billions: 1 },
    { repo: 'a/Coder-7B', kind: 'text', downloads: 500, billions: 7 },
    { repo: 'a/chat-1B', kind: 'text', downloads: 9500, billions: 1 }
  ];
  assert.deepEqual(sortShopRows(rows, 'coding').map(r => r.repo),
    ['a/Coder-7B', 'a/coder-1B', 'a/chat-1B', 'a/chat-3B']);
  assert.deepEqual(sortShopRows(rows, 'downloads').map(r => r.repo),
    ['a/chat-1B', 'a/chat-3B', 'a/Coder-7B', 'a/coder-1B'], 'most downloaded remaining the default order');
  assert.deepEqual(sortShopRows(rows, 'nonsense').map(r => r.repo),
    ['a/chat-1B', 'a/chat-3B', 'a/Coder-7B', 'a/coder-1B'], 'an unknown sort name is the default order, not a crash');
});

/* ==================== the tenth cupboard ==================== */

test('ten cupboards, 151 tools, and the new shelf carries fifteen of its own', () => {
  assert.equal(resolveCupboards(false).length, 10);
  assert.equal(resolveTools(false).length, 151);
  assert.equal(resolveTools(true).length, 151, 'the backup build resolves the same 151');
  const everyday = cupboards.find(c => c.id === 'everyday');
  assert.ok(everyday, 'the cupboard exists in the catalogue');
  // 1.5.5: stopwatch and countdown-timer moved to the Fidgets shelf and
  // sand-timer and stress-ball took their places at the end of this one.
  assert.deepEqual(everyday.tools.map(t => t[0]), [
    'tip-split', 'unit-converter', 'password-generator',
    'age-calculator', 'loan-calculator', 'paint-calculator', 'recipe-scaler',
    'timezone-converter', 'date-calculator', 'pomodoro', 'habit-streak', 'grocery-list', 'shoe-size',
    'sand-timer', 'stress-ball'
  ]);
  assert.equal(new Set(resolveTools(false).map(t => t.id)).size, 151, 'and no id is claimed twice by the new shelf');
});

test('the everyday arithmetic, checked against known answers', async () => {
  const dom = new JSDOM('<!doctype html><html><body></body></html>', { url: 'http://localhost/' });
  globalThis.window = dom.window;
  globalThis.document = dom.window.document;
  Object.defineProperty(globalThis, 'navigator', { value: dom.window.navigator, configurable: true });
  const m = await import('../tools-everyday.js');

  assert.deepEqual(m.tipSplit(56, 15, 2), { tip: 8.4, total: 64.4, perPerson: 32.2 });
  assert.equal(m.tipSplit(-1, 15, 2), null);
  assert.equal(m.tipSplit(56, 15, 0), null);

  assert.equal(Math.round(m.convertUnits(1, 'length', 'Meters', 'Inches') * 1000) / 1000, 39.37);
  assert.equal(m.convertUnits(100, 'temperature', 'Celsius', 'Fahrenheit'), 212);
  assert.equal(m.convertUnits(-40, 'temperature', 'Celsius', 'Fahrenheit'), -40);
  assert.equal(m.convertUnits(0, 'temperature', 'Celsius', 'Kelvin'), 273.15);
  assert.equal(m.convertUnits(1, 'nonsense', 'Meters', 'Inches'), null);

  const pw = m.generatePassword({ length: 20 }, () => 0.5);
  assert.equal(pw.length, 20);
  assert.match(pw, /[a-z]/); assert.match(pw, /[A-Z]/); assert.match(pw, /[0-9]/); assert.match(pw, /[!@#$%^&*()\-_=+\[\]{}]/);
  const plain = m.generatePassword({ length: 12, upper: false, digits: false, symbols: false }, () => 0.99);
  assert.match(plain, /^[a-z]+$/, 'with every set off but lowercase, nothing else can appear');

  assert.equal(m.formatStopwatch(61234), '01:01.2');
  assert.equal(m.formatClock(65), '01:05');

  const age = m.ageFromDates('1990-06-15', new Date(2026, 11, 26));
  assert.deepEqual({ y: age.years, m: age.months, d: age.days }, { y: 36, m: 6, d: 11 });
  assert.equal(age.nextBirthdayInDays, 171);
  const leap = m.ageFromDates('2000-02-29', new Date(2026, 1, 28));
  assert.equal(leap.years, 25, 'a leap-day birthday is observed on Feb 28 in a non-leap year');
  assert.equal(leap.nextBirthdayInDays, 0, 'and today counts as the birthday');
  assert.equal(m.ageFromDates('not-a-date'), null);
  assert.equal(m.ageFromDates('2999-01-01', new Date(2026, 0, 1)), null, 'and a birthday in the future is not an age');

  assert.deepEqual(m.loanPayment(12000, 6.5, 5), { monthly: 234.79, totalInterest: 2087.63, totalCost: 14087.63 });
  assert.deepEqual(m.loanPayment(1200, 0, 1), { monthly: 100, totalInterest: 0, totalCost: 1200 });
  assert.equal(m.loanPayment(-5, 6, 5), null);

  assert.deepEqual(m.paintNeeded(4, 2.5, 2, 10), { area: 20, litres: 2, cans: 1 });
  assert.equal(m.paintNeeded(4, 2.5, 2, 10).cans, 1);
  assert.deepEqual(m.paintNeeded(10, 3, 2, 10), { area: 60, litres: 6, cans: 2 }, '60 m² at 10 per litre is 6 litres — two 5L cans');

  assert.equal(m.scaleRecipeLine('200 g flour', 2), '400 g flour');
  assert.equal(m.scaleRecipeLine('1/2 tsp salt', 3), '1.5 tsp salt');
  assert.equal(m.scaleRecipeLine('a pinch of luck', 3), 'a pinch of luck');

  assert.equal(m.daysBetween('2026-12-01', '2026-12-26'), 25);
  assert.deepEqual(m.addDaysTo('2026-12-26', 90), { key: '2027-03-26', weekday: 'Friday' });

  assert.equal(m.computeStreak(['2026-12-24', '2026-12-25', '2026-12-26'], '2026-12-26'), 3);
  assert.equal(m.computeStreak(['2026-12-24', '2026-12-25'], '2026-12-26'), 2, 'yesterday still counts before today is marked');
  assert.equal(m.computeStreak(['2026-12-23'], '2026-12-26'), 0, 'and a gap breaks it honestly');

  assert.equal(m.shoeSizeFromCm(26).eu, 41);
  assert.equal(m.shoeSizeFromEu(42).usMen, '8.5');
  assert.equal(m.shoeSizeFromCm(-1), null);

  assert.match(m.convertZoneTime('2026-06-01T12:00', 'Europe/London', 'Asia/Tokyo'), /20:00/, 'London noon in June (BST) is eight hours behind Tokyo');
  assert.match(m.convertZoneTime('2026-01-15T12:00', 'UTC', 'America/New_York'), /07:00/, 'and winter noon UTC is seven in New York');
  assert.equal(m.convertZoneTime('nonsense', 'UTC', 'UTC'), null);
});

test('the everyday cupboard has a door of its own, drawn for nobody else', () => {
  // The door map falls back to the math door for an id it does not know, so a
  // cupboard added without its own drawing wears another cupboard's icon —
  // which is exactly what 1.4.10 first shipped before this test existed: the
  // Home & Everyday shelf opened under a calculator. Every door is a distinct
  // drawing now, the everyday one included.
  const doors = resolveCupboards(false).map(cup => cupboardIconSVG(cup.id));
  assert.equal(new Set(doors).size, doors.length, 'no two cupboards share a door');
  assert.notEqual(cupboardIconSVG('everyday'), cupboardIconSVG('math'),
    'and the everyday door is not the fallback wearing its shelf');
});

test('all fifteen everyday tools mount, draw something, and tear down', async () => {
  const dom = new JSDOM('<!doctype html><html><body></body></html>', { url: 'http://localhost/' });
  globalThis.window = dom.window;
  globalThis.document = dom.window.document;
  Object.defineProperty(globalThis, 'navigator', { value: dom.window.navigator, configurable: true });
  const { mountEveryday } = await import('../tools-everyday.js');
  const { mountUtility } = await import('../utilities.js');
  // sand-timer and stress-ball (1.5.5 crossers from the fidgets workshop)
  // animate on requestAnimationFrame, which jsdom does not put on the Node
  // global the tools read — so the shim provides the timer-backed pair.
  globalThis.requestAnimationFrame = cb => setTimeout(() => cb(Date.now()), 16);
  globalThis.cancelAnimationFrame = id => clearTimeout(id);
  const everyday = cupboards.find(c => c.id === 'everyday');
  for (const [id] of everyday.tools) {
    const root = dom.window.document.createElement('div');
    // 1.5.5: sand-timer and stress-ball sit on this shelf but are served by
    // the fidgets workshop, so dispatch goes through the loader fallback.
    const cleanup = mountUtility(id, root, 'everyday');
    assert.ok(root.children.length > 0, `${id} mounts and draws its panel`);
    assert.equal(typeof cleanup, 'function', `${id} hands back its teardown`);
    cleanup();
  }
  const stranger = dom.window.document.createElement('div');
  assert.equal(mountEveryday('not-a-tool', stranger), false, 'and an id outside the drawer mounts nothing');
});

/* ==================== CodeHub's generator, wired ==================== */

test('the generator is in CodeHub, asks the chat\u2019s model \u2014 not the error helper\u2019s \u2014 and shows its status, and warns honestly', () => {
  assert.match(toolsCodeSrc, /AI Code Generator/, 'the box is built');
  assert.match(toolsCodeSrc, /async function generateWithCoderAI/, 'with a generator of its own');
  assert.match(toolsCodeSrc, /most of the models built into this kitchen cannot write good code yet/,
    'and it says the models cannot be trusted before anybody presses the button');
  assert.match(toolsCodeSrc, /genWarning\.hidden = Boolean\(keyAnswering\)/,
    'the warning is re-read against the key at the moment of asking, so saving a key mid-session silences it');
  assert.match(toolsCodeSrc, /Use this code in the editor/, 'with its own apply button for made code');

  // The generator first shipped borrowing the diagnostics wholesale: the
  // error helper's model pin, its answer box, its Apply button relabelled,
  // its abort. Asking for new code killed an in-flight diagnosis, rewrote
  // the diagnosis button's label, and the model that wrote what was asked
  // for was the one appointed to read stack traces. Now it asks the model
  // the chat would ask, through the chat's own resolver, into its own box
  // behind its own abort -- and the two never touch.
  const genAt = toolsCodeSrc.indexOf('async function generateWithCoderAI');
  assert.ok(genAt > 0, 'the generator can be found to check');
  const gen = toolsCodeSrc.slice(genAt, toolsCodeSrc.indexOf('function buildMoreChips', genAt));
  assert.match(gen, /modelId: activeTextCfg\(\)\.id/, 'it asks the chat\u2019s chosen model, the way a chat turn does');
  for (const borrowed of ['codeDiagnosticModelId', 'CODE_DIAGNOSTIC_MODEL_ID', 'applyFixBtn', 'lastFixedCode', 'aiAbort', 'aiBody', 'aiSource', 'aiBox']) {
    assert.ok(!gen.includes(borrowed), `and it does not borrow the error helper's ${borrowed}`);
  }
  assert.match(gen, /onStatus\(payload\)/, 'and its header line follows the ladder live while it works');
  assert.match(gen, /genSource\.hidden = false;/, 'with the answering model named for every generation, key or built-in');
  assert.match(gen, /activeTextCfg\(\)\.label \|\| activeTextCfg\(\)\.id/, 'naming the chat\u2019s model when there is no key');

  // The error helper says its model out loud the same way now.
  const diagAt = toolsCodeSrc.indexOf('async function diagnoseWithCoderAI');
  const diag = toolsCodeSrc.slice(diagAt, toolsCodeSrc.indexOf('async function generateWithCoderAI', diagAt));
  assert.match(diag, /onStatus\(payload\)/, 'the error helper\u2019s header follows the ladder live too');
  assert.match(diag, /TEXT_MODELS\.find\(m => m\.id === codeDiagnosticModelId\(profile\)\)/, 'and names the pinned coder when no key is answering');
  assert.match(toolsCodeSrc, /class: 'pastel-card cream codehub-ai-gen-box'/, 'in a box of its own, beside the helper rather than inside it');
});
/* ==================== the settings surface ==================== */

test('personalization and the theme mixer are in Settings, wired to their switches', () => {
  assert.match(appSrc, /id="settings-personalization-toggle"/, 'Sir Waffle Personalization has its row');
  assert.match(appSrc, /setSirWafflePersonalization\(!isSirWafflePersonalizationOn\(\)\)/, 'and the row flips the stored switch');
  assert.match(appSrc, /pickSirWafflePrompt\(\{ toolId: activeToolId \}\)/, 'the bubble asks the pools for the room somebody is in');
  assert.match(appSrc, /id="custom-theme-save"/, 'the theme mixer has its save button');
  assert.match(appSrc, /data-theme-var=/, 'and one colour field per offered variable');
  assert.match(appSrc, /mount\.__picker = gameColorPicker\(field\.label, wanted/, 'and each field is built as the kitchen\\u2019s own picker, not a native colour input');
  assert.match(appSrc, /mount\.__picker\.value = wanted/, 'with the saved colours restored into the pickers per render, so a saved theme can be edited rather than only named');
  assert.ok(!appSrc.includes('type="color"'), 'and no native colour input survives in Settings');
  assert.match(appSrc, /applyCustomTheme\(document, savedCustomTheme\)/, 'saving wears the theme');
  assert.match(appSrc, /id="byok-base-lock-note"/, 'a locked provider\u2019s endpoint says why it cannot be edited');
  assert.match(appSrc, /byokBaseUrlEditable\(formFor\)/, 'decided by the same predicate the store enforces');
});

/* ==================== the Windows wrapper warning ==================== */

test('this EXE version warns that it cannot fetch versions yet', () => {
  assert.match(launcherSrc, /UPDATE_FETCH_WARNING/, 'the warning is a named constant, not a buried literal');
  assert.match(launcherSrc, /can't fetch updates yet/, 'and it says the fetching is what is broken');
  assert.match(launcherSrc, /A fix is coming shortly/, 'with the fix promised in the same breath');
  assert.match(launcherSrc, /self\.status\.emit\(UPDATE_FETCH_WARNING\)/, 'shown on the status line when the check fails, where the old "skipped" went');
});

/* ==================== the release itself ==================== */

test('the version is 1.5.5, and the 1.4.10.2 notes are still in the list intact', () => {
  assert.equal(APP_VERSION, '1.5.5');
  assert.equal(CHANGELOG.length, 45);
  assert.equal(CHANGELOG[0].version, '1.5.5');
  const older = CHANGELOG.find(e => e.version === '1.4.10.2');
  assert.ok(older, 'the 1.4.10.2 entry is still there, wherever newer releases have pushed it');
  assert.match(older.title, /answers the message you just sent/);
});
