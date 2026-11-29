// The WASM backend of ONNX Runtime failed on a desktop with a verified WebGPU
// adapter and no NPU -- the last runtime standing for an ONNX model -- with
// `no available backend found. ERR: [wasm] SyntaxError: Unexpected end of input`.
//
// What the log could not say is why. `resolveOrtWasmPaths()` answered `null` for
// four different situations that need four different responses: no runtime
// directory on this origin, one whose build does not match the copy of
// onnxruntime-web that transformers.js pins, one whose `.mjs` the host serves as
// its 404 HTML page, and one whose `.mjs` could not be re-wrapped as a blob. The
// caller could not tell them apart, so it gave up and left ORT on its own default
// -- `dist/assets/`, the one directory the build deliberately empties of ONNX
// runtimes to save 27 MB a deploy. Leaving the default in place is therefore not
// a neutral outcome: it is a request that cannot succeed, answered by whatever
// the host serves for a missing file, and it reaches ORT as a SyntaxError with no
// mention of the path that caused it.
//
// These tests pin the three outcomes and the reason attached to each.
import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveOrtWasmPaths, ortRuntimeStatus } from '../waffle-browser-ai.js';

const DESKTOP = { isOldIOS: false, hasWebGPU: true };
const OLD_IOS = { isOldIOS: true, hasWebGPU: false };

function res({ ok = true, status = 200, type = 'application/json', body = '{}' } = {}) {
  return {
    ok,
    status,
    headers: { get: name => (String(name).toLowerCase() === 'content-type' ? type : null) },
    json: async () => JSON.parse(body),
    text: async () => body
  };
}

/**
 * Install a fetch that answers from `byBase`, keyed on the runtime directory:
 * `{ 'ort-chat/': { version, mjs }, 'ort/': { … } }`. Returns the URLs it saw.
 */
function stubFetch(byBase) {
  const calls = [];
  const real = globalThis.fetch;
  globalThis.fetch = async url => {
    const u = String(url);
    calls.push(u);
    const base = Object.keys(byBase).find(b => u.includes(`/${b}`));
    if (!base) return res({ ok: false, status: 404, type: 'text/html', body: '<html>404</html>' });
    const spec = byBase[base];
    if (u.endsWith('ort-version.json')) {
      return spec.version
        ? res({ body: JSON.stringify({ version: spec.version }) })
        : res({ ok: false, status: 404, type: 'text/html', body: '<html>404</html>' });
    }
    if (u.endsWith('.mjs')) {
      if (spec.mjs === 'html') return res({ type: 'text/html', body: '<html>404</html>' });
      if (spec.mjs === 'missing') return res({ ok: false, status: 404, type: 'text/html', body: '<html>404</html>' });
      if (spec.mjs === 'throw') throw new TypeError('Failed to fetch');
      return res({ type: 'text/javascript', body: spec.mjs || 'export default 1;' });
    }
    return res({ type: 'application/wasm', body: '' });
  };
  return { calls, restore: () => { globalThis.fetch = real; } };
}

const GOOD = { version: null, mjs: 'export default 1;' };

test('a runtime that can be re-wrapped is handed over as a blob, with both files', async () => {
  const stub = stubFetch({ 'ort-chat/': GOOD, 'ort/': GOOD });
  try {
    const paths = await resolveOrtWasmPaths(DESKTOP, 'blob-case');
    assert.equal(paths.mode, 'blob');
    assert.equal(paths.why, '', 'nothing went wrong, so nothing is blamed');
    assert.ok(paths.mjs.startsWith('blob:'), `the factory is a blob URL, not a path the host can mis-serve: ${paths.mjs}`);
    assert.match(paths.wasm, /\/ort-chat\/ort-wasm-simd-threaded\.asyncify\.wasm$/);
    assert.match(paths.base, /\/ort-chat\/$/);
    assert.equal(ortRuntimeStatus().source, 'local:blob');
  } finally { stub.restore(); }
});

test('a runtime that cannot be re-wrapped is still used, as the directory it lives in', async () => {
  const stub = stubFetch({ 'ort-chat/': { version: null, mjs: 'html' }, 'ort/': { version: null, mjs: 'html' } });
  try {
    const paths = await resolveOrtWasmPaths(DESKTOP, 'dir-case');
    assert.equal(paths.mode, 'dir', 'a directory that holds the right build beats the bundled default, which holds none');
    assert.match(paths.base, /\/ort-chat\/$/);
    assert.match(paths.wasm, /\/ort-chat\/ort-wasm-simd-threaded\.asyncify\.wasm$/);
    assert.equal(paths.mjs, null, 'there is no blob to hand over in this mode');
    assert.match(paths.why, /mjs-served-as-html/, 'and it says what stopped the better option');
    assert.equal(ortRuntimeStatus().source, 'local:dir');
  } finally { stub.restore(); }
});

