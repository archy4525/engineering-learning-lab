/**
 * 住宅管線編輯器（Residential Pipeline Editor）核心邏輯
 * -----------------------------------------------------------------------------
 * 以「節點 + 連線」描述使用者拖拉出的電線、給水管、排水管，提供：
 * 1. 相容性檢查：介質不可混接、彎頭／三通接口數、管徑不同需異徑接頭、電線線徑對應斷路器容量。
 * 2. 連通性檢查：由水源／電源出發（關閉的閥門與開關會阻斷）能否到達每個器具或負載。
 * 3. 排水檢查：排水管坡度、器具到排水出口之間必須經過存水彎。
 * 線徑對應採台灣常見教學值（2.0 mm 單心線 ↔ 20A、3.5 mm² ↔ 25A、5.5 mm² ↔ 30A、8 mm² ↔ 40A），非法規條文全文。
 */
import { minimumSlope } from './drainageSolver'

export type EditorNodeKind =
  | 'water_source'
  | 'junction'
  | 'elbow'
  | 'tee'
  | 'valve'
  | 'reducer'
  | 'fixture'
  | 'trap'
  | 'drain_outlet'
  | 'power_source'
  | 'breaker'
  | 'load'

export type LinkMedium = 'water' | 'drain' | 'wire'

export interface EditorNode {
  id: string
  kind: EditorNodeKind
  labelZh: string
  x: number
  y: number
  /** 閥門開關／斷路器閉合 */
  closed?: boolean
  /** 斷路器額定電流 */
  ratedA?: number
}

export interface EditorLink {
  id: string
  from: string
  to: string
  medium: LinkMedium
  diameterMm?: number
  /** 電線截面：2.0（mm 單心線）、3.5、5.5、8（mm² 絞線） */
  wireSize?: 2.0 | 3.5 | 5.5 | 8
  /** 排水管坡度 */
  slope?: number
}

export interface PipelineScene {
  nodes: EditorNode[]
  links: EditorLink[]
}

export interface PipelineCheckResult {
  ok: boolean
  errors: string[]
  warnings: string[]
  reachableIds: string[]
  unreachableTargetIds: string[]
}

export const NODE_PALETTE: { kind: EditorNodeKind; labelZh: string; medium: LinkMedium[] }[] = [
  { kind: 'water_source', labelZh: '水源（水塔／自來水）', medium: ['water'] },
  { kind: 'junction', labelZh: '接頭', medium: ['water', 'drain', 'wire'] },
  { kind: 'elbow', labelZh: '彎頭', medium: ['water', 'drain'] },
  { kind: 'tee', labelZh: '三通', medium: ['water', 'drain'] },
  { kind: 'valve', labelZh: '閥門（球閥／凡而）', medium: ['water'] },
  { kind: 'reducer', labelZh: '異徑接頭', medium: ['water', 'drain'] },
  { kind: 'fixture', labelZh: '器具（龍頭／馬桶）', medium: ['water', 'drain'] },
  { kind: 'trap', labelZh: '存水彎', medium: ['drain'] },
  { kind: 'drain_outlet', labelZh: '排水立管出口', medium: ['drain'] },
  { kind: 'power_source', labelZh: '電源（配電箱匯流排）', medium: ['wire'] },
  { kind: 'breaker', labelZh: '斷路器', medium: ['wire'] },
  { kind: 'load', labelZh: '負載（燈／插座）', medium: ['wire'] },
]

const WIRE_CAPACITY_A: Record<NonNullable<EditorLink['wireSize']>, number> = { 2.0: 20, 3.5: 25, 5.5: 30, 8: 40 }
const PORTS: Partial<Record<EditorNodeKind, number>> = { elbow: 2, tee: 3, reducer: 2, valve: 2 }

export function allowedMedia(kind: EditorNodeKind): LinkMedium[] {
  return NODE_PALETTE.find((p) => p.kind === kind)?.medium ?? []
}

