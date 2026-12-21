/**
 * The workbench: Utility Studio laid out like a code editor.
 *
 * Not gated on the backup build, and that is not an oversight. The studio's only door is
 * the header button `app.js` renders under `BACKUP_BUILD` and binds under the same flag,
 * so there is no public kitchen this could appear in and no other layout to preserve. A
 * gate here would be a branch nothing can ever take, and a reader would spend their time
 * working out what the public one looks like instead of reading this one.
 *
 * What is borrowed from a code editor, and what deliberately is not:
 *
 *   borrowed — an activity rail of icons in place of a labelled nav, a tab strip over the
 *   editor so several scripts can be open at once with one of them active, a docked bottom
 *   panel holding Problems and Output, and a status bar that never scrolls away.
 *
 *   not borrowed — a file tree, because a utility is one file and the elements in it are
 *   not files; split editors, because there is one canvas and one script at a time and a
 *   second pane would be a second opinion about which is selected; and a terminal, because
 *   nothing here runs a shell and a pane called Terminal that cannot run one is a lie with
 *   a familiar name on it.
 *
 * The elements are the documents. That is the one idea the whole layout hangs off: a tab
 * is an element whose script is open, the active tab is the selected element, and closing
 * a tab deselects it without deleting anything. Everything else is a code editor's chrome
 * arranged around that.
 *
 * AN ADMISSION, because a layout is exactly the kind of thing that reads as finished in
 * source and is not: this has never been rendered. There is no browser in the place it was
 * written, and no screenshot was looked at. What was checked is structural — that the four
 * nodes the studio already had are the four nodes in the new arrangement, that every class
 * drawn here has a rule in style.css and every rule here is drawn by something, that the
 * grid has three columns and a stacking rule for narrow ones, and that the eighty-nine
 * studio tests still pass against it, which they do because nothing was replaced. What that
 * cannot tell you is whether the rail is wide enough, whether the tab strip scrolls instead
 * of wrapping, or whether the bottom panel crowds the canvas at 700px. Those are questions
 * for whoever opens this first, and they are written here so the answers are not assumed.
 */

import { gEl } from './ui-kit.js';

/** The two panes in the bottom panel. Named in capitals because that is how a code editor's are, and the shape is the point. */
export const WORKBENCH_PANES = [
  { id: 'problems', name: 'PROBLEMS' },
  { id: 'output', name: 'OUTPUT' }
];

/**
 * How many lines the Output pane keeps.
 *
 * Bounded because the log grows once per `say()` and a preview run says something per
 * trigger, so an unbounded list is a leak with a scrollbar. Two hundred is a long session
 * of pressing Preview and still a list that renders instantly. Oldest goes first, which is
 * the end nobody is reading: the reason to look at an output pane is the newest line.
 */
export const OUTPUT_LOG_MAX = 200;

/**
 * Builds the workbench around nodes the studio already owns.
 *
 * Takes the existing sidebar, panel, canvas and status rather than making new ones,
 * because seventy-eight tests and every draw function in the studio address those four by
 * reference. Rearranging them is the restructure; replacing them would be a rewrite, and
 * the second one would change what a script panel is and not only where it sits.
 *
 * @returns the children to append to the studio's own wrapper, plus the six nodes the
 *   studio re-renders as its state changes.
 */
