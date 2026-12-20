// Interactive SVG schematic editor. Electrical meaning comes only from wires attached to terminals;
// screen geometry (crossings, bends) never creates connections.
import { useEffect, useMemo, useRef, useState } from 'react'
import {
  type Annotation, type Circuit, type CircuitComponent, type ComponentType, type WireEnd,
  GRID, TERMINAL_DEFS, endPosition, isTerminalEnd, primaryValueText, rotatePoint, terminalKey, terminalPosition, wirePath,
} from './model'
import { solve } from './solver'
import { snap, useEditor } from './store'
import { type SymbolStyle, ComponentSymbol } from './symbols'
import { attachPoints, wireCurrents } from './topology'

type Pt = { x: number; y: number }

export interface Backdrop { href: string; x: number; y: number; w: number; h: number; opacity: number }

interface Props {
  className?: string
  /** structural editing (move / wire / delete). Analysis-only views pass false. */
  editable?: boolean
  onIdentify?: (componentId: string) => void
  identifyPicks?: string[]
  highlight?: string[]
  backdrop?: Backdrop | null
  showCurrents?: boolean
  showValues?: boolean
  symbolStyle?: SymbolStyle
  keyboard?: boolean
}

type Drag =
  | { kind: 'move'; start: Pt; ids: string[]; orig: Map<string, Pt>; bends: Map<string, Pt[]>; moved: boolean }
  | { kind: 'pan'; startScreen: Pt; startView: { x: number; y: number } }
  | { kind: 'box'; start: Pt; cur: Pt; additive: boolean }
  | { kind: 'wire'; from: WireEnd; fromKey: string; cur: Pt }
  | { kind: 'bend'; wireId: string; idx: number; moved: boolean }
  | { kind: 'endpoint'; wireId: string; side: 'a' | 'b'; cur: Pt; moved: boolean }
  | { kind: 'probe'; which: 'red' | 'black'; cur: Pt }
  | { kind: 'draw'; tool: 'arrow' | 'circle' | 'rect' | 'path'; points: Pt[] }

const SNAP_R = 18
const ANNOT_COLOR = '#f472b6'

function distToSeg(p: Pt, a: Pt, b: Pt) {
  const dx = b.x - a.x, dy = b.y - a.y
  const L = dx * dx + dy * dy
  const t = L ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / L)) : 0
  const q = { x: a.x + t * dx, y: a.y + t * dy }
  return { d: Math.hypot(p.x - q.x, p.y - q.y), q }
}

export function circuitBounds(c: Circuit): { x0: number; y0: number; x1: number; y1: number } | null {
  const pts: Pt[] = []
  for (const comp of c.components) for (const t of TERMINAL_DEFS[comp.type] ?? []) pts.push(terminalPosition(comp, t.id))
  for (const comp of c.components) pts.push({ x: comp.x, y: comp.y })
  for (const w of c.wires) { pts.push(...w.bends); if (!isTerminalEnd(w.a)) pts.push(w.a); if (!isTerminalEnd(w.b)) pts.push(w.b) }
  if (!pts.length) return null
  return {
    x0: Math.min(...pts.map((p) => p.x)) - 40, y0: Math.min(...pts.map((p) => p.y)) - 40,
    x1: Math.max(...pts.map((p) => p.x)) + 40, y1: Math.max(...pts.map((p) => p.y)) + 40,
  }
}

