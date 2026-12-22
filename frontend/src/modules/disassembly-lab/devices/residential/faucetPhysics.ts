/**
 * Single-Lever Mixer Faucet Flow & Mixing Physics (Batch 3)
 * ----------------------------------------------------------
 * 適用 HCG LF6188 等台灣常見單槍陶瓷閥芯面盆龍頭（PF 1/2 接口）。
 *
 * 模型假設 (Educational Model Assumptions)：
 * 1. 把手上抬 0°→25° 為關→全開（lift 0..1）；左右各 55° 為冷／熱比例切換（swing -1..+1，右冷左熱）。
 * 2. 各路流量採孔口簡化公式 Q = C_d · A_open · √(2ΔP/ρ)，以等效係數表示（全開總流量約 6 L/min @ 2 kgf/cm²）。
 * 3. 混合溫度以同比熱焓混合近似：T_mix = (Q_h·T_h + Q_c·T_c) / (Q_h + Q_c)。
 * 4. 全關時陶瓷片密封面傷痕僅造成滴水（drip），不顯著改變全開流量。
 * 5. 起泡器濾網堵塞以等效開口係數衰減近似，壓力不變時流量同步下降。
 */

export type FaucetFaultMode = 'none' | 'cartridge_leak' | 'aerator_clog' | 'base_seal_leak'

export interface FaucetState {
  /** 把手上抬開度 0（全關）..1（全開） */
  lift: number
  /** 把手左右位置 -1（全冷）..+1（全熱） */
  swing: number
  /** 冷水供水壓力 (kgf/cm²) */
  coldPressureKgfCm2: number
  /** 熱水供水壓力 (kgf/cm²) */
  hotPressureKgfCm2: number
  /** 熱水器出水溫度 (°C) */
  hotTempC: number
  /** 冷水溫度 (°C) */
  coldTempC: number
  /** 起泡器濾網通暢係數 0..1（堵塞故障時約 0.25） */
  aeratorFactor: number
  /** 三角凡而開度 0..1（半開異常時約 0.3） */
  angleValveFactor: number
  fault: FaucetFaultMode
}

export interface FaucetFlowResult {
  totalFlowLpm: number
  hotFlowLpm: number
  coldFlowLpm: number
  mixedTempC: number
  /** 全關滴水速率（滴/分），正常密封為 0 */
  dripPerMin: number
  /** 底座靜密封滲漏速率（L/min，僅在有水壓且密封失效時） */
  baseLeakLpm: number
  hotFraction: number
  assumptionsNote: string
}

export const ASSUMPTIONS_NOTE =
  '教學簡化模型：孔口流量 Q ∝ A·√ΔP、混合溫度以同比熱焓混合近似（LF6188 適用水壓 0.5–5 kgf/cm²、水溫 4–80°C）。非實際給水設計計算。'

export function createFaucetState(fault: FaucetFaultMode = 'none'): FaucetState {
  return {
    lift: 0,
    swing: 0,
    coldPressureKgfCm2: 2.0,
    hotPressureKgfCm2: 2.0,
    hotTempC: 60,
    coldTempC: 15,
    aeratorFactor: fault === 'aerator_clog' ? 0.25 : 1.0,
    angleValveFactor: 1.0,
    fault,
  }
}

export function computeFaucetFlow(s: FaucetState): FaucetFlowResult {
  const lift = Math.max(0, Math.min(1, s.lift))
  const swing = Math.max(-1, Math.min(1, s.swing))
  // 左右轉決定冷熱路徑權重：中央 swing=0 時各半；左轉 +1 全熱、右轉 -1 全冷
  const hotWeight = 0.5 + swing * 0.5
  const coldWeight = 1 - hotWeight

  // 全開基準：2.0 kgf/cm² 時總流量約 6 L/min（未裝省水起泡器口徑上限近似）
  const k = 4.24 // 使 sqrt(2.0)*k ≈ 6.0
  const areaFactor = lift * s.angleValveFactor * s.aeratorFactor
  const hotFlowLpm = k * areaFactor * hotWeight * Math.sqrt(Math.max(s.hotPressureKgfCm2, 0))
  const coldFlowLpm = k * areaFactor * coldWeight * Math.sqrt(Math.max(s.coldPressureKgfCm2, 0))
  const totalFlowLpm = hotFlowLpm + coldFlowLpm
  const mixedTempC =
    totalFlowLpm > 0.001
      ? (hotFlowLpm * s.hotTempC + coldFlowLpm * s.coldTempC) / totalFlowLpm
      : s.coldTempC

  const hasPressure = Math.min(s.coldPressureKgfCm2, s.hotPressureKgfCm2) > 0.2
  const dripPerMin = s.fault === 'cartridge_leak' && lift <= 0.01 && hasPressure ? 18 : 0
  const baseLeakLpm = s.fault === 'base_seal_leak' && hasPressure ? 0.35 : 0

  return {
    totalFlowLpm: Number(totalFlowLpm.toFixed(2)),
    hotFlowLpm: Number(hotFlowLpm.toFixed(2)),
    coldFlowLpm: Number(coldFlowLpm.toFixed(2)),
    mixedTempC: Number(mixedTempC.toFixed(1)),
    dripPerMin,
    baseLeakLpm: Number(baseLeakLpm.toFixed(2)),
    hotFraction: Number(hotWeight.toFixed(2)),
    assumptionsNote: ASSUMPTIONS_NOTE,
  }
}