export function buildWorkbench({ sidebar, panel, canvas, status, title, alpha }) {
  // The rail keeps `us-sidebar` so the studio's own drawing and every existing selector
  // still find it, and gains the workbench class that makes it a rail.
  sidebar.classList.add('us-vsc-rail');
  panel.classList.add('us-vsc-panel');

  const fileLabel = gEl('span', { class: 'us-vsc-file' }, '');
  const tabs = gEl('div', { class: 'us-vsc-tabs', role: 'tablist', 'aria-label': 'Open elements' });
  const breadcrumb = gEl('div', { class: 'us-vsc-breadcrumb', 'aria-live': 'off' }, '');
  const editor = gEl('div', { class: 'us-vsc-editor' }, canvas);
  const bottomBar = gEl('div', { class: 'us-vsc-bottombar', role: 'tablist', 'aria-label': 'Bottom panel' });
  const bottomBody = gEl('div', { class: 'us-vsc-bottombody' });
  const bottom = gEl('section', { class: 'us-vsc-bottom', 'aria-label': 'Problems and output' }, bottomBar, bottomBody);
  const editorColumn = gEl('div', { class: 'us-vsc-editorcol' }, tabs, breadcrumb, editor, bottom);
  const statusItems = gEl('div', { class: 'us-vsc-statusitems' });
  const statusBar = gEl('div', { class: 'us-vsc-statusbar' }, statusItems, status);

  const children = [
    gEl('header', { class: 'us-vsc-titlebar' }, title, alpha, fileLabel),
    gEl('div', { class: 'us-vsc-workbench' }, sidebar, panel, editorColumn),
    statusBar
  ];
  return { children, tabs, breadcrumb, bottomBar, bottomBody, statusItems, fileLabel };
}

/**
 * Draws the tab strip.
 *
 * `items` is `[{ id, name, glyph, problems }]`, with the stage first and one entry per
 * open element. A tab carries its problem count rather than a dot, because "this one is
 * wrong" and "this one has three things wrong in it" are different amounts of useful.
 */
export function renderTabs(strip, { items, activeId, onPick }) {
  strip.replaceChildren(...items.map(item => {
    const active = item.id === activeId;
    const tab = gEl('button', {
      type: 'button',
      class: `us-vsc-tab${active ? ' is-active' : ''}`,
      role: 'tab',
      'aria-selected': active ? 'true' : 'false',
      'aria-label': item.problems ? `${item.name}, ${item.problems} problem${item.problems === 1 ? '' : 's'}` : item.name,
      'data-tab': item.id,
      title: item.id === 'stage' ? 'The canvas, where the utility is drawn' : `The script on ${item.name}`
    },
    gEl('span', { class: 'us-vsc-tab-glyph', 'aria-hidden': 'true' }, item.glyph || ''),
    // The name and the count are separate nodes for the reason the palette gives: one node
    // holding both reads as "Button2" to anything that takes its text.
    gEl('span', { class: 'us-vsc-tab-name' }, item.name),
    item.problems ? gEl('span', { class: 'us-vsc-tab-count' }, String(item.problems)) : null);
    tab.addEventListener('click', () => onPick(item.id));
    return tab;
  }));
}

/**
 * Draws the breadcrumb over the editor.
 *
 * One line naming the document the way a code editor names a path: the utility, then the
 * element, then what is being edited. It is not decoration — with a tab strip full of
 * things called Button, this is the only place that says which Button and whose script.
 */
export function renderBreadcrumb(node, { projectName, elementName, modeName }) {
  const parts = [projectName, elementName, modeName].filter(x => x && String(x).trim());
  node.replaceChildren(...parts.map((part, i) => [
    i ? gEl('span', { class: 'us-vsc-crumb-sep', 'aria-hidden': 'true' }, '›') : null,
    gEl('span', { class: 'us-vsc-crumb' }, String(part))
  ]).flat().filter(Boolean));
  node.setAttribute('aria-label', parts.join(' › '));
}

/**
 * Draws the bottom panel: its two pane tabs, and the body of whichever is open.
 *
 * Problems are rows that can be clicked, and clicking one opens that element's script,
 * because a list of complaints you have to go and find the source of is a list you do not
 * read. Output is the log of everything the studio has said, oldest first.
 */
