@echo off
setlocal
cd /d "%~dp0"

where python >nul 2>&1
if errorlevel 1 goto :no_python
python --version
if errorlevel 1 goto :no_python

python -m venv .venv-desktop
if errorlevel 1 goto :fail
call .venv-desktop\Scripts\activate.bat
python -m pip install --upgrade pip
if errorlevel 1 goto :fail
python -m pip install -r requirements-desktop.txt
if errorlevel 1 goto :fail

pyinstaller --clean --noconfirm --windowed --name BiteSizedUtilities --icon desktop-assets\BiteSizedUtilities.ico --add-data "desktop-assets;desktop-assets" --collect-all PySide6.QtWebEngineCore --collect-all PySide6.QtWebEngineWidgets --collect-all shiboken6 launcher.py
if errorlevel 1 goto :fail

powershell -NoProfile -Command "Compress-Archive -Path dist\BiteSizedUtilities -DestinationPath dist\BiteSizedUtilities-win64.zip -Force"
if errorlevel 1 goto :fail

pyinstaller --clean --noconfirm --onefile --windowed --name BiteSizedUtilities --icon desktop-assets\BiteSizedUtilities.ico --add-data "desktop-assets;desktop-assets" --collect-all PySide6.QtWebEngineCore --collect-all PySide6.QtWebEngineWidgets --collect-all shiboken6 launcher.py
if errorlevel 1 goto :fail

echo.
echo Build complete: %CD%\dist\BiteSizedUtilities.exe (single file: run it as-is)
echo Build complete: %CD%\dist\BiteSizedUtilities-win64.zip (unzip it and run BiteSizedUtilities\BiteSizedUtilities.exe inside the folder)
echo This opens the app in its own window. First launch fetches the kitchen once; after that it runs fully offline and only checks for changes.
pause
exit /b 0

:no_python
echo Python was not found on PATH. Use your installed Python 3.15.2 and enable it on PATH.
goto :fail
:fail
echo Build failed. Check the error above.
pause
exit /b 1
