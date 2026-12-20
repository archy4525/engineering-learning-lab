# Device Development Guide（3D 設備開發指南）

本平台之 **3D 虛擬拆解實驗室** 採用資料驅動架構（`frontend/src/modules/disassembly-lab/types.ts`），新增一台可拆解設備無須改寫核心引擎。

## 1. 核心資料結構
- `DeviceDefinition`：設備基本資訊（`id`, `nameZh`, `nameEn`, `category`, `status`, `camera`, `parts[]`, `missions[]`）。
- `PartDefinition`：零件完整定義，包含：
  - `id`, `nameZh`, `nameEn`, `kind`（`shell | fastener | latch | cable | pcb | ic | cooling | storage | power | actuator | acoustic | gear`）
  - `position`, `rotation`, `size`, `explodeOffset`（爆炸圖位移向量）, `removeOffset`（拆卸抽離方向）
  - `requiredTool`（如 `phillips_screwdriver`, `pry_tool`, `hand`, `pliers`）
  - `blockedBy: string[]`（拆卸依賴：必須先拆除／解開這些 ID 才能拆卸本零件）
  - `installRequires?: string[]`（安裝前置：必須已裝回這些載體零件才能安裝）
  - `material`, `functionZh`, `physicsPrinciple`, `electricalParams`, `commonFaults`, `deepDivePath`（多層次構造麵包屑）
  - `meshSpec`：程序化幾何規格（散熱鰭片、風扇葉片、電路板、曲線導線、螺絲、卡榫等）

## 2. 依賴關係檢查原則（DisassemblyDependencyGraph）
1. **拆卸檢查**：若任何 `blockedBy` 成員仍處於 `installed` 狀態，禁止拆卸並回傳具體中文原因與需先處理的零件名稱。
2. **工具檢查**：若 `requiredTool` 與目前選擇工具不符，禁止操作並給予該工具用途教學提示。
3. **重組檢查**：安裝前檢查所有 `installRequires`（如安裝 RAM 前主機板必須在位，安裝側板螺絲前側板必須先裝回）。
4. **多順序支援**：只要符合拓撲依賴（例如先拆顯卡或先拆 RAM），皆允許通關。

## 3. 使用設備編輯器（Device Editor）
可直接於網站 `/device-editor` 建立或修改自訂設備 JSON，系統會自動執行 Schema、依賴無循環（DAG）及任務目標存在性驗證，儲存後即可直接進入 3D 實驗室操作。
