// CodeHub's runtimes: fetched once, then served with no network at all.
//
// tests/sw-runtime-worker.test.js drives a real browser and answers a question
// only a browser can -- whether a page can start a dedicated worker behind this
// worker at all. This one answers the question the caching rules raise, and it
// needs no browser, so it runs everywhere the rest of the suite does.
//
// Both read the service worker back out of vite.config.js rather than keeping a
// copy, so neither can drift from what the build writes.
//
// The gap this pins: the shell cache leaves runtimes/ out on purpose, and then
// BIG_ASSET and MAX_CACHE_BYTES independently refuse the .wasm files and
// anything over 8 MB -- which is PHP, jq, SQLite and Pyodide. Those were the
// runtimes that could never be kept, so the languages that cost the most to
// fetch were the only ones that needed a connection every single time.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const viteSrc = fs.readFileSync('vite.config.js', 'utf8');

const ORIGIN = 'http://127.0.0.1:8123';
const SCOPE = ORIGIN + '/';

/** The service worker this build writes, stamped the way the build stamps it. */
function builtWorkerSource(cacheName = 'bite-shell-test') {
  const raw = viteSrc.match(/const swSource = `([\s\S]*?)`;\s*\n\s*fs\.writeFileSync\(/);
  assert.ok(raw, 'the service worker template was found in vite.config.js');
  return new Function(`return \`${raw[1]}\`;`)()
    .replace('__CACHE__', JSON.stringify(cacheName))
    .replace('__SHELL__', JSON.stringify([]));
}

class FakeHeaders {
  constructor(init = {}) {
    this.map = new Map(Object.entries(init).map(([k, v]) => [k.toLowerCase(), String(v)]));
  }
  get(name) { return this.map.has(String(name).toLowerCase()) ? this.map.get(String(name).toLowerCase()) : null; }
  set(name, value) { this.map.set(String(name).toLowerCase(), String(value)); }
}

class FakeResponse {
  constructor(body = '', { status = 200, headers = {}, type = 'basic' } = {}) {
    this.body = body;
    this.status = status;
    this.type = type;
    this.headers = new FakeHeaders(headers);
  }
  get ok() { return this.status >= 200 && this.status < 300; }
  clone() {
    const copy = new FakeResponse(this.body, { status: this.status, type: this.type });
    for (const [k, v] of this.headers.map) copy.headers.map.set(k, v);
    return copy;
  }
  static error() { const r = new FakeResponse('', { status: 0, type: 'error' }); r.isError = true; return r; }
}

const keyOf = (req) => (typeof req === 'string' ? new URL(req, SCOPE).href : req.url);

class FakeCache {
  constructor(name) { this.name = name; this.map = new Map(); }
  async match(req) { return this.map.get(keyOf(req)); }
  async put(req, res) { this.map.set(keyOf(req), res); }
  async add(url) { this.map.set(keyOf(url), new FakeResponse('precached')); }
  get size() { return this.map.size; }
}

/**
 * Boot the worker in a sandbox with the parts of a service worker global it
 * touches, and hand back the handles a test needs: the listeners it registered,
 * the caches it can see, and the network it was given.
 */
function boot({ cacheName = 'bite-shell-test', network = {}, estimate = null } = {}) {
  const store = new Map();
  const listeners = new Map();
  const calls = [];

  const caches = {
    async open(name) {
      if (!store.has(name)) store.set(name, new FakeCache(name));
      return store.get(name);
    },
    async keys() { return [...store.keys()]; },
    async delete(name) { return store.delete(name); },
    async match(req) {
      for (const cache of store.values()) {
        const hit = await cache.match(req);
        if (hit) return hit;
      }
      return undefined;
    }
  };

  // A network entry is either a response, or a function of the request, or the
  // string 'offline' for a connection that is simply not there.
  const fetchImpl = async (req) => {
    const url = keyOf(req);
    calls.push(url);
    const entry = Object.prototype.hasOwnProperty.call(network, url) ? network[url] : network['*'];
    if (entry === undefined) return new FakeResponse('404 body', { status: 404 });
    if (entry === 'offline') throw new TypeError('Failed to fetch');
    if (typeof entry === 'function') return entry(req);
    return entry;
  };

  const navigator = { storage: estimate ? { estimate: async () => estimate } : undefined };

  const sandbox = {
    caches,
    fetch: fetchImpl,
    Response: FakeResponse,
    navigator,
    URL,
    console,
    self: {
      location: { href: SCOPE + 'sw.js', origin: ORIGIN },
      skipWaiting: async () => {},
      clients: { claim: async () => {} },
      addEventListener: (type, fn) => listeners.set(type, fn)
    }
  };
  sandbox.self.self = sandbox.self;
  vm.createContext(sandbox);
  vm.runInContext(builtWorkerSource(cacheName), sandbox);

  /** Dispatch a fetch event the way a browser would and return what answered. */
  async function request(url, init = {}) {
    const req = { url: new URL(url, SCOPE).href, method: init.method || 'GET', mode: init.mode || 'no-cors' };
    const event = { request: req, answer: null, respondWith(p) { this.answer = p; }, waitUntil(p) { this.answer = p; } };
    listeners.get('fetch')(event);
    if (!event.answer) return null;
    return event.answer;
  }

  async function activate() {
    const event = { answer: null, waitUntil(p) { this.answer = p; } };
    listeners.get('activate')(event);
    return event.answer;
  }

  async function install() {
    const event = { answer: null, waitUntil(p) { this.answer = p; } };
    listeners.get('install')(event);
    return event.answer;
  }

  return { request, activate, install, calls, store, caches, sandbox };
}

const WASM = SCOPE + 'runtimes/vendor/jq/jq.wasm';
const PHP = SCOPE + 'runtimes/vendor/php/php-wasm.js';

/** A response shaped like one a static host sends: sized, dated, same-origin. */
function served(body, { ageMs = 0, len = null } = {}) {
  const headers = { date: new Date(Date.now() - ageMs).toUTCString() };
  headers['content-length'] = String(len ?? body.length);
  return new FakeResponse(body, { status: 200, headers, type: 'basic' });
}

const DAY = 24 * 60 * 60 * 1000;

test('a runtime is fetched once, and the second run costs no network at all', async () => {
  const w = boot({ network: { [WASM]: served('jq-wasm-bytes', { len: 900000 }) } });

  const first = await w.request(WASM);
  assert.equal(first.status, 200, 'the first run is answered by the host');
  assert.equal(w.calls.length, 1, 'and it really went out');

  const second = await w.request(WASM);
  assert.equal(second.status, 200, 'the second run is answered too');
  assert.equal(w.calls.length, 1, 'with no second request: that is the whole feature');
});

test('the runtimes the shell cache refuses are the ones this one keeps', async () => {
  // Both of these are refused by the generic path for different reasons: the
  // .wasm by BIG_ASSET, the 13 MB bundle by MAX_CACHE_BYTES. The runtime cache
  // has no such rule, and this is the assertion that says so.
  const w = boot({ network: { [WASM]: served('wasm', { len: 900000 }), [PHP]: served('php', { len: 13_000_000 }) } });

  await w.request(WASM);
  await w.request(PHP);

  const runtimes = w.store.get('bite-runtimes-v1');
  assert.ok(runtimes, 'the runtime cache exists after two runs');
  assert.equal(runtimes.size, 2, 'and it kept both: the .wasm and the one over 8 MB');
  assert.ok(await runtimes.match(PHP), 'so the 13 MB PHP bundle is stored, which the shell cache would have dropped');
  assert.ok(await runtimes.match(WASM), 'and so is the .wasm, which BIG_ASSET would have dropped');
});

test('offline is only a fetch that failed, and the stored runtime answers anyway', async () => {
  const w = boot({ network: { [WASM]: served('wasm', { len: 900000 }) } });
  await w.request(WASM);

  // The connection goes away. Nothing else changes.
  w.sandbox.fetch = async () => { throw new TypeError('Failed to fetch'); };
  const offline = await w.request(WASM);
  assert.ok(offline, 'the request was answered at all');
  assert.equal(offline.status, 200, 'with the runtime, not with an error');
});

test('a runtime nobody has fetched yet fails honestly when there is no network', async () => {
  const w = boot({ network: { '*': 'offline' } });
  const answer = await w.request(SCOPE + 'runtimes/vendor/tcl.js');
  assert.ok(answer, 'the handler still answered, rather than leaving the page hanging');
  assert.equal(answer.isError, true, 'with a network error: an absent runtime is not served as a 200');
});

test('a runtime older than a week is served now and refreshed behind the answer', async () => {
  const stale = served('old-php', { ageMs: 8 * DAY, len: 13_000_000 });
  const w = boot({ network: { [PHP]: () => served('new-php', { len: 13_000_001 }) } });
  // Plant the old copy as though a visitor a week ago had fetched it.
  (await w.caches.open('bite-runtimes-v1')).map.set(PHP, stale);

  const answer = await w.request(PHP);
  assert.equal(answer.body, 'old-php', 'the visitor is not made to wait for a 13 MB download');
  assert.equal(w.calls.length, 1, 'and the copy is refreshed behind that answer');

  // The background put is a promise nobody awaits, so let the queue drain.
  await new Promise((r) => setTimeout(r, 10));
  const refreshed = (await w.caches.open('bite-runtimes-v1')).map.get(PHP);
  assert.equal(refreshed.body, 'new-php', 'so the next run gets the runtime this release actually ships');
});

test('a runtime whose date cannot be read is treated as old, not as new', async () => {
  const undated = new FakeResponse('no-date-php', { status: 200, headers: { 'content-length': '13000000' }, type: 'basic' });
  const w = boot({ network: { [PHP]: () => served('dated-php', { len: 13_000_000 }) } });
  (await w.caches.open('bite-runtimes-v1')).map.set(PHP, undated);

  const answer = await w.request(PHP);
  assert.equal(answer.body, 'no-date-php', 'what was stored is still what is served');
  assert.equal(w.calls.length, 1, 'but "cannot tell how old this is" revalidates instead of keeping it forever');
});

test('a device with no room left gets the runtime and no copy of it', async () => {
  const quota = 100_000_000;
  const w = boot({
    network: { [PHP]: served('php', { len: 13_000_000 }) },
    estimate: { quota, usage: quota * 0.58 }  // 13 MB more would pass the 0.6 line
  });

  const answer = await w.request(PHP);
  assert.equal(answer.status, 200, 'the run works');
  await new Promise((r) => setTimeout(r, 10));
  const runtimes = w.store.get('bite-runtimes-v1');
  assert.equal(runtimes.size, 0, 'and nothing was stored: the copy is the convenience, not the feature');
});

test('a runtime bigger than any real runtime is fetched but not stored', async () => {
  const w = boot({ network: { [WASM]: served('huge', { len: 200_000_000 }) } });
  const answer = await w.request(WASM);
  assert.equal(answer.status, 200, 'it still runs');
  await new Promise((r) => setTimeout(r, 10));
  assert.equal(w.store.get('bite-runtimes-v1').size, 0, 'and 200 MB is not something a cupboard stores quietly');
});

test('a deploy throws the old shell away and keeps the runtimes', async () => {
  // The activate handler deletes every versioned cache that is not the current
  // one. Runtimes are exempt, or every build re-downloads them for everybody who
  // already paid for them once.
  const w = boot({ cacheName: 'bite-2', network: {} });
  (await w.caches.open('bite-runtimes-v1')).map.set(PHP, served('php', { len: 13_000_000 }));
  await w.caches.open('bite-1');                 // the previous deploy's shell
  await w.caches.open('bite-2');                 // this deploy's shell

  await w.activate();

  const keys = [...w.store.keys()];
  assert.ok(!keys.includes('bite-1'), 'the previous shell is gone, as it always was');
  assert.ok(keys.includes('bite-2'), 'and the current one stays');
  assert.ok(keys.includes('bite-runtimes-v1'), 'while the runtimes survive the deploy');
  assert.equal((await w.caches.open('bite-runtimes-v1')).size, 1, 'with what was stored still in them');
});

test('only same-origin runtime paths take this route', async () => {
  const w = boot({ network: { '*': (req) => served('body:' + keyOf(req)) } });

  const other = await w.request(SCOPE + 'assets/app-abc123.js');
  assert.ok(other, 'an ordinary asset is still answered');
  assert.equal(w.store.get('bite-runtimes-v1') ? w.store.get('bite-runtimes-v1').size : 0, 0,
    'and it does not land in the runtime cache: that cache is for runtimes');

  const cross = await w.request('https://huggingface.co/some/model.gguf');
  assert.equal(cross, null, 'another origin is passed straight through, untouched');

  const posted = await w.request(WASM, { method: 'POST' });
  assert.equal(posted, null, 'and nothing that is not a GET is cached anywhere');
});

test('the worker still installs, and its shell is not the runtimes', async () => {
  const w = boot({ network: {} });
  await w.install();
  // The shell is empty in this harness, so install has nothing to add -- what
  // matters is that it did not create the runtime cache behind anybody's back.
  assert.equal(w.store.has('bite-shell-test'), true, 'install opened the shell cache it was given');
  assert.equal(w.store.has('bite-runtimes-v1'), false,
    'and runtimes are never precached: hundreds of megabytes on a first visit is worse than no worker');
});
