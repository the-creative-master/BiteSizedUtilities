"""Windows desktop wrapper for BiteSized Utilities, built with PySide6 and PyInstaller."""
from __future__ import annotations

import hashlib
import json
import os
import re
import subprocess
import sys
import tempfile
import urllib.request
from pathlib import Path

# QtWebEngine's Chromium build may ship WebGPU behind its opt-in switch.
# Set this before importing/initializing QtWebEngine so navigator.gpu is exposed.
_qt_flags = os.environ.get("QTWEBENGINE_CHROMIUM_FLAGS", "")
if "--enable-unsafe-webgpu" not in _qt_flags:
    os.environ["QTWEBENGINE_CHROMIUM_FLAGS"] = f"{_qt_flags} --enable-unsafe-webgpu".strip()

from PySide6.QtCore import QThread, QUrl, Signal
from PySide6.QtGui import QDesktopServices, QIcon
from PySide6.QtWebEngineCore import QWebEnginePage
from PySide6.QtWebEngineWidgets import QWebEngineView
from PySide6.QtWidgets import QApplication, QMainWindow, QMessageBox, QStatusBar

from desktop_version import VERSION

APP_URL = "https://the-creative-master.github.io/BiteSizedUtilities/?desktop-app=1"
GITHUB_REPO = "the-creative-master/BiteSizedUtilities"
EXE_ASSET_NAME = "BiteSizedUtilities.exe"
USER_AGENT = "BiteSizedUtilities-Desktop-Updater"
MAX_UPDATE_BYTES = 600_000_000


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
        if is_main_frame and url.scheme() in ("http", "https") and url.host() != "the-creative-master.github.io":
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
            asset = next(
                (
                    item for item in release.get("assets", [])
                    if item.get("name") == EXE_ASSET_NAME
                    and str(item.get("browser_download_url", "")).startswith("https://github.com/")
                ),
                None,
            )
            if not asset:
                self.status.emit("No desktop update asset in the latest release.")
                return
            found = re.search(r"\d+(?:\.\d+){1,3}", tag)
            self.update_found.emit(found.group(0) if found else tag, asset["browser_download_url"], asset.get("digest"))
        except Exception:
            self.status.emit("Update check skipped (offline or no release yet).")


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
            staged = folder / EXE_ASSET_NAME
            staged.write_bytes(payload)
            self.ready.emit(str(staged))
        except Exception as exc:
            self.failed.emit(str(exc))


class MainWindow(QMainWindow):
    def __init__(self):
        super().__init__()
        self.setWindowTitle("BiteSized Utilities")
        self.resize(1360, 900)
        self.setMinimumSize(880, 620)
        icon_path = Path(__file__).resolve().parent / "desktop-assets" / "BiteSizedUtilities.ico"
        if icon_path.exists():
            self.setWindowIcon(QIcon(str(icon_path)))

        self.web = QWebEngineView(self)
        self.web.setPage(AppPage(self.web))
        self.setCentralWidget(self.web)
        self.setStatusBar(QStatusBar(self))
        self.statusBar().showMessage(f"Desktop v{VERSION} · Loading BiteSized Utilities…")
        self.web.load(QUrl(APP_URL))

        self.checker = UpdateChecker(self)
        self.checker.update_found.connect(self.offer_update)
        self.checker.status.connect(self.statusBar().showMessage)
        self.checker.start()
        self.downloader: UpdateDownloader | None = None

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
            self.update_failed("Move the EXE to a writable folder and try again.")
            return
        folder = Path(staged).parent
        script = folder / "apply-update.cmd"
        script.write_text(r'''@echo off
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
''', encoding="utf-8")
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
