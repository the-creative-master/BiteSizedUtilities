/**
 * The kitchen design: the cupboard wall, and the two spans the skin needs.
 *
 * The module is tested for real — a stub `documentElement`, a stub localStorage, the
 * four states a preference can be in — because everything about this feature hangs on
 * one attribute being present or absent. The two markup helpers in `app.js` are extracted
 * from the file and *run*, rather than pattern-matched, because the claim that matters is
 * about rendered text: an element that gains a span must still say exactly what it said
 * before, and no amount of matching a string against a regex proves that.
 *
 * `app.js` itself is not importable (it touches the document at boot), so the helpers are
 * lifted out with their own `esc` and evaluated. That is a deliberate trade: the functions
 * are self-contained and small, so the extraction is honest, and the alternative — a prose
 * pin — would only prove the file still contains a sentence.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  applyKitchenDesign, CUPBOARD_WALL, DEFAULT_KITCHEN_DESIGN, getKitchenDesign,
  isCupboardWall, KITCHEN_DESIGN_LS_KEY, KITCHEN_DESIGNS, kitchenDesignLabel, kitchenDesignOn, setKitchenDesign
} from '../kitchen-design.js';

const appSrc = fs.readFileSync('app.js', 'utf8');
const cssSrc = fs.readFileSync('style.css', 'utf8');

/** A page with no history: nothing stored, and an `<html>` that only holds datasets. */
function bareDoc(stored) {
  const kv = new Map(Object.entries(stored || {}));
  const savedGlobal = globalThis.localStorage;
  globalThis.localStorage = {
    getItem: k => (kv.has(k) ? kv.get(k) : null),
    setItem: (k, v) => kv.set(k, String(v)),
    removeItem: k => kv.delete(k)
  };
  return {
    doc: { documentElement: { dataset: {} } },
    kv,
    restore: () => { globalThis.localStorage = savedGlobal; }
  };
}

/** Pull `esc` and one named function out of app.js and hand back the live thing. */
function fromApp(name) {
  const escLine = appSrc.split('\n').find(l => l.startsWith('const esc = '));
  assert.ok(escLine, 'app.js declares its escaper at top level, so this can borrow it');
  const at = appSrc.indexOf(`function ${name}(`);
  assert.ok(at > 0, `${name} is a top-level function in app.js`);
  const body = appSrc.slice(at, appSrc.indexOf('\n}', at) + 2);
  return new Function(`${escLine}\n${body}\nreturn ${name};`)();
}

const signHeadingHTML = fromApp('signHeadingHTML');
const cupboardLabelHTML = fromApp('cupboardLabelHTML');

/** What the browser would report for `textContent` of the markup a helper returns. */
function asText(html) {
  return html.replace(/<[^>]*>/g, '').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'");
}

/* ------------------------------- the preference ------------------------------- */

test('the wall is up unless somebody said otherwise', () => {
  const { restore } = bareDoc({});
  try {
    assert.equal(getKitchenDesign(), CUPBOARD_WALL,
      'a kitchen with no stored choice wears the design — asked for in as many words');
    assert.equal(isCupboardWall(), true);
    assert.equal(kitchenDesignLabel(), 'The Old Wall', 'and the row says what it is showing');
  } finally { restore(); }
});

test('an explicit choice is kept, and an unknown one is not treated as a request', () => {
  const off = bareDoc({ [KITCHEN_DESIGN_LS_KEY]: 'as-shipped' });
  try {
    assert.equal(getKitchenDesign(), 'as-shipped', 'the plain kitchen is a real option');
    assert.equal(isCupboardWall('as-shipped'), false);
    assert.equal(kitchenDesignLabel('as-shipped'), 'As Shipped');
  } finally { off.restore(); }

  const junk = bareDoc({ [KITCHEN_DESIGN_LS_KEY]: 'purple-doors' });
  try {
    assert.equal(getKitchenDesign(), DEFAULT_KITCHEN_DESIGN,
      'a hand-edited key falls back to the default rather than to nothing: nobody asked to lose the wall');
  } finally { junk.restore(); }
});

test('the choice is written once, and refused if it is not one this module knows', () => {
  const { kv, restore } = bareDoc({});
  try {
    assert.equal(setKitchenDesign('as-shipped'), 'as-shipped');
    assert.equal(kv.get(KITCHEN_DESIGN_LS_KEY), 'as-shipped', 'and the return is the value stored, not whether storing worked');
    assert.equal(setKitchenDesign('purple-doors'), CUPBOARD_WALL,
      'an unknown id comes back as the default, so a caller cannot apply a state with no rules');
    assert.equal(kv.get(KITCHEN_DESIGN_LS_KEY), CUPBOARD_WALL);
    assert.equal(KITCHEN_DESIGNS.length, 2, 'and the list this refuses against is the list the stylesheet has rules for');
  } finally { restore(); }
});

test('a storage that will not write is still honoured for this page', () => {
  const savedGlobal = globalThis.localStorage;
  globalThis.localStorage = {
    getItem: () => { throw new Error('blocked'); },
    setItem: () => { throw new Error('QuotaExceededError'); }
  };
  try {
    assert.equal(getKitchenDesign(), DEFAULT_KITCHEN_DESIGN, 'reading a blocked storage is "nobody chose"');
    assert.equal(setKitchenDesign('as-shipped'), 'as-shipped', 'and a failed write still hands back the choice');
  } finally { globalThis.localStorage = savedGlobal; }
});

/* --------------------------------- the attribute -------------------------------- */

