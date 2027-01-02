"""Windows desktop wrapper for BiteSized Utilities, built with PySide6 and PyInstaller."""
from __future__ import annotations

import hashlib
import io
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
import threading
import urllib.request
import zipfile
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

# GPU acceleration on, WebGPU off — the 1.0.0 split. Set this before
# importing/initializing QtWebEngine so Chromium honours it: GPU rasterization
# and accelerated 2D canvas put paint, compositing and WebGL on the GPU, and
# the blocklist override stops a conservative driver profile from silently
# software-rendering the whole window. `--enable-unsafe-webgpu` is deliberately
# never added — and stripped if a caller's environment already carries it —
# because this wrapper does not claim WebGPU: the on-device AI's WebGPU path
# keeps its CPU fallbacks, exactly as the warnings say.
_GPU_FLAGS = ("--enable-gpu-rasterization", "--enable-accelerated-2d-canvas", "--ignore-gpu-blocklist")
_qt_flag_tokens = [
    token for token in os.environ.get("QTWEBENGINE_CHROMIUM_FLAGS", "").split()
    if token != "--enable-unsafe-webgpu"
]
for _flag in _GPU_FLAGS:
    if _flag not in _qt_flag_tokens:
        _qt_flag_tokens.append(_flag)
os.environ["QTWEBENGINE_CHROMIUM_FLAGS"] = " ".join(_qt_flag_tokens)

from PySide6.QtCore import Qt, QThread, QUrl, Signal
from PySide6.QtGui import QColor, QDesktopServices, QIcon
from PySide6.QtWebEngineCore import QWebEnginePage, QWebEngineProfile
from PySide6.QtWebEngineWidgets import QWebEngineView
from PySide6.QtWidgets import QApplication, QFileDialog, QMainWindow, QMessageBox, QProgressDialog, QStatusBar

from desktop_version import VERSION
from offline_sync import SyncError, has_local_site, prepare_core, prepare_extras, site_dir

# Where the hosted kitchen lives, and therefore where its offline manifest
# lives too: the wrapper checks that manifest first (offline_sync.py), fetches
# what changed, and only then serves the result from loopback. The hosted
# address is the sync source, never the page the window loads.
SITE_BASE_URL = "https://the-creative-master.github.io/BiteSizedUtilities/"
# Loopback ports tried in order for the local server. A stable port is a
# stable origin, and the kitchen's saved settings and threads are keyed by
# origin — an ephemeral port would hand every launch a fresh, empty kitchen.
LOCAL_SERVER_PORTS = range(18741, 18761)
GITHUB_REPO = "the-creative-master/BiteSizedUtilities"
# The app ships as a folder (onedir): PyInstaller lays the exe and its Qt
# libraries side by side instead of packing them into a single file that
# extracts itself into a temp folder on every launch. Releases publish that
# folder as a zip, and the updater swaps the whole folder when it updates.
# The releases published before the onedir change shipped a single exe
# instead, and the updater still accepts that asset, so an old install can
# update straight to a folder.
APP_FOLDER_NAME = "BiteSizedUtilities"
ZIP_ASSET_NAME = "BiteSizedUtilities-win64.zip"
EXE_ASSET_NAME = "BiteSizedUtilities.exe"
# Shown whenever this build cannot fetch a newer version. The failed check is
# this build's own bug, not the visitor's connection, and the status line
# should say so plainly rather than reading as though nothing happened.
UPDATE_FETCH_WARNING = (
    "This EXE version can't fetch updates yet \u2014 a bug in how this build "
    "checks for new versions. A fix is coming shortly; the kitchen itself "
    "is unaffected."
)
USER_AGENT = "BiteSizedUtilities-Desktop-Updater"
MAX_UPDATE_BYTES = 600_000_000
# Ceiling on what an onedir update zip may expand to. The compressed size
# above is already capped; this stops a small archive from unpacking into a
# disk-filling one.
MAX_UPDATE_EXTRACTED_BYTES = 2_000_000_000
PROFILE_NAME = "BiteSizedUtilities"
# The kitchen's own body colour, taken from index.html. A webview paints white before
# the page has painted anything, and on a wrapper whose whole job is showing one page
# that white frame is the first thing anybody sees on every launch.
PAGE_BACKGROUND = "#eccd8f"


