// A ReferenceError is not a syntax error. `node --check` passes it, the build
// minifies it, and it only fires when the line runs — so 1.3.1 shipped a WLlama
// path that threw `mmprojUrl is not defined` on every single turn, text turns
// included, and nothing in 500+ tests noticed, because every one of them read
// source instead of running it. A real browser found it in one attempt.
//
// This file is the check that source-reading cannot do on its own: it finds
// names declared inside a nested function body and referenced in the enclosing
// one, which is a guaranteed ReferenceError at runtime.
//
// It tests itself first. A scanner that reports a clean bill of health for the
// bug it was written to catch is worse than no scanner — the first version of
// this one did exactly that, because a signature like
// `export async function f({ a, b = [] }, opts) {` defeats any pattern that
// assumes `\([^()]*\)`, so it never saw the outer function at all. The fixtures
// below are why the matching is done with counters rather than one regex.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

/* ------------------------------- the scanner ------------------------------- */

/**
 * Blank out comments and string literals, keeping every offset and newline, so
 * brace matching cannot be fooled by a `}` inside a string and a finding can
 * still quote the real line it came from. Code inside a template's `${…}` is
 * kept, because a use in there is a real use.
 */
function sanitize(src) {
  const out = [];
  const n = src.length;
  let i = 0;
  const blank = (from, to) => {
    for (let k = from; k < to; k++) out.push(src[k] === '\n' ? '\n' : ' ');
  };
  while (i < n) {
    const c = src[i];
    if (c === '/' && src[i + 1] === '/') {
      let j = src.indexOf('\n', i);
      j = j < 0 ? n : j;
      blank(i, j);
      i = j;
      continue;
    }
    if (c === '/' && src[i + 1] === '*') {
      let j = src.indexOf('*/', i + 2);
      j = j < 0 ? n : j + 2;
      blank(i, j);
      i = j;
      continue;
    }
    if (c === '"' || c === "'") {
      let j = i + 1;
      while (j < n) {
        if (src[j] === '\\') { j += 2; continue; }
        if (src[j] === c) { j++; break; }
        if (src[j] === '\n') break;
        j++;
      }
      blank(i, j);
      i = j;
      continue;
    }
    if (c === '`') {
      out.push(' ');
      i++;
      let depth = 0;
      while (i < n) {
        if (depth === 0 && src[i] === '`') { out.push(' '); i++; break; }
        if (src[i] === '$' && src[i + 1] === '{') { out.push('  '); i += 2; depth++; continue; }
        if (depth > 0 && src[i] === '}') { out.push(' '); i++; depth--; continue; }
        if (depth > 0) { out.push(src[i]); i++; continue; }
        out.push(src[i] === '\n' ? '\n' : ' ');
        i++;
      }
      continue;
    }
    if (c === '/' && canStartRegex(out)) {
      // A regex literal. Not distinguished from division by guessing at the
      // pattern itself — only by what came before the slash — and blanked like
      // any other literal, because `/["']/` would otherwise be read as the start
      // of a string that runs to the next quote and swallows half the file.
      let j = i + 1;
      let inClass = false;
      while (j < n) {
        const rc = src[j];
        if (rc === '\\') { j += 2; continue; }
        if (rc === '[') inClass = true;
        else if (rc === ']') inClass = false;
        else if (rc === '/' && !inClass) { j++; break; }
        else if (rc === '\n') break;
        j++;
      }
      while (j < n && /[a-z]/.test(src[j])) j++;   // flags
      blank(i, j);
      i = j;
      continue;
    }
    out.push(c);
    i++;
  }
  return out.join('');
}

/** True when a `/` at this point starts a regex rather than dividing anything. */
function canStartRegex(out) {
  let k = out.length - 1;
  while (k >= 0 && /\s/.test(out[k])) k--;
  if (k < 0) return true;
  const last = out[k];
  if ('(,=:[!&|?{};+-*%~^<>'.includes(last)) return true;
  // Only the tail matters, so never join the whole buffer: this runs per
  // character and the files are hundreds of thousands of them.
  const back = out.slice(Math.max(0, k - 12), k + 1).join('');
  return /(?:return|typeof|case|in|of|new|delete|void|do|else|yield|await)$/.test(back);
}

function matchClose(text, openAt, opener, closer) {
  let depth = 0;
  for (let i = openAt; i < text.length; i++) {
    if (text[i] === opener) depth++;
    else if (text[i] === closer) {
      depth--;
      if (depth === 0) return i;
    }
  }
  return -1;
}

