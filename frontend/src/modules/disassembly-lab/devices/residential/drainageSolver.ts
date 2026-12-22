/**
 * Drainage Teaching Simulator（排水教學模擬器）
 * -----------------------------------------------------------------------------
 * 教學用簡化模型：
 * 1. 橫支管坡度建議：管徑 ≤ 75 mm 至少 1/50，管徑 ≥ 100 mm 至少 1/100（常見施工慣例）。
 * 2. 橫支管滿管排水能力採曼寧公式 Q = (1/n)·A·R^(2/3)·S^(1/2)，PVC n = 0.009；堵塞以有效截面縮小計。
 * 3. 立管排水時的管內壓力擾動 ΔP（mmH₂O）≈ C·Q²·(100/D)⁴ / 通氣係數，
 *    C = 4 mm/(L/s)²；通氣正常 = 1、部分阻塞 = 0.35、完全阻塞 = 0.1（數值為教學示意）。
 * 4. 負壓 ΔP ≥ 水封深度 → 誘導虹吸破封；否則水封因振盪損失約 25%·ΔP。
 *    正壓 ΔP ≥ 水封深度 → 下游回壓噴出（臭氣與水沫自存水彎冒出）。
 * 5. 水封低於安全深度、接頭漏氣或清潔口未封閉，即形成臭氣路徑。
 * 不模擬兩相流與實際瞬態壓力波；僅供虛擬教學。
 */

export type VentStatus = 'open' | 'partial' | 'blocked'
export type ArrowKind = 'water' | 'air' | 'odor' | 'clog' | 'seal'

export interface DrainFixture {
  id: string
  labelZh: string
  /** 排水峰值流量（L/s） */
  dischargeLps: number
  /** 是否正在排水 */
  discharging: boolean
  trapSealMm: number
  minSafeSealMm: number
  branchDiameterMm: number
  /** 橫支管坡度（例如 0.02 = 1/50） */
  branchSlope: number
  /** 1 = 暢通；0.4 = 有效截面剩 40% */
  branchClearFactor: number
  /** 位於立管負壓區（上游樓層）或正壓區（底部轉彎處） */
  stackZone: 'negative' | 'positive'
}

export interface DrainageInput {
  stackDiameterMm: number
  ventStatus: VentStatus
  fixtures: DrainFixture[]
  /** 接頭漏氣（膠合不良、裂管） */
  leakingJointIds?: string[]
  /** 清潔口蓋未鎖緊或遺失 */
  cleanoutOpen?: boolean
}

export interface DrainFixtureResult {
  id: string
  labelZh: string
  slopeOk: boolean
  capacityLps: number
  backsUp: boolean
  sealAfterMm: number
  sealBroken: boolean
  blowback: boolean
  odorPath: boolean
}

export interface FlowArrow {
  at: string
  kind: ArrowKind
  noteZh: string
}

export interface DrainageResult {
  stackFlowLps: number
  stackPressureMm: number
  fixtures: DrainFixtureResult[]
  arrows: FlowArrow[]
  odorDetected: boolean
  warnings: string[]
  assumptionsNote: string
}

const MANNING_N_PVC = 0.009
const PRESSURE_C = 4
const VENT_FACTOR: Record<VentStatus, number> = { open: 1, partial: 0.35, blocked: 0.1 }
const ASSUMPTIONS =
  '教學簡化模型：曼寧公式（PVC n=0.009）估算橫支管滿管能力；立管壓力擾動 ΔP≈4·Q²·(100/D)⁴/通氣係數（mmH₂O）；負壓 ≥ 水封即破封。數值為示意，不可作為排水設計依據。'

export function minimumSlope(diameterMm: number): number {
  return diameterMm >= 100 ? 1 / 100 : 1 / 50
}

/** 曼寧公式滿管排水能力（L/s） */
export function manningFullCapacityLps(diameterMm: number, slope: number, clearFactor = 1): number {
  if (slope <= 0) return 0
  const d = (diameterMm / 1000) * Math.sqrt(Math.max(clearFactor, 0))
  if (d <= 0) return 0
  const area = (Math.PI * d * d) / 4
  const hydraulicRadius = d / 4
  const q = (1 / MANNING_N_PVC) * area * Math.pow(hydraulicRadius, 2 / 3) * Math.sqrt(slope)
  return Number((q * 1000).toFixed(3))
}

export function stackPressureMm(stackFlowLps: number, stackDiameterMm: number, vent: VentStatus): number {
  return Number(((PRESSURE_C * stackFlowLps * stackFlowLps * Math.pow(100 / stackDiameterMm, 4)) / VENT_FACTOR[vent]).toFixed(1))
}

