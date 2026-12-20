import { describe, expect, it } from 'vitest'
import { readMeter } from './meter'
import type { Circuit, ComponentType, Wire } from './model'
import { componentsInParallel, componentsInSeries, equivalentResistance, resistanceSeenBySource, solve, voltageBetween } from './solver'
import type { MeterState } from './store'
import { wireCurrents } from './topology'

let n = 0
function cb() {
  const c: Circuit = { id: 't', name: 't', version: 1, components: [], wires: [] }
  return {
    c,
    add(type: ComponentType, id: string, params: Record<string, number | boolean> = {}, x = 0, y = 0) {
      c.components.push({ id, type, label: id, x, y, rotation: 0, params, fault: 'none' }); return this
    },
    w(a: string, b: string, extra: Partial<Wire> = {}) {
      const [ca, ta] = a.split('.'), [cb2, tb] = b.split('.')
      c.wires.push({ id: `w${n++}`, a: { componentId: ca, terminal: ta }, b: { componentId: cb2, terminal: tb }, bends: [], ...extra }); return this
    },
  }
}

describe('MNA solver (parity with backend tests)', () => {
  it('12 V / 4 Ω = 3 A', () => {
    const { c } = cb().add('battery', 'B1', { voltage: 12 }).add('resistor', 'R1', { resistance: 4 }).w('B1.pos', 'R1.a').w('R1.b', 'B1.neg')
    const r = solve(c)
    expect(r.status).toBe('ok')
    expect(r.components.R1.current).toBeCloseTo(3, 9)
    expect(r.components.B1.current).toBeCloseTo(3, 9)
  })
  it('20 Ω + 30 Ω = 50 Ω and KVL holds', () => {
    const { c } = cb().add('battery', 'B1', { voltage: 10 }).add('resistor', 'R1', { resistance: 20 }).add('resistor', 'R2', { resistance: 30 })
      .w('B1.pos', 'R1.a').w('R1.b', 'R2.a').w('R2.b', 'B1.neg')
    expect(resistanceSeenBySource(c, 'B1')).toBeCloseTo(50, 6)
    const r = solve(c)
    expect(r.components.R1.voltage + r.components.R2.voltage).toBeCloseTo(10, 9)
    expect(componentsInSeries(c, ['R1', 'R2'])).toBe(true)
  })
  it('10 Ω ∥ 10 Ω = 5 Ω, KCL holds', () => {
    const { c } = cb().add('resistor', 'R1', { resistance: 10 }).add('resistor', 'R2', { resistance: 10 }).w('R1.a', 'R2.a').w('R1.b', 'R2.b')
    expect(equivalentResistance(c, 'R1:a', 'R1:b')).toBeCloseTo(5, 6)
    expect(componentsInParallel(c, ['R1', 'R2'])).toBe(true)
  })
  it('unloaded divider 12 V, 1k/1k → 6 V', () => {
    const { c } = cb().add('battery', 'B1', { voltage: 12 }).add('resistor', 'R1', { resistance: 1000 }).add('resistor', 'R2', { resistance: 1000 }).add('ground', 'G')
      .w('B1.pos', 'R1.a').w('R1.b', 'R2.a').w('R2.b', 'B1.neg').w('B1.neg', 'G.g')
    expect(voltageBetween(solve(c), 'R2:a', 'G:g')).toBeCloseTo(6, 6)
  })
  it('detects ideal source short and conflicting sources', () => {
    expect(solve(cb().add('battery', 'B1', { voltage: 12 }).w('B1.pos', 'B1.neg').c).status).toBe('source_shorted')
    const { c } = cb().add('battery', 'B1', { voltage: 12 }).add('battery', 'B2', { voltage: 9 }).w('B1.pos', 'B2.pos').w('B1.neg', 'B2.neg')
    expect(solve(c).status).toBe('conflicting_sources')
  })
  it('switch open stops current; closed switch reports current', () => {
    const b = cb().add('battery', 'B1', { voltage: 12 }).add('switch', 'S1', { closed: false }).add('lamp', 'L1', { resistance: 24 })
      .w('B1.pos', 'S1.a').w('S1.b', 'L1.a').w('L1.b', 'B1.neg')
    expect(solve(b.c).status).toBe('open')
    b.c.components[1].params.closed = true
    const r = solve(b.c)
    expect(r.components.L1.current).toBeCloseTo(0.5, 9)
    expect(r.components.S1.current).toBeCloseTo(0.5, 9)
  })
  it('wires crossing on screen are not connected; layout does not matter', () => {
    const b = cb().add('battery', 'B1', { voltage: 10 }).add('resistor', 'R1', { resistance: 10 }).add('battery', 'B2', { voltage: 5 }).add('resistor', 'R2', { resistance: 5 })
      .w('B1.pos', 'R1.a', { bends: [{ x: 50, y: 0 }] }).w('R1.b', 'B1.neg').w('B2.pos', 'R2.a', { bends: [{ x: 50, y: 0 }] }).w('R2.b', 'B2.neg')
    const r1 = solve(b.c)
    expect(r1.components.R1.current).toBeCloseTo(1, 9)
    expect(r1.components.R2.current).toBeCloseTo(1, 9)
    for (const comp of b.c.components) { comp.x += 333; comp.rotation = 270 }
    expect(solve(b.c).components.R1.current).toBeCloseTo(1, 9)
  })
  it('changing resistance changes current', () => {
    const b = cb().add('battery', 'B1', { voltage: 12 }).add('resistor', 'R1', { resistance: 24 }).w('B1.pos', 'R1.a').w('R1.b', 'B1.neg')
    expect(solve(b.c).components.R1.current).toBeCloseTo(0.5, 9)
    b.c.components[1].params.resistance = 12
    expect(solve(b.c).components.R1.current).toBeCloseTo(1, 9)
  })
  it('wire currents satisfy KCL at a junction', () => {
    const b = cb().add('battery', 'B1', { voltage: 10 }).add('junction', 'J1').add('junction', 'J2').add('resistor', 'R1', { resistance: 10 }).add('resistor', 'R2', { resistance: 10 })
      .w('B1.pos', 'J1.j').w('J1.j', 'R1.a').w('J1.j', 'R2.a').w('R1.b', 'J2.j').w('R2.b', 'J2.j').w('J2.j', 'B1.neg')
    const r = solve(b.c)
    const f = wireCurrents(b.c, r)
    const [w0, w1, w2] = b.c.wires.map((w) => f[w.id])
    expect(w0).toBeCloseTo(2, 9) // B1+ -> J1
    expect(w1).toBeCloseTo(1, 9)
    expect(w2).toBeCloseTo(1, 9)
  })
})

