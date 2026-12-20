// DC Modified Nodal Analysis solver — TypeScript twin of backend circuit_solver.py.
import { type Circuit, TERMINAL_DEFS, endKey, terminalKey } from './model'

export const GMIN = 1e-12
export const AMMETER_R = 0.01
export const VOLTMETER_R = 10e6
export const SHORT_RESISTANCE = 0.1
export const OL_RESISTANCE = 40e6

export class UnionFind {
  parent = new Map<string, string>()
  add(x: string) { if (!this.parent.has(x)) this.parent.set(x, x) }
  find(x: string): string {
    this.add(x)
    let r = x
    while (this.parent.get(r) !== r) r = this.parent.get(r)!
    let c = x
    while (this.parent.get(c) !== r) { const n = this.parent.get(c)!; this.parent.set(c, r); c = n }
    return r
  }
  union(a: string, b: string) {
    const ra = this.find(a), rb = this.find(b)
    if (ra !== rb) { if (ra < rb) this.parent.set(rb, ra); else this.parent.set(ra, rb) }
  }
}

export interface Element { kind: 'R' | 'V' | 'I'; cid: string; n1: string; n2: string; value: number }

export interface Issue { code: string; severity: 'info' | 'warning' | 'error'; message: string; componentId?: string; terminal?: string }

export interface ComponentResult { voltage: number; current: number; power: number; ratedPower?: number }

export type SolveStatus = 'ok' | 'open' | 'short_circuit' | 'source_shorted' | 'conflicting_sources' | 'unsolvable' | 'empty'

export interface SolveResult {
  status: SolveStatus
  nodeOf: Record<string, string>
  nodeVoltage: Record<string, number>
  components: Record<string, ComponentResult>
  issues: Issue[]
  closed: boolean
  kclResidual: number
  referenceNode: string | null
}

const num = (v: unknown, d: number) => {
  const n = typeof v === 'number' ? v : typeof v === 'string' ? parseFloat(v) : NaN
  return Number.isFinite(n) ? n : d
}

export function buildConnectivity(circuit: Circuit, powered = true, extraShorts: [string, string][] = []) {
  const uf = new UnionFind()
  const elements: Element[] = []
  const allTerms: string[] = []
  for (const c of circuit.components) {
    for (const t of TERMINAL_DEFS[c.type] ?? []) { const k = terminalKey(c.id, t.id); uf.add(k); allTerms.push(k) }
  }
  for (const w of circuit.wires) {
    if (w.fault === 'open') continue
    const ka = endKey(w, 'a'), kb = endKey(w, 'b')
    uf.union(ka, kb)
    allTerms.push(ka, kb)
  }
  for (const [a, b] of extraShorts) uf.union(a, b)
  for (const c of circuit.components) {
    const terms = TERMINAL_DEFS[c.type] ?? []
    if (terms.length !== 2) continue
    const k1 = terminalKey(c.id, terms[0].id), k2 = terminalKey(c.id, terms[1].id)
    const fault = c.fault ?? 'none'
    const p = c.params
    if (fault === 'open') continue
    if (fault === 'short') { uf.union(k1, k2); continue }
    switch (c.type) {
      case 'resistor': case 'variable_resistor':
        elements.push({ kind: 'R', cid: c.id, n1: k1, n2: k2, value: Math.max(num(p.resistance, 100), 1e-6) }); break
      case 'lamp':
        elements.push({ kind: 'R', cid: c.id, n1: k1, n2: k2, value: Math.max(num(p.resistance, 24), 1e-6) }); break
      case 'switch': if (p.closed) uf.union(k1, k2); break
      case 'fuse': if (!p.blown) uf.union(k1, k2); break
      case 'inductor': uf.union(k1, k2); break
      case 'capacitor': break
      case 'ammeter': elements.push({ kind: 'R', cid: c.id, n1: k1, n2: k2, value: AMMETER_R }); break
      case 'voltmeter': elements.push({ kind: 'R', cid: c.id, n1: k1, n2: k2, value: VOLTMETER_R }); break
      case 'dc_source': case 'battery': {
        if (!powered || p.on === false) break
        const v = num(p.voltage, 12)
        const rint = num(p.internalResistance, 0)
        if (rint > 0) {
          const mid = `${c.id}:__int`
          uf.add(mid)
          elements.push({ kind: 'V', cid: c.id, n1: mid, n2: k2, value: v })
          elements.push({ kind: 'R', cid: `${c.id}#rint`, n1: k1, n2: mid, value: rint })
        } else elements.push({ kind: 'V', cid: c.id, n1: k1, n2: k2, value: v })
        break
      }
      case 'current_source':
        if (powered) elements.push({ kind: 'I', cid: c.id, n1: k1, n2: k2, value: num(p.current, 0.01) })
        break
      default: break
    }
  }
  return { uf, elements, allTerms }
}