export default function CircuitCanvas({
  className = '', editable = true, onIdentify, identifyPicks = [], highlight = [], backdrop, showCurrents = true,
  showValues = true, symbolStyle = 'ansi', keyboard = true,
}: Props) {
  const s = useEditor()
  const { circuit, selection, tool, view, powered, meter, faultMarks } = s
  const svgRef = useRef<SVGSVGElement>(null)
  const [drag, setDrag] = useState<Drag | null>(null)
  const [hoverKey, setHoverKey] = useState<string | null>(null)
  const [size, setSize] = useState({ w: 800, h: 600 })
  const pointers = useRef(new Map<number, Pt>())
  const pinch = useRef<{ d0: number; zoom0: number; world: Pt } | null>(null)
  const lastTap = useRef<{ id: string; t: number } | null>(null)

  const res = useMemo(() => solve(circuit, { powered }), [circuit, powered])
  const flows = useMemo(() => (res.status === 'ok' ? wireCurrents(circuit, res) : {}), [circuit, res])
  const points = useMemo(() => attachPoints(circuit), [circuit])
  const pointByKey = useMemo(() => new Map(points.map((p) => [p.key, p])), [points])

  // ------------------------------------------------------------------ sizing & fit
  useEffect(() => {
    const el = svgRef.current
    if (!el) return
    const ro = new ResizeObserver(() => {
      const r = el.getBoundingClientRect()
      setSize({ w: r.width, h: r.height })
    })
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  const fit = () => {
    const b = circuitBounds(useEditor.getState().circuit)
    const el = svgRef.current
    if (!b || !el) return
    const r = el.getBoundingClientRect()
    if (r.width < 10) return
    const zoom = Math.min(2, Math.max(0.25, Math.min(r.width / (b.x1 - b.x0), r.height / (b.y1 - b.y0)) * 0.92))
    s.setView({ zoom, x: r.width / 2 - ((b.x0 + b.x1) / 2) * zoom, y: r.height / 2 - ((b.y0 + b.y1) / 2) * zoom })
  }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { fit() }, [s.fitRequest, size.w > 10])

  // ------------------------------------------------------------------ coordinates
  const toWorld = (clientX: number, clientY: number): Pt => {
    const r = svgRef.current!.getBoundingClientRect()
    return { x: (clientX - r.left - view.x) / view.zoom, y: (clientY - r.top - view.y) / view.zoom }
  }
  const nearestPoint = (p: Pt, exclude?: string): string | null => {
    let best: string | null = null, bd = SNAP_R / Math.min(1, view.zoom)
    for (const q of points) {
      if (q.key === exclude) continue
      const d = Math.hypot(q.x - p.x, q.y - p.y)
      if (d < bd) { bd = d; best = q.key }
    }
    return best
  }
  const nearestWire = (p: Pt, excludeWire?: string): { id: string; q: Pt } | null => {
    let best: { id: string; q: Pt } | null = null, bd = 9 / Math.min(1, view.zoom)
    for (const w of circuit.wires) {
      if (w.id === excludeWire) continue
      const pts = wirePath(circuit, w)
      for (let i = 1; i < pts.length; i++) {
        const { d, q } = distToSeg(p, pts[i - 1], pts[i])
        if (d < bd) { bd = d; best = { id: w.id, q } }
      }
    }
    return best
  }
  const endFromKey = (key: string): WireEnd | null => {
    if (key.startsWith('wire:')) return null
    const [componentId, terminal] = key.split(':')
    return { componentId, terminal }
  }

  // ------------------------------------------------------------------ keyboard
  useEffect(() => {
    if (!keyboard) return
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable)) return
      const st = useEditor.getState()
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); if (e.shiftKey) st.redo(); else st.undo() }
      else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') { e.preventDefault(); st.redo() }
      else if (!editable) return
      else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'd') { e.preventDefault(); st.duplicateSelection() }
      else if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); st.deleteSelection() }
      else if (e.key.toLowerCase() === 'r' && !e.ctrlKey) st.rotateSelection()
      else if (e.key === 'Escape') { st.clearSelection(); setDrag(null) }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [keyboard, editable])

  // ------------------------------------------------------------------ pointer handling
  const capture = (e: React.PointerEvent) => { try { svgRef.current?.setPointerCapture(e.pointerId) } catch { /* ignore */ } }

  const startPinchIfTwo = () => {
    if (pointers.current.size !== 2) return false
    const [a, b] = [...pointers.current.values()]
    const r = svgRef.current!.getBoundingClientRect()
    const cx = (a.x + b.x) / 2 - r.left, cy = (a.y + b.y) / 2 - r.top
    pinch.current = { d0: Math.hypot(a.x - b.x, a.y - b.y), zoom0: view.zoom, world: { x: (cx - view.x) / view.zoom, y: (cy - view.y) / view.zoom } }
    setDrag(null)
    return true
  }

  const onBackgroundDown = (e: React.PointerEvent) => {
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
    capture(e)
    if (startPinchIfTwo()) return
    const p = toWorld(e.clientX, e.clientY)
    if (['arrow', 'circle', 'rect', 'path'].includes(tool)) {
      setDrag({ kind: 'draw', tool: tool as 'arrow', points: [p] })
      return
    }
    if (tool === 'text') {
      const text = window.prompt('輸入標註文字')
      if (text) s.addAnnotation({ kind: 'text', points: [p], text, color: ANNOT_COLOR })
      return
    }
    if (tool === 'plus' || tool === 'minus') { placeSign(p, tool); return }
    if (tool === 'wire' && editable) {
      const hit = nearestWire(p)
      if (hit) { startBranch(hit.id, hit.q); return }
    }
    const panGesture = tool === 'pan' || e.button === 1 || e.pointerType === 'touch'
    if (panGesture) setDrag({ kind: 'pan', startScreen: { x: e.clientX, y: e.clientY }, startView: { x: view.x, y: view.y } })
    else {
      if (!e.shiftKey) s.clearSelection()
      if (tool === 'select') setDrag({ kind: 'box', start: p, cur: p, additive: e.shiftKey })
    }
  }

  const placeSign = (p: Pt, kind: 'plus' | 'minus') => {
    let best: { cid: string; term: string; d: number } | null = null
    for (const c of circuit.components) {
      const defs = TERMINAL_DEFS[c.type]
      if (defs.length !== 2) continue
      for (const t of defs) {
        const tp = terminalPosition(c, t.id)
        // the mark sits beside the terminal, halfway toward the body
        const mid = { x: (tp.x * 2 + c.x) / 3, y: (tp.y * 2 + c.y) / 3 }
        const d = Math.hypot(mid.x - p.x, mid.y - p.y)
        if (d < 45 && (!best || d < best.d)) best = { cid: c.id, term: t.id, d }
      }
    }
    const existing = (circuit.annotations ?? []).filter((a) => a.kind === kind && best && a.targetComponentId === best.cid)
    s.commit((c) => {
      c.annotations = (c.annotations ?? []).filter((a) => !existing.some((x) => x.id === a.id))
      c.annotations.push({ id: `an${Math.random().toString(36).slice(2, 8)}`, kind, points: [p], color: ANNOT_COLOR,
        targetComponentId: best?.cid, targetTerminal: best?.term })
      return c
    })
  }

  const startBranch = (wireId: string, q: Pt) => {
    const jid = s.splitWire(wireId, q.x, q.y)
    if (!jid) return
    setDrag({ kind: 'wire', from: { componentId: jid, terminal: 'j' }, fromKey: terminalKey(jid, 'j'), cur: { x: snap(q.x), y: snap(q.y) } })
  }

  const onComponentDown = (e: React.PointerEvent, c: CircuitComponent) => {
    e.stopPropagation()
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
    capture(e)
    if (startPinchIfTwo()) return
    if (tool === 'identify') { onIdentify?.(c.id); return }
    if (tool === 'fault') { s.toggleFaultMark(c.id); return }
    if (tool === 'eraser' || ['arrow', 'circle', 'rect', 'path', 'plus', 'minus', 'text'].includes(tool)) {
      onBackgroundDown(e)
      return
    }
    // double tap toggles switches (works for mouse and touch)
    const now = Date.now()
    if (c.type === 'switch' && lastTap.current?.id === c.id && now - lastTap.current.t < 380) {
      lastTap.current = null
      s.setParam(c.id, 'closed', !c.params.closed)
      return
    }
    lastTap.current = { id: c.id, t: now }
    const already = selection.components.includes(c.id)
    if (e.shiftKey) s.select({ components: [c.id] }, true)
    else if (!already) s.select({ components: [c.id] })
    if (!editable || c.locked?.move) return
    const ids = e.shiftKey ? [...new Set([...selection.components, c.id])] : already ? selection.components : [c.id]
    const movable = ids.filter((id) => !circuit.components.find((x) => x.id === id)?.locked?.move)
    const orig = new Map(circuit.components.filter((x) => movable.includes(x.id)).map((x) => [x.id, { x: x.x, y: x.y }]))
    const bends = new Map<string, Pt[]>()
    for (const w of circuit.wires) {
      const inA = isTerminalEnd(w.a) && orig.has(w.a.componentId)
      const inB = isTerminalEnd(w.b) && orig.has(w.b.componentId)
      if (inA && inB) bends.set(w.id, w.bends.map((b) => ({ ...b })))
    }
    setDrag({ kind: 'move', start: toWorld(e.clientX, e.clientY), ids: movable, orig, bends, moved: false })
  }

  const onTerminalDown = (e: React.PointerEvent, c: CircuitComponent, term: string) => {
    e.stopPropagation()
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
    capture(e)
    const key = terminalKey(c.id, term)
    if (tool === 'identify') { s.select({ terminals: [key] }, true); return }
    if (tool === 'fault') { s.toggleFaultMark(c.id); return }
    if (!editable || !(tool === 'select' || tool === 'wire')) { onComponentDown(e, c); return }
    setDrag({ kind: 'wire', from: { componentId: c.id, terminal: term }, fromKey: key, cur: terminalPosition(c, term) })
  }

  const onWireDown = (e: React.PointerEvent, wireId: string) => {
    e.stopPropagation()
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
    capture(e)
    if (tool === 'fault') { s.toggleFaultMark(wireId); return }
    if (tool === 'identify') return
    if (['arrow', 'circle', 'rect', 'path', 'plus', 'minus', 'text'].includes(tool)) { onBackgroundDown(e); return }
    const w = circuit.wires.find((x) => x.id === wireId)
    if (tool === 'wire' && editable && w) {
      const hit = nearestWire(toWorld(e.clientX, e.clientY))
      if (hit) startBranch(hit.id, hit.q)
      return
    }
    s.select({ wires: [wireId] }, e.shiftKey)
  }

  const onWireDoubleClick = (e: React.MouseEvent, wireId: string) => {
    e.stopPropagation()
    const w = circuit.wires.find((x) => x.id === wireId)
    if (!editable || !w || w.locked) return
    const p = toWorld(e.clientX, e.clientY)
    const path = [endPosition(circuit, w.a), ...w.bends, endPosition(circuit, w.b)]
    let bi = 0, bd = Infinity
    for (let i = 1; i < path.length; i++) { const { d } = distToSeg(p, path[i - 1], path[i]); if (d < bd) { bd = d; bi = i - 1 } }
    s.updateWire(wireId, { bends: [...w.bends.slice(0, bi), { x: snap(p.x), y: snap(p.y) }, ...w.bends.slice(bi)] })
  }

  const onMove = (e: React.PointerEvent) => {
    if (pointers.current.has(e.pointerId)) pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
    if (pinch.current && pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()]
      const r = svgRef.current!.getBoundingClientRect()
      const zoom = Math.min(3, Math.max(0.2, pinch.current.zoom0 * Math.hypot(a.x - b.x, a.y - b.y) / pinch.current.d0))
      const cx = (a.x + b.x) / 2 - r.left, cy = (a.y + b.y) / 2 - r.top
      s.setView({ zoom, x: cx - pinch.current.world.x * zoom, y: cy - pinch.current.world.y * zoom })
      return
    }
    if (!drag) return
    const p = toWorld(e.clientX, e.clientY)
    switch (drag.kind) {
      case 'pan':
        s.setView({ x: drag.startView.x + e.clientX - drag.startScreen.x, y: drag.startView.y + e.clientY - drag.startScreen.y })
        break
      case 'box': setDrag({ ...drag, cur: p }); break
      case 'move': {
        const dx = p.x - drag.start.x, dy = p.y - drag.start.y
        if (!drag.moved && Math.hypot(dx, dy) < 4) return
        if (!drag.moved) { s.checkpoint(); setDrag({ ...drag, moved: true }) }
        const sdx = snap(dx, s.snapOn), sdy = snap(dy, s.snapOn)
        s.live((c) => {
          for (const comp of c.components) {
            const o = drag.orig.get(comp.id)
            if (o) { comp.x = o.x + sdx; comp.y = o.y + sdy }
          }
          for (const w of c.wires) {
            const ob = drag.bends.get(w.id)
            if (ob) w.bends = ob.map((b) => ({ x: b.x + sdx, y: b.y + sdy }))
          }
          return c
        })
        break
      }
      case 'wire': {
        setDrag({ ...drag, cur: p })
        setHoverKey(nearestPoint(p, drag.fromKey))
        break
      }
      case 'endpoint': {
        if (!drag.moved) s.checkpoint()
        const w = circuit.wires.find((x) => x.id === drag.wireId)
        const self = w ? `wire:${w.id}:${drag.side}` : undefined
        setDrag({ ...drag, cur: p, moved: true })
        setHoverKey(nearestPoint(p, self))
        break
      }
      case 'bend': {
        if (!drag.moved) { s.checkpoint(); setDrag({ ...drag, moved: true }) }
        s.live((c) => {
          const w = c.wires.find((x) => x.id === drag.wireId)
          if (w) w.bends[drag.idx] = { x: snap(p.x, s.snapOn), y: snap(p.y, s.snapOn) }
          return c
        })
        break
      }
      case 'probe': {
        setDrag({ ...drag, cur: p })
        setHoverKey(nearestPoint(p))
        break
      }
      case 'draw': {
        const pts = drag.tool === 'path' ? [...drag.points, p] : [drag.points[0], p]
        setDrag({ ...drag, points: pts })
        break
      }
    }
  }

  const finishWire = (from: WireEnd, fromKey: string, p: Pt, dragDist: number) => {
    const key = nearestPoint(p, fromKey)
    if (key) {
      const end = endFromKey(key)
      if (end) { s.addWire(from, end); return }
      // dropped on a free wire end → attach that wire end to our terminal instead
      const [, wid, side] = key.split(':')
      if (isTerminalEnd(from)) s.updateWire(wid, { [side]: from })
      return
    }
    const hit = nearestWire(p)
    if (hit) {
      const jid = s.splitWire(hit.id, hit.q.x, hit.q.y)
      if (jid) s.addWire(from, { componentId: jid, terminal: 'j' })
      return
    }
    if (dragDist > 30) s.addWire(from, { x: snap(p.x), y: snap(p.y) })
  }

  const onUp = (e: React.PointerEvent) => {
    pointers.current.delete(e.pointerId)
    if (pinch.current) { if (pointers.current.size < 2) pinch.current = null; return }
    if (!drag) return
    const p = toWorld(e.clientX, e.clientY)
    switch (drag.kind) {
      case 'box': {
        const x0 = Math.min(drag.start.x, p.x), x1 = Math.max(drag.start.x, p.x)
        const y0 = Math.min(drag.start.y, p.y), y1 = Math.max(drag.start.y, p.y)
        if (x1 - x0 > 4 || y1 - y0 > 4) {
          const inside = (q: Pt) => q.x >= x0 && q.x <= x1 && q.y >= y0 && q.y <= y1
          const comps = circuit.components.filter((c) => inside(c)).map((c) => c.id)
          const wires = circuit.wires.filter((w) => inside(endPosition(circuit, w.a)) && inside(endPosition(circuit, w.b))).map((w) => w.id)
          s.select({ components: comps, wires }, drag.additive)
        }
        break
      }
      case 'wire': {
        const start = pointByKey.get(drag.fromKey)
        finishWire(drag.from, drag.fromKey, p, start ? Math.hypot(p.x - start.x, p.y - start.y) : 99)
        break
      }
      case 'endpoint': {
        if (!drag.moved) break
        const w = circuit.wires.find((x) => x.id === drag.wireId)
        if (!w) break
        const key = nearestPoint(p, `wire:${w.id}:${drag.side}`)
        const end = key ? endFromKey(key) : null
        const other = drag.side === 'a' ? w.b : w.a
        const newEnd: WireEnd = end ?? { x: snap(p.x), y: snap(p.y) }
        if (isTerminalEnd(newEnd) && isTerminalEnd(other) && newEnd.componentId === other.componentId && newEnd.terminal === other.terminal) break
        s.live((c) => {
          const ww = c.wires.find((x) => x.id === drag.wireId)
          if (ww) ww[drag.side] = newEnd
          // a wire with no attached end at all is just debris
          c.wires = c.wires.filter((x) => isTerminalEnd(x.a) || isTerminalEnd(x.b))
          return c
        })
        break
      }
      case 'probe': {
        const key = nearestPoint(p)
        const q = key ? pointByKey.get(key)! : p
        s.setMeter({ [drag.which]: { key, x: q.x, y: q.y } })
        break
      }
      case 'draw': {
        const pts = drag.points
        const a = pts[0], b = pts[pts.length - 1]
        if (Math.hypot(b.x - a.x, b.y - a.y) < 8) break
        if (drag.tool === 'arrow') s.addAnnotation(resolveArrow(circuit, a, b))
        else s.addAnnotation({ kind: drag.tool, points: drag.tool === 'path' ? pts : [a, b], color: ANNOT_COLOR })
        break
      }
    }
    setDrag(null)
    setHoverKey(null)
  }

  const onWheel = (e: React.WheelEvent) => {
    const r = svgRef.current!.getBoundingClientRect()
    const mx = e.clientX - r.left, my = e.clientY - r.top
    const zoom = Math.min(3, Math.max(0.2, view.zoom * Math.exp(-e.deltaY * 0.0015)))
    const wx = (mx - view.x) / view.zoom, wy = (my - view.y) / view.zoom
    s.setView({ zoom, x: mx - wx * zoom, y: my - wy * zoom })
  }

  const onDrop = (e: React.DragEvent) => {
    const type = e.dataTransfer.getData('application/x-circuit-component') as ComponentType
    if (!type || !editable) return
    e.preventDefault()
    const p = toWorld(e.clientX, e.clientY)
    s.addComponent(type, p.x, p.y)
  }

  // ------------------------------------------------------------------ render helpers
  const selectedComp = new Set(selection.components)
  const selectedWire = new Set(selection.wires)
  const selectedTerm = new Set(selection.terminals)
  const hl = new Set(highlight)
  const picks = new Set(identifyPicks)
  const marks = new Set(faultMarks)
  const ok = powered && res.status === 'ok'

  const gridId = 'grid-pattern'
  const worldW = size.w / view.zoom, worldH = size.h / view.zoom
  const wx0 = -view.x / view.zoom, wy0 = -view.y / view.zoom

  // parked bottom-left: the multimeter panel overlays the bottom-right corner
  const probeLeadOrigin = { x: wx0 + 30 / view.zoom, y: wy0 + worldH + 10 / view.zoom }
  const probePos = (which: 'red' | 'black'): Pt => {
    if (drag?.kind === 'probe' && drag.which === which) return drag.cur
    const tip = meter[which]
    if (tip.key) { const q = pointByKey.get(tip.key); if (q) return q }
    if (tip.x || tip.y) return tip
    return { x: wx0 + (which === 'red' ? 110 : 60) / view.zoom, y: wy0 + worldH - 60 / view.zoom }
  }

  const draggingWireEnd = drag?.kind === 'wire' || drag?.kind === 'endpoint' || drag?.kind === 'probe'

  return (
    <svg
      ref={svgRef}
      className={`circuit-svg h-full w-full bg-ink-950 ${className}`}
      onPointerDown={onBackgroundDown}
      onPointerMove={onMove}
      onPointerUp={onUp}
      onPointerCancel={onUp}
      onWheel={onWheel}
      onDragOver={(e) => { if (editable) e.preventDefault() }}
      onDrop={onDrop}
      data-testid="circuit-canvas"
    >
      <defs>
        <pattern id={gridId} width={GRID} height={GRID} patternUnits="userSpaceOnUse">
          <circle cx={0} cy={0} r={0.9} fill="#22314f" />
        </pattern>
        <marker id="arrowhead" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
          <path d="M0,0 L10,5 L0,10 z" fill={ANNOT_COLOR} />
        </marker>
      </defs>
      <g transform={`translate(${view.x},${view.y}) scale(${view.zoom})`}>
        {s.showGrid && <rect x={wx0} y={wy0} width={worldW} height={worldH} fill={`url(#${gridId})`} pointerEvents="none" />}
        {backdrop && <image href={backdrop.href} x={backdrop.x} y={backdrop.y} width={backdrop.w} height={backdrop.h} opacity={backdrop.opacity} preserveAspectRatio="none" pointerEvents="none" />}

        {/* wires */}
        {circuit.wires.map((w) => {
          const pts = wirePath(circuit, w)
          const d = pts.map((p, i) => `${i ? 'L' : 'M'}${p.x},${p.y}`).join(' ')
          const sel = selectedWire.has(w.id)
          const flow = flows[w.id] ?? 0
          const flowPts = flow < 0 ? [...pts].reverse() : pts
          const fd = flowPts.map((p, i) => `${i ? 'L' : 'M'}${p.x},${p.y}`).join(' ')
          const speed = Math.max(0.25, 2.4 - Math.log10(1 + Math.abs(flow) * 1000) * 0.55)
          return (
            <g key={w.id}>
              <path d={d} stroke="transparent" strokeWidth={14} fill="none" onPointerDown={(e) => onWireDown(e, w.id)} onDoubleClick={(e) => onWireDoubleClick(e, w.id)} style={{ cursor: 'pointer' }} />
              <path d={d} stroke={marks.has(w.id) ? '#fb7185' : sel ? '#5eead4' : (w.color ?? '#38bdf8')} strokeWidth={sel ? 3.4 : 2.4} fill="none" strokeLinejoin="round" pointerEvents="none" />
              {showCurrents && ok && Math.abs(flow) > 1e-7 && (
                <path d={fd} stroke="#fde68a" strokeWidth={2.4} fill="none" className="wire-flow" style={{ animationDuration: `${speed}s` }} pointerEvents="none" />
              )}
              {w.label && <text x={(pts[0].x + pts[pts.length - 1].x) / 2} y={(pts[0].y + pts[pts.length - 1].y) / 2 - 6} fill="#93c5fd" fontSize={11} textAnchor="middle" pointerEvents="none">{w.label}</text>}
              {(['a', 'b'] as const).map((side) => !isTerminalEnd(w[side]) && (
                <circle key={side} cx={(w[side] as Pt).x} cy={(w[side] as Pt).y} r={5} fill="#0b1220" stroke="#f59e0b" strokeWidth={2} pointerEvents="none" />
              ))}
            </g>
          )
        })}

        {/* rubber-band wire while dragging an endpoint */}
        {drag?.kind === 'endpoint' && drag.moved && (() => {
          const w = circuit.wires.find((x) => x.id === drag.wireId)
          if (!w) return null
          const other = endPosition(circuit, drag.side === 'a' ? w.b : w.a)
          return <line x1={other.x} y1={other.y} x2={drag.cur.x} y2={drag.cur.y} stroke="#5eead4" strokeDasharray="5 4" strokeWidth={2} pointerEvents="none" />
        })()}

        {/* components */}
        {circuit.components.filter((c) => !c.hidden).map((c) => {
          const r = res.components[c.id]
          const sel = selectedComp.has(c.id)
          const fault = marks.has(c.id)
          const stroke = fault ? '#fb7185' : picks.has(c.id) ? '#facc15' : sel ? '#5eead4' : hl.has(c.id) ? '#fbbf24' : '#e2e8f0'
          const rated = Number(c.params.ratedPower ?? 0)
          const glow = c.type === 'lamp' && ok && r && rated > 0 ? Math.min(1, Math.abs(r.power) / rated) : 0
          const labelOff = rotatePoint(0, c.type === 'junction' || c.type === 'testpoint' ? -14 : -30, c.rotation)
          const vertical = c.rotation % 180 !== 0
          const lx = c.x + (vertical ? Math.abs(labelOff.x) + 4 : 0)
          const ly = c.y + (vertical ? 4 : labelOff.y)
          const value = showValues ? primaryValueText(c) : ''
          const showI = showCurrents && ok && r && TERMINAL_DEFS[c.type].length === 2 && c.type !== 'junction' && Math.abs(r.current) > 1e-9
          return (
            <g key={c.id} data-testid={`comp-${c.label}`}>
              <g transform={`translate(${c.x},${c.y}) rotate(${c.rotation})`} onPointerDown={(e) => onComponentDown(e, c)} style={{ cursor: c.locked?.move ? 'default' : 'move' }}>
                <rect x={-40} y={-22} width={80} height={44} fill="transparent" />
                {(sel || picks.has(c.id) || fault) && <rect x={-44} y={-26} width={88} height={52} rx={8} fill="none" stroke={stroke} strokeDasharray="4 3" strokeWidth={1.4} />}
                <ComponentSymbol c={c} style={symbolStyle} stroke={stroke} glow={glow} broken={!!c.params.blown} />
              </g>
              {c.type !== 'junction' ? (
                <text x={lx} y={ly} fill={stroke} fontSize={12} fontWeight={600} textAnchor={vertical ? 'start' : 'middle'} pointerEvents="none">
                  {c.label}{value && <tspan fill="#94a3b8" fontWeight={400}>{` ${value}`}</tspan>}
                </text>
              ) : (s.mode === 'teach' && c.label && !c.label.startsWith('jn') && (
                <text x={c.x} y={c.y - 10} fill="#94a3b8" fontSize={10} textAnchor="middle" pointerEvents="none">{c.label}</text>
              ))}
              {showI && (
                <text x={lx} y={ly + (vertical ? 15 : 52)} fill="#fde68a" fontSize={10.5} textAnchor={vertical ? 'start' : 'middle'} pointerEvents="none">
                  {fmtSI(Math.abs(r.current), 'A')} · {fmtSI(Math.abs(r.voltage), 'V')}
                </text>
              )}
              {/* terminals */}
              {TERMINAL_DEFS[c.type].map((t) => {
                const p = terminalPosition(c, t.id)
                const key = terminalKey(c.id, t.id)
                const hot = hoverKey === key
                const tsel = selectedTerm.has(key)
                const showDot = c.type !== 'junction' || hot || tsel
                const showTermName = !!t.name && c.type !== 'dc_source' && c.type !== 'battery' && c.type !== 'ground' && (hot || tsel || (s.mode === 'teach' && (tool === 'wire' || tool === 'identify' || draggingWireEnd)))
                return (
                  <g key={t.id}>
                    <circle cx={p.x} cy={p.y} r={11} fill="transparent" onPointerDown={(e) => onTerminalDown(e, c, t.id)} style={{ cursor: 'crosshair' }} data-testid={`term-${c.label}-${t.id}`} />
                    {showDot && <circle cx={p.x} cy={p.y} r={hot || tsel ? 6.5 : 3.2} fill={tsel ? '#a78bfa' : hot ? '#5eead4' : '#0b1220'} stroke={hot ? '#5eead4' : '#64748b'} strokeWidth={1.5} pointerEvents="none" />}
                    {showTermName && <text x={p.x + (vertical ? 10 : 0)} y={p.y + (vertical ? 3 : 14)} fill={hot || tsel ? '#5eead4' : '#64748b'} fontSize={9.5} textAnchor={vertical ? 'start' : 'middle'} pointerEvents="none">{t.name}</text>}
                  </g>
                )
              })}
            </g>
          )
        })}

        {/* dangling free wire ends are always directly draggable (e.g. L19) without selecting the wire first */}
        {editable && circuit.wires.filter((w) => !w.locked && !selectedWire.has(w.id)).map((w) => (
          (['a', 'b'] as const).map((side) => !isTerminalEnd(w[side]) && (() => {
            const p = drag?.kind === 'endpoint' && drag.wireId === w.id && drag.side === side ? drag.cur : endPosition(circuit, w[side])
            return (
              <circle key={`free-${w.id}-${side}`} cx={p.x} cy={p.y} r={9} fill="#f59e0b" fillOpacity={0.25} stroke="#f59e0b" strokeWidth={2}
                style={{ cursor: 'grab' }} data-testid={`wire-end-${w.id}-${side}`}
                onPointerDown={(e) => { e.stopPropagation(); capture(e); s.select({ wires: [w.id] }); setDrag({ kind: 'endpoint', wireId: w.id, side, cur: p, moved: false }) }} />
            )
          })())
        ))}

        {/* handles of selected wires sit above components so a wire end on a terminal can be unplugged */}
        {editable && circuit.wires.filter((w) => selectedWire.has(w.id) && !w.locked).map((w) => (
          <g key={`handles-${w.id}`}>
            {w.bends.map((b, i) => (
              <rect key={i} x={b.x - 5} y={b.y - 5} width={10} height={10} fill="#0b1220" stroke="#5eead4" strokeWidth={2}
                style={{ cursor: 'move' }}
                onPointerDown={(e) => { e.stopPropagation(); capture(e); setDrag({ kind: 'bend', wireId: w.id, idx: i, moved: false }) }}
                onDoubleClick={(e) => { e.stopPropagation(); s.updateWire(w.id, { bends: w.bends.filter((_, j) => j !== i) }) }} />
            ))}
            {(['a', 'b'] as const).map((side) => {
              const p = drag?.kind === 'endpoint' && drag.wireId === w.id && drag.side === side ? drag.cur : endPosition(circuit, w[side])
              return (
                <circle key={`h${side}`} cx={p.x} cy={p.y} r={7} fill="#5eead4" fillOpacity={0.35} stroke="#5eead4" strokeWidth={2}
                  style={{ cursor: 'grab' }} data-testid={`wire-end-${w.id}-${side}`}
                  onPointerDown={(e) => { e.stopPropagation(); capture(e); setDrag({ kind: 'endpoint', wireId: w.id, side, cur: p, moved: false }) }} />
              )
            })}
          </g>
        ))}

        {/* annotations */}
        {(circuit.annotations ?? []).map((a) => (
          <AnnotationShape key={a.id} a={a} selected={selection.annotations.includes(a.id)}
            onDown={(e) => {
              e.stopPropagation()
              if (tool === 'eraser') s.removeAnnotation(a.id)
              else if (tool === 'select') s.select({ annotations: [a.id] }, e.shiftKey)
            }} />
        ))}
        {drag?.kind === 'draw' && <AnnotationShape a={{ id: 'tmp', kind: drag.tool, points: drag.tool === 'path' ? drag.points : [drag.points[0], drag.points[drag.points.length - 1]], color: ANNOT_COLOR }} selected={false} onDown={() => {}} />}

        {/* in-progress wire */}
        {drag?.kind === 'wire' && (() => {
          const a = pointByKey.get(drag.fromKey) ?? drag.cur
          const b = hoverKey ? pointByKey.get(hoverKey) ?? drag.cur : drag.cur
          return <path d={`M${a.x},${a.y} L${b.x},${a.y} L${b.x},${b.y}`} stroke="#5eead4" strokeWidth={2.4} strokeDasharray="6 4" fill="none" pointerEvents="none" />
        })()}
        {draggingWireEnd && hoverKey && pointByKey.get(hoverKey) && (
          <circle cx={pointByKey.get(hoverKey)!.x} cy={pointByKey.get(hoverKey)!.y} r={12} fill="none" stroke="#5eead4" strokeWidth={2} pointerEvents="none" />
        )}

        {/* box selection */}
        {drag?.kind === 'box' && (
          <rect x={Math.min(drag.start.x, drag.cur.x)} y={Math.min(drag.start.y, drag.cur.y)} width={Math.abs(drag.cur.x - drag.start.x)} height={Math.abs(drag.cur.y - drag.start.y)}
            fill="#14b8a6" fillOpacity={0.08} stroke="#14b8a6" strokeDasharray="4 3" pointerEvents="none" />
        )}

        {/* multimeter probes */}
        {meter.visible && (['black', 'red'] as const).map((which) => {
          const p = probePos(which)
          const col = which === 'red' ? '#ef4444' : '#94a3b8'
          return (
            <g key={which} data-testid={`probe-${which}`}>
              <path d={`M${probeLeadOrigin.x},${probeLeadOrigin.y} Q${(probeLeadOrigin.x + p.x) / 2},${Math.max(probeLeadOrigin.y, p.y) + 60} ${p.x},${p.y + 26}`} stroke={col} strokeWidth={2.5} fill="none" opacity={0.8} pointerEvents="none" />
              <g transform={`translate(${p.x},${p.y})`} style={{ cursor: 'grab' }}
                onPointerDown={(e) => { e.stopPropagation(); capture(e); setDrag({ kind: 'probe', which, cur: p }) }}>
                <circle r={16} fill="transparent" />
                <line x1={0} y1={0} x2={0} y2={10} stroke="#e5e7eb" strokeWidth={2} />
                <rect x={-5} y={10} width={10} height={18} rx={3} fill={col} />
                {!meter[which].key && <text x={0} y={-6} fill={col} fontSize={10} fontWeight={600} textAnchor="middle" pointerEvents="none">{which === 'red' ? '紅筆' : '黑筆'}</text>}
                {meter[which].key && <circle r={4} fill={col} stroke="#fff" strokeWidth={1} />}
              </g>
            </g>
          )
        })}
      </g>
    </svg>
  )
}

