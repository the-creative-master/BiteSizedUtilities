"""Offline site sync for the desktop wrapper: check first, fetch only what changed.

The wrapper serves the kitchen from a folder on disk (see launcher.py), so the
site has to get there somehow. It gets there from the hosted site itself: the
build writes offline-manifest.json into dist/ (vite.config.js, closeBundle),
listing every shipped file with its sha256, split into the application shell
("core", a few MB) and the heavy payloads ("extras": games, runtimes, model
weights). On launch the wrapper fetches that one small file, compares digests,
and only downloads what differs — nothing at all when the copy on disk is
current, which is the common case and why a warm launch is fast and works
fully offline.

Everything here is plain stdlib and knows nothing about Qt, so the whole flow
can be exercised headlessly (desktop/test-offline-sync.py does exactly that
against a throwaway http.server).
"""
from __future__ import annotations

import hashlib
import json
import os
import urllib.parse
import urllib.request
from pathlib import Path

MANIFEST_NAME = "offline-manifest.json"
STATE_NAME = "sync-state.json"
USER_AGENT = "BiteSizedUtilities-Desktop-Updater"
FETCH_TIMEOUT = 6  # seconds; the check must never hold a launch hostage
_CHUNK = 1024 * 256


class SyncError(Exception):
    """The site could not be made ready to serve."""


def site_dir(storage_root: Path) -> Path:
    """Where the synced copy of the hosted site lives on this machine."""
    return Path(storage_root) / "site"


def _state_path(storage_root: Path) -> Path:
    return Path(storage_root) / STATE_NAME


def load_state(storage_root: Path) -> dict:
    try:
        return json.loads(_state_path(storage_root).read_text(encoding="utf-8"))
    except Exception:
        return {}


def save_state(storage_root: Path, state: dict) -> None:
    path = _state_path(storage_root)
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix(".tmp")
    tmp.write_text(json.dumps(state), encoding="utf-8")
    os.replace(tmp, path)


def file_sha256(path: Path) -> str | None:
    try:
        h = hashlib.sha256()
        with open(path, "rb") as fh:
            for chunk in iter(lambda: fh.read(_CHUNK), b""):
                h.update(chunk)
        return h.hexdigest()
    except OSError:
        return None


def digest_of(files) -> str:
    """The digest definition both sides share: sha256 over 'path sha256' lines.

    The build computes it for core and extras separately; the wrapper
    recomputes it from the fetched manifest before trusting anything in it,
    so a truncated or edited manifest fails closed instead of planning a
    download from numbers nobody verified.
    """
    h = hashlib.sha256()
    for f in files:
        h.update(f"{f['path']} {f['sha256']}\n".encode("utf-8"))
    return h.hexdigest()


def valid_relpath(rel: str) -> bool:
    """A manifest path we are willing to write under the site folder.

    Relative, no traversal, no absolute or drive-prefixed paths: the manifest
    arrives over the network, and its say-so alone must never be able to aim
    a write outside the folder the wrapper owns.
    """
    if not rel or rel.startswith(("/", "\\")) or ":" in rel.split("/")[0]:
        return False
    parts = Path(rel).parts
    return ".." not in parts and all(part not in ("", ".") for part in parts)


def fetch_manifest(base_url: str) -> dict | None:
    """The hosted manifest, or None when the host cannot be reached in time."""
    url = urllib.parse.urljoin(base_url, MANIFEST_NAME)
    req = urllib.request.Request(
        url, headers={"User-Agent": USER_AGENT, "Accept": "application/json"}
    )
    try:
        with urllib.request.urlopen(req, timeout=FETCH_TIMEOUT) as resp:
            data = json.loads(resp.read().decode("utf-8"))
    except Exception:
        return None
    try:
        core = [f for f in data["files"] if f.get("core")]
        extra = [f for f in data["files"] if not f.get("core")]
        if digest_of(core) != data.get("coreDigest") or digest_of(extra) != data.get("extrasDigest"):
            return None
        if not all(valid_relpath(str(f.get("path", ""))) for f in data["files"]):
            return None
    except Exception:
        return None
    return data


def has_local_site(root: Path) -> bool:
    return (root / "index.html").is_file()


def plan_downloads(root: Path, files) -> list[dict]:
    """Entries whose local copy is missing or does not hash to the manifest's word."""
    todo = []
    for f in files:
        local = root / f["path"]
        if not local.is_file() or file_sha256(local) != f["sha256"]:
            todo.append(f)
    return todo


