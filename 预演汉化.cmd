@echo off
setlocal
node "%~dp0src\desktop.cjs" --dry-run
set "result=%errorlevel%"
pause
exit /b %result%
