@echo off
chcp 65001 >nul
setlocal
cd /d "%~dp0"
echo === Video Learning Lab 安裝 ===

where python >nul 2>nul || (echo [缺少] Python 3.12：winget install Python.Python.3.12 & goto :end)
where node >nul 2>nul || (echo [缺少] Node.js：winget install OpenJS.NodeJS.LTS & goto :end)
where ffmpeg >nul 2>nul || echo [建議] 未找到 FFmpeg：winget install Gyan.FFmpeg
where deno >nul 2>nul || echo [建議] 未找到 Deno（yt-dlp 處理 YouTube 需要）：winget install DenoLand.Deno

if not exist .venv (
  echo 建立 Python 虛擬環境 .venv ...
  python -m venv .venv || goto :end
)
echo 安裝後端套件 ...
.venv\Scripts\python.exe -m pip install --upgrade pip >nul
.venv\Scripts\python.exe -m pip install -r backend\requirements.txt || goto :end

echo 安裝前端套件 ...
pushd frontend
call npm install || (popd & goto :end)
popd

if not exist .env (
  copy .env.example .env >nul
  echo 已建立 .env（請用記事本填入 API 金鑰；不填也可以用示範模式）
)
if not exist materials mkdir materials
echo.
echo 安裝完成。執行 start.bat 啟動。
:end
endlocal
pause
