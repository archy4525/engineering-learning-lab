/**
 * Residential Breaker Panel Solver (台灣單相三線 1Φ3W 110V/220V 住宅配電箱)
 * -----------------------------------------------------------------------------
 * 以 Batch 1 `solveResidentialBranch` 逐一求解各分路，再彙整至總開關：
 * 1. 110V 分路依配置接在 L1 或 L2 相（對 N 110V）；220V 分路跨接 L1–L2。
 * 2. 各相電流 = 該相 110V 分路電流 + 全部 220V 分路電流；總開關以任一相 > 1.25× 額定跳脫。
 * 3. 中性線電流 = |I_L1(110V) − I_L2(110V)|（兩相 110V 負載平衡時 N 電流趨近 0）。
 * 4. 共用中性線斷線 (Open Neutral)：兩相 110V 負載變成串聯跨在 220V 上，
 *    電壓依負載等效電阻 R = V²/P 分壓，輕載側電壓升高（可能燒毀電器）。
 * 5. 簡化保護曲線：熱動 1.25× In 跳脫、短路瞬時跳脫、ELCB 30 mA 動作；不模擬時間-電流曲線細節。
 * 本模擬僅供虛擬教學，不可作為實際配電設計或施工依據。
 */
import { solveResidentialBranch, type CircuitBranchInput, type CircuitBranchResult } from './electricalSolver'

export type PanelLeg = 'L1' | 'L2' | 'L1L2'

export interface PanelBranchConfig extends CircuitBranchInput {
  leg: PanelLeg
  /** 分路涵蓋的住宅區域（供透天厝視圖顯示停電範圍） */
  zonesZh: string[]
}

export interface PanelInput {
  mainRatedA: number
  mainClosed: boolean
  /** 台電進線 L1/L2/N 是否正常供電 */
  utilityAvailable: boolean
  /** 共用中性線（進線或 N 端子排）是否斷線 */
  sharedNeutralOpen?: boolean
  branches: PanelBranchConfig[]
}

export interface PanelBranchResult extends CircuitBranchResult {
  leg: PanelLeg
  zonesZh: string[]
}

export interface PanelResult {
  mainTripped: boolean
  mainTripReason: 'none' | 'main_off' | 'utility_outage' | 'main_overload'
  legCurrentA: { L1: number; L2: number }
  neutralCurrentA: number
  /** 共用中性線斷線時兩相 110V 負載實際電壓；正常時皆為 110 */
  legVoltageV: { L1: number; L2: number }
  totalPowerW: number
  branches: PanelBranchResult[]
  deadZonesZh: string[]
  safetyWarnings: string[]
  assumptionsNote: string
}

const ASSUMPTIONS =
  '教學簡化模型：台電 1Φ3W 110V/220V 60Hz 穩態、PF≈1.0；總開關與分路以 1.25× 額定電流判定過載跳脫，短路瞬時跳脫，ELCB 30 mA/0.1 s 動作；不含時間-電流曲線、電壓降與諧波。'

const round2 = (n: number) => Number(n.toFixed(2))

function deadBranch(b: PanelBranchConfig, reason: CircuitBranchResult['trippedReason']): PanelBranchResult {
  return {
    branchId: b.branchId,
    energized: false,
    switchPathClosed: false,
    voltageAtLoadV: 0,
    totalPowerW: 0,
    totalCurrentA: 0,
    leakageCurrentMa: 0,
    trippedReason: reason,
    safetyWarnings: [],
    assumptionsNote: ASSUMPTIONS,
    leg: b.leg,
    zonesZh: b.zonesZh,
  }
}

/** 共用中性線斷線時，L1 側與 L2 側 110V 負載串聯跨接 220V，依等效電阻分壓。 */
export function openNeutralVoltages(powerL1W: number, powerL2W: number): { L1: number; L2: number } {
  if (powerL1W <= 0 || powerL2W <= 0) {
    // 任一側無負載時迴路不通，負載端皆無電流（有負載側電壓 0）
    return { L1: 0, L2: 0 }
  }
  const r1 = (110 * 110) / powerL1W
  const r2 = (110 * 110) / powerL2W
  return { L1: round2((220 * r1) / (r1 + r2)), L2: round2((220 * r2) / (r1 + r2)) }
}

