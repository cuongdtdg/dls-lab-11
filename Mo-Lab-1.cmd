@echo off
setlocal
cd /d "%~dp0"
chcp 65001 >nul
where node >nul 2>nul || (echo Cần Node.js 24 trở lên & pause & exit /b 1)
set PORT=5090
node -e "fetch('http://127.0.0.1:5090/list').then(async r=>{if(!(await r.json()).tapes)process.exit(1)}).catch(()=>process.exit(1))"
if errorlevel 1 (
  start "DLS Lab 1.0 - dashboard" /min node server.mjs --open
) else (
  start "" http://127.0.0.1:5090
)
echo DLS Lab 1.0 ^| http://127.0.0.1:5090
echo Chọn replay để kiểm tra trước. Nút Tự chơi chỉ dùng Training hoặc Exhibition ngoại tuyến.
pause



