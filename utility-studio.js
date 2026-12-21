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
import { STUDIO_LIBRARY } from './utility-studio-library.js';
import {
  buildWorkbench, renderTabs, renderBreadcrumb, renderBottom, renderStatusBar,
  problemRows, stampTime, OUTPUT_LOG_MAX, WORKBENCH_PANES
} from './utility-studio-workbench.js';
import {
  STUDIO_ELEMENT_TYPES, STUDIO_TYPE_COUNT, elementType, elementsByGroup, elementStartValue,
  defaultProps, canDisplay, propOf
} from './utility-studio-elements.js';
import {
  askSirWaffle as askKitchenAi, AI_MODELS
} from './utility-studio-ai.js';
import {
  parseWaffleScript, createWaffleRuntime, scriptProblems,
  WFS_TRIGGERS, WFS_PREDICATES, WFS_FUNCTIONS, WFS_STATEMENTS, WFS_COLORS, STAGE
} from './waffle-script.js';

export const STUDIO_TOOL_ID = 'utility-studio';
export const STUDIO_STORAGE_KEY = 'waffle-utility-studio-v1';
export const PROJECT_VERSION = 1;
/**
 * What a saved utility is called, and what a script on its own is called.
 *
 * Two extensions because they are two different things. `.bsu` is a whole utility —
 * stage, background, elements, and every script in them — and it is the file somebody
 * shares or opens later. `.wfs` is one element's WaffleScript on its own, which is what
 * a builder hands to somebody else when the question is "how did you write that?" and
 * not "here, take the utility".
 *
 * Both are text. `.bsu` is JSON, and it still opens from a `.json` file because the
 * contents decide what something is, not the name on it — an extension that had to be
 * right before a file could be read would be an extension that loses people's work.
 */
export const PROJECT_EXT = '.bsu';
export const SCRIPT_EXT = '.wfs';

/**
 * A filename out of a utility's name.
 *
 * Exported because three places now write a file — the canvas export, the script export
 * and every row of the library shelf — and a utility called "Split It Evenly" has to come
 * out as `split-it-evenly.bsu` from all of them. Separated from the callers so that a
 * change to the rule is one change and not three that disagree.
 */
export function projectSlug(name, fallback = 'utility') {
  return String(name || '').trim()
    .replace(/[^a-z0-9._-]+/gi, '-')
    .replace(/^-+|-+$/g, '')
    .toLowerCase() || fallback;
}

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
 * Four utilities that work, so a blank canvas is never the first thing anybody meets.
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
/** How many examples ship. Read off the list, so the prose cannot say three while the panel shows four. */
const exampleCount = () => STUDIO_EXAMPLES.length;

