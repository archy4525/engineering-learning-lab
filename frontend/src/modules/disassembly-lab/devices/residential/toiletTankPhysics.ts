/**
 * Toilet Tank Dynamic Water-Level & Siphon Physics Engine (Batch 2)
 * -----------------------------------------------------------------
 * 教學用馬桶水箱動態水位積分模型（適用 TOTO SW260G / 台灣常見 3.0L / 4.8L 兩段式省水馬桶）。
 *
 * 模型假設 (Educational Model Assumptions)：
 * 1. 水位高度 h (cm) 由箱內水量 V (L) 與截面積 A 計算：dV/dt = Q_in - Q_out - Q_overflow - Q_leak。
 * 2. 流出量採托里切利簡化孔口公式 Q_out ∝ √h，隨水位下降自然減緩，而非播放固定動畫。
 * 3. 允許「邊沖水邊補水」之真實機構時間重疊：浮球下降即開啟進水閥，排水閥閉合後繼續補水至目標水位。
 * 4. 補水管分流約 15% 進水量經溢流管注入便器 S 型存水彎，維持防臭水封高度（標準 ≥ 50 mm）。
 */

export type ToiletFaultMode =
  | 'none'
  | 'continuous_fill'   // 進水閥止水墊劣化，達設定水位仍關不緊持續進水至溢流
  | 'no_fill'           // 三角凡而關閉或進水濾網完全堵塞，無法進水
  | 'flush_valve_leak'  // 排水閥止水皮墊老化變形，水箱緩慢漏入便器導致間歇補水
  | 'float_stuck'       // 浮球／浮筒卡在高位，水位下降仍無法觸發進水閥
  | 'weak_refill'       // 補水管脫落未插入溢流管，沖水後便器水封偏低易飄臭
  | 'weak_flush'        // 設定水位過低導致沖水總水量不足、無法觸發完整虹吸
  | 'linkage_broken'    // 沖水按鈕連動桿斷裂，按下按鈕無法拉起排水閥

export interface ToiletTankState {
  /** 目前水箱水位高度 (cm, 0..24) */
  tankLevelCm: number
  /** 目標止水水位 (cm, 預設 18.0 cm ≈ 6.0 L) */
  targetLevelCm: number
  /** 溢流管口高度 (cm, 預設 21.5 cm) */
  overflowLevelCm: number
  /** 便器 S 型存水彎水封高度 (mm, 正常 ≥ 50 mm) */
  bowlSealMm: number
  /** 進水閥開度 (0..1) */
  fillValveOpen: number
  /** 排水閥是否開啟 */
  flushValveOpen: boolean
  /** 正在執行的沖水模式 */
  activeFlushMode: 'none' | 'half' | 'full'
  /** 目前即時進水流量 (L/s) */
  inflowLps: number
  /** 目前即時排水流量 (L/s) */
  outflowLps: number
  /** 目前是否正在經溢流管溢流 */
  isOverflowing: boolean
  /** 本次沖水是否成功觸發便器虹吸 */
  siphonTriggered: boolean
  /** 故障模式 */
  fault: ToiletFaultMode
  /** 累計模擬時間 (s) */
  elapsedSec: number
}

/** 水箱截面積換算：1 cm 水位 ≈ 0.34 L */
const LITERS_PER_CM = 0.34

export function createInitialToiletState(fault: ToiletFaultMode = 'none'): ToiletTankState {
  const targetLevelCm = fault === 'weak_flush' ? 10.5 : 18.0
  return {
    tankLevelCm: targetLevelCm,
    targetLevelCm,
    overflowLevelCm: 21.5,
    bowlSealMm: fault === 'weak_refill' ? 28 : 55,
    fillValveOpen: 0,
    flushValveOpen: false,
    activeFlushMode: 'none',
    inflowLps: 0,
    outflowLps: 0,
    isOverflowing: false,
    siphonTriggered: false,
    fault,
    elapsedSec: 0,
  }
}

export function triggerToiletFlush(state: ToiletTankState, mode: 'half' | 'full'): ToiletTankState {
  if (state.fault === 'linkage_broken') {
    return { ...state, activeFlushMode: 'none', flushValveOpen: false }
  }
  if (state.tankLevelCm < 5.0) {
    return { ...state, activeFlushMode: 'none', flushValveOpen: false }
  }
  return {
    ...state,
    activeFlushMode: mode,
    flushValveOpen: true,
    siphonTriggered: false,
  }
}

