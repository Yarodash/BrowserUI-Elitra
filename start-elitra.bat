@echo off
rem Starts Browser Elitra (console 127.0.0.1:8790 + browser bridge API 127.0.0.1:8766, one process) in the background if it is not running.
cd /d "%~dp0"
set "PY=%~dp0.venv\Scripts\python.exe"
if not exist "%PY%" set "PY=python"
"%PY%" -I bridge\elitra_bridge.py start
echo.
pause
