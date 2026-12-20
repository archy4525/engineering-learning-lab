# Engineering Learning Lab — 測試與驗證報告（TEST_REPORT）

**測試日期**：2026-12-20  
**環境**：Windows 10/11 · CPU + 內建顯示卡 · Python 3.12 · Node / Vite 8 / TypeScript 7 / React 19  

## 1. 自動化測試總覽

| 測試套件 | 指令 | 通過數 / 總數 | 結果 |
|---|---|---:|---|
| 後端單元與 API 整合測試 (`pytest`) | `.venv\Scripts\python.exe -m pytest tests -v` | **29 / 29** | PASS |
| 前端 TypeScript 型別檢查 | `npx tsc -b` | **0 errors** | PASS |
| 前端單元測試 (`vitest`) | `npx vitest run` | **102 / 102** (4 files) | PASS |
| 前端正式建置 (`vite build`) | `npm run build` | **0 errors**（`Scene3D` 獨立懶載入 chunk） | PASS |

## 2. 關鍵實作與安全驗證項目
- **既有系統零退化**：既有 24 個後端測試與 98 個前端電路/MNA 測試全數通過；既有 `data/learning.db` 使用者經驗值、16 次通關與掃描教材完整保留，並已備份至 `data/backups/learning_backup_20261220_135404.db`。
- **3D 拆卸依賴引擎 (`engine.test.ts`)**：
  - 驗證桌上型電腦 ≥30 零件（實際 35 件）、15 關卡（`PC-01`–`PC-15`），與電風扇、被動式音箱、電動玩具火車皆為無循環 DAG。
  - 驗證未卸除上下兩顆螺絲前無法拆左側板；工具錯誤時明確拒絕並提示所需工具；未解開上下卡榫前無法拔除 RAM，解鎖後可拆卸、裝回與鎖回。
- **後端工程與雲端容量管理 API (`test_engineering_lab.py`)**：
  - 設備編輯器循環依賴（DAG cycle）自動回傳 `400` 拒絕，合法設備可 CRUD 並持久化至 SQLite。
  - 3D 拆解進度存取 (`/api/engineering/states/{device_key}`) 正常。
  - AI 任務引擎嚴格驗證 `mission_type`（非法類型回傳 `400`，絕不執行任意程式碼）。
  - 故障診斷提交、10 維工程實作能力雷達圖 (`/api/engineering/skills`)、14 分類教材目錄掃描 (`/api/engineering/materials/catalog`) 全部通過。
  - 雲端狀態 (`/api/engineering/cloud/status`) 驗證絕不回傳 `supabase_key` 或 `google_drive_api_key`；本機分析 JSON 匯出／匯入往返驗證通過；Google Drive 連結／ID 解析通過。

## 3. 瀏覽器端實機視覺與互動驗證（`http://localhost:5173`）
- `/disassembly-lab`：Three.js 懶載入 WebGL `<canvas>` 成功掛載，35 件桌機結構樹、14 項工具（含「規劃中」誠實標示）、教育示意模型標誌、4 台內建 3D 設備切換與教學引導全數運作正常。
- `/diagnosis-lab`：案例 A–H 完整呈現，通電／斷電安全開關、漸進式測點量測、診斷與通電驗收流程正常。
- `/principle-lab`：5 台設備動畫、KaTeX 物理公式、播放／暫停／單步／慢速／重置、4 層圖層開關與模型精準度標示正常。
- `/instrument-lab`：數位三用電表（檔位、紅線插孔、帶電量阻保護）與雙軌示波器正常。
- `/stats`：10 維工程實作能力雷達圖與既有學習統計／成就徽章並存正常。
- `/missions`：結構化 AI 任務生成器＋本機 JSON 匯出／匯入＋Google Drive＋Supabase 狀態面板正常。
