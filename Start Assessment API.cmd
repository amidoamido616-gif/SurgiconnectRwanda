@echo off
cd /d "%~dp0"
setlocal
set "PYTHONPATH=%CD%\.venv\django-runtime;%CD%\.venv\checks;%CD%\.venv\assessment-runtime"
set "PY=%USERPROFILE%\.cache\codex-runtimes\codex-primary-runtime\dependencies\python\python.exe"
if not exist "%PY%" set "PY=python"
if exist ".venv\Scripts\python.exe" set "PY=.venv\Scripts\python.exe"
"%PY%" backend\assessment_server.py
if errorlevel 1 pause
