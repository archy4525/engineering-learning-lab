/**
 * Taiwan Residential Electrical Network Solver (110V / 220V Single-Phase 3-Wire)
 * -----------------------------------------------------------------------------
 * 教學用簡化電力網路求解器，適用台灣台電常見單相三線制 (1Φ3W 110V/220V 60Hz)。
 *
 * 模型假設 (Educational Model Assumptions)：
 * 1. 以穩態有效值 (RMS) 計算負載電流 I = P / (V × PF)，預設功率因數 PF = 1.0 (純電阻／主動 PFC 簡化)。
 * 2. 斷路器跳脫採簡化熱磁閾值：過載 > 1.25× 額定電流跳脫，短路 (R_fault < 1 Ω) 瞬時跳脫。
 * 3. 漏電斷路器 (ELCB / RCD) 以 I_leak ≥ 30 mA (0.03 A) 作為台灣住宅濕區標準動作閾值。
 * 4. 嚴格區分火線 (L1/L2)、中性線 (N) 與保護接地 (PE)，絕不可將 N 與 PE 任意互換。
 * 5. 本模擬僅供安全虛擬教學，不得作為實際水電施工設計依據。
 */

export type SwitchTopology = 'single' | 'three_way' | 'four_way'

export interface SwitchNode {
  id: string
  label: string
  topology: SwitchTopology
  /** true = 閉合/切向端子1, false = 斷開/切向端子3 */
  state: boolean
  /** 模擬內部接點氧化開路故障 */
  faultyOpen?: boolean
}

export interface LoadNode {
  id: string
  label: string
  ratedVoltageV: 110 | 220
  ratedPowerW: number
  /** 模擬負載對地漏電流 (mA) */
  leakageCurrentMa?: number
  /** 模擬負載內部短路 */
  shortCircuit?: boolean
}

export interface CircuitBranchInput {
  branchId: string
  nameZh: string
  supplyVoltageV: 110 | 220
  breakerRatedA: number
  hasRcd30mA: boolean
  breakerClosed: boolean
  /** 火線 L 是否導通 */
  liveConnected: boolean
  /** 中性線 N 是否導通 */
  neutralConnected: boolean
  /** 保護接地 PE 是否正確連接 */
  peConnected: boolean
  /** 異常偵測：是否誤將 N 與 PE 互換 */
  neutralPeSwapped?: boolean
  switches: SwitchNode[]
  loads: LoadNode[]
}

export interface CircuitBranchResult {
  branchId: string
  energized: boolean
  switchPathClosed: boolean
  voltageAtLoadV: number
  totalPowerW: number
  totalCurrentA: number
  leakageCurrentMa: number
  trippedReason: 'none' | 'breaker_off' | 'overload' | 'short_circuit' | 'rcd_leakage'
  safetyWarnings: string[]
  assumptionsNote: string
}

/**
 * 計算串聯單切／樓梯雙切 (3-Way)／多地四路 (4-Way) 開關路徑是否導通。
 * - 單切 (single)：所有單切開關必須為 true 且無開路故障。
 * - 雙切＋四路 (three_way / four_way)：
 *   兩顆雙切開關狀態相同 (stateA === stateB) 時導通；每串入一顆四路開關且切換為 true 時反轉導通狀態 (XOR 邏輯)。
 */
export function evaluateSwitchChain(switches: SwitchNode[]): boolean {
  if (switches.length === 0) return true
  if (switches.some((s) => s.faultyOpen)) return false

  const singles = switches.filter((s) => s.topology === 'single')
  if (singles.some((s) => !s.state)) return false

  const threeWays = switches.filter((s) => s.topology === 'three_way')
  const fourWays = switches.filter((s) => s.topology === 'four_way')

  if (threeWays.length === 0 && fourWays.length === 0) return true

  // 兩地／多地控制邏輯：初始兩顆雙切在同側即導通，任一切換皆反轉
  let parity = true
  if (threeWays.length >= 2) {
    parity = threeWays[0].state === threeWays[1].state
  } else if (threeWays.length === 1) {
    parity = threeWays[0].state
  }
  for (const fw of fourWays) {
    if (fw.state) parity = !parity
  }
  return parity
}