/**
 * 推進一個時間步長 dtSec (建議 0.1 s)，依即時流入／流出量積分更新水箱水位與便器水封。
 */
export function stepToiletPhysics(prev: ToiletTankState, dtSec: number): ToiletTankState {
  let {
    tankLevelCm,
    targetLevelCm,
    overflowLevelCm,
    bowlSealMm,
    flushValveOpen,
    activeFlushMode,
    siphonTriggered,
    fault,
    elapsedSec,
  } = prev

  // 1. 浮球／浮筒機構決定進水閥開度（水位低於目標即開啟；允許與排水階段重疊）
  let fillValveOpen = 0
  if (fault === 'no_fill' || fault === 'float_stuck') {
    fillValveOpen = 0
  } else if (fault === 'continuous_fill') {
    // 止水墊片失效：即使超過目標水位仍無法完全閉合
    fillValveOpen = tankLevelCm < targetLevelCm ? 1.0 : 0.35
  } else {
    const deficit = targetLevelCm - tankLevelCm
    fillValveOpen = deficit > 0.15 ? Math.max(0.25, Math.min(1, deficit / 2.5)) : 0
  }

  // 滿開進水流量 ~0.22 L/s（台灣常見自來水壓 ~2.0 kgf/cm²）
  const totalInflowLps = 0.22 * fillValveOpen
  // 約 15% 經補水管流入溢流管補充便器 S 型水封（若補水管脫落則為 0）
  const bowlRefillLps = fault === 'weak_refill' ? 0 : totalInflowLps * 0.15
  const tankInflowLps = totalInflowLps - bowlRefillLps

  // 2. 排水閥流出量（托里切利簡化孔口模型 Q ∝ √h）
  let flushOutflowLps = 0
  if (flushValveOpen) {
    flushOutflowLps = 0.55 * Math.sqrt(Math.max(tankLevelCm, 0))
    const closeThresholdCm = activeFlushMode === 'half' ? 9.5 : 3.5
    // 需具備足夠瞬時水壓與水量才觸發完整虹吸
    if (tankLevelCm >= 12.0 && flushOutflowLps >= 1.8) {
      siphonTriggered = true
    }
    if (tankLevelCm <= closeThresholdCm) {
      flushValveOpen = false
      activeFlushMode = 'none'
    }
  }

  // 3. 排水閥止水皮墊老化漏水（即使排水閥關閉仍持續緩慢滲漏）
  const leakOutflowLps = fault === 'flush_valve_leak' && tankLevelCm > 1.5 ? 0.045 : 0

  // 4. 溢流管保護（防止水溢出陶瓷水箱外）
  let overflowLps = 0
  let isOverflowing = false
  if (tankLevelCm >= overflowLevelCm && tankInflowLps > 0) {
    isOverflowing = true
    overflowLps = Math.max(tankInflowLps, (tankLevelCm - overflowLevelCm) * 0.5)
  }

  const netTankFlowLps = tankInflowLps - flushOutflowLps - leakOutflowLps - overflowLps
  tankLevelCm = Math.max(0, Math.min(24, tankLevelCm + (netTankFlowLps * dtSec) / LITERS_PER_CM))

  // 5. 便器 S 型存水彎水封變化（虹吸抽吸後由補水管補回至 55 mm 上限）
  if (flushValveOpen && siphonTriggered) {
    bowlSealMm = Math.max(25, bowlSealMm - 14 * dtSec)
  } else if (bowlRefillLps > 0) {
    bowlSealMm = Math.min(55, bowlSealMm + bowlRefillLps * 120 * dtSec)
  }

  return {
    tankLevelCm: Number(tankLevelCm.toFixed(2)),
    targetLevelCm,
    overflowLevelCm,
    bowlSealMm: Number(bowlSealMm.toFixed(1)),
    fillValveOpen: Number(fillValveOpen.toFixed(2)),
    flushValveOpen,
    activeFlushMode,
    inflowLps: Number(totalInflowLps.toFixed(3)),
    outflowLps: Number((flushOutflowLps + leakOutflowLps + overflowLps).toFixed(3)),
    isOverflowing,
    siphonTriggered,
    fault,
    elapsedSec: Number((elapsedSec + dtSec).toFixed(2)),
  }
}
