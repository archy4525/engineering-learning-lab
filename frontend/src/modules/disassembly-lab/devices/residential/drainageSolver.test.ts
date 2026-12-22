import { describe, expect, it } from 'vitest'
import { createBathroomDrainage, manningFullCapacityLps, minimumSlope, simulateDrainage, stackPressureMm } from './drainageSolver'

describe('Drainage Teaching Simulator (Batch 6)', () => {
  it('applies slope rules and Manning capacity, shrinking capacity with clogs', () => {
    expect(minimumSlope(50)).toBeCloseTo(1 / 50)
    expect(minimumSlope(100)).toBeCloseTo(1 / 100)
    const clear = manningFullCapacityLps(50, 1 / 50)
    expect(clear).toBeGreaterThan(1.2)
    expect(clear).toBeLessThan(2.2)
    expect(manningFullCapacityLps(50, 1 / 50, 0.3)).toBeLessThan(clear * 0.3)
    expect(manningFullCapacityLps(50, 0)).toBe(0)
  })

  it('keeps all seals safe with an open vent while the toilet flushes', () => {
    const r = simulateDrainage(createBathroomDrainage('open'))
    expect(r.stackPressureMm).toBeLessThan(20)
    expect(r.odorDetected).toBe(false)
    expect(r.fixtures.find((f) => f.id === 'basin')!.sealAfterMm).toBeGreaterThan(40)
    expect(r.arrows.some((a) => a.at === 'vent' && a.kind === 'air')).toBe(true)
  })

  it('siphons seals dry and causes bottom blowback when the vent is blocked', () => {
    const r = simulateDrainage(createBathroomDrainage('blocked'))
    expect(r.stackPressureMm).toBeGreaterThan(100)
    expect(r.fixtures.find((f) => f.id === 'basin')!.sealBroken).toBe(true)
    expect(r.fixtures.find((f) => f.id === 'floor')!.sealBroken).toBe(true)
    expect(r.fixtures.find((f) => f.id === 'floor_1f')!.blowback).toBe(true)
    expect(r.odorDetected).toBe(true)
    expect(stackPressureMm(2, 100, 'partial')).toBeGreaterThan(stackPressureMm(2, 100, 'open') * 2.5)
  })

  it('detects branch backup from clogs, flat slope warnings, open cleanout and leaking joints', () => {
    const input = createBathroomDrainage('open')
    const basin = input.fixtures.find((f) => f.id === 'basin')!
    basin.discharging = true
    basin.branchClearFactor = 0.3
    basin.branchSlope = 1 / 200
    input.cleanoutOpen = true
    input.leakingJointIds = ['2F 天花板 PVC 接頭']
    const r = simulateDrainage(input)
    const b = r.fixtures.find((f) => f.id === 'basin')!
    expect(b.backsUp).toBe(true)
    expect(b.slopeOk).toBe(false)
    expect(r.odorDetected).toBe(true)
    expect(r.warnings.some((w) => w.includes('清潔口'))).toBe(true)
    expect(r.arrows.filter((a) => a.kind === 'odor').length).toBeGreaterThanOrEqual(2)
  })
})