test('the skin is one attribute, put on or taken off', () => {
  const on = bareDoc({});
  const off = bareDoc({ [KITCHEN_DESIGN_LS_KEY]: 'as-shipped' });
  try {
    const a = { documentElement: { dataset: {} } };
    applyKitchenDesign(a, CUPBOARD_WALL);
    assert.equal(a.documentElement.dataset.design, CUPBOARD_WALL, 'on writes it');
    assert.equal(kitchenDesignOn(a), true);

    applyKitchenDesign(a, 'as-shipped');
    assert.equal('design' in a.documentElement.dataset, false,
      'off removes the attribute rather than writing a second value, so the stylesheet knows one spelling');

    // A page of its own, with a storage of its own that holds nothing: the two stubs above
    // are stacked, and a default-argument read has to come from a kitchen nobody chose in.
    const fresh = bareDoc({});
    const b = { documentElement: { dataset: {} } };
    try {
      applyKitchenDesign(b);
      assert.equal(b.documentElement.dataset.design, CUPBOARD_WALL, 'with no argument it reads the preference');
    } finally { fresh.restore(); }
    assert.equal(kitchenDesignOn(), false, 'and a page with no document is a page without the wall');
    assert.equal(applyKitchenDesign(undefined, CUPBOARD_WALL), CUPBOARD_WALL,
      'a document that is not there is answered with the design asked for, not a crash');
  } finally { on.restore(); off.restore(); }
});

/* --------------------------------- the markup --------------------------------- */

test('the gold second line adds a span and no words', () => {
  const html = signHeadingHTML('Bite Sized Utilities', true);
  assert.match(html, /^Bite Sized <span class="sign-heading-accent">Utilities<\/span>$/,
    'the seam falls between the two lines, with the space kept on the first');
  assert.equal(asText(html), 'Bite Sized Utilities', 'and the heading still says exactly the title');

  assert.equal(signHeadingHTML('Base64 Studio', false), 'Base64 Studio',
    'a utility signboard asked plainly is untouched — no tool gets a decoration it did not ask for');
  assert.equal(signHeadingHTML('Waffle', true), 'Waffle',
    'a one-word title has no last word to lift out');
  assert.equal(asText(signHeadingHTML('Bite <Sized> "Utils"', true)), 'Bite <Sized> "Utils"',
    'and the split escapes, since it is cutting up a string that came from a translated table');
});

test('the ampersand is gold, escaped, and not one letter longer than the name', () => {
  const html = cupboardLabelHTML('Math & Numbers');
  assert.equal(html, 'Math <span class="cupboard-amp">&amp;</span> Numbers');
  assert.equal(asText(html), 'Math & Numbers', 'read back as text it is still the name');

  assert.equal(cupboardLabelHTML('Fidgets & Gimmicks & More'),
    'Fidgets <span class="cupboard-amp">&amp;</span> Gimmicks &amp; More',
    'only the first is lifted, and the rest of the entity survives uncut');
  assert.equal(cupboardLabelHTML('Games'), 'Games', 'a name with no ampersand is not rewritten');
  assert.equal(cupboardLabelHTML('Art & <Coloring>'), 'Art <span class="cupboard-amp">&amp;</span> &lt;Coloring&gt;',
    'escaping happens before the split, so an ampersand cannot be cut in half and a tag cannot be built');
});

/* --------------------------------- the wiring --------------------------------- */

test('the design is read before the first paint and offered in both kitchens', () => {
  const boot = appSrc.indexOf('applyKitchenDesign(document);');
  const firstRender = appSrc.indexOf("$('#main').innerHTML");
  assert.ok(boot > 0, 'the boot line is there');
  assert.ok(boot < firstRender,
    'and it runs before anything is drawn, so a wall is not painted and then replaced');

  const row = appSrc.indexOf('id="settings-design-toggle"');
  assert.ok(row > 0, 'Settings carries the switch');
  assert.equal(appSrc.split('id="settings-design-toggle"').length - 1, 1, 'once');
  assert.ok(!appSrc.slice(appSrc.lastIndexOf('const settingsModalHTML', 0), row).includes('BACKUP_BUILD'),
    'the row is not behind the backup-build gate: the downloaded kitchen gets the same wall');
  assert.match(appSrc, /\$\('#settings-design-toggle'\)\?\.addEventListener\('click'/,
    'and it is wired, not merely drawn');
  assert.match(appSrc, /function syncKitchenDesignUI\(\)/,
    'with the same keep-in-step helper the sound and potato rows use, so the label tells the truth after a flip');
});

test('the skin is rules behind one attribute, and nothing at all without it', () => {
  const from = cssSrc.indexOf('THE CUPBOARD WALL');
  const to = cssSrc.indexOf('Potato mode —', from);
  assert.ok(from > 0 && to > from,
    'the skin sits before the potato section, which reads everything below its own marker as its own');
  const block = cssSrc.slice(from, to);
  assert.ok(block.length > 200, 'the section exists at the end of the stylesheet');
  const selectors = [...block.matchAll(/^(\s*[^\s/*][^{}\n]*)\s*\{$/gm)].map(m => m[1].trim()).filter(Boolean);
  assert.ok(selectors.length >= 8, `the block has rules to check, and found ${selectors.length}`);
  for (const sel of selectors) {
    assert.match(sel, /^html\[data-design="cupboard-wall"\]/,
      `${sel.split(' ')[0]} … is gated on the attribute, so turning the design off leaves nothing behind`);
  }
  for (const cls of ['--wall-gold', 'sign-heading-accent', 'cupboard-amp', 'choose-pill::before', 'cupboard-frame::after']) {
    assert.ok(block.includes(cls), `and the block is what draws ${cls.split('::')[0]}`);
  }
  assert.equal(cssSrc.split('data-design').length - 1, selectors.length + 1,
    'the attribute is spelled only inside this block, once per selector');
});
