/**
 * Utility Studio — build a utility out of elements, and say what they do in
 * WaffleScript. ALPHA.
 *
 * This is the reason WaffleScript exists. A language with no editor is a specification,
 * and an editor with no language is a form; the studio is where the two meet, and it is
 * labelled ALPHA because that meeting has not happened in front of anybody yet.
 *
 * What alpha means here, and the warning says all of it: a project is stored in this
 * browser and nowhere else, the language may still change underneath a saved project, and
 * nothing is uploaded because there is nothing to upload to. The studio is in the backup
 * kitchen rather than the public one for the same reason — it is a thing to try, not a
 * thing to rely on.
 *
 * The shape of it:
 *
 *   A sidebar of five sections. Elements (●) is the palette of twenty. Mode (👁) is how
 *   the canvas responds to a click, and there are five: Drag, WaffleScript, Inspect,
 *   Preview and Erase. Stage (▦) is the background and the size of the canvas. Words (✦)
 *   is the language, read out of the engine rather than retyped here. Project (▤) is new,
 *   save, export and import.
 *
 *   A canvas in the middle, with the background you set on it, and elements absolutely
 *   positioned on top.
 *
 *   A panel on the right that is whatever the current mode needs: the script editor, the
 *   inspector, or nothing.
 *
 * Mode is a property of the canvas rather than of an element, which is the part worth
 * being deliberate about. One click does one thing, and what it does is written on the
 * sidebar and in the status strip, because a canvas where clicking sometimes moves a
 * thing and sometimes edits it is a canvas nobody trusts.
 *
 * Preview mode runs the real interpreter from `waffle-script.js` against the real
 * elements. It is not a simulation of the language and it does not have its own idea of
 * what a line means: the same parser that the language's tests drive is the one that
 * reports your errors, and the same runtime that fires a trigger in a test is the one that
 * fires it when you press the button you built.
 */
import { gEl, gameBtn, gameField, gameTabs, gameColorPicker, gameFilePill } from './ui-kit.js';
import { triggerFileDownload } from './file-tools-client.js';
import {
  STUDIO_ELEMENT_TYPES, STUDIO_TYPE_COUNT, elementType, elementsByGroup, elementStartValue,
  defaultProps, canDisplay, propOf
} from './utility-studio-elements.js';
import {
  askSirWaffle as askKitchenAi, AI_MODELS
} from './utility-studio-ai.js';
import {
  parseWaffleScript, createWaffleRuntime, WFS_TRIGGERS, WFS_PREDICATES, WFS_FUNCTIONS,
} from './waffle-script.js';

export const STUDIO_TOOL_ID = 'utility-studio';
export const STUDIO_STORAGE_KEY = 'waffle-utility-studio-v1';
export const PROJECT_VERSION = 1;
export const PROJECT_EXT = '.ustudio.json';

/** The five things a click on the canvas can mean. */
export const STUDIO_MODES = [
  { id: 'drag', name: 'Drag', glyph: '✥', says: 'Click and drag to move. The corner handle resizes.' },
  { id: 'script', name: 'WaffleScript', glyph: '✎', says: 'Click an element to write what it does.' },
  { id: 'inspect', name: 'Inspect', glyph: '⚙', says: 'Click an element to change its properties.' },
  { id: 'preview', name: 'Preview', glyph: '▶', says: 'The utility runs. Nothing can be moved while it does.' },
  { id: 'erase', name: 'Erase', glyph: '✕', says: 'Click an element to delete it. There is no undo.' }
];

/** The backgrounds a canvas can have. */
export const STUDIO_BACKGROUNDS = ['Solid', 'Gradient', 'Grid', 'Checker'];

export const DEFAULT_STAGE = { width: 640, height: 420 };

/**
 * What one element on the canvas is.
 *
 * `script` is text and nothing else: the studio does not keep a parsed copy, a list of
 * handlers or any other derived shape alongside it, because two representations of one
 * thing is how an editor comes to disagree with itself. It is parsed when it is run and
 * when it is checked, and the parse is thrown away.
 */
export function newElement(type, x = 24, y = 24, z = 1) {
  const spec = elementType(type);
  if (!spec) return null;
  const [w, h] = spec.size;
  return {
    id: `el-${Math.random().toString(36).slice(2, 8)}${Date.now().toString(36).slice(-3)}`,
    type,
    x, y, w, h, z,
    props: defaultProps(type),
    script: ''
  };
}

export function newProject(name = 'Untitled utility') {
  return {
    version: PROJECT_VERSION,
    name,
    stage: { ...DEFAULT_STAGE },
    background: { kind: 'Solid', colour: '#fff8e8', second: '#f7c46c', grid: true, snap: 8 },
    elements: []
  };
}

/** One element of an example, placed and scripted in one go. */
function exampleElement(type, x, y, props, script, z = 1) {
  const el = newElement(type, x, y, z);
  if (props) Object.assign(el.props, props);
  el.script = script || '';
  return el;
}

/**
 * Three utilities that work, so a blank canvas is never the first thing anybody meets.
 *
 * They are projects and not pictures of projects: each one is built out of the same
 * element table and the same language the person using it will be writing, so opening
 * one and pressing Preview does something, and reading its scripts teaches the idiom
 * rather than describing it. Each is also a test — an example that stopped parsing
 * would be a lie told in the friendliest place in the tool.
 *
 * What each one is for:
 *
 *   Addition Calculator — the smallest thing that reads one element and writes to
 *   another. Two inputs, a function, and a box the result is routed to.
 *
 *   Name Greeter — the same wire with words instead of numbers, and the one that shows
 *   a limit honestly: WaffleScript has no literal strings, so the words "Hello, " have
 *   to live in an element that holds them. Rather than hide that, the example is built
 *   out of it and the note says so.
 *
 *   Ask Sir Waffle — a button that asks the kitchen's own on-device model and shows the
 *   answer. The prompt is the one the language was asked to support, word for word.
 */
export const STUDIO_EXAMPLES = [
  {
    id: 'addition-calculator',
    name: 'Addition Calculator',
    says: 'Two number boxes, a button, and a box that shows the sum. The shortest wire from one element to another.',
    build() {
      const p = newProject('Addition Calculator');
      p.elements = [
        exampleElement('number-input', 24, 24, { label: 'First number' },
          'SaveAs First\nOnUserInput - SaveAs First'),
        exampleElement('number-input', 24, 106, { label: 'Second number' },
          'SaveAs Second\nOnUserInput - SaveAs Second'),
        exampleElement('button', 24, 190, { label: 'Add them' },
          'OnButtonClick - DoFunction - First_Second - Function.Add\nDisplayResult - Sum'),
        exampleElement('box', 24, 262, { text: '' }, 'NameElementAs Sum')
      ];
      return p;
    }
  },
  {
    id: 'name-greeter',
    name: 'Name Greeter',
    says: 'A typed name joined to a greeting and shown somewhere else. The box at the top is where the words "Hello, " live, because the language has no literal strings — only values an element holds.',
    build() {
      const p = newProject('Name Greeter');
      p.elements = [
        exampleElement('box', 24, 24, { text: 'Hello, ' }, 'SaveAs Greeting'),
        exampleElement('text-input', 24, 140, { label: 'Your name', placeholder: 'Type it here' },
          'SaveAs Who\nOnUserInput - SaveAs Who'),
        exampleElement('button', 24, 224, { label: 'Greet me' },
          'OnButtonClick - DoFunction - Greeting_Who - Function.Concat\nDisplayResult - Said'),
        exampleElement('box', 24, 296, { text: '' }, 'NameElementAs Said')
      ];
      return p;
    }
  },
  {
    id: 'ask-sir-waffle',
    name: 'Ask Sir Waffle',
    says: 'A button that asks the kitchen\u2019s own model, running in this tab, and shows the answer. Change the words after Response_ to ask something else.',
    build() {
      const p = newProject('Ask Sir Waffle');
      p.elements = [
        exampleElement('button', 24, 24, { label: 'Ask Sir Waffle' },
          'OnButtonClick - SirWaffle - Response_Hello! How are you? - Model: Current\nDisplayResult - Answer'),
        exampleElement('box', 24, 94, { text: '' }, 'NameElementAs Answer'),
        exampleElement('note', 24, 210, {
          text: 'The answer is written by a model running in this browser tab. Nothing is uploaded, and there is no way to point this at an API key.'
        }, '')
      ];
      return p;
    }
  }
];

