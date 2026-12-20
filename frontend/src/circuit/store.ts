import { create } from 'zustand'
import {
  type Annotation, type Circuit, type CircuitComponent, type ComponentType, type Wire, type WireEnd,
  GRID, COMPONENT_INFO, autoRoute, emptyCircuit, endPosition, isTerminalEnd,
} from './model'

export type Tool =
  | 'select' | 'wire' | 'pan' | 'identify' | 'fault'
  | 'arrow' | 'text' | 'circle' | 'rect' | 'path' | 'plus' | 'minus' | 'eraser'

export type Dial = 'OFF' | 'DCV' | 'ACV' | 'DCA' | 'OHM' | 'CONT' | 'DIODE'
export type Jack = 'COM' | 'VOHM' | 'MA' | 'A'
export interface ProbeTip { key: string | null; x: number; y: number }
export interface MeterState {
  visible: boolean
  dial: Dial
  redJack: Jack | null
  blackJack: Jack | null
  red: ProbeTip
  black: ProbeTip
  fuseMA: boolean // true = blown
  fuseA: boolean
  beep: boolean
}

export interface Selection { components: string[]; wires: string[]; annotations: string[]; terminals: string[] }
const emptySel = (): Selection => ({ components: [], wires: [], annotations: [], terminals: [] })

export const snap = (v: number, on = true) => (on ? Math.round(v / GRID) * GRID : v)

const uid = (p: string) => `${p}${Math.random().toString(36).slice(2, 8)}`

export function nextLabel(circuit: Circuit, type: ComponentType): string {
  const prefix = COMPONENT_INFO.find((c) => c.type === type)?.prefix ?? 'X'
  let i = 1
  const used = new Set(circuit.components.map((c) => c.label))
  while (used.has(`${prefix}${i}`)) i++
  return `${prefix}${i}`
}

const defaultMeter = (): MeterState => ({
  visible: false, dial: 'OFF', redJack: null, blackJack: null,
  red: { key: null, x: 0, y: 0 }, black: { key: null, x: 0, y: 0 }, fuseMA: false, fuseA: false, beep: true,
})

interface EditorState {
  circuit: Circuit
  past: Circuit[]
  future: Circuit[]
  selection: Selection
  tool: Tool
  view: { x: number; y: number; zoom: number }
  powered: boolean
  mode: 'teach' | 'exam'
  showGrid: boolean
  snapOn: boolean
  meter: MeterState
  faultMarks: string[] // ids of components / wires the user marked as faulty
  palette: Record<string, number> | null // remaining quantities per palette key (level mode)
  // actions
  load: (c: Circuit, opts?: { keepHistory?: boolean }) => void
  commit: (fn: (c: Circuit) => Circuit) => void
  /** live update without creating an undo entry (used while dragging); call checkpoint() before. */
  live: (fn: (c: Circuit) => Circuit) => void
  checkpoint: () => void
  undo: () => void
  redo: () => void
  setTool: (t: Tool) => void
  setView: (v: Partial<EditorState['view']>) => void
  select: (s: Partial<Selection>, additive?: boolean) => void
  clearSelection: () => void
  addComponent: (type: ComponentType, x: number, y: number, params?: CircuitComponent['params'], label?: string) => string
  rotateSelection: () => void
  duplicateSelection: () => void
  deleteSelection: () => void
  addWire: (a: WireEnd, b: WireEnd, bends?: { x: number; y: number }[]) => string | null
  splitWire: (wireId: string, x: number, y: number) => string | null
  updateComponent: (id: string, patch: Partial<CircuitComponent>) => void
  setParam: (id: string, key: string, value: CircuitComponent['params'][string]) => void
  updateWire: (id: string, patch: Partial<Wire>) => void
  addAnnotation: (a: Omit<Annotation, 'id'>) => void
  removeAnnotation: (id: string) => void
  setPowered: (p: boolean) => void
  setMode: (m: 'teach' | 'exam') => void
  setMeter: (patch: Partial<MeterState>) => void
  toggleFaultMark: (id: string) => void
  autoArrange: () => void
  setPalette: (p: Record<string, number> | null) => void
  toggleGrid: () => void
  toggleSnap: () => void
  fitRequest: number
  requestFit: () => void
}

const clone = (c: Circuit): Circuit => structuredClone(c)
const HISTORY_LIMIT = 100

