/**
 * The twenty things a utility can be made of.
 *
 * This is a table rather than twenty functions scattered through the studio, for the
 * same reason WaffleScript is a table of keywords: adding an element should be adding an
 * entry, and the palette, the inspector, the canvas and the runtime should all find out
 * about it by reading the table rather than by being edited.
 *
 * Each entry says five things:
 *
 *   size      what it is when it is first dropped, in canvas pixels
 *   props     what the inspector offers, and what a saved project carries
 *   triggers  which WaffleScript triggers it can fire — a element that cannot be clicked
 *             does not advertise OnButtonClick, and the editor will not offer it
 *   build     the DOM for it, in design mode and in preview mode alike
 *   show      what happens when a script displays something onto it
 *
 * `show` is separate from `build` because they are different questions. A Progress Bar and
 * a Text Label are built differently but both accept a value; a List Box accepts one and
 * keeps every one it has ever been given, which is the whole reason it exists.
 *
 * Two rules the whole table follows. No default browser control — no `<select>`, no
 * `<input type="range">`, no checkbox, no colour input — because the rest of the kitchen
 * does not use them and a studio that builds utilities should not look unlike the
 * utilities it builds. And nothing here starts a timer that it does not also stop: the
 * element hands back any interval it opens through `ctx.track`, and the studio clears
 * them all when the tool is disposed.
 */
import { gEl, gameBtn, gameField, gameSlider, gameColorPicker, gameFilePill, gameTabs } from './ui-kit.js';

/** The palette groups, in the order the sidebar lists them. */
export const STUDIO_GROUPS = ['Action', 'Input', 'Display', 'Decoration'];

const text = (k, label, def) => ({ k, label, kind: 'text', def });
const num = (k, label, def, min, max) => ({ k, label, kind: 'number', def, min, max });
const colour = (k, label, def) => ({ k, label, kind: 'colour', def });
const bool = (k, label, def) => ({ k, label, kind: 'toggle', def });

/** Reads a property, falling back to the type's default. */
export function propOf(el, spec) {
  const own = el && el.props ? el.props[spec.k] : undefined;
  return own === undefined || own === null || own === '' ? spec.def : own;
}

/** A plain text node that `show` can write into, which most elements have one of. */
const displayNode = (cls, initial) => gEl('div', { class: `us-el-text ${cls}` }, initial);

