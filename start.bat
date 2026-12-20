@echo off
chcp 65001 >nul
setlocal
cd /d "%~dp0"
if not exist .venv\Scripts\python.exe (echo 請先執行 setup.bat & pause & exit /b 1)
if not exist frontend\node_modules (echo 請先執行 setup.bat & pause & exit /b 1)

echo 啟動後端 http://127.0.0.1:8000 ...
start "VLL-backend" /min cmd /c "cd /d "%~dp0backend" && "%~dp0.venv\Scripts\python.exe" -m uvicorn app.main:app --host 127.0.0.1 --port 8000"

echo 啟動前端 http://localhost:5173 ...
start "VLL-frontend" /min cmd /c "cd /d "%~dp0frontend" && npm run dev"

echo 等待後端健康檢查 ...
powershell -NoProfile -Command "$ok=$false; for($i=0;$i -lt 60;$i++){ try { if((Invoke-RestMethod http://127.0.0.1:8000/api/health -TimeoutSec 2).status -eq 'ok'){ $ok=$true; break } } catch {}; Start-Sleep 1 }; if(-not $ok){ exit 1 }"
if errorlevel 1 (echo 後端啟動失敗，請查看 VLL-backend 視窗的訊息。& pause & exit /b 1)

powershell -NoProfile -Command "for($i=0;$i -lt 60;$i++){ try { Invoke-WebRequest http://localhost:5173 -UseBasicParsing -TimeoutSec 2 | Out-Null; break } catch {}; Start-Sleep 1 }"
echo 已啟動。開啟瀏覽器 ...
start "" http://localhost:5173
endlocal