def storage_root() -> Path:
    """The folder this wrapper keeps the page's own data in, between launches."""
    base = os.environ.get("LOCALAPPDATA") or str(Path.home() / ".local" / "share")
    return Path(base) / PROFILE_NAME


def build_profile() -> QWebEngineProfile:
    """A profile with a name and a folder of its own, instead of the built-in default.

    This is the difference between a second launch and a first one. The kitchen is not
    bundled into the exe — the window serves the copy the sync check fetched from the
    hosted site (offline_sync.py) — and this profile is where everything that copy
    needs to start survives being closed: the settings, the saved threads, the keys
    somebody pasted in and the service worker's own copy of the kitchen all live here,
    keyed to the loopback origin the local server answers on.

    The paths are set explicitly rather than left to a location Qt derives, because
    there is nothing here that can measure what it derives for a PyInstaller one-file
    exe: no Windows machine exists within reach of this repository, so a wrapper that
    depended on a default would be depending on an unmeasured one. Named profiles and
    explicit paths are the documented way to keep data, and they keep it the same way
    whatever the default would have done.
    """
    profile = QWebEngineProfile(PROFILE_NAME)
    root = storage_root()
    profile.setPersistentStoragePath(str(root / "storage"))
    profile.setCachePath(str(root / "cache"))
    profile.setHttpCacheType(QWebEngineProfile.HttpCacheType.DiskHttpCache)
    profile.setPersistentCookiesPolicy(
        QWebEngineProfile.PersistentCookiesPolicy.ForcePersistentCookies
    )
    # A named download folder as the backstop: the window asks where to save
    # (on_download_requested), but a profile with no download path at all has
    # nowhere to put a request that arrives unanswered, which was the 1.0.0
    # bug in one line. Guarded, because newer Qt spellings of the property
    # move around and a wrapper must not crash on the spelling it got.
    downloads = root / "downloads"
    downloads.mkdir(parents=True, exist_ok=True)
    set_download_path = getattr(profile, "setDownloadPath", None)
    if callable(set_download_path):
        set_download_path(str(downloads))
    return profile


def version_tuple(value: str) -> tuple[int, ...] | None:
    match = re.search(r"(\d+(?:\.\d+){1,3})", value or "")
    return tuple(int(part) for part in match.group(1).split(".")) if match else None


def get_json(url: str):
    request = urllib.request.Request(
        url,
        headers={"User-Agent": USER_AGENT, "Accept": "application/vnd.github+json"},
    )
    with urllib.request.urlopen(request, timeout=15) as response:
        return json.loads(response.read().decode("utf-8"))


class AppPage(QWebEnginePage):
    """Keep the app site in its own window; open unrelated external pages normally."""
    def acceptNavigationRequest(self, url: QUrl, nav_type, is_main_frame: bool) -> bool:
        if is_main_frame and url.scheme() in ("http", "https") and url.host() not in ("127.0.0.1", "localhost", "the-creative-master.github.io"):
            QDesktopServices.openUrl(url)
            return False
        return True