/** What goes into a file and into storage. No derived fields, so nothing can go stale. */
export function serializeProject(project) {
  return JSON.stringify({
    version: PROJECT_VERSION,
    name: String(project.name || 'Untitled utility'),
    stage: { width: Number(project.stage.width) || DEFAULT_STAGE.width, height: Number(project.stage.height) || DEFAULT_STAGE.height },
    background: { ...project.background },
    elements: project.elements.map(e => ({
      id: e.id, type: e.type, x: e.x, y: e.y, w: e.w, h: e.h, z: e.z,
      props: { ...e.props }, script: String(e.script || '')
    }))
  }, null, 2);
}

/**
 * Reads a project back, refusing anything that is not one.
 *
 * Every refusal says what is wrong in words, because a file somebody saved three weeks
 * ago and cannot open is only useful if it says why. An element of a type that no longer
 * exists is dropped with a note rather than failing the whole file: losing one element of
 * a utility is bad and losing the utility is worse.
 */
export function parseProject(text) {
  let data;
  try { data = JSON.parse(String(text)); } catch { return { ok: false, message: 'That file is not JSON.' }; }
  if (!data || typeof data !== 'object' || Array.isArray(data)) return { ok: false, message: 'That JSON is not a project.' };
  if (data.version === undefined) return { ok: false, message: 'That file has no version in it, so it is not a studio project.' };
  if (Number(data.version) > PROJECT_VERSION) {
    return { ok: false, message: `That project is version ${data.version} and this studio reads up to ${PROJECT_VERSION}. It was saved by something newer.` };
  }
  if (!Array.isArray(data.elements)) return { ok: false, message: 'That project has no elements in it.' };

  const project = newProject(typeof data.name === 'string' && data.name ? data.name : 'Untitled utility');
  if (data.stage && Number.isFinite(Number(data.stage.width))) project.stage.width = Math.max(120, Math.min(4000, Number(data.stage.width)));
  if (data.stage && Number.isFinite(Number(data.stage.height))) project.stage.height = Math.max(120, Math.min(4000, Number(data.stage.height)));
  if (data.background && typeof data.background === 'object') {
    if (STUDIO_BACKGROUNDS.includes(data.background.kind)) project.background.kind = data.background.kind;
    for (const k of ['colour', 'second']) if (typeof data.background[k] === 'string') project.background[k] = data.background[k];
    project.background.grid = data.background.grid !== false;
    if (Number.isFinite(Number(data.background.snap))) project.background.snap = Math.max(1, Math.min(64, Number(data.background.snap)));
  }

  const dropped = [];
  const ids = new Set();
  for (const raw of data.elements) {
    if (!raw || typeof raw !== 'object') { dropped.push('something that was not an element'); continue; }
    if (!elementType(raw.type)) { dropped.push(String(raw.type || 'an element with no type')); continue; }
    const el = newElement(raw.type);
    el.id = typeof raw.id === 'string' && raw.id && !ids.has(raw.id) ? raw.id : `el-${Math.random().toString(36).slice(2, 9)}`;
    ids.add(el.id);
    for (const k of ['x', 'y', 'w', 'h', 'z']) if (Number.isFinite(Number(raw[k]))) el[k] = Number(raw[k]);
    if (raw.props && typeof raw.props === 'object') {
      for (const spec of elementType(raw.type).props) {
        if (raw.props[spec.k] !== undefined) el.props[spec.k] = raw.props[spec.k];
      }
    }
    el.script = typeof raw.script === 'string' ? raw.script : '';
    project.elements.push(el);
  }
  return { ok: true, project, dropped };
}

/** The element's name, from the `NameElementAs` line in its script — the only place a name lives. */
export function nameInScript(script) {
  const { lines } = parseWaffleScript(script || '', AI_PARSE);
  for (const line of lines) {
    for (const a of walkActions(line)) if (a.op === 'NameElementAs') return a.name;
  }
  return null;
}
const walkActions = line => [line, ...(line.attached || [])].flatMap(l => l.actions || []);

/** Every element in a project whose script does not parse, with the reasons. */
export function projectScriptProblems(project) {
  const out = [];
  for (const el of project.elements) {
    if (!String(el.script || '').trim()) continue;
    const { errors } = parseWaffleScript(el.script, AI_PARSE);
    if (errors.length) out.push({ id: el.id, type: el.type, errors });
  }
  return out;
}

const safeStorage = () => {
  try { return typeof localStorage !== 'undefined' && localStorage ? localStorage : null; } catch { return null; }
};

/** One line per keyword, written here because the engine has no prose in it to show. */
const WORD_NOTES = {
  OnButtonClick: 'Runs the rest of the line when this element is pressed.',
  OnUserInput: 'Runs the rest of the line when somebody changes what is in this element.',
  DisplayText: 'Shows the words after it on this element.',
  AskUserForInput: 'Asks for something and waits for the answer.',
  SaveInputAs: 'Saves the answer under a name.',
  SaveAs: 'Saves what is in this element under a name.',
  NameElementAs: 'Gives this element a name another element can address.',
  DoFunction: 'Works on the named values before it, with the function after it.',
  SaveFunctionAs: 'Saves a result under a name.',
  DisplayResult: 'Shows the last result on a named element. Alone on its line.',
  DisplayInput: 'Shows what was last typed. Alone on its line.',
  'Function.Recieve': 'Waits for a named value and shows it here when it arrives.',
  If: 'Runs the rest of the line only if the condition before the next dash holds.',
  SirWaffle: 'Asks Sir Waffle the question after it. The answer appears on this element.',
  'Response_': 'The question itself: everything after the underscore, spaces and punctuation included.',
  'Model:': 'Which model answers. Leave it out and the one Settings has chosen answers.',
  'Model: Current': 'Whichever model the kitchen is using now — decided when the button is pressed, not when the utility was built.'
};

/**
 * Which models a `Model:` part may name.
 *
 * Handed to the parser at every call site rather than left to the runtime, so a
 * misnamed model is a red line in the script editor before Preview is ever pressed.
 * The list is the kitchen's own, read out of it, so a model the kitchen gains or loses
 * is gained or lost here too — a second copy written down in this file would be a
 * second opinion about what exists, and the two would drift.
 */
const AI_PARSE = { aiModels: AI_MODELS };

