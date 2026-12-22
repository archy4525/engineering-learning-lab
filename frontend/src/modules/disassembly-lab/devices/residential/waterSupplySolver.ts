/**
 * Water Supply Network Solver（住宅給水網路求解器）
 * -----------------------------------------------------------------------------
 * 教學用簡化水力模型（單位：水頭 m、流量 L/min、壓力 kgf/cm²；1 kgf/cm² ≈ 10 m 水柱）：
 * 1. 網路為樹狀（由單一水源／水塔向下分支），每個節點水頭 H = 高程 z + 壓力水頭。
 * 2. 管路摩擦損失採 Darcy–Weisbach，固定摩擦係數 f = 0.03；閥門以局部損失係數 K / 開度² 計。
 * 3. 器具（龍頭、蓮蓬頭）視為孔口：Q = k·√(H − z)；漏水點視為小孔口。
 * 4. 泵浦置於管段上，揚程曲線 H_p = H_shutoff·(1 − (Q/Q_max)²)。
 * 5. 減壓閥限制下游壓力不超過設定值；逆止閥只允許順向流動（樹狀網路恆為順向）。
 * 6. 不含水錘、溫度、管材老化與非穩態效應；僅供虛擬教學，不可作為給水設計依據。
 */

export const KGF_PER_M = 0.1
export const G = 9.81
export const RHO = 1000

export interface Junction {
  id: string
  elevationM: number
  labelZh?: string
}

export interface WaterSource {
  id: string
  nodeId: string
  /** 自來水管網在接戶點提供的總水頭（高程 + 壓力水頭） */
  totalHeadM: number
}

export interface WaterTank {
  id: string
  nodeId: string
  bottomElevationM: number
  levelM: number
  capacityL: number
  areaM2: number
}

export interface Pipe {
  id: string
  from: string
  to: string
  lengthM: number
  diameterMm: number
  /** 管內結垢／異物堵塞：1 = 暢通，0.5 = 有效截面剩一半 */
  clearFactor?: number
  labelZh?: string
}

export type ValveKind = 'ball' | 'gate' | 'check' | 'angle' | 'prv'

export interface Valve {
  id: string
  pipeId: string
  kind: ValveKind
  /** 0 = 全關，1 = 全開 */
  opening: number
  /** 減壓閥下游設定壓力（kgf/cm²） */
  setPressureKgf?: number
}

export interface Pump {
  id: string
  pipeId: string
  running: boolean
  shutoffHeadM: number
  maxFlowLpm: number
}

export interface Fixture {
  id: string
  nodeId: string
  labelZh: string
  elevationM: number
  /** 孔口係數：Q (L/min) = k·√(壓力水頭 m) */
  kLpmPerSqrtM: number
  open: boolean
  /** 舒適使用最低壓力（kgf/cm²） */
  minPressureKgf: number
}

/** 漏水點（滲漏接頭或破管），亦以小孔口計算 */
export interface WaterOutlet {
  id: string
  nodeId: string
  labelZh: string
  kLpmPerSqrtM: number
}

export interface PressureSensor {
  id: string
  nodeId: string
  labelZh: string
}

export interface WaterNetwork {
  junctions: Junction[]
  source?: WaterSource
  tank?: WaterTank
  pipes: Pipe[]
  valves: Valve[]
  pumps: Pump[]
  fixtures: Fixture[]
  leaks: WaterOutlet[]
  sensors: PressureSensor[]
}

export interface WaterNetworkResult {
  nodeHeadM: Record<string, number>
  nodePressureKgf: Record<string, number>
  pipeFlowLpm: Record<string, number>
  fixtureFlowLpm: Record<string, number>
  leakFlowLpm: Record<string, number>
  sensorReadingKgf: Record<string, number>
  totalDemandLpm: number
  warnings: string[]
  assumptionsNote: string
}

