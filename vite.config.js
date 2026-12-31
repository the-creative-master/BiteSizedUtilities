import { BACKUP_DOOR_FILE, backupPassphrase, encodePayload, decodePayload } from './backup-cipher.js';
import { GIFTS, SITE_ORIGIN, giftKey, giftHeader, giftsStillShip, GIFT_YEAR, GIFT_CHRISTMAS_DAY } from './event-gifts.js';
import { defineConfig } from 'vite';
import fs from 'node:fs';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { createRequire } from 'node:module';
import { attachWaffleAiMiddleware, scheduleWaffleWarmup } from './waffle-ai-server.js';

const nodeRequire = createRequire(import.meta.url);

/**
 * Serve the four days of gifts to a local origin.
 *
 * A gift is wrapped against the address the kitchen is really served from, and a
 * dev server is not that address. So this reads the committed ciphertext,
 * unwraps it with the canonical key, and wraps it again with the key for whatever
 * origin made the request. Without it the tree renders and every box says the
 * gift was not made for this address — correct production behaviour, and a
 * useless way to develop.
 *
 * It runs in `configureServer` and `configurePreviewServer` and nowhere else. The
 * deployed build ships the committed ciphertext untouched and the browser derives
 * its own key, so nothing here weakens what goes live: re-wrapping needs the
 * canonical key, and the canonical key needs the canonical origin, which is the
 * thing a clone of the repository does not have.
 */
function attachGiftRewrap(middlewares) {
  middlewares.use((req, res, next) => {
    const wanted = (req.url || '').split('?')[0];
    // Matched on the basename under a gifts/ directory rather than on an exact
    // path, because the base differs between dev (`/gifts/day-1.txt`) and a built
    // preview under a project path (`/BiteSizedUtilities/gifts/day-1.txt`).
    const base = wanted.split('/').pop();
    const found = wanted.endsWith('.txt') && wanted.includes('/gifts/')
      ? GIFTS.find(g => g.file.endsWith(`/${base}`)) : null;
    if (!found) return next();
    const rel = found.file;
    try {
      // `public/` is where the wrap writes and `dist/` is where a built preview
      // serves from; the first that has the file wins.
      const onDisk = ['public', 'dist', '.']
        .map(dir => path.resolve(dir, rel))
        .find(p => fs.existsSync(p));
      if (!onDisk) {
        res.statusCode = 404;
        res.setHeader('Content-Type', 'text/plain; charset=utf-8');
        res.end(`${rel} has not been wrapped yet: node scripts/make-gifts.mjs`);
        return;
      }
      const proto = String(req.headers['x-forwarded-proto'] || 'http').split(',')[0].trim();
      const host = String(req.headers['x-forwarded-host'] || req.headers.host || '').split(',')[0].trim();
      const origin = host ? `${proto}://${host}` : SITE_ORIGIN;
      const plain = decodePayload(fs.readFileSync(onDisk, 'utf8'), giftKey(SITE_ORIGIN), { label: rel });
      res.setHeader('Content-Type', 'text/plain; charset=utf-8');
      res.setHeader('Cache-Control', 'no-store');
      res.end(encodePayload(plain, giftKey(origin), { header: giftHeader(rel) }));
    } catch (err) {
      res.statusCode = 500;
      res.setHeader('Content-Type', 'text/plain; charset=utf-8');
      res.end(`gift payload failed: ${err?.message || err}`);
    }
  });
}

/** Walk up from a resolved module file until its own package.json is found. */
function packageRootOf(resolvedFile) {
  let dir = path.dirname(resolvedFile);
  for (let i = 0; i < 12; i++) {
    const pkgPath = path.join(dir, 'package.json');
    if (fs.existsSync(pkgPath)) {
      try {
        const pj = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
        if (pj?.name) return { dir, version: pj.version || '', name: pj.name };
      } catch {}
    }
    const parent = path.dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }
  return null;
}

function resolvePackage(spec, fromFile) {
  try {
    const r = fromFile ? createRequire(fromFile) : nodeRequire;
    return packageRootOf(r.resolve(spec));
  } catch {
    return null;
  }
}

/**
 * onnxruntime-web ships its WASM factory next to the JS that was built against
 * it, and the two must come from the SAME build. This app pulls ORT in through
 * two different doors:
 *
 *   - waffle-image-gen.js runs FLUX.2 Klein 4B through flux-klein.js, which
 *     imports `onnxruntime-web/wasm` for its text encoder and VAE decoder (the
 *     transformer itself is hand-written WGSL). That resolves to the top-level
 *     onnxruntime-web this repo installs, and `dist/ort/` is where its .wasm
 *     files are served from.
 *   - waffle-browser-ai.js goes through @huggingface/transformers, which ships
 *     its own pre-bundled ORT JS built against a *pinned* onnxruntime-web
 *     (often a dev pre-release nested inside the transformers package).
 *
 * Feeding the chat pipeline the top-level WASM therefore mixes ORT JS 1.31.x
 * with a WASM factory from a different build: the model downloads fine and the
 * session then dies. So each consumer gets its own directory.
 */
