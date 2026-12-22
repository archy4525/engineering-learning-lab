import { describe, expect, it } from 'vitest'
import { checkPipelineScene, createStarterPipelineScene } from './pipelineEditor'

describe('Residential Pipeline Editor checks (Batch 7)', () => {
  it('accepts the starter scene with all fixtures and loads connected', () => {
    const r = checkPipelineScene(createStarterPipelineScene())
    expect(r.errors).toEqual([])
    expect(r.ok).toBe(true)
    expect(r.reachableIds).toContain('basin')
    expect(r.reachableIds).toContain('lamp')
  })

  it('blocks flow with a closed valve and power with an open breaker', () => {
    const s = createStarterPipelineScene()
    s.nodes.find((n) => n.id === 'valve')!.closed = true
    s.nodes.find((n) => n.id === 'cb')!.closed = true
    const r = checkPipelineScene(s)
    expect(r.unreachableTargetIds).toEqual(expect.arrayContaining(['basin', 'toilet', 'lamp']))
    expect(r.ok).toBe(false)
  })

  it('rejects mixed media, mismatched diameters, undersized wire and untrapped drains', () => {
    const s = createStarterPipelineScene()
    s.links.push({ id: 'bad_wire', from: 'tee', to: 'lamp', medium: 'wire', wireSize: 2.0 })
    s.links.find((l) => l.id === 'l3')!.diameterMm = 25
    s.nodes.find((n) => n.id === 'cb')!.ratedA = 30
    s.links.push({ id: 'direct', from: 'toilet', to: 'stack', medium: 'drain', diameterMm: 40, slope: 1 / 200 })
    const r = checkPipelineScene(s)
    expect(r.errors.some((e) => e.includes('介質不相容'))).toBe(true)
    expect(r.errors.some((e) => e.includes('異徑接頭'))).toBe(true)
    expect(r.errors.some((e) => e.includes('線徑'))).toBe(true)
    expect(r.errors.some((e) => e.includes('存水彎'))).toBe(true)
    expect(r.warnings.some((w) => w.includes('坡度'))).toBe(true)
  })

  it('warns about open ports on tees', () => {
    const s = createStarterPipelineScene()
    s.links = s.links.filter((l) => l.id !== 'l4')
    const r = checkPipelineScene(s)
    expect(r.warnings.some((w) => w.includes('三通') && w.includes('3 條'))).toBe(true)
  })
})