/** Dense Gaussian elimination with partial pivoting. Returns null when singular. */
export function linsolve(A: number[][], z: number[]): number[] | null {
  const n = z.length
  const M = A.map((r, i) => [...r, z[i]])
  for (let col = 0; col < n; col++) {
    let piv = col
    for (let r = col + 1; r < n; r++) if (Math.abs(M[r][col]) > Math.abs(M[piv][col])) piv = r
    if (Math.abs(M[piv][col]) < 1e-14) return null
    if (piv !== col) [M[piv], M[col]] = [M[col], M[piv]]
    for (let r = col + 1; r < n; r++) {
      const f = M[r][col] / M[col][col]
      if (f === 0) continue
      for (let k = col; k <= n; k++) M[r][k] -= f * M[col][k]
    }
  }
  const x = new Array(n).fill(0)
  for (let r = n - 1; r >= 0; r--) {
    let s = M[r][n]
    for (let k = r + 1; k < n; k++) s -= M[r][k] * x[k]
    x[r] = s / M[r][r]
  }
  return x
}

export interface SolveOptions { powered?: boolean; meterElements?: Element[]; extraShorts?: [string, string][] }

export function solve(circuit: Circuit, opts: SolveOptions = {}): SolveResult {
  const powered = opts.powered ?? true
  const comps = circuit.components
  const res: SolveResult = { status: 'ok', nodeOf: {}, nodeVoltage: {}, components: {}, issues: [], closed: false, kclResidual: 0, referenceNode: null }
  if (!comps.length) { res.status = 'empty'; return res }
  const { uf, elements, allTerms } = buildConnectivity(circuit, powered, opts.extraShorts)
  for (const m of opts.meterElements ?? []) { uf.add(m.n1); uf.add(m.n2); elements.push(m) }

  const grounds = comps.filter((c) => c.type === 'ground').map((c) => terminalKey(c.id, 'g'))
  for (const g of grounds.slice(1)) uf.union(grounds[0], g)
  const keys = new Set([...allTerms, ...elements.flatMap((e) => [e.n1, e.n2])])
  for (const k of keys) res.nodeOf[k] = uf.find(k)

  const vsrcs = elements.filter((e) => e.kind === 'V')
  let ref: string
  if (grounds.length) ref = uf.find(grounds[0])
  else {
    ref = vsrcs.length ? uf.find(vsrcs[0].n2) : elements.length ? uf.find(elements[0].n2) : Object.values(res.nodeOf)[0]
    res.issues.push({ code: 'no_reference', severity: 'info', message: '電路沒有接地，已自動以電源負極作為 0 V 參考點。' })
  }
  res.referenceNode = ref

  for (const e of vsrcs) {
    if (uf.find(e.n1) === uf.find(e.n2)) {
      res.status = 'source_shorted'
      res.issues.push({ code: 'source_shorted', severity: 'error', componentId: e.cid, message: '理想電壓源兩端被導線直接短路，電流理論上為無限大，無有限解。' })
    }
  }
  if (res.status === 'source_shorted') return res

  const nodeSet = new Set<string>([ref])
  for (const e of elements) { nodeSet.add(uf.find(e.n1)); nodeSet.add(uf.find(e.n2)) }
  const nodes = [...nodeSet].sort()
  const idx = new Map<string, number>()
  nodes.filter((n) => n !== ref).forEach((n, i) => idx.set(n, i))
  const n = idx.size, m = vsrcs.length, size = n + m
  if (size === 0) { res.status = 'open'; return res }
  const A = Array.from({ length: size }, () => new Array(size).fill(0))
  const z = new Array(size).fill(0)
  for (let i = 0; i < n; i++) A[i][i] += GMIN
  const vrow = new Map<number, number>()
  let vi = 0
  elements.forEach((e, k) => {
    const ia = idx.get(uf.find(e.n1)), ib = idx.get(uf.find(e.n2))
    if (e.kind === 'R') {
      const g = 1 / e.value
      if (ia !== undefined) A[ia][ia] += g
      if (ib !== undefined) A[ib][ib] += g
      if (ia !== undefined && ib !== undefined) { A[ia][ib] -= g; A[ib][ia] -= g }
    } else if (e.kind === 'I') {
      if (ia !== undefined) z[ia] += e.value
      if (ib !== undefined) z[ib] -= e.value
    } else {
      const row = n + vi++
      vrow.set(k, row)
      if (ia !== undefined) { A[ia][row] += 1; A[row][ia] += 1 }
      if (ib !== undefined) { A[ib][row] -= 1; A[row][ib] -= 1 }
      z[row] = e.value
    }
  })
  const x = linsolve(A, z)
  if (!x) {
    res.status = m > 1 ? 'conflicting_sources' : 'unsolvable'
    res.issues.push({ code: res.status, severity: 'error', message: m > 1 ? '理想電壓源形成迴路或互相並聯，方程式無唯一解。' : '電路方程式無法求解。' })
    return res
  }
  const volt = (key: string) => { const i = idx.get(uf.find(key)); return i === undefined ? 0 : x[i] }
  for (const nd of nodes) res.nodeVoltage[nd] = volt(nd)

  const branch: Record<string, ComponentResult> = {}
  elements.forEach((e, k) => {
    const v1 = volt(e.n1), v2 = volt(e.n2)
    if (e.kind === 'R') { const i = (v1 - v2) / e.value; branch[e.cid] = { voltage: v1 - v2, current: i, power: (v1 - v2) * i } }
    else if (e.kind === 'V') { const iout = -x[vrow.get(k)!]; branch[e.cid] = { voltage: v1 - v2, current: iout, power: (v1 - v2) * iout } }
    else {
      branch[e.cid] = { voltage: v1 - v2, current: e.value, power: (v1 - v2) * e.value }
      if (Math.abs(v1 - v2) > 1e6) {
        res.status = 'unsolvable'
        res.issues.push({ code: 'current_source_open', severity: 'error', componentId: e.cid, message: '電流源沒有形成閉合迴路（開路）。' })
      }
    }
  })
  // KCL residual
  const inj = new Map<string, number>(nodes.map((nd) => [nd, 0]))
  for (const e of elements) {
    const cur = branch[e.cid]?.current
    if (cur === undefined) continue
    const s = e.kind === 'R' ? -1 : 1
    inj.set(uf.find(e.n1), (inj.get(uf.find(e.n1)) ?? 0) + s * cur)
    inj.set(uf.find(e.n2), (inj.get(uf.find(e.n2)) ?? 0) - s * cur)
  }
  res.kclResidual = Math.max(0, ...[...inj.entries()].filter(([nd]) => nd !== ref).map(([, v]) => Math.abs(v)))
  const branchAll: Record<string, ComponentResult> = Object.fromEntries(Object.entries(branch).map(([k, v]) => [k, { ...v }]))
  for (const cid of Object.keys(branch)) {
    if (!cid.endsWith('#rint')) continue
    const base = cid.slice(0, -5)
    if (branch[base]) {
      const vt = volt(terminalKey(base, 'pos')) - volt(terminalKey(base, 'neg'))
      branch[base].voltage = vt
      branch[base].power = vt * branch[base].current
    }
    delete branch[cid]
  }
  for (const c of comps) {
    const terms = TERMINAL_DEFS[c.type] ?? []
    if (terms.length !== 2) continue
    const v = volt(terminalKey(c.id, terms[0].id)) - volt(terminalKey(c.id, terms[1].id))
    if (branch[c.id]) res.components[c.id] = branch[c.id]
    else {
      res.components[c.id] = { voltage: v, current: 0, power: 0 }
      if (c.type === 'switch' && c.params.closed && (c.fault ?? 'none') === 'none') {
        res.components[c.id].current = idealCurrent(circuit, c.id, 'a', elements, branchAll)
      }
    }
  }
  for (const m of opts.meterElements ?? []) if (branch[m.cid]) res.components[m.cid] = branch[m.cid]
  const srcCur = vsrcs.map((e) => Math.abs(res.components[e.cid]?.current ?? 0))
  res.closed = srcCur.some((i) => i > 1e-9) || (elements.some((e) => e.kind === 'I') && res.status === 'ok')
  for (const e of vsrcs) {
    const cur = Math.abs(res.components[e.cid].current)
    if (cur > 1e-12 && Math.abs(e.value) / cur < SHORT_RESISTANCE) {
      res.status = 'short_circuit'
      res.issues.push({ code: 'short_circuit', severity: 'error', componentId: e.cid, message: `電源外部電阻小於 ${SHORT_RESISTANCE} Ω，形成短路（電流 ${cur.toFixed(1)} A）。` })
    }
  }
  if (res.status === 'ok' && vsrcs.length && !res.closed) {
    res.status = 'open'
    res.issues.push({ code: 'open_circuit', severity: 'warning', message: '電路沒有形成閉合迴路，電源沒有輸出電流。' })
  }
  for (const c of comps) {
    if (!['resistor', 'variable_resistor', 'lamp'].includes(c.type) || !res.components[c.id]) continue
    if (c.params.ratedPower == null) continue
    const rated = num(c.params.ratedPower, 0.25)
    const pw = Math.abs(res.components[c.id].power)
    res.components[c.id].ratedPower = rated
    if (pw > rated * 1.0001) res.issues.push({ code: 'over_power', severity: 'warning', componentId: c.id, message: `${c.label || c.id} 功率 ${pw.toPrecision(3)} W 超過額定 ${rated} W。` })
  }
  const degree = new Map<string, number>()
  for (const e of elements) for (const t of [e.n1, e.n2]) degree.set(uf.find(t), (degree.get(uf.find(t)) ?? 0) + 1)
  for (const c of comps) {
    if (!['resistor', 'variable_resistor', 'lamp', 'dc_source', 'battery'].includes(c.type)) continue
    for (const t of TERMINAL_DEFS[c.type]) {
      const r = uf.find(terminalKey(c.id, t.id))
      if ((degree.get(r) ?? 0) <= 1) {
        const group = Object.entries(res.nodeOf).filter(([k, v]) => v === r && !k.startsWith('wire:'))
        if (group.length <= 1) res.issues.push({ code: 'dangling_terminal', severity: 'info', componentId: c.id, terminal: t.id, message: `${c.label || c.id} 的端子 ${t.name} 沒有連接。` })
      }
    }
  }
  return res
}

