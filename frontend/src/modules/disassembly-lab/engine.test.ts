import { describe, expect, it } from 'vitest'
import { DESKTOP_PC_DEVICE } from './devices/desktopPc'
import { ALL_BUILTIN_DEVICES } from './devices'
import { SMARTPHONE_DEVICE } from './devices/consumer3cDevices'
import { MICROWAVE_DEVICE } from './devices/homeAppliances'
import {
  canInstallOrLock,
  canRemoveOrUnlock,
  createInitialState,
  evaluateMission,
  getNextTeachingStep,
  performInstallOrLock,
  performRemoveOrUnlock,
} from './engine'

function hasCycle<T extends { id: string }>(parts: T[], edges: (p: T) => string[]): boolean {
  const map = new Map(parts.map((p) => [p.id, edges(p)]))
  const vis = new Map<string, number>()
  const dfs = (id: string): boolean => {
    vis.set(id, 1)
    for (const dep of map.get(id) ?? []) {
      if (vis.get(dep) === 1) return true
      if (!vis.get(dep) && dfs(dep)) return true
    }
    vis.set(id, 2)
    return false
  }
  for (const p of parts) {
    if (!vis.get(p.id) && dfs(p.id)) return true
  }
  return false
}

describe('Disassembly Engine & All 18 Built-In 3D Appliances & 3C Devices', () => {
  it('contains 18 playable 3D devices, Desktop PC >= 30 parts & 15 levels, zero cycles, and 100% valid part references', () => {
    expect(ALL_BUILTIN_DEVICES.length).toBeGreaterThanOrEqual(21)
    expect(DESKTOP_PC_DEVICE.parts.length).toBeGreaterThanOrEqual(30)
    expect(DESKTOP_PC_DEVICE.missions.length).toBe(15)

    for (const dev of ALL_BUILTIN_DEVICES) {
      expect(hasCycle(dev.parts, (p) => p.blockedBy), `${dev.id} blockedBy cycle`).toBe(false)
      expect(hasCycle(dev.parts, (p) => p.installRequires ?? []), `${dev.id} installRequires cycle`).toBe(false)
      const ids = new Set(dev.parts.map((p) => p.id))
      expect(ids.size).toBe(dev.parts.length)
      for (const p of dev.parts) {
        for (const dep of p.blockedBy) expect(ids.has(dep), `${dev.id}:${p.id} blockedBy ${dep}`).toBe(true)
        for (const req of p.installRequires ?? []) expect(ids.has(req), `${dev.id}:${p.id} installRequires ${req}`).toBe(true)
        if (p.subAssembly) {
          const sub = p.subAssembly
          expect(sub.parts.length, `${dev.id}:${p.id} subAssembly empty`).toBeGreaterThan(0)
          expect(hasCycle(sub.parts, (p) => p.blockedBy), `${dev.id}:${sub.id} blockedBy cycle`).toBe(false)
          expect(hasCycle(sub.parts, (p) => p.installRequires ?? []), `${dev.id}:${sub.id} installRequires cycle`).toBe(false)
          const subIds = new Set(sub.parts.map((sp) => sp.id))
          expect(subIds.size, `${dev.id}:${sub.id} duplicate id`).toBe(sub.parts.length)
          for (const sp of sub.parts) {
            for (const dep of sp.blockedBy) expect(subIds.has(dep), `${dev.id}:${sub.id}:${sp.id} blockedBy ${dep}`).toBe(true)
            for (const req of sp.installRequires ?? []) expect(subIds.has(req), `${dev.id}:${sub.id}:${sp.id} installRequires ${req}`).toBe(true)
          }
        }
      }
      for (const m of dev.missions) {
        for (const c of m.success_conditions) {
          if ('part_id' in c) expect(ids.has(c.part_id), `${dev.id}:${m.mission_id} cond ${c.part_id}`).toBe(true)
        }
      }
    }
  })

  it('blocks removing left side panel until both screws are removed with Phillips screwdriver', () => {
    let st = createInitialState(DESKTOP_PC_DEVICE)
    const blocked = canRemoveOrUnlock(DESKTOP_PC_DEVICE, st, 'side_panel_left', 'hand')
    expect(blocked.ok).toBe(false)
    expect(blocked.blockingIds).toEqual(expect.arrayContaining(['screw_panel_1', 'screw_panel_2']))

    const wrongTool = canRemoveOrUnlock(DESKTOP_PC_DEVICE, st, 'screw_panel_1', 'hand')
    expect(wrongTool.ok).toBe(false)
    expect(wrongTool.expectedTool).toBe('phillips_screwdriver')

    st = performRemoveOrUnlock(DESKTOP_PC_DEVICE, st, 'screw_panel_1', 'phillips_screwdriver').next
    st = performRemoveOrUnlock(DESKTOP_PC_DEVICE, st, 'screw_panel_2', 'phillips_screwdriver').next
    const r = performRemoveOrUnlock(DESKTOP_PC_DEVICE, st, 'side_panel_left', 'hand')
    expect(r.check.ok).toBe(true)
    expect(r.next.parts['side_panel_left'].installed).toBe(false)
    expect(r.next.trayOrder).toContain('side_panel_left')
  })

  it('blocks RAM removal while latches are locked and allows reinstall + re-locking', () => {
    let st = createInitialState(DESKTOP_PC_DEVICE)
    st = performRemoveOrUnlock(DESKTOP_PC_DEVICE, st, 'screw_panel_1', 'phillips_screwdriver').next
    st = performRemoveOrUnlock(DESKTOP_PC_DEVICE, st, 'screw_panel_2', 'phillips_screwdriver').next
    st = performRemoveOrUnlock(DESKTOP_PC_DEVICE, st, 'side_panel_left', 'hand').next

    const ramBlocked = canRemoveOrUnlock(DESKTOP_PC_DEVICE, st, 'ram_01', 'hand')
    expect(ramBlocked.ok).toBe(false)
    expect(ramBlocked.blockingIds).toEqual(expect.arrayContaining(['ram_latch_1', 'ram_latch_2']))

    st = performRemoveOrUnlock(DESKTOP_PC_DEVICE, st, 'ram_latch_1', 'hand').next
    st = performRemoveOrUnlock(DESKTOP_PC_DEVICE, st, 'ram_latch_2', 'hand').next
    const rmRam = performRemoveOrUnlock(DESKTOP_PC_DEVICE, st, 'ram_01', 'hand')
    expect(rmRam.check.ok).toBe(true)
    st = rmRam.next

    const pc02 = DESKTOP_PC_DEVICE.missions.find((m) => m.mission_id === 'PC-02')!
    expect(evaluateMission(DESKTOP_PC_DEVICE, st, pc02).passed).toBe(true)

    st = performInstallOrLock(DESKTOP_PC_DEVICE, st, 'ram_01', 'hand').next
    expect(canInstallOrLock(DESKTOP_PC_DEVICE, st, 'ram_latch_1', 'hand').ok).toBe(true)
    st = performInstallOrLock(DESKTOP_PC_DEVICE, st, 'ram_latch_1', 'hand').next
    st = performInstallOrLock(DESKTOP_PC_DEVICE, st, 'ram_latch_2', 'hand').next
    expect(st.parts['ram_01'].installed).toBe(true)
    expect(st.parts['ram_latch_1'].unlocked).toBe(false)
  })

  it('enforces smartphone battery-flex disconnect safety before removing battery or camera', () => {
    let st = createInitialState(SMARTPHONE_DEVICE)
    st = performRemoveOrUnlock(SMARTPHONE_DEVICE, st, 'ph_screw_l', 'phillips_screwdriver').next
    st = performRemoveOrUnlock(SMARTPHONE_DEVICE, st, 'ph_screw_r', 'phillips_screwdriver').next
    st = performRemoveOrUnlock(SMARTPHONE_DEVICE, st, 'ph_back_glass', 'pry_tool').next

    // Cannot remove camera while battery flex is still connected!
    const camBlocked = canRemoveOrUnlock(SMARTPHONE_DEVICE, st, 'ph_camera', 'tweezers')
    expect(camBlocked.ok).toBe(false)
    expect(camBlocked.blockingIds).toContain('ph_bat_flex')

    // Disconnect battery flex first -> now camera is safe to remove
    st = performRemoveOrUnlock(SMARTPHONE_DEVICE, st, 'ph_bat_flex', 'pry_tool').next
    expect(canRemoveOrUnlock(SMARTPHONE_DEVICE, st, 'ph_camera', 'tweezers').ok).toBe(true)
  })

  it('enforces microwave HV capacitor safety step before removing HV fuse or magnetron', () => {
    let st = createInitialState(MICROWAVE_DEVICE)
    st = performRemoveOrUnlock(MICROWAVE_DEVICE, st, 'mw_outer_screw', 'phillips_screwdriver').next
    st = performRemoveOrUnlock(MICROWAVE_DEVICE, st, 'mw_outer_cover', 'hand').next

    const fuseBlocked = canRemoveOrUnlock(MICROWAVE_DEVICE, st, 'mw_hv_fuse', 'tweezers')
    expect(fuseBlocked.ok).toBe(false)
    expect(fuseBlocked.blockingIds).toContain('mw_hv_cap')

    st = performRemoveOrUnlock(MICROWAVE_DEVICE, st, 'mw_hv_cap', 'pliers').next
    expect(canRemoveOrUnlock(MICROWAVE_DEVICE, st, 'mw_hv_fuse', 'tweezers').ok).toBe(true)
  })

  it('guides teaching step cleanly toward mission goal', () => {
    const st = createInitialState(DESKTOP_PC_DEVICE)
    const pc02 = DESKTOP_PC_DEVICE.missions.find((m) => m.mission_id === 'PC-02')!
    const step = getNextTeachingStep(DESKTOP_PC_DEVICE, st, pc02)
    expect(step).toBeTruthy()
    expect(step).toContain('螺絲')
  })
})
