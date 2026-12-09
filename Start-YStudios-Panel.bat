@echo off
cd /d "%~dp0"
set "PATH=C:\Program Files\nodejs;%PATH%"
start "" http://127.0.0.1:3000
node server.js
pause