const VALVE_K: Record<ValveKind, number> = { ball: 0.05, gate: 0.2, check: 2.0, angle: 5.0, prv: 3.0 }
const FRICTION_F = 0.03
const ASSUMPTIONS =
  '教學簡化模型：樹狀管網穩態求解，Darcy–Weisbach f=0.03、閥門 K/開度²、器具孔口 Q=k√h、泵浦二次揚程曲線；不含水錘與暫態效應，非給水設計依據。'

/** 靜水壓 P = ρgh，回傳 kgf/cm² */
export function staticPressureKgf(headDifferenceM: number): number {
  return Number(((RHO * G * headDifferenceM) / 98066.5).toFixed(3))
}

/** 單一管段水頭損失（m），含閥門局部損失 */
export function pipeHeadLossM(pipe: Pipe, flowLpm: number, valves: Valve[]): number {
  const d = (pipe.diameterMm / 1000) * Math.sqrt(pipe.clearFactor ?? 1)
  const area = (Math.PI * d * d) / 4
  const v = flowLpm / 60000 / area
  const vHead = (v * v) / (2 * G)
  let k = FRICTION_F * (pipe.lengthM / d)
  for (const valve of valves) {
    if (valve.pipeId !== pipe.id) continue
    const open = Math.max(valve.opening, 0.02)
    k += VALVE_K[valve.kind] / (open * open)
  }
  return k * vHead
}

export function pumpHeadM(pump: Pump, flowLpm: number): number {
  if (!pump.running) return 0
  const ratio = Math.min(flowLpm / pump.maxFlowLpm, 1)
  return pump.shutoffHeadM * (1 - ratio * ratio)
}

