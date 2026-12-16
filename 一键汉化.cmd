@echo off
setlocal
node "%~dp0src\desktop.cjs" --patch
set "result=%errorlevel%"
pause
exit /b %result%