export function mountUtilityStudio(id, root, deps = {}) {
  if (id !== STUDIO_TOOL_ID) return false;
  if (!root || typeof root.replaceChildren !== 'function') return false;
  // The one seam in the mount. Nothing in the kitchen passes it, so a real visitor gets
  // the kitchen's own on-device model and nothing else. It exists because two things
  // about asking a model cannot be tested any other way: that an answer arrives on the
  // element, and that closing the studio aborts a question still being answered. A test
  // that could only assert the second by reading this file's source would be asserting
  // that the words `cancelAi()` appear somewhere, which is not the same claim.
  const askAi = typeof deps.askSirWaffle === 'function' ? deps.askSirWaffle : askKitchenAi;

  /* --------------------------------------------------------------- the state */

  // Declared above the disposer rather than below it. `dispose` drains `trackers`
  // and drops `live`, and a MutationObserver is armed during the mount, so reading
  // them before they are initialised is a temporal-dead-zone throw waiting for a
  // callback that arrives at the wrong moment.
  let project = loadSaved() || newProject();
  let mode = 'drag';
  let selectedId = null;
  let panel = 'elements';
  let live = null;           // the running runtime, in preview mode only
  // A `SirWaffle` line starts a model, and a model can take a while. This is what
  // stops one that is still running when the preview ends or the tool is closed —
  // declared up here with the rest of the state for the same reason as `live`.
  let aiAbort = null;
  const nodes = new Map();   // element id -> its DOM wrapper on the canvas
  const trackers = [];       // intervals and subscriptions a running preview opened

  const cleanups = [];
  const track = fn => { if (typeof fn === 'function') cleanups.push(fn); };
  let disposed = false;
  const dispose = () => {
    if (disposed) return;
    disposed = true;
    // Both lists, because they hold different things and only one of them is
    // obvious. `cleanups` is what the studio opened; `trackers` is what a *running
    // preview* opened — a Timer's interval, a prompt still waiting for an answer —
    // and disposing the tool mid-preview without draining it leaves a timer ticking
    // behind a bench that no longer exists.
    for (const fn of trackers.splice(0)) { try { fn(); } catch { /* a cleanup that throws must not stop the others */ } }
    cancelAi();
    live = null;
    for (const fn of cleanups.splice(0)) { try { fn(); } catch { /* nor here */ } }
  };
  root.replaceChildren();
  root.addEventListener('tool-dispose', dispose);
  // The kitchen dispatches `tool-dispose` when it swaps a utility out, but a root can
  // also leave the document without one — and a Timer element holds a real interval,
  // so "the nodes are gone" has to be enough to stop it. This is the same belt the
  // rest of the cupboard's mounts wear.
  const observer = new MutationObserver(() => { if (!root.isConnected) dispose(); });
  observer.observe(root.ownerDocument.documentElement, { childList: true, subtree: true });
  cleanups.push(() => observer.disconnect());

  // Rotating a phone, or a desktop window being narrowed, changes the width the
  // stage has to fit into. Without this the scale is whatever it was when the tool
  // opened, and after a rotation the canvas is either cut off or floating in a gap.
  const onResize = () => fitStage();
  window.addEventListener('resize', onResize);
  cleanups.push(() => window.removeEventListener('resize', onResize));


  function loadSaved() {
    const raw = safeStorage()?.getItem(STUDIO_STORAGE_KEY);
    if (!raw) return null;
    const parsed = parseProject(raw);
    return parsed.ok ? parsed.project : null;
  }

  function save(silent = true) {
    const storage = safeStorage();
    if (!storage) return false;
    try { storage.setItem(STUDIO_STORAGE_KEY, serializeProject(project)); return true; }
    catch { if (!silent) say('This browser will not store the project, so it is only in memory.'); return false; }
  }

  const selected = () => project.elements.find(e => e.id === selectedId) || null;
  const ordered = () => [...project.elements].sort((a, b) => (a.z - b.z) || 0);

  /* ---------------------------------------------------------------- the shell */

  const wrap = gEl('section', { class: 'game-panel us-wrap' });
  const status = gEl('div', { class: 'us-status', role: 'status', 'aria-live': 'polite' });
  const sidebar = gEl('nav', { class: 'us-sidebar', 'aria-label': 'Studio sections' });
  const canvas = gEl('div', { class: 'us-canvas', tabindex: 0, 'aria-label': 'The utility being built' });
  // The stage is a fixed pixel canvas and a phone is narrower than it is wide, so
  // the stage is scaled to fit inside a wrapper that takes the *scaled* size in
  // layout. Scaling the stage alone would leave its unscaled box behind and the
  // canvas would still scroll sideways to reach elements that are on screen but
  // outside the box — unreachable, which is worse than small.
  const stageFit = gEl('div', { class: 'us-stage-fit' });
  const stage = gEl('div', { class: 'us-stage' });
  const sidePanel = gEl('section', { class: 'us-panel', 'aria-label': 'Studio panel' });
  stageFit.append(stage);
  canvas.append(stageFit);
  canvas.addEventListener('click', ev => {
    if (ev.target !== canvas && ev.target !== stage && ev.target !== stageFit) return;
    if (mode === 'preview' || !selectedId) return;
    selectedId = null;
    redrawCanvas();
    drawPanel();
  });
  canvas.addEventListener('keydown', ev => {
    // Delete removes the selected element in any mode but preview, where nothing is
    // editable at all.
    if (ev.key !== 'Delete' && ev.key !== 'Backspace') return;
    if (mode === 'preview' || !selectedId) return;
    ev.preventDefault();
    const el = selected();
    project.elements = project.elements.filter(x => x.id !== el.id);
    selectedId = null;
    save(); redrawCanvas(); drawPanel();
    say(`${elementType(el.type).name} deleted. There is no undo.`);
  });
  wrap.append(
    gEl('header', { class: 'us-head' },
      gEl('h2', { class: 'us-title' }, 'Utility Studio'),
      gEl('span', { class: 'us-alpha' }, 'ALPHA'),
      status
    ),
    gEl('div', { class: 'us-body' }, sidebar, canvas, sidePanel)
  );
  root.append(wrap);

  function say(text) { status.textContent = text; }

  /* ------------------------------------------------------------- the warning */

  /**
   * The alpha warning, shown before anything else.
   *
   * It is not a tooltip and it is not dismissible by clicking somewhere else, because the
   * thing it warns about is that this can lose your work. Every open shows it.
   */
  function showGate(onOpen) {
    wrap.dataset.state = 'gated';
    canvas.hidden = true; sidebar.hidden = true; sidePanel.hidden = true;
    const gate = gEl('div', { class: 'us-gate game-panel', role: 'alertdialog', 'aria-label': 'Utility Studio is in alpha' },
      gEl('h3', {}, 'This is alpha, and that means something here'),
      gEl('ul', { class: 'us-gate-list' },
        gEl('li', {}, 'Your project is stored in this browser and nowhere else. Clearing the site\'s data clears it.'),
        gEl('li', {}, 'WaffleScript may still change, and a project saved today may need editing to open tomorrow.'),
        gEl('li', {}, 'Nothing is uploaded, because there is nothing to upload to. There are no accounts here and no cloud copy.'),
        gEl('li', {}, `There are ${STUDIO_TYPE_COUNT} elements and the language has ${WFS_TRIGGERS.length} triggers, ${WFS_PREDICATES.length} predicates and ${Object.keys(WFS_FUNCTIONS).length} functions. All of them are listed under Words.`),
        gEl('li', {}, 'Erase has no undo.')
      ),
      gEl('p', { class: 'us-fine' }, 'It is in the backup kitchen rather than the public one for the same reason: it is a thing to try.'),
      gEl('div', { class: 'us-row' },
        gameBtn('Open it anyway', 'primary', () => { gate.remove(); wrap.dataset.state = 'open'; canvas.hidden = false; sidebar.hidden = false; sidePanel.hidden = false; onOpen(); }),
        gameBtn('Go back', '', () => { dispose(); root.replaceChildren(gEl('p', { class: 'us-fine' }, 'Utility Studio was not opened.')); })
      )
    );
    wrap.append(gate);
  }

  /* --------------------------------------------------------------- the canvas */

  /**
   * How far the stage is currently scaled down to fit, 1 when it fits already.
   *
   * Dragging has to divide by this. A finger that moves 40 screen pixels on a
   * stage drawn at half size has moved 80 canvas pixels, and without the division
   * an element creeps at half the speed of the finger that is dragging it — which
   * on a phone reads as the element not really being held.
   */
  let stageScale = 1;

  /** Shrink the stage to the width it has, never below a floor, never above 1. */
  function fitStage() {
    const w = Number(project.stage.width) || DEFAULT_STAGE.width;
    const h = Number(project.stage.height) || DEFAULT_STAGE.height;
    // clientWidth is 0 in a document that has not been laid out, which includes
    // every jsdom run: there the answer is "do not scale", and the canvas keeps
    // the size it was given.
    const avail = (canvas.clientWidth || 0) - 24;
    const s = avail > 40 && w > avail ? Math.max(0.3, avail / w) : 1;
    stageScale = s;
    stageFit.style.width = `${Math.round(w * s)}px`;
    stageFit.style.height = `${Math.round(h * s)}px`;
    stage.style.transform = s === 1 ? '' : `scale(${s})`;
    // The resize handle is a corner badge, and at half scale a 15px badge is 7px
    // on screen — under any finger. It grows in canvas units so it stays the same
    // size on the glass whatever the stage is scaled to.
    stage.style.setProperty('--us-scale', String(s));
  }

  function paintBackground() {
    const bg = project.background;
    stage.style.width = `${project.stage.width}px`;
    stage.style.height = `${project.stage.height}px`;
    stage.dataset.background = bg.kind;
    stage.style.backgroundImage = '';
    stage.style.backgroundColor = bg.colour;
    if (bg.kind === 'Gradient') stage.style.backgroundImage = `linear-gradient(135deg, ${bg.colour}, ${bg.second})`;
    if (bg.kind === 'Grid') stage.style.backgroundImage = `linear-gradient(${bg.second} 1px, transparent 1px), linear-gradient(90deg, ${bg.second} 1px, transparent 1px)`;
    if (bg.kind === 'Checker') stage.style.backgroundImage = `repeating-conic-gradient(${bg.colour} 0% 25%, ${bg.second} 0% 50%)`;
    // Grid and Checker are both tiles, and a repeating-conic-gradient with no
    // background-size draws one big pinwheel rather than a checkerboard.
    if (bg.kind === 'Grid' || bg.kind === 'Checker') stage.style.backgroundSize = `${bg.snap * 4}px ${bg.snap * 4}px`;
    else stage.style.backgroundSize = '';
    stage.dataset.snap = bg.grid ? String(bg.snap) : '0';
    // The stage's own size is set just above, so the fit follows it rather than
    // being something the caller has to remember to ask for.
    fitStage();
  }

  function buildNode(el) {
    const spec = elementType(el.type);
    const isPreview = mode === 'preview';
    if (spec.absentInPreview && isPreview) return null;   // a note is part of the design, not the utility
    const ctx = {
      live: isPreview,
      track: fn => { trackers.push(fn); },
      setValue: value => { if (live) live.setValue(el.id, value); },
      // A trigger that throws is a script problem, and an unhandled rejection in a
      // preview would take the whole tool down rather than reporting the line.
      fire: trigger => {
        if (!live) return;
        Promise.resolve()
          .then(() => live.fire(el.id, trigger))
          .then(afterRun)
          .catch(err => say(`Running · ${err && err.message || err}`));
      }
    };
    const inner = spec.build(el, ctx);
    const node = gEl('div', {
      class: 'us-el', 'data-type': el.type, 'data-id': el.id,
      style: { left: `${el.x}px`, top: `${el.y}px`, width: `${el.w}px`, height: `${el.h}px`, zIndex: String(el.z) }
    }, inner);
    node.setAttribute('role', isPreview ? 'group' : 'button');
    node.setAttribute('aria-label', `${spec.name}${el.id === selectedId ? ', selected' : ''}`);
    if (!isPreview) {
      node.append(gEl('span', { class: 'us-el-handle', 'aria-hidden': 'true' }));
      node.addEventListener('pointerdown', ev => onElementPointerDown(ev, el, node));
      node.addEventListener('click', ev => { ev.stopPropagation(); onElementClick(el); });
    }
    return node;
  }

  function redrawCanvas() {
    for (const fn of trackers.splice(0)) { try { fn(); } catch { /* same reason as above */ } }
    nodes.clear();
    stage.replaceChildren();
    paintBackground();
    for (const el of ordered()) {
      const node = buildNode(el);
      if (!node) continue;
      if (el.id === selectedId && mode !== 'preview') node.classList.add('is-selected');
      stage.append(node);
      nodes.set(el.id, node);
    }
    stage.dataset.mode = mode;
    sayStatus();
  }

  /**
   * The strip along the top. One line carrying everything the studio knows that a
   * person would want without going to look: the mode and what it does, how many
   * elements there are, what is selected, how many scripts do not parse, and — while
   * a preview runs — what the interpreter has to say. `extra` is how a run adds its
   * last message without replacing any of the rest.
   */
  function sayStatus(extra) {
    const spec = selected() ? elementType(selected().type) : null;
    const modeSpec = STUDIO_MODES.find(m => m.id === mode);
    const problems = projectScriptProblems(project);
    const bits = [
      `${modeSpec.glyph} ${modeSpec.name} — ${modeSpec.says}`,
      `${project.elements.length} element${project.elements.length === 1 ? '' : 's'}`,
      spec ? `selected: ${spec.name}` : 'nothing selected'
    ];
    if (!project.elements.length) bits.push('nothing on the canvas yet — Project has three examples that work');
    if (problems.length) bits.push(`${problems.length} script${problems.length === 1 ? '' : 's'} with errors`);
    if (live) bits.push(`${live.errors.length} runtime message${live.errors.length === 1 ? '' : 's'}`);
    if (extra) bits.push(extra);
    say(bits.join(' · '));
  }

  /* ------------------------------------------------------------ drag and drop */

  const snapTo = value => {
    const step = project.background.grid ? Number(project.background.snap) || 1 : 1;
    return Math.round(value / step) * step;
  };

  function onElementPointerDown(ev, el, node) {
    if (mode !== 'drag') return;
    const handle = ev.target && ev.target.classList && ev.target.classList.contains('us-el-handle');
    const startX = ev.clientX, startY = ev.clientY;
    const origin = { x: el.x, y: el.y, w: el.w, h: el.h };
    const move = e2 => {
      // Screen pixels in, canvas pixels out. See `stageScale`.
      const dx = (e2.clientX - startX) / stageScale, dy = (e2.clientY - startY) / stageScale;
      if (handle) {
        el.w = Math.max(24, snapTo(origin.w + dx));
        el.h = Math.max(20, snapTo(origin.h + dy));
      } else {
        el.x = Math.max(0, snapTo(origin.x + dx));
        el.y = Math.max(0, snapTo(origin.y + dy));
      }
      node.style.left = `${el.x}px`; node.style.top = `${el.y}px`;
      node.style.width = `${el.w}px`; node.style.height = `${el.h}px`;
    };
    let done = false;
    const endDrag = wasCancelled => {
      if (done) return;
      done = true;
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onCancel);
      if (node.releasePointerCapture && ev.pointerId != null) {
        try { node.releasePointerCapture(ev.pointerId); } catch { /* already released */ }
      }
      // A cancelled drag — the browser took the touch for a scroll or a system
      // gesture — still has to land the element where the finger left it and
      // still has to redraw the panel. Dropping the move instead would leave the
      // element in one place on the canvas and another in the saved project.
      save();
      drawPanel();
      if (wasCancelled) say('That drag was interrupted. The element stayed where you left it.');
    };
    // Wrappers rather than `endDrag` itself, because a listener hands its handler
    // the event and an event object is truthy: wired directly, every ordinary drag
    // would have announced itself interrupted.
    const onUp = () => endDrag(false);
    const onCancel = () => endDrag(true);
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', onUp);
    // A touch that turns into something else arrives as pointercancel and never as
    // pointerup, so without this the listeners stay on the window for the life of
    // the tool and the next drag has two of them fighting over one element.
    window.addEventListener('pointercancel', onCancel);
    // Capture keeps the stream of moves coming to this element even when the finger
    // slides off it, which on a phone happens constantly. jsdom has no pointer
    // capture at all, so it is asked for rather than assumed.
    if (node.setPointerCapture && ev.pointerId != null) {
      try { node.setPointerCapture(ev.pointerId); } catch { /* not capturable */ }
    }
    track(() => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onCancel);
    });
  }

  function onElementClick(el) {
    if (mode === 'preview') return;
    selectedId = el.id;
    if (mode === 'erase') {
      const spec = elementType(el.type);
      project.elements = project.elements.filter(x => x.id !== el.id);
      selectedId = null;
      save();
      redrawCanvas();
      say(`${spec.name} deleted. There is no undo.`);
      return;
    }
    if (mode === 'script') { panel = 'script'; }
    if (mode === 'inspect') { panel = 'inspect'; }
    drawSidebar();
    redrawCanvas();
    drawPanel();
  }

  /* ---------------------------------------------------------- adding elements */

  function addElement(type) {
    const el = newElement(type, 24 + (project.elements.length % 6) * 16, 24 + (project.elements.length % 6) * 16, project.elements.length + 1);
    if (!el) return;
    project.elements.push(el);
    selectedId = el.id;
    save();
    redrawCanvas();
    drawPanel();
    say(`${elementType(type).name} added. ${elementType(type).hint}`);
  }

  /* ------------------------------------------------------------------ preview */

  /**
   * Asks for input the way the language says to.
   *
   * `window.prompt` would be one line, and it is not used: it cannot be styled, it blocks
   * the thread the interpreter is running on, and in a preview inside a page it looks like
   * the browser talking rather than the utility you built.
   */
  function askUser(elementId) {
    return new Promise(resolve => {
      const el = project.elements.find(e => e.id === elementId);
      const spec = el ? elementType(el.type) : null;
      const field = gEl('input', { type: 'text', class: 'us-prompt-field', 'aria-label': 'Your answer' });
      const shade = gEl('div', { class: 'us-prompt-shade' });
      const done = value => { shade.remove(); resolve(value); };
      const card = gEl('div', { class: 'us-prompt game-panel', role: 'dialog', 'aria-label': 'The utility is asking for something' },
        gEl('h3', {}, 'Your utility is asking'),
        gEl('p', { class: 'us-fine' }, `${spec ? spec.name : 'An element'} ran AskUserForInput.`),
        field,
        gEl('div', { class: 'us-row' },
          gameBtn('Answer', 'primary', () => done(field.value)),
          gameBtn('Say nothing', '', () => done(''))
        )
      );
      shade.append(card);
      wrap.append(shade);
      field.focus && field.focus();
      field.addEventListener('keydown', ev => { if (ev.key === 'Enter') done(field.value); });
      track(() => shade.remove());
    });
  }

  /**
   * Put a value on an element's own face.
   *
   * One function because three things need it — `DisplayResult`, a `Function.Recieve`
   * that has been waiting, and an answer arriving token by token — and an element that
   * showed a streamed answer differently from a computed one would be two behaviours
   * where one is enough. An element with no `show` of its own is left alone rather than
   * having text forced into it.
   */
  function displayOn(elementId, value) {
    const el = project.elements.find(e => e.id === elementId);
    const node = nodes.get(elementId);
    if (!el || !node) return;
    const spec = elementType(el.type);
    const inner = node.firstElementChild || node.children[0];
    if (spec && typeof spec.show === 'function' && inner) {
      spec.show(inner, value === undefined || value === null ? '' : String(value));
    }
  }

  async function startPreview() {
    const problems = projectScriptProblems(project);
    if (problems.length) {
      const first = problems[0];
      say(`${problems.length} script${problems.length === 1 ? '' : 's'} do not parse — ${elementType(first.type).name}: ${first.errors[0].message}`);
    }
    cancelAi();
    aiAbort = new AbortController();
    live = createWaffleRuntime({
      askUser: ({ elementId }) => askUser(elementId),
      // Sir Waffle, when a script asks. The studio supplies the kitchen's own local
      // runtime and nothing else: there is no key to hand over and no endpoint to
      // point at, which is the whole of the reason this is a parameter rather than
      // something the language reaches out and does itself.
      askSirWaffle: opts => askAi({ ...opts, signal: aiAbort ? aiAbort.signal : null }),
      // The runtime parses each script again when it loads it, and it has to be told
      // the same list the editor was: a model name that was legal on the way in cannot
      // become illegal on the way through.
      aiModels: AI_MODELS,
      onAiStatus: ({ elementId, state, detail, partial, label }) => {
        if (state === 'generating' && partial) {
          // Show the answer being written rather than a box that stays empty and then
          // fills all at once. Same path a DisplayResult takes, so a streaming answer
          // and a computed one land on the element the same way.
          displayOn(elementId, partial);
          sayStatus(label ? `Sir Waffle is answering · ${label}` : 'Sir Waffle is answering');
          return;
        }
        if (detail) sayStatus(`Sir Waffle · ${detail}`);
      },
      onDisplay: displayOn
    });
    await live.load({
      elements: project.elements
        .filter(e => !elementType(e.type).absentInPreview)
        // `value` is what the element is showing before anybody touches it, so a
        // script that reads an input reads the input rather than a name nothing saved.
        .map(e => ({ id: e.id, type: e.type, props: e.props, script: e.script, value: elementStartValue(e) }))
    });
    afterRun();
  }

  function afterRun() {
    if (!live) return;
    const last = live.errors[live.errors.length - 1];
    sayStatus(last ? `last: ${last.message}` : null);
    drawPanel();
  }

  /** Stops an inference that is still running, and forgets the controller. */
  function cancelAi() {
    if (!aiAbort) return;
    try { aiAbort.abort(); } catch { /* already settled */ }
    aiAbort = null;
  }

  function stopPreview() {
    for (const fn of trackers.splice(0)) { try { fn(); } catch { /* as above */ } }
    cancelAi();
    live = null;
  }

  function setMode(next) {
    if (next === mode) return;
    if (mode === 'preview') stopPreview();
    mode = next;
    if (mode === 'preview') {
      // Running reports into the mode panel, and it has to be the mode panel rather
      // than wherever you were: a script editor left open during preview would be
      // rebuilt after every trigger, taking the cursor out from under somebody who
      // was reading it while the thing they built ran.
      panel = 'mode';
      redrawCanvas();
      startPreview().catch(err => say(`Preview could not start: ${err && err.message || err}`));
    } else redrawCanvas();
    drawSidebar();
    drawPanel();
  }

  /* ----------------------------------------------------------------- sidebar */

  const SIDEBAR = [
    { id: 'elements', glyph: '●', name: 'Elements', hint: `The ${STUDIO_TYPE_COUNT} things a utility can be made of` },
    { id: 'mode', glyph: '👁', name: 'Mode', hint: 'What a click on the canvas means' },
    { id: 'stage', glyph: '▦', name: 'Stage', hint: 'The background and the size of the canvas' },
    { id: 'words', glyph: '✦', name: 'Words', hint: 'Every word WaffleScript has, read out of the engine' },
    { id: 'project', glyph: '▤', name: 'Project', hint: 'New, save, export, import' }
  ];

  function drawSidebar() {
    sidebar.replaceChildren(
      ...SIDEBAR.map(s => {
        const active = panel === s.id;
        const btn = gEl('button', {
          type: 'button', class: `us-side-btn${active ? ' is-active' : ''}`,
          'aria-label': s.name, 'aria-pressed': active ? 'true' : 'false', title: s.hint
        }, gEl('span', { class: 'us-side-glyph', 'aria-hidden': 'true' }, s.glyph), gEl('span', { class: 'us-side-name' }, s.name));
        btn.addEventListener('click', () => {
          panel = s.id;
          drawSidebar(); drawPanel();
        });
        return btn;
      }),
      gEl('div', { class: 'us-side-modes', 'aria-label': 'Mode' },
        ...STUDIO_MODES.map(m => {
          const on = mode === m.id;
          const b = gEl('button', {
            type: 'button', class: `us-mode-btn${on ? ' is-on' : ''}`,
            'aria-label': `${m.name} mode`, 'aria-pressed': on ? 'true' : 'false', title: m.says
          }, gEl('span', { 'aria-hidden': 'true' }, m.glyph), gEl('span', {}, m.name));
          b.addEventListener('click', () => setMode(m.id));
          return b;
        })
      )
    );
  }

  /* ------------------------------------------------------------------- panels */

  function drawPanel() {
    if (panel === 'elements') return drawElementsPanel();
    if (panel === 'mode') return drawModePanel();
    if (panel === 'stage') return drawStagePanel();
    if (panel === 'words') return drawWordsPanel();
    if (panel === 'project') return drawProjectPanel();
    if (panel === 'script') return drawScriptPanel();
    if (panel === 'inspect') return drawInspectPanel();
    sidePanel.replaceChildren();
  }

  function drawElementsPanel() {
    const groups = elementsByGroup();
    const kids = [
      gEl('h3', { class: 'us-panel-h' }, `Elements · ${STUDIO_TYPE_COUNT}`),
      gEl('p', { class: 'us-fine' }, 'Click one to drop it on the canvas. It lands where the last one did, offset a little, so a row of them does not stack into one.'),
      gEl('p', { class: 'us-fine' }, groups.map(g => `${g.group} ${g.types.length}`).join(' · '))
    ];
    // The list is the table's own order rather than the groups'. Sorting it into four
    // headed sections would put Counter and Timer third and fourth, because White Box
    // displays and File Box takes input and neither is an Action — and the list this
    // panel was asked for begins Button, Circular Button, White Box, File Box. The
    // grouping is still here to read: every row carries its group as a tag.
    for (const t of STUDIO_ELEMENT_TYPES) {
      const b = gEl('button', { type: 'button', class: 'us-palette-item', 'aria-label': `Add a ${t.name}`, title: t.hint },
        gEl('span', { class: 'us-palette-glyph', 'aria-hidden': 'true' }, t.glyph),
        gEl('span', { class: 'us-palette-text' },
          // The name and its group are separate nodes. One node holding both would
          // read as "ButtonAction" to anything that takes its text, which is what a
          // screen reader does and what a test does.
          gEl('span', { class: 'us-palette-title' },
            gEl('span', { class: 'us-palette-name' }, t.name),
            gEl('span', { class: 'us-palette-group' }, t.group)
          ),
          gEl('span', { class: 'us-palette-hint' }, t.hint)
        )
      );
      b.addEventListener('click', () => addElement(t.type));
      kids.push(b);
    }
    sidePanel.replaceChildren(gEl('div', { class: 'us-panel-scroll' }, ...kids));
  }

  function drawModePanel() {
    const kids = [gEl('h3', { class: 'us-panel-h' }, 'Mode'),
      gEl('p', { class: 'us-fine' }, 'One click does one thing. Which thing is written here and in the strip along the top, because a canvas where clicking sometimes moves a thing and sometimes edits it is a canvas nobody trusts.')];
    for (const m of STUDIO_MODES) {
      const on = mode === m.id;
      const b = gEl('button', { type: 'button', class: `us-mode-row${on ? ' is-on' : ''}`, 'aria-pressed': on ? 'true' : 'false', 'aria-label': `${m.name} mode` },
        gEl('span', { class: 'us-palette-glyph', 'aria-hidden': 'true' }, m.glyph),
        gEl('span', { class: 'us-palette-text' }, gEl('span', { class: 'us-palette-name' }, m.name), gEl('span', { class: 'us-palette-hint' }, m.says))
      );
      b.addEventListener('click', () => setMode(m.id));
      kids.push(b);
    }
    const problems = projectScriptProblems(project);
    kids.push(gEl('h4', { class: 'us-group-h' }, 'Scripts'));
    kids.push(gEl('p', { class: 'us-fine' }, problems.length
      ? `${problems.length} of ${project.elements.length} elements have a script that does not parse. Preview will run the ones that do and report the rest.`
      : project.elements.length
        ? `All ${project.elements.length} elements parse, or have no script yet.`
        : 'Nothing on the canvas yet.'));
    if (live) {
      kids.push(gEl('h4', { class: 'us-group-h' }, `Running · ${live.errors.length} messages`));
      for (const e of live.errors.slice(-8)) kids.push(gEl('p', { class: 'us-error' }, e.where ? `${e.where}: ${e.message}` : e.message));
      kids.push(gEl('p', { class: 'us-fine' }, `Names saved so far: ${live.names().join(', ') || 'none'}`));
    }
    sidePanel.replaceChildren(gEl('div', { class: 'us-panel-scroll' }, ...kids));
  }

  function drawStagePanel() {
    const bg = project.background;
    const kind = gameTabs(STUDIO_BACKGROUNDS, bg.kind, value => { bg.kind = value; paintBackground(); save(); }, 'Background');
    const first = gameColorPicker('Colour', bg.colour, value => { bg.colour = value; paintBackground(); save(); });
    const second = gameColorPicker('Second colour', bg.second, value => { bg.second = value; paintBackground(); save(); });
    const widthField = gEl('input', { type: 'text', class: 'us-field', value: String(project.stage.width), 'aria-label': 'Canvas width' });
    const heightField = gEl('input', { type: 'text', class: 'us-field', value: String(project.stage.height), 'aria-label': 'Canvas height' });
    const snapField = gEl('input', { type: 'text', class: 'us-field', value: String(bg.snap), 'aria-label': 'Snap to every this many pixels' });
    const apply = gameBtn('Apply size', 'primary', () => {
      const w = Number(widthField.value), h = Number(heightField.value), s = Number(snapField.value);
      if (!Number.isFinite(w) || w < 120 || w > 4000) return say('A width is between 120 and 4000.');
      if (!Number.isFinite(h) || h < 120 || h > 4000) return say('A height is between 120 and 4000.');
      project.stage.width = Math.round(w);
      project.stage.height = Math.round(h);
      if (Number.isFinite(s) && s >= 1 && s <= 64) bg.snap = Math.round(s);
      bg.grid = bg.snap > 1;
      paintBackground(); save(); redrawCanvas();
      say(`The canvas is ${project.stage.width} by ${project.stage.height}${bg.grid ? `, snapping to every ${bg.snap}px` : ', with no snapping'}.`);
    });
    sidePanel.replaceChildren(gEl('div', { class: 'us-panel-scroll' },
      gEl('h3', { class: 'us-panel-h' }, 'Stage'),
      gEl('p', { class: 'us-fine' }, 'The background you set here is the background the utility has, in preview and in anything you export.'),
      kind.el, first.el, second.el,
      gameField('Width and height', gEl('div', { class: 'us-row' }, widthField, gEl('span', {}, '×'), heightField)),
      gameField('Snap to every', gEl('div', { class: 'us-row' }, snapField, gEl('span', {}, 'px'))),
      gEl('div', { class: 'us-row' }, apply)
    ));
  }

  function drawWordsPanel() {
    const kids = [gEl('h3', { class: 'us-panel-h' }, 'Words'),
      gEl('p', { class: 'us-fine' }, 'Every word the language has, read out of the engine rather than listed here, so this cannot go stale. A line is one instruction, its parts joined by " - ". Click a word while the script editor is open and it goes in at the cursor.')];

    kids.push(gEl('h4', { class: 'us-group-h' }, `Triggers · ${WFS_TRIGGERS.length}`));
    for (const t of WFS_TRIGGERS) kids.push(wordRow(t, WORD_NOTES[t] || ''));

    kids.push(gEl('h4', { class: 'us-group-h' }, 'Actions'));
    for (const a of ['DisplayText', 'AskUserForInput', 'SaveInputAs', 'SaveAs', 'NameElementAs', 'DoFunction', 'SaveFunctionAs', 'DisplayResult', 'DisplayInput', 'Function.Recieve', 'If']) {
      kids.push(wordRow(a, WORD_NOTES[a] || ''));
    }

    kids.push(gEl('h4', { class: 'us-group-h' }, `Predicates · ${WFS_PREDICATES.length}`));
    kids.push(gEl('p', { class: 'us-fine' }, 'A condition is a name with one of these glued to the end of it, and it goes after If.'));
    for (const p of WFS_PREDICATES) kids.push(wordRow(p, { HasCharacters: 'True when the name holds something with characters in it.', IsEmpty: 'True when the name holds nothing, or was never saved.', IsNumber: 'True when what the name holds can be read as a number.' }[p]));

    kids.push(gEl('h4', { class: 'us-group-h' }, `Functions · ${Object.keys(WFS_FUNCTIONS).length}`));
    kids.push(gEl('p', { class: 'us-fine' }, 'Generic, and namespaced. The operands go before it as names joined with "_", and it has no idea which element they came from.'));
    for (const f of Object.keys(WFS_FUNCTIONS)) kids.push(wordRow(`Function.${f}`, FUNCTION_NOTES[f] || ''));

    // The model list is read out of the kitchen's own table, so this panel cannot
    // claim a model that no longer exists or miss one that was added this morning.
    kids.push(gEl('h4', { class: 'us-group-h' }, 'Asking Sir Waffle'));
    kids.push(gEl('p', { class: 'us-fine' }, 'A question, answered on this device by the model runtime the kitchen already has. The answer shows on the element that asked, and is also the last result, so a DisplayResult on the next line can send it somewhere else.'));
    for (const w of ['SirWaffle', 'Response_', 'Model:', 'Model: Current']) kids.push(wordRow(w, WORD_NOTES[w] || ''));
    kids.push(gEl('p', { class: 'us-fine' }, `One line looks like: OnButtonClick - SirWaffle - Response_What should I call this? - Model: Current`));
    kids.push(gEl('p', { class: 'us-fine' }, `The ${AI_MODELS.length} models it can be named, which is the kitchen's list and not one written down here: ${AI_MODELS.map(m => m.label).join(', ')}.`));
    kids.push(gEl('p', { class: 'us-fine' }, 'There is no spelling of this that reaches an API key or a server of your own. A project is a file people share, and a shared file that could spend the opener\u2019s credit would be doing it where they could not see.'));

    kids.push(gEl('h4', { class: 'us-group-h' }, 'Two rules that are not words'));
    kids.push(gEl('p', { class: 'us-fine' }, 'Displaying a variable, and displaying a result on another element, each need a line to themselves. A line that both computes and displays does not read in any order.'));
    kids.push(gEl('p', { class: 'us-fine' }, 'A line with no trigger of its own belongs to the triggered line above it. That is how a guarded line stays part of one handler.'));
    sidePanel.replaceChildren(gEl('div', { class: 'us-panel-scroll' }, ...kids));
  }

  const FUNCTION_NOTES = {
    Add: 'Adds numbers. Refuses words rather than returning NaN.',
    Subtract: 'Takes the rest away from the first.',
    Multiply: 'Multiplies numbers together.',
    Divide: 'Divides, and refuses to divide by zero.',
    Min: 'The smallest of them.',
    Max: 'The largest of them.',
    Concat: 'Joins them end to end as text, however many there are.',
    Upper: 'IN CAPITALS.',
    Lower: 'in lower case.',
    Length: 'How many characters are in it.'
  };

  function wordRow(word, note) {
    return gEl('div', { class: 'us-word' },
      gEl('code', { class: 'us-word-code' }, word),
      note ? gEl('span', { class: 'us-word-note' }, note) : null
    );
  }

  /**
   * Put one of the three examples on the canvas.
   *
   * Built rather than stored: an example is a function that returns a project, so it
   * cannot be edited by the person who opened it and then silently changed for the next
   * one. It replaces what is on the canvas, which is what "New, empty" does too, and the
   * message says how many elements arrived so a replaced project is not a mystery.
   */
  function openExample(example) {
    project = example.build();
    selectedId = null;
    if (mode === 'preview') setMode('drag');
    save(); paintBackground(); redrawCanvas(); drawPanel();
    say(`Opened the ${example.name} example — ${project.elements.length} elements, every script parsing. Press Preview to run it.`);
  }

  function drawProjectPanel() {
    const nameField = gEl('input', { type: 'text', class: 'us-field', value: project.name, 'aria-label': 'What this utility is called' });
    const problems = projectScriptProblems(project);
    const openPill = gameFilePill('Open a project', '.json,application/json', false, files => {
      const file = files && files[0];
      if (!file || !file.text) return say('That file could not be read.');
      file.text().then(textContent => {
        const parsed = parseProject(textContent);
        if (!parsed.ok) return say(parsed.message);
        project = parsed.project;
        selectedId = null;
        if (mode === 'preview') setMode('drag');
        save(); paintBackground(); redrawCanvas(); drawPanel();
        say(parsed.dropped.length
          ? `Opened "${project.name}" with ${project.elements.length} elements. ${parsed.dropped.length} could not be read and were left out: ${parsed.dropped.join(', ')}.`
          : `Opened "${project.name}" with ${project.elements.length} element${project.elements.length === 1 ? '' : 's'}.`);
      }).catch(() => say('That file could not be read.'));
    });

    sidePanel.replaceChildren(gEl('div', { class: 'us-panel-scroll' },
      gEl('h3', { class: 'us-panel-h' }, 'Project'),
      gameField('Called', nameField),
      gEl('div', { class: 'us-row' },
        gameBtn('Rename', '', () => { project.name = nameField.value.trim() || 'Untitled utility'; save(); say(`Called "${project.name}".`); }),
        gameBtn('Save in this browser', 'primary', () => say(save(false) ? 'Saved in this browser. It is not anywhere else.' : 'This browser will not store it.'))
      ),
      gEl('h4', { class: 'us-group-h' }, `Start from one of these \u00b7 ${STUDIO_EXAMPLES.length}`),
      gEl('p', { class: 'us-fine' }, 'Three utilities that work. Opening one replaces what is on the canvas, and every script in it is written in the language you would be writing yourself.'),
      ...STUDIO_EXAMPLES.map(ex => gEl('div', { class: 'us-example' },
        gameBtn(ex.name, '', () => openExample(ex)),
        gEl('p', { class: 'us-fine' }, ex.says)
      )),
      gEl('h4', { class: 'us-group-h' }, 'Move it somewhere'),
      gEl('p', { class: 'us-fine' }, 'A project is one JSON file. Exporting writes it to your downloads; opening one replaces what is on the canvas.'),
      gEl('div', { class: 'us-row' },
        gameBtn(`Export ${PROJECT_EXT}`, '', () => {
          // Taking the name from the field is the point of the field, and storing it
          // afterwards is the point of taking it: without the save, the exported file
          // is called one thing and the project in this browser is called another, so
          // the next visit opens "Untitled utility" again.
          project.name = nameField.value.trim() || project.name;
          save();
          // Trimmed as well as replaced: a utility called "My Bell Ringer!" would
          // otherwise come out as "my-bell-ringer-.ustudio.json", with the separator
          // the replacement left behind sitting in front of the extension.
          const slug = project.name.replace(/[^a-z0-9._-]+/gi, '-').replace(/^-+|-+$/g, '').toLowerCase() || 'utility';
          triggerFileDownload(serializeProject(project), `${slug}${PROJECT_EXT}`, 'application/json;charset=utf-8');
          say(`Wrote ${PROJECT_EXT} to your downloads.`);
        }),
        gameBtn('New, empty', 'warn', () => {
          project = newProject();
          selectedId = null;
          if (mode === 'preview') setMode('drag');
          save(); paintBackground(); redrawCanvas(); drawPanel();
          say('A new empty utility. The old one is gone unless it was exported.');
        })
      ),
      gameField('Open a project file', openPill.el),
      gEl('h4', { class: 'us-group-h' }, 'What is in it'),
      gEl('p', { class: 'us-fine' }, `${project.elements.length} element${project.elements.length === 1 ? '' : 's'} across ${new Set(project.elements.map(e => e.type)).size} type${new Set(project.elements.map(e => e.type)).size === 1 ? '' : 's'}.`),
      gEl('p', { class: 'us-fine' }, `${project.elements.filter(e => String(e.script || '').trim()).length} of them have a script.`),
      gEl('p', { class: problems.length ? 'us-error' : 'us-fine' }, problems.length
        ? `${problems.length} script${problems.length === 1 ? '' : 's'} do not parse: ${problems.map(p => elementType(p.type).name).join(', ')}.`
        : 'Every script parses.'),
      gEl('p', { class: 'us-fine' }, serializeProject(project).length.toLocaleString('en') + ' bytes as a file.')
    ));
  }

  /* ------------------------------------------------------- the script editor */

  function drawScriptPanel() {
    const el = selected();
    if (!el) return drawNoSelection('WaffleScript', 'Click an element on the canvas to write what it does.');
    const spec = elementType(el.type);
    const parsed = parseWaffleScript(el.script || '', AI_PARSE);
    const name = nameInScript(el.script || '');

    const area = gEl('textarea', {
      class: 'us-script', rows: 10, spellcheck: 'false',
      'aria-label': `WaffleScript for this ${spec.name}`,
      placeholder: spec.triggers.length
        ? `One instruction per line, parts joined by " - ". This ${spec.name} can start a line with ${spec.triggers.join(' or ')}.`
        : 'One instruction per line. This element has no trigger of its own, so a line here runs when the utility starts.'
    });
    area.value = String(el.script || '');
    const errors = gEl('div', { class: 'us-errors', role: 'status' });

    const paintErrors = () => {
      const p = parseWaffleScript(area.value, AI_PARSE);
      errors.replaceChildren();
      if (!p.errors.length) {
        errors.append(gEl('p', { class: area.value.trim() ? 'us-ok' : 'us-fine' }, area.value.trim() ? 'That parses.' : 'Nothing written yet.'));
        return;
      }
      for (const e of p.errors) errors.append(gEl('p', { class: 'us-error' }, `Line ${e.line}: ${e.message}`));
    };

    // Saved on every keystroke rather than on blur. A studio that can lose your work
    // is the thing the warning at the door is about, and the cheapest way to make that
    // warning shorter is to store it as it is written.
    area.addEventListener('input', () => { el.script = area.value; paintErrors(); save(); sayStatus(); });

    /** Puts a word in at the cursor, which is what makes the Words list usable. */
    const insert = word => {
      const at = typeof area.selectionStart === 'number' ? area.selectionStart : area.value.length;
      const before = area.value.slice(0, at);
      const needsSpace = before.length > 0 && !/(\s|-)$/.test(before);
      area.value = before + (needsSpace ? ' - ' : '') + word + area.value.slice(at);
      el.script = area.value;
      paintErrors(); save();
      area.focus && area.focus();
    };

    const words = gEl('div', { class: 'us-word-tray' });
    const offer = (label, list) => {
      words.append(gEl('span', { class: 'us-word-tray-h' }, label));
      for (const w of list) {
        const b = gEl('button', { type: 'button', class: 'us-word-chip', 'aria-label': `Insert ${w}` }, w);
        b.addEventListener('click', () => insert(w));
        words.append(b);
      }
    };
    // Only the triggers this element can actually fire. A White Box has none, and a
    // chip is a button: offering one that says "none" would be offering something to
    // press that inserts the word "none" into the script.
    if (spec.triggers.length) offer('Starts a line', spec.triggers);
    else words.append(gEl('p', { class: 'us-fine' }, 'Nothing starts a line here. This element has no trigger of its own, so a line in its script runs when the utility starts and other elements can display onto it.'));
    offer('Does', ['DisplayText', 'AskUserForInput', 'SaveInputAs', 'SaveAs', 'NameElementAs', 'DisplayInput', 'DisplayResult', 'DoFunction', 'SaveFunctionAs', 'Function.Recieve', 'DisplayResultOf']);
    offer('Works on', Object.keys(WFS_FUNCTIONS).map(f => `Function.${f}`));
    offer('Asks whether', ['If', ...WFS_PREDICATES]);

    paintErrors();
    sidePanel.replaceChildren(gEl('div', { class: 'us-panel-scroll' },
      gEl('h3', { class: 'us-panel-h' }, `WaffleScript · ${spec.name}`),
      gEl('p', { class: 'us-fine' }, spec.hint),
      gEl('p', { class: 'us-fine' }, name
        ? `Named in its script as "${name}", so another element can address it by that name.`
        : 'Not named yet. NameElementAs gives it a name another element can address — usually the first line of an element something else displays onto.'),
      area, errors,
      gEl('h4', { class: 'us-group-h' }, 'Words for this element'),
      words,
      gEl('p', { class: 'us-fine' }, `Lines that parse: ${parsed.lines.length}. Displays have to be alone on their line.`)
    ));
  }

  /* ------------------------------------------------------------- the inspector */

  function drawInspectPanel() {
    const el = selected();
    if (!el) return drawNoSelection('Inspect', 'Click an element on the canvas to change its properties.');
    const spec = elementType(el.type);

    const fields = spec.props.map(p => {
      if (p.kind === 'colour') {
        const picker = gameColorPicker(p.label, String(propOf(el, p)), value => { el.props[p.k] = value; save(); redrawCanvas(); });
        return gameField(p.label, picker.el);
      }
      if (p.kind === 'toggle') {
        const b = gameBtn(propOf(el, p) ? 'On' : 'Off', propOf(el, p) ? 'primary' : '', () => {
          el.props[p.k] = !propOf(el, p); save(); redrawCanvas(); drawPanel();
        });
        return gameField(p.label, b);
      }
      if (p.kind === 'image') {
        // Read as a data URL, which means the picture lives inside the project file.
        // That is worth saying out loud in the panel: a big picture makes a big
        // project, and an exported one carries the picture with it.
        const pill = gameFilePill('Choose a picture', 'image/*', false, files => {
          const file = files && files[0];
          if (!file) return;
          const reader = typeof FileReader === 'function' ? new FileReader() : null;
          if (!reader) return say('This browser cannot read that file.');
          reader.onload = () => {
            el.props[p.k] = String(reader.result || '');
            save(); redrawCanvas(); drawPanel();
            say(`Picture stored in the project — ${Math.round(String(reader.result || '').length / 1024)} KB of the file.`);
          };
          reader.readAsDataURL(file);
        });
        return gameField(p.label, gEl('div', {}, pill.el,
          gEl('p', { class: 'us-fine' }, el.props[p.k] ? `A picture is stored in this project, ${Math.round(String(el.props[p.k]).length / 1024)} KB of it.` : 'No picture yet.')));
      }
      const input = gEl('input', {
        type: 'text', class: 'us-field', value: String(propOf(el, p)),
        'aria-label': p.label, inputmode: p.kind === 'number' ? 'numeric' : 'text'
      });
      input.addEventListener('change', () => {
        el.props[p.k] = p.kind === 'number' ? (Number(input.value) || 0) : input.value;
        save(); redrawCanvas();
      });
      return gameField(p.label, input);
    });

    const posFields = ['x', 'y', 'w', 'h'].map(k => {
      const input = gEl('input', { type: 'text', class: 'us-field us-field-small', value: String(el[k]), 'aria-label': k, inputmode: 'numeric' });
      input.addEventListener('change', () => { el[k] = Number(input.value) || 0; save(); redrawCanvas(); });
      return gEl('label', { class: 'us-pos' }, gEl('span', {}, k), input);
    });

    sidePanel.replaceChildren(gEl('div', { class: 'us-panel-scroll' },
      gEl('h3', { class: 'us-panel-h' }, `${spec.glyph} ${spec.name}`),
      gEl('p', { class: 'us-fine' }, spec.hint),
      ...fields,
      gEl('h4', { class: 'us-group-h' }, 'Where it is'),
      gEl('div', { class: 'us-pos-row' }, ...posFields),
      gEl('h4', { class: 'us-group-h' }, 'What it can do'),
      gEl('p', { class: 'us-fine' }, spec.triggers.length
        ? `It can start a line with ${spec.triggers.join(' or ')}.`
        : 'It has no trigger of its own. A line in its script runs when the utility starts, and other elements can display onto it.'),
      gEl('p', { class: 'us-fine' }, canDisplay(el.type)
        ? 'Something can be displayed onto it, so NameElementAs is worth giving it.'
        : 'Nothing can be displayed onto it — it is a line or a picture, not a place a value goes.'),
      gEl('p', { class: 'us-fine' }, `Named in its script as ${nameInScript(el.script) ? `"${nameInScript(el.script)}"` : 'nothing yet'}.`),
      gEl('h4', { class: 'us-group-h' }, 'Order'),
      gEl('div', { class: 'us-row' },
        gameBtn('Bring forward', '', () => { el.z = Math.max(...project.elements.map(x => x.z)) + 1; save(); redrawCanvas(); drawPanel(); }),
        gameBtn('Send back', '', () => { el.z = Math.min(...project.elements.map(x => x.z)) - 1; save(); redrawCanvas(); drawPanel(); })
      ),
      gEl('div', { class: 'us-row' },
        gameBtn('Duplicate', '', () => {
          const copy = { ...el, id: `el-${Math.random().toString(36).slice(2, 9)}`, x: el.x + 16, y: el.y + 16, z: Math.max(...project.elements.map(x => x.z)) + 1, props: { ...el.props } };
          project.elements.push(copy);
          selectedId = copy.id;
          save(); redrawCanvas(); drawPanel();
          say(`${spec.name} duplicated.`);
        }),
        gameBtn('Delete', 'danger', () => {
          project.elements = project.elements.filter(x => x.id !== el.id);
          selectedId = null;
          save(); redrawCanvas(); drawPanel();
          say(`${spec.name} deleted. There is no undo.`);
        })
      )
    ));
  }

  function drawNoSelection(title, message) {
    sidePanel.replaceChildren(gEl('div', { class: 'us-panel-scroll' },
      gEl('h3', { class: 'us-panel-h' }, title),
      gEl('p', { class: 'us-fine' }, message),
      project.elements.length
        ? gEl('div', { class: 'us-row' }, ...project.elements.map(e => {
          const b = gameBtn(`${elementType(e.type).glyph} ${elementType(e.type).name}`, 'chip', () => { selectedId = e.id; redrawCanvas(); drawPanel(); });
          return b;
        }))
        : gEl('p', { class: 'us-fine' }, 'There is nothing on the canvas yet. Elements adds the first one.')
    ));
  }

  /* ---------------------------------------------------------------- the start */

  drawSidebar();
  paintBackground();
  showGate(() => {
    redrawCanvas();
    drawPanel();
    save();
    // The opening line is the last thing written to the status strip, so it is where an
    // empty canvas has to say what is on offer — a hint pushed by `sayStatus` a moment
    // earlier is a hint this line overwrites.
    const opening = `Utility Studio, alpha. ${project.elements.length} element${project.elements.length === 1 ? '' : 's'} in "${project.name}".`;
    say(project.elements.length ? opening : `${opening} Project has three examples that work.`);
  });

  return dispose;
}