export function simulateDrainage(input: DrainageInput): DrainageResult {
  const warnings: string[] = []
  const arrows: FlowArrow[] = []
  const stackFlow = input.fixtures.filter((f) => f.discharging).reduce((s, f) => s + f.dischargeLps, 0)
  const dp = stackPressureMm(stackFlow, input.stackDiameterMm, input.ventStatus)

  if (input.ventStatus !== 'open') {
    warnings.push(`🌬️ 通氣管${input.ventStatus === 'blocked' ? '完全阻塞' : '部分阻塞'}：立管排水時壓力擾動放大為 ${dp} mmH₂O，容易抽乾或衝破其他器具水封。`)
    arrows.push({ at: 'vent', kind: 'clog', noteZh: '通氣管阻塞，空氣無法補入' })
  } else if (stackFlow > 0) {
    arrows.push({ at: 'vent', kind: 'air', noteZh: '通氣管補氣，平衡立管壓力' })
  }

  const fixtures: DrainFixtureResult[] = input.fixtures.map((f) => {
    const slopeOk = f.branchSlope >= minimumSlope(f.branchDiameterMm) - 1e-9
    const capacity = manningFullCapacityLps(f.branchDiameterMm, f.branchSlope, f.branchClearFactor)
    const backsUp = f.discharging && f.dischargeLps > capacity
    if (!slopeOk) warnings.push(`📐 ${f.labelZh} 橫支管坡度 1/${Math.round(1 / Math.max(f.branchSlope, 1e-6))} 小於建議 1/${Math.round(1 / minimumSlope(f.branchDiameterMm))}，易沉積堵塞。`)
    if (backsUp) {
      warnings.push(`🚧 ${f.labelZh} 排水 ${f.dischargeLps} L/s 超過支管能力 ${capacity} L/s：排水回堵、積水。`)
      arrows.push({ at: f.id, kind: 'clog', noteZh: '支管堵塞回堵' })
    } else if (f.discharging) {
      arrows.push({ at: f.id, kind: 'water', noteZh: '正常重力排水' })
    }

    let seal = f.trapSealMm
    let sealBroken = false
    let blowback = false
    // 自身排水時水封會自我補充，不受立管擾動影響
    if (!f.discharging && dp > 0) {
      if (f.stackZone === 'negative') {
        if (dp >= seal) {
          seal = Math.min(seal, 10)
          sealBroken = true
        } else {
          seal = seal - 0.25 * dp
        }
      } else if (dp >= seal) {
        blowback = true
        seal = Math.max(0, seal * 0.5)
      }
    }
    seal = Number(Math.max(0, seal).toFixed(1))
    const odorPath = sealBroken || blowback || seal < f.minSafeSealMm
    if (sealBroken) warnings.push(`💨 ${f.labelZh} 水封被誘導虹吸抽乾（剩 ${seal} mm），臭氣回流！`)
    if (blowback) warnings.push(`⛲ ${f.labelZh} 遭立管正壓衝破水封，水沫與臭氣自排水口噴出！`)
    if (!sealBroken && !blowback && seal < f.minSafeSealMm) warnings.push(`👃 ${f.labelZh} 水封僅 ${seal} mm，低於安全值 ${f.minSafeSealMm} mm。`)
    arrows.push({ at: f.id, kind: odorPath ? 'odor' : 'seal', noteZh: odorPath ? '臭氣穿過存水彎' : `水封 ${seal} mm 阻隔臭氣` })

    return { id: f.id, labelZh: f.labelZh, slopeOk, capacityLps: capacity, backsUp, sealAfterMm: seal, sealBroken, blowback, odorPath }
  })

  for (const j of input.leakingJointIds ?? []) {
    warnings.push(`🧪 接頭 ${j} 漏氣漏水：臭氣直接進入室內或天花板。`)
    arrows.push({ at: j, kind: 'odor', noteZh: '接頭漏氣' })
  }
  if (input.cleanoutOpen) {
    warnings.push('🔓 清潔口蓋未鎖緊：立管臭氣直接由清潔口逸出（不經任何水封）。')
    arrows.push({ at: 'cleanout', kind: 'odor', noteZh: '清潔口未封閉' })
  }

  const odorDetected = fixtures.some((f) => f.odorPath) || (input.leakingJointIds?.length ?? 0) > 0 || !!input.cleanoutOpen

  return {
    stackFlowLps: Number(stackFlow.toFixed(2)),
    stackPressureMm: dp,
    fixtures,
    arrows,
    odorDetected,
    warnings,
    assumptionsNote: ASSUMPTIONS,
  }
}

/** 教學預設：2F 浴室（馬桶沖水、洗手台、淋浴地排）接 Ø100 污水立管＋Ø50 伸頂通氣管 */
export function createBathroomDrainage(ventStatus: VentStatus = 'open'): DrainageInput {
  return {
    stackDiameterMm: 100,
    ventStatus,
    fixtures: [
      { id: 'toilet', labelZh: '馬桶', dischargeLps: 2.0, discharging: true, trapSealMm: 55, minSafeSealMm: 30, branchDiameterMm: 100, branchSlope: 1 / 50, branchClearFactor: 1, stackZone: 'negative' },
      { id: 'basin', labelZh: '洗手台存水彎', dischargeLps: 0.5, discharging: false, trapSealMm: 50, minSafeSealMm: 30, branchDiameterMm: 50, branchSlope: 1 / 50, branchClearFactor: 1, stackZone: 'negative' },
      { id: 'floor', labelZh: '淋浴深水封地排', dischargeLps: 0.6, discharging: false, trapSealMm: 45, minSafeSealMm: 25, branchDiameterMm: 50, branchSlope: 1 / 50, branchClearFactor: 1, stackZone: 'negative' },
      { id: 'floor_1f', labelZh: '1F 底層地排（立管底部正壓區）', dischargeLps: 0.6, discharging: false, trapSealMm: 45, minSafeSealMm: 25, branchDiameterMm: 50, branchSlope: 1 / 50, branchClearFactor: 1, stackZone: 'positive' },
    ],
  }
}