export function solveResidentialBranch(input: CircuitBranchInput): CircuitBranchResult {
  const warnings: string[] = []
  const assumptionsNote =
    '教學簡化模型：台電單相三線 110V/220V 60Hz 穩態計算（PF≈1.0；過載閾值 1.25× 額定電流；ELCB 漏電閾值 30 mA）。僅供虛擬教學，非實際施工圖。'

  if (!input.peConnected) {
    warnings.push('⚠️ 保護接地 (PE) 未連接：若設備外殼漏電將無法導引故障電流，存在感電風險。')
  }
  if (input.neutralPeSwapped) {
    warnings.push('⛔ 嚴重配線錯誤：中性線 (N) 與保護接地 (PE) 不可任意互換，否則可能使金屬外殼帶電或導致 ELCB 誤跳脫！')
  }

  if (!input.breakerClosed) {
    return {
      branchId: input.branchId,
      energized: false,
      switchPathClosed: evaluateSwitchChain(input.switches),
      voltageAtLoadV: 0,
      totalPowerW: 0,
      totalCurrentA: 0,
      leakageCurrentMa: 0,
      trippedReason: 'breaker_off',
      safetyWarnings: warnings,
      assumptionsNote,
    }
  }

  const switchPathClosed = evaluateSwitchChain(input.switches)
  if (!input.liveConnected || !input.neutralConnected || !switchPathClosed) {
    if (!input.neutralConnected && input.liveConnected && switchPathClosed) {
      warnings.push('⚠️ 中性線 (N) 斷路：負載不會動作，但線路端仍可能對地帶有 110V 電位！')
    }
    return {
      branchId: input.branchId,
      energized: false,
      switchPathClosed,
      voltageAtLoadV: 0,
      totalPowerW: 0,
      totalCurrentA: 0,
      leakageCurrentMa: 0,
      trippedReason: 'none',
      safetyWarnings: warnings,
      assumptionsNote,
    }
  }

  const hasShort = input.loads.some((l) => l.shortCircuit)
  if (hasShort) {
    warnings.push('⚡ 偵測到短路故障 (Short Circuit)：斷路器電磁瞬時跳脫切斷電源！')
    return {
      branchId: input.branchId,
      energized: false,
      switchPathClosed: true,
      voltageAtLoadV: 0,
      totalPowerW: 0,
      totalCurrentA: input.breakerRatedA * 10,
      leakageCurrentMa: 0,
      trippedReason: 'short_circuit',
      safetyWarnings: warnings,
      assumptionsNote,
    }
  }

  const totalLeakageMa = input.loads.reduce((sum, l) => sum + (l.leakageCurrentMa ?? 0), 0)
  if (input.hasRcd30mA && totalLeakageMa >= 30) {
    warnings.push(`🛡️ 漏電斷路器 (ELCB/RCD) 動作：偵測到 ${totalLeakageMa.toFixed(1)} mA 漏電流（≥ 30 mA），已瞬時切斷迴路保護人身安全！`)
    return {
      branchId: input.branchId,
      energized: false,
      switchPathClosed: true,
      voltageAtLoadV: 0,
      totalPowerW: 0,
      totalCurrentA: 0,
      leakageCurrentMa: totalLeakageMa,
      trippedReason: 'rcd_leakage',
      safetyWarnings: warnings,
      assumptionsNote,
    }
  }

  const totalPowerW = input.loads.reduce((sum, l) => sum + l.ratedPowerW, 0)
  const totalCurrentA = Number((totalPowerW / input.supplyVoltageV).toFixed(2))

  if (totalCurrentA > input.breakerRatedA * 1.25) {
    warnings.push(
      `🔥 迴路過載跳脫：總電流 ${totalCurrentA} A 超過 ${input.breakerRatedA} A 斷路器安全上限（1.25× 閾值），熱動元件已跳脫！`,
    )
    return {
      branchId: input.branchId,
      energized: false,
      switchPathClosed: true,
      voltageAtLoadV: 0,
      totalPowerW,
      totalCurrentA,
      leakageCurrentMa: totalLeakageMa,
      trippedReason: 'overload',
      safetyWarnings: warnings,
      assumptionsNote,
    }
  }

  return {
    branchId: input.branchId,
    energized: true,
    switchPathClosed: true,
    voltageAtLoadV: input.supplyVoltageV,
    totalPowerW,
    totalCurrentA,
    leakageCurrentMa: totalLeakageMa,
    trippedReason: 'none',
    safetyWarnings: warnings,
    assumptionsNote,
  }
}
