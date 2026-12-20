# Engineering Learning Lab — 完整需求規格書

系統名稱：**Engineering Learning Lab（工程互動學習實驗室）**  
整合目標：於既有 **Video Learning Lab** 專案內增量擴充，成為整合「理論學習＋真實 2D/3D 實作操作＋儀器量測＋故障維修」的本機工程互動學習平台。

## 七大核心模組
1. **Interactive Circuit Lab（互動式電路實驗室）**：2D 自由接線、拖曳／拔除／改線、Union-Find 電氣拓撲、MNA 真實計算引擎、40+ 關卡、標準符號／仿實體視圖。
2. **Virtual Disassembly Lab（3D 虛擬拆解實驗室）**：Three.js 懶載入、資料驅動裝置定義（`DeviceDefinition`、`PartDefinition`、`FastenerDefinition`、`ConnectorDefinition`、`DisassemblyDependencyGraph`、`AssemblyState`）、虛擬工具箱、螺絲／卡榫／接頭依賴檢查、零件盤、爆炸分解圖、Undo/Redo、多層次內部構造深入、教學／挑戰／考試／自由四模式、進度持久化。
   - 首台完整設備：**桌上型電腦**（≥30 零件、15 個實作關卡 `PC-01`–`PC-15`）。
   - 第一批擴充設備：**電風扇**、**被動式音箱**、**電動玩具火車**。
   - 後續擴充架構：吸塵器、冰箱、洗衣機、直流馬達、發電機、冷氣機、電源供應器、變壓器、水泵、空氣壓縮機、工業機械（未完成前不冒充可操作）。
3. **Virtual Instrument Lab（虛擬儀器實驗室）**：整合 MNA 求解器之虛擬數位三用電表（DC V / DC A / Ω / 導通、插孔錯誤、反接、OL、保險絲熔斷模擬）與訊號示波器。
4. **Fault Diagnosis Lab（故障診斷實驗室）**：資料驅動隱藏故障模擬，涵蓋 8 大案例（案例 A–H：電腦無法開機、無畫面、過熱、電風扇不轉、音箱無聲、電動火車不動、冰箱冷凍不結冰、吸塵器吸力不足），採漸進式量測揭露與多維維修評分。
5. **Working Principle Lab（設備運作原理實驗室）**：播放／暫停／單步／慢速／圖層切換，區分「實際物理計算」「簡化物理模型」「教學示意動畫」，涵蓋電動馬達、電風扇、冰箱、音箱、電腦。
6. **AI Learning Mission Engine（AI 自動學習任務引擎）**：DeepSeek／Mock 產生結構化 JSON 任務（支援 32 種 `mission_type`），嚴格 Schema／零件存在性／依賴可行性／數值公式驗證，禁止執行 AI 產生程式碼。
7. **Material Intelligence Center（教材與維修手冊分析中心）**：遞迴掃描 `materials/`（含 14 分類資料夾）之 PDF/PPTX/DOCX/圖片/字幕/影音，本機優先分析＋雜湊去重、保留原檔、人工標註校正與設備編輯器（Device Editor）。

## 非功能與安全原則
- Windows CPU＋內建顯示卡流暢運作：Lazy Loading、Low/Medium/High 畫質（預設 Low）、WebGL 偵測與 2D 降級、離開頁面釋放 GPU 資源。
- 零 API Key 可離線免費玩全部實作實驗室、拆解、接線、量測與既有遊戲。
- API Key 僅存於後端 `.env`，絕不傳前端、不記錄、不進 Git；付費呼叫前須估算費用並確認。
- 既有資料庫、教材與功能完整保留不破壞。

## 部署與容量管理需求（1–18）
1. **Streamlit Community Cloud 支援**：提供獨立超輕量入口 `streamlit_app.py` 與 `requirements-streamlit.txt`（僅含 `streamlit`, `httpx`, `pydantic`）。
2. **伺服器低 RAM／CPU 優先**：3D 拆解與 2D 電路運算於瀏覽器端執行，伺服器僅處理輕量 JSON API。
3. **瀏覽器端 Three.js**：3D 虛擬拆解全程以瀏覽器端 Three.js + React Three Fiber 執行。
4. **程序化幾何優先**：內建設備皆以程序化幾何建模，無大型二進位檔。
5. **GitHub 零大檔原則**：`.gitignore` 排除影片、音訊、PDF 教材、`.glb/.gltf` 模型與 `.streamlit/secrets.toml`。
6. **絕不部署 Whisper 至 Streamlit**：`faster-whisper` 僅保留於本機 Windows 模式。
7. **本機分析 JSON 匯出／匯入**：`GET /api/engineering/export/analysis-json` 與 `POST /api/engineering/import/analysis-json`。
8. **Google Drive API 私人教材與模型**：`POST /api/engineering/cloud/gdrive/import` 解析與按需掛載私人資源 ID。
9. **Supabase 永久儲存**：`POST /api/engineering/cloud/supabase/sync` 支援將學習紀錄與題庫寫入 Supabase，不依賴 Streamlit 短暫本機磁碟。
10. **3D 模型按需載入**：`Scene3D.tsx` 採 `React.lazy` 動態載入，僅進入拆解實驗室時下載 3D chunk。
11. **單次僅載入目前設備**：切換設備時以 `key={device.id}` 重新掛載，不預載其餘設備幾何。
12. **離開設備即釋放 GPU 資源**：unmount／切換時執行 `geometry.dispose()` 與 `material.dispose()`。
13. **本機模式 (`APP_MODE=local`) 與雲端模式 (`APP_MODE=cloud`)**：由環境變數／Secrets 切換並於 `/api/engineering/cloud/status` 回報狀態。
14. **不依賴 Streamlit 本機磁碟永久保存資料**：雲端持久狀態透過 Supabase 或 JSON 匯出保存。
15. **通用工程原理原創簡化模型**：因目前無電器拆解教材，內建桌機 PC、電風扇、音箱、玩具火車皆採通用工程原理建立原創簡化 3D 模型。
16. **明確標示「教育示意模型」**：所有 3D 設備與運作原理頁皆標註「教育示意模型（通用工程原理原創簡化模型）」。
17. **保留未來匯入真實教材與 3D 模型能力**：設備編輯器、14 分類 `materials/` 資料夾與 Google Drive 介面皆已預留真實教材與 GLB 擴充口。
18. **靜態前端＋Streamlit 入口整合**：不破壞既有 React + FastAPI 網站，Streamlit 作為雲端輕量入口與靜態 React 前端無縫整合。

