import { describe, expect, it } from 'vitest'
import { evaluateAll } from './checker'
import { LEVELS } from './levels'
import { type MeterState } from './store'

const baseMeter: MeterState = {
  visible: false, dial: 'OFF', redJack: null, blackJack: null,
  red: { key: null, x: 0, y: 0 }, black: { key: null, x: 0, y: 0 }, fuseMA: false, fuseA: false, beep: false,
}

describe('40 circuit levels', () => {
  it('has 40 levels with unique IDs and 4 hints each', () => {
    expect(LEVELS).toHaveLength(40)
    expect(new Set(LEVELS.map((l) => l.id)).size).toBe(40)
    for (const l of LEVELS) expect(l.hints).toHaveLength(4)
  })

  for (const level of LEVELS) {
    it(`${level.id} reference solution passes`, () => {
      const s = level.solution
      const r = evaluateAll(level.conditions, {
        circuit: s.circuit ?? level.initial,
        powered: s.powered ?? level.initialPowered ?? true,
        meter: { ...baseMeter, ...(s.meter ?? {}) },
        faultMarks: s.faultMarks ?? [],
        selectedTerminals: s.terminals ?? [],
        identifyAnswers: s.identify ?? [],
        answerValue: s.answerValue ?? null,
      })
      expect(r.results.filter((x) => !x.ok).map((x) => x.message)).toEqual([])
      expect(r.passed).toBe(true)
    })

    it(`${level.id} initial state does not pass`, () => {
      const r = evaluateAll(level.conditions, {
        circuit: level.initial, powered: level.initialPowered ?? true, meter: baseMeter, faultMarks: [], selectedTerminals: [], identifyAnswers: [], answerValue: null,
      })
      expect(r.passed).toBe(false)
    })
  }

  it('L09 accepts the alternative parallel solution (30 ∥ 30)', () => {
    const l = LEVELS.find((x) => x.id === 'L09')!
    const c = structuredClone(l.initial)
    c.wires.push(
      { id: 'x1', a: { componentId: 'B1', terminal: 'pos' }, b: { componentId: 'R3', terminal: 'a' }, bends: [] },
      { id: 'x2', a: { componentId: 'B1', terminal: 'pos' }, b: { componentId: 'R4', terminal: 'a' }, bends: [] },
      { id: 'x3', a: { componentId: 'R3', terminal: 'b' }, b: { componentId: 'B1', terminal: 'neg' }, bends: [] },
      { id: 'x4', a: { componentId: 'R4', terminal: 'b' }, b: { componentId: 'B1', terminal: 'neg' }, bends: [] },
    )
    expect(evaluateAll(l.conditions, { circuit: c, powered: true }).passed).toBe(true)
  })

  it('L15 rejects an ammeter placed across the source (short) and flags the fuse', async () => {
    const l = LEVELS.find((x) => x.id === 'L15')!
    const { readMeter } = await import('./meter')
    const m: MeterState = { ...baseMeter, dial: 'DCA', redJack: 'A', blackJack: 'COM', red: { key: 'B1:pos', x: 0, y: 0 }, black: { key: 'B1:neg', x: 0, y: 0 } }
    const reading = readMeter(l.initial, m, true)
    expect(reading.blowFuse).toBe('A')
    expect(evaluateAll(l.conditions, { circuit: l.initial, powered: true, meter: m }).passed).toBe(false)
  })
})