class UpdateChecker(QThread):
    update_found = Signal(str, str, object)
    status = Signal(str)

    def run(self):
        try:
            release = get_json(f"https://api.github.com/repos/{GITHUB_REPO}/releases/latest")
            tag = str(release.get("tag_name", ""))
            latest, current = version_tuple(tag), version_tuple(VERSION)
            if not latest or not current or latest <= current:
                self.status.emit(f"BiteSized Utilities desktop v{VERSION}")
                return
            downloadable = [
                item for item in release.get("assets", [])
                if item.get("name") in (ZIP_ASSET_NAME, EXE_ASSET_NAME)
                and str(item.get("browser_download_url", "")).startswith("https://github.com/")
            ]
            # A release carrying both assets gets the zip read first: it is the
            # onedir build. The exe is only there for releases published
            # before the onedir change.
            asset = next((i for i in downloadable if i.get("name") == ZIP_ASSET_NAME), None)
            if asset is None:
                asset = next((i for i in downloadable if i.get("name") == EXE_ASSET_NAME), None)
            if not asset:
                self.status.emit("No desktop update asset in the latest release.")
                return
            found = re.search(r"\d+(?:\.\d+){1,3}", tag)
            self.update_found.emit(found.group(0) if found else tag, asset["browser_download_url"], asset.get("digest"))
        except Exception:
            self.status.emit(UPDATE_FETCH_WARNING)


# The two swap scripts apply_update writes. Both wait for this process to exit
# (a running Windows exe cannot overwrite itself, and a running folder cannot
# move), do their swap, and start the app again. The onefile script copies the
# new exe over the old. The onedir script moves the whole app folder aside,
# moves the new folder into its place, and deletes the old one; if the new
# folder does not land, it puts the old one back and starts that instead, so a
# failed swap leaves the previous install runnable rather than half-replaced.
_ONEFILE_APPLY_SCRIPT = r"""@echo off
setlocal
set "PID=%~1"
set "TARGET=%~2"
set "STAGED=%~3"
:wait_for_exit
tasklist /FI "PID eq %PID%" /NH | findstr /C:"%PID%" >nul
if not errorlevel 1 (timeout /t 1 /nobreak >nul & goto wait_for_exit)
copy /Y "%STAGED%" "%TARGET%" >nul 2>&1
if errorlevel 1 goto failed
del /q "%STAGED%" >nul 2>&1
start "" "%TARGET%"
exit /b 0
:failed
echo Update failed. Replace the app manually from the GitHub release. > "%TEMP%\BiteSizedUtilities-update-error.txt"
"""

_ONEDIR_APPLY_SCRIPT = r"""@echo off
setlocal
set "PID=%~1"
set "TARGET=%~2"
set "STAGEDDIR=%~3"
set "APPDIR=%~dp2"
if "%APPDIR:~-1%"=="\" set "APPDIR=%APPDIR:~0,-1%"
:wait_for_exit
tasklist /FI "PID eq %PID%" /NH | findstr /C:"%PID%" >nul
if not errorlevel 1 (timeout /t 1 /nobreak >nul & goto wait_for_exit)
if exist "%APPDIR%.old" rmdir /s /q "%APPDIR%.old"
move "%APPDIR%" "%APPDIR%.old" >nul 2>&1
if errorlevel 1 goto failed
move "%STAGEDDIR%" "%APPDIR%" >nul 2>&1
if errorlevel 1 goto restore
rmdir /s /q "%APPDIR%.old"
start "" "%TARGET%"
exit /b 0
:restore
if exist "%APPDIR%" rmdir /s /q "%APPDIR%"
move "%APPDIR%.old" "%APPDIR%" >nul 2>&1
if exist "%TARGET%" start "" "%TARGET%"
exit /b 0
:failed
echo Update failed. Replace the app manually from the GitHub release. > "%TEMP%\BiteSizedUtilities-update-error.txt"
"""


def _extract_update_zip(payload: bytes, dest: Path) -> None:
    """Extract an onedir update zip into dest, refusing paths outside it.

    The payload has already been checked against the sha256 digest GitHub
    reports for the asset, so this is not the integrity boundary — but a
    member that resolves outside the staging folder, or an archive that
    expands without limit, is a bug worth failing on rather than writing.
    """
    root = dest.resolve()
    root.mkdir(parents=True, exist_ok=True)
    total = 0
    with zipfile.ZipFile(io.BytesIO(payload)) as archive:
        for member in archive.infolist():
            target = (root / member.filename).resolve()
            if target == root:
                continue
            if root not in target.parents:
                raise ValueError("The update archive contains a path outside its folder.")
            if member.is_dir():
                target.mkdir(parents=True, exist_ok=True)
                continue
            total += member.file_size
            if total > MAX_UPDATE_EXTRACTED_BYTES:
                raise ValueError("The update archive expands beyond the expected size.")
            target.parent.mkdir(parents=True, exist_ok=True)
            with archive.open(member) as source, target.open("wb") as out:
                shutil.copyfileobj(source, out, length=1024 * 1024)


