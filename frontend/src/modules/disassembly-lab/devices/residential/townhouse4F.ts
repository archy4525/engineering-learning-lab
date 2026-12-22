/**
 * 四層樓透天住宅模擬（台灣通用教學透天厝，可自訂 3–5 層）
 * -----------------------------------------------------------------------------
 * 純資料與計算模組：樓層／房間配置、設備位置、五大管線網路（電力、冷水、熱水、排水、通氣）、
 * 12 種顯示模式，以及整合三大求解器的全屋狀態計算。3D 呈現於 `TownhouseScene.tsx`。
 * 尺寸單位為公尺：基地寬 5 m（x：-2.5～2.5）、深 12 m（z：-6～6）、樓高 3.3 m。
 */
import { createDefaultTaiwanPanel, solveBreakerPanel, type PanelResult } from './breakerPanelSolver'
import { createBathroomDrainage, simulateDrainage, type DrainageResult } from './drainageSolver'
import { RESIDENTIAL_MISSION_CATALOG } from './residentialMissions'
import {
  KIKAWA_KQ200N_PARAMS,
  simulateBoosterPump,
  simulateRooftopTank,
  solveWaterNetwork,
  type BoosterResult,
  type Fixture,
  type Junction,
  type Pipe,
  type RooftopTankResult,
  type WaterNetwork,
  type WaterNetworkResult,
} from './waterSupplySolver'

export const FLOOR_HEIGHT_M = 3.3
export const MIN_FLOORS = 3
export const MAX_FLOORS = 5

export type DisplayMode =
  | 'normal'
  | 'transparent_walls'
  | 'exploded_floors'
  | 'section'
  | 'electrical'
  | 'cold_water'
  | 'hot_water'
  | 'drainage'
  | 'vent'
  | 'all_equipment'
  | 'connections'
  | 'diagnosis'

export const DISPLAY_MODES: { id: DisplayMode; labelZh: string; descriptionZh: string }[] = [
  { id: 'normal', labelZh: '正常外觀', descriptionZh: '實體牆面，只看到建築外觀與屋頂設備。' },
  { id: 'transparent_walls', labelZh: '透明牆', descriptionZh: '牆面半透明，可看到室內設備與全部管線。' },
  { id: 'exploded_floors', labelZh: '樓層分離', descriptionZh: '各樓層上下拉開，逐層觀察配置。' },
  { id: 'section', labelZh: '建築剖面', descriptionZh: '沿長邊剖開，看到立管、樓板與設備高度關係。' },
  { id: 'electrical', labelZh: '僅電力', descriptionZh: '只顯示配電箱分路與電線（停電分路以灰色表示）。' },
  { id: 'cold_water', labelZh: '僅冷水', descriptionZh: '只顯示水表、抽水、水塔、加壓與冷水給水管。' },
  { id: 'hot_water', labelZh: '僅熱水', descriptionZh: '只顯示電熱水器與熱水管。' },
  { id: 'drainage', labelZh: '僅排水', descriptionZh: '只顯示污水立管、雜排水支管與排出管。' },
  { id: 'vent', labelZh: '僅通氣', descriptionZh: '只顯示伸頂通氣管與通氣帽。' },
  { id: 'all_equipment', labelZh: '全設備', descriptionZh: '突顯所有可進入 3D 拆解的設備標記。' },
  { id: 'connections', labelZh: '連接關係', descriptionZh: '顯示全部管線並以設備連線呈現上下游關係。' },
  { id: 'diagnosis', labelZh: '故障診斷', descriptionZh: '以紅色標示故障設備、停電迴路、水壓不足與臭氣路徑。' },
]

export type NetworkSystem = 'electrical' | 'cold' | 'hot' | 'drain' | 'vent'

export const SYSTEM_COLORS: Record<NetworkSystem, string> = {
  electrical: '#f59e0b',
  cold: '#3b82f6',
  hot: '#ef4444',
  drain: '#78716c',
  vent: '#a3e635',
}

export interface HouseRoom {
  id: string
  labelZh: string
  /** 中心點 x、z 與寬 w（x 向）、深 d（z 向） */
  x: number
  z: number
  w: number
  d: number
}

