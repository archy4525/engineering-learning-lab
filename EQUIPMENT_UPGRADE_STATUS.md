# 18 台真實型號電器 3D 拆解模型升級進度 (`EQUIPMENT_UPGRADE_STATUS.md`)

> 開發方式：逐台增量開發，每完成一台立即儲存、更新本表，並執行 `npx tsc -b` 編譯與 `npx vitest run` 基本功能測試。
> 開發重點：維持真實商用型號資料、24 欄零件知識與多層 3D 子總成，**不製作馬達內部定子／轉子／繞組**，優先完善設備內部零件、實際位置、線路、固定結構及拆卸邏輯。

## 基礎模組與介面串接

| 項目 | 檔案 | 狀態 | 備註 |
|---|---|---|---|
| 型別定義擴充 | `frontend/src/modules/disassembly-lab/types.ts` | ✅ 已完成 | 新增來源清冊、子總成、24 欄零件規格 |
| 真實型號來源清冊 | `frontend/src/modules/disassembly-lab/devices/realModelSources.ts` | ✅ 已修正編譯 | 18 台型號規格與 11 欄來源，已修正 `../types` |
| 24 欄零件知識解析 | `frontend/src/modules/disassembly-lab/partKnowledge.ts` | ✅ 已完成 | 供 UI 渲染完整工程知識卡 |
| 子總成 Group A (1–8) | `frontend/src/modules/disassembly-lab/devices/realSubAssembliesA.ts` | ✅ 保留既有成果 | 8 組既有子總成未重新生成；已補齊 `drv_terminals.physicsPrinciple` |
| 子總成 Group B (9–18) | `frontend/src/modules/disassembly-lab/devices/realSubAssembliesB.ts` | 🔄 逐台新增中 | 僅建非馬達內部功能子總成（線路／機構／控溫／閥件／密封） |
| 3D 引擎與 UI 升級 | `Scene3D.tsx`、`DisassemblyLabPage.tsx` | ✅ 已完成 | 剖面觀察、聚焦縮放、關聯高亮、24 欄知識卡、3D 子總成深入與來源檢視 |

## 18 台設備逐台進度