function idealCurrent(circuit: Circuit, cid: string, side: string, elements: Element[], branch: Record<string, ComponentResult>): number {
  const sub: Circuit = { ...circuit, components: circuit.components.filter((c) => c.id !== cid) }
  const { uf } = buildConnectivity(sub)
  const sa = uf.find(terminalKey(cid, side))
  const sb = uf.find(terminalKey(cid, side === 'a' ? 'b' : 'a'))
  if (sa === sb) return 0
  let total = 0
  for (const e of elements) {
    const cur = branch[e.cid]?.current
    if (cur === undefined) continue
    const aIn = uf.find(e.n1) === sa, bIn = uf.find(e.n2) === sa
    if (e.kind === 'R') total += (aIn ? -cur : 0) + (bIn ? cur : 0)
    else total += (aIn ? cur : 0) - (bIn ? cur : 0)
  }
  return total
}

export function voltageBetween(res: SolveResult, keyA: string, keyB: string): number | null {
  if (['source_shorted', 'conflicting_sources', 'unsolvable', 'empty'].includes(res.status)) return null
  const na = res.nodeOf[keyA], nb = res.nodeOf[keyB]
  if (na === undefined || nb === undefined) return null
  return (res.nodeVoltage[na] ?? 0) - (res.nodeVoltage[nb] ?? 0)
}