export function solveWaterNetwork(net: WaterNetwork): WaterNetworkResult {
  const warnings: string[] = []
  const rootId = net.tank?.nodeId ?? net.source?.nodeId
  const rootHead = net.tank ? net.tank.bottomElevationM + Math.max(net.tank.levelM, 0) : net.source?.totalHeadM ?? 0
  const elev = new Map(net.junctions.map((j) => [j.id, j.elevationM]))
  const children = new Map<string, Pipe[]>()
  for (const p of net.pipes) children.set(p.from, [...(children.get(p.from) ?? []), p])

  const fixtureQ = new Map(net.fixtures.map((f) => [f.id, 0]))
  const leakQ = new Map(net.leaks.map((l) => [l.id, 0]))
  let heads = new Map<string, number>()
  let flows = new Map<string, number>()

  const subtreeDemand = (nodeId: string): number => {
    let q = 0
    for (const f of net.fixtures) if (f.nodeId === nodeId) q += fixtureQ.get(f.id) ?? 0
    for (const l of net.leaks) if (l.nodeId === nodeId) q += leakQ.get(l.id) ?? 0
    for (const p of children.get(nodeId) ?? []) {
      const qp = subtreeDemand(p.to)
      flows.set(p.id, qp)
      q += qp
    }
    return q
  }

  const tankEmpty = net.tank !== undefined && net.tank.levelM <= 0
  if (tankEmpty) warnings.push('⚠️ 水塔已無水：全屋給水中斷，請檢查抽水馬達與水位開關。')

  for (let iter = 0; iter < 400; iter++) {
    flows = new Map()
    if (rootId) subtreeDemand(rootId)
    heads = new Map()
    if (!rootId || tankEmpty) break
    heads.set(rootId, rootHead)
    const queue = [rootId]
    while (queue.length) {
      const nodeId = queue.shift()!
      const hFrom = heads.get(nodeId)!
      for (const p of children.get(nodeId) ?? []) {
        const q = flows.get(p.id) ?? 0
        const pipeValves = net.valves.filter((v) => v.pipeId === p.id)
        const closed = pipeValves.some((v) => v.opening <= 0.001)
        let hTo = closed ? -Infinity : hFrom - pipeHeadLossM(p, q, net.valves)
        for (const pump of net.pumps) if (pump.pipeId === p.id) hTo += pumpHeadM(pump, q)
        const prv = pipeValves.find((v) => v.kind === 'prv' && v.setPressureKgf !== undefined)
        const zTo = elev.get(p.to) ?? 0
        if (prv && Number.isFinite(hTo)) hTo = Math.min(hTo, zTo + prv.setPressureKgf! / KGF_PER_M)
        heads.set(p.to, hTo)
        queue.push(p.to)
      }
    }
    let maxDelta = 0
    for (const f of net.fixtures) {
      const h = heads.get(f.nodeId) ?? -Infinity
      const target = f.open && Number.isFinite(h) ? f.kLpmPerSqrtM * Math.sqrt(Math.max(0, h - f.elevationM)) : 0
      const prev = fixtureQ.get(f.id) ?? 0
      const next = prev + 0.35 * (target - prev)
      maxDelta = Math.max(maxDelta, Math.abs(next - prev))
      fixtureQ.set(f.id, next)
    }
    for (const l of net.leaks) {
      const h = heads.get(l.nodeId) ?? -Infinity
      const z = elev.get(l.nodeId) ?? 0
      const target = Number.isFinite(h) ? l.kLpmPerSqrtM * Math.sqrt(Math.max(0, h - z)) : 0
      const prev = leakQ.get(l.id) ?? 0
      const next = prev + 0.35 * (target - prev)
      maxDelta = Math.max(maxDelta, Math.abs(next - prev))
      leakQ.set(l.id, next)
    }
    if (iter > 10 && maxDelta < 1e-4) break
  }

  const round = (n: number, d = 2) => Number(n.toFixed(d))
  const nodeHeadM: Record<string, number> = {}
  const nodePressureKgf: Record<string, number> = {}
  for (const j of net.junctions) {
    const h = heads.get(j.id)
    const valid = h !== undefined && Number.isFinite(h)
    nodeHeadM[j.id] = valid ? round(h) : 0
    nodePressureKgf[j.id] = valid ? round(Math.max(0, (h - j.elevationM) * KGF_PER_M), 3) : 0
  }

  const fixtureFlowLpm: Record<string, number> = {}
  for (const f of net.fixtures) {
    fixtureFlowLpm[f.id] = round(fixtureQ.get(f.id) ?? 0)
    if (f.open) {
      const h = heads.get(f.nodeId)
      const p = h !== undefined && Number.isFinite(h) ? (h - f.elevationM) * KGF_PER_M : 0
      if (p < f.minPressureKgf) {
        warnings.push(`💧 ${f.labelZh} 水壓 ${round(Math.max(p, 0), 2)} kgf/cm² 低於舒適值 ${f.minPressureKgf} kgf/cm²（出水無力）。`)
      }
    }
  }
  const leakFlowLpm: Record<string, number> = {}
  for (const l of net.leaks) {
    leakFlowLpm[l.id] = round(leakQ.get(l.id) ?? 0)
    if (leakFlowLpm[l.id] > 0.05) warnings.push(`🚱 偵測到漏水：${l.labelZh} 約 ${leakFlowLpm[l.id]} L/min（每日 ${round(leakFlowLpm[l.id] * 1440 / 1000, 2)} 度水）。`)
  }
  const pipeFlowLpm: Record<string, number> = {}
  for (const p of net.pipes) pipeFlowLpm[p.id] = round(flows.get(p.id) ?? 0)
  const sensorReadingKgf: Record<string, number> = {}
  for (const s of net.sensors) sensorReadingKgf[s.id] = nodePressureKgf[s.nodeId] ?? 0

  const totalDemandLpm = round([...fixtureQ.values(), ...leakQ.values()].reduce((a, b) => a + b, 0))

  return { nodeHeadM, nodePressureKgf, pipeFlowLpm, fixtureFlowLpm, leakFlowLpm, sensorReadingKgf, totalDemandLpm, warnings, assumptionsNote: ASSUMPTIONS }
}

// ---------------------------------------------------------------------------
// 屋頂水塔水位（抽水馬達＋電子水位開關＋溢流管）時間積分
// ---------------------------------------------------------------------------

