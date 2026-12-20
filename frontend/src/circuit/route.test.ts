import { describe, expect, it } from 'vitest'
import { type Circuit, autoRoute, terminalPosition, wirePath } from './model'

const comp = (id: string, type: 'resistor' | 'dc_source', x: number, y: number, rotation = 0) =>
  ({ id, type, label: id, x, y, rotation, params: {} }) as Circuit['components'][number]

// textbook p.22 layout: R1, R2 on the top row, V1 vertical on the left
const circuit: Circuit = {
  id: 't', name: 't', version: 1,
  components: [comp('R1', 'resistor', 200, 100), comp('R2', 'resistor', 440, 100), comp('V1', 'dc_source', 100, 200, 90)],
  wires: [],
}
const T = (componentId: string, terminal: string) => ({ componentId, terminal })

describe('autoRoute', () => {
  it('routes the return wire around the resistors instead of through them', () => {
    const w = { id: 'w', a: T('R2', 'b'), b: T('V1', 'neg'), bends: autoRoute(circuit, T('R2', 'b'), T('V1', 'neg')) }
    const pts = wirePath(circuit, w)
    const r1 = terminalPosition(circuit.components[0], 'a'), r2b = terminalPosition(circuit.components[1], 'b')
    for (let i = 1; i < pts.length; i++) {
      const p = pts[i - 1], q = pts[i]
      const onTopRow = p.y === r1.y && q.y === r1.y
      expect(onTopRow && Math.min(p.x, q.x) < r2b.x - 1).toBe(false)
    }
  })

  it('keeps a straight wire when nothing is in the way', () => {
    expect(autoRoute(circuit, T('R1', 'b'), T('R2', 'a'))).toEqual([])
  })
})
