@echo off
setlocal
node "%~dp0src\desktop.cjs" --restore
set "result=%errorlevel%"
pause
exit /b %result%