export type LevelSwitchFault = 'none' | 'stuck_on' | 'stuck_off'

export interface RooftopTankInput {
  capacityL: number
  areaM2: number
  initialLevelM: number
  /** 低水位：抽水馬達啟動 */
  startLevelM: number
  /** 高水位：抽水馬達停止 */
  stopLevelM: number
  overflowLevelM: number
  liftPumpFlowLpm: number
  demandLpm: number
  levelSwitchFault: LevelSwitchFault
  durationMin: number
  dtS?: number
}

export interface RooftopTankResult {
  finalLevelM: number
  minLevelM: number
  maxLevelM: number
  pumpStarts: number
  pumpRunMinutes: number
  overflowL: number
  emptyMinutes: number
  warnings: string[]
}

export function simulateRooftopTank(input: RooftopTankInput): RooftopTankResult {
  const dt = input.dtS ?? 5
  const steps = Math.round((input.durationMin * 60) / dt)
  const maxLevel = input.capacityL / 1000 / input.areaM2
  let level = input.initialLevelM
  let pumpOn = level < input.startLevelM
  let starts = pumpOn ? 1 : 0
  let runS = 0
  let overflowL = 0
  let emptyS = 0
  let minL = level
  let maxL = level

  for (let i = 0; i < steps; i++) {
    let want = pumpOn
    if (level <= input.startLevelM) want = true
    if (level >= input.stopLevelM) want = false
    if (input.levelSwitchFault === 'stuck_on') want = true
    if (input.levelSwitchFault === 'stuck_off') want = false
    if (want && !pumpOn) starts++
    pumpOn = want
    if (pumpOn) runS += dt

    const inL = pumpOn ? (input.liftPumpFlowLpm * dt) / 60 : 0
    const outL = level > 0 ? (input.demandLpm * dt) / 60 : 0
    level += (inL - outL) / 1000 / input.areaM2
    const cap = Math.min(input.overflowLevelM, maxLevel)
    if (level > cap) {
      overflowL += (level - cap) * input.areaM2 * 1000
      level = cap
    }
    if (level <= 0) {
      level = 0
      emptyS += dt
    }
    minL = Math.min(minL, level)
    maxL = Math.max(maxL, level)
  }

  const warnings: string[] = []
  if (overflowL > 1) warnings.push(`🌊 水塔溢流 ${overflowL.toFixed(0)} L：水位開關未切斷抽水馬達，水由溢流管持續排出。`)
  if (emptyS > 0) warnings.push(`⚠️ 水塔見底 ${(emptyS / 60).toFixed(1)} 分鐘：抽水馬達未啟動或進水不足。`)

  return {
    finalLevelM: Number(level.toFixed(3)),
    minLevelM: Number(minL.toFixed(3)),
    maxLevelM: Number(maxL.toFixed(3)),
    pumpStarts: starts,
    pumpRunMinutes: Number((runS / 60).toFixed(1)),
    overflowL: Number(overflowL.toFixed(1)),
    emptyMinutes: Number((emptyS / 60).toFixed(1)),
    warnings,
  }
}

// ---------------------------------------------------------------------------
// 加壓馬達（壓力開關＋流量開關＋壓力桶）啟停循環時間積分
// ---------------------------------------------------------------------------

export interface BoosterInput {
  /** 低於此壓力啟動（木川 KQ200N 1/4HP 約 1.4 kgf/cm²） */
  cutInKgf: number
  /** 高於此壓力且流量小於流量開關門檻時停止（約 2.4 kgf/cm²） */
  cutOutKgf: number
  /** 壓力桶容積（KQ200N 為 0.6 L） */
  tankVolumeL: number
  /** 壓力桶預壓（KQ200N 為 1.1 kgf/cm²；失壓時趨近 0） */
  preChargeKgf: number
  shutoffHeadM: number
  maxFlowLpm: number
  /** 流量開關門檻（KQ200N 為 3 L/min），用水大於此值時馬達持續運轉 */
  flowSwitchLpm: number
  /** 正常用水量 */
  demandLpm: number
  /** 管路滲漏或逆止閥回流 */
  leakLpm: number
  durationS: number
  dtS?: number
}

