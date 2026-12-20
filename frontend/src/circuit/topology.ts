import { type Circuit, TERMINAL_DEFS, endKey, terminalKey } from './model'
import { type SolveResult, buildConnectivity } from './solver'

/**
 * Current carried by each ideal wire (positive = flowing from wire end a to end b).
 * Inside one electrical node, terminals inject the component currents; the wires form a graph.
 * We take a spanning forest of that graph and resolve flows from the leaves (exact for trees;
 * for wire loops the non-tree wires carry 0, which still satisfies KCL).
 */
export function wireCurrents(circuit: Circuit, res: SolveResult): Record<string, number> {
  const injection = new Map<string, number>()
  const add = (k: string, v: number) => injection.set(k, (injection.get(k) ?? 0) + v)
  for (const c of circuit.components) {
    const r = res.components[c.id]
    const terms = TERMINAL_DEFS[c.type] ?? []
    if (!r || terms.length !== 2 || !Number.isFinite(r.current)) continue
    const k1 = terminalKey(c.id, terms[0].id), k2 = terminalKey(c.id, terms[1].id)
    const isSource = c.type === 'dc_source' || c.type === 'battery' || c.type === 'current_source'
    if (isSource) { add(k1, r.current); add(k2, -r.current) } else { add(k1, -r.current); add(k2, r.current) }
  }
  const adj = new Map<string, { wire: string; other: string; dir: 1 | -1 }[]>()
  for (const w of circuit.wires) {
    if (w.fault === 'open') continue
    const a = endKey(w, 'a'), b = endKey(w, 'b')
    if (a === b) continue
    if (!adj.has(a)) adj.set(a, [])
    if (!adj.has(b)) adj.set(b, [])
    adj.get(a)!.push({ wire: w.id, other: b, dir: 1 })
    adj.get(b)!.push({ wire: w.id, other: a, dir: -1 })
  }
  const flows: Record<string, number> = {}
  const visited = new Set<string>()
  for (const root of adj.keys()) {
    if (visited.has(root)) continue
    // BFS spanning tree
    const order: string[] = []
    const parent = new Map<string, { node: string; wire: string; dir: 1 | -1 } | null>()
    parent.set(root, null)
    visited.add(root)
    const q = [root]
    while (q.length) {
      const n = q.shift()!
      order.push(n)
      for (const e of adj.get(n) ?? []) {
        if (visited.has(e.other)) { if (!(e.wire in flows)) flows[e.wire] = 0; continue }
        visited.add(e.other)
        parent.set(e.other, { node: n, wire: e.wire, dir: e.dir })
        q.push(e.other)
      }
    }
    // leaves first: current leaving child toward parent equals the child's subtree injection
    const sub = new Map(order.map((n) => [n, injection.get(n) ?? 0]))
    for (let i = order.length - 1; i > 0; i--) {
      const n = order[i]
      const p = parent.get(n)!
      const s = sub.get(n)!
      // edge parent->n has direction dir (1 if parent is wire end a). Flow from n to parent = s.
      flows[p.wire] = p.dir === 1 ? -s : s
      sub.set(p.node, (sub.get(p.node) ?? 0) + s)
    }
  }
  return flows
}

export function findByLabel(circuit: Circuit, label: string) {
  return circuit.components.find((c) => c.label === label)
}

export function refKey(circuit: Circuit, ref: { label: string; terminal: string }): string | null {
  const c = findByLabel(circuit, ref.label)
  return c ? terminalKey(c.id, ref.terminal) : null
}

export function sameNode(circuit: Circuit, a: string, b: string): boolean {
  const { uf } = buildConnectivity(circuit)
  return uf.find(a) === uf.find(b)
}

/** All connection points a probe or wire can attach to: component terminals + free wire ends. */
export function attachPoints(circuit: Circuit): { key: string; x: number; y: number; label: string }[] {
  const out: { key: string; x: number; y: number; label: string }[] = []
  for (const c of circuit.components) {
    if (c.hidden) continue
    for (const t of TERMINAL_DEFS[c.type] ?? []) {
      const rot = ((c.rotation % 360) + 360) % 360
      const [dx, dy] = rot === 90 ? [-t.dy, t.dx] : rot === 180 ? [-t.dx, -t.dy] : rot === 270 ? [t.dy, -t.dx] : [t.dx, t.dy]
      out.push({ key: terminalKey(c.id, t.id), x: c.x + dx, y: c.y + dy, label: `${c.label}${t.name ? ` ${t.name}` : ''}` })
    }
  }
  for (const w of circuit.wires) {
    for (const side of ['a', 'b'] as const) {
      const e = w[side]
      if (!('componentId' in e)) out.push({ key: `wire:${w.id}:${side}`, x: e.x, y: e.y, label: '導線端點' })
    }
  }
  return out
}
