import { describe, expect, it } from 'vitest'
import { createDefaultTaiwanPanel, openNeutralVoltages, solveBreakerPanel } from './breakerPanelSolver'

describe('Residential Breaker Panel Solver (Batch 4)', () => {
  it('energizes all 7 branches, sums leg currents and computes small neutral current for balanced legs', () => {
    const r = solveBreakerPanel(createDefaultTaiwanPanel())
    expect(r.mainTripped).toBe(false)
    expect(r.branches.every((b) => b.energized || b.totalPowerW === 0)).toBe(true)
    expect(r.legCurrentA.L1).toBeGreaterThan(30)
    expect(r.legCurrentA.L2).toBeGreaterThan(30)
    expect(r.neutralCurrentA).toBeLessThan(2)
    expect(r.deadZonesZh).toEqual([])
  })

  it('isolates a single tripped branch: kitchen overload and bathroom 30mA leakage only darken their zones', () => {
    const panel = createDefaultTaiwanPanel()
    panel.branches.find((b) => b.branchId === 'kitchen')!.loads.push({ id: 'oven', label: '烤箱+電鍋', ratedVoltageV: 110, ratedPowerW: 2900 })
    panel.branches.find((b) => b.branchId === 'bath')!.loads[0].leakageCurrentMa = 35
    const r = solveBreakerPanel(panel)
    expect(r.mainTripped).toBe(false)
    expect(r.branches.find((b) => b.branchId === 'kitchen')!.trippedReason).toBe('overload')
    expect(r.branches.find((b) => b.branchId === 'bath')!.trippedReason).toBe('rcd_leakage')
    expect(r.deadZonesZh).toContain('1F 廚房插座')
    expect(r.deadZonesZh).toContain('2F 浴室插座')
    expect(r.deadZonesZh).not.toContain('1F 客廳照明')
  })

  it('trips the 50A main when combined leg current exceeds 1.25x rating, and cuts everything on main off', () => {
    const panel = createDefaultTaiwanPanel()
    panel.branches.find((b) => b.branchId === 'kitchen')!.loads[0].ratedPowerW = 2600
    panel.branches.find((b) => b.branchId === 'ac')!.loads[0].ratedPowerW = 4400
    panel.branches.find((b) => b.branchId === 'heater')!.loads[0].ratedPowerW = 6000
    const r = solveBreakerPanel(panel)
    expect(r.mainTripped).toBe(true)
    expect(r.mainTripReason).toBe('main_overload')
    expect(r.branches.every((b) => !b.energized)).toBe(true)

    const off = solveBreakerPanel({ ...createDefaultTaiwanPanel(), mainClosed: false })
    expect(off.mainTripReason).toBe('main_off')
    expect(off.deadZonesZh.length).toBeGreaterThan(10)
  })

  it('shows dangerous voltage imbalance on open shared neutral', () => {
    const v = openNeutralVoltages(500, 650)
    expect(v.L1 + v.L2).toBeCloseTo(220, 1)
    expect(v.L1).toBeGreaterThan(120)
    expect(v.L2).toBeLessThan(100)

    const r = solveBreakerPanel({ ...createDefaultTaiwanPanel(), sharedNeutralOpen: true })
    expect(r.legVoltageV.L1).toBeGreaterThan(110)
    expect(r.safetyWarnings.some((w) => w.includes('共用中性線斷線'))).toBe(true)
  })
})