export interface BoosterResult {
  starts: number
  startsPerHour: number
  runSeconds: number
  minPressureKgf: number
  maxPressureKgf: number
  warnings: string[]
}

const ATM_KGF = 1.033
/** 壓力桶無水時，管路彈性容積（L per kgf/cm²） */
const PIPE_COMPLIANCE_L_PER_KGF = 0.02

function boosterPressure(waterL: number, input: BoosterInput): number {
  if (waterL <= 0) return Math.max(0, input.preChargeKgf + waterL / PIPE_COMPLIANCE_L_PER_KGF)
  const p0abs = input.preChargeKgf + ATM_KGF
  const gas = Math.max(input.tankVolumeL - waterL, input.tankVolumeL * 0.02)
  return (p0abs * input.tankVolumeL) / gas - ATM_KGF
}

export function simulateBoosterPump(input: BoosterInput): BoosterResult {
  const dt = input.dtS ?? 0.1
  const steps = Math.round(input.durationS / dt)
  let water = 0
  // 由停機壓力開始：反推壓力桶儲水量
  const p0abs = input.preChargeKgf + ATM_KGF
  const cutOutAbs = input.cutOutKgf + ATM_KGF
  water = input.tankVolumeL * Math.max(0, 1 - p0abs / cutOutAbs)
  if (water === 0) water = (input.cutOutKgf - input.preChargeKgf) * PIPE_COMPLIANCE_L_PER_KGF
  let on = false
  let starts = 0
  let runS = 0
  let minP = Infinity
  let maxP = -Infinity

  for (let i = 0; i < steps; i++) {
    const p = boosterPressure(water, input)
    minP = Math.min(minP, p)
    maxP = Math.max(maxP, p)
    const outflow = p > 0 ? input.demandLpm + input.leakLpm : 0
    if (!on && p < input.cutInKgf) {
      on = true
      starts++
    } else if (on && p >= input.cutOutKgf && outflow < input.flowSwitchLpm) {
      on = false
    }
    const headNeed = p / KGF_PER_M
    const pumpQ = on ? input.maxFlowLpm * Math.sqrt(Math.max(0, 1 - headNeed / input.shutoffHeadM)) : 0
    if (on) runS += dt
    water += ((pumpQ - outflow) * dt) / 60
  }

  const hours = input.durationS / 3600
  const startsPerHour = Number((starts / hours).toFixed(1))
  const warnings: string[] = []
  if (startsPerHour > 30) {
    warnings.push(`⚠️ 加壓馬達每小時啟動 ${startsPerHour} 次（建議 < 20 次）：請檢查管路滲漏、逆止閥回流或壓力桶預壓不足。`)
  }
  return {
    starts,
    startsPerHour,
    runSeconds: Number(runS.toFixed(1)),
    minPressureKgf: Number(minP.toFixed(2)),
    maxPressureKgf: Number(maxP.toFixed(2)),
    warnings,
  }
}

/** 木川 KQ200N（60Hz）教學參數：最高揚程 24 m、最大流量 55 L/min、啟動 1.4／停止 2.4 kgf/cm²、壓力桶 0.6 L 預壓 1.1 kgf/cm² */
export const KIKAWA_KQ200N_PARAMS = {
  cutInKgf: 1.4,
  cutOutKgf: 2.4,
  tankVolumeL: 0.6,
  preChargeKgf: 1.1,
  shutoffHeadM: 24,
  maxFlowLpm: 55,
  flowSwitchLpm: 3,
} as const

/** 木川 KP320NT（60Hz）教學參數：最高揚程 36 m、最大流量 54 L/min */
export const KIKAWA_KP320NT_PARAMS = { shutoffHeadM: 36, maxFlowLpm: 54 } as const