export function checkPipelineScene(scene: PipelineScene): PipelineCheckResult {
  const errors: string[] = []
  const warnings: string[] = []
  const byId = new Map(scene.nodes.map((n) => [n.id, n]))
  const linksOf = (id: string) => scene.links.filter((l) => l.from === id || l.to === id)

  for (const l of scene.links) {
    const a = byId.get(l.from)
    const b = byId.get(l.to)
    if (!a || !b) {
      errors.push(`連線 ${l.id} 的端點不存在。`)
      continue
    }
    for (const n of [a, b]) {
      if (!allowedMedia(n.kind).includes(l.medium)) {
        errors.push(`「${n.labelZh}」不能接${l.medium === 'wire' ? '電線' : l.medium === 'water' ? '給水管' : '排水管'}（介質不相容）。`)
      }
    }
    if (l.medium === 'drain' && l.slope !== undefined) {
      const min = minimumSlope(l.diameterMm ?? 50)
      if (l.slope <= 0) errors.push(`排水管 ${a.labelZh} → ${b.labelZh} 沒有坡度或逆坡，無法重力排水。`)
      else if (l.slope < min - 1e-9) warnings.push(`排水管 ${a.labelZh} → ${b.labelZh} 坡度 1/${Math.round(1 / l.slope)} 小於建議 1/${Math.round(1 / min)}。`)
    }
  }

  for (const n of scene.nodes) {
    const ls = linksOf(n.id)
    const ports = PORTS[n.kind]
    if (ports !== undefined && ls.length !== ports) {
      warnings.push(`「${n.labelZh}」應連接 ${ports} 條管線，目前 ${ls.length} 條（有開放管口會漏水）。`)
    }
    if (n.kind !== 'reducer' && n.kind !== 'trap' && n.kind !== 'fixture') {
      for (const medium of ['water', 'drain'] as const) {
        const diameters = new Set(ls.filter((l) => l.medium === medium && l.diameterMm).map((l) => l.diameterMm))
        if (diameters.size > 1) errors.push(`「${n.labelZh}」連接了不同管徑（${[...diameters].join(' / ')} mm），請改用異徑接頭。`)
      }
    }
    if (n.kind === 'breaker' && n.ratedA) {
      for (const l of ls.filter((x) => x.medium === 'wire' && x.wireSize)) {
        const cap = WIRE_CAPACITY_A[l.wireSize!]
        if (cap < n.ratedA) errors.push(`「${n.labelZh}」${n.ratedA}A 搭配 ${l.wireSize} 線徑（安全載流約 ${cap}A）：電線會先過熱，必須加大線徑或降低開關容量。`)
      }
    }
  }

  // 連通性：給水（水源出發，關閉閥門阻斷）與電力（電源出發，斷開斷路器阻斷）
  const reachable = new Set<string>()
  const walk = (start: string, medium: LinkMedium) => {
    const queue = [start]
    reachable.add(start)
    while (queue.length) {
      const cur = queue.shift()!
      const node = byId.get(cur)
      if (!node) continue
      if (cur !== start && (node.kind === 'valve' || node.kind === 'breaker') && node.closed) continue
      for (const l of linksOf(cur)) {
        if (l.medium !== medium) continue
        const next = l.from === cur ? l.to : l.from
        if (!reachable.has(next)) {
          reachable.add(next)
          queue.push(next)
        }
      }
    }
  }
  for (const n of scene.nodes) if (n.kind === 'water_source') walk(n.id, 'water')
  for (const n of scene.nodes) if (n.kind === 'power_source') walk(n.id, 'wire')

  const unreachable: string[] = []
  for (const n of scene.nodes) {
    const needsWater = n.kind === 'fixture' && linksOf(n.id).some((l) => l.medium === 'water')
    const needsPower = n.kind === 'load'
    if ((needsWater || needsPower) && !reachable.has(n.id)) {
      unreachable.push(n.id)
      warnings.push(`「${n.labelZh}」${needsPower ? '沒有電' : '沒有水'}：與${needsPower ? '電源' : '水源'}之間未連通或被關閉。`)
    }
  }

  // 排水：器具 → 排水出口之間必須經過存水彎
  for (const fx of scene.nodes.filter((n) => n.kind === 'fixture')) {
    const drainLinks = linksOf(fx.id).filter((l) => l.medium === 'drain')
    if (drainLinks.length === 0) continue
    const seen = new Set<string>([fx.id])
    const queue: { id: string; trapped: boolean }[] = [{ id: fx.id, trapped: false }]
    let reachedOutlet = false
    let untrappedPath = false
    while (queue.length) {
      const cur = queue.shift()!
      for (const l of linksOf(cur.id).filter((x) => x.medium === 'drain')) {
        const next = l.from === cur.id ? l.to : l.from
        if (seen.has(next)) continue
        seen.add(next)
        const node = byId.get(next)
        if (!node) continue
        const trapped = cur.trapped || node.kind === 'trap'
        if (node.kind === 'drain_outlet') {
          reachedOutlet = true
          if (!trapped) untrappedPath = true
          continue
        }
        queue.push({ id: next, trapped })
      }
    }
    if (!reachedOutlet) warnings.push(`「${fx.labelZh}」的排水沒有接到排水立管出口。`)
    if (untrappedPath) errors.push(`「${fx.labelZh}」排水未經存水彎就接入立管：臭氣會直接回流室內！`)
  }

  return { ok: errors.length === 0 && unreachable.length === 0, errors, warnings, reachableIds: [...reachable], unreachableTargetIds: unreachable }
}

