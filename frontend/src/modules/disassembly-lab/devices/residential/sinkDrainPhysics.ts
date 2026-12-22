/**
 * Washbasin Drain & Trap-Seal Physics (Batch 3)
 * ----------------------------------------------
 * 教學簡化模型：洗手盆水位由龍頭流入與落水頭流出積分；P 型存水彎與地排深水封以蒸發速率模擬水封乾涸。
 *
 * 假設：
 * 1. 盆體水位／容積近似線性：每 1 cm 水位 ≈ 0.55 L（520×430 mm 檯面盆有效面積折算）。
 * 2. 落水流量採孔口簡化 Q ∝ √h，堵塞以通暢係數衰減。
 * 3. 溢流孔在水位達 13.5 cm 後分流，避免水溢出盆緣（溢流通道暢通時）。
 * 4. 未使用時水封以約 1.2 mm/日蒸發（通風乾燥浴室），<30 mm 視為防臭失效門檻。
 */

export type SinkFaultMode = 'none' | 'pop_up_clog' | 'p_trap_clog' | 'trap_seal_dry' | 'floor_drain_dry'

export interface SinkState {
  basinLevelCm: number
  overflowLevelCm: number
  /** P 型存水彎水封深度 mm（正常 50） */
  trapSealMm: number
  /** 地板深水封芯水封 mm（正常 45） */
  floorSealMm: number
  plugClosed: boolean
  faucetInflowLpm: number
  drainFactor: number
  overflowBlocked: boolean
  fault: SinkFaultMode
  elapsedDays: number
}

export interface SinkStepResult extends SinkState {
  outflowLpm: number
  overflowLpm: number
  odorIngress: boolean
  assumptionsNote: string
}

export const SINK_ASSUMPTIONS_NOTE =
  '教學簡化模型：盆水位以容積積分、落水以孔口 √h 近似、水封蒸發約 1.2 mm/日。非實際排水坡度／管徑設計依據。'

const LITERS_PER_CM = 0.55

export function createSinkState(fault: SinkFaultMode = 'none'): SinkState {
  return {
    basinLevelCm: 2,
    overflowLevelCm: 13.5,
    trapSealMm: fault === 'trap_seal_dry' ? 12 : 50,
    floorSealMm: fault === 'floor_drain_dry' ? 5 : 45,
    plugClosed: false,
    faucetInflowLpm: 0,
    drainFactor: fault === 'pop_up_clog' ? 0.25 : fault === 'p_trap_clog' ? 0.05 : 1.0,
    overflowBlocked: false,
    fault,
    elapsedDays: 0,
  }
}

/** 推進 dtMinutes 分鐘的水量積分（不推進蒸發，蒸發請用 advanceSinkDays） */
export function stepSinkPhysics(prev: SinkState, dtMinutes: number): SinkStepResult {
  let level = prev.basinLevelCm
  const drainOpen = !prev.plugClosed
  const outflowLpm = drainOpen ? 3.2 * Math.sqrt(Math.max(level, 0) / 10) * prev.drainFactor : 0

  const netLpm = prev.faucetInflowLpm - outflowLpm
  level += (netLpm * dtMinutes) / LITERS_PER_CM

  let overflowLpm = 0
  if (level > prev.overflowLevelCm && !prev.overflowBlocked) {
    // 超過溢流孔高度的水經溢流通道直接排走，水位鉗制在溢流孔
    overflowLpm = Math.max(0, (level - prev.overflowLevelCm) * 2)
    level = prev.overflowLevelCm
  }
  level = Math.max(0, Math.min(16, level))

  // 盆內有水且排水通暢時，存水彎水封維持飽滿；否則維持原水封（蒸發在 advanceSinkDays 處理）
  const trapSealMm = outflowLpm > 0.2 || prev.plugClosed ? prev.trapSealMm : prev.trapSealMm

  return {
    ...prev,
    basinLevelCm: Number(level.toFixed(2)),
    trapSealMm: Number(trapSealMm.toFixed(1)),
    outflowLpm: Number(outflowLpm.toFixed(2)),
    overflowLpm: Number(overflowLpm.toFixed(2)),
    odorIngress: prev.trapSealMm < 30 || prev.floorSealMm < 25,
    assumptionsNote: SINK_ASSUMPTIONS_NOTE,
  }
}

/** 推進無使用天數，模擬水封蒸發乾涸（浴室通風環境約 1.2 mm/日） */
export function advanceSinkDays(prev: SinkState, days: number): SinkState {
  const evap = 1.2 * days
  return {
    ...prev,
    trapSealMm: Number(Math.max(0, prev.trapSealMm - evap).toFixed(1)),
    floorSealMm: Number(Math.max(0, prev.floorSealMm - evap).toFixed(1)),
    elapsedDays: Number((prev.elapsedDays + days).toFixed(1)),
  }
}
