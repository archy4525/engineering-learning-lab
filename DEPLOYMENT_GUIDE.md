# Deployment & Capacity Management Guide（本機／雲端雙模式部署指南）

本專案原生支援 **本機模式（Local Mode）** 與 **雲端模式（Cloud Mode：Streamlit Community Cloud + 靜態 React 前端 + Supabase + Google Drive）**。

## 1. 雙模式分工原則（最低 RAM／CPU 與零大檔進 GitHub）

| 項目 | 本機模式 (`APP_MODE=local`) | 雲端模式 (`APP_MODE=cloud`) |
|---|---|---|
| 3D 拆解實驗室 | 瀏覽器端 Three.js（按需單設備載入＋離開釋放 GPU） | 瀏覽器端 Three.js（靜態前端託管於 Cloudflare Pages / Vercel，伺服器零運算） |
| 3D 模型來源 | 通用工程原理原創程序化模型（標示為「教育示意模型」） | 同左＋可透過 Google Drive API 按需載入私人 GLB/glTF 模型 |
| 影片轉錄 (Whisper) | 本機 Windows CPU `faster-whisper`（NT$0） | **絕不部署 Whisper 至 Streamlit**；由本機分析後匯出輕量 JSON 上傳 |
| 資料庫儲存 | 本機 SQLite (`data/learning.db`) | **Supabase Postgres** 永久儲存（不依賴 Streamlit 短暫磁碟） |
| 教材與大檔 | 本機 `materials/`（已 `.gitignore`） | **Google Drive API** 按需讀取（絕不提交 GitHub） |

## 2. Streamlit Community Cloud 部署步驟
1. 將靜態前端（`frontend/` 執行 `npm run build` 後之 `dist/`）免費部署至 Cloudflare Pages / Vercel / Netlify，取得 `FRONTEND_URL`。
2. 於 Streamlit Community Cloud 指向專案根目錄之 `streamlit_app.py`，套件清單指定 `requirements-streamlit.txt`（僅含 `streamlit`, `httpx`, `pydantic`，記憶體極低）。
3. 在 Streamlit Cloud Secrets 設定（絕不寫死在程式碼或 GitHub）：
   - `APP_MODE = "cloud"`
   - `FRONTEND_URL = "https://<your-frontend-url>"`
   - `SUPABASE_URL` / `SUPABASE_KEY`
   - `GOOGLE_DRIVE_API_KEY`（選配，私人教材／模型用）

## 3. 本機分析成果匯入雲端流程
1. 本機執行影片轉錄與 AI 分析後，前往 `/missions` 點選 **「匯出輕量 JSON」** 下載 `engineering-lab-analysis.json`。
2. 於雲端版 `/missions` 或 `streamlit_app.py` 上傳該 JSON，即可完整載入課程、題庫、3D 關卡與自訂設備，完全無須雲端跑 Whisper。
