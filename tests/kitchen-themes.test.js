/**
 * The kitchen themes, as a list in app.js and as rules in style.css.
 *
 * A theme is two files agreeing: the id in `KITCHEN_THEMES` is what the settings
 * button writes to `<html data-kitchen-theme>`, and the CSS is what that attribute
 * then selects. Neither half can see the other, so the failure this suite exists for
 * is the easy one to ship — a theme added to the list and not to the stylesheet,
 * which renders as a button that changes a colour nobody defined and so does
 * nothing at all. It looks fine in the settings modal, because the modal only ever
 * reads the list.
 *
 * So every id is checked against the CSS rather than against a count, and the checks
 * are about what a person would see: a base colour, a lattice tile in that same
 * colour, a colour no other theme is already using, and — for the dark ones — the
 * speech bubble's hard shadow darkened with the rest of it.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const appSrc = fs.readFileSync('app.js', 'utf8');
const css = fs.readFileSync('style.css', 'utf8');

/** The theme list, read out of app.js rather than restated here. */
function themesFromSource() {
  const start = appSrc.indexOf('const KITCHEN_THEMES = [');
  assert.ok(start > -1, 'app.js has a KITCHEN_THEMES list');
  const end = appSrc.indexOf('];', start);
  const body = appSrc.slice(start, end);
  const found = [...body.matchAll(/\{\s*id:\s*'([^']+)',\s*label:\s*'([^']+)'\s*\}/g)];
  assert.ok(found.length >= 8, `the list parses, and holds ${found.length} themes`);
  return found.map(m => ({ id: m[1], label: m[2] }));
}

const THEMES = themesFromSource();
const IDS = THEMES.map(t => t.id);