/** Resistance between two terminal keys with sources deactivated. Infinity = no path (OL). */
export function equivalentResistance(circuit: Circuit, keyA: string, keyB: string): number {
  const uf = new UnionFind()
  const rs: [string, string, number][] = []
  for (const c of circuit.components) for (const t of TERMINAL_DEFS[c.type] ?? []) uf.add(terminalKey(c.id, t.id))
  for (const w of circuit.wires) if (w.fault !== 'open') uf.union(endKey(w, 'a'), endKey(w, 'b'))
  for (const c of circuit.components) {
    const terms = TERMINAL_DEFS[c.type] ?? []
    if (terms.length !== 2) continue
    const k1 = terminalKey(c.id, terms[0].id), k2 = terminalKey(c.id, terms[1].id)
    const fault = c.fault ?? 'none'
    if (fault === 'open') continue
    if (fault === 'short') { uf.union(k1, k2); continue }
    const p = c.params
    switch (c.type) {
      case 'resistor': case 'variable_resistor': rs.push([k1, k2, Math.max(num(p.resistance, 100), 1e-6)]); break
      case 'lamp': rs.push([k1, k2, Math.max(num(p.resistance, 24), 1e-6)]); break
      case 'switch': if (p.closed) uf.union(k1, k2); break
      case 'fuse': if (!p.blown) uf.union(k1, k2); break
      case 'inductor': case 'ammeter': uf.union(k1, k2); break
      case 'dc_source': case 'battery': {
        const rint = num(p.internalResistance, 0)
        if (rint > 0) rs.push([k1, k2, rint]); else uf.union(k1, k2)
        break
      }
      default: break
    }
  }
  uf.add(keyA); uf.add(keyB)
  const ra = uf.find(keyA), rb = uf.find(keyB)
  if (ra === rb) return 0
  const nodeSet = new Set<string>([ra, rb])
  for (const [a, b] of rs) { nodeSet.add(uf.find(a)); nodeSet.add(uf.find(b)) }
  const nodes = [...nodeSet].filter((x) => x !== rb).sort()
  const idx = new Map(nodes.map((nd, i) => [nd, i]))
  const A = nodes.map(() => new Array(nodes.length).fill(0))
  const z = new Array(nodes.length).fill(0)
  nodes.forEach((_, i) => { A[i][i] += GMIN })
  for (const [a, b, r] of rs) {
    const g = 1 / r, ia = idx.get(uf.find(a)), ib = idx.get(uf.find(b))
    if (ia !== undefined) A[ia][ia] += g
    if (ib !== undefined) A[ib][ib] += g
    if (ia !== undefined && ib !== undefined) { A[ia][ib] -= g; A[ib][ia] -= g }
  }
  z[idx.get(ra)!] = 1
  const x = linsolve(A, z)
  if (!x) return Infinity
  const r = x[idx.get(ra)!]
  return r > OL_RESISTANCE * 10 ? Infinity : r
}

