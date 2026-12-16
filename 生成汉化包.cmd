@echo off
setlocal DisableDelayedExpansion
node "%~dp0scripts\build-release.cjs" %*
set "result=%errorlevel%"
pause
exit /b %result%
