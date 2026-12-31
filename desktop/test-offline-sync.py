"""Headless self-test for offline_sync.py — no Qt, no network beyond loopback.

Run it with any Python 3.10+:

    python test-offline-sync.py

It stands up a throwaway http.server over a miniature "hosted site" (with a
manifest built the same way vite.config.js builds the real one), then walks
the wrapper's launch sequence against a scratch storage folder: first fetch,
warm-launch fast path, a changed deploy, a locally deleted file, the extras
tier, offline launches with and without a saved copy, a hostile manifest,
and cancellation. Exits non-zero on the first failure.
"""
from __future__ import annotations

import hashlib
import json
import sys
import tempfile
import threading
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

import offline_sync as sync


def check(cond, label):
    if not cond:
        raise AssertionError(label)
    print(f"  ok - {label}")


def build_manifest(root: Path, version="9.9.9-test"):
    files = []
    for path in sorted(root.rglob("*")):
        if not path.is_file() or path.name == sync.MANIFEST_NAME:
            continue
        rel = path.relative_to(root).as_posix()
        core = not (rel.startswith(("games/", "runtimes/")) or rel.endswith(".gguf"))
        files.append({
            "path": rel,
            "sha256": sync.file_sha256(path),
            "bytes": path.stat().st_size,
            "core": core,
        })
    manifest = {
        "version": version,
        "coreDigest": sync.digest_of([f for f in files if f["core"]]),
        "extrasDigest": sync.digest_of([f for f in files if not f["core"]]),
        "files": files,
    }
    (root / sync.MANIFEST_NAME).write_text(json.dumps(manifest), encoding="utf-8")
    return manifest


class Quiet(SimpleHTTPRequestHandler):
    def log_message(self, *args):  # noqa: D102 - silence the test server
        pass


def main():
    tmp = Path(tempfile.mkdtemp(prefix="bsu-sync-test-"))
    remote = tmp / "remote"
    (remote / "assets").mkdir(parents=True)
    (remote / "games").mkdir()
    (remote / "index.html").write_text("<h1>kitchen v1</h1>", encoding="utf-8")
    (remote / "assets/app.js").write_text("console.log('v1')", encoding="utf-8")
    (remote / "sw.js").write_text("// worker v1", encoding="utf-8")
    (remote / "games/roper.html").write_text("<p>a game</p>", encoding="utf-8")
    (remote / "model.gguf").write_bytes(b"\0" * 300_000)
    build_manifest(remote)

    handler = lambda *a, **kw: Quiet(*a, directory=str(remote), **kw)
    server = ThreadingHTTPServer(("127.0.0.1", 0), handler)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    base = f"http://127.0.0.1:{server.server_address[1]}/"
    storage = tmp / "storage"
    site = sync.site_dir(storage)

    print("first launch: core fetched, extras not yet")
    seen = []
    result = sync.prepare_core(base, storage, progress=lambda d, t: seen.append((d, t)))
    check(result == "ready", "prepare_core says ready")
    check((site / "index.html").is_file(), "index.html landed")
    check((site / "assets/app.js").read_text() == "console.log('v1')", "core bundle landed intact")
    check(not (site / "games/roper.html").exists(), "extras are not standing in front of the launch")
    check(seen and seen[-1][0] == seen[-1][1] > 0, "progress reached the byte total")
    state = sync.load_state(storage)
    check(state.get("coreDigest"), "core digest recorded")

    print("warm launch: check first, download nothing")
    result = sync.prepare_core(base, storage)
    check(result == "current", "prepare_core fast path")

    print("a changed deploy: only the difference is fetched")
    (remote / "assets/app.js").write_text("console.log('v2 - longer')", encoding="utf-8")
    build_manifest(remote, version="9.9.10-test")
    (site / "stale-bundle.js").write_text("from an older deploy", encoding="utf-8")
    result = sync.prepare_core(base, storage)
    check(result == "ready", "prepare_core notices the new digest")
    check((site / "assets/app.js").read_text() == "console.log('v2 - longer')", "new bundle in place")
    check(not (site / "stale-bundle.js").exists(), "stale bundle pruned")

    print("a locally deleted core file is restored even when digests match")
    (site / "sw.js").unlink()
    result = sync.prepare_core(base, storage)
    check(result == "ready" and (site / "sw.js").is_file(), "missing core file re-fetched")

    print("extras sync in the background")
    result = sync.prepare_extras(base, storage)
    check(result == "ready", "prepare_extras says ready")
    check((site / "games/roper.html").is_file(), "game landed")
    check((site / "model.gguf").stat().st_size == 300_000, "model weight landed whole")
    check(sync.prepare_extras(base, storage) == "current", "second extras pass is a no-op")

    print("hostile manifest: traversal paths are refused wholesale")
    evil = json.loads((remote / sync.MANIFEST_NAME).read_text())
    evil["files"] = evil["files"] + [{
        "path": "../escape.txt", "sha256": "0" * 64, "bytes": 1, "core": True,
    }]
    evil["coreDigest"] = sync.digest_of([f for f in evil["files"] if f["core"]])
    (remote / sync.MANIFEST_NAME).write_text(json.dumps(evil), encoding="utf-8")
    check(sync.fetch_manifest(base) is None, "fetch_manifest rejects '..' paths")
    check(sync.prepare_core(base, storage) == "offline-local", "and the launch falls back to the saved copy")
    build_manifest(remote, version="9.9.10-test")

    print("offline: saved copy serves when there is one, error when there is not")
    dead = "http://127.0.0.1:1/"
    check(sync.prepare_core(dead, storage) == "offline-local", "offline with a saved copy launches it")
    try:
        sync.prepare_core(dead, tmp / "fresh-storage")
        raise AssertionError("expected SyncError")
    except sync.SyncError:
        print("  ok - offline with no saved copy refuses cleanly")

    print("cancellation stops a download pass between files")
    (remote / "assets/app.js").write_text("console.log('v3')", encoding="utf-8")
    build_manifest(remote, version="9.9.11-test")
    try:
        sync.prepare_core(base, storage, cancel=lambda: True)
        raise AssertionError("expected SyncError(cancelled)")
    except sync.SyncError as exc:
        check(str(exc) == "cancelled", "cancelled pass raises cancelled")
    check("v2" in (site / "assets/app.js").read_text(), "and the working copy is untouched")

    server.shutdown()
    print(f"\nPASS - offline sync self-test (scratch kept at {tmp})")


if __name__ == "__main__":
    main()