function resolveOrtRuntimes() {
  const image = resolvePackage('onnxruntime-web');
  const transformers = resolvePackage('@huggingface/transformers');
  const chat = transformers
    ? (resolvePackage('onnxruntime-web', path.join(transformers.dir, 'package.json')) || image)
    : image;
  const withDist = entry => {
    if (!entry) return null;
    const dist = path.join(entry.dir, 'dist');
    return fs.existsSync(dist) ? { ...entry, dist } : null;
  };
  return { image: withDist(image), chat: withDist(chat) };
}

// WebNN — the only web API that can reach an NPU — lives in onnxruntime-web's
// JSPI build, which is ~18 MB more per deploy. No phone or tablet browser
// exposes WebNN (Chrome's is a desktop origin trial, Android excluded), so those
// bytes stay out of the default build. `WAFFLE_WEBNN=1 npm run build` ships them
// and flips the client-side flag that turns the NPU path on.
const SHIP_WEBNN = process.env.WAFFLE_WEBNN === '1';
const ORT_RUNTIME_FILES = SHIP_WEBNN
  ? /^ort-wasm-simd-threaded(\.asyncify|\.jspi)?\.(wasm|mjs)$/
  : /^ort-wasm-simd-threaded(\.asyncify)?\.(wasm|mjs)$/;
const HASHED_ORT_ASSET = /^(ort-wasm-simd-threaded(?:\.asyncify|\.jsep|\.jspi)?)-[\w-]{8}\.(wasm|mjs)$/;

/**
 * Rollup also emits every `new URL('ort-wasm-simd-threaded*.wasm',
 * import.meta.url)` reference inside the ORT bundles as a hashed asset under
 * `dist/assets/`. Those copies are pure dead weight: `env.wasm.wasmPaths` is
 * always set before a session is created (transformers.js points it at
 * jsDelivr, Waffle AI points it at the local `ort/` + `ort-chat/` dirs), so the
 * `locateFile` fallback that reads them never runs. Repoint the reference at
 * the stable copy and delete the duplicate — that is ~27 MB less per deploy.
 */
function dedupeOrtAssets(outDirs) {
  const assetsDir = path.resolve('dist/assets');
  if (!fs.existsSync(assetsDir)) return 0;
  // Every stable copy of a name, not just the first one found. The two ORT
  // directories are different builds — the image engine's from the top-level
  // onnxruntime-web, the chat one from the copy nested inside transformers.js —
  // so a hashed asset can be byte-identical to `dist/ort/x.wasm` while differing
  // from `dist/ort-chat/x.wasm`. Keeping only the first left 14.8 MB of the
  // image engine's wasm in dist/assets on every deploy, which is the dead weight
  // this function exists to remove.
  const stable = new Map();
  for (const rel of outDirs) {
    const dir = path.resolve(rel);
    if (!fs.existsSync(dir)) continue;
    for (const f of fs.readdirSync(dir)) {
      if (!ORT_RUNTIME_FILES.test(f)) continue;
      if (!stable.has(f)) stable.set(f, []);
      stable.get(f).push({ dir: rel, file: dir + path.sep + f });
    }
  }
  let removed = 0;
  for (const f of fs.readdirSync(assetsDir)) {
    const m = HASHED_ORT_ASSET.exec(f);
    if (!m) continue;
    const assetPath = path.join(assetsDir, f);
    const size = fs.statSync(assetPath).size;
    const twin = (stable.get(`${m[1]}.${m[2]}`) || []).find(c => fs.statSync(c.file).size === size);
    if (!twin) continue;
    const target = `../${path.basename(twin.dir)}/${m[1]}.${m[2]}`;
    for (const chunk of fs.readdirSync(assetsDir)) {
      if (!chunk.endsWith('.js')) continue;
      const chunkPath = path.join(assetsDir, chunk);
      const code = fs.readFileSync(chunkPath, 'utf8');
      if (!code.includes(f)) continue;
      fs.writeFileSync(chunkPath, code.split(f).join(target));
    }
    fs.rmSync(assetPath);
    removed++;
  }
  return removed;
}

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.htm': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.wasm': 'application/wasm',
  '.zip': 'application/zip',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.ogg': 'audio/ogg',
  '.flac': 'audio/flac',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.eot': 'application/vnd.ms-fontobject',
  '.md': 'text/markdown; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8'
};