export const STUDIO_EXAMPLES = [
  {
    id: 'addition-calculator',
    name: 'Addition Calculator',
    says: 'Two number boxes, a button, and a box that shows the sum. The shortest wire from one element to another, and the one to read first.',
    build() {
      const p = newProject('Addition Calculator');
      p.elements = [
        exampleElement('number-input', 24, 24, { label: 'First number', name: 'First' },
          [
            'DefineVariable-First',
            'OnUserInput',
            'SaveInputAs_First'
          ].join('\n')),
        exampleElement('number-input', 24, 106, { label: 'Second number', name: 'Second' },
          [
            'DefineVariable-Second',
            'OnUserInput',
            'SaveInputAs_Second'
          ].join('\n')),
        exampleElement('button', 24, 190, { label: 'Add them' },
          [
            'OnButtonClick',
            'Function.Add(Var.First, Var.Second)',
            'SaveOutputAs_Sum',
            'DisplayInElement_Total - Var.Sum'
          ].join('\n')),
        exampleElement('box', 24, 262, { text: '', name: 'Total' }, '')
      ];
      return p;
    }
  },
  {
    id: 'name-greeter',
    name: 'Name Greeter',
    says: 'A typed name joined to a greeting and shown somewhere else. The greeting is written straight into the script, because the language has literal text now.',
    build() {
      const p = newProject('Name Greeter');
      p.elements = [
        exampleElement('text-input', 24, 24, { label: 'Your name', placeholder: 'Type it here', name: 'Who' },
          [
            'DefineVariable-Who',
            'OnUserInput',
            'SaveInputAs_Who'
          ].join('\n')),
        exampleElement('button', 24, 108, { label: 'Greet me' },
          [
            'OnButtonClick',
            'If Who.IsEmpty',
            'Display_String.Type a name first.',
            'Otherwise',
            // Two lines to say "Hello, ", and the split is not arbitrary. A literal
            // inside brackets ends at the first comma, so a greeting with a comma in it
            // cannot be an argument; it is saved on its own line instead, where it ends
            // at the end of the line. The space then comes from a literal that is not
            // last, because whitespace at the very end of a line is not part of anything.
            'SaveAs_Words.Text_Hello,',
            'Function.Concat(Var.Words, String. , Var.Who)',
            'SaveOutputAs_Said',
            'DisplayInElement_Greeting - Var.Said'
          ].join('\n')),
        exampleElement('box', 24, 190, { text: '', name: 'Greeting' }, '')
      ];
      return p;
    }
  },
  {
    id: 'ask-sir-waffle',
    name: 'Ask Sir Waffle',
    says: 'A button that asks the kitchen\u2019s AI and shows the answer. Change the words after AskSirWaffle_ to ask something else.',
    build() {
      const p = newProject('Ask Sir Waffle');
      p.elements = [
        exampleElement('text-input', 24, 24, { label: 'Your question', placeholder: 'Ask anything', name: 'Question' },
          [
            'DefineVariable-Question',
            'OnUserInput',
            'SaveInputAs_Question'
          ].join('\n')),
        exampleElement('button', 24, 108, { label: 'Ask Sir Waffle' },
          [
            '// CurrentModel means whichever model is selected in Settings right now,',
            '// so this utility follows a key you save later without being edited.',
            'DefineVariable-Model-CurrentModel',
            'OnButtonClick',
            // Guarded, because an example that errors on the first press looks broken
            // even when it is working exactly as written. A text box starts empty.
            'If Question.IsEmpty',
            'Display_String.Type a question in the box first.',
            'Otherwise',
            'AskSirWaffle_Var.Question',
            'SaveOutputAs_Answer',
            'DisplayInElement_Answer - Var.Answer'
          ].join('\n')),
        exampleElement('box', 24, 190, { text: '', name: 'Answer' }, ''),
        exampleElement('note', 24, 306, {
          text: 'The answer comes from whichever model Settings has selected: one running in this browser tab, or a key of your own if you saved one. The studio says which while it answers.'
        }, '')
      ];
      return p;
    }
  },
  {
    id: 'quiz-and-flags',
    name: 'Quiz With Flags',
    says: 'The one that shows what makes this language different: every element runs at once, and they coordinate with flags rather than by waiting for each other.',
    build() {
      const p = newProject('Quiz With Flags');
      p.elements = [
        exampleElement('button', 24, 24, { label: 'Ask the quiz' },
          [
            'OnButtonClick',
            'Quiz_String.What Is The Capital Of France?',
            'IsQuiz_1',
            'IsCorrect_0',
            // Quiz_ puts the question on the element; this is the line that asks it.
            'AskUserForInput',
            'SaveInputAs_Guess',
            'If Guess.NotCaseSensitive = String.Paris',
            'IsCorrect_1',
            'ChangeElementColor - Green',
            'Display_String.Correct!',
            'Otherwise',
            'ChangeElementColor - Red',
            'DisplayInElement_Verdict - String.It is Paris.'
          ].join('\n')),
        // This element is not waiting for the button. It is running the whole time,
        // parked on a flag, which is the only coordination the language offers and the
        // reason the flag exists.
        exampleElement('box', 24, 108, { text: 'Waiting for the quiz\u2026', name: 'Verdict' },
          [
            'WaitUntil - IsCorrect = 1',
            'Display_String.The quiz is finished.'
          ].join('\n')),
        exampleElement('note', 24, 224, {
          text: 'Both scripts run at the same time. The box below is parked on IsCorrect until the button sets it, and nothing else in the utility stops while it waits.'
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
      // And the name, which no element type declares as one of its props but which every
      // script in the project may address the element by. Copying only the declared list
      // dropped it, and `serializeProject` writes props wholesale, so the file held the
      // name and the parse threw it away: an exported utility came back with its elements
      // renamed to their types, a box called Total became "White Box", and
      // `DisplayInElement_Total` stopped resolving. That is the worst shape a bug comes
      // in — the file opens, every script parses, nothing reports an error, and the
      // utility quietly displays somewhere else. It went unnoticed because no test put a
      // named element through a round trip; the library shelf is full of them and its
      // first one did.
      if (typeof raw.props.name === 'string' && raw.props.name.trim()) el.props.name = raw.props.name;
    }
    el.script = typeof raw.script === 'string' ? raw.script : '';
    project.elements.push(el);
  }
  return { ok: true, project, dropped };
}

/**
 * What a script calls this element.
 *
 * A name used to be a line in the script — `NameElementAs ResultBox` — which meant the
 * name of a thing was stored inside the thing it named, and an element whose script
 * failed to parse had no name at all. It is a property now: the builder's own rename if
 * they gave one, and otherwise the type's name, which is what the language's examples
 * are written against (`Element: Button`, `DisplayInElement_Box`).
 *
 * This is the same expression the preview hands the runtime, deliberately: a name the
 * panel shows and a name a script can address have to be one name, and two places
 * computing it would eventually disagree.
 */
export function nameOfElement(el) {
  if (!el) return null;
  const spec = elementType(el.type);
  return (el.props && el.props.name) || (spec && spec.name) || el.type || null;
}

/**
 * What the interpreter is handed, from a project.
 *
 * One function, exported, because two callers need exactly the same list and a
 * difference between them is the kind of bug that shows up only in one of them: the
 * preview, and the tests that prove the examples run. A test that built this list
 * itself would keep passing after the studio stopped passing `name`, and every script
 * that addressed an element by name would quietly stop resolving.
 *
 * `value` is what the element is showing before anybody touches it, so a script that
 * reads an input reads the input rather than a name nothing saved. `name` is what a
 * script calls it — the builder's own rename if there is one, otherwise the type's
 * name, which is what `Element: Button` and `DisplayInElement_Box` are written against.
 */
export function runtimeElements(project) {
  return (project.elements || [])
    .filter(e => !elementType(e.type).absentInPreview)
    .map(e => ({
      id: e.id,
      type: e.type,
      props: e.props,
      script: e.script,
      value: elementStartValue(e),
      name: nameOfElement(e)
    }));
}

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

/* The prose for every word lives in `WFS_STATEMENTS`, in the language's own file.
 *
 * It used to be a table here, which meant the list of words the editor offered and the
 * list the parser accepted were two lists in two files that had to be kept in step by
 * hand. One table in the language, drawn by the studio, cannot drift from itself.
 */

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
  /* The workbench's own state.
   *
   * `openTabs` is the element ids whose scripts are open, in the order they were opened,
   * and `activeTab` is `'stage'` or one of them. Neither is the same question as
   * `selectedId`: an element can be selected on the canvas with no script open, because
   * dragging it is not editing it, and a tab stays open while something else is selected,
   * which is what makes it a tab and not a highlight.
   *
   * `outputLog` is every line the studio has said, oldest first and bounded. The status
   * line is still one sentence and still the newest one; the log is the history of them,
   * which is the one thing a status line cannot be and the reason there is a pane for it.
   */
  let openTabs = [];
  let activeTab = 'stage';
  let bottomPane = 'problems';
  const outputLog = [];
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
  const title = gEl('h2', { class: 'us-title' }, 'Utility Studio');
  const alpha = gEl('span', { class: 'us-alpha' }, 'ALPHA');
  // Around the nodes the studio already owns rather than new ones: every draw function and
  // every existing selector addresses those four by reference, so rearranging them is the
  // restructure and replacing them would be a rewrite of what a script panel *is*.
  const bench = buildWorkbench({ sidebar, panel: sidePanel, canvas, status, title, alpha });
  wrap.append(...bench.children);
  root.append(wrap);

  function say(text) {
    status.textContent = text;
    outputLog.push({ at: stampTime(), text: String(text) });
    // Oldest goes first, which is the end nobody is reading: the reason to open an output
    // pane is the newest line, and a preview run says something per trigger.
    if (outputLog.length > OUTPUT_LOG_MAX) outputLog.splice(0, outputLog.length - OUTPUT_LOG_MAX);
    drawWorkbench();
  }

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
          // Checked again inside the microtask: leaving preview nulls `live`, and a
          // click that lands on the way out would otherwise call into a runtime that
          // has already been stopped.
          .then(() => { if (live) live.fire(el.id, trigger); })
          .then(() => { if (live) afterRun(); })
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
    if (!project.elements.length) bits.push(`nothing on the canvas yet — Project has ${exampleCount()} examples that work`);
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
    if (mode === 'script') {
      panel = 'script';
      // Clicking an element while the script editor is what you are doing opens it as a
      // document. The tab is the element, so this is the same act as clicking its tab.
      if (!openTabs.includes(el.id)) openTabs.push(el.id);
      activeTab = el.id;
    }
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
  function askUser(elementId, quiz = null) {
    return new Promise(resolve => {
      const el = project.elements.find(e => e.id === elementId);
      const spec = el ? elementType(el.type) : null;
      const field = gEl('input', { type: 'text', class: 'us-prompt-field', 'aria-label': quiz ? 'Your answer' : 'Your answer' });
      const shade = gEl('div', { class: 'us-prompt-shade' });
      const done = value => { shade.remove(); resolve(value); };
      // A Quiz_ line carries its own question, and the question is what the visitor is
      // being asked — so it becomes the heading. AskUserForInput has no question in it,
      // and gets the generic one, with the element's name so it is clear which of them
      // stopped the utility to ask.
      const heading = quiz ? String(quiz) : 'Your utility is asking';
      const whence = quiz
        ? `${spec ? spec.name : 'An element'} ran Quiz_.`
        : `${spec ? spec.name : 'An element'} ran AskUserForInput.`;
      const card = gEl('div', { class: 'us-prompt game-panel', role: 'dialog', 'aria-label': 'The utility is asking for something' },
        gEl('h3', {}, heading),
        gEl('p', { class: 'us-fine' }, whence),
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
   * Paint an element, or the Stage, the colour a script asked for.
   *
   * The language names a colour in words — `ChangeElementColor - Green` — and this is
   * where the word becomes paint, so the vocabulary stays in `waffle-script.js` and the
   * styling stays here. A null element id is the Stage: the background is an element of
   * the utility too, and clicking it is how a builder selects it.
   *
   * The colour is set on the element's own face rather than on the wrapper, because the
   * wrapper carries the selection outline and the drag handles, and painting over those
   * would hide which element is selected.
   */
  function paintColor(elementId, color) {
    const paint = String(color || '').trim();
    if (!paint) return;
    if (!elementId) {
      // The Stage's colour is the project's background colour, not a style poked at the
      // canvas: writing it there means it saves with the utility, loads back, and shows
      // in the Background panel as the colour it now is, instead of a paint that the
      // panel still believes is something else.
      project.background.colour = paint;
      paintBackground();
      return;
    }
    const node = nodes.get(elementId);
    if (!node) return;
    const inner = node.firstElementChild || node.children[0];
    if (inner) inner.style.background = paint;
    else node.style.background = paint;
  }

  /**
   * Put a value on an element's own face.
   *
   * One function because three things need it — a `Display` of a computed value, an
   * `DisplayInElement_` aimed here from another element, and an answer arriving token
   * by token — and an element that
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
      askUser: ({ elementId, quiz }) => askUser(elementId, quiz),
      // Sir Waffle, when a script asks. The studio supplies the kitchen's own bridge
      // and decides nothing itself: which model answers is resolved in that bridge, at
      // the moment of the ask, so `DefineVariable-Model-CurrentModel` follows whatever
      // is selected in Settings — a device model, or a key the builder saved. It is a
      // parameter rather than something the language reaches out and does because the
      // language has no business knowing where an answer comes from.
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
      onDisplay: displayOn,
      // ChangeElementColor. The language names a colour and the studio paints it, so
      // the words a script uses stay out of CSS and the palette stays in one place.
      onColor: (elementId, color) => paintColor(elementId, color),
      // Every time the run moves, including when a body parked on a prompt or a flag
      // resumes. A click returns long before a question is answered, so without this
      // the Running panel would report the state the utility was in when the click
      // happened and never catch up with the one it is in now.
      onChange: afterRun
    });
    await live.load({ elements: runtimeElements(project) });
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
    if (panel === 'elements') drawElementsPanel();
    else if (panel === 'mode') drawModePanel();
    else if (panel === 'stage') drawStagePanel();
    else if (panel === 'words') drawWordsPanel();
    else if (panel === 'project') drawProjectPanel();
    else if (panel === 'script') drawScriptPanel();
    else if (panel === 'inspect') drawInspectPanel();
    else sidePanel.replaceChildren();
    // Here rather than at the forty-odd call sites that already say `drawPanel()`: one
    // place a redraw happens is one place that cannot be forgotten by the next change.
    drawWorkbench();
  }

  /* ------------------------------------------------------------- the workbench */

  /** What a script calls an element, or null when the id is not in this project any more. */
  function nameOfId(id) {
    const el = project.elements.find(e => e.id === id);
    return el ? nameOfElement(el) : null;
  }

  /**
   * Re-renders the four surfaces that show state: tabs, breadcrumb, bottom pane, status bar.
   */
  function drawWorkbench() {
    if (disposed || !bench) return;
    // Tabs pointing at elements that are gone are dropped here rather than at each of the
    // six places that delete one. A list kept true in one place is a list that is true;
    // six places that each try to remember is a list with a stale tab in it eventually.
    openTabs = openTabs.filter(id => project.elements.some(e => e.id === id));
    if (activeTab !== 'stage' && !openTabs.includes(activeTab)) activeTab = 'stage';

    const problems = projectScriptProblems(project);
    const countFor = id => (problems.find(p => p.id === id) || { errors: [] }).errors.length;
    const modeName = (STUDIO_MODES.find(m => m.id === mode) || { name: mode }).name;
    const fileLabel = `${projectSlug(project.name)}${PROJECT_EXT}`;

    renderTabs(bench.tabs, {
      items: [
        { id: 'stage', name: fileLabel, glyph: '\u25a6', problems: 0 },
        ...openTabs.map(id => {
          const el = project.elements.find(e => e.id === id);
          return { id, name: nameOfElement(el), glyph: elementType(el.type).glyph, problems: countFor(id) };
        })
      ],
      activeId: activeTab,
      onPick: pickTab
    });

    const activeEl = activeTab === 'stage' ? null : project.elements.find(e => e.id === activeTab) || null;
    renderBreadcrumb(bench.breadcrumb, {
      projectName: fileLabel,
      elementName: activeEl ? nameOfElement(activeEl) : null,
      modeName
    });

    renderBottom({
      bar: bench.bottomBar, body: bench.bottomBody, pane: bottomPane,
      problems: problemRows(problems, nameOfId), log: outputLog,
      onPickPane: id => { bottomPane = id; drawWorkbench(); },
      // A complaint you have to go and find the source of is a complaint nobody reads, so
      // the row opens the script it came from.
      onPickProblem: id => pickTab(id)
    });

    renderStatusBar(bench.statusItems, {
      modeName,
      elements: project.elements.length,
      scripts: project.elements.filter(e => String(e.script || '').trim()).length,
      problems: problems.length,
      bytes: serializeProject(project).length
    });
    bench.fileLabel.textContent = fileLabel;
  }

  /**
   * Makes a tab the active document.
   *
   * The stage tab is the canvas with nothing selected; an element tab selects that element
   * and puts the studio in WaffleScript mode, because that is what opening a document means
   * here — the editor for it is the script editor. Selecting an element in any other mode
   * does not open a tab, so dragging three things around does not leave three tabs behind.
   */
  function pickTab(id) {
    if (mode === 'preview') return say('Preview is running. Stop it to edit a script.');
    if (id === 'stage') {
      activeTab = 'stage';
      selectedId = null;
      if (mode === 'script' || mode === 'inspect') setMode('drag');
      else { redrawCanvas(); drawPanel(); }
      return;
    }
    if (!project.elements.some(e => e.id === id)) return;
    if (!openTabs.includes(id)) openTabs.push(id);
    activeTab = id;
    selectedId = id;
    if (mode !== 'script') setMode('script');
    else { redrawCanvas(); drawPanel(); }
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

  /**
   * The Words panel: every word the language has, with what it does.
   *
   * Read out of `WFS_STATEMENTS` in the language's own file rather than listed here.
   * That is the whole reason the table lives over there — a panel that lists the words
   * and a parser that accepts them are two opinions about the language, and the second
   * one is the one that decides whether a utility runs. One table, drawn twice, cannot
   * disagree with itself.
   */
  function drawWordsPanel() {
    const kids = [gEl('h3', { class: 'us-panel-h' }, 'Words'),
      gEl('p', { class: 'us-fine' }, 'Every word the language has, read out of the engine rather than listed here, so this cannot go stale. One line is one act, and a line under a trigger belongs to that trigger.')];

    kids.push(gEl('h4', { class: 'us-group-h' }, `Triggers \u00b7 ${WFS_TRIGGERS.length}`));
    kids.push(gEl('p', { class: 'us-fine' }, 'A trigger is a line on its own. The lines indented under it run when the element fires it, one at a time, top to bottom.'));
    for (const t of WFS_TRIGGERS) kids.push(wordRow(t, TRIGGER_NOTES[t] || ''));

    kids.push(gEl('h4', { class: 'us-group-h' }, `Statements \u00b7 ${WFS_STATEMENTS.length}`));
    for (const st of WFS_STATEMENTS) kids.push(wordRow(st.word, st.note));

    kids.push(gEl('h4', { class: 'us-group-h' }, `Predicates \u00b7 ${WFS_PREDICATES.length}`));
    kids.push(gEl('p', { class: 'us-fine' }, 'Glued to the end of a name, with a dot or without: If Input.HasCharacters and If Input1HasCharacters ask the same question.'));
    for (const pr of WFS_PREDICATES) kids.push(wordRow(pr, PREDICATE_NOTES[pr] || ''));

    kids.push(gEl('h4', { class: 'us-group-h' }, `Functions \u00b7 ${Object.keys(WFS_FUNCTIONS).length}`));
    kids.push(gEl('p', { class: 'us-fine' }, 'A function takes what it works on in brackets and gives one answer, which SaveOutputAs_ keeps. Function.Add(Var.Num1, Var.Num2) adds two variables; Function.Concat(String.Hello , Var.Who) joins a piece of text to one.'));
    for (const f of Object.keys(WFS_FUNCTIONS)) kids.push(wordRow(`Function.${f}`, FUNCTION_NOTES[f] || ''));

    kids.push(gEl('h4', { class: 'us-group-h' }, `Colours \u00b7 ${Object.keys(WFS_COLORS).length}`));
    kids.push(gEl('p', { class: 'us-fine' }, 'ChangeElementColor - Green paints this element. ChangeStageColor - Green paints the background, which is the Stage.'));
    for (const c of Object.keys(WFS_COLORS)) kids.push(wordRow(c[0].toUpperCase() + c.slice(1), `What ChangeElementColor - ${c[0].toUpperCase() + c.slice(1)} paints.`));

    // The model list is read out of the kitchen's own table, so this panel cannot
    // claim a model that no longer exists or miss one that was added this morning.
    kids.push(gEl('h4', { class: 'us-group-h' }, 'Asking Sir Waffle'));
    kids.push(gEl('p', { class: 'us-fine' }, 'AskSirWaffle_ puts a question to the kitchen\u2019s AI and stops this element until the answer arrives \u2014 and only this element, so the rest of the utility carries on while it waits. SaveOutputAs_ then keeps the answer.'));
    kids.push(wordRow('DefineVariable-Model-CurrentModel', 'Which model answers: whichever one is selected in Settings at the moment of the ask. Decided when the button is pressed, not when the utility was built, so a utility follows a key you save later without being edited.'));
    kids.push(wordRow('AskSirWaffle_Var.Question', 'Asks whatever is in Question. Write AskSirWaffle_String.What is this for? to ask words that are in the script itself.'));
    kids.push(gEl('p', { class: 'us-fine' }, `It can also be told a model by name, and the ${AI_MODELS.length} it may be given are the kitchen\u2019s own list rather than one written down here: ${AI_MODELS.map(m => m.label).join(', ')}.`));
    kids.push(gEl('p', { class: 'us-fine' }, 'With no key saved, the answer comes from a model running in this browser tab and nothing leaves the device. With one selected in Settings, the answer comes from that provider instead, and the studio says which while it answers. A model named by hand in a script is always a local one, so a shared utility cannot quietly spend somebody\u2019s key on a model they did not choose.'));

    kids.push(gEl('h4', { class: 'us-group-h' }, 'The rule that explains the rest'));
    kids.push(gEl('p', { class: 'us-fine' }, 'One line at a time per element, but all elements at once. Nothing waits for anything else implicitly, so elements coordinate with flags: one writes IsCorrect_1 and another sits in WaitUntil - IsCorrect = 1 until it does.'));
    kids.push(gEl('p', { class: 'us-fine' }, 'Displaying has to be alone on its line. Saving and showing are two acts, and a line that does both is refused rather than half-run.'));
    kids.push(gEl('p', { class: 'us-fine' }, `The Stage is the background, and you reach it by clicking it. SaveTo_ writes a global any element can read; SaveAs_ writes one only this element can see, and FetchAllVariables lets this element see what the others saved.`));
    sidePanel.replaceChildren(gEl('div', { class: 'us-panel-scroll' }, ...kids));
  }

  const TRIGGER_NOTES = {
    OnButtonClick: 'Runs the lines under it when this element is pressed. Each press runs them again.',
    OnUserInput: 'Runs the lines under it when somebody changes what is in this element.'
  };

  const PREDICATE_NOTES = {
    HasCharacters: 'True when the name holds something with characters in it.',
    IsEmpty: 'True when it holds nothing, or only spaces.',
    IsNumber: 'True when what it holds could be a number.',
    IsInteger: 'True when it holds a whole number.',
    NotInteger: 'True when it does not hold a whole number \u2014 including when it holds nothing, which is the usual way to catch an empty box.'
  };

  const FUNCTION_NOTES = {
    Add: 'Adds numbers. Refuses words rather than returning NaN.',
    Subtract: 'Takes the rest away from the first.',
    Multiply: 'Multiplies numbers together.',
    Divide: 'Divides, and refuses to divide by zero.',
    Min: 'The smallest of them.',
    Max: 'The largest of them.',
    Concat: 'Joins them end to end as text, however many there are. A piece of text with a comma in it has to arrive as a variable, because a comma is what separates arguments.',
    Upper: 'IN CAPITALS.',
    Lower: 'in lower case.',
    Length: 'How many characters are in it.',
    Round: 'Rounds it. One argument rounds to a whole number; a second says how many places to keep, up to 12. Answers as text, so 0.1 times 3 reads as 0.3 and not as 0.30000000000000004.',
    Abs: 'The size of it without the sign. -4 and 4 both give 4.',
    Mod: 'What is left over after dividing. The mathematical remainder, so -7 around 3 gives 2 rather than -1: a wrap that goes backwards is a compass pointing the wrong way.',
    Pow: 'The first raised to the second. Pow(2, 10) is 1024.',
    Sqrt: 'The number that multiplied by itself gives it. Refuses a negative one rather than answering with something that is not a number.',
    Reverse: 'Backwards. Counts emoji as one character each, so reversing 🧇abc gives cba🧇 and not a broken pair of halves.',
    CountOf: 'How many times the second appears in the first, without overlapping. CountOf(aabaa, aa) is 2.',
    Trim: 'The spaces off both ends.',
    Random: 'A whole number between the two, including both. With no arguments it rolls a die: 1 to 6. The only function here that is not a function of what it is given, which is the whole point of it — and the reason nothing saved may depend on it.'
  };

  function wordRow(word, note) {
    return gEl('div', { class: 'us-word' },
      gEl('code', { class: 'us-word-code' }, word),
      note ? gEl('span', { class: 'us-word-note' }, note) : null
    );
  }

  /**
   * Put one of the examples on the canvas.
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

  /**
   * Puts a library utility on the canvas, replacing whatever was there.
   *
   * Separate from `openExample` on purpose even though the two bodies look alike: the
   * examples are four teaching objects with a pinned list and a pinned order, and the
   * library is a shelf that is meant to grow. Folding one into the other would make the
   * shelf's length part of an assertion about the examples.
   */
  function openLibraryProject(entry) {
    project = entry.build();
    selectedId = null;
    if (mode === 'preview') setMode('drag');
    save(); paintBackground(); redrawCanvas(); drawPanel();
    say(`Opened ${entry.name} — ${project.elements.length} elements, every script parsing. Press Preview to run it.`);
  }

  /**
   * Writes a library utility to downloads as the `.bsu` file it is.
   *
   * It does not go via the canvas, and that is the whole point: downloading a utility
   * should not cost you the one you were building. So it builds the project, serialises
   * that, and leaves `project` alone — no `save()`, no redraw, nothing on the canvas
   * changes. The bytes written are the same bytes `Export .bsu` would write for that
   * project, because they come from the same `serializeProject`.
   */
  function downloadLibraryProject(entry) {
    const built = entry.build();
    const slug = projectSlug(built.name);
    triggerFileDownload(serializeProject(built), `${slug}${PROJECT_EXT}`, 'application/json;charset=utf-8');
    say(`Wrote ${slug}${PROJECT_EXT} to your downloads. What is on the canvas did not change.`);
  }

  function drawProjectPanel() {
    const nameField = gEl('input', { type: 'text', class: 'us-field', value: project.name, 'aria-label': 'What this utility is called' });
    const problems = projectScriptProblems(project);
    // .bsu first, because that is what the studio writes; .json still opens, because a
    // project exported before the extension existed is still a project and refusing it
    // would be refusing somebody's work over a filename.
    const openPill = gameFilePill('Open a project', `${PROJECT_EXT},.json,application/json`, false, files => {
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
      gEl('p', { class: 'us-fine' }, 'Utilities that work, rather than pictures of utilities. Opening one replaces what is on the canvas, and every script in it is written in the language you would be writing yourself.'),
      ...STUDIO_EXAMPLES.map(ex => gEl('div', { class: 'us-example' },
        gameBtn(ex.name, '', () => openExample(ex)),
        gEl('p', { class: 'us-fine' }, ex.says)
      )),
      gEl('h4', { class: 'us-group-h' }, `The ${PROJECT_EXT} library \u00b7 ${STUDIO_LIBRARY.length}`),
      gEl('p', { class: 'us-fine' }, `Utilities that are ${PROJECT_EXT} files and nothing else, with no JavaScript behind them. Each one downloads as the file it is without opening it, so taking one does not cost you what is on the canvas. The kitchen's own utilities are not on this shelf and are not going to be: they are hand-written and already download as a single HTML file, which is a different thing from a project in this language.`),
      ...STUDIO_LIBRARY.map(entry => gEl('div', { class: 'us-library' },
        gEl('div', { class: 'us-library-name' }, entry.name),
        gEl('p', { class: 'us-fine' }, entry.says),
        gEl('p', { class: 'us-library-teaches' }, entry.teaches),
        gEl('div', { class: 'us-row' },
          gameBtn(`Download ${PROJECT_EXT}`, '', () => downloadLibraryProject(entry)),
          gameBtn('Open it', '', () => openLibraryProject(entry))
        )
      )),
      gEl('h4', { class: 'us-group-h' }, 'Move it somewhere'),
      gEl('p', { class: 'us-fine' }, `A utility is one ${PROJECT_EXT} file. Exporting writes it to your downloads; opening one replaces what is on the canvas.`),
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
    const name = nameOfElement(el);

    const area = gEl('textarea', {
      class: 'us-script', rows: 10, spellcheck: 'false',
      'aria-label': `WaffleScript for this ${spec.name}`,
      placeholder: spec.triggers.length
        ? `One act per line. Write ${spec.triggers[0]} on its own line, then the lines that run when it fires, one underneath the other.`
        : 'One act per line. This element has no trigger of its own, so a line here runs when the utility starts.'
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

    /**
     * Puts a word in at the cursor, which is what makes the Words list usable.
     *
     * On a new line, because a line is one act: dropping a word into the middle of
     * another one would produce a line the parser refuses, and a tray that mostly
     * produces refusals is a tray nobody uses twice.
     */
    const insert = word => {
      const at = typeof area.selectionStart === 'number' ? area.selectionStart : area.value.length;
      const before = area.value.slice(0, at);
      const needsBreak = before.length > 0 && !/\n$/.test(before);
      area.value = before + (needsBreak ? '\n' : '') + word + area.value.slice(at);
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
    if (spec.triggers.length) offer('Starts a line', spec.triggers.filter(t => WFS_TRIGGERS.includes(t)));
    else words.append(gEl('p', { class: 'us-fine' }, 'Nothing starts a line here. This element has no trigger of its own, so a line in its script runs when the utility starts and other elements can display onto it.'));
    // The tray is the language's own statement list rather than a list written down
    // here, minus the triggers already offered above and minus the entries that explain
    // a shape rather than being something to type verbatim.
    offer('Does', WFS_STATEMENTS
      .map(st => st.word)
      .filter(w => !WFS_TRIGGERS.includes(w) && !/^Var\.|^DefineVariable-Model-/.test(w)));
    offer('Names and calls', ['DefineVariable-Input', 'Var.Input', 'SaveTo_Result', 'SaveAs_Result', 'FetchAllVariables']);
    offer('Shows', ['Display_Hello', 'DisplayInput', `DisplayInElement_${spec.name} - Var.Result`]);
    offer('Works on', Object.keys(WFS_FUNCTIONS).map(f => `Function.${f}`));
    offer('Asks whether', ['If', ...WFS_PREDICATES]);
    offer('Waits and asks', ['If Input.HasCharacters', 'Otherwise', 'When IsQuiz = 1', 'WaitUntil - IsCorrect = 1', 'While IsQuiz = 0 - Pass', 'AskUserForInput', 'Quiz_String.What is this?']);
    offer('Flags and colour', ['IsQuiz_1', 'IsCorrect_0', 'ChangeElementColor - Green', 'ChangeStageColor - Butter']);

    paintErrors();
    sidePanel.replaceChildren(gEl('div', { class: 'us-panel-scroll' },
      gEl('h3', { class: 'us-panel-h' }, `WaffleScript · ${spec.name}`),
      gEl('p', { class: 'us-fine' }, spec.hint),
      gEl('p', { class: 'us-fine' }, `A script addresses this element as "${name || 'nothing'}". Rename it in the Element panel and every script that points at it points at the new name.`),
      area, errors,
      gEl('h4', { class: 'us-group-h' }, `Move this script \u00b7 ${SCRIPT_EXT}`),
      gEl('p', { class: 'us-fine' }, `One element\u2019s WaffleScript on its own, as a ${SCRIPT_EXT} file \u2014 which is what to send somebody when the question is how a thing was written rather than a request for the whole utility. The whole utility is a ${PROJECT_EXT}.`),
      gEl('div', { class: 'us-row' },
        gameBtn(`Export ${SCRIPT_EXT}`, '', () => {
          const slug = String((el.props && el.props.name) || nameOfElement(el) || 'script')
            .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'script';
          triggerFileDownload(String(el.script || ''), `${slug}${SCRIPT_EXT}`, 'text/plain;charset=utf-8');
          say(`Wrote ${slug}${SCRIPT_EXT} to your downloads.`);
        }),
        // The old name still opens, because a script somebody saved before it was
        // called .wfs is still a script, and the contents decide what a file is.
        gameFilePill(`Open a ${SCRIPT_EXT}`, `${SCRIPT_EXT},.txt,text/plain`, false, files => {
          const file = files && files[0];
          if (!file || !file.text) return say('That file could not be read.');
          file.text().then(text => {
            el.script = String(text || '');
            save(); drawPanel();
            const p = parseWaffleScript(el.script, AI_PARSE);
            say(p.errors.length
              ? `Loaded, with ${p.errors.length} line${p.errors.length === 1 ? '' : 's'} that do not parse \u2014 the first is on line ${p.errors[0].line}.`
              : 'Loaded, and it parses.');
          }).catch(() => say('That file could not be read.'));
        }).el
      ),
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

    // What a script calls this element. A property rather than a line in the script,
    // so the name survives a script that does not parse and is the same name the
    // preview hands the runtime.
    const nameField = gEl('input', {
      type: 'text', class: 'us-field', value: String((el.props && el.props.name) || ''),
      placeholder: nameOfElement(el) || '', 'aria-label': 'What a script calls this element'
    });
    nameField.addEventListener('change', () => {
      const want = nameField.value.trim();
      if (want) el.props.name = want;
      else delete el.props.name;
      save(); redrawCanvas(); drawPanel();
      say(want
        ? `A script now addresses this as "${want}". Scripts that used the old name need changing \u2014 a rename does not rewrite them.`
        : `Back to its type\u2019s name, "${nameOfElement(el) || el.type}".`);
    });

    const posFields = ['x', 'y', 'w', 'h'].map(k => {
      const input = gEl('input', { type: 'text', class: 'us-field us-field-small', value: String(el[k]), 'aria-label': k, inputmode: 'numeric' });
      input.addEventListener('change', () => { el[k] = Number(input.value) || 0; save(); redrawCanvas(); });
      return gEl('label', { class: 'us-pos' }, gEl('span', {}, k), input);
    });

    sidePanel.replaceChildren(gEl('div', { class: 'us-panel-scroll' },
      gEl('h3', { class: 'us-panel-h' }, `${spec.glyph} ${spec.name}`),
      gEl('p', { class: 'us-fine' }, spec.hint),
      // Above the element's own properties, because this is the name a script uses and
      // the properties are only what this element looks like.
      gameField('Called in scripts', nameField),
      ...fields,
      gEl('h4', { class: 'us-group-h' }, 'Where it is'),
      gEl('div', { class: 'us-pos-row' }, ...posFields),
      gEl('h4', { class: 'us-group-h' }, 'What it can do'),
      gEl('p', { class: 'us-fine' }, spec.triggers.length
        ? `It can start a line with ${spec.triggers.join(' or ')}.`
        : 'It has no trigger of its own. A line in its script runs when the utility starts, and other elements can display onto it.'),
      gEl('p', { class: 'us-fine' }, canDisplay(el.type)
        ? 'Something can be displayed onto it, so a name another script can aim at is worth giving it.'
        : 'Nothing can be displayed onto it — it is a line or a picture, not a place a value goes.'),
      gEl('p', { class: 'us-fine' }, `A script calls this "${nameOfElement(el) || el.type}", which is its type’s name unless a name of its own was set above.`),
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
    say(project.elements.length ? opening : `${opening} Project has ${exampleCount()} examples that work.`);
  });

  return dispose;
}
