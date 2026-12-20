// Shared Circuit JSON model (identical to backend/app/services/circuit_solver.py).
// Electrical connectivity comes only from wires + terminals, never from screen position.

export type ComponentType =
  | 'dc_source' | 'battery' | 'current_source' | 'resistor' | 'variable_resistor' | 'switch' | 'lamp'
  | 'ground' | 'junction' | 'testpoint' | 'voltmeter' | 'ammeter' | 'capacitor' | 'inductor' | 'fuse'
  // phase 2 (shown as disabled in the toolbox)
  | 'diode' | 'led' | 'ac_source' | 'bjt' | 'mosfet' | 'opamp'

export type Fault = 'none' | 'open' | 'short'

export interface CircuitComponent {
  id: string
  type: ComponentType
  label: string
  x: number
  y: number
  rotation: number // 0 | 90 | 180 | 270
  params: Record<string, number | boolean | string | null | undefined>
  fault?: Fault
  locked?: { move?: boolean; edit?: boolean; delete?: boolean }
  hidden?: boolean
  valueText?: string | null
  recognized?: boolean
}

export interface TerminalEnd { componentId: string; terminal: string }
export interface FreeEnd { x: number; y: number }
export type WireEnd = TerminalEnd | FreeEnd

export interface Wire {
  id: string
  a: WireEnd
  b: WireEnd
  bends: { x: number; y: number }[]
  color?: string
  label?: string
  fault?: 'none' | 'open'
  locked?: boolean
}

export type AnnotationKind = 'arrow' | 'text' | 'circle' | 'rect' | 'path' | 'plus' | 'minus' | 'label'

export interface Annotation {
  id: string
  kind: AnnotationKind
  points: { x: number; y: number }[]
  text?: string
  color?: string
  // resolved electrical target (component / terminal / node) — grading uses these, not pixels
  targetComponentId?: string
  targetTerminal?: string
  direction?: 'a_to_b' | 'b_to_a'
}

export interface Circuit {
  id: string
  name: string
  version: number
  components: CircuitComponent[]
  wires: Wire[]
  annotations?: Annotation[]
  meta?: Record<string, unknown>
}

export const isTerminalEnd = (e: WireEnd | undefined | null): e is TerminalEnd =>
  !!e && typeof (e as TerminalEnd).componentId === 'string'

export interface TerminalDef { id: string; dx: number; dy: number; name: string }

const two = (a: string, b: string, an: string, bn: string, half = 40): TerminalDef[] => [
  { id: a, dx: -half, dy: 0, name: an },
  { id: b, dx: half, dy: 0, name: bn },
]

export const TERMINAL_DEFS: Record<ComponentType, TerminalDef[]> = {
  dc_source: two('pos', 'neg', '+', '−'),
  battery: two('pos', 'neg', '+', '−'),
  current_source: two('pos', 'neg', '出', '入'),
  ac_source: two('a', 'b', 'a', 'b'),
  resistor: two('a', 'b', 'a', 'b'),
  variable_resistor: two('a', 'b', 'a', 'b'),
  switch: two('a', 'b', 'a', 'b'),
  lamp: two('a', 'b', 'a', 'b'),
  capacitor: two('a', 'b', 'a', 'b'),
  inductor: two('a', 'b', 'a', 'b'),
  fuse: two('a', 'b', 'a', 'b'),
  voltmeter: two('pos', 'neg', '+', 'COM'),
  ammeter: two('pos', 'neg', '+', 'COM'),
  diode: two('a', 'k', 'A', 'K'),
  led: two('a', 'k', 'A', 'K'),
  ground: [{ id: 'g', dx: 0, dy: -20, name: 'GND' }],
  junction: [{ id: 'j', dx: 0, dy: 0, name: '' }],
  testpoint: [{ id: 't', dx: 0, dy: 0, name: '' }],
  bjt: [
    { id: 'b', dx: -40, dy: 0, name: 'B' }, { id: 'c', dx: 20, dy: -40, name: 'C' }, { id: 'e', dx: 20, dy: 40, name: 'E' },
  ],
  mosfet: [
    { id: 'g', dx: -40, dy: 0, name: 'G' }, { id: 'd', dx: 20, dy: -40, name: 'D' }, { id: 's', dx: 20, dy: 40, name: 'S' },
  ],
  opamp: [
    { id: 'inp', dx: -40, dy: 20, name: '+' }, { id: 'inn', dx: -40, dy: -20, name: '−' }, { id: 'out', dx: 40, dy: 0, name: 'OUT' },
  ],
}