export interface HouseFloor {
  level: number
  labelZh: string
  elevationM: number
  rooms: HouseRoom[]
}

export interface HouseEquipment {
  id: string
  labelZh: string
  /** 0 = 屋頂層以外的地面，1..N 樓層，N+1 = 屋頂 */
  floor: number
  position: [number, number, number]
  system: NetworkSystem | 'mixed'
  /** 可進入 3D 拆解的設備 id */
  deviceId?: string
  /** 配電箱分路（電力設備） */
  panelBranchId?: string
}

export interface HouseSegment {
  id: string
  system: NetworkSystem
  labelZh: string
  floor: number
  points: [number, number, number][]
  panelBranchId?: string
}

export interface TownhouseLayout {
  floorsCount: number
  floors: HouseFloor[]
  equipment: HouseEquipment[]
  segments: HouseSegment[]
  roofElevationM: number
}

const z = (level: number) => (level - 1) * FLOOR_HEIGHT_M

function roomsFor(level: number, top: number): HouseRoom[] {
  const stair: HouseRoom = { id: `r${level}_stair`, labelZh: '樓梯', x: -1.75, z: 3, w: 1.5, d: 6 }
  const bath: HouseRoom = { id: `r${level}_bath`, labelZh: '浴室', x: 1.25, z: 4.75, w: 2.5, d: 2.5 }
  if (level === 1) {
    return [
      { id: 'r1_living', labelZh: '客廳', x: 0, z: -3, w: 5, d: 6 },
      { id: 'r1_kitchen', labelZh: '廚房', x: 0.75, z: 1.75, w: 3.5, d: 3.5 },
      bath,
      stair,
    ]
  }
  if (level === top) {
    return [
      { id: `r${level}_balcony`, labelZh: '前陽台', x: 0, z: -4.5, w: 5, d: 3 },
      { id: `r${level}_laundry`, labelZh: '洗衣區', x: 0.75, z: 0, w: 3.5, d: 6 },
      bath,
      stair,
    ]
  }
  return [
    { id: `r${level}_room_front`, labelZh: '前房間', x: 0, z: -3, w: 5, d: 6 },
    { id: `r${level}_room_back`, labelZh: '後房間', x: 0.75, z: 1.75, w: 3.5, d: 3.5 },
    bath,
    stair,
  ]
}

