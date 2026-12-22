import { describe, expect, it } from 'vitest'
import {
  KIKAWA_KQ200N_PARAMS,
  createTownhouseWaterNetwork,
  simulateBoosterPump,
  simulateRooftopTank,
  solveWaterNetwork,
  staticPressureKgf,
} from './waterSupplySolver'

describe('Water Supply Network Solver (Batch 5)', () => {
  it('computes static pressure P = rho g h (10 m ≈ 1 kgf/cm²)', () => {
    expect(staticPressureKgf(10)).toBeCloseTo(1.0, 2)
    expect(staticPressureKgf(3.3)).toBeCloseTo(0.33, 2)
  })

  it('shows weak 4F shower pressure under rooftop gravity feed, fixed by the KQ200N booster', () => {
    const gravity = solveWaterNetwork(createTownhouseWaterNetwork())
    const boosted = solveWaterNetwork(createTownhouseWaterNetwork({ boosterRunning: true }))
    expect(gravity.warnings.some((w) => w.includes('4F 蓮蓬頭'))).toBe(true)
    expect(boosted.warnings.some((w) => w.includes('4F 蓮蓬頭'))).toBe(false)
    expect(boosted.fixtureFlowLpm.shower_4f).toBeGreaterThan(gravity.fixtureFlowLpm.shower_4f * 1.8)
    expect(gravity.sensorReadingKgf.gauge_1f).toBeGreaterThan(gravity.sensorReadingKgf.gauge_4f + 0.8)
  })

  it('drops 4F flow when lower floors draw water simultaneously, and stops everything with the tank valve closed', () => {
    const alone = solveWaterNetwork(createTownhouseWaterNetwork())
    const busyNet = createTownhouseWaterNetwork()
    busyNet.fixtures.forEach((f) => (f.open = true))
    const busy = solveWaterNetwork(busyNet)
    expect(busy.fixtureFlowLpm.shower_4f).toBeLessThan(alone.fixtureFlowLpm.shower_4f)
    expect(busy.totalDemandLpm).toBeGreaterThan(alone.totalDemandLpm)

    const closedNet = createTownhouseWaterNetwork()
    closedNet.valves[0].opening = 0
    const closed = solveWaterNetwork(closedNet)
    expect(closed.fixtureFlowLpm.shower_4f).toBe(0)
    expect(closed.nodePressureKgf.f1).toBe(0)
  })

  it('reports hidden leak flow when all fixtures are closed', () => {
    const net = createTownhouseWaterNetwork()
    net.fixtures.forEach((f) => (f.open = false))
    net.leaks.push({ id: 'leak_2f', nodeId: 'f2', labelZh: '2F 牆內冷水管接頭', kLpmPerSqrtM: 0.15 })
    const r = solveWaterNetwork(net)
    expect(r.leakFlowLpm.leak_2f).toBeGreaterThan(0.3)
    expect(r.warnings.some((w) => w.includes('漏水'))).toBe(true)
  })

  it('simulates rooftop tank: normal cycling, stuck-on level switch overflow, stuck-off empty tank', () => {
    const base = {
      capacityL: 1000,
      areaM2: 1,
      initialLevelM: 0.9,
      startLevelM: 0.4,
      stopLevelM: 0.9,
      overflowLevelM: 0.95,
      liftPumpFlowLpm: 28,
      demandLpm: 10,
      levelSwitchFault: 'none' as const,
      durationMin: 180,
    }
    const normal = simulateRooftopTank(base)
    expect(normal.overflowL).toBe(0)
    expect(normal.emptyMinutes).toBe(0)
    expect(normal.pumpStarts).toBeGreaterThanOrEqual(1)

    const stuckOn = simulateRooftopTank({ ...base, levelSwitchFault: 'stuck_on' })
    expect(stuckOn.overflowL).toBeGreaterThan(100)

    const stuckOff = simulateRooftopTank({ ...base, levelSwitchFault: 'stuck_off' })
    expect(stuckOff.emptyMinutes).toBeGreaterThan(30)
  })

  it('reproduces booster short-cycling from leaks and lost pressure-tank precharge', () => {
    const base = { ...KIKAWA_KQ200N_PARAMS, demandLpm: 0, leakLpm: 0, durationS: 3600 }
    expect(simulateBoosterPump(base).starts).toBe(0)

    const leaking = simulateBoosterPump({ ...base, leakLpm: 1 })
    expect(leaking.startsPerHour).toBeGreaterThan(30)
    expect(leaking.warnings.length).toBe(1)

    const normalSmallLeak = simulateBoosterPump({ ...base, leakLpm: 0.3 })
    const lostPrecharge = simulateBoosterPump({ ...base, leakLpm: 0.3, preChargeKgf: 0 })
    expect(lostPrecharge.starts).toBeGreaterThan(normalSmallLeak.starts * 1.5)

    const showering = simulateBoosterPump({ ...base, demandLpm: 8, durationS: 600 })
    expect(showering.starts).toBe(1)
    expect(showering.minPressureKgf).toBeGreaterThan(1.2)
  })
})