class UpdateDownloader(QThread):
    ready = Signal(str)
    failed = Signal(str)

    def __init__(self, url: str, digest: str | None):
        super().__init__()
        self.url = url
        self.digest = digest

    def run(self):
        try:
            request = urllib.request.Request(self.url, headers={"User-Agent": USER_AGENT})
            with urllib.request.urlopen(request, timeout=120) as response:
                size = int(response.headers.get("Content-Length", "0") or "0")
                if size and not 1_000_000 <= size <= MAX_UPDATE_BYTES:
                    raise ValueError("The update asset has an unexpected size.")
                payload = response.read(MAX_UPDATE_BYTES + 1)
            if not 1_000_000 <= len(payload) <= MAX_UPDATE_BYTES:
                raise ValueError("The downloaded update has an invalid size.")
            if self.digest and str(self.digest).startswith("sha256:"):
                expected = str(self.digest).split(":", 1)[1].lower()
                if hashlib.sha256(payload).hexdigest() != expected:
                    raise ValueError("The downloaded update failed its SHA-256 integrity check.")
            folder = Path(tempfile.gettempdir()) / "BiteSizedUtilities-update"
            folder.mkdir(parents=True, exist_ok=True)
            if self.url.endswith(".zip"):
                # The onedir asset: extract the folder it carries and hand
                # the folder itself to apply_update, which swaps it in
                # wholesale. Clean any earlier staging first, so a failed
                # attempt cannot leave half a folder that looks complete.
                extracted = folder / "extracted"
                shutil.rmtree(extracted, ignore_errors=True)
                _extract_update_zip(payload, extracted)
                app_folder = extracted / APP_FOLDER_NAME
                if not (app_folder / EXE_ASSET_NAME).is_file():
                    raise ValueError("The update archive does not contain the app folder.")
                self.ready.emit(str(app_folder))
                return
            staged = folder / EXE_ASSET_NAME
            staged.write_bytes(payload)
            self.ready.emit(str(staged))
        except Exception as exc:
            self.failed.emit(str(exc))


class _QuietHandler(SimpleHTTPRequestHandler):
    """Serve the synced site without logging every asset to nowhere in particular."""

    def log_message(self, *args):
        pass


def start_local_server(root: Path):
    """Serve the synced site on loopback and return (server, port).

    Loopback HTTP rather than file:// on purpose: the kitchen keeps settings,
    threads and keys in localStorage, which needs a real, stable origin.
    File URLs are opaque per-file in Chromium, and an ephemeral port would
    change the origin on every launch and hand back an empty kitchen.
    """
    handler = partial(_QuietHandler, directory=str(root))
    last_error = None
    server = None
    port = None
    for candidate in LOCAL_SERVER_PORTS:
        try:
            server = ThreadingHTTPServer(("127.0.0.1", candidate), handler)
            port = candidate
            break
        except OSError as exc:
            last_error = exc
    if server is None:
        raise SyncError(f"no free loopback port for the local server: {last_error}")
    threading.Thread(target=server.serve_forever, daemon=True).start()
    return server, port