function attachLocalModelRoutes(middlewares) {
  const kleinTokenizerRoot = path.resolve('node_modules/flux-klein.js/tokenizer');
  const ggufRoot = path.resolve('.cache/waffle-ai');
  const ortRuntimes = resolveOrtRuntimes();
  const ortRoot = ortRuntimes.image?.dist || path.resolve('node_modules/onnxruntime-web/dist');
  const ortChatRoot = ortRuntimes.chat?.dist || ortRoot;
  const ortVersion = ortRuntimes.image?.version || '';
  const ortChatVersion = ortRuntimes.chat?.version || ortVersion;
  const wllamaRoot = path.resolve('node_modules/@wllama/wllama/esm/wasm');
  const wllamaCompatRoot = path.resolve('node_modules/@wllama/wllama-compat/wasm');
  const mounts = [
    // The image engine's tokenizer files (tokenizer.json, tokenizer_config.json,
    // chat_template.jinja — ~5 MB of Qwen3 vocab). flux-klein.js finds them with
    // `new URL('../tokenizer/', import.meta.url)` marked `@vite-ignore`, and a
    // bundler cannot emit a directory, so both dev and the build serve a copy at
    // this path and waffle-image-gen.js hands it over as `tokenizerUrl`.
    //
    // The image *weights* are deliberately not mounted anywhere: they stream from
    // the model's Hugging Face repo into the browser's own origin-private storage
    // on first use. See the header of waffle-image-gen.js.
    ['/flux-klein-tokenizer/', kleinTokenizerRoot, 'public, max-age=86400'],
    ['/api/waffle-ai/gguf/', ggufRoot, 'public, max-age=86400'],
    ['/ort-chat/', ortChatRoot, 'public, max-age=86400', ortChatVersion],
    ['/ort/', ortRoot, 'public, max-age=86400', ortVersion],
    ['/wllama/', wllamaRoot, 'public, max-age=86400'],
    ['/wllama-compat/', wllamaCompatRoot, 'public, max-age=86400'],
    ['/runtimes/', path.resolve('runtimes'), 'no-cache'],
    ['/games/', path.resolve('games'), 'no-cache']
  ];

  middlewares.use((req, res, next) => {
    let pathname;
    try {
      pathname = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
    } catch {
      return next();
    }
    for (const [marker, rootDir, cacheCtl, runtimeVersion] of mounts) {
      const offset = pathname.indexOf(marker);
      if (offset < 0) continue;
      const rel = pathname.slice(offset + marker.length);
      if (marker === '/api/waffle-ai/gguf/' && !rel.endsWith('.gguf')) return next();
      if (rel === 'ort-version.json' && runtimeVersion) {
        res.statusCode = 200;
        res.setHeader('Access-Control-Allow-Origin', '*');
        res.setHeader('Cache-Control', 'no-cache');
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.end(JSON.stringify({ version: runtimeVersion, dir: marker }));
        return;
      }
      const file = path.resolve(rootDir, rel);
      if (!file.startsWith(rootDir + path.sep)) {
        res.statusCode = 403;
        res.end('Forbidden');
        return;
      }
      if (!fs.existsSync(file) || !fs.statSync(file).isFile()) {
        if (pathname.startsWith('/api/waffle-ai/')) {
          res.statusCode = 404;
          res.setHeader('Content-Type', 'application/json; charset=utf-8');
          res.end(JSON.stringify({ error: 'Local model asset not cached on disk' }));
          return;
        }
        return next();
      }
      const stat = fs.statSync(file);
      res.setHeader('Access-Control-Allow-Origin', '*');
      res.setHeader('Cache-Control', cacheCtl);
      res.setHeader('Accept-Ranges', 'bytes');
      res.setHeader('Content-Type', MIME[path.extname(file).toLowerCase()] || 'application/octet-stream');

      const range = req.headers.range;
      if (range && /^bytes=\d*-\d*$/.test(range)) {
        const [sPart, ePart] = range.replace('bytes=', '').split('-');
        const start = sPart ? parseInt(sPart, 10) : 0;
        const end = ePart ? Math.min(parseInt(ePart, 10), stat.size - 1) : stat.size - 1;
        if (Number.isFinite(start) && Number.isFinite(end) && start <= end && end < stat.size) {
          res.statusCode = 206;
          res.setHeader('Content-Range', `bytes ${start}-${end}/${stat.size}`);
          res.setHeader('Content-Length', String(end - start + 1));
          if (req.method === 'HEAD') { res.end(); return; }
          fs.createReadStream(file, { start, end }).on('error', () => { res.statusCode = 500; res.end(); }).pipe(res);
          return;
        }
      }

      res.setHeader('Content-Length', String(stat.size));
      if (req.method === 'HEAD') { res.end(); return; }
      fs.createReadStream(file).on('error', () => {
        res.statusCode = 500;
        res.end();
      }).pipe(res);
      return;
    }
    next();
  });
}