export function buildTownhouse(floorsCount = 4): TownhouseLayout {
  const n = Math.min(MAX_FLOORS, Math.max(MIN_FLOORS, Math.round(floorsCount)))
  const roofZ = n * FLOOR_HEIGHT_M
  const floors: HouseFloor[] = Array.from({ length: n }, (_, i) => ({
    level: i + 1,
    labelZh: `${i + 1}F`,
    elevationM: z(i + 1),
    rooms: roomsFor(i + 1, n),
  }))

  const equipment: HouseEquipment[] = [
    { id: 'eq_water_meter', labelZh: '自來水表', floor: 0, position: [-2.0, 0.3, -6.3], system: 'cold', deviceId: 'res_water_supply_roof' },
    { id: 'eq_cistern', labelZh: '地下蓄水池', floor: 0, position: [-1.5, -0.6, 5.0], system: 'cold' },
    { id: 'eq_panel', labelZh: '住宅配電箱', floor: 1, position: [-2.4, 1.5, -1.0], system: 'electrical', deviceId: 'res_breaker_panel' },
    { id: 'eq_stair_switch', labelZh: '樓梯雙切開關', floor: 1, position: [-2.4, 1.2, 0.4], system: 'electrical', deviceId: 'res_wall_switch', panelBranchId: 'light' },
    { id: 'eq_1f_kitchen', labelZh: '1F 廚房龍頭', floor: 1, position: [1.8, 0.9, 1.5], system: 'mixed', deviceId: 'res_faucet_lf6188' },
    { id: 'eq_1f_kitchen_outlet', labelZh: '1F 廚房專用插座', floor: 1, position: [2.45, 1.1, 0.8], system: 'electrical', deviceId: 'res_wall_outlet', panelBranchId: 'kitchen' },
    { id: 'eq_drain_stack', labelZh: '污水立管與清潔口', floor: 1, position: [2.3, 1.0, 5.8], system: 'drain', deviceId: 'res_drainage_vent' },
    { id: 'eq_cold_riser', labelZh: '冷水給水立管', floor: 2, position: [2.0, z(2) + 1.5, 4.4], system: 'cold', deviceId: 'res_water_supply_roof' },
    { id: 'eq_top_heater', labelZh: `${n}F 電熱水器`, floor: n, position: [2.0, z(n) + 1.6, 1.0], system: 'hot', panelBranchId: 'heater' },
    { id: 'eq_top_washer', labelZh: `${n}F 洗衣機`, floor: n, position: [0.5, z(n) + 0.5, 0.5], system: 'mixed', panelBranchId: 'outlet' },
    { id: 'eq_roof_tank', labelZh: '屋頂水塔', floor: n + 1, position: [-1.0, roofZ + 1.3, 3.0], system: 'cold', deviceId: 'res_water_supply_roof' },
    { id: 'eq_roof_booster', labelZh: '加壓馬達', floor: n + 1, position: [0.8, roofZ + 0.3, 3.0], system: 'cold', deviceId: 'res_water_supply_roof', panelBranchId: 'pump' },
    { id: 'eq_roof_lift_pump', labelZh: '抽水馬達（地下→水塔）', floor: 0, position: [-2.0, 0.3, 5.5], system: 'cold', deviceId: 'res_water_supply_roof', panelBranchId: 'pump' },
    { id: 'eq_vent_cap', labelZh: '通氣帽', floor: n + 1, position: [2.3, roofZ + 0.9, 5.8], system: 'vent', deviceId: 'res_drainage_vent' },
  ]

  for (let lv = 1; lv <= n; lv++) {
    const base = z(lv)
    const tag = `${lv}f`
    equipment.push(
      { id: `eq_${tag}_light`, labelZh: `${lv}F 照明燈`, floor: lv, position: [0, base + 3.0, -3], system: 'electrical', deviceId: 'res_led_bulb_e27', panelBranchId: 'light' },
      { id: `eq_${tag}_switch`, labelZh: `${lv}F 電燈開關`, floor: lv, position: [-1.0, base + 1.2, -0.05], system: 'electrical', deviceId: 'res_wall_switch', panelBranchId: 'light' },
      { id: `eq_${tag}_outlet`, labelZh: `${lv}F 插座`, floor: lv, position: [2.45, base + 0.3, -3], system: 'electrical', deviceId: 'res_wall_outlet', panelBranchId: 'outlet' },
      { id: `eq_${tag}_bath_outlet`, labelZh: `${lv}F 浴室插座（ELCB）`, floor: lv, position: [0.05, base + 1.2, 4.2], system: 'electrical', deviceId: 'res_wall_outlet', panelBranchId: 'bath' },
      { id: `eq_${tag}_basin`, labelZh: `${lv}F 洗手台`, floor: lv, position: [0.6, base + 0.85, 4.0], system: 'mixed', deviceId: 'res_washbasin_trap' },
      { id: `eq_${tag}_floor_drain`, labelZh: `${lv}F 浴室地排`, floor: lv, position: [1.4, base + 0.03, 5.0], system: 'drain', deviceId: 'res_washbasin_trap' },
      { id: `eq_${tag}_toilet`, labelZh: `${lv}F 馬桶`, floor: lv, position: [1.9, base + 0.4, 5.4], system: 'mixed', deviceId: 'res_toilet_unit' },
      { id: `eq_${tag}_shower`, labelZh: `${lv}F 蓮蓬頭`, floor: lv, position: [0.4, base + 1.8, 5.6], system: 'mixed' },
    )
    if (lv >= 2) {
      equipment.push({ id: `eq_${tag}_ac`, labelZh: `${lv}F 冷氣`, floor: lv, position: [-0.5, base + 2.5, -5.9], system: 'electrical', panelBranchId: 'ac' })
    }
  }

  const segments: HouseSegment[] = []
  const seg = (s: HouseSegment) => segments.push(s)

  // 電力：配電箱 → 各分路（沿樓梯側電管上樓）
  seg({ id: 'el_feeder', system: 'electrical', labelZh: '台電進線 → 配電箱', floor: 1, points: [[-2.4, 0.2, -6], [-2.4, 1.5, -6], [-2.4, 1.5, -1.0]] })
  seg({ id: 'el_pump', system: 'electrical', labelZh: '抽水／加壓馬達迴路', floor: n + 1, panelBranchId: 'pump', points: [[-2.4, 1.5, -1.0], [-2.45, 1.5, -0.6], [-2.45, roofZ + 0.3, -0.6], [0.8, roofZ + 0.3, 3.0]] })
  seg({ id: 'el_lift_pump', system: 'electrical', labelZh: '抽水馬達電源', floor: 0, panelBranchId: 'pump', points: [[-2.4, 1.5, -1.0], [-2.4, 0.3, 5.5], [-2.0, 0.3, 5.5]] })
  seg({ id: 'el_kitchen', system: 'electrical', labelZh: '廚房專用迴路', floor: 1, panelBranchId: 'kitchen', points: [[-2.4, 1.5, -1.0], [-2.4, 2.9, -1.0], [2.45, 2.9, 0.8], [2.45, 1.1, 0.8]] })
  seg({ id: 'el_heater', system: 'electrical', labelZh: '電熱水器 220V 迴路', floor: n, panelBranchId: 'heater', points: [[-2.4, 1.5, -1.0], [-2.35, 1.5, -0.4], [-2.35, z(n) + 2.9, -0.4], [2.0, z(n) + 2.9, 1.0], [2.0, z(n) + 1.6, 1.0]] })
  for (let lv = 1; lv <= n; lv++) {
    const base = z(lv)
    const up: [number, number, number] = [-2.4, base + 2.9, -1.0]
    seg({ id: `el_light_${lv}`, system: 'electrical', labelZh: `${lv}F 照明迴路`, floor: lv, panelBranchId: 'light', points: [[-2.4, 1.5, -1.0], up, [-1.0, base + 2.9, -0.05], [-1.0, base + 1.2, -0.05], [-1.0, base + 2.9, -0.05], [0, base + 2.9, -3], [0, base + 3.0, -3]] })
    seg({ id: `el_outlet_${lv}`, system: 'electrical', labelZh: `${lv}F 插座迴路`, floor: lv, panelBranchId: 'outlet', points: [[-2.4, 1.5, -1.0], [-2.4, base + 0.3, -1.2], [2.45, base + 0.3, -1.2], [2.45, base + 0.3, -3]] })
    seg({ id: `el_bath_${lv}`, system: 'electrical', labelZh: `${lv}F 浴室插座迴路（ELCB）`, floor: lv, panelBranchId: 'bath', points: [[-2.4, 1.5, -1.0], [-2.4, base + 2.8, 4.2], [0.05, base + 2.8, 4.2], [0.05, base + 1.2, 4.2]] })
    if (lv >= 2) seg({ id: `el_ac_${lv}`, system: 'electrical', labelZh: `${lv}F 冷氣 220V`, floor: lv, panelBranchId: 'ac', points: [[-2.4, 1.5, -1.0], [-2.4, base + 2.5, -5.9], [-0.5, base + 2.5, -5.9]] })
  }

  // 冷水：水表 → 地下蓄水池 → 抽水馬達 → 揚水管 → 水塔 → 加壓 → 冷水立管 → 各樓層
  seg({ id: 'cw_meter', system: 'cold', labelZh: '自來水表 → 地下蓄水池', floor: 0, points: [[-2.0, 0.3, -6.3], [-2.0, -0.4, -6.3], [-2.0, -0.4, 5.0], [-1.5, -0.4, 5.0]] })
  seg({ id: 'cw_lift', system: 'cold', labelZh: '揚水管（抽水馬達 → 水塔）', floor: n + 1, points: [[-2.0, 0.3, 5.5], [-2.2, 0.3, 5.8], [-2.2, roofZ + 2.4, 5.8], [-1.0, roofZ + 2.4, 3.0]] })
  seg({ id: 'cw_tank_out', system: 'cold', labelZh: '水塔出水 → 加壓馬達', floor: n + 1, points: [[-1.0, roofZ + 0.3, 3.0], [0.8, roofZ + 0.3, 3.0]] })
  seg({ id: 'cw_riser', system: 'cold', labelZh: '冷水給水立管', floor: 2, points: [[0.8, roofZ + 0.3, 3.0], [2.0, roofZ + 0.3, 4.4], [2.0, 0.5, 4.4]] })
  seg({ id: 'cw_kitchen', system: 'cold', labelZh: '1F 廚房冷水', floor: 1, points: [[2.0, 0.5, 4.4], [2.0, 0.5, 1.5], [1.8, 0.9, 1.5]] })
  for (let lv = 1; lv <= n; lv++) {
    const base = z(lv)
    seg({ id: `cw_bath_${lv}`, system: 'cold', labelZh: `${lv}F 浴室冷水`, floor: lv, points: [[2.0, base + 0.5, 4.4], [0.6, base + 0.5, 4.4], [0.6, base + 0.85, 4.0], [0.6, base + 0.5, 4.4], [0.6, base + 0.5, 5.6], [0.4, base + 1.8, 5.6], [0.6, base + 0.5, 5.6], [1.9, base + 0.3, 5.6]] })
  }

  // 熱水：頂樓電熱水器 → 熱水立管 → 各樓層洗手台與蓮蓬頭
  seg({ id: 'hw_riser', system: 'hot', labelZh: '熱水立管', floor: n, points: [[2.0, z(n) + 1.6, 1.0], [1.7, z(n) + 0.6, 4.6], [1.7, 0.6, 4.6]] })
  for (let lv = 1; lv <= n; lv++) {
    const base = z(lv)
    seg({ id: `hw_bath_${lv}`, system: 'hot', labelZh: `${lv}F 浴室熱水`, floor: lv, points: [[1.7, base + 0.6, 4.6], [0.7, base + 0.6, 4.6], [0.7, base + 0.85, 4.0], [0.7, base + 0.6, 4.6], [0.5, base + 0.6, 5.7], [0.4, base + 1.8, 5.6]] })
  }

  // 排水：各樓層支管 → 污水立管 → 排出管；通氣：立管頂 → 通氣帽
  seg({ id: 'dr_stack', system: 'drain', labelZh: 'Ø100 污水立管', floor: 1, points: [[2.3, roofZ, 5.8], [2.3, -0.5, 5.8]] })
  seg({ id: 'dr_sewer', system: 'drain', labelZh: '排出管（至化糞池／污水下水道）', floor: 0, points: [[2.3, -0.5, 5.8], [2.3, -0.6, 7.0]] })
  for (let lv = 1; lv <= n; lv++) {
    const base = z(lv)
    seg({ id: `dr_branch_${lv}`, system: 'drain', labelZh: `${lv}F 浴室排水支管`, floor: lv, points: [[0.6, base + 0.4, 4.0], [0.6, base - 0.15, 4.0], [1.4, base - 0.18, 5.0], [1.9, base - 0.2, 5.4], [2.3, base - 0.25, 5.8]] })
  }
  seg({ id: 'vt_stack', system: 'vent', labelZh: '伸頂通氣管', floor: n + 1, points: [[2.3, roofZ, 5.8], [2.3, roofZ + 0.9, 5.8]] })

  return { floorsCount: n, floors, equipment, segments, roofElevationM: roofZ }
}