export function renderBottom({ bar, body, pane, problems, log, onPickPane, onPickProblem }) {
  bar.replaceChildren(...WORKBENCH_PANES.map(p => {
    const active = p.id === pane;
    const count = p.id === 'problems' ? problems.length : log.length;
    const btn = gEl('button', {
      type: 'button',
      class: `us-vsc-panebtn${active ? ' is-active' : ''}`,
      role: 'tab',
      'aria-selected': active ? 'true' : 'false',
      'data-pane': p.id,
      title: p.id === 'problems' ? 'Every script that does not parse, in one place' : 'Everything the studio has said, oldest first'
    }, gEl('span', {}, p.name), gEl('span', { class: 'us-vsc-panecount' }, String(count)));
    btn.addEventListener('click', () => onPickPane(p.id));
    return btn;
  }));

  if (pane === 'output') {
    if (!log.length) {
      body.replaceChildren(gEl('p', { class: 'us-vsc-empty' }, 'Nothing has been said yet. The studio writes here every time it reports something, so a long session leaves a history of it.'));
      return;
    }
    body.replaceChildren(gEl('ol', { class: 'us-vsc-log' },
      ...log.map(line => gEl('li', { class: 'us-vsc-log-line' },
        gEl('span', { class: 'us-vsc-log-time' }, line.at),
        gEl('span', { class: 'us-vsc-log-text' }, line.text)))));
    return;
  }

  if (!problems.length) {
    body.replaceChildren(gEl('p', { class: 'us-vsc-empty' }, 'No problems. Every script in this utility parses.'));
    return;
  }
  body.replaceChildren(gEl('ul', { class: 'us-vsc-problems' },
    ...problems.map(row => {
      const item = gEl('li', {},
        gEl('button', {
          type: 'button',
          class: 'us-vsc-problem-btn',
          'data-problem-element': row.id,
          title: `Open the script on ${row.name}`
        },
        gEl('span', { class: 'us-vsc-problem-where' }, `${row.name} · line ${row.line}`),
        gEl('span', { class: 'us-vsc-problem-what' }, row.message)));
      item.querySelector('button').addEventListener('click', () => onPickProblem(row.id));
      return item;
    })));
}

/**
 * Draws the status bar's numbers.
 *
 * The same five facts the Project panel reports, and deliberately the same ones: a status
 * bar that invented its own summary would be a second opinion about the utility, and the
 * two would drift. Here they are always visible, which is the only difference and the
 * whole reason for the bar — the Project panel scrolls, and "how many elements does this
 * have" is a question asked while looking at the canvas.
 */
export function renderStatusBar(node, { modeName, elements, scripts, problems, bytes }) {
  const item = (label, value, extraClass = '') => gEl('span', { class: `us-vsc-statusitem${extraClass ? ` ${extraClass}` : ''}` },
    gEl('span', { class: 'us-vsc-statuslabel' }, label),
    gEl('span', { class: 'us-vsc-statusvalue' }, String(value)));
  node.replaceChildren(
    item(modeName, '', 'is-mode'),
    item('elements', elements),
    item('scripts', scripts),
    item('problems', problems, problems ? 'has-problems' : ''),
    item('as a file', `${bytes.toLocaleString('en')} B`)
  );
}

/**
 * Flattens a project's script problems into one row per error.
 *
 * `projectScriptProblems` answers one entry per element holding a list of errors, which is
 * the right shape for a panel that says "three scripts do not parse" and the wrong one for
 * a list where each row is a thing to go and fix. Separate function rather than inline in
 * the render so the two shapes cannot disagree about what a problem is.
 */
export function problemRows(projectProblems, nameOf) {
  const rows = [];
  for (const entry of projectProblems) {
    for (const err of entry.errors) {
      rows.push({
        id: entry.id,
        name: nameOf(entry.id) || 'an element',
        line: Number.isFinite(Number(err.line)) ? Number(err.line) : 1,
        message: String(err.message || 'does not parse')
      });
    }
  }
  return rows;
}

/** A log line's clock, as `HH:MM:SS`. Its own function so the format is one opinion. */
export function stampTime(date = new Date()) {
  const two = n => String(n).padStart(2, '0');
  return `${two(date.getHours())}:${two(date.getMinutes())}:${two(date.getSeconds())}`;
}
