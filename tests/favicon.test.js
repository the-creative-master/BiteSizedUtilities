/**
 * The tab icon, which is Sir Waffle and not a drawing of a letter.
 *
 * The icon this replaced was a green rounded square with a letterform in it, from a
 * prototype that predates the kitchen, and its green appears nowhere in the
 * stylesheet — it had drifted all the way out of the product while staying on every
 * tab it was open in. The replacement is a function in the module that draws the
 * mascot, and the file on disk is that function's output, so the two are checked
 * against each other here rather than being trusted to agree.
 *
 * Run as source and as geometry: the source assertions say the file and the function
 * are the same bytes and that the palette is the mascot's, and the geometry ones say
 * the drawing actually fits the box it is served in, which is the failure a favicon
 * has that nothing else in here has — it is read at sixteen pixels, where a stroke
 * hanging off the edge is a flat side on a round thing.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { JSDOM } from 'jsdom';
import { waffleFaviconSVG, waffleMascotSVG } from '../icons-25d.js';

const FILE = 'public/favicon.svg';
const onDisk = fs.readFileSync(FILE, 'utf8');
/*
  There are two files with this name and only one of them is served, which is the bug this
  second constant exists to catch. `index.html` says `./favicon.svg`, and a relative asset
  in an HTML entry is resolved by the bundler against the *project root*, not against
  `public/` — `public/` is what gets copied verbatim for anything the bundler does not
  resolve, which at runtime is the same URL but a different file on disk. The root copy has
  been there since the first commit and is a dark-green placeholder, so the first version
  of this test read `public/favicon.svg`, found the drawing it wanted, and passed while the
  built kitchen served somebody else's icon in the tab.
*/
const ROOT_FILE = 'favicon.svg';
const servedFromRoot = fs.readFileSync(ROOT_FILE, 'utf8');
const indexHtml = fs.readFileSync('index.html', 'utf8');
const manifest = JSON.parse(fs.readFileSync('public/manifest.webmanifest', 'utf8'));
const BOX = 64;

const doc = new JSDOM(onDisk, { contentType: 'image/svg+xml' }).window.document;
const root = doc.documentElement;

test('the file served is the function, byte for byte', () => {
  assert.equal(onDisk, waffleFaviconSVG(),
    'public/favicon.svg is waffleFaviconSVG() and nothing else, so the tab icon cannot drift from the mascot module that draws it');
  assert.equal(waffleFaviconSVG(), waffleFaviconSVG(), 'and it is a function of nothing at all: two calls agree');
  assert.equal(waffleFaviconSVG.length, 0, 'it takes no arguments, so there is no way to ask it for a second icon');
  const src = fs.readFileSync('icons-25d.js', 'utf8');
  const body = src.slice(src.indexOf('export function waffleFaviconSVG'));
  assert.ok(!body.slice(0, body.indexOf('export function cupboardIconSVG')).includes('Math.random'),
    'and it rolls no dice, which is the rule the mascot itself was brought under in 1.4.1');
});

test('it is the dressed mascot reduced, in the mascot\u2019s own palette', () => {
  assert.equal(root.getAttribute('viewBox'), `0 0 ${BOX} ${BOX}`, 'a square box, because a tab is square');
  const mascot = waffleMascotSVG('waffle-svg');
  for (const [what, colour] of [
    ['the ink every line is drawn in', '#4f2f23'],
    ['the golden waffle', '#f7c46c'],
    ['the beanie', '#e0574f'],
    ['its stripe', '#4f9d63'],
    ['the brim and the pom-pom', '#fff8eb']
  ]) {
    assert.ok(onDisk.includes(colour), `${what} is ${colour}`);
    assert.ok(mascot.includes(colour), `and ${colour} is the mascot's own ${what}, not a second guess at it`);
  }
  assert.equal(doc.querySelectorAll('circle').length, 5,
    'the pom-pom, two pupils and the two highlights that make them eyes rather than holes');
  assert.equal(doc.querySelectorAll('rect').length, 2, 'the waffle and the brim');
  assert.equal(doc.querySelectorAll('path').length, 3, 'the crown, the stripe and the smile');
  assert.ok(!onDisk.includes('344c3d'), 'the prototype green is gone from the icon');
  assert.ok(!fs.readFileSync('public/manifest.webmanifest', 'utf8').includes('344c3d'),
    'and from the manifest that ships beside it');
});

test('every stroke stays inside the box it is served in', () => {
  // The failure this catches is invisible in the source and obvious on a tab: a shape
  // drawn to the edge with a stroke centred on that edge loses half the stroke, so a
  // round pom-pom grows a flat top. Half the stroke width has to fit inside the box.
  const shapes = [...doc.querySelectorAll('circle, rect, ellipse')];
  assert.ok(shapes.length >= 7, `the icon is made of shapes this can measure (${shapes.length})`);
  for (const el of shapes) {
    const sw = Number(el.getAttribute('stroke-width') || 0) / 2;
    let lo, hi, lo2, hi2;
    if (el.tagName === 'circle' || el.tagName === 'ellipse') {
      const cx = Number(el.getAttribute('cx')), cy = Number(el.getAttribute('cy'));
      const rx = Number(el.getAttribute('r') ?? el.getAttribute('rx'));
      const ry = Number(el.getAttribute('r') ?? el.getAttribute('ry'));
      lo = cx - rx - sw; hi = cx + rx + sw; lo2 = cy - ry - sw; hi2 = cy + ry + sw;
    } else {
      const x = Number(el.getAttribute('x')), y = Number(el.getAttribute('y'));
      lo = x - sw; hi = x + Number(el.getAttribute('width')) + sw;
      lo2 = y - sw; hi2 = y + Number(el.getAttribute('height')) + sw;
    }
    for (const [what, v] of [['left', lo], ['right', hi], ['top', lo2], ['bottom', hi2]]) {
      assert.ok(v >= 0 && v <= BOX, `${el.tagName} stays inside the box on its ${what} (${v})`);
    }
  }
  for (const d of [...doc.querySelectorAll('path')].map(p => p.getAttribute('d'))) {
    for (const n of d.match(/-?\d+(\.\d+)?/g).map(Number)) {
      assert.ok(n >= 0 && n <= BOX, `no path coordinate leaves the box (${n} in "${d.slice(0, 32)}…")`);
    }
  }
});

test('the pages that serve it point at it, and agree on the colour of the tab', () => {
  assert.match(indexHtml, /<link rel="icon" href="\.\/favicon\.svg" type="image\/svg\+xml">/,
    'index.html links the icon by the one URL both files answer to');
  assert.equal(servedFromRoot, onDisk,
    'and the root copy the bundler actually resolves is the same drawing as the public one it copies, so the tab and the installed icon cannot disagree');
  assert.equal(servedFromRoot, waffleFaviconSVG(),
    'which is to say the file that is served is the function too, not only the file that is copied');
  assert.equal(manifest.icons.length, 1, 'the manifest names one icon');
  assert.equal(manifest.icons[0].src, './favicon.svg', 'and it is the same file');
  assert.equal(manifest.icons[0].type, 'image/svg+xml');
  const meta = /<meta name="theme-color" content="(#[0-9a-f]{6})"/i.exec(indexHtml);
  assert.ok(meta, 'index.html declares a theme colour');
  assert.equal(manifest.theme_color, meta[1],
    'the manifest and the page agree on the colour the tab is painted, which is the disagreement the prototype left behind');
});