export interface LayerVisibility {
  walls: 'solid' | 'transparent' | 'hidden'
  explodeGapM: number
  section: boolean
  systems: NetworkSystem[]
  showEquipment: boolean
  emphasizeEquipment: boolean
  showConnections: boolean
  highlightFaults: boolean
}

const ALL_SYSTEMS: NetworkSystem[] = ['electrical', 'cold', 'hot', 'drain', 'vent']

export function layerVisibility(mode: DisplayMode): LayerVisibility {
  const base: LayerVisibility = { walls: 'transparent', explodeGapM: 0, section: false, systems: ALL_SYSTEMS, showEquipment: true, emphasizeEquipment: false, showConnections: false, highlightFaults: false }
  switch (mode) {
    case 'normal':
      return { ...base, walls: 'solid', systems: [], showEquipment: false }
    case 'transparent_walls':
      return base
    case 'exploded_floors':
      return { ...base, explodeGapM: 2.2 }
    case 'section':
      return { ...base, walls: 'solid', section: true }
    case 'electrical':
      return { ...base, walls: 'hidden', systems: ['electrical'] }
    case 'cold_water':
      return { ...base, walls: 'hidden', systems: ['cold'] }
    case 'hot_water':
      return { ...base, walls: 'hidden', systems: ['hot'] }
    case 'drainage':
      return { ...base, walls: 'hidden', systems: ['drain'] }
    case 'vent':
      return { ...base, walls: 'hidden', systems: ['vent', 'drain'] }
    case 'all_equipment':
      return { ...base, walls: 'hidden', systems: [], emphasizeEquipment: true }
    case 'connections':
      return { ...base, walls: 'hidden', showConnections: true }
    case 'diagnosis':
      return { ...base, walls: 'hidden', highlightFaults: true }
  }
}

