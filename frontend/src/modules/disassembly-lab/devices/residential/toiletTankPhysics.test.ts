import { describe, expect, it } from 'vitest'
import { createInitialToiletState, stepToiletPhysics, triggerToiletFlush } from './toiletTankPhysics'

describe('Toilet Tank Dynamic Water-Level & Siphon Physics (Batch 2)', () => {
  it('simulates full flush cycle: level drops, siphon triggers, fill valve overlaps and restores target level & 55mm water seal', () => {
    let s = createInitialToiletState('none')
    expect(s.tankLevelCm).toBe(18.0)

    s = triggerToiletFlush(s, 'full')
    expect(s.flushValveOpen).toBe(true)

    let sawOverlap = false
    let minLevel = s.tankLevelCm
    for (let i = 0; i < 600; i++) {
      s = stepToiletPhysics(s, 0.1)
      minLevel = Math.min(minLevel, s.tankLevelCm)
      if (s.flushValveOpen && s.fillValveOpen > 0) {
        sawOverlap = true
      }
    }

    expect(minLevel).toBeLessThan(4.5)
    expect(s.siphonTriggered).toBe(true)
    expect(sawOverlap).toBe(true)
    // After 45 seconds of refilling, tank should return close to 18.0 cm and stop filling
    expect(s.tankLevelCm).toBeGreaterThan(17.5)
    expect(s.fillValveOpen).toBe(0)
    expect(s.bowlSealMm).toBeGreaterThanOrEqual(50)
  })

  it('reproduces continuous_fill overflow fault and weak_refill low water-seal fault', () => {
    let overflowState = createInitialToiletState('continuous_fill')
    for (let i = 0; i < 200; i++) {
      overflowState = stepToiletPhysics(overflowState, 0.1)
    }
    expect(overflowState.isOverflowing).toBe(true)
    expect(overflowState.tankLevelCm).toBeGreaterThanOrEqual(overflowState.overflowLevelCm)

    let weakRefill = triggerToiletFlush(createInitialToiletState('weak_refill'), 'full')
    for (let i = 0; i < 250; i++) {
      weakRefill = stepToiletPhysics(weakRefill, 0.1)
    }
    expect(weakRefill.bowlSealMm).toBeLessThan(35)
  })

  it('prevents flush when linkage_broken fault is active', () => {
    const s = triggerToiletFlush(createInitialToiletState('linkage_broken'), 'full')
    expect(s.flushValveOpen).toBe(false)
    expect(s.activeFlushMode).toBe('none')
  })
})