export function resistanceSeenBySource(circuit: Circuit, sourceId: string): number {
  const sub: Circuit = { ...circuit, components: circuit.components.map((c) => (c.id === sourceId ? { ...c, fault: 'open' as const } : c)) }
  return equivalentResistance(sub, terminalKey(sourceId, 'pos'), terminalKey(sourceId, 'neg'))
}

function elementNodes(circuit: Circuit) {
  const { uf, elements } = buildConnectivity(circuit)
  const deg = new Map<string, number>()
  for (const e of elements) for (const t of [e.n1, e.n2]) deg.set(uf.find(t), (deg.get(uf.find(t)) ?? 0) + 1)
  return { uf, deg }
}

export function componentsInSeries(circuit: Circuit, ids: string[]): boolean {
  const { uf, deg } = elementNodes(circuit)
  const nodesOf = new Map<string, [string, string]>()
  for (const c of circuit.components) {
    if (!ids.includes(c.id)) continue
    const t = TERMINAL_DEFS[c.type]
    if (t.length !== 2) return false
    nodesOf.set(c.id, [uf.find(terminalKey(c.id, t[0].id)), uf.find(terminalKey(c.id, t[1].id))])
  }
  if (nodesOf.size !== ids.length) return false
  if (ids.length === 1) return true
  const adj = new Map(ids.map((i) => [i, new Set<string>()]))
  for (const i of ids) for (const j of ids) {
    if (i >= j) continue
    const shared = nodesOf.get(i)!.filter((nd) => nodesOf.get(j)!.includes(nd))
    if (shared.some((s) => deg.get(s) === 2)) { adj.get(i)!.add(j); adj.get(j)!.add(i) }
  }
  const ends = ids.filter((i) => adj.get(i)!.size === 1)
  if (ends.length !== 2 || ids.some((i) => adj.get(i)!.size > 2)) return false
  const seen = new Set([ends[0]]), stack = [ends[0]]
  while (stack.length) { const cur = stack.pop()!; for (const nb of adj.get(cur)!) if (!seen.has(nb)) { seen.add(nb); stack.push(nb) } }
  return seen.size === ids.length
}

export function componentsInParallel(circuit: Circuit, ids: string[]): boolean {
  if (ids.length < 2) return false
  const { uf } = buildConnectivity(circuit)
  const pairs = new Set<string>()
  for (const c of circuit.components) {
    if (!ids.includes(c.id)) continue
    const t = TERMINAL_DEFS[c.type]
    const a = uf.find(terminalKey(c.id, t[0].id)), b = uf.find(terminalKey(c.id, t[1].id))
    if (a === b) return false
    pairs.add([a, b].sort().join('|'))
  }
  return pairs.size === 1
}

/** Map terminal key -> electrical node id using ideal conductors only (for annotation/equipotential tasks). */
export function nodeMap(circuit: Circuit): (key: string) => string {
  const { uf } = buildConnectivity(circuit)
  return (k: string) => uf.find(k)
}
