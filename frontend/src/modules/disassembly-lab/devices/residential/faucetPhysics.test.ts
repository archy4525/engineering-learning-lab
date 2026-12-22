import { describe, expect, it } from 'vitest'
import { computeFaucetFlow, createFaucetState } from './faucetPhysics'

describe('HCG LF6188 Mixer Faucet Physics (Batch 3)', () => {
  it('mixes equal cold/hot at center and shifts temperature with handle swing', () => {
    const center = computeFaucetFlow({ ...createFaucetState(), lift: 1, swing: 0 })
    expect(center.totalFlowLpm).toBeGreaterThan(5)
    expect(center.mixedTempC).toBeCloseTo(37.5, 0)

    const hot = computeFaucetFlow({ ...createFaucetState(), lift: 1, swing: 1 })
    expect(hot.mixedTempC).toBeCloseTo(60, 0)

    const cold = computeFaucetFlow({ ...createFaucetState(), lift: 1, swing: -1 })
    expect(cold.mixedTempC).toBeCloseTo(15, 0)
  })

  it('drops flow sharply with a clogged aerator and drips when fully closed with a damaged cartridge', () => {
    const normal = computeFaucetFlow({ ...createFaucetState(), lift: 1 })
    const clogged = computeFaucetFlow({ ...createFaucetState('aerator_clog'), lift: 1 })
    expect(clogged.totalFlowLpm).toBeLessThan(normal.totalFlowLpm * 0.4)

    const closedNormal = computeFaucetFlow({ ...createFaucetState(), lift: 0 })
    expect(closedNormal.totalFlowLpm).toBe(0)
    expect(closedNormal.dripPerMin).toBe(0)

    const leaking = computeFaucetFlow({ ...createFaucetState('cartridge_leak'), lift: 0 })
    expect(leaking.totalFlowLpm).toBe(0)
    expect(leaking.dripPerMin).toBeGreaterThan(0)

    const baseLeak = computeFaucetFlow({ ...createFaucetState('base_seal_leak'), lift: 0 })
    expect(baseLeak.baseLeakLpm).toBeGreaterThan(0)
  })
})