/**
 * 教學預設：四層樓透天厝冷水網路（屋頂水塔重力供水，可選擇啟用 4F 加壓馬達）。
 * 樓高 3.3 m；水塔底部高程 14.2 m；4F 蓮蓬頭出水口高程 11.7 m（靜水頭僅約 3–4 m）。
 */
export function createTownhouseWaterNetwork(options: { boosterRunning?: boolean; tankLevelM?: number } = {}): WaterNetwork {
  const floorZ = [0, 3.3, 6.6, 9.9]
  const junctions: Junction[] = [
    { id: 'tank_out', elevationM: 14.2, labelZh: '水塔出水口' },
    { id: 'roof_header', elevationM: 13.4, labelZh: '屋頂總管' },
    { id: 'booster_out', elevationM: 13.4, labelZh: '加壓馬達出口' },
    ...floorZ.map((z, i) => ({ id: `f${i + 1}`, elevationM: z + 0.6, labelZh: `${i + 1}F 分歧點` })),
  ]
  const pipes: Pipe[] = [
    { id: 'p_tank', from: 'tank_out', to: 'roof_header', lengthM: 2, diameterMm: 25, labelZh: '水塔出水管 1"' },
    { id: 'p_booster', from: 'roof_header', to: 'booster_out', lengthM: 1, diameterMm: 20, labelZh: '加壓馬達管段 3/4"' },
    { id: 'p_riser4', from: 'booster_out', to: 'f4', lengthM: 4, diameterMm: 20, labelZh: '4F 立管' },
    { id: 'p_riser3', from: 'f4', to: 'f3', lengthM: 3.3, diameterMm: 20, labelZh: '3F 立管' },
    { id: 'p_riser2', from: 'f3', to: 'f2', lengthM: 3.3, diameterMm: 20, labelZh: '2F 立管' },
    { id: 'p_riser1', from: 'f2', to: 'f1', lengthM: 3.3, diameterMm: 20, labelZh: '1F 立管' },
  ]
  const fixtures: Fixture[] = [
    { id: 'shower_4f', nodeId: 'f4', labelZh: '4F 蓮蓬頭', elevationM: 9.9 + 1.8, kLpmPerSqrtM: 3.2, open: true, minPressureKgf: 0.7 },
    { id: 'faucet_3f', nodeId: 'f3', labelZh: '3F 洗手台龍頭', elevationM: 6.6 + 0.9, kLpmPerSqrtM: 2.2, open: false, minPressureKgf: 0.5 },
    { id: 'faucet_2f', nodeId: 'f2', labelZh: '2F 洗手台龍頭', elevationM: 3.3 + 0.9, kLpmPerSqrtM: 2.2, open: false, minPressureKgf: 0.5 },
    { id: 'kitchen_1f', nodeId: 'f1', labelZh: '1F 廚房龍頭', elevationM: 0.9, kLpmPerSqrtM: 2.5, open: false, minPressureKgf: 0.5 },
  ]
  return {
    junctions,
    tank: { id: 'roof_tank', nodeId: 'tank_out', bottomElevationM: 14.2, levelM: options.tankLevelM ?? 0.9, capacityL: 1000, areaM2: 1.0 },
    pipes,
    valves: [{ id: 'v_tank_out', pipeId: 'p_tank', kind: 'ball', opening: 1 }],
    pumps: [{ id: 'booster', pipeId: 'p_booster', running: options.boosterRunning ?? false, ...pick(KIKAWA_KQ200N_PARAMS) }],
    fixtures,
    leaks: [],
    sensors: [
      { id: 'gauge_4f', nodeId: 'f4', labelZh: '4F 水壓表' },
      { id: 'gauge_1f', nodeId: 'f1', labelZh: '1F 水壓表' },
    ],
  }
}

function pick(p: typeof KIKAWA_KQ200N_PARAMS) {
  return { shutoffHeadM: p.shutoffHeadM, maxFlowLpm: p.maxFlowLpm }
}