export interface ComponentInfo {
  type: ComponentType
  nameZh: string
  nameEn: string
  prefix: string
  phase: 1 | 2
  defaults: CircuitComponent['params']
}

export const COMPONENT_INFO: ComponentInfo[] = [
  { type: 'dc_source', nameZh: '直流電源', nameEn: 'DC Source', prefix: 'V', phase: 1, defaults: { voltage: 12, internalResistance: 0, on: true } },
  { type: 'battery', nameZh: '電池', nameEn: 'Battery', prefix: 'B', phase: 1, defaults: { voltage: 9, internalResistance: 0, on: true } },
  { type: 'resistor', nameZh: '電阻', nameEn: 'Resistor', prefix: 'R', phase: 1, defaults: { resistance: 100, ratedPower: 0.25 } },
  { type: 'variable_resistor', nameZh: '可變電阻', nameEn: 'Variable Resistor', prefix: 'VR', phase: 1, defaults: { resistance: 500, min: 1, max: 1000, ratedPower: 0.5 } },
  { type: 'switch', nameZh: '開關', nameEn: 'Switch', prefix: 'S', phase: 1, defaults: { closed: false } },
  { type: 'lamp', nameZh: '燈泡', nameEn: 'Lamp', prefix: 'L', phase: 1, defaults: { resistance: 24, ratedPower: 6 } },
  { type: 'ground', nameZh: '接地', nameEn: 'Ground', prefix: 'GND', phase: 1, defaults: {} },
  { type: 'junction', nameZh: '接點', nameEn: 'Junction', prefix: 'J', phase: 1, defaults: {} },
  { type: 'testpoint', nameZh: '測試點', nameEn: 'Test Point', prefix: 'TP', phase: 1, defaults: {} },
  { type: 'voltmeter', nameZh: '電壓表', nameEn: 'Voltmeter', prefix: 'VM', phase: 1, defaults: {} },
  { type: 'ammeter', nameZh: '電流表', nameEn: 'Ammeter', prefix: 'AM', phase: 1, defaults: {} },
  { type: 'current_source', nameZh: '電流源', nameEn: 'Current Source', prefix: 'I', phase: 1, defaults: { current: 0.01 } },
  { type: 'capacitor', nameZh: '電容（直流穩態＝開路）', nameEn: 'Capacitor', prefix: 'C', phase: 1, defaults: { capacitance: 0.0001 } },
  { type: 'inductor', nameZh: '電感（直流穩態＝導線）', nameEn: 'Inductor', prefix: 'Lx', phase: 1, defaults: { inductance: 0.01 } },
  { type: 'fuse', nameZh: '保險絲', nameEn: 'Fuse', prefix: 'F', phase: 1, defaults: { blown: false } },
  { type: 'diode', nameZh: '二極體', nameEn: 'Diode', prefix: 'D', phase: 2, defaults: {} },
  { type: 'led', nameZh: 'LED', nameEn: 'LED', prefix: 'LED', phase: 2, defaults: {} },
  { type: 'ac_source', nameZh: '交流電源', nameEn: 'AC Source', prefix: 'VAC', phase: 2, defaults: {} },
  { type: 'bjt', nameZh: 'BJT 電晶體', nameEn: 'BJT', prefix: 'Q', phase: 2, defaults: {} },
  { type: 'mosfet', nameZh: 'MOSFET', nameEn: 'MOSFET', prefix: 'M', phase: 2, defaults: {} },
  { type: 'opamp', nameZh: '運算放大器', nameEn: 'Op-Amp', prefix: 'U', phase: 2, defaults: {} },
]

export const infoOf = (t: ComponentType) => COMPONENT_INFO.find((c) => c.type === t)!

export const GRID = 20

export function rotatePoint(dx: number, dy: number, rotation: number): { x: number; y: number } {
  const r = ((rotation % 360) + 360) % 360
  switch (r) {
    case 90: return { x: -dy, y: dx }
    case 180: return { x: -dx, y: -dy }
    case 270: return { x: dy, y: -dx }
    default: return { x: dx, y: dy }
  }
}

