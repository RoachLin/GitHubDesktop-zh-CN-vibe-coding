@echo off
setlocal
node "%~dp0src\desktop.cjs" --status
set "result=%errorlevel%"
pause
exit /b %result%