export const STUDIO_ELEMENT_TYPES = [

  /* The four the studio was specified with, in the order they were listed in. The
     palette groups everything below them; these come first because they are the
     ones anybody opening this for the first time should meet. */
  {
    type: 'button', name: 'Button', glyph: '▭', group: 'Action', size: [148, 46],
    hint: 'The thing you press. Fires OnButtonClick, and a script can display onto its label.',
    props: [text('label', 'Label', 'Press me'), colour('face', 'Face', '#e78167')],
    triggers: ['OnButtonClick'],
    build(el, ctx) {
      const face = gEl('span', { class: 'us-btn-face' }, String(propOf(el, { k: 'face', def: '#e78167' })));
      face.style.background = String(propOf(el, { k: 'face', def: '#e78167' }));
      const label = displayNode('us-btn-label', String(propOf(el, { k: 'label', def: 'Press me' })));
      const node = gEl('button', { type: 'button', class: 'us-el-button', 'aria-label': label.textContent }, face, label);
      if (ctx.live) node.addEventListener('click', () => ctx.fire('OnButtonClick'));
      return node;
    },
    show(node, value) {
      const label = node.querySelector('.us-btn-label');
      if (label) { label.textContent = value; node.setAttribute('aria-label', value); }
    }
  },
  {
    type: 'circle-button', name: 'Circular Button', glyph: '◉', group: 'Action', size: [76, 76],
    hint: 'A round button, for one glyph or one letter. Fires OnButtonClick.',
    props: [text('label', 'Label', '●'), colour('face', 'Face', '#8fc487')],
    triggers: ['OnButtonClick'],
    build(el, ctx) {
      const label = displayNode('us-cbtn-label', String(propOf(el, { k: 'label', def: '●' })));
      const node = gEl('button', { type: 'button', class: 'us-el-cbutton', 'aria-label': label.textContent }, label);
      node.style.background = String(propOf(el, { k: 'face', def: '#8fc487' }));
      if (ctx.live) node.addEventListener('click', () => ctx.fire('OnButtonClick'));
      return node;
    },
    show(node, value) {
      const label = node.querySelector('.us-cbtn-label');
      if (label) { label.textContent = value; node.setAttribute('aria-label', value); }
    }
  },
  {
    type: 'box', name: 'White Box', glyph: '□', group: 'Display', size: [210, 92],
    hint: 'A box that shows whatever a script displays onto it. This is what NameElementAs is usually naming.',
    props: [text('text', 'Starts showing', ''), colour('face', 'Face', '#fff8e8')],
    triggers: [],
    build(el) {
      const node = gEl('div', { class: 'us-el-box' }, displayNode('us-box-text', String(propOf(el, { k: 'text', def: '' }) || '')));
      node.style.background = String(propOf(el, { k: 'face', def: '#fff8e8' }));
      return node;
    },
    show(node, value) { const t = node.querySelector('.us-box-text'); if (t) t.textContent = String(value); }
  },
  {
    type: 'file-box', name: 'File Box', glyph: '▤', group: 'Input', size: [220, 68],
    hint: 'Upload a file there. Its contents become the element\'s value and OnUserInput fires, so a script can work on what is inside it.',
    props: [text('label', 'Label', 'Drop a file here'), text('accept', 'Accepts', '')],
    triggers: ['OnUserInput'],
    build(el, ctx) {
      const pill = gameFilePill(String(propOf(el, { k: 'label', def: 'Drop a file here' })), String(propOf(el, { k: 'accept', def: '' }) || ''), false, files => {
        const file = files && files[0];
        if (!file) return;
        node.dataset.fileName = file.name;
        node.dataset.fileSize = String(file.size);
        if (!ctx.live) return;
        // A text file is read so a script can do something with what is in it. A file
        // that is not text has no characters to save, so the name is the value and the
        // element says which it got.
        if (!file.text || typeof file.text !== 'function') { ctx.setValue(file.name); ctx.fire('OnUserInput'); return; }
        file.text().then(contents => {
          ctx.setValue(String(contents));
          ctx.fire('OnUserInput');
        }).catch(() => { ctx.setValue(file.name); ctx.fire('OnUserInput'); });
      });
      const node = gEl('div', { class: 'us-el-file' }, pill.el);
      node.field = { value: '' };
      return node;
    },
    show(node, value) {
      const badge = node.querySelector('.file-pill-name');
      if (badge) badge.textContent = String(value).slice(0, 60);
    }
  },
  /* ------------------------------------------------------------ Action (4) */
  {
    type: 'counter', name: 'Counter', glyph: '±', group: 'Action', size: [168, 58],
    hint: 'A number with two buttons on it. Its own buttons fire OnUserInput; the whole thing fires OnButtonClick.',
    props: [text('label', 'Label', 'Count'), num('start', 'Starts at', 0, -1e9, 1e9), num('step', 'Step', 1, -1000, 1000)],
    triggers: ['OnButtonClick', 'OnUserInput'],
    build(el, ctx) {
      const start = Number(propOf(el, { k: 'start', def: 0 })) || 0;
      const step = Number(propOf(el, { k: 'step', def: 1 })) || 1;
      let value = start;
      const shown = displayNode('us-counter-value', String(value));
      const label = gEl('span', { class: 'us-counter-label' }, String(propOf(el, { k: 'label', def: 'Count' })));
      const bump = dir => {
        value += dir * step;
        shown.textContent = String(value);
        node.dataset.value = String(value);
        if (ctx.live) { ctx.setValue(String(value)); ctx.fire('OnUserInput'); }
      };
      const node = gEl('div', { class: 'us-el-counter' },
        label,
        gameBtn('−', '', () => bump(-1)),
        shown,
        gameBtn('+', '', () => bump(1))
      );
      node.dataset.value = String(value);
      if (ctx.live) node.addEventListener('click', e => { if (e.target === node || e.target === shown || e.target === label) ctx.fire('OnButtonClick'); });
      return node;
    },
    show(node, value) {
      const shown = node.querySelector('.us-counter-value');
      if (shown) { shown.textContent = String(value); node.dataset.value = String(value); }
    }
  },
  {
    type: 'timer', name: 'Timer', glyph: '◷', group: 'Action', size: [150, 54],
    hint: 'Click to start and stop. Displays hundredths of a second, and fires OnButtonClick on every click.',
    props: [text('label', 'Label', 'Time'), bool('hundredths', 'Show hundredths', true)],
    triggers: ['OnButtonClick'],
    build(el, ctx) {
      const shown = displayNode('us-timer-value', '0.00');
      const node = gEl('div', { class: 'us-el-timer' },
        gEl('span', { class: 'us-timer-label' }, String(propOf(el, { k: 'label', def: 'Time' }))),
        shown
      );
      let running = false, started = 0, elapsed = 0, interval = null;
      const paint = () => {
        const secs = elapsed / 1000;
        shown.textContent = propOf(el, { k: 'hundredths', def: true }) ? secs.toFixed(2) : String(Math.floor(secs));
      };
      const stop = () => {
        running = false;
        if (interval !== null) { clearInterval(interval); interval = null; }
        node.dataset.running = 'no';
      };
      node.addEventListener('click', () => {
        if (!ctx.live) return;
        ctx.fire('OnButtonClick');
        if (running) { elapsed += Date.now() - started; stop(); }
        else {
          running = true; started = Date.now(); node.dataset.running = 'yes';
          interval = setInterval(() => { paint(); }, 40);
          // An interval that outlives the tool is how a test suite hangs, so the studio
          // is told about it and clears it on disposal.
          ctx.track && ctx.track(() => { stop(); elapsed = 0; paint(); });
        }
      });
      paint();
      return node;
    },
    show(node, value) {
      const shown = node.querySelector('.us-timer-value');
      if (shown) shown.textContent = String(value);
    }
  },
  {
    type: 'drawing', name: 'Drawing Box', glyph: '✎', group: 'Action', size: [220, 160],
    hint: 'Draw on it with a pointer. Clicking it fires OnButtonClick; a script that displays onto it clears it.',
    props: [colour('ink', 'Ink', '#4f2f23'), num('nib', 'Nib', 5, 1, 60), colour('paper', 'Paper', '#fff8e8')],
    triggers: ['OnButtonClick'],
    build(el, ctx) {
      const canvas = gEl('canvas', { class: 'us-el-drawing', width: 220, height: 160, 'aria-label': 'Drawing surface' });
      canvas.style.background = String(propOf(el, { k: 'paper', def: '#fff8e8' }));
      const surface = canvas.getContext ? canvas.getContext('2d') : null;
      let drawing = false, last = null;
      const point = ev => {
        const box = canvas.getBoundingClientRect ? canvas.getBoundingClientRect() : { left: 0, top: 0, width: 220, height: 160 };
        const sx = (canvas.width || 220) / (box.width || 220);
        const sy = (canvas.height || 160) / (box.height || 160);
        return [(ev.clientX - box.left) * sx, (ev.clientY - box.top) * sy];
      };
      const stroke = ev => {
        if (!surface || !drawing) return;
        const [x, y] = point(ev);
        surface.strokeStyle = String(propOf(el, { k: 'ink', def: '#4f2f23' }));
        surface.lineWidth = Number(propOf(el, { k: 'nib', def: 5 })) || 5;
        surface.lineCap = 'round';
        surface.beginPath();
        surface.moveTo(last[0], last[1]);
        surface.lineTo(x, y);
        surface.stroke();
        last = [x, y];
      };
      canvas.addEventListener('pointerdown', ev => {
        if (!ctx.live) return;
        drawing = true; last = point(ev);
        ctx.fire('OnButtonClick');
      });
      canvas.addEventListener('pointermove', stroke);
      for (const up of ['pointerup', 'pointercancel', 'pointerleave']) canvas.addEventListener(up, () => { drawing = false; });
      const node = gEl('div', { class: 'us-el-drawing-wrap' }, canvas);
      node.clear = () => { if (surface && surface.clearRect) surface.clearRect(0, 0, canvas.width, canvas.height); };
      return node;
    },
    show(node) {
      // Displaying onto a drawing clears it, which is the only thing a value can mean
      // here. It is worth saying rather than leaving the element silently inert.
      if (typeof node.clear === 'function') node.clear();
    }
  },

  /* -------------------------------------------------------------- Input (7) */
  /* ------------------------------------------------------------ Input (6) */
  {
    type: 'text-input', name: 'Text Box', glyph: 'Aa', group: 'Input', size: [210, 58],
    hint: 'Somebody types in it. Fires OnUserInput as they do, and SaveAs reads what is in it.',
    props: [text('label', 'Label', 'Your words'), text('placeholder', 'Placeholder', ''), bool('multiline', 'Several lines', false)],
    triggers: ['OnUserInput'],
    build(el, ctx) {
      const field = propOf(el, { k: 'multiline', def: false })
        ? gEl('textarea', { class: 'us-el-field', rows: 3, 'aria-label': String(propOf(el, { k: 'label', def: 'Your words' })) })
        : gEl('input', { type: 'text', class: 'us-el-field', 'aria-label': String(propOf(el, { k: 'label', def: 'Your words' })) });
      field.placeholder = String(propOf(el, { k: 'placeholder', def: '' }) || '');
      const node = gEl('div', { class: 'us-el-input' },
        gEl('span', { class: 'us-el-caption' }, String(propOf(el, { k: 'label', def: 'Your words' }))),
        field
      );
      node.field = field;
      if (ctx.live) {
        field.addEventListener('input', () => { ctx.setValue(field.value); ctx.fire('OnUserInput'); });
        field.addEventListener('change', () => { ctx.setValue(field.value); ctx.fire('OnUserInput'); });
      }
      return node;
    },
    show(node, value) { if (node.field) node.field.value = String(value); }
  },
  {
    type: 'number-input', name: 'Number Box', glyph: '12', group: 'Input', size: [190, 58],
    hint: 'A Text Box that only takes numbers. Fires OnUserInput, and Function.Add can work on it.',
    props: [text('label', 'Label', 'A number'), num('min', 'Smallest', 0, -1e9, 1e9), num('max', 'Largest', 100, -1e9, 1e9), num('step', 'Step', 1, -1000, 1000)],
    triggers: ['OnUserInput'],
    build(el, ctx) {
      // onChange is read when gameSlider is called, not when the slider moves, so it has
      // to be right the first time. In design mode ctx.live is false and it does nothing.
      const slider = gameSlider({
        label: String(propOf(el, { k: 'label', def: 'A number' })),
        min: Number(propOf(el, { k: 'min', def: 0 })),
        max: Number(propOf(el, { k: 'max', def: 100 })),
        step: Number(propOf(el, { k: 'step', def: 1 })) || 1,
        value: Number(propOf(el, { k: 'min', def: 0 })),
        onChange: v => { if (ctx.live) { ctx.setValue(String(v)); ctx.fire('OnUserInput'); } }
      });
      const node = gEl('div', { class: 'us-el-number' }, slider.el);
      node.field = { get value() { return slider.num; }, set value(v) { slider.value = v; } };
      return node;
    },
    show(node, value) { if (node.field) node.field.value = Number(value) || 0; }
  },
  {
    type: 'toggle', name: 'Toggle', glyph: '◐', group: 'Input', size: [170, 50],
    hint: 'On or off. Its value is the word "on" or the word "off", and it fires OnUserInput when it changes.',
    props: [text('label', 'Label', 'Switch'), bool('on', 'Starts on', false)],
    triggers: ['OnUserInput'],
    build(el, ctx) {
      let on = Boolean(propOf(el, { k: 'on', def: false }));
      const state = gEl('span', { class: 'us-toggle-state' }, on ? 'on' : 'off');
      const node = gEl('button', {
        type: 'button', class: 'us-el-toggle', role: 'switch', 'aria-checked': on ? 'true' : 'false',
        'aria-label': String(propOf(el, { k: 'label', def: 'Switch' }))
      }, gEl('span', { class: 'us-el-caption' }, String(propOf(el, { k: 'label', def: 'Switch' }))), state);
      node.field = { get value() { return on ? 'on' : 'off'; }, set value(v) { on = String(v) === 'on'; paint(); } };
      const paint = () => {
        state.textContent = on ? 'on' : 'off';
        node.setAttribute('aria-checked', on ? 'true' : 'false');
        node.dataset.on = on ? 'yes' : 'no';
      };
      node.addEventListener('click', () => {
        on = !on;
        paint();
        if (ctx.live) { ctx.setValue(on ? 'on' : 'off'); ctx.fire('OnUserInput'); }
      });
      paint();
      return node;
    },
    show(node, value) { if (node.field) node.field.value = value; }
  },
  {
    type: 'slider', name: 'Slider', glyph: '↔', group: 'Input', size: [230, 62],
    hint: 'A number you drag to. Fires OnUserInput, and its value is the number.',
    props: [text('label', 'Label', 'How much'), num('min', 'Smallest', 0, -1e9, 1e9), num('max', 'Largest', 100, -1e9, 1e9), num('step', 'Step', 1, -1000, 1000), colour('track', 'Track', '#8fc487')],
    triggers: ['OnUserInput'],
    build(el, ctx) {
      const slider = gameSlider({
        label: String(propOf(el, { k: 'label', def: 'How much' })),
        min: Number(propOf(el, { k: 'min', def: 0 })),
        max: Number(propOf(el, { k: 'max', def: 100 })),
        step: Number(propOf(el, { k: 'step', def: 1 })) || 1,
        value: Number(propOf(el, { k: 'min', def: 0 })),
        color: String(propOf(el, { k: 'track', def: '#8fc487' })),
        onChange: v => { if (ctx.live) { ctx.setValue(String(v)); ctx.fire('OnUserInput'); } }
      });
      const node = gEl('div', { class: 'us-el-slider' }, slider.el);
      node.field = { get value() { return slider.num; }, set value(v) { slider.value = v; } };
      return node;
    },
    show(node, value) { if (node.field) node.field.value = Number(value) || 0; }
  },
  {
    type: 'picker', name: 'Pill Picker', glyph: '⋯', group: 'Input', size: [250, 62],
    hint: 'Choose one of several, from pills rather than a dropdown. Fires OnUserInput with the pill you chose.',
    props: [text('label', 'Label', 'Pick one'), text('options', 'Choices, comma separated', 'one, two, three')],
    triggers: ['OnUserInput'],
    build(el, ctx) {
      const raw = String(propOf(el, { k: 'options', def: 'one, two, three' }));
      const choices = raw.split(',').map(s => s.trim()).filter(Boolean);
      const list = choices.length ? choices : ['one'];
      const tabs = gameTabs(list, list[0], value => { if (ctx.live) { ctx.setValue(String(value)); ctx.fire('OnUserInput'); } }, String(propOf(el, { k: 'label', def: 'Pick one' })));
      const node = gEl('div', { class: 'us-el-picker' }, tabs.el);
      node.field = { get value() { return tabs.value; }, set value(v) { if (typeof tabs.set === 'function') tabs.set(String(v)); } };
      return node;
    },
    show(node, value) { if (node.field) node.field.value = value; }
  },
  {
    type: 'swatch', name: 'Colour Swatch', glyph: '◧', group: 'Input', size: [210, 66],
    hint: 'Pick a colour. Fires OnUserInput with the hex, so a script can save it under a name.',
    props: [text('label', 'Label', 'Colour'), colour('colour', 'Starts at', '#e78167')],
    triggers: ['OnUserInput'],
    build(el, ctx) {
      const picker = gameColorPicker(String(propOf(el, { k: 'label', def: 'Colour' })), String(propOf(el, { k: 'colour', def: '#e78167' })), value => {
        if (ctx.live) { ctx.setValue(String(value)); ctx.fire('OnUserInput'); }
      });
      const node = gEl('div', { class: 'us-el-swatch' }, picker.el);
      node.field = { get value() { return picker.value; }, set value(v) { picker.value = v; } };
      return node;
    },
    show(node, value) { if (node.field) node.field.value = value; }
  },

  /* ------------------------------------------------------------ Display (5) */
  /* ------------------------------------------------------------ Display (4) */
  {
    type: 'label', name: 'Text Label', glyph: 'T', group: 'Display', size: [190, 34],
    hint: 'A line of text. A script can display onto it, which replaces what it says.',
    props: [text('text', 'Says', 'A label'), colour('ink', 'Ink', '#4f2f23')],
    triggers: [],
    build(el) {
      const node = displayNode('us-el-label', String(propOf(el, { k: 'text', def: 'A label' })));
      node.style.color = String(propOf(el, { k: 'ink', def: '#4f2f23' }));
      return node;
    },
    show(node, value) { node.textContent = String(value); }
  },
  {
    type: 'heading', name: 'Heading', glyph: 'H', group: 'Display', size: [260, 46],
    hint: 'A title. Bigger than a Text Label and nothing else.',
    props: [text('text', 'Says', 'A heading'), colour('ink', 'Ink', '#4f2f23')],
    triggers: [],
    build(el) {
      const node = gEl('h3', { class: 'us-el-heading' }, String(propOf(el, { k: 'text', def: 'A heading' })));
      node.style.color = String(propOf(el, { k: 'ink', def: '#4f2f23' }));
      return node;
    },
    show(node, value) { node.textContent = String(value); }
  },
  {
    type: 'list-box', name: 'List Box', glyph: '≡', group: 'Display', size: [230, 150],
    hint: 'Keeps every value displayed onto it, newest last, rather than replacing the last one. A White Box shows an answer; this shows a history of them.',
    props: [text('title', 'Title', 'Results'), num('keep', 'Rows to keep', 12, 1, 200)],
    triggers: [],
    build(el) {
      const rows = gEl('ol', { class: 'us-list-rows' });
      const node = gEl('div', { class: 'us-el-list' },
        gEl('span', { class: 'us-el-caption' }, String(propOf(el, { k: 'title', def: 'Results' }))),
        rows
      );
      node.rows = rows;
      node.push = value => {
        const keep = Number(propOf(el, { k: 'keep', def: 12 })) || 12;
        rows.append(gEl('li', {}, String(value)));
        while (rows.children.length > keep) rows.removeChild(rows.children[0]);
      };
      return node;
    },
    show(node, value) { if (typeof node.push === 'function') node.push(value); }
  },
  {
    type: 'progress', name: 'Progress Bar', glyph: '▬', group: 'Display', size: [240, 52],
    hint: 'A bar that fills. Displaying a number onto it fills it by that percentage.',
    props: [text('label', 'Label', 'Progress'), num('value', 'Starts at', 0, 0, 100), colour('fill', 'Fill', '#f7c46c')],
    triggers: [],
    build(el) {
      const fill = gEl('div', { class: 'us-progress-fill' });
      fill.style.background = String(propOf(el, { k: 'fill', def: '#f7c46c' }));
      const pct = gEl('span', { class: 'us-progress-pct' }, '0%');
      const node = gEl('div', { class: 'us-el-progress' },
        gEl('span', { class: 'us-el-caption' }, String(propOf(el, { k: 'label', def: 'Progress' }))),
        gEl('div', { class: 'us-progress-track', role: 'progressbar', 'aria-valuemin': '0', 'aria-valuemax': '100', 'aria-valuenow': '0' }, fill),
        pct
      );
      node.set = value => {
        const n = Number(value);
        const clamped = Number.isFinite(n) ? Math.max(0, Math.min(100, n)) : 0;
        fill.style.width = `${clamped}%`;
        pct.textContent = `${Math.round(clamped)}%`;
        const track = node.querySelector('.us-progress-track');
        if (track) track.setAttribute('aria-valuenow', String(Math.round(clamped)));
      };
      node.set(propOf(el, { k: 'value', def: 0 }));
      return node;
    },
    show(node, value) { if (typeof node.set === 'function') node.set(value); }
  },

  /* --------------------------------------------------------- Decoration (3) */
  /* ------------------------------------------------------------ Decoration (3) */
  {
    type: 'image-box', name: 'Picture Box', glyph: '▣', group: 'Decoration', size: [180, 140],
    hint: 'A picture, from a file on your device. Nothing leaves the browser: the image is read as a data URL and stored in the project, which is why a big picture makes a big project.',
    props: [text('alt', 'Described as', 'A picture'), { k: 'dataUrl', label: 'Picture', kind: 'image', def: '' }],
    triggers: ['OnButtonClick'],
    build(el, ctx) {
      const img = gEl('img', { class: 'us-el-image', alt: String(propOf(el, { k: 'alt', def: 'A picture' })) });
      const src = el.props && el.props.dataUrl;
      if (typeof src === 'string' && src.startsWith('data:image/')) img.src = src;
      else img.style.display = 'none';
      const node = gEl('div', { class: 'us-el-image-wrap' }, img);
      if (ctx.live) node.addEventListener('click', () => ctx.fire('OnButtonClick'));
      return node;
    },
    show(node, value) {
      const img = node.querySelector('.us-el-image');
      if (img && String(value).startsWith('data:image/')) { img.src = String(value); img.style.display = ''; }
    }
  },
  {
    type: 'divider', name: 'Divider', glyph: '—', group: 'Decoration', size: [240, 12],
    hint: 'A line, to put between two parts of a utility. It does nothing and cannot be scripted.',
    props: [num('thickness', 'Thickness', 4, 1, 24), colour('ink', 'Colour', '#4f2f23')],
    triggers: [],
    build(el) {
      const node = gEl('hr', { class: 'us-el-divider' });
      node.style.height = `${Number(propOf(el, { k: 'thickness', def: 4 })) || 4}px`;
      node.style.background = String(propOf(el, { k: 'ink', def: '#4f2f23' }));
      return node;
    }
  },
  {
    type: 'note', name: 'Sticky Note', glyph: '✐', group: 'Decoration', size: [170, 110],
    hint: 'A note to yourself about the utility. It is part of the design and not part of the utility: preview mode does not render it at all.',
    props: [text('text', 'Says', 'A note'), colour('face', 'Colour', '#ffe17d')],
    triggers: [],
    absentInPreview: true,
    build(el) {
      const node = gEl('div', { class: 'us-el-note' }, displayNode('us-note-text', String(propOf(el, { k: 'text', def: 'A note' }))));
      node.style.background = String(propOf(el, { k: 'face', def: '#ffe17d' }));
      return node;
    },
    show(node, value) { const t = node.querySelector('.us-note-text'); if (t) t.textContent = String(value); }
  }
];

