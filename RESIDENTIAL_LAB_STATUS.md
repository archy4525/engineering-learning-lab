# Residential Electrical & Plumbing Lab 開發進度追蹤 (`RESIDENTIAL_LAB_STATUS.md`)

> 最後更新：2026-12-22  
> 需求規格書：`RESIDENTIAL_LAB_REQUIREMENTS.md`  
> 既有 18 台真實型號設備進度書：`EQUIPMENT_UPGRADE_STATUS.md`

---

## 一、既有 18 台真實型號設備升級進度（✅ 18/18 全部完成並通過測試！）
- **已完成並通過測試（18/18）**：
  - Group A (#1–#8)：`desktop_pc`, `smartphone`, `laptop`, `gaming_controller`, `wireless_earbuds_case`, `desk_fan`, `passive_speaker`, `toy_train` ✅
  - Group B (#9–#18)：`vacuum_cleaner` (Dyson V6), `refrigerator` (Whirlpool WRT318FZDW), `washing_machine` (LG WM3700HWA), `hair_dryer` (Dyson HD01), `rice_cooker` (大同 TAC-10L), `microwave_oven` (Panasonic NN-SN686S), `air_conditioner` (Daikin FTXM09WVJU9), `dc_motor` (Mabuchi RS-540SH), `power_transformer` (Hammond 166N24), `water_pump` (Grundfos UPS 15-58 FC) ✅

---

## 二、Residential Electrical & Plumbing Lab 分批開發進度

模組目錄規劃：`frontend/src/modules/disassembly-lab/devices/residential/`（每設備獨立檔案，搭配 `index.ts` 與 Lazy Loader 整合至 `DisassemblyLabPage`）。

| 批次 | 內容項目 | 目標檔案（獨立模組） | 狀態 | Typecheck / Build / Test |
|---|---|---|---|---|
| **Batch 1** | 電燈（LED 燈泡）、E27 燈座、電燈開關（單切／雙切）、接地牆壁插座 | `residential/ledBulbE27.ts`<br>`residential/wallSwitch.ts`<br>`residential/wallOutlet.ts`<br>`residential/electricalSolver.ts` | ✅ 已完成 | ✅ `tsc -b` / Vitest 107 通過 / `vite build` 通過 |
| **Batch 2** | 坐式馬桶本體（含陶瓷內部水道剖面）、馬桶水箱、浮球閥、排水閥（動態水位物理計算） | `residential/toiletUnit.ts`<br>`residential/toiletTankPhysics.ts` | ✅ 已完成 | ✅ `tsc -b` / Vitest 110 通過 / `vite build` 通過 |
| **Batch 3** | 單槍冷熱混合水龍頭、洗手台、三角凡而、P 型存水彎、地板排水孔 | `residential/faucetUnit.ts`<br>`residential/faucetPhysics.ts`<br>`residential/sinkTrapDrain.ts`<br>`residential/sinkDrainPhysics.ts` | ✅ 已完成 | ✅ `tsc -b` / Vitest 114 通過 / `vite build` 通過 |
| **Batch 4** | 3D 住宅配電箱、總電源開關、NFB/MCB/ELCB 分路與保護裝置 | `residential/breakerPanel.ts`<br>`residential/breakerPanelSolver.ts` | ✅ 已完成 | ✅ `tsc -b` / Vitest 118 通過 |
| **Batch 5** | 屋頂水塔、抽水馬達、加壓馬達、給水管路與 `Water Supply Network Solver` | `residential/waterSupplySystem.ts`<br>`residential/waterSupplySolver.ts` | ✅ 已完成 | ✅ `tsc -b` / Vitest 124 通過 |
| **Batch 6** | PVC 排水管、通氣管、深水封防臭系統與 `Drainage Teaching Simulator` | `residential/drainageSystem.ts`<br>`residential/drainageSolver.ts` | ✅ 已完成 | ✅ `tsc -b` / Vitest 128 通過 |
| **Batch 7** | 四層樓透天住宅 3D 模擬（12 視圖模式）、管線編輯器、工具擴充與 30 個住宅故障診斷任務 | `residential/townhouse4F.ts`<br>`residential/residentialMissions.ts`<br>`residential/pipelineEditor.ts`<br>`modules/residential-house/*` | ✅ 已完成 | ✅ `tsc -b` / Vitest 136 通過 / `vite build` 通過 |

---

## 三、Batch 1 細項進度
- [x] `residential/ledBulbE27.ts` — 飛利浦 Philips LED 球泡燈 (10.5W E27) ＋ 台規瓷質 E27 燈座（火線中央接點／中性線螺紋接點、6 項燈泡內部零件與 2 個故障任務 RES-01/RES-02）
- [x] `residential/wallSwitch.ts` — Panasonic 國際牌星光系列單切／雙切開關 (WTFF5152 / WTFF5153，含面板、螢光翹板、固定框、內部銀合金接點與彈簧、0/1/3 快速端子、埋入盒與 RES-03/RES-04 任務）
- [x] `residential/wallOutlet.ts` — Panasonic 國際牌星光系列雙聯接地插座 (WN1512K / WTFF1512，嚴格區分火線 L 短孔、中性線 N 長孔、保護接地 PE 圓孔與 RES-05/RES-10 任務）
- [x] `residential/electricalSolver.ts` ＋ `electricalSolver.test.ts` — 台灣單相三線 110V/220V `Electrical Network Solver`（單切／雙切／四路開關、過載／短路／30mA 漏電跳脫與 N/PE 誤接警告）
- [x] 整合至 `devices/index.ts`（`⚡🚰 住宅水電工程實驗室` 分類）並通過全專案 Typecheck / Vitest / Vite Build 驗證

---

## 四、Batch 2 細項進度
- [x] `residential/toiletUnit.ts` — TOTO CW260GU / SW260G 兩件式虹吸省水馬桶（Ø100 mm 排污、S 型存水彎 55 mm 水封、油泥密封圈、水箱子總成與 RES-21/22/24）
- [x] `residential/toiletTankPhysics.ts` ＋ 測試 — 動態水位積分（托里切利出流、邊沖邊補重疊、7 種水箱故障模式）

## 五、Batch 3 細項進度
- [x] `residential/faucetUnit.ts` — HCG LF6188 單孔冷熱混用面盆龍頭（精密陶瓷卡軸子總成、省水起泡器、雙螺桿固定片、冷熱編織軟管、三角凡而；任務 RES-11/12/13）
- [x] `residential/faucetPhysics.ts` ＋ 測試 — 冷熱混合流量物理（上抬 25°／左右 55°、孔口 Q∝√ΔP、混合溫度、起泡器堵塞與陶瓷片滴水故障）
- [x] `residential/sinkTrapDrain.ts` — 檯面洗手盆系統（溢水孔溢流通道、彈跳落水頭、Ø32 尾管、P 型存水彎、牆排 Ø40、Ø75 地板深水封地排子總成；任務 RES-14/15/16/17/18/20）
- [x] `residential/sinkDrainPhysics.ts` ＋ 測試 — 盆水位積分、溢流限位、落水堵塞係數、水封蒸發（1.2 mm/日）與臭氣回流判定
- [x] 整合至 `devices/index.ts` 並通過全專案 Typecheck / Vitest 114 / Vite Build 驗證

## 六、Batch 4 細項進度（配電箱）
- [x] `residential/breakerPanel.ts` — 住宅配電箱：士林 BH 系列分路無熔絲開關、士林 NVB-50L 漏電斷路器（30 mA / 0.1 s，含 ZCT、檢出電路、跳脫線圈、雙金屬片與接點的內部子總成）、銅排、中性線排、接地排；任務 RES-06/07/08/09
- [x] `residential/breakerPanelSolver.ts` ＋ 測試 — 單相三線 L1/L2 平衡、中性線電流 |I_L1 − I_L2|、中性線斷線電壓偏移（R = V²/P 分壓）、總開關 1.25 倍跳脫
- 簡化假設：負載為純電阻、跳脫判定為穩態門檻（不模擬時間－電流曲線）

## 七、Batch 5 細項進度（屋頂給水）
- [x] `residential/waterSupplySystem.ts` — SUS304 水塔、浮球閥、電極式水位開關、木川 KP320NT 抽水馬達、木川 KQ200N 加壓馬達（壓力／流量開關控制盒、壓力桶、逆止閥、葉輪、機械軸封子總成；不建模馬達定子／轉子／繞組）、水表、立管；任務 RES-26/27/28/29
- [x] `residential/waterSupplySolver.ts` ＋ 測試 — 樹狀給水網路（Darcy–Weisbach f = 0.03、閥件 K/開度²、器具孔口 Q = k√h、泵浦曲線、減壓閥）、水塔水位積分、加壓馬達啟停循環（波以耳定律壓力桶）
- 規格來源：木川 KQ200N 啟動 1.4／停止 2.4 kgf/cm²、0.6 L 壓力桶預壓 1.1、流量開關 3 L/min；KP320NT 揚程 20 m／28 L/min

## 八、Batch 6 細項進度（排水通氣）
- [x] `residential/drainageSystem.ts` — CNS 1298 PVC 排水立管、通氣立管、通氣帽、Y 型接頭、清潔口、底部彎頭（標準品，不杜撰型號）；任務 RES-19/30
- [x] `residential/drainageSolver.ts` ＋ 測試 — Manning（n = 0.009）滿管容量、坡度規則（Ø≤75 mm ≥ 1/50、Ø≥100 mm ≥ 1/100）、立管壓力擾動（通氣阻塞放大）、水封虹吸／正壓噴出、臭氣路徑
- 簡化假設：立管壓力為教學經驗式，非 CFD

## 九、Batch 7 細項進度（透天厝整合）
- [x] 工具擴充：水管鉗、活動扳手、非接觸驗電筆、鉤錶、水壓表、流量計、水平尺、管路內視鏡；游標卡尺啟用；尖嘴鉗可由水管鉗／活動扳手替代；教學提示依設備建議正確量測儀器（`defaultMeasureTool` / `measureTool`）
- [x] `residential/residentialMissions.ts` — 30 個住宅任務目錄（RES-01～30，電力／給水衛浴／馬桶與全屋），每題含現象與隨機原因；修復結果經 localStorage 回寫透天厝
- [x] `residential/townhouse4F.ts` ＋ 測試 — 3～5 層透天厝（層高 3.3 m）、12 種顯示模式、全屋設備與管線拓撲；`computeTownhouseStatus` 串接配電、給水、水塔、加壓馬達、排水五個求解器並傳播故障
- [x] `residential/pipelineEditor.ts` ＋ 測試 — 管線／配線編輯器檢查：介質相容、接頭口數、管徑不一致、線徑對斷路器容量、可達性、排水坡度、未經存水彎
- [x] `modules/residential-house/` — `/residential-house` 頁面（側欄「住宅水電透天厝」）：3D 透天厝（按需載入 Three.js）、故障勾選與隨機出題、求解器即時面板、點選設備直接深連結 `/disassembly-lab?device=…&mission=…`；「管線編輯器」分頁（SVG 格點點選放置與連線、閥門／斷路器開關、即時檢查）
- [x] `DisassemblyLabPage` 支援 `?device=` / `?mission=` 深連結；任務通過時自動記錄修復
- 已知限制：透天厝為教學示意幾何（非建築圖）；各求解器為簡化模型，不可作為施工設計依據