export const useEditor = create<EditorState>((set, get) => ({
  circuit: emptyCircuit(),
  past: [],
  future: [],
  selection: emptySel(),
  tool: 'select',
  view: { x: 0, y: 0, zoom: 1 },
  powered: true,
  mode: 'teach',
  showGrid: true,
  snapOn: true,
  meter: defaultMeter(),
  faultMarks: [],
  palette: null,

  load: (c, opts) => set((s) => ({
    circuit: clone({ annotations: [], ...c }),
    past: opts?.keepHistory ? [...s.past, s.circuit].slice(-HISTORY_LIMIT) : [],
    future: [],
    selection: emptySel(),
    faultMarks: [],
    meter: { ...defaultMeter(), visible: s.meter.visible },
  })),
  commit: (fn) => set((s) => ({ past: [...s.past, s.circuit].slice(-HISTORY_LIMIT), future: [], circuit: fn(clone(s.circuit)) })),
  live: (fn) => set((s) => ({ circuit: fn(clone(s.circuit)) })),
  checkpoint: () => set((s) => ({ past: [...s.past, clone(s.circuit)].slice(-HISTORY_LIMIT), future: [] })),
  undo: () => set((s) => {
    if (!s.past.length) return s
    const prev = s.past[s.past.length - 1]
    return { past: s.past.slice(0, -1), future: [s.circuit, ...s.future], circuit: prev, selection: emptySel() }
  }),
  redo: () => set((s) => {
    if (!s.future.length) return s
    const [next, ...rest] = s.future
    return { past: [...s.past, s.circuit], future: rest, circuit: next, selection: emptySel() }
  }),
  setTool: (t) => set({ tool: t }),
  setView: (v) => set((s) => ({ view: { ...s.view, ...v } })),
  select: (sel, additive) => set((s) => {
    if (!additive) return { selection: { ...emptySel(), ...sel } }
    const merge = (a: string[], b?: string[]) => {
      if (!b) return a
      const out = new Set(a)
      for (const x of b) { if (out.has(x)) out.delete(x); else out.add(x) }
      return [...out]
    }
    return {
      selection: {
        components: merge(s.selection.components, sel.components), wires: merge(s.selection.wires, sel.wires),
        annotations: merge(s.selection.annotations, sel.annotations), terminals: merge(s.selection.terminals, sel.terminals),
      },
    }
  }),
  clearSelection: () => set({ selection: emptySel() }),

  addComponent: (type, x, y, params, label) => {
    const id = uid(type.slice(0, 2))
    const info = COMPONENT_INFO.find((c) => c.type === type)!
    get().commit((c) => {
      c.components.push({
        id, type, label: label ?? nextLabel(c, type), x: snap(x, get().snapOn), y: snap(y, get().snapOn), rotation: 0,
        params: { ...info.defaults, ...(params ?? {}) }, fault: 'none',
      })
      return c
    })
    set({ selection: { ...emptySel(), components: [id] } })
    return id
  },
  rotateSelection: () => {
    const ids = get().selection.components
    if (!ids.length) return
    get().commit((c) => {
      for (const comp of c.components) if (ids.includes(comp.id) && !comp.locked?.move) comp.rotation = (comp.rotation + 90) % 360
      return c
    })
  },
  duplicateSelection: () => {
    const { selection, circuit, palette } = get()
    const src = circuit.components.filter((c) => selection.components.includes(c.id) && c.type !== 'junction')
    if (!src.length || palette) return
    const map = new Map<string, string>()
    get().commit((c) => {
      for (const s of src) {
        const id = uid(s.type.slice(0, 2))
        map.set(s.id, id)
        c.components.push({ ...structuredClone(s), id, label: nextLabel(c, s.type), x: s.x + 40, y: s.y + 40, locked: undefined })
      }
      for (const w of circuit.wires) {
        if (isTerminalEnd(w.a) && isTerminalEnd(w.b) && map.has(w.a.componentId) && map.has(w.b.componentId)) {
          c.wires.push({
            ...structuredClone(w), id: uid('w'),
            a: { componentId: map.get(w.a.componentId)!, terminal: w.a.terminal },
            b: { componentId: map.get(w.b.componentId)!, terminal: w.b.terminal },
            bends: w.bends.map((p) => ({ x: p.x + 40, y: p.y + 40 })),
          })
        }
      }
      return c
    })
    set({ selection: { ...emptySel(), components: [...map.values()] } })
  },
  deleteSelection: () => {
    const { selection, circuit } = get()
    const delComps = new Set(circuit.components.filter((c) => selection.components.includes(c.id) && !c.locked?.delete).map((c) => c.id))
    const delWires = new Set(circuit.wires.filter((w) => selection.wires.includes(w.id) && !w.locked).map((w) => w.id))
    if (!delComps.size && !delWires.size && !selection.annotations.length) return
    get().commit((c) => {
      // wires attached to deleted components keep their geometry but become free (unplugged) ends
      c.wires = c.wires.filter((w) => !delWires.has(w.id)).map((w) => {
        const fix = (e: WireEnd): WireEnd => (isTerminalEnd(e) && delComps.has(e.componentId) ? endPosition(circuit, e) : e)
        return { ...w, a: fix(w.a), b: fix(w.b) }
      }).filter((w) => isTerminalEnd(w.a) || isTerminalEnd(w.b))
      c.components = c.components.filter((x) => !delComps.has(x.id))
      c.annotations = (c.annotations ?? []).filter((a) => !selection.annotations.includes(a.id))
      return c
    })
    // give deleted components back to the palette
    const pal = get().palette
    if (pal) {
      const next = { ...pal }
      for (const comp of circuit.components) if (delComps.has(comp.id)) {
        const k = paletteKey(comp)
        if (k in next) next[k] += 1
      }
      set({ palette: next })
    }
    set({ selection: emptySel() })
  },
  addWire: (a, b, bends) => {
    if (isTerminalEnd(a) && isTerminalEnd(b) && a.componentId === b.componentId && a.terminal === b.terminal) return null
    const id = uid('w')
    const route = bends ?? autoRoute(get().circuit, a, b)
    get().commit((c) => { c.wires.push({ id, a, b, bends: route, color: '#38bdf8' }); return c })
    return id
  },
  splitWire: (wireId, x, y) => {
    const w = get().circuit.wires.find((q) => q.id === wireId)
    if (!w) return null
    const jid = uid('jn')
    get().commit((c) => {
      const idx = c.wires.findIndex((q) => q.id === wireId)
      const old = c.wires[idx]
      const jLabel = nextLabel(c, 'junction')
      c.components.push({ id: jid, type: 'junction', label: jLabel, x: snap(x), y: snap(y), rotation: 0, params: {}, fault: 'none' })
      c.wires.splice(idx, 1,
        { ...old, id: uid('w'), b: { componentId: jid, terminal: 'j' }, bends: [] },
        { ...old, id: uid('w'), a: { componentId: jid, terminal: 'j' }, bends: [] })
      return c
    })
    return jid
  },
  updateComponent: (id, patch) => get().commit((c) => {
    const comp = c.components.find((x) => x.id === id)
    if (comp) Object.assign(comp, patch)
    return c
  }),
  setParam: (id, key, value) => get().commit((c) => {
    const comp = c.components.find((x) => x.id === id)
    if (comp && !comp.locked?.edit) comp.params = { ...comp.params, [key]: value }
    return c
  }),
  updateWire: (id, patch) => get().commit((c) => {
    const w = c.wires.find((x) => x.id === id)
    if (w) Object.assign(w, patch)
    return c
  }),
  addAnnotation: (a) => get().commit((c) => { c.annotations = [...(c.annotations ?? []), { ...a, id: uid('an') }]; return c }),
  removeAnnotation: (id) => get().commit((c) => { c.annotations = (c.annotations ?? []).filter((a) => a.id !== id); return c }),
  setPowered: (p) => set({ powered: p }),
  setMode: (m) => set({ mode: m }),
  setMeter: (patch) => set((s) => ({ meter: { ...s.meter, ...patch } })),
  toggleFaultMark: (id) => set((s) => ({ faultMarks: s.faultMarks.includes(id) ? s.faultMarks.filter((x) => x !== id) : [...s.faultMarks, id] })),
  autoArrange: () => get().commit((c) => {
    // Arrange non-junction components on a grid (row-major), keeping electrical connections intact.
    const movable = c.components.filter((x) => !x.locked?.move && x.type !== 'junction')
    const cols = Math.max(2, Math.ceil(Math.sqrt(movable.length)))
    movable.forEach((comp, i) => {
      comp.x = 160 + (i % cols) * 180
      comp.y = 140 + Math.floor(i / cols) * 160
    })
    for (const w of c.wires) w.bends = []
    return c
  }),
  setPalette: (p) => set({ palette: p }),
  toggleGrid: () => set((s) => ({ showGrid: !s.showGrid })),
  toggleSnap: () => set((s) => ({ snapOn: !s.snapOn })),
  fitRequest: 0,
  requestFit: () => set((s) => ({ fitRequest: s.fitRequest + 1 })),
}))

export function paletteKey(c: Pick<CircuitComponent, 'type' | 'params'>): string {
  const p = c.params
  const v = p.resistance ?? p.voltage ?? p.current ?? ''
  return `${c.type}:${v}`
}