export const STUDIO_TYPE_COUNT = STUDIO_ELEMENT_TYPES.length;

const BY_TYPE = new Map(STUDIO_ELEMENT_TYPES.map(t => [t.type, t]));

export function elementType(type) {
  return BY_TYPE.get(type) || null;
}

/** The palette, grouped the way the sidebar shows it. */
export function elementsByGroup() {
  return STUDIO_GROUPS.map(group => ({
    group,
    types: STUDIO_ELEMENT_TYPES.filter(t => t.group === group)
  })).filter(g => g.types.length);
}

/** The properties an element of this type carries when it is first dropped. */
export function defaultProps(type) {
  const spec = elementType(type);
  if (!spec) return {};
  const out = {};
  for (const p of spec.props) out[p.k] = p.def;
  return out;
}

/**
 * Every trigger this element can fire, and every one it cannot.
 *
 * The editor uses this to offer only the triggers that mean something on the element
 * being edited. A White Box has no trigger at all, and offering OnButtonClick on it would
 * be offering a button that can never be pressed.
 */
export function triggersFor(type) {
  const spec = elementType(type);
  return spec ? [...spec.triggers] : [];
}

/**
 * Which element types a script can address by name.
 *
 * `NameElementAs` works on any of them, so this is all of them — but a Divider and a
 * Sticky Note cannot be displayed onto in any useful way, and the editor says so rather
 * than letting somebody wire a result to a line.
 */