/** 設備是否屬於某系統（mixed 設備同時屬於冷水、熱水與排水） */
export function equipmentInSystems(eq: HouseEquipment, systems: NetworkSystem[]): boolean {
  if (eq.system === 'mixed') return systems.some((s) => s === 'cold' || s === 'hot' || s === 'drain')
  return systems.includes(eq.system)
}

// ---------------------------------------------------------------------------
// 全屋狀態：依啟用中的故障任務驅動三大求解器
// ---------------------------------------------------------------------------

export type SegmentStatus = 'ok' | 'dead' | 'weak' | 'leak' | 'odor' | 'clog'

export interface TownhouseStatusInput {
  floorsCount: number
  activeFaultMissionIds: string[]
  boosterEnabled: boolean
  mainBreakerOn: boolean
  /** 各分路開關手動狀態（false = 使用者關閉） */
  branchClosed?: Record<string, boolean>
}

export interface TownhouseStatus {
  faultyEquipmentIds: string[]
  deadEquipmentIds: string[]
  segmentStatus: Record<string, SegmentStatus>
  panel: PanelResult
  water: WaterNetworkResult
  tank: RooftopTankResult
  booster: BoosterResult
  drainage: DrainageResult
  topFloorShowerPressureKgf: number
  messagesZh: string[]
}

