@echo off
chcp 65001 >nul
cd /d "%~dp0"
rem Only stops processes whose command line contains this project's folder (uvicorn / vite / worker).
powershell -NoProfile -Command ^
  "$root = (Resolve-Path '.').Path; $n = 0;" ^
  "Get-CimInstance Win32_Process | Where-Object { $_.CommandLine -and $_.CommandLine.Contains($root) -and ($_.CommandLine -match 'uvicorn|vite|app\.workers|npm-cli|npm run dev') } |" ^
  "ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue; $n++ };" ^
  "Write-Host ('已停止 ' + $n + ' 個本專案程序')"
