import { describe, expect, it } from 'vitest'
import { MEASURING_TOOLS } from '../../types'
import { ALL_BUILTIN_DEVICES } from '../index'
import { RESIDENTIAL_MISSION_CATALOG, findResidentialMission, pickRandomResidentialMission } from './residentialMissions'
import { DISPLAY_MODES, buildTownhouse, computeTownhouseStatus, layerVisibility } from './townhouse4F'

describe('Townhouse 4F simulation & 30 residential missions (Batch 7)', () => {
  it('recommends only real measuring instruments in teaching hints', () => {
    for (const d of ALL_BUILTIN_DEVICES) {
      if (d.defaultMeasureTool) expect(MEASURING_TOOLS, d.id).toContain(d.defaultMeasureTool)
      for (const p of d.parts) {
        if (p.measureTool) expect(MEASURING_TOOLS, p.id).toContain(p.measureTool)
        if (p.meterReadingNormal?.mode === 'AIRFLOW' || p.meterReadingFaulty?.mode === 'AIRFLOW') {
          expect(p.measureTool, `${p.id} airflow reading must use anemometer`).toBe('anemometer')
        }
      }
    }
  })

  it('registers all 30 missions RES-01..RES-30, each implemented on a real device', () => {
    expect(RESIDENTIAL_MISSION_CATALOG).toHaveLength(30)
    RESIDENTIAL_MISSION_CATALOG.forEach((e, i) => {
      expect(e.missionId).toBe(`RES-${String(i + 1).padStart(2, '0')}`)
      const found = findResidentialMission(e.missionId)
      expect(found, e.missionId).not.toBeNull()
      expect(ALL_BUILTIN_DEVICES.some((d) => d.id === e.deviceId)).toBe(true)
    })
    const pick = pickRandomResidentialMission(() => 0.5, 'electrical')
    expect(pick.entry.category).toBe('electrical')
    expect(pick.entry.causeVariantsZh).toContain(pick.causeZh)
  })

  it('builds 3–5 floor layouts with equipment linked to devices and 12 display modes', () => {
    expect(DISPLAY_MODES).toHaveLength(12)
    for (const n of [3, 4, 5]) {
      const h = buildTownhouse(n)
      expect(h.floors).toHaveLength(n)
      expect(h.equipment.some((e) => e.id === `eq_${n}f_shower`)).toBe(true)
      for (const e of RESIDENTIAL_MISSION_CATALOG) expect(h.equipment.some((q) => q.id === e.houseEquipmentId), e.houseEquipmentId).toBe(true)
      const deviceIds = new Set(ALL_BUILTIN_DEVICES.map((d) => d.id))
      for (const eq of h.equipment) if (eq.deviceId) expect(deviceIds.has(eq.deviceId)).toBe(true)
    }
    expect(buildTownhouse(9).floorsCount).toBe(5)
    expect(layerVisibility('electrical').systems).toEqual(['electrical'])
    expect(layerVisibility('normal').walls).toBe('solid')
    expect(layerVisibility('exploded_floors').explodeGapM).toBeGreaterThan(0)
  })

  it('computes a healthy house, then propagates faults through all three solvers', () => {
    const ok = computeTownhouseStatus({ floorsCount: 4, activeFaultMissionIds: [], boosterEnabled: true, mainBreakerOn: true })
    expect(ok.faultyEquipmentIds).toEqual([])
    expect(ok.deadEquipmentIds).toEqual([])
    expect(ok.topFloorShowerPressureKgf).toBeGreaterThan(0.7)
    expect(ok.drainage.odorDetected).toBe(false)

    const bad = computeTownhouseStatus({ floorsCount: 4, activeFaultMissionIds: ['RES-07', 'RES-26', 'RES-30', 'RES-28'], boosterEnabled: true, mainBreakerOn: true })
    expect(bad.deadEquipmentIds).toContain('eq_1f_kitchen_outlet')
    expect(bad.topFloorShowerPressureKgf).toBeLessThan(0.7)
    expect(bad.segmentStatus.cw_bath_4).toBe('weak')
    expect(bad.segmentStatus.vt_stack).toBe('clog')
    expect(bad.drainage.odorDetected).toBe(true)
    expect(bad.booster.startsPerHour).toBeGreaterThan(30)
    expect(bad.faultyEquipmentIds).toEqual(expect.arrayContaining(['eq_panel', 'eq_roof_booster', 'eq_vent_cap']))

    const off = computeTownhouseStatus({ floorsCount: 4, activeFaultMissionIds: [], boosterEnabled: true, mainBreakerOn: false })
    expect(off.segmentStatus.el_light_1).toBe('dead')
    expect(off.topFloorShowerPressureKgf).toBeLessThan(0.7)
  })
})
