@echo off
setlocal
cd /d "%~dp0"
chcp 65001 >nul
where node >nul 2>nul || (echo Cần Node.js 24 trở lên & pause & exit /b 1)
set LAB_DEMO=1
set PORT=5091
node server.mjs --open
if errorlevel 1 pause