describe('virtual multimeter', () => {
  const meter = (patch: Partial<MeterState>): MeterState => ({
    visible: true, dial: 'DCV', redJack: 'VOHM', blackJack: 'COM', red: { key: null, x: 0, y: 0 }, black: { key: null, x: 0, y: 0 }, fuseMA: false, fuseA: false, beep: false, ...patch,
  })
  const loop = () => cb().add('battery', 'B1', { voltage: 12 }).add('resistor', 'R1', { resistance: 1000 }).add('resistor', 'R2', { resistance: 2000 })
    .w('B1.pos', 'R1.a').w('R1.b', 'R2.a').w('R2.b', 'B1.neg').c

  it('DC voltage across R2 = 8 V and reversed probes read negative', () => {
    const c = loop()
    // 10 MΩ meter loading lowers the reading by ~0.5 mV: realistic, within 0.01 %
    expect(readMeter(c, meter({ red: { key: 'R2:a', x: 0, y: 0 }, black: { key: 'R2:b', x: 0, y: 0 } }), true).value).toBeCloseTo(8, 2)
    const rev = readMeter(c, meter({ red: { key: 'R2:b', x: 0, y: 0 }, black: { key: 'R2:a', x: 0, y: 0 } }), true)
    expect(rev.value).toBeCloseTo(-8, 2)
    expect(rev.warnings.join()).toContain('接反')
  })
  it('resistance requires power off and reflects parallel paths', () => {
    const c = cb().add('battery', 'B1', { voltage: 9 }).add('resistor', 'R1', { resistance: 1000 }).add('resistor', 'R2', { resistance: 1000 })
      .w('B1.pos', 'R1.a').w('B1.pos', 'R2.a').w('R1.b', 'B1.neg').w('R2.b', 'B1.neg').c
    const m = meter({ dial: 'OHM', red: { key: 'R1:a', x: 0, y: 0 }, black: { key: 'R1:b', x: 0, y: 0 } })
    expect(readMeter(c, m, true).display).toBe('Err')
    expect(readMeter(c, m, false).value).toBeCloseTo(500, 3)
  })
  it('continuity beeps on a wire and shows OL on open', () => {
    const c = loop()
    const m = meter({ dial: 'CONT', red: { key: 'B1:pos', x: 0, y: 0 }, black: { key: 'R1:a', x: 0, y: 0 } })
    expect(readMeter(c, m, false).beep).toBe(true)
    c.components[1].fault = 'open'
    expect(readMeter(c, { ...m, black: { key: 'R1:b', x: 0, y: 0 }, red: { key: 'R1:a', x: 0, y: 0 } }, false).display).toBe('OL')
  })
  it('wrong jack / no contact / OFF', () => {
    const c = loop()
    expect(readMeter(c, meter({ dial: 'OFF' }), true).display).toBe('')
    expect(readMeter(c, meter({}), true).display).toBe('----')
    expect(readMeter(c, meter({ dial: 'DCA', redJack: 'VOHM', red: { key: 'R1:a', x: 0, y: 0 }, black: { key: 'R1:b', x: 0, y: 0 } }), true).warnings.join()).toContain('插孔錯誤')
  })
})