| # | Device ID | 真實型號 | 子總成來源 | 本體零件／線路／固定／拆卸升級 | 編譯與測試 |
|---|---|---|---|---|---|
| 1 | `desktop_pc` | Dell OptiPlex 7090 Tower (P9XHK) | `SUB_ASSEMBLIES_A.dell_7090_vrm` (既有) | ✅ 已完成（新增前置 I/O 線束、M.2/PSU/主板螺絲與 OEM 料號） | ✅ 通過 |
| 2 | `smartphone` | Apple iPhone 13 (A2633) | `SUB_ASSEMBLIES_A.iphone13_camera_ois` (既有) | ✅ 已完成（新增電池易拉膠、OLED/充電排線、鏡頭壓框與 1ICP5/45/88 規格） | ✅ 通過 |
| 3 | `laptop` | Lenovo ThinkPad T480 (20L5/20L6) | `SUB_ASSEMBLIES_A.thinkpad_t480_thermal` (既有) | ✅ 已完成（新增外部電池 01AV490、風扇/eDP/Wi-Fi 天線走線與 HMM FRU 料號） | ✅ 通過 |
| 4 | `gaming_controller` | Sony DualSense CFI-ZCT1W (BDM-010) | `SUB_ASSEMBLIES_A.dualsense_adaptive_trigger` (既有) | ✅ 已完成（新增下飾條、電池托架、ZIF 軟排線、LIP1708 與 Foster/ALPS 規格） | ✅ 通過 |
| 5 | `wireless_earbuds_case` | Apple AirPods Pro 2 (A2700/A2931) | `SUB_ASSEMBLIES_A.airpods_pro2_earbud` (既有) | ✅ 已完成（新增 A2931 雙耳、定位揚聲器、Pogo 軟排線與 A2798/U1 規格） | ✅ 通過 |
| 6 | `desk_fan` | Panasonic F-409M 16" | `SUB_ASSEMBLIES_A.panasonic_f409m_motor` (既有) | ✅ 已完成（新增後網罩鎖母、90° 擺頭齒輪箱、5 芯線束與 IR TRIAC 板） | ✅ 通過 |
| 7 | `passive_speaker` | Yamaha NS-6490 3-Way | `SUB_ASSEMBLIES_A.yamaha_ns6490_woofer` (既有) | ✅ 已完成（升級三音路：新增 10cm 中音、鍍金接線柱、吸音棉與內配線束） | ✅ 通過 |
| 8 | `toy_train` | LEGO Powered Up 88011 + 88009 | `SUB_ASSEMBLIES_A.lego_88011_gearbox` (既有) | ✅ 已完成（新增 88009 BLE/LB1836 主控板、6-Pin 扁平線與後輪軸） | ✅ 通過 |
| 9 | `vacuum_cleaner` | Dyson V6 (SV03 / DC59) | `SUB_ASSEMBLIES_B.dyson_v6_cyclone_bms` (非馬達) | ✅ 已完成（2 Tier Radial 15 氣旋、965874-02 鋰電池組、2 顆電池螺絲、板機線束） | ✅ 通過 |
| 10 | `refrigerator` | Whirlpool WRT318FZDW (R600a) | `SUB_ASSEMBLIES_B.whirlpool_wrt318_control_defrost` (非馬達) | ✅ 已完成（W11476561 控制板、W11359381 PTC、12µF 電容、W11578030 風扇、115V 線束與排水盤） | ✅ 通過 |
| 11 | `washing_machine` | LG WM3700HWA (Direct Drive) | `SUB_ASSEMBLIES_B.lg_wm3700_hydraulic_drain` (非馬達) | ✅ 已完成（4681EA2001T 排水泵、EBF61315802 門鎖、6501EA1001R 水位感測、383EER3001S 避震器與主線束） | ✅ 通過 |
| 12 | `hair_dryer` | Dyson Supersonic HD01 (1600W) | `SUB_ASSEMBLIES_B.dyson_hd01_heater_ntc` (非馬達) | ✅ 已完成（環形雲母加熱核心、20Hz 玻璃珠 NTC、PIC16F1939+IRSM808 主板、磁吸環與矽膠線束） | ✅ 通過 |
| 13 | `rice_cooker` | 大同 TATUNG TAC-10L (10 人份) | `SUB_ASSEMBLIES_B.tatung_tac10l_heater_switch` (非馬達) | ✅ 已完成（三線式 700W/40W 雲母電熱盤、40W 保溫片、玻璃纖維 110V 內配線與 185°C 保險絲） | ✅ 通過 |
| 14 | `microwave_oven` | Panasonic NN-SN686S (1200W Inverter) | `SUB_ASSEMBLIES_B.panasonic_nnsn686s_inverter_interlock` (非馬達) | ✅ 已完成（F606Y9X90AP 變頻板、2M261-M32 磁控管、三重門聯鎖與高壓線束） | ✅ 通過 |
| 15 | `air_conditioner` | Daikin FTXM09WVJU9 / RXM09WVJU9 | `SUB_ASSEMBLIES_B.daikin_ftxm09_a1p_eev` (非馬達) | ✅ 已完成（A1P 主板、20kΩ R1T/R2T 感測器、1-2-3 通訊端子台與防呆線束） | ✅ 通過 |
| 16 | `dc_motor` | Mabuchi RS-540SH (7.2V) | `SUB_ASSEMBLIES_B.mabuchi_rs540_endbell_mount` (非馬達繞組) | ✅ 已完成（端蓋碳刷架、0.1µF EMI 電容、14AWG 引線與 25mm 法蘭介面） | ✅ 通過 |
| 17 | `power_transformer` | Hammond 166N24 (96VA) | `SUB_ASSEMBLIES_B.hammond_166n24_bobbin_clamp` (非馬達) | ✅ 已完成（雙槽尼龍隔離骨架、115V 雙黑引線與 24V CT 綠／綠黃中心抽頭引線） | ✅ 通過 |
| 18 | `water_pump` | Grundfos UPS 15-58 FC (59896341) | `SUB_ASSEMBLIES_B.grundfos_ups1558_terminal_wetend` (非馬達繞組) | ✅ 已完成（三速接線盒、10µF 電容、PES 葉輪、EPDM 靜密封與逆止閥） | ✅ 通過 |