export function canDisplay(type) {
  const spec = elementType(type);
  return Boolean(spec && typeof spec.show === 'function');
}

export function typeNames() {
  return STUDIO_ELEMENT_TYPES.map(t => t.name);
}

/** What the sidebar shows next to an element: a glyph, a name and one line of hint. */
export function paletteEntry(type) {
  const spec = elementType(type);
  if (!spec) return null;
  return { type: spec.type, name: spec.name, glyph: spec.glyph, group: spec.group, hint: spec.hint, triggers: spec.triggers };
}

/** A sanity check the studio's own test runs: the table has to agree with itself. */
export function tableProblems() {
  const problems = [];
  const seen = new Set();
  for (const t of STUDIO_ELEMENT_TYPES) {
    if (seen.has(t.type)) problems.push(`${t.type} appears twice`);
    seen.add(t.type);
    if (!STUDIO_GROUPS.includes(t.group)) problems.push(`${t.type} is in a group the sidebar does not list: ${t.group}`);
    if (typeof t.build !== 'function') problems.push(`${t.type} has no build`);
    if (!t.name || !t.glyph || !t.hint) problems.push(`${t.type} is missing a name, glyph or hint`);
    if (!Array.isArray(t.size) || t.size.length !== 2) problems.push(`${t.type} has no size`);
    const keys = t.props.map(p => p.k);
    if (new Set(keys).size !== keys.length) problems.push(`${t.type} repeats a property key`);
    for (const p of t.props) {
      if (p.def === undefined) problems.push(`${t.type}.${p.k} has no default`);
      if (!['text', 'number', 'colour', 'toggle', 'image'].includes(p.kind)) problems.push(`${t.type}.${p.k} has a kind the inspector cannot draw: ${p.kind}`);
    }
  }
  return problems;
}