export function solveBreakerPanel(input: PanelInput): PanelResult {
  const warnings: string[] = []

  if (!input.utilityAvailable || !input.mainClosed) {
    const reason = !input.utilityAvailable ? 'utility_outage' : 'main_off'
    return {
      mainTripped: !input.mainClosed,
      mainTripReason: reason,
      legCurrentA: { L1: 0, L2: 0 },
      neutralCurrentA: 0,
      legVoltageV: { L1: 0, L2: 0 },
      totalPowerW: 0,
      branches: input.branches.map((b) => deadBranch(b, 'breaker_off')),
      deadZonesZh: [...new Set(input.branches.flatMap((b) => b.zonesZh))],
      safetyWarnings: [reason === 'utility_outage' ? '台電進線無電（區域停電），請勿自行打開電表箱。' : '總開關已切斷，全屋停電。'],
      assumptionsNote: ASSUMPTIONS,
    }
  }

  const branchResults: PanelBranchResult[] = input.branches.map((b) => {
    const r = solveResidentialBranch(b)
    warnings.push(...r.safetyWarnings.map((w) => `[${b.nameZh}] ${w}`))
    return { ...r, leg: b.leg, zonesZh: b.zonesZh }
  })

  let l1_110 = 0
  let l2_110 = 0
  let p1_110 = 0
  let p2_110 = 0
  let i220 = 0
  for (const r of branchResults) {
    if (!r.energized) continue
    if (r.leg === 'L1') {
      l1_110 += r.totalCurrentA
      p1_110 += r.totalPowerW
    } else if (r.leg === 'L2') {
      l2_110 += r.totalCurrentA
      p2_110 += r.totalPowerW
    } else {
      i220 += r.totalCurrentA
    }
  }

  const legCurrentA = { L1: round2(l1_110 + i220), L2: round2(l2_110 + i220) }
  const totalPowerW = branchResults.reduce((s, r) => s + (r.energized ? r.totalPowerW : 0), 0)

  if (Math.max(legCurrentA.L1, legCurrentA.L2) > input.mainRatedA * 1.25) {
    warnings.push(
      `🔥 總開關過載跳脫：L1 ${legCurrentA.L1} A / L2 ${legCurrentA.L2} A 超過 ${input.mainRatedA} A 總開關上限（1.25× 閾值），全屋停電！`,
    )
    return {
      mainTripped: true,
      mainTripReason: 'main_overload',
      legCurrentA,
      neutralCurrentA: 0,
      legVoltageV: { L1: 0, L2: 0 },
      totalPowerW,
      branches: input.branches.map((b) => deadBranch(b, 'breaker_off')),
      deadZonesZh: [...new Set(input.branches.flatMap((b) => b.zonesZh))],
      safetyWarnings: warnings,
      assumptionsNote: ASSUMPTIONS,
    }
  }

  let legVoltageV = { L1: 110, L2: 110 }
  let neutralCurrentA = round2(Math.abs(l1_110 - l2_110))
  if (input.sharedNeutralOpen) {
    legVoltageV = openNeutralVoltages(p1_110, p2_110)
    neutralCurrentA = 0
    warnings.push(
      `⛔ 共用中性線斷線：110V 負載改為串聯跨接 220V，實際電壓 L1 側 ${legVoltageV.L1} V／L2 側 ${legVoltageV.L2} V，輕載側過電壓可能燒毀電器！`,
    )
    for (const r of branchResults) {
      if (!r.energized) continue
      if (r.leg === 'L1') r.voltageAtLoadV = legVoltageV.L1
      if (r.leg === 'L2') r.voltageAtLoadV = legVoltageV.L2
    }
  }

  const deadZonesZh = [...new Set(branchResults.filter((r) => !r.energized).flatMap((r) => r.zonesZh))]

  return {
    mainTripped: false,
    mainTripReason: 'none',
    legCurrentA,
    neutralCurrentA,
    legVoltageV,
    totalPowerW,
    branches: branchResults,
    deadZonesZh,
    safetyWarnings: warnings,
    assumptionsNote: ASSUMPTIONS,
  }
}

/** 教學用預設：台灣透天住宅常見 7 分路配置（士林 BH 無熔絲開關＋NVB-50L 漏電斷路器）。 */
export function createDefaultTaiwanPanel(): PanelInput {
  const base = { liveConnected: true, neutralConnected: true, peConnected: true, breakerClosed: true, switches: [] }
  return {
    mainRatedA: 50,
    mainClosed: true,
    utilityAvailable: true,
    branches: [
      { ...base, branchId: 'light', nameZh: '照明迴路', supplyVoltageV: 110, breakerRatedA: 20, hasRcd30mA: false, leg: 'L1', zonesZh: ['1F 客廳照明', '2F 房間照明', '3F 房間照明'], loads: [{ id: 'leds', label: 'LED 燈具合計', ratedVoltageV: 110, ratedPowerW: 320 }] },
      { ...base, branchId: 'outlet', nameZh: '一般插座迴路', supplyVoltageV: 110, breakerRatedA: 20, hasRcd30mA: false, leg: 'L2', zonesZh: ['1F 客廳插座', '2F 房間插座', '3F 房間插座'], loads: [{ id: 'tv', label: '電視與電腦', ratedVoltageV: 110, ratedPowerW: 650 }] },
      { ...base, branchId: 'kitchen', nameZh: '廚房專用迴路', supplyVoltageV: 110, breakerRatedA: 20, hasRcd30mA: false, leg: 'L1', zonesZh: ['1F 廚房插座'], loads: [{ id: 'fridge', label: '冰箱', ratedVoltageV: 110, ratedPowerW: 180 }] },
      { ...base, branchId: 'ac', nameZh: '冷氣 220V 迴路', supplyVoltageV: 220, breakerRatedA: 20, hasRcd30mA: false, leg: 'L1L2', zonesZh: ['2F 冷氣', '3F 冷氣'], loads: [{ id: 'ac', label: '變頻分離式冷氣', ratedVoltageV: 220, ratedPowerW: 1800 }] },
      { ...base, branchId: 'bath', nameZh: '浴室插座迴路（ELCB）', supplyVoltageV: 110, breakerRatedA: 20, hasRcd30mA: true, leg: 'L2', zonesZh: ['1F 浴室插座', '2F 浴室插座', '3F 浴室插座'], loads: [{ id: 'dryer', label: '吹風機（待機）', ratedVoltageV: 110, ratedPowerW: 0 }] },
      { ...base, branchId: 'heater', nameZh: '電熱水器 220V 迴路（ELCB）', supplyVoltageV: 220, breakerRatedA: 30, hasRcd30mA: true, leg: 'L1L2', zonesZh: ['4F 電熱水器'], loads: [{ id: 'heater', label: '儲熱式電熱水器', ratedVoltageV: 220, ratedPowerW: 4000 }] },
      { ...base, branchId: 'pump', nameZh: '抽水／加壓馬達迴路', supplyVoltageV: 220, breakerRatedA: 15, hasRcd30mA: false, leg: 'L1L2', zonesZh: ['屋頂抽水馬達', '屋頂加壓馬達'], loads: [{ id: 'pump', label: '1/2 HP 抽水馬達', ratedVoltageV: 220, ratedPowerW: 450 }] },
    ],
  }
}