export function terminalPosition(c: CircuitComponent, terminal: string): { x: number; y: number } {
  const def = TERMINAL_DEFS[c.type].find((t) => t.id === terminal)
  if (!def) return { x: c.x, y: c.y }
  const p = rotatePoint(def.dx, def.dy, c.rotation)
  return { x: c.x + p.x, y: c.y + p.y }
}

export function endPosition(circuit: Circuit, end: WireEnd): { x: number; y: number } {
  if (isTerminalEnd(end)) {
    const c = circuit.components.find((x) => x.id === end.componentId)
    if (!c) return { x: 0, y: 0 }
    return terminalPosition(c, end.terminal)
  }
  return { x: end.x, y: end.y }
}

/** Orthogonal route between two points through optional bends (L-shaped between consecutive points). */
export function wirePath(circuit: Circuit, w: Wire): { x: number; y: number }[] {
  const a = endPosition(circuit, w.a)
  const b = endPosition(circuit, w.b)
  const pts = [a, ...w.bends, b]
  const out: { x: number; y: number }[] = [pts[0]]
  for (let i = 1; i < pts.length; i++) {
    const p = out[out.length - 1]
    const q = pts[i]
    if (p.x !== q.x && p.y !== q.y) out.push({ x: q.x, y: p.y })
    out.push(q)
  }
  return out
}

type Pt = { x: number; y: number }
interface Box { x0: number; y0: number; x1: number; y1: number }

function bodyBox(c: CircuitComponent): Box | null {
  const ts = TERMINAL_DEFS[c.type].map((t) => terminalPosition(c, t.id))
  if (ts.length < 2) return null
  let x0 = Math.min(...ts.map((p) => p.x)), x1 = Math.max(...ts.map((p) => p.x))
  let y0 = Math.min(...ts.map((p) => p.y)), y1 = Math.max(...ts.map((p) => p.y))
  // inset so a lead ending exactly at its own terminal is not counted as passing through the body
  if (x1 - x0 < 1) { x0 -= 14; x1 += 14 } else { x0 += 3; x1 -= 3 }
  if (y1 - y0 < 1) { y0 -= 14; y1 += 14 } else { y0 += 3; y1 -= 3 }
  return { x0, y0, x1, y1 }
}

const segHitsBox = (p: Pt, q: Pt, b: Box) =>
  Math.max(p.x, q.x) > b.x0 && Math.min(p.x, q.x) < b.x1 && Math.max(p.y, q.y) > b.y0 && Math.min(p.y, q.y) < b.y1

function collinearOverlap(p: Pt, q: Pt, r: Pt, s: Pt): number {
  if (p.y === q.y && r.y === s.y && Math.abs(p.y - r.y) < 2)
    return Math.max(0, Math.min(Math.max(p.x, q.x), Math.max(r.x, s.x)) - Math.max(Math.min(p.x, q.x), Math.min(r.x, s.x)))
  if (p.x === q.x && r.x === s.x && Math.abs(p.x - r.x) < 2)
    return Math.max(0, Math.min(Math.max(p.y, q.y), Math.max(r.y, s.y)) - Math.max(Math.min(p.y, q.y), Math.min(r.y, s.y)))
  return 0
}

const onSegment = (t: Pt, p: Pt, q: Pt) =>
  (Math.abs(p.x - q.x) < 1 && Math.abs(t.x - p.x) < 3 && t.y >= Math.min(p.y, q.y) - 3 && t.y <= Math.max(p.y, q.y) + 3) ||
  (Math.abs(p.y - q.y) < 1 && Math.abs(t.y - p.y) < 3 && t.x >= Math.min(p.x, q.x) - 3 && t.x <= Math.max(p.x, q.x) + 3)

/**
 * Pick bends for a new wire so it does not run through component bodies, touch unrelated terminals
 * or lie on top of existing wires — any of which would make the drawing look like a different circuit.
 */
