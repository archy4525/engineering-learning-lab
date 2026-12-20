# Existing Project Audit（既有專案現況稽核報告）

稽核日期：2026-12-20  
專案路徑：`C:\Users\xx452\Desktop\cursor idea\eletrics\video-learning-lab`  
資料庫備份：`data\backups\learning_backup_20261220_135404.db`

---

## 1. 現有技術架構

- **Frontend**：React 19.3 + TypeScript 7 (`verbatimModuleSyntax`, `erasableSyntaxOnly`) + Vite 8.4 + Tailwind CSS 4.3 + React Router 8.5 + TanStack Query 5 + Zustand 5 + Recharts 3 + KaTeX 0.19 + Lucide + Vitest 5。
- **Backend**：Python 3.12 + FastAPI 0.168 + SQLAlchemy 2.1 + SQLite (`data/learning.db`) + NumPy 2.5 + SciPy 1.18 + SymPy 1.14 + PyMuPDF 2.3 + pdfplumber 0.11 + OpenCV 5.1 + python-docx 1.2 + python-pptx 1.0 + Faster-Whisper 1.2 + yt-dlp + OpenCC + FFmpeg 7.1。
- **Git 狀態**：目前工作區非 Git Repository（已改採本機時間戳資料庫快照備份 `data/backups/`，且保留 `.gitignore` 隔離教材、模型、資料庫與 `.env`）。
- **執行環境**：Windows 桌面環境、CPU＋內建顯示卡、無獨立 GPU、本機綁定 `127.0.0.1:8000`（API）與 `localhost:5173`（前端）。

---

## 2. 已完成功能（完整保留，絕不刪除）

| 模組 | 狀態 | 備註 |
|---|---|---|
| 互動式 2D 電路實驗室 (`/circuit-lab/levels`, `/circuit-lab/free`) | ✅ 完整運作 | 40 關（4 階段）、MNA 直流求解器、真實拖曳／拔除／自動繞線、Union-Find 拓撲、虛擬三用電表（DC V/A/Ω/•))） |
| 教材掃描與檢閱中心 (`/materials`, `/materials/:id/read`, `/figures/:fid`) | ✅ 完整運作 | 已掃描三本本機講義（1,276 頁 / 431 圖 / 31 可解電路）、FigureStudio 人工校正、ImageLabelGame |
| 影片匯入與課程管理 (`/import`, `/courses`, `/processing`, `/transcripts`) | ✅ 完整運作 | 預設 48 章節《一部影片以最簡單的方式學會電學》、SRT/VTT＋OpenCC 簡轉繁、可斷點續跑任務與 OpenAI 費用確認閘門 |
| 知識地圖、14 題型題庫、48 章節闖關、小遊戲 (`/knowledge`, `/questions`, `/quest`, `/games`) | ✅ 完整運作 | SymPy 白名單驗算、AI 盲驗、Mock $0 + DeepSeek 抽象層、模板驅動小遊戲 |
| 6 大電學即時模擬器 (`/simulators`) | ✅ 完整運作 | 歐姆定律、串聯、並聯、分壓負載、RC 暫態、AC 正弦波 RMS |
| 錯題本、間隔複習、統計、API 成本、設定 (`/mistakes`, `/review`, `/stats`, `/costs`, `/settings`) | ✅ 完整運作 | 1/3/7/14/30 天排程、USD/TWD 帳本、JSON 備份還原、診斷頁 |

---

## 3. 可直接重用的既有模組

1. **Circuit Editor & MNA Solver**（`frontend/src/circuit/`、`backend/app/services/circuit_solver.py`）：直接升級並整合進 **Interactive Circuit Lab** 與 **Virtual Instrument Lab**。
2. **Textbook Scanner & FigureStudio**（`backend/app/routers/materials.py`、`frontend/src/pages/materials/`）：作為 **Material Intelligence Center** 核心，保留所有已掃描紀錄並擴充支援 PPTX / DOCX / 圖片 / 音訊目錄分類。
3. **AI Provider & Cost Ledger**（`backend/app/providers/ai_provider.py`、`backend/app/services/formula_verifier.py`）：直接服務 **AI Learning Mission Engine**，保持 $0 Mock 預設、Pydantic 驗證與嚴格白名單。
4. **Learning Progress & SQLite ORM**（`backend/app/models/__init__.py`、`backend/app/routers/progress.py`）：在既有資料庫增量新增工程實驗室資料表（`devices`, `device_states`, `fault_scenarios`, `engineering_missions`, `practical_skills` 等），絕不清空既有資料。

---

## 4. 本次需要新增的核心模組

1. **Virtual Disassembly Lab（3D 虛擬拆解實驗室，`/disassembly-lab`）** — 採用 `React.lazy` 懶載入 Three.js + R3F + Drei、資料驅動引擎（`DeviceDefinition` / `DisassemblyDependencyGraph` / `AssemblyState`）、虛擬工具箱、零件盤、爆炸圖、Undo/Redo、多層次構造深入、進度持久化。首台完整設備為 **30 零件桌上型電腦（15 關卡）**，並擴充 **電風扇、被動式音箱、電動玩具火車**。
2. **Virtual Instrument Lab（虛擬儀器實驗室，`/instrument-lab`）** — 整合 MNA 真實求解三用電表＋即時訊號示波器工作台。
3. **Fault Diagnosis Lab（故障診斷實驗室，`/diagnosis-lab`）** — 內建全部 8 大故障案例（案例 A–H），支援症狀觀察 → 儀器量測 → 拆檢診斷 → 更換零件 → 通電驗證 → 多維評分。
4. **Working Principle Lab（設備運作原理實驗室，`/principle-lab`）** — 播放／暫停／單步／慢速／圖層切換＋物理模型精準度標示（電動馬達、電風扇、冰箱冷凍循環、被動式音箱、桌上型電腦）。
5. **AI Learning Mission Engine（`/missions`）** — 結構化 JSON 任務生成器＋驗證器（零程式碼執行）。
6. **Device Editor（設備編輯器，`/device-editor`）** — 可自訂設備、零件、依賴與關卡並即時寫入資料庫於 3D 實驗室遊玩。
7. **10 維實作能力雷達圖與深淺色主題切換** — 整合至 `/stats` 與全局版面。

---

## 5. 潛在相容性問題與對策

| 風險 | 對策 |
|---|---|
| React 19 與 `@react-three/fiber` 版本相容性 | 安裝 R3F v9+（原生支援 React 19），若遇 peer dependency 衝突則以相容版本或純 Three.js Canvas 封裝並驗證 `tsc -b` + `vite build` |
| 無獨顯內建顯示卡效能與 GPU 記憶體洩漏 | 強制 `React.lazy` 分割 3D bundle、預設 Low 畫質、限制 `dpr`、幾何／材質重用、離開頁面呼叫 `dispose()`、提供 WebGL 偵測與 2D 降級方案 |
| 既有 SQLite 資料表升級 | 使用 SQLAlchemy `Base.metadata.create_all()` 僅建立新表，不動既有表欄位與資料 |
| 單一 3D 模組發生 WebGL 錯誤影響全站 | 以 React `ErrorBoundary` 包裹 3D 實驗室，錯誤隔離不影響其餘功能 |

---

## 6. 建議整合策略

採用**增量模組化整合**：於 `frontend/src/modules/` 新增獨立功能模組（`disassembly-lab/`, `instrument-lab/`, `diagnosis-lab/`, `principle-lab/`, `device-editor/`, `mission-engine/`），後端新增 `backend/app/models/engineering.py` 與 `backend/app/routers/engineering.py`，完全相容並復用既有 Video Learning Lab 所有服務與資料庫。