function AnnotationShape({ a, selected, onDown }: { a: Annotation; selected: boolean; onDown: (e: React.PointerEvent) => void }) {
  const col = selected ? '#5eead4' : a.color ?? ANNOT_COLOR
  const [p0, p1] = [a.points[0], a.points[a.points.length - 1]]
  const common = { onPointerDown: onDown, style: { cursor: 'pointer' } }
  switch (a.kind) {
    case 'arrow':
      return (
        <g {...common}>
          <line x1={p0.x} y1={p0.y} x2={p1.x} y2={p1.y} stroke="transparent" strokeWidth={14} />
          <line x1={p0.x} y1={p0.y} x2={p1.x} y2={p1.y} stroke={col} strokeWidth={2.6} markerEnd="url(#arrowhead)" />
          {a.text && <text x={(p0.x + p1.x) / 2 + 6} y={(p0.y + p1.y) / 2 - 6} fill={col} fontSize={12}>{a.text}</text>}
        </g>
      )
    case 'plus':
    case 'minus':
    case 'label':
      return (
        <g {...common}>
          <circle cx={p0.x} cy={p0.y} r={10} fill="#1f1030" stroke={col} strokeWidth={1.6} />
          <text x={p0.x} y={p0.y + 5} fill={col} fontSize={15} fontWeight={700} textAnchor="middle">{a.kind === 'plus' ? '+' : a.kind === 'minus' ? '−' : a.text}</text>
        </g>
      )
    case 'text':
      return <text {...common} x={p0.x} y={p0.y} fill={col} fontSize={14}>{a.text}</text>
    case 'circle':
      return <ellipse {...common} cx={(p0.x + p1.x) / 2} cy={(p0.y + p1.y) / 2} rx={Math.abs(p1.x - p0.x) / 2} ry={Math.abs(p1.y - p0.y) / 2} fill="none" stroke={col} strokeWidth={2} />
    case 'rect':
      return <rect {...common} x={Math.min(p0.x, p1.x)} y={Math.min(p0.y, p1.y)} width={Math.abs(p1.x - p0.x)} height={Math.abs(p1.y - p0.y)} fill="none" stroke={col} strokeWidth={2} />
    case 'path':
      return <polyline {...common} points={a.points.map((p) => `${p.x},${p.y}`).join(' ')} fill="none" stroke={col} strokeWidth={2} strokeLinecap="round" />
  }
}