/** N 層透天冷水網路（屋頂水塔重力＋加壓馬達） */
export function buildTownhouseWaterNetwork(floorsCount: number, boosterRunning: boolean): WaterNetwork {
  const n = Math.min(MAX_FLOORS, Math.max(MIN_FLOORS, floorsCount))
  const roofZ = n * FLOOR_HEIGHT_M
  const junctions: Junction[] = [
    { id: 'tank_out', elevationM: roofZ + 1.0, labelZh: '水塔出水口' },
    { id: 'roof_header', elevationM: roofZ + 0.2 },
    { id: 'booster_out', elevationM: roofZ + 0.2 },
  ]
  const pipes: Pipe[] = [
    { id: 'p_tank', from: 'tank_out', to: 'roof_header', lengthM: 2, diameterMm: 25 },
    { id: 'p_booster', from: 'roof_header', to: 'booster_out', lengthM: 1, diameterMm: 20 },
  ]
  const fixtures: Fixture[] = []
  let prev = 'booster_out'
  for (let lv = n; lv >= 1; lv--) {
    const id = `f${lv}`
    junctions.push({ id, elevationM: z(lv) + 0.6, labelZh: `${lv}F 分歧點` })
    pipes.push({ id: `p_riser${lv}`, from: prev, to: id, lengthM: lv === n ? 4 : FLOOR_HEIGHT_M, diameterMm: 20 })
    fixtures.push({ id: `shower_${lv}f`, nodeId: id, labelZh: `${lv}F 蓮蓬頭`, elevationM: z(lv) + 1.8, kLpmPerSqrtM: 3.2, open: lv === n, minPressureKgf: 0.7 })
    fixtures.push({ id: `basin_${lv}f`, nodeId: id, labelZh: `${lv}F 洗手台龍頭`, elevationM: z(lv) + 0.9, kLpmPerSqrtM: 2.2, open: false, minPressureKgf: 0.5 })
    prev = id
  }
  return {
    junctions,
    tank: { id: 'roof_tank', nodeId: 'tank_out', bottomElevationM: roofZ + 1.0, levelM: 0.9, capacityL: 1000, areaM2: 1 },
    pipes,
    valves: [{ id: 'v_tank_out', pipeId: 'p_tank', kind: 'ball', opening: 1 }],
    pumps: [{ id: 'booster', pipeId: 'p_booster', running: boosterRunning, shutoffHeadM: KIKAWA_KQ200N_PARAMS.shutoffHeadM, maxFlowLpm: KIKAWA_KQ200N_PARAMS.maxFlowLpm }],
    fixtures,
    leaks: [],
    sensors: [{ id: 'gauge_top', nodeId: `f${n}`, labelZh: `${n}F 水壓` }],
  }
}