class CoreSyncThread(QThread):
    """The launch check: compare digests first, download only what differs.

    Prepare_core answers 'current' without a single byte of site code moving
    when the copy on disk already matches the hosted manifest — that fast
    path is the entire point of checking before fetching.
    """

    progress = Signal(int, int)
    ready = Signal(str)
    failed = Signal(str)

    def __init__(self, parent=None):
        super().__init__(parent)
        self._cancelled = False

    def cancel(self):
        self._cancelled = True

    def run(self):
        try:
            status = prepare_core(
                SITE_BASE_URL,
                storage_root(),
                progress=lambda done, total: self.progress.emit(done, total),
                cancel=lambda: self._cancelled,
            )
            self.ready.emit(status)
        except SyncError as exc:
            self.failed.emit(str(exc))
        except Exception as exc:  # a sync bug must not hang the launch on the placeholder
            self.failed.emit(f"Checking for kitchen updates failed: {exc}")


class ExtrasSyncThread(QThread):
    """The heavy payloads (games, runtimes, models), fetched after first paint.

    Best-effort by design: it runs behind a window that is already usable,
    and any failure — offline, cancelled, closed — only means the next
    launch tries again.
    """

    progress = Signal(int, int)
    done = Signal(str)

    def __init__(self, parent=None):
        super().__init__(parent)
        self._cancelled = False

    def cancel(self):
        self._cancelled = True

    def run(self):
        try:
            status = prepare_extras(
                SITE_BASE_URL,
                storage_root(),
                progress=lambda done, total: self.progress.emit(done, total),
                cancel=lambda: self._cancelled,
            )
        except Exception:
            status = "offline"
        self.done.emit(status)