const WS = ' \t\n';

/** Every function body, as { open, end, params }, found by counting brackets. */
function blocks(clean) {
  const n = clean.length;
  const heads = [];
  for (const m of clean.matchAll(/\bfunction\b/g)) {
    let i = m.index + m[0].length;
    while (i < n && (WS.includes(clean[i]) || /[\w$]/.test(clean[i]))) i++;
    if (i < n && clean[i] === '*') { i++; while (i < n && WS.includes(clean[i])) i++; }
    if (i < n && clean[i] === '(') {
      const close = matchClose(clean, i, '(', ')');
      if (close > 0) heads.push({ params: clean.slice(i + 1, close), at: close + 1 });
    }
  }
  for (const m of clean.matchAll(/=>/g)) {
    let i = m.index + 2;
    while (i < n && WS.includes(clean[i])) i++;
    if (i >= n || clean[i] !== '{') continue;
    const paren = clean.lastIndexOf('(', m.index);
    let params = '';
    if (paren >= 0) {
      const close = matchClose(clean, paren, '(', ')');
      if (close >= m.index - 1) params = clean.slice(paren + 1, close);
    }
    heads.push({ params, at: i });
  }
  const out = [];
  const seen = new Set();
  for (const h of heads) {
    let at = h.at;
    while (at < n && WS.includes(clean[at])) at++;
    if (at >= n || clean[at] !== '{') continue;
    const end = matchClose(clean, at, '{', '}');
    if (end < 0) continue;
    const key = `${at}:${end}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ open: at, end: end + 1, params: h.params });
  }
  return out.sort((a, b) => a.open - b.open);
}

function parentOf(span, all) {
  let best = null;
  for (const s of all) {
    if (s === span) continue;
    if (s.open <= span.open && s.end >= span.end) {
      if (!best || (s.end - s.open) < (best.end - best.open)) best = s;
    }
  }
  return best;
}

function paramNames(all) {
  const names = new Set();
  for (const b of all) {
    // Split on commas that are not inside a brace, so a destructured default
    // like `{ a, b = [] }` contributes `a` and `b` rather than one blob.
    let depth = 0;
    let cur = '';
    const parts = [];
    for (const ch of b.params) {
      if (ch === '{' || ch === '[') depth++;
      if (ch === '}' || ch === ']') depth--;
      if (ch === ',' && depth === 0) { parts.push(cur); cur = ''; continue; }
      cur += ch;
    }
    parts.push(cur);
    for (const part of parts) {
      const name = part.split('=')[0].replace(/[{}\[\]\s]/g, '');
      if (/^[\w$]+$/.test(name)) names.add(name);
    }
  }
  return names;
}

/** Names declared in a body's own top level, not in a block nested inside it. */
function ownDeclarations(clean, span) {
  const body = clean.slice(span.open + 1, span.end - 1);
  const out = [];
  let depth = 0;
  for (const m of body.matchAll(/[{}]|\b(?:const|let|var)\s+([\w$]+)/g)) {
    if (m[0] === '{') depth++;
    else if (m[0] === '}') depth--;
    else if (depth === 0 && m[1]) out.push(m[1]);
  }
  return out;
}

export function scanSource(src) {
  const clean = sanitize(src);
  const all = blocks(clean);
  const params = paramNames(all);
  const findings = [];
  for (const span of all) {
    const par = parentOf(span, all);
    if (!par) continue;
    const cutA = span.open - par.open - 1;
    const cutB = span.end - par.open - 1;
    const pbody = clean.slice(par.open + 1, par.end - 1);
    const outside = pbody.slice(0, cutA) + pbody.slice(cutB);
    for (const name of ownDeclarations(clean, span)) {
      if (params.has(name)) continue;
      // Declared in exactly one place in the file. Two declarations means the
      // outer reference may resolve to the other one, which is shadowing — legal,
      // and not this bug.
      const sites = [...clean.matchAll(new RegExp(`\\b(?:const|let|var)\\s+${name}\\b|\\bfunction\\s+${name}\\b`, 'g'))].length;
      if (sites !== 1) continue;
      if (new RegExp(`\\b${name}\\b`).test(outside)) {
        findings.push({
          name,
          declLine: src.slice(0, span.open).split('\n').length,
          parentLine: src.slice(0, par.open).split('\n').length
        });
      }
    }
  }
  return { findings, bodies: all.length };
}

/* --------------------------- the scanner, tested ---------------------------- */

test('the scanner catches the shape that shipped, before it is pointed at the repo', () => {
  // The 1.3.1 shape exactly: an outer function with a destructured signature, a
  // nested closure that declares the binding, and a later use in the outer body.
  const broken = `
export async function streamChat({ hfRepo, mmprojFile = null, imageUrls = [] }) {
  const loadOnce = async (inst, gpu) => {
    const wantsVision = Array.isArray(imageUrls) && imageUrls.length > 0;
    const mmprojUrl = wantsVision && mmprojFile ? 'u' : null;
    return { ...(mmprojUrl ? { mmprojUrl } : {}) };
  };
  await loadOnce(1, false);
  let bytes = [];
  if (mmprojUrl) { bytes = [1]; }
  return bytes;
}
`;
  const { findings } = scanSource(broken);
  assert.equal(findings.length, 1, 'one free variable, and only one');
  assert.equal(findings[0].name, 'mmprojUrl', 'it names the binding that was declared in the wrong scope');
  assert.equal(findings.some(f => f.name === 'wantsVision'), false,
    'and not the one that was only ever used inside the closure');

  // The same code with the binding hoisted is clean.
  const fixed = broken
    .replace('  const loadOnce', '  const mmprojUrl = null;\n  const loadOnce')
    .replace("    const mmprojUrl = wantsVision && mmprojFile ? 'u' : null;\n", '');
  assert.deepEqual(scanSource(fixed).findings, [], 'hoisting it clears the finding');
});

test('the scanner does not cry wolf about legal shadowing or parameters', () => {
  const legal = `
function outer(total) {
  const inner = () => {
    const total = 1;
    return total;
  };
  const other = () => {
    const label = 'x';
    return label;
  };
  return [inner(), other(), total];
}
`;
  // `total` is declared twice (parameter and inner const), and `label` never
  // leaves the closure that declares it: neither is a free variable.
  assert.deepEqual(scanSource(legal).findings, []);

  const usedInTemplate = `
function outer() {
  const inner = () => {
    const detail = 'x';
    return detail;
  };
  inner();
  return \`the value was \${detail}\`;
}
`;
  const { findings } = scanSource(usedInTemplate);
  assert.equal(findings.length, 1, 'a use inside a template interpolation still counts as a use');
  assert.equal(findings[0].name, 'detail');
});

/* ------------------------------ the real files ------------------------------ */

const FILES = ['waffle-browser-ai.js', 'waffle-ai.js', 'waffle-image-gen.js', 'app.js'];

for (const file of FILES) {
  test(`${file} has no binding declared in a closure and used outside it`, () => {
    const src = fs.readFileSync(file, 'utf8');
    const { findings, bodies } = scanSource(src);
    // A sanity check on the scanner itself, because "0 findings" is also what a
    // scanner that could not parse the file reports. This file is full of nested
    // closures; if the count collapses, the scan stopped seeing them.
    assert.ok(bodies > 40, `it really scanned the file (${bodies} function bodies)`);
    assert.deepEqual(findings, [],
      findings.map(f => `${f.name} declared at line ${f.declLine}, used in the body from line ${f.parentLine}`).join('; '));
  });
}

test('the projector URL is declared where both of its uses can reach it', () => {
  const src = fs.readFileSync('waffle-browser-ai.js', 'utf8');
  const outerAt = src.indexOf('export async function streamWllamaChat(');
  const loaderAt = src.indexOf('const loadOnce = async (inst, gpu) => {', outerAt);
  const useAt = src.indexOf('if (mmprojUrl) {', loaderAt);
  assert.ok(outerAt > 0 && loaderAt > outerAt && useAt > loaderAt,
    'the two uses really are on opposite sides of the loader: one builds the load params, one reads the photos');

  const declAt = src.indexOf('const mmprojUrl =', outerAt);
  assert.ok(declAt > outerAt && declAt < loaderAt,
    'so the declaration sits in the outer function, above the loader that also uses it');
  const loaderBody = src.slice(loaderAt, useAt);
  assert.ok(!/const mmprojUrl =/.test(loaderBody), 'and the loader does not declare a second one');
  assert.equal([...src.matchAll(/const mmprojUrl =/g)].length, 1, 'there is exactly one declaration in the file');
  assert.equal([...src.matchAll(/const wantsVision =/g)].length, 1, 'and one of the flag it depends on');

  // Refusing before the download, not during it. A photo sent to a model that
  // cannot see used to cost a full fetch of the language model first.
  assert.ok(src.indexOf('This model cannot see') < loaderAt,
    'the refusal happens before the loader is ever defined, so nothing is fetched first');
});