/**
 * What an input element holds before anybody has touched it.
 *
 * A script that reads a Number Box has to get the number the box is *showing*, and
 * without this it got nothing at all: the runtime learns an input's value when the
 * input fires, so a freshly opened utility had two boxes on screen reading 0 and two
 * names with no value behind them. An example calculator that adds blanks is worse
 * than no example, because it reads as broken rather than as unfinished.
 *
 * Each answer is whatever the element's own `build` starts the control at, read from
 * the same property, so the two cannot disagree: a slider starts at its smallest, a
 * picker starts at its first pill, a toggle starts on or off as declared.
 *
 * Display and Decoration elements are deliberately absent — they hold text, and the
 * runtime already reads `props.text` for those.
 */
export function elementStartValue(el) {
  const props = (el && el.props) || {};
  const num = (k, d) => { const n = Number(props[k]); return Number.isFinite(n) ? n : d; };
  switch (el && el.type) {
    case 'counter': return String(num('start', 0));
    case 'number-input':
    case 'slider': return String(num('min', 0));
    case 'toggle': return props.on ? 'on' : 'off';
    case 'text-input': return '';
    case 'file-box': return '';
    case 'swatch': return String(props.colour || '#e78167');
    case 'picker': {
      const choices = String(props.options || 'one, two, three').split(',').map(s => s.trim()).filter(Boolean);
      return choices.length ? choices[0] : 'one';
    }
    default: return undefined;
  }
}