class MainWindow(QMainWindow):
    def __init__(self):
        super().__init__()
        self.setWindowTitle("BiteSized Utilities")
        self.resize(1360, 900)
        self.setMinimumSize(880, 620)
        icon_path = Path(__file__).resolve().parent / "desktop-assets" / "BiteSizedUtilities.ico"
        if icon_path.exists():
            self.setWindowIcon(QIcon(str(icon_path)))

        self.profile = build_profile()
        self.web = QWebEngineView(self)
        # Held on self for as long as the window lives: a page whose profile is
        # collected underneath it has no storage and no cache to read from.
        page = AppPage(self.profile, self.web)
        page.setBackgroundColor(QColor(PAGE_BACKGROUND))
        self.web.setPage(page)
        self.setCentralWidget(self.web)
        # Downloads the page asks for (a utility saved as one HTML file, a
        # chat exported, a document the AI handed back) arrive here instead of
        # nowhere: 1.0.0 gives them a save dialog inside the window. Without
        # this connection QtWebEngine has no download directory to write to
        # and the click simply does nothing, which is the whole reason the
        # HTML-file warning existed. The profile also names one as a backstop
        # below, for any request that arrives without a dialog answer.
        self.profile.downloadRequested.connect(self.on_download_requested)
        self.setStatusBar(QStatusBar(self))
        self.statusBar().showMessage(f"Desktop v{VERSION} · Checking the kitchen for changes…")
        self.web.loadFinished.connect(self.page_is_up)

        self.checker = UpdateChecker(self)
        self.checker.update_found.connect(self.offer_update)
        self.checker.status.connect(self.statusBar().showMessage)
        self.checker_asked = False
        self.downloader: UpdateDownloader | None = None

        # Nothing loads until the sync check answers: same means straight in,
        # different means a progress bar first, unreachable means the saved
        # copy if there is one. Behind all of this sits the page background
        # colour, which is why the wait reads as a kitchen that is thinking
        # rather than a window that failed.
        self._server = None
        self._extras_thread: ExtrasSyncThread | None = None
        self._progress_dialog: QProgressDialog | None = None
        self.sync_thread = CoreSyncThread(self)
        self.sync_thread.progress.connect(self.on_sync_progress)
        self.sync_thread.ready.connect(self.on_sync_ready)
        self.sync_thread.failed.connect(self.on_sync_failed)
        self.sync_thread.start()

    def on_sync_progress(self, done: int, total: int):
        """The progress bar appears only when there is something to fetch.

        A current copy never reaches this method — the check answers first
        and the window goes straight to the kitchen — so the bar's absence
        is the fast path made visible.
        """
        if self._progress_dialog is None:
            self._progress_dialog = QProgressDialog("Fetching the kitchen…", "Cancel", 0, 0, self)
            self._progress_dialog.setWindowTitle("BiteSized Utilities")
            self._progress_dialog.setWindowModality(Qt.WindowModal)
            self._progress_dialog.setMinimumDuration(0)
            self._progress_dialog.canceled.connect(self.cancel_sync)
            self._progress_dialog.show()
        dialog = self._progress_dialog
        if total > 0:
            dialog.setMaximum(int(total))
            dialog.setValue(int(done))
            dialog.setLabelText(
                f"Fetching the kitchen… {done / 1024 ** 2:.1f} of {total / 1024 ** 2:.1f} MB"
            )
        self.statusBar().showMessage("Fetching the latest kitchen…")

    def cancel_sync(self):
        self.sync_thread.cancel()

    def dismiss_progress(self):
        if self._progress_dialog is not None:
            self._progress_dialog.close()
            self._progress_dialog = None

    def on_sync_ready(self, status: str):
        self.dismiss_progress()
        self.launch_local()
        if status == "offline-local":
            self.statusBar().showMessage("Offline — showing the saved kitchen.")
        self.start_extras_sync()

    def on_sync_failed(self, message: str):
        self.dismiss_progress()
        if has_local_site(site_dir(storage_root())):
            # A failed fetch must not take the kitchen away from someone who
            # already has it on this machine: say so, then open the copy.
            self.statusBar().showMessage(
                f"Could not refresh the kitchen ({message}) — showing the saved copy."
            )
            self.launch_local()
            self.start_extras_sync()
            return
        QMessageBox.critical(
            self,
            "Could not load the kitchen",
            f"{message}\n\nConnect to the internet and relaunch to fetch it.",
        )
        self.close()

    def on_download_requested(self, download) -> None:
        """Ask where to save, then let QtWebEngine write the file there.

        The page's own filename (``suggestedFileName``) is only a suggestion
        for the dialog's initial name — basename only, so a suggested path can
        never aim the dialog somewhere the visitor did not then confirm.
        Cancelling the dialog cancels the download. The destination is handed
        to the request with whichever spelling this Qt build exposes
        (``setDestination`` in Qt 6, the directory/file-name pair in older
        builds), because a wrapper that assumed one spelling would be
        depending on an unmeasured one — the same reason build_profile()
        names its paths explicitly.
        """
        suggested = ""
        getter = getattr(download, "suggestedFileName", None)
        if callable(getter):
            try:
                suggested = str(getter() or "")
            except Exception:
                suggested = ""
        name = Path(suggested).name if suggested else "download"
        start_dir = Path.home() / "Downloads"
        initial = str(start_dir / name) if start_dir.is_dir() else name
        chosen, _filter = QFileDialog.getSaveFileName(self, "Save file", initial)
        if not chosen:
            cancel = getattr(download, "cancel", None)
            if callable(cancel):
                cancel()
            self.statusBar().showMessage("Download cancelled.")
            return
        set_destination = getattr(download, "setDestination", None)
        if callable(set_destination):
            set_destination(chosen)
        else:
            chosen_path = Path(chosen)
            set_directory = getattr(download, "setDownloadDirectory", None)
            if callable(set_directory):
                set_directory(str(chosen_path.parent))
            set_name = getattr(download, "setDownloadFileName", None)
            if callable(set_name):
                set_name(chosen_path.name)
        download.accept()
        self.statusBar().showMessage(f"Saving {Path(chosen).name}…")

    def launch_local(self):
        """Serve the synced copy on loopback and point the window at it, once."""
        if self._server is None:
            self._server, port = start_local_server(site_dir(storage_root()))
            self.web.load(QUrl(f"http://127.0.0.1:{port}/?desktop-app=1"))
            self.statusBar().showMessage(f"Desktop v{VERSION} · Loading BiteSized Utilities…")

    def start_extras_sync(self):
        if self._extras_thread is not None and self._extras_thread.isRunning():
            return
        self._extras_thread = ExtrasSyncThread(self)
        self._extras_thread.progress.connect(self.on_extras_progress)
        self._extras_thread.done.connect(self.on_extras_done)
        self._extras_thread.start()

    def on_extras_progress(self, done: int, total: int):
        if total > 0:
            self.statusBar().showMessage(
                f"Fetching the rest of the kitchen for offline use… "
                f"{done / 1024 ** 2:.0f} of {total / 1024 ** 2:.0f} MB"
            )

    def on_extras_done(self, status: str):
        if status == "ready":
            self.statusBar().showMessage("Kitchen complete — everything works offline now.")
        elif status == "current":
            self.statusBar().showMessage(f"BiteSized Utilities desktop v{VERSION}")

    def closeEvent(self, event):
        self.sync_thread.cancel()
        if self._extras_thread is not None:
            self._extras_thread.cancel()
        super().closeEvent(event)

    def page_is_up(self, _ok: bool) -> None:
        """Start the update check once the kitchen is on screen, not before it.

        The check is one HTTPS request to api.github.com and it used to be started in
        `__init__`, which means it ran while the page itself was still being fetched:
        two requests down one connection, on the machine that is waiting, at the exact
        moment the wait is being felt. Whether a newer wrapper exists is not urgent and
        the first paint is, so the check now waits for the paint. It is still asked
        exactly once — `loadFinished` also fires for a failed load and for every
        navigation the window makes afterwards, and a modal offer on the third one
        would be a wrapper interrupting the kitchen it exists to show.
        """
        if self.checker_asked:
            return
        self.checker_asked = True
        self.checker.start()

    def offer_update(self, version: str, url: str, digest: object):
        answer = QMessageBox.question(
            self,
            "Update available",
            f"BiteSized Utilities {version} is available.\n\nDownload and install it now?",
            QMessageBox.Yes | QMessageBox.No,
            QMessageBox.Yes,
        )
        if answer != QMessageBox.Yes:
            return
        self.statusBar().showMessage("Downloading update…")
        self.downloader = UpdateDownloader(url, str(digest) if digest else None)
        self.downloader.ready.connect(self.apply_update)
        self.downloader.failed.connect(self.update_failed)
        self.downloader.start()

    def apply_update(self, staged: str):
        if not getattr(sys, "frozen", False) or os.name != "nt":
            self.update_failed("The updater is available in the packaged Windows EXE.")
            return
        target = Path(sys.executable).resolve()
        if not os.access(target.parent, os.W_OK):
            self.update_failed("Move the app folder to a writable location and try again.")
            return
        folder = Path(staged).parent
        script = folder / "apply-update.cmd"
        # A folder staged path is the onedir update (see UpdateDownloader.run);
        # a file is the legacy onefile exe. The two scripts differ in the swap
        # alone and share the wait-for-exit and restart around it.
        if Path(staged).is_dir():
            script.write_text(_ONEDIR_APPLY_SCRIPT, encoding="utf-8")
        else:
            script.write_text(_ONEFILE_APPLY_SCRIPT, encoding="utf-8")
        try:
            subprocess.Popen(
                ["cmd.exe", "/c", str(script), str(os.getpid()), str(target), staged],
                cwd=str(folder),
                creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
                close_fds=True,
            )
            self.close()
        except Exception as exc:
            self.update_failed(str(exc))

    def update_failed(self, message: str):
        QMessageBox.warning(self, "Update failed", message)
        self.statusBar().showMessage("Update failed; the installed app was not changed.")


def main():
    app = QApplication(sys.argv)
    app.setApplicationName("BiteSized Utilities")
    app.setOrganizationName("The Creative Master")
    window = MainWindow()
    window.show()
    sys.exit(app.exec())


if __name__ == "__main__":
    main()
