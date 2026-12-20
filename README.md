# Video Learning Lab — AI 影片互動學習平台

本機執行（Windows、只用 CPU）的電學學習平台：以教材為主、影片為輔，提供真實接線的互動電路實驗室、教材圖片自動重建電路、元件標示遊戲與接線任務。

## 安裝與啟動

```bat
setup.bat   :: 建立 .venv、安裝後端與前端套件、建立 .env
start.bat   :: 啟動後端 http://127.0.0.1:8000 與前端 http://localhost:5173，並開啟瀏覽器
stop.bat    :: 只停止本專案的程序
```

需要 Python 3.12、Node.js 20+。選用：FFmpeg、Deno（YouTube 字幕下載用）。系統診斷頁會列出缺少的工具與安裝指令。

## API 金鑰（.env）

金鑰只放在專案根目錄的 `.env`（已被 `.gitignore` 排除），只有後端讀取，不會傳到前端或寫進 log。不需要、也不要把金鑰貼到聊天或程式碼裡。

```ini
DEEPSEEK_API_KEY=你的金鑰
DEEPSEEK_MODEL=deepseek-flash
OPENAI_API_KEY=          ; 選用：雲端語音辨識，執行前一定會先顯示費用並要求確認
```

沒有金鑰時自動使用 Mock AI（示範模式），教材分析、電路實驗室全部可用，不產生任何費用。

## 教材

把 PDF / PPTX / DOCX / TXT / MD / 圖片放進 `materials/`（也會掃描 `MATERIALS_DIRS` 指定的資料夾）。到「教材」頁按「增量掃描」，或執行：

```bat
.venv\Scripts\python backend\scan_materials.py --json data\exports\materials_report.json
```

- 原始檔只讀取，不修改、不刪除；以 SHA-256 快取，只重新分析有變動的檔案。
- 教材內容全部在本機解析，不會上傳到外部服務。`materials/` 與 `data/` 不會被提交到 Git。
- 向量電路圖會自動重建成可操作電路，狀態一律是「未確認」，需在「圖片工作台」對照原圖確認後才會當成正式答案。

## 測試

```bat
cd backend && ..\.venv\Scripts\python -m pytest -q
cd frontend && npx vitest run
```

測試不需要網路與 API 金鑰，不會產生費用。