/** Relative luminance, 0 (black) to 1 (white), from a six-digit hex colour. */
function luminance(hex) {
  const clean = hex.replace('#', '');
  const [r, g, b] = [0, 2, 4].map(i => parseInt(clean.slice(i, i + 2), 16) / 255)
    .map(v => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** The `--waffle-base` a theme declares, or null if it declares nothing. */
function baseOf(id) {
  const rule = new RegExp(`html\\[data-kitchen-theme="${id}"\\]\\s*\\{[^}]*--waffle-base:\\s*(#[0-9a-fA-F]{6})`);
  const m = rule.exec(css);
  return m ? m[1] : null;
}

/** The tile colours a theme's lattice is drawn in, or null if it has no tile. */
function tileOf(id) {
  const rule = new RegExp(`html\\[data-kitchen-theme="${id}"\\] \\.waffle-grid-layer \\{([^}]*)\\}`);
  const m = rule.exec(css);
  if (!m) return null;
  const block = m[1];
  const bg = /background-color:\s*(#[0-9a-fA-F]{6})/.exec(block);
  // The tile is a data URI, so its colours are percent-encoded: %23 is the '#'.
  const fill = /fill='%23([0-9a-fA-F]{6})'/.exec(block);
  // The width is not fixed: mintchoco's lattice is a chocolate brown at 5 and 45%
  // opacity, so what has to hold is that there is a lattice colour, not that every
  // theme draws it the same weight.
  const lattice = /stroke='%23([0-9a-fA-F]{6})' stroke-width='\d+'/.exec(block);
  assert.ok(bg && fill && lattice, `the ${id} tile has a background, a fill and a lattice`);
  return { background: bg[1], fill: `#${fill[1]}`, lattice: `#${lattice[1]}` };
}

test('the list is a list of kitchens, and every theme in it has a colour behind it', () => {
  assert.equal(IDS.length, 14, 'fourteen themes on offer');
  assert.equal(new Set(IDS).size, IDS.length, 'and no id appears twice');
  assert.equal(IDS[0], 'butter', 'the first is the default the kitchen opens in');

  /*
    Butter is the one theme with no CSS of its own, and that is not a gap: it is the
    palette the stylesheet is written in, so there is nothing to override. Every
    other theme has to bring its own colour, because the attribute selector is the
    only thing standing between it and butter.
  */
  for (const id of IDS.slice(1)) {
    assert.ok(baseOf(id), `${id} declares a --waffle-base, so picking it changes something`);
    assert.ok(tileOf(id), `${id} recolours the lattice tile as well, not just the flat colour behind it`);
  }
  assert.equal(baseOf('butter'), null, 'and butter needs no override, being the palette everything else is written against');
});

test('no two themes are the same colour, and no tile is drawn in another theme\u2019s', () => {
  const bases = new Map();
  for (const id of IDS) {
    const base = baseOf(id);
    if (!base) continue;
    assert.ok(!bases.has(base.toLowerCase()),
      `${id} and ${bases.get(base.toLowerCase())} would look identical on screen`);
    bases.set(base.toLowerCase(), id);
  }
  assert.equal(bases.size, IDS.length - 1, 'every theme but the default has a colour of its own');

  for (const id of IDS.slice(1)) {
    const tile = tileOf(id);
    const base = baseOf(id);
    assert.equal(tile.fill.toLowerCase(), base.toLowerCase(),
      `${id}\u2019s tile is filled with ${id}\u2019s own base colour — a tile left in the previous theme\u2019s colour reads as a bug`);
    assert.equal(tile.background.toLowerCase(), base.toLowerCase(),
      `and the flat colour under the tile matches too, so a slow paint cannot flash a different theme`);
    assert.notEqual(tile.lattice.toLowerCase(), base.toLowerCase(),
      `${id}\u2019s lattice is a different shade from its base, or there would be nothing to see`);
  }
});

test('a dark theme takes its speech bubble\u2019s shadow with it, and a light one is left alone', () => {
  const dark = IDS.filter(id => baseOf(id) && luminance(baseOf(id)) < 0.2);
  const light = IDS.filter(id => baseOf(id) && luminance(baseOf(id)) >= 0.2);
  assert.ok(dark.length >= 3,
    `at least three dark themes, because one is a night mode and three is a choice: ${dark.join(', ')}`);
  assert.ok(light.length >= 8, `and the kitchen is still mostly light: ${light.length} of them`);

  for (const id of dark) {
    // The bubble's shadow is a hard offset block in the house style, and against a
    // dark tile a pale one looks like a mis-drawn edge rather than like a shadow.
    const rule = new RegExp(`html\\[data-kitchen-theme="${id}"\\] \\.waffle-speech,[\\s\\S]{0,120}?box-shadow: 0 5px 0 (#[0-9a-fA-F]{6})`);
    const m = rule.exec(css);
    assert.ok(m, `${id} is dark, so it darkens the speech bubble's hard shadow too`);
    assert.ok(luminance(m[1]) < luminance(baseOf(id)),
      `and darkens it: ${m[1]} against a base of ${baseOf(id)}`);
    assert.match(css, new RegExp(`html\\[data-kitchen-theme="${id}"\\] \\.english-device-note`),
      `${id} covers the device note as well, which sits on the same tile`);
  }
  for (const id of light) {
    assert.doesNotMatch(css, new RegExp(`html\\[data-kitchen-theme="${id}"\\] \\.waffle-speech`),
      `${id} is light and leaves the bubble's shadow alone, rather than carrying a rule it does not need`);
  }
});

test('every theme is named the way the others are, and the labels are all different', () => {
  for (const { id, label } of THEMES) {
    // An emoji and a name, because the settings row is a strip of buttons and the
    // emoji is what makes twelve of them scannable at a glance.
    // Any emoji, not one block of them: the coffee cup on Espresso Bar is U+2615,
    // which lives in Miscellaneous Symbols and would fail a range drawn around the
    // food emojis however natural that range looks from the other thirteen.
    assert.match(label, /^\p{Extended_Pictographic}\u{FE0F}?\s+\S/u, `${id} is labelled with an emoji and a name: ${label}`);
    assert.ok(label.length <= 24, `${id}\u2019s label fits a button: ${label}`);
  }
  const labels = THEMES.map(t => t.label);
  assert.equal(new Set(labels).size, labels.length, 'and no two buttons in the row read the same');
});

test('a stored theme that is not on the list falls back instead of rendering nothing', () => {
  // The attribute is written straight from storage, so a theme removed in a later
  // release would otherwise leave the kitchen styled by a selector that matches
  // nothing — which is butter by accident, and by accident is not the same as by
  // design.
  assert.match(appSrc, /storage\.get\('bite-kitchen-theme', 'butter'\)/, 'the stored value is read with butter as its default');
  assert.match(appSrc, /if \(!KITCHEN_THEMES\.some\(t => t\.id === kitchenTheme\)\) kitchenTheme = 'butter';/,
    'and a stored id that is not on the list is checked against the list, not trusted');
  assert.ok(IDS.includes('butter'), 'which is a theme that really exists');
});

test('the README counts the themes the way the kitchen does', () => {
  /*
    The README said nine themes while the kitchen had eight, and nothing noticed,
    because a number in prose is the easiest thing in a repository to leave behind.
    So the count is read out of both and compared, in whichever spelling each line
    uses — digits in the highlights, a word in the settings list.
  */
  const readme = fs.readFileSync('README.md', 'utf8');
  const WORDS = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9,
    ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16,
    seventeen: 17, eighteen: 18, nineteen: 19, twenty: 20 };
  const claims = [...readme.matchAll(/(\d+|\w+) kitchen themes/g)];
  assert.ok(claims.length >= 2, `the README mentions the theme count in both places it lists features: ${claims.length}`);
  for (const m of claims) {
    const n = WORDS[m[1].toLowerCase()] ?? Number(m[1]);
    assert.equal(n, IDS.length, `the README says ${m[1]} kitchen themes and the kitchen has ${IDS.length}`);
  }
});

test('the settings row is built from the list, so a theme cannot be on one side of it only', () => {
  assert.match(appSrc, /themeList\.innerHTML = KITCHEN_THEMES\.map/,
    'the buttons are generated from the same list the fallback checks');
  assert.match(appSrc, /data-pick-theme="\$\{t\.id\}"/, 'each one carries its own id');
  assert.match(appSrc, /document\.documentElement\.dataset\.kitchenTheme = kitchenTheme;/,
    'and picking one writes the attribute the CSS selects on');
  assert.match(appSrc, /storage\.set\('bite-kitchen-theme', kitchenTheme\);/, 'which is remembered for next time');
  const written = appSrc.match(/dataset\.kitchenTheme = /g) || [];
  // 1.4.10 added two more writers: saving a mixed theme wears it, and
  // forgetting one hands the kitchen back to Butter. Four in all, and
  // every one of them is a place a person asked for a colour change.
  assert.equal(written.length, 4, 'written on boot, on pick, on save and on forget — nowhere else that could disagree');
});
