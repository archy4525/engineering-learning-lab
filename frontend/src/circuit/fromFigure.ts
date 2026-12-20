// Template engine: turn a reconstructed textbook circuit into graded missions.
// All targets come from the MNA solver run on the reconstruction — never from AI text.
import type { Condition } from './checker'
import { type Circuit, TERMINAL_DEFS, terminalPosition } from './model'
import { buildConnectivity, componentsInParallel, componentsInSeries, solve } from './solver'

const PASSIVE = new Set(['resistor', 'variable_resistor', 'lamp'])
const SOURCES = new Set(['battery', 'dc_source', 'current_source'])

/** Recognised figures can repeat labels (e.g. two "R"); missions grade by label, so make them unique. */
export function normalizeLabels(c: Circuit): Circuit {
  const out = structuredClone(c)
  const seen = new Map<string, number>()
  for (const comp of out.components) {
    const n = (seen.get(comp.label) ?? 0) + 1
    seen.set(comp.label, n)
    if (n > 1) comp.label = `${comp.label}_${n}`
  }
  return out
}

export interface Mission {
  initial: Circuit
  conditions: Condition[]
  hints: [string, string, string, string]
  summary: string[]
  successText: string
}

const tol = (x: number) => Math.max(Math.abs(x) * 0.01, 1e-4)

export function wiringMission(source: Circuit): Mission | null {
  const c = normalizeLabels(source)
  const res = solve(c, { powered: true })
  if (res.status !== 'ok') return null
  const passives = c.components.filter((x) => PASSIVE.has(x.type))
  const sources = c.components.filter((x) => SOURCES.has(x.type))
  if (!passives.length || !sources.length) return null
  const conditions: Condition[] = [{ type: 'closed_circuit' }, { type: 'no_short_circuit' }]
  for (const p of passives) {
    const i = Math.abs(res.components[p.id]?.current ?? 0)
    conditions.push({ type: 'component_current', label: p.label, target: i, tolerance: tol(i) })
  }
  const relations: string[] = []
  for (let i = 0; i < passives.length; i++) for (let j = i + 1; j < passives.length; j++) {
    const a = passives[i], b = passives[j]
    if (componentsInSeries(c, [a.id, b.id])) relations.push(`${a.label} 與 ${b.label} 串聯`)
    else if (componentsInParallel(c, [a.id, b.id])) relations.push(`${a.label} 與 ${b.label} 並聯`)
  }
  const { uf } = buildConnectivity(c)
  const nodes = new Map<string, string[]>()
  for (const comp of c.components) for (const t of TERMINAL_DEFS[comp.type]) {
    if (comp.type === 'junction' || comp.type === 'testpoint') continue
    const k = `${comp.id}:${t.id}`
    const root = uf.find(k)
    nodes.set(root, [...(nodes.get(root) ?? []), `${comp.label}.${t.name || t.id}`])
  }
  const nodeList = [...nodes.values()].filter((n) => n.length > 1).map((n, i) => `節點 ${i + 1}：${n.join('、')}`)
  const initial = structuredClone(c)
  initial.wires = []
  initial.annotations = []
  // keep the textbook layout; components may be moved but not deleted or edited
  for (const comp of initial.components) comp.locked = { edit: true, delete: true }
  const summary = passives.map((p) => `${p.label}：${fmt(Math.abs(res.components[p.id].current))} A`)
  return {
    initial,
    conditions,
    hints: [
      '先對照左邊的教材原圖，找出電流從電源正極出發後依序經過哪些元件。',
      relations.length ? `元件之間的關係：${relations.join('；')}。` : '每個元件兩端都要接到電路上，不能留下懸空的端子。',
      `原電路共有 ${nodeList.length} 個電氣節點（不含只接一個端子的點）。同一節點上的端子要用導線連在一起。`,
      nodeList.join('\n'),
    ],
    summary,
    successText: '完成！電路的功能與教材電路完全相同（任何等效接法都算對）。',
  }
}

/** Mark the + end of every resistor (passive sign convention) and draw current arrows. */
export function polarityMission(source: Circuit): Mission | null {
  const c = normalizeLabels(source)
  const res = solve(c, { powered: true })
  if (res.status !== 'ok') return null
  const labels = c.components.filter((x) => PASSIVE.has(x.type) && Math.abs(res.components[x.id]?.current ?? 0) > 1e-9).map((x) => x.label)
  if (!labels.length) return null
  const initial = structuredClone(c)
  initial.annotations = []
  for (const comp of initial.components) comp.locked = { move: true, edit: true, delete: true }
  for (const w of initial.wires) w.locked = true
  return {
    initial,
    conditions: [{ type: 'polarity_marks', labels }, { type: 'current_arrows', labels }],
    hints: [
      '傳統電流從電源正極流出，經過外部電路回到負極。',
      '電流流進電阻的那一端電位較高，要標「+」（被動符號慣例）。',
      '先用「箭頭」工具沿著電流方向在每個電阻上拖曳，再用「+」工具點電流流入的那一端。',
      `需要標示的元件：${labels.join('、')}。教學模式下畫面上的黃色流動線就是電流方向。`,
    ],
    summary: labels,
    successText: '完成！每顆電阻的極性與電流方向都正確。',
  }
}

/** Least-squares placement of the original crop behind the reconstruction (for manual rebuild). */
export function fitBackdrop(c: Circuit & { components: { pdfTerminals?: Record<string, [number, number]> }[] }, bbox: [number, number, number, number]) {
  const pairs: { p: [number, number]; e: { x: number; y: number } }[] = []
  for (const comp of c.components) {
    const pt = (comp as { pdfTerminals?: Record<string, [number, number]> }).pdfTerminals
    if (!pt) continue
    for (const [term, p] of Object.entries(pt)) if (TERMINAL_DEFS[comp.type].some((t) => t.id === term)) pairs.push({ p, e: terminalPosition(comp, term) })
  }
  if (pairs.length < 2) return null
  const n = pairs.length
  const mpx = pairs.reduce((a, q) => a + q.p[0], 0) / n, mpy = pairs.reduce((a, q) => a + q.p[1], 0) / n
  const mex = pairs.reduce((a, q) => a + q.e.x, 0) / n, mey = pairs.reduce((a, q) => a + q.e.y, 0) / n
  let num = 0, den = 0
  for (const q of pairs) {
    num += (q.p[0] - mpx) * (q.e.x - mex) + (q.p[1] - mpy) * (q.e.y - mey)
    den += (q.p[0] - mpx) ** 2 + (q.p[1] - mpy) ** 2
  }
  const s = den > 0 ? num / den : 1
  const ox = mex - s * mpx, oy = mey - s * mpy
  return { x: s * bbox[0] + ox, y: s * bbox[1] + oy, w: s * (bbox[2] - bbox[0]), h: s * (bbox[3] - bbox[1]) }
}

function fmt(v: number) { return +v.toPrecision(4) }