export default defineConfig({
  base: './',
  define: {
    'import.meta.env.WAFFLE_WEBNN': JSON.stringify(process.env.WAFFLE_WEBNN || '')
  },
  // The image engine (flux-klein.js) spawns `new Worker(new URL('./ort-worker.js',
  // import.meta.url), { type: 'module' })` for its ONNX jobs and finds its
  // tokenizer with `new URL('../tokenizer/', import.meta.url)`. Vite's dep
  // pre-bundler flattens a package into one file where neither resolves, so the
  // package and the onnxruntime-web it imports are left as real files in dev — the
  // package's own README asks for exactly this. The build handles the tokenizer
  // directory separately, in closeBundle.
  optimizeDeps: {
    exclude: ['flux-klein.js', 'onnxruntime-web']
  },
  // The image engine's ONNX jobs run in `new Worker(new URL('./ort-worker.js',
  // import.meta.url), { type: 'module' })`, and that worker imports the engine's
  // cache module — so it is a code-splitting build, which Rollup cannot emit as
  // iife (Vite's default for workers). It is created as a module worker, so 'es'
  // is what it was always meant to be. Every browser that can run the image model
  // at all — WebGPU means Chrome/Edge 121+ or Safari 18+ — supports module
  // workers, and the runtimes the rest of the kitchen uses are copied as plain
  // files rather than bundled here, so nothing else changes shape.
  worker: { format: 'es' },
  resolve: {
    alias: {
      'onnxruntime-node': path.resolve('waffle-ort-empty.js')
    }
  },
  server: {
    host: '0.0.0.0',
    allowedHosts: true,
    /*
      Suggest A Utility talks to /api, and the accounts server is a separate process on
      :8787. The browser is told about neither: it makes relative requests and the dev
      server forwards them, which is what lets the preview work through a proxy host
      without any client-side URL that names a machine.

      When the accounts server is not running the proxy cannot connect, and the default
      answer to that is an HTML error page. A JSON API that answers with HTML is a
      confusing thing to debug, so the failure is turned into the JSON the client is
      already written to read.
    */
    proxy: {
      '/api': {
        target: `http://127.0.0.1:${process.env.BSU_PORT || 8787}`,
        changeOrigin: false,
        configure(proxy) {
          proxy.on('error', (err, req, res) => {
            if (res && !res.headersSent && typeof res.writeHead === 'function') {
              const body = JSON.stringify({
                ok: false,
                message: 'The accounts server is not running. Start it with `npm run server`, or point the tool at one with BSU_ACCOUNTS_API.',
                reason: 'unreachable',
                detail: String(err && err.code || err && err.message || err)
              });
              res.writeHead(502, { 'content-type': 'application/json; charset=utf-8', 'content-length': Buffer.byteLength(body) });
              res.end(body);
            }
          });
        }
      }
    },
    headers: {
      'Cache-Control': 'no-store, no-cache, must-revalidate, max-age=0',
      'Pragma': 'no-cache',
      'Expires': '0'
    }
  },
  preview: { host: '0.0.0.0', allowedHosts: true },
  build: {
    target: 'es2022',
    chunkSizeWarningLimit: 1200,
    rollupOptions: {
      // backup.html is the second build of the same kitchen, reached by a
      // hidden gesture. Rollup only emits index.html unless it is listed here,
      // and the page would 404 on GitHub Pages.
      input: {
        main: path.resolve('index.html'),
        backup: path.resolve('backup.html')
      }
    }
  },
  plugins: [{
    name: 'local-assets-and-offline',
    configureServer(server) {
      attachWaffleAiMiddleware(server.middlewares);
      scheduleWaffleWarmup(1500);

      // The disguise exists in dev too, or the door could only ever be tested
      // against a built deploy. Vite would otherwise 404 this path and then
      // SPA-fall back to index.html, which decodes to a page that is not the
      // backup kitchen — a confusing way to fail. Same cipher, same key, and
      // the HTML goes through Vite's own transform so the script tags point at
      // real dev modules.
      server.middlewares.use(async (req, res, next) => {
        const requested = (req.url || '').split('?')[0];
        if (!requested.endsWith(`/${BACKUP_DOOR_FILE}`)) return next();
        try {
          const raw = fs.readFileSync(path.resolve('backup.html'), 'utf8');
          const html = await server.transformIndexHtml('/backup.html', raw);
          res.setHeader('Content-Type', 'text/plain; charset=utf-8');
          res.setHeader('Cache-Control', 'no-store');
          res.end(encodePayload(html));
        } catch (err) {
          res.statusCode = 500;
          res.setHeader('Content-Type', 'text/plain; charset=utf-8');
          res.end(`door payload failed: ${err?.message || err}`);
        }
      });

      attachGiftRewrap(server.middlewares);
      server.middlewares.use((req, res, next) => {
        let pathname;
        try {
          pathname = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
        } catch {
          return next();
        }
        if (pathname === '/' || pathname === '/index.html' || /\.(js|mjs|css|html)$/i.test(pathname)) {
          const origWriteHead = res.writeHead.bind(res);
          res.writeHead = (...args) => {
            res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, max-age=0');
            res.setHeader('Pragma', 'no-cache');
            res.setHeader('Expires', '0');
            return origWriteHead(...args);
          };
        }
        if (pathname === '/sw.js' || pathname.endsWith('/sw.js')) {
          res.statusCode = 200;
          res.setHeader('Content-Type', 'text/javascript; charset=utf-8');
          res.setHeader('Cache-Control', 'no-store');
          res.end(`self.addEventListener('install',()=>self.skipWaiting());self.addEventListener('activate',e=>{e.waitUntil((async()=>{const keys=await caches.keys();await Promise.all(keys.map(k=>caches.delete(k)));await self.registration.unregister();const cs=await self.clients.matchAll({type:'window'});for(const c of cs)c.navigate(c.url);})())});`);
          return;
        }
        next();
      });
      attachLocalModelRoutes(server.middlewares);
    },
    configurePreviewServer(server) {
      attachGiftRewrap(server.middlewares);
      attachWaffleAiMiddleware(server.middlewares);
      scheduleWaffleWarmup(1500);
      attachLocalModelRoutes(server.middlewares);
    },
    closeBundle() {
      for (const dir of ['games', 'runtimes']) {
        if (fs.existsSync(dir)) fs.cpSync(dir, `dist/${dir}`, { recursive: true });
      }
      // Self-hosted model weights. `scripts/fetch-model.mjs` downloads GGUFs into
      // .cache/waffle-ai/ (gitignored); the dev server already serves that folder
      // at /api/waffle-ai/gguf/, and this makes the *production* build serve the
      // same path, so a deployed site can run AI without touching huggingface.co.
      //
      // Absent folder is normal and silent: weights are never committed. A
      // deploy that pre-caches them (`node scripts/fetch-model.mjs --max-mb=…`,
      // which the Pages workflow runs) ships them from its own origin, and then
      // the browser loads that copy first and never asks Hugging Face for it.
      const ggufSrc = path.resolve('.cache/waffle-ai');
      if (fs.existsSync(ggufSrc)) {
        // GitHub Pages has a ~1 GB soft cap per site and this build already ships
        // ~407 MB (232 MB of it the games cabinet), so cap what we add rather than
        // quietly pushing a deploy over it. Smallest first: a tight budget should
        // still yield a working model instead of one huge file and nothing else.
        const SELF_HOST_TOTAL_MAX = (Number(process.env.WAFFLE_SELF_HOST_MB) > 0
          ? Number(process.env.WAFFLE_SELF_HOST_MB)
          : 400) * 1024 ** 2;
        const ggufOut = path.resolve('dist/api/waffle-ai/gguf');
        const files = fs.readdirSync(ggufSrc)
          .filter(f => f.endsWith('.gguf'))
          .map(f => ({ f, size: fs.statSync(path.join(ggufSrc, f)).size }))
          .sort((a, b) => a.size - b.size);
        let used = 0;
        let copied = 0;
        for (const { f, size } of files) {
          if (used + size > SELF_HOST_TOTAL_MAX) {
            console.warn(`[waffle] not self-hosting ${f} (${Math.round(size / 1024 ** 2)} MB) — would exceed the ${Math.round(SELF_HOST_TOTAL_MAX / 1024 ** 2)} MB budget; it will download from Hugging Face instead`);
            continue;
          }
          fs.mkdirSync(ggufOut, { recursive: true });
          fs.copyFileSync(path.join(ggufSrc, f), path.join(ggufOut, f));
          used += size;
          copied++;
        }
        if (copied) {
          console.log(`[waffle] self-hosting ${copied} GGUF model(s), ${Math.round(used / 1024 ** 2)} MB, at dist/api/waffle-ai/gguf/`);
        }
      }
      const ortRuntimes = resolveOrtRuntimes();
      const copyOrtRuntime = (srcDist, outDir, version) => {
        if (!srcDist || !fs.existsSync(srcDist)) return false;
        fs.mkdirSync(outDir, { recursive: true });
        let copied = 0;
        for (const f of fs.readdirSync(srcDist)) {
          if (ORT_RUNTIME_FILES.test(f)) {
            fs.copyFileSync(path.join(srcDist, f), path.join(outDir, f));
            copied++;
          }
        }
        // Lets the browser verify that the WASM factory matches the ORT JS it
        // was handed, and fall back to the CDN copy when it does not.
        fs.writeFileSync(path.join(outDir, 'ort-version.json'), JSON.stringify({ version: version || '' }));
        return copied > 0;
      };
      copyOrtRuntime(ortRuntimes.image?.dist, 'dist/ort', ortRuntimes.image?.version);
      // Only ship a second copy when the chat pipeline (transformers.js) really
      // was built against a different onnxruntime-web than the image pipeline.
      if (ortRuntimes.chat?.dist && ortRuntimes.chat.dist !== ortRuntimes.image?.dist) {
        copyOrtRuntime(ortRuntimes.chat.dist, 'dist/ort-chat', ortRuntimes.chat.version);
      }
      dedupeOrtAssets(['dist/ort-chat', 'dist/ort']);
      // The image engine's tokenizer, as plain files. flux-klein.js resolves it
      // with `new URL('../tokenizer/', import.meta.url)` and marks the call
      // `@vite-ignore`, so Rollup emits no directory for it; the package ships the
      // files and the browser needs them served (~5 MB, once). waffle-image-gen.js
      // probes this path and passes it to the engine as `tokenizerUrl`.
      const kleinTokSrc = path.resolve('node_modules/flux-klein.js/tokenizer');
      if (fs.existsSync(kleinTokSrc)) {
        const kleinTokOut = path.resolve('dist/flux-klein-tokenizer');
        fs.mkdirSync(kleinTokOut, { recursive: true });
        for (const f of ['tokenizer.json', 'tokenizer_config.json', 'chat_template.jinja']) {
          const src = path.join(kleinTokSrc, f);
          if (fs.existsSync(src)) fs.copyFileSync(src, path.join(kleinTokOut, f));
        }
      }
      const wllamaDist = path.resolve('node_modules/@wllama/wllama/esm/wasm');
      if (fs.existsSync(wllamaDist)) {
        fs.mkdirSync('dist/wllama', { recursive: true });
        for (const f of fs.readdirSync(wllamaDist)) {
          if (f.endsWith('.wasm')) {
            fs.copyFileSync(path.join(wllamaDist, f), path.join('dist/wllama', f));
          }
        }
      }
      const wllamaCompatDist = path.resolve('node_modules/@wllama/wllama-compat/wasm');
      if (fs.existsSync(wllamaCompatDist)) {
        fs.mkdirSync('dist/wllama-compat', { recursive: true });
        for (const f of fs.readdirSync(wllamaCompatDist)) {
          if (f.endsWith('.wasm') || f.endsWith('.js')) {
            fs.copyFileSync(path.join(wllamaCompatDist, f), path.join('dist/wllama-compat', f));
          }
        }
      }
      // The backup kitchen does not ship as a page. Rollup has just built
      // dist/backup.html — a shell of a few KB whose scripts and styles are
      // already separate files under dist/assets/ — so the shell is ciphered
      // into a .txt that looks like build junk and the page itself is deleted.
      // /backup.html then 404s on GitHub Pages, and the only way in is the string
      // typed at Waffle AI, which is also the key this was encoded with.
      //
      // This runs before the shell walk below on purpose: the worker precaches
      // what is on disk, so it caches the .txt (a few KB, and the door then works
      // offline) and never sees a backup.html that no longer exists.
      const backupPage = path.resolve('dist/backup.html');
      if (fs.existsSync(backupPage)) {
        const payload = encodePayload(fs.readFileSync(backupPage, 'utf8'));
        fs.writeFileSync(path.resolve('dist', BACKUP_DOOR_FILE), payload);
        fs.rmSync(backupPage);
        // The name is deliberately not printed. This line lands in the public Actions
        // log of every deploy, and a build log that announces which file the
        // disguised kitchen shipped as defeats the disguise completely — the name
        // was sitting in those logs the whole time. Size and outcome are enough
        // for whoever is watching a build, and only they need more than that.
        console.log(`[waffle] backup kitchen disguised and written (${(payload.length / 1024).toFixed(1)} KB, key held nowhere in plain text); dist/backup.html removed`);
      } else {
        console.warn('[waffle] dist/backup.html was not built, so there is no backup kitchen to disguise');
      }
      if (!backupPassphrase()) throw new Error('the door has no passphrase');

      // The four days of gifts are an event and not a feature, so the build stops
      // shipping them once the event is over. `public/gifts/` has already been copied
      // into dist/ by the time this runs — that is what Vite does with publicDir — so
      // this deletes rather than skips. It runs before the shell walk below for the
      // same reason the backup door does: the worker precaches what is on disk, and it
      // should never precache four files that are about to be removed.
      //
      // This needs no workflow and no human. Any build made after the 25th of December
      // 2026 ships no gifts, so the deployed site stops serving them the first time it
      // is redeployed, whether or not anybody remembered to clean the repository out.
      const giftOut = path.resolve('dist/gifts');
      if (!giftsStillShip()) {
        if (fs.existsSync(giftOut)) {
          const gone = fs.readdirSync(giftOut).length;
          fs.rmSync(giftOut, { recursive: true, force: true });
          console.log(`[gifts] the event ended on the ${GIFT_CHRISTMAS_DAY}th of December ${GIFT_YEAR}: dist/gifts/ removed (${gone} file(s)), so this build serves no gifts`);
        } else {
          console.log(`[gifts] the event ended on the ${GIFT_CHRISTMAS_DAY}th of December ${GIFT_YEAR}, and there was nothing in dist/gifts/ to remove`);
        }
      } else if (fs.existsSync(giftOut)) {
        const n = fs.readdirSync(giftOut).filter(f => f.endsWith('.txt')).length;
        console.log(`[gifts] shipping ${n} gift(s) in dist/gifts/; the tree takes itself down and the build stops shipping them after the ${GIFT_CHRISTMAS_DAY}th of December ${GIFT_YEAR}`);
      }

      // Cache the application shell, not hundreds of megabytes of optional games/runtimes.
      const files = [];
      function walk(dir) {
        for (const f of fs.readdirSync(dir, { withFileTypes: true })) {
          const p = path.join(dir, f.name);
          if (f.isDirectory()) walk(p);
          else files.push('./' + path.relative('dist', p).split(path.sep).join('/'));
        }
      }
      walk('dist');
      const shell = files.filter(p => !p.startsWith('./games/') && !p.startsWith('./runtimes/') && !p.startsWith('./ort/') && !p.startsWith('./ort-chat/') && !p.startsWith('./wllama/') && !p.startsWith('./wllama-compat/') && !p.startsWith('./flux-klein-tokenizer/') && !p.endsWith('.wasm') && p !== './sw.js');
      const version = 'bite-' + Date.now();
      // The worker only exists on static hosts (GitHub Pages), where there is no
      // llama.cpp server and no COOP/COEP. It has to:
      //   - answer /api/waffle-ai/* instantly instead of letting the host return
      //     a 404 HTML page (the client then knows it is a static deploy at once),
      //   - stay out of the way of the huge runtime assets (transformers.js keeps
      //     its own copy of the ORT wasm, so caching it twice only burns quota),
      //   - work from a sub-path, so nothing may assume the site lives at "/".
      const swSource = `
const CACHE = __CACHE__;
const SHELL = __SHELL__;
const SCOPE = new URL('.', self.location.href).href;
const BIG_ASSET = /\\.(wasm|gguf|onnx|bin|safetensors|zip|mp4|webm)$/i;
const MAX_CACHE_BYTES = 8 * 1024 * 1024;

// CodeHub's runtimes are fetched once, and then they work offline.
//
// The shell cache above deliberately leaves them out: between them they are
// hundreds of megabytes, and precaching that on every deploy would make a first
// visit worse than having no worker at all. Leaving them out entirely is the
// other failure, and it only shows up offline, because BIG_ASSET and
// MAX_CACHE_BYTES keep out exactly the runtimes that were worth keeping: PHP is
// 13 MB with a .wasm beside it, jq and SQLite are .wasm, Pyodide is bigger than
// both. A CodeHub tab that had run SQLite a hundred times still needed the
// network for the hundred-and-first, and a tunnel turned every heavy language
// into a missing file -- the languages that cost the most to fetch were the only
// ones that could not be fetched at all without a connection.
//
// So this cache is cache-first, has no size exclusion, and survives a deploy.
// The last part is why it has its own name and its own exemption in the activate
// handler below: a runtime that is re-downloaded on every build was never
// fetched once.
const RUNTIME_CACHE = 'bite-runtimes-v1';
const RUNTIME_PREFIX = SCOPE + 'runtimes/';
// Younger than this, a runtime is served with no network at all -- that is the
// point of the cache, and revalidating 13 MB on every run would cost more than
// it buys. Older than this it is served anyway and refreshed behind the answer,
// so a runtime that changed in a release reaches a returning visitor without
// making that visitor wait for it.
const RUNTIME_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;
// One runtime bigger than this is a mistake somewhere, not a thing to store.
const RUNTIME_MAX_BYTES = 64 * 1024 * 1024;
// How much of the origin's quota this cache may take. Runtimes are worth keeping
// and they are still not worth filling a disk: past this the fetch succeeds, it
// just is not stored.
const RUNTIME_QUOTA_FRACTION = 0.6;

// GitHub Pages cannot send COOP/COEP, so a deployed kitchen has no
// SharedArrayBuffer and every runtime runs one thread: wllama asks for
// n_threads = 1 and ONNX Runtime is pinned to numThreads = 1, both because
// crossOriginIsolated is false. A service worker *can* send them, and this one
// did: it re-served the document with COOP same-origin and COEP credentialless
// so the next navigation would boot isolated and the two AI runtimes could use
// every core.
//
// That is measured, not argued, and it cost far more than it bought. Chromium
// refuses to construct a dedicated worker from a page in that state — with an
// empty error message and nothing in the console, so it looks exactly like a
// missing file. Every language in CodeHub runs in a worker, and so do the Regex
// Tester and the three formatters, so all of them were dead on the deployed site
// while working on any server that had no service worker registered. Serving the
// same document without those two headers is the only variable that brings them
// back: leaving the worker to intercept nothing changes nothing, and dropping
// only the cache put() changes nothing.
//
// So the headers are gone and the AI runtimes stay on one thread, which is what
// they already do in every browser that does not understand credentialless.
// Multi-core inference is a speed-up. A cupboard that cannot start a runtime at
// all is not.

function staticHostAnswer() {
  return new Response(
    JSON.stringify({ ok: false, static: true, error: 'No llama.cpp server on this static host — using the in-browser runtimes.' }),
    { status: 501, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } }
  );
}

self.addEventListener('install', e => {
  e.waitUntil(
    caches.open(CACHE)
      // One missing file must not kill the whole install.
      .then(c => Promise.allSettled(SHELL.map(u => c.add(u))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys()
      // RUNTIME_CACHE is exempt on purpose. Every other cache here is a version
      // of the shell and is meant to die with its build; this one holds the
      // runtimes, and deleting it on each deploy is how a 13 MB download comes
      // back for everybody who already paid for it.
      .then(keys => Promise.all(keys.filter(k => k.startsWith('bite-') && k !== CACHE && k !== RUNTIME_CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

// A cached runtime whose date cannot be read is treated as old rather than as
// new, because "cannot tell" must not quietly become "keep forever".
function runtimeStale(hit) {
  const date = hit.headers.get('date');
  if (!date) return true;
  const at = Date.parse(date);
  if (Number.isNaN(at)) return true;
  return Date.now() - at > RUNTIME_MAX_AGE_MS;
}

// Stored only when the browser says there is room. A device that is nearly full
// gets a working runtime and no copy of it, which is the right way round: the
// copy is the convenience and the run is the feature.
function runtimeStore(cache, req, res) {
  const len = Number(res.headers.get('content-length') || '0');
  if (len && len > RUNTIME_MAX_BYTES) return;
  const put = () => cache.put(req, res).catch(() => {});
  if (!navigator.storage || !navigator.storage.estimate) { put(); return; }
  navigator.storage.estimate().then(est => {
    const quota = est.quota || 0;
    const usage = est.usage || 0;
    if (!quota || usage + len <= quota * RUNTIME_QUOTA_FRACTION) put();
  }).catch(put);
}

function runtimeAnswer(req) {
  return caches.open(RUNTIME_CACHE).then(cache => cache.match(req).then(hit => {
    if (hit && !runtimeStale(hit)) return hit;
    const network = fetch(req).then(r => {
      if (r.ok && r.type === 'basic') runtimeStore(cache, req, r.clone());
      return r;
    });
    // Stale but present: answer now, refresh behind it. If the refresh fails the
    // answer has already gone out, so being offline costs nothing extra here.
    if (hit) { network.catch(() => {}); return hit; }
    // Nothing stored yet, so the network is the only answer there is.
    return network.catch(() => Response.error());
  }));
}

self.addEventListener('fetch', e => {
  const req = e.request;
  let u;
  try { u = new URL(req.url); } catch { return; }
  if (u.origin !== self.location.origin) return;

  // The chat API only exists on the dev/preview server; on a static host answer
  // at once so Waffle AI switches to the browser runtimes without a 404 round
  // trip. One path under it is *not* that API: the build can ship real GGUF model
  // files there. Answering those with a 501 would make a site that carries the
  // weights look like it carries nothing, and every load would go back to
  // Hugging Face \u2014 the exact thing self-hosting is for.
  //
  // The image model's weights are not on this list: FLUX.2 Klein streams them from
  // huggingface.co, a different origin, and the cross-origin check above has
  // already let those requests through untouched. A path that used to be here,
  // api/waffle-ai/sd-models/, pointed at two Stable Diffusion checkpoints that no
  // build ever produced \u2014 every /imagine 404'd on it. That engine is gone; see
  // the header of waffle-image-gen.js.
  const SERVED_STATIC = ['api/waffle-ai/gguf/'];
  const isServedStatic = SERVED_STATIC.some(prefix => u.href.startsWith(SCOPE + prefix));
  if (!isServedStatic && u.href.startsWith(SCOPE + 'api/')) {
    e.respondWith(staticHostAnswer());
    return;
  }

  if (req.method !== 'GET') return;
  // CodeHub's runtimes go to their own cache before anything else decides they
  // are too big to keep, which is the decision that left them unkept.
  if (u.href.startsWith(RUNTIME_PREFIX)) {
    e.respondWith(runtimeAnswer(req));
    return;
  }
  const isBigAsset = BIG_ASSET.test(u.pathname);
  const isDocument = req.mode === 'navigate';

  e.respondWith(
    fetch(req).then(r => {
      if (r.ok && r.type === 'basic' && !isBigAsset) {
        const len = Number(r.headers.get('content-length') || '0');
        if (!len || len <= MAX_CACHE_BYTES) {
          const copy = r.clone();
          caches.open(CACHE).then(c => c.put(req, copy)).catch(() => {});
        }
      }
      // A document is passed through exactly as the host sent it. Rewriting its
      // headers is what stopped every worker on the site from starting.
      return r;
    }).catch(() => caches.match(req).then(hit => hit || (
      isDocument ? caches.match(SCOPE + 'index.html') : Response.error()
    )))
  );
});
`;
      fs.writeFileSync(
        'dist/sw.js',
        swSource
          .replace('__CACHE__', JSON.stringify(version))
          .replace('__SHELL__', JSON.stringify(shell))
      );

      // The offline manifest the desktop wrapper syncs against (desktop/
      // offline_sync.py). Every file in the finished dist, hashed, with the
      // application shell split from the heavy payloads the way the shell list
      // above already splits them. The wrapper compares digests before it
      // downloads anything, so a launch that is already current costs one
      // small request. This runs last on purpose: hashing anything written
      // afterwards would describe a dist that never shipped. Hashing streams
      // in chunks because a self-hosted GGUF can be hundreds of MB and must
      // not be held in memory to be measured.
      {
        const EXTRA_PREFIXES = ['./games/', './runtimes/', './ort/', './ort-chat/', './wllama/', './wllama-compat/', './flux-klein-tokenizer/', './api/'];
        const hashFile = p => {
          const h = createHash('sha256');
          const fd = fs.openSync(p, 'r');
          const buf = Buffer.alloc(1024 * 1024);
          let bytes = 0, n;
          while ((n = fs.readSync(fd, buf, 0, buf.length, null)) > 0) {
            h.update(buf.subarray(0, n));
            bytes += n;
          }
          fs.closeSync(fd);
          return { sha256: h.digest('hex'), bytes };
        };
        const found = [];
        const walkAll = dir => {
          for (const f of fs.readdirSync(dir, { withFileTypes: true })) {
            const p = path.join(dir, f.name);
            if (f.isDirectory()) walkAll(p);
            else if (f.isFile()) found.push(p);
          }
        };
        walkAll('dist');
        const files = [];
        let coreBytes = 0, extraBytes = 0;
        for (const p of found) {
          const rel = './' + path.relative('dist', p).split(path.sep).join('/');
          if (rel === './offline-manifest.json') continue;
          const { sha256, bytes } = hashFile(p);
          const core = !EXTRA_PREFIXES.some(x => rel.startsWith(x)) && !rel.endsWith('.gguf');
          files.push({ path: rel.slice(2), sha256, bytes, core });
          if (core) coreBytes += bytes; else extraBytes += bytes;
        }
        files.sort((a, b) => (a.path < b.path ? -1 : 1));
        const digestOf = list => createHash('sha256').update(list.map(f => `${f.path} ${f.sha256}\n`).join('')).digest('hex');
        let appVersion = 'dev';
        try {
          appVersion = fs.readFileSync('app-version.js', 'utf8').match(/APP_VERSION = '([^']+)'/)?.[1] || appVersion;
        } catch {}
        const manifest = {
          version: appVersion,
          coreDigest: digestOf(files.filter(f => f.core)),
          extrasDigest: digestOf(files.filter(f => !f.core)),
          files
        };
        fs.writeFileSync('dist/offline-manifest.json', JSON.stringify(manifest, null, 1));
        console.log(`[desktop] offline manifest written (${files.length} files, ${Math.round(coreBytes / 1024 ** 2)} MB core / ${Math.round(extraBytes / 1024 ** 2)} MB extra, app ${appVersion})`);
      }
    }
  }]
});
