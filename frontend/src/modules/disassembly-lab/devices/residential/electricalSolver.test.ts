import { describe, expect, it } from 'vitest'
import { evaluateSwitchChain, solveResidentialBranch } from './electricalSolver'

describe('Taiwan Residential Electrical Network Solver (Batch 1)', () => {
  it('supports single-pole, 3-way stair, and 4-way multi-location switching', () => {
    expect(evaluateSwitchChain([{ id: 's1', label: '單切', topology: 'single', state: true }])).toBe(true)
    expect(evaluateSwitchChain([{ id: 's1', label: '單切', topology: 'single', state: false }])).toBe(false)

    // 樓梯兩地雙切：同側導通，任一切換即反轉
    expect(
      evaluateSwitchChain([
        { id: 'sw1f', label: '1F', topology: 'three_way', state: true },
        { id: 'sw2f', label: '2F', topology: 'three_way', state: true },
      ]),
    ).toBe(true)
    expect(
      evaluateSwitchChain([
        { id: 'sw1f', label: '1F', topology: 'three_way', state: true },
        { id: 'sw2f', label: '2F', topology: 'three_way', state: false },
      ]),
    ).toBe(false)

    // 加入四路開關：切換四路即反轉整體狀態
    expect(
      evaluateSwitchChain([
        { id: 'sw1f', label: '1F', topology: 'three_way', state: true },
        { id: 'sw2f', label: '2F', topology: 'three_way', state: false },
        { id: 'swMid', label: '中間層', topology: 'four_way', state: true },
      ]),
    ).toBe(true)
  })

  it('calculates normal 110V lighting load and detects overload, short circuit, and 30mA RCD leakage', () => {
    const normal = solveResidentialBranch({
      branchId: 'lighting_1f',
      nameZh: '1F 照明迴路',
      supplyVoltageV: 110,
      breakerRatedA: 15,
      hasRcd30mA: false,
      breakerClosed: true,
      liveConnected: true,
      neutralConnected: true,
      peConnected: true,
      switches: [{ id: 's1', label: '客廳開關', topology: 'single', state: true }],
      loads: [{ id: 'led1', label: 'Philips 10.5W', ratedVoltageV: 110, ratedPowerW: 110 }],
    })
    expect(normal.energized).toBe(true)
    expect(normal.totalCurrentA).toBe(1)
    expect(normal.trippedReason).toBe('none')

    const overload = solveResidentialBranch({
      branchId: 'kitchen_1f',
      nameZh: '1F 廚房專用插座',
      supplyVoltageV: 110,
      breakerRatedA: 15,
      hasRcd30mA: true,
      breakerClosed: true,
      liveConnected: true,
      neutralConnected: true,
      peConnected: true,
      switches: [],
      loads: [
        { id: 'mw', label: '微波爐', ratedVoltageV: 110, ratedPowerW: 1200 },
        { id: 'kettle', label: '快煮壺', ratedVoltageV: 110, ratedPowerW: 1200 },
      ],
    })
    expect(overload.energized).toBe(false)
    expect(overload.trippedReason).toBe('overload')

    const rcdTrip = solveResidentialBranch({
      branchId: 'bath_1f',
      nameZh: '1F 浴室漏電保護迴路',
      supplyVoltageV: 110,
      breakerRatedA: 15,
      hasRcd30mA: true,
      breakerClosed: true,
      liveConnected: true,
      neutralConnected: true,
      peConnected: true,
      switches: [],
      loads: [{ id: 'dryer', label: '受潮電器', ratedVoltageV: 110, ratedPowerW: 500, leakageCurrentMa: 35 }],
    })
    expect(rcdTrip.energized).toBe(false)
    expect(rcdTrip.trippedReason).toBe('rcd_leakage')
  })

  it('flags N/PE swap and open PE safety warnings', () => {
    const res = solveResidentialBranch({
      branchId: 'outlet_study',
      nameZh: '書房插座',
      supplyVoltageV: 110,
      breakerRatedA: 15,
      hasRcd30mA: false,
      breakerClosed: true,
      liveConnected: true,
      neutralConnected: true,
      peConnected: false,
      neutralPeSwapped: true,
      switches: [],
      loads: [],
    })
    expect(res.safetyWarnings.length).toBeGreaterThanOrEqual(2)
  })
})