export function autoRoute(circuit: Circuit, a: WireEnd, b: WireEnd): Pt[] {
  const pa = endPosition(circuit, a), pb = endPosition(circuit, b)
  const boxes = circuit.components.map(bodyBox).filter((x): x is Box => !!x)
  const all = [...boxes.flatMap((bx) => [{ x: bx.x0, y: bx.y0 }, { x: bx.x1, y: bx.y1 }]), pa, pb]
  const snapG = (v: number) => Math.round(v / GRID) * GRID
  const minX = snapG(Math.min(...all.map((p) => p.x))) - 2 * GRID, maxX = snapG(Math.max(...all.map((p) => p.x))) + 2 * GRID
  const minY = snapG(Math.min(...all.map((p) => p.y))) - 2 * GRID, maxY = snapG(Math.max(...all.map((p) => p.y))) + 2 * GRID
  const candidates: Pt[][] = [[], [{ x: pa.x, y: pb.y }]]
  const ys = [minY, maxY, pa.y + 2 * GRID, pa.y - 2 * GRID, pb.y + 2 * GRID, pb.y - 2 * GRID]
  const xs = [minX, maxX, pa.x + 2 * GRID, pa.x - 2 * GRID, pb.x + 2 * GRID, pb.x - 2 * GRID]
  for (const y of ys) candidates.push([{ x: pa.x, y }, { x: pb.x, y }])
  for (const x of xs) candidates.push([{ x, y: pa.y }, { x, y: pb.y }])
  let best: Pt[] = [], bestScore = Infinity
  for (const bends of candidates) {
    const pts = [pa, ...bends, pb]
    const score = scoreRoute(circuit, a, b, pts)
    if (score < bestScore) { bestScore = score; best = bends }
  }
  return best
}

function scoreRoute(circuit: Circuit, a: WireEnd, b: WireEnd, raw: Pt[]): number {
  const pts = wirePath(circuit, { id: '_', a: raw[0], b: raw[raw.length - 1], bends: raw.slice(1, -1) })
  const own = new Set([a, b].filter(isTerminalEnd).map((e) => `${e.componentId}:${e.terminal}`))
  let score = 0, len = 0
  for (let i = 1; i < pts.length; i++) {
    const p = pts[i - 1], q = pts[i]
    len += Math.abs(p.x - q.x) + Math.abs(p.y - q.y)
    for (const c of circuit.components) {
      const bx = bodyBox(c)
      if (bx && segHitsBox(p, q, bx)) score += 10000
      for (const t of TERMINAL_DEFS[c.type]) {
        if (own.has(`${c.id}:${t.id}`)) continue
        if (onSegment(terminalPosition(c, t.id), p, q)) score += 10000
      }
    }
    for (const w of circuit.wires) {
      const wp = wirePath(circuit, w)
      for (let j = 1; j < wp.length; j++) score += 50 * collinearOverlap(p, q, wp[j - 1], wp[j])
    }
  }
  return score + len + 30 * (pts.length - 2)
}

export const terminalKey = (cid: string, t: string) => `${cid}:${t}`
export const endKey = (w: Wire, side: 'a' | 'b') => {
  const e = w[side]
  return isTerminalEnd(e) ? terminalKey(e.componentId, e.terminal) : `wire:${w.id}:${side}`
}

export function formatValue(v: number | null | undefined, unit: string, digits = 3): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return '—'
  const abs = Math.abs(v)
  const prefixes: [number, string][] = [[1e6, 'M'], [1e3, 'k'], [1, ''], [1e-3, 'm'], [1e-6, 'μ'], [1e-9, 'n']]
  if (abs === 0) return `0 ${unit}`
  for (const [f, p] of prefixes) {
    if (abs >= f * 0.9999) return `${+(v / f).toPrecision(digits)} ${p}${unit}`
  }
  return `${+(v / 1e-9).toPrecision(digits)} n${unit}`
}

export function primaryValueText(c: CircuitComponent): string {
  const p = c.params
  switch (c.type) {
    case 'resistor': case 'variable_resistor': case 'lamp':
      return p.resistance == null ? '? Ω' : formatValue(Number(p.resistance), 'Ω')
    case 'dc_source': case 'battery':
      return p.voltage == null ? '? V' : formatValue(Number(p.voltage), 'V')
    case 'current_source':
      return p.current == null ? '? A' : formatValue(Number(p.current), 'A')
    case 'capacitor': return p.capacitance == null ? '? F' : formatValue(Number(p.capacitance), 'F')
    case 'inductor': return p.inductance == null ? '? H' : formatValue(Number(p.inductance), 'H')
    case 'switch': return p.closed ? '閉合' : '斷開'
    default: return ''
  }
}

export function emptyCircuit(name = '新電路'): Circuit {
  return { id: `c_${Date.now().toString(36)}`, name, version: 1, components: [], wires: [], annotations: [] }
}