test('a runtime of the wrong build is refused, and the reason names both versions', async () => {
  const stub = stubFetch({
    'ort-chat/': { version: '1.31.1', mjs: 'export default 1;' },
    'ort/': { version: '1.30.0', mjs: 'export default 1;' }
  });
  try {
    const paths = await resolveOrtWasmPaths(DESKTOP, '1.31.0-dev.20260914-8d85527a0');
    assert.equal(paths.mode, 'none');
    assert.equal(paths.base, null, 'no path is invented when there is nothing to point at');
    assert.match(paths.why, /ort-chat\/=version:1\.31\.1!=1\.31\.0-dev/);
    assert.match(paths.why, /ort\/=version:1\.30\.0!=1\.31\.0-dev/);
    assert.equal(ortRuntimeStatus().source, 'ort-default', 'the caller is left on ORT\u2019s own default, and the log says so');
  } finally { stub.restore(); }
});

test('a failure is not cached, so the next turn probes again', async () => {
  const stub = stubFetch({ 'ort-chat/': { version: 'other', mjs: 'export default 1;' }, 'ort/': { version: 'other', mjs: 'export default 1;' } });
  try {
    const first = await resolveOrtWasmPaths(DESKTOP, 'retry-case');
    const afterFirst = stub.calls.length;
    const second = await resolveOrtWasmPaths(DESKTOP, 'retry-case');
    assert.equal(first.mode, 'none');
    assert.equal(second.mode, 'none');
    assert.ok(stub.calls.length > afterFirst,
      'a network blip must not become the answer for the rest of the session');
  } finally { stub.restore(); }
});

test('a success is cached, so one session does not probe on every turn', async () => {
  const stub = stubFetch({ 'ort-chat/': GOOD, 'ort/': GOOD });
  try {
    await resolveOrtWasmPaths(DESKTOP, 'cache-case');
    const afterFirst = stub.calls.length;
    await resolveOrtWasmPaths(DESKTOP, 'cache-case');
    assert.equal(stub.calls.length, afterFirst, 'the second turn re-used the first answer');
  } finally { stub.restore(); }
});

test('the cache is keyed on the device profile, because the profile picks the build', async () => {
  // `.asyncify` versus the plain build is decided by the profile, and
  // setDeclaredOS() clears that profile mid-session. Serving the first
  // resolution to the second profile would hand ORT a build it cannot use.
  const stub = stubFetch({ 'ort-chat/': GOOD, 'ort/': GOOD });
  try {
    await resolveOrtWasmPaths(DESKTOP, 'profile-case');
    assert.ok(stub.calls.some(u => u.includes('ort-wasm-simd-threaded.asyncify.mjs')),
      'a modern browser gets the asyncify build');
    stub.calls.length = 0;
    await resolveOrtWasmPaths(OLD_IOS, 'profile-case');
    assert.ok(stub.calls.some(u => /ort-wasm-simd-threaded\.mjs/.test(u) && !u.includes('.asyncify.')),
      'an old iOS device with no WebGPU gets the plain build, from a fresh probe');
    assert.equal(ortRuntimeStatus().suffix, '', 'and the status records which build it settled on');
  } finally { stub.restore(); }
});

test('an unreachable runtime directory falls through to the next one', async () => {
  const stub = stubFetch({ 'ort-chat/': { version: 'foreign', mjs: 'throw' }, 'ort/': GOOD });
  try {
    const paths = await resolveOrtWasmPaths(DESKTOP, 'fallthrough-case');
    assert.equal(paths.mode, 'blob');
    assert.match(paths.base, /\/ort\/$/);
    assert.match(paths.wasm, /\/ort\/ort-wasm-simd-threaded\.asyncify\.wasm$/);
  } finally { stub.restore(); }
});

test('a host that cannot be reached at all is reported, not guessed around', async () => {
  const stub = stubFetch({ 'ort-chat/': { version: null, mjs: 'throw' }, 'ort/': { version: null, mjs: 'throw' } });
  try {
    const paths = await resolveOrtWasmPaths(DESKTOP, 'offline-case');
    assert.equal(paths.mode, 'dir', 'the directory is still the right place to point even if the fetch failed');
    assert.match(paths.why, /unreachable:Failed to fetch/, 'with the error the browser actually threw');
  } finally { stub.restore(); }
});

test('the status only ever names a state a probe can actually reach', () => {
  // Nothing in this module invents a value: before any probe runs the source is
  // `unknown`, and after one it is either a local runtime that was handed over or
  // ORT's own default. There is no fourth word for "probably fine".
  const s = ortRuntimeStatus();
  assert.equal(typeof s.source, 'string');
  assert.ok(s.source === 'unknown' || s.source.startsWith('local:') || s.source === 'ort-default',
    `source is one of the states a probe can reach: ${s.source}`);
  assert.deepEqual(Object.keys(s).sort(), ['base', 'mode', 'source', 'suffix', 'why'],
    'the log gets the whole outcome, not just a verdict');
});
