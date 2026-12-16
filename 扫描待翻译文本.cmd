@echo off
setlocal
node "%~dp0src\desktop.cjs" --scan
set "result=%errorlevel%"
pause
exit /b %result%