/** 編輯器起始範例：水塔 → 球閥 → 三通 → 洗手台／馬桶；洗手台排水經存水彎到立管；配電箱 → 20A 斷路器 → 燈 */
export function createStarterPipelineScene(): PipelineScene {
  return {
    nodes: [
      { id: 'src', kind: 'water_source', labelZh: '屋頂水塔', x: 1, y: 1 },
      { id: 'valve', kind: 'valve', labelZh: '出水球閥', x: 3, y: 1, closed: false },
      { id: 'tee', kind: 'tee', labelZh: '給水三通', x: 5, y: 1 },
      { id: 'basin', kind: 'fixture', labelZh: '洗手台龍頭', x: 7, y: 1 },
      { id: 'toilet', kind: 'fixture', labelZh: '馬桶水箱', x: 5, y: 3 },
      { id: 'trap', kind: 'trap', labelZh: 'P 型存水彎', x: 7, y: 3 },
      { id: 'stack', kind: 'drain_outlet', labelZh: '污水立管', x: 7, y: 5 },
      { id: 'bus', kind: 'power_source', labelZh: '配電箱匯流排', x: 1, y: 5 },
      { id: 'cb', kind: 'breaker', labelZh: '照明斷路器', x: 3, y: 5, closed: false, ratedA: 20 },
      { id: 'lamp', kind: 'load', labelZh: 'LED 燈', x: 5, y: 5 },
    ],
    links: [
      { id: 'l1', from: 'src', to: 'valve', medium: 'water', diameterMm: 20 },
      { id: 'l2', from: 'valve', to: 'tee', medium: 'water', diameterMm: 20 },
      { id: 'l3', from: 'tee', to: 'basin', medium: 'water', diameterMm: 20 },
      { id: 'l4', from: 'tee', to: 'toilet', medium: 'water', diameterMm: 20 },
      { id: 'l5', from: 'basin', to: 'trap', medium: 'drain', diameterMm: 32, slope: 1 / 50 },
      { id: 'l6', from: 'trap', to: 'stack', medium: 'drain', diameterMm: 40, slope: 1 / 50 },
      { id: 'l7', from: 'bus', to: 'cb', medium: 'wire', wireSize: 2.0 },
      { id: 'l8', from: 'cb', to: 'lamp', medium: 'wire', wireSize: 2.0 },
    ],
  }
}
