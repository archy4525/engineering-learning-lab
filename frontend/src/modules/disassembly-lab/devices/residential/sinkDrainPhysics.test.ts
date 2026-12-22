import { describe, expect, it } from 'vitest'
import { advanceSinkDays, createSinkState, stepSinkPhysics } from './sinkDrainPhysics'

describe('Washbasin Drain & Trap Seal Physics (Batch 3)', () => {
  it('rises with faucet on and plug closed, caps at overflow level, and drains when plug opens', () => {
    let s = stepSinkPhysics({ ...createSinkState(), plugClosed: true, faucetInflowLpm: 5 }, 2)
    expect(s.basinLevelCm).toBeGreaterThan(10)

    for (let i = 0; i < 30; i++) {
      s = stepSinkPhysics(s, 2)
    }
    expect(s.basinLevelCm).toBeCloseTo(s.overflowLevelCm, 0)

    let drained = { ...s, plugClosed: false, faucetInflowLpm: 0 }
    for (let i = 0; i < 20; i++) {
      drained = stepSinkPhysics(drained, 1)
    }
    expect(drained.basinLevelCm).toBeLessThan(2)
  })

  it('drains slowly with pop-up clog and detects dry trap / floor seals becoming odor paths', () => {
    const clogged = stepSinkPhysics({ ...createSinkState('pop_up_clog'), faucetInflowLpm: 5 }, 3)
    expect(clogged.outflowLpm).toBeLessThan(0.6)

    const dry = advanceSinkDays(createSinkState(), 30)
    expect(dry.trapSealMm).toBeLessThan(30)
    const res = stepSinkPhysics(dry, 0.1)
    expect(res.odorIngress).toBe(true)
  })
})