def download_entry(base_url: str, entry: dict, root: Path, progress=None) -> None:
    """Fetch one file, verify size and sha256 against the manifest, move it into place.

    The bytes land in a .part sibling first and are renamed over the target
    only after the hash matches, so an interrupted download can never leave a
    half-written file where the server will happily serve it.
    """
    url = urllib.parse.urljoin(base_url, urllib.parse.quote(entry["path"]))
    req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
    dest = root / entry["path"]
    dest.parent.mkdir(parents=True, exist_ok=True)
    tmp = dest.with_name(dest.name + ".part")
    h = hashlib.sha256()
    seen = 0
    try:
        with urllib.request.urlopen(req, timeout=60) as resp, open(tmp, "wb") as out:
            for chunk in iter(lambda: resp.read(_CHUNK), b""):
                out.write(chunk)
                h.update(chunk)
                seen += len(chunk)
                if progress:
                    progress(len(chunk))
        if seen != entry.get("bytes") or h.hexdigest() != entry["sha256"]:
            raise SyncError(f"downloaded {entry['path']} failed its hash check")
        os.replace(tmp, dest)
    except BaseException:
        try:
            tmp.unlink(missing_ok=True)
        except OSError:
            pass
        raise


def sync_files(base_url, root, files, progress=None, cancel=None) -> int:
    """Download whatever plan_downloads finds wanting. Returns files fetched.

    progress(done_bytes, total_bytes) is called as bytes land; cancel() is
    polled between files and raising SyncError('cancelled') abandons the rest.
    """
    todo = plan_downloads(root, files)
    total = sum(int(f.get("bytes", 0)) for f in todo)
    done = 0

    def tick(n):
        nonlocal done
        done += n
        if progress:
            progress(done, total)

    fetched = 0
    for entry in todo:
        if cancel is not None and cancel():
            raise SyncError("cancelled")
        download_entry(base_url, entry, root, tick)
        fetched += 1
    return fetched


def prune(root: Path, keep_paths) -> int:
    """Remove local files the current manifest no longer ships (stale hashed bundles)."""
    removed = 0
    if not root.is_dir():
        return 0
    for path in sorted(root.rglob("*"), reverse=True):
        if path.is_file():
            if path.relative_to(root).as_posix() not in keep_paths:
                path.unlink(missing_ok=True)
                removed += 1
        elif path.is_dir():
            try:
                path.rmdir()
            except OSError:
                pass
    return removed


def _all_core_present(root: Path, core) -> bool:
    return all((root / f["path"]).is_file() for f in core)


def prepare_core(base_url, storage_root, progress=None, cancel=None) -> str:
    """Bring the application shell current. The check comes first, always.

    Returns 'current' when the hosted core digest already matches what this
    machine synced last time (one small request, nothing downloaded — the
    fast path the whole design exists for), 'ready' after downloading what
    differed, and 'offline-local' when the host cannot be reached but a
    saved copy exists to serve. Raises SyncError when there is nothing to
    serve at all.
    """
    root = site_dir(storage_root)
    state = load_state(storage_root)
    remote = fetch_manifest(base_url)
    if remote is None:
        if has_local_site(root):
            return "offline-local"
        raise SyncError(
            "No saved copy of the kitchen on this computer, and the hosted "
            "site could not be reached to fetch one. Connect to the internet "
            "once and try again."
        )
    core = [f for f in remote["files"] if f.get("core")]
    if state.get("coreDigest") == remote["coreDigest"] and _all_core_present(root, core):
        return "current"
    sync_files(base_url, root, core, progress, cancel)
    if not has_local_site(root):
        raise SyncError("The download finished but there is no page to show.")
    prune(root, {f["path"] for f in remote["files"]})
    state["coreDigest"] = remote["coreDigest"]
    state["version"] = remote.get("version", "")
    save_state(storage_root, state)
    return "ready"


def prepare_extras(base_url, storage_root, progress=None, cancel=None) -> str:
    """Bring the heavy payloads current, in the background, best-effort.

    Runs after the window is already up: games, runtimes and model weights
    are hundreds of megabytes and must never stand between a click and the
    kitchen. A failure here (offline, cancelled) changes nothing on screen;
    the next launch simply tries again. Returns 'current', 'ready' or
    'offline'.
    """
    root = site_dir(storage_root)
    state = load_state(storage_root)
    remote = fetch_manifest(base_url)
    if remote is None:
        return "offline"
    extra = [f for f in remote["files"] if not f.get("core")]
    if state.get("extrasDigest") == remote["extrasDigest"]:
        return "current"
    sync_files(base_url, root, extra, progress, cancel)
    prune(root, {f["path"] for f in remote["files"]})
    state["extrasDigest"] = remote["extrasDigest"]
    save_state(storage_root, state)
    return "ready"