/** Arrow annotations are graded by the component they point along, not by pixels. */
export function resolveArrow(circuit: Circuit, a: Pt, b: Pt): Omit<Annotation, 'id'> {
  const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }
  let best: { c: CircuitComponent; d: number } | null = null
  for (const c of circuit.components) {
    if (TERMINAL_DEFS[c.type].length !== 2) continue
    const t0 = terminalPosition(c, TERMINAL_DEFS[c.type][0].id), t1 = terminalPosition(c, TERMINAL_DEFS[c.type][1].id)
    const { d } = distToSeg(mid, t0, t1)
    if (d < 60 && (!best || d < best.d)) best = { c, d }
  }
  if (!best) return { kind: 'arrow', points: [a, b], color: ANNOT_COLOR }
  const defs = TERMINAL_DEFS[best.c.type]
  const t0 = terminalPosition(best.c, defs[0].id), t1 = terminalPosition(best.c, defs[1].id)
  const dot = (b.x - a.x) * (t1.x - t0.x) + (b.y - a.y) * (t1.y - t0.y)
  return { kind: 'arrow', points: [a, b], color: ANNOT_COLOR, targetComponentId: best.c.id, direction: dot >= 0 ? 'a_to_b' : 'b_to_a' }
}

export function fmtSI(v: number, unit: string): string {
  if (!Number.isFinite(v)) return '—'
  const a = Math.abs(v)
  if (a === 0) return `0 ${unit}`
  const table: [number, string][] = [[1e6, 'M'], [1e3, 'k'], [1, ''], [1e-3, 'm'], [1e-6, 'μ'], [1e-9, 'n']]
  for (const [f, p] of table) if (a >= f * 0.9999) return `${+(v / f).toPrecision(3)} ${p}${unit}`
  return `${+(v / 1e-12).toPrecision(3)} p${unit}`
}