const has = (ids: string[], id: string) => ids.includes(id)

export function computeTownhouseStatus(input: TownhouseStatusInput): TownhouseStatus {
  const layout = buildTownhouse(input.floorsCount)
  const n = layout.floorsCount
  const f = input.activeFaultMissionIds
  const messages: string[] = []

  // 電力
  const panelIn = createDefaultTaiwanPanel()
  panelIn.mainClosed = input.mainBreakerOn
  for (const b of panelIn.branches) {
    if (input.branchClosed && input.branchClosed[b.branchId] === false) b.breakerClosed = false
  }
  const br = (id: string) => panelIn.branches.find((b) => b.branchId === id)!
  if (has(f, 'RES-07')) br('kitchen').breakerClosed = false
  if (has(f, 'RES-08')) br('outlet').loads.push({ id: 'heater_dryer', label: '電暖器＋吹風機', ratedVoltageV: 110, ratedPowerW: 2900 })
  if (has(f, 'RES-09')) br('bath').loads[0].leakageCurrentMa = 35
  if (has(f, 'RES-10')) br('outlet').peConnected = false
  const panel = solveBreakerPanel(panelIn)
  const deadBranches = new Set(panel.branches.filter((b) => !b.energized).map((b) => b.branchId))
  if (panel.mainTripped || !input.mainBreakerOn) for (const b of panelIn.branches) deadBranches.add(b.branchId)

  // 給水
  const boosterRunning = input.boosterEnabled && !has(f, 'RES-26') && !deadBranches.has('pump')
  const waterNet = buildTownhouseWaterNetwork(n, boosterRunning)
  if (has(f, 'RES-29')) waterNet.leaks.push({ id: 'leak_2f', nodeId: 'f2', labelZh: '2F 牆內冷水管接頭', kLpmPerSqrtM: 0.15 })
  const tankSim = simulateRooftopTank({
    capacityL: 1000, areaM2: 1, initialLevelM: 0.9, startLevelM: 0.4, stopLevelM: 0.9, overflowLevelM: 0.95,
    liftPumpFlowLpm: 28, demandLpm: 8,
    levelSwitchFault: has(f, 'RES-27') ? 'stuck_on' : deadBranches.has('pump') ? 'stuck_off' : 'none',
    durationMin: 240,
  })
  waterNet.tank!.levelM = tankSim.finalLevelM
  const water = solveWaterNetwork(waterNet)
  const booster = simulateBoosterPump({
    ...KIKAWA_KQ200N_PARAMS,
    preChargeKgf: has(f, 'RES-28') ? 0 : KIKAWA_KQ200N_PARAMS.preChargeKgf,
    demandLpm: 0,
    leakLpm: has(f, 'RES-28') ? 0.6 : has(f, 'RES-29') ? 0.6 : 0,
    durationS: 1800,
  })
  const topShowerHead = water.nodeHeadM[`f${n}`] ?? 0
  const topFloorShowerPressureKgf = Number(Math.max(0, (topShowerHead - (z(n) + 1.8)) * 0.1).toFixed(2))

  // 排水
  const drainIn = createBathroomDrainage(has(f, 'RES-30') ? 'blocked' : 'open')
  if (has(f, 'RES-19')) drainIn.cleanoutOpen = true
  if (has(f, 'RES-20')) drainIn.fixtures.find((x) => x.id === 'floor')!.trapSealMm = 12
  if (has(f, 'RES-18') || has(f, 'RES-16')) {
    const basin = drainIn.fixtures.find((x) => x.id === 'basin')!
    basin.discharging = true
    basin.branchClearFactor = has(f, 'RES-18') ? 0.15 : 0.35
  }
  if (has(f, 'RES-25')) drainIn.fixtures.find((x) => x.id === 'toilet')!.trapSealMm = 18
  const drainage = simulateDrainage(drainIn)

  // 設備故障標記
  const faulty = new Set<string>()
  for (const id of f) {
    const entry = RESIDENTIAL_MISSION_CATALOG.find((e) => e.missionId === id)
    if (!entry) continue
    faulty.add(layout.equipment.some((e) => e.id === entry.houseEquipmentId) ? entry.houseEquipmentId : 'eq_panel')
  }
  const dead = new Set<string>()
  for (const eq of layout.equipment) {
    if (eq.panelBranchId && deadBranches.has(eq.panelBranchId)) dead.add(eq.id)
  }
  // RES-06：2F 房間共用的中性線在 N 端子排鬆脫，只影響 2F 照明與插座
  if (has(f, 'RES-06')) for (const eq of layout.equipment) if (eq.floor === 2 && (eq.panelBranchId === 'light' || eq.panelBranchId === 'outlet')) dead.add(eq.id)

  // 管線狀態
  const segmentStatus: Record<string, SegmentStatus> = {}
  for (const s of layout.segments) {
    let st: SegmentStatus = 'ok'
    if (s.system === 'electrical' && s.panelBranchId && deadBranches.has(s.panelBranchId)) st = 'dead'
    if (s.system === 'electrical' && s.id === 'el_feeder' && !input.mainBreakerOn) st = 'dead'
    if (has(f, 'RES-06') && (s.id === 'el_light_2' || s.id === 'el_outlet_2')) st = 'dead'
    if (s.system === 'cold') {
      if (s.id === `cw_bath_${n}` && topFloorShowerPressureKgf < 0.7) st = 'weak'
      if (s.id === 'cw_riser' && has(f, 'RES-29')) st = 'leak'
      if (s.id === 'cw_lift' && has(f, 'RES-27')) st = 'leak'
      if (tankSim.finalLevelM <= 0) st = 'dead'
    }
    if (s.system === 'hot' && deadBranches.has('heater')) st = 'dead'
    if (s.system === 'drain') {
      if (s.id === 'dr_branch_2' && drainage.fixtures.some((x) => x.backsUp)) st = 'clog'
      else if (s.id === 'dr_stack' && drainage.odorDetected) st = 'odor'
    }
    if (s.system === 'vent' && has(f, 'RES-30')) st = 'clog'
    segmentStatus[s.id] = st
  }

  if (panel.mainTripped) messages.push('總開關跳脫，全屋停電。')
  for (const b of panel.branches) if (b.trippedReason !== 'none' && b.trippedReason !== 'breaker_off') messages.push(`配電箱「${panelIn.branches.find((x) => x.branchId === b.branchId)?.nameZh}」跳脫（${b.trippedReason}）。`)
  messages.push(...panel.safetyWarnings, ...water.warnings, ...tankSim.warnings, ...booster.warnings, ...drainage.warnings)

  return {
    faultyEquipmentIds: [...faulty],
    deadEquipmentIds: [...dead],
    segmentStatus,
    panel,
    water,
    tank: tankSim,
    booster,
    drainage,
    topFloorShowerPressureKgf,
    messagesZh: [...new Set(messages)],
  }
}
