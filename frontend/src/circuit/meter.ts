// Virtual digital multimeter: all readings come from re-solving the circuit with the meter inserted.
import type { Circuit } from './model'
import { type Element, type SolveResult, equivalentResistance, solve, voltageBetween } from './solver'
import type { MeterState } from './store'

export const METER_V_R = 10e6
export const SHUNT = { MA: 1.0, A: 0.01 } as const
export const FUSE = { MA: 0.4, A: 10 } as const
export const CONTINUITY_OHMS = 30
export const V_MAX = 600
export const R_MAX = 40e6

export interface MeterReading {
  display: string // LCD text
  value: number | null // SI value (V, A, Ω)
  unit: string
  warnings: string[]
  blowFuse?: 'MA' | 'A'
  beep?: boolean
  /** circuit solved WITH the meter inserted (for current mode the meter changes the circuit) */
  result?: SolveResult
  meterCurrent?: number
}

const fmt = (v: number, digits = 4) => {
  const a = Math.abs(v)
  if (a === 0) return '0.000'
  const s = a >= 100 ? v.toFixed(1) : a >= 10 ? v.toFixed(2) : v.toFixed(3)
  return s.length > digits + 2 ? v.toPrecision(digits) : s
}

function autoRange(v: number, unit: string): { text: string; unit: string } {
  const a = Math.abs(v)
  if (unit === 'Ω') {
    if (a >= 1e6) return { text: fmt(v / 1e6), unit: 'MΩ' }
    if (a >= 1e3) return { text: fmt(v / 1e3), unit: 'kΩ' }
    return { text: fmt(v), unit: 'Ω' }
  }
  if (unit === 'A' && a < 1) return { text: fmt(v * 1e3), unit: 'mA' }
  return { text: fmt(v), unit }
}

export function readMeter(circuit: Circuit, meter: MeterState, powered: boolean): MeterReading {
  const warnings: string[] = []
  const blank = (display: string, extra: string[] = []): MeterReading => ({ display, value: null, unit: '', warnings: [...warnings, ...extra] })
  if (meter.dial === 'OFF') return blank('')
  if (meter.dial === 'ACV' || meter.dial === 'DIODE') return blank('----', ['此檔位屬於第二階段功能（交流 / 二極體），目前尚未開放。'])
  if (meter.blackJack !== 'COM') warnings.push('黑色測試線應插在 COM 插孔。')
  if (!meter.redJack) return blank('----', ['紅色測試線尚未插入插孔。'])
  if (meter.blackJack !== 'COM' || !meter.blackJack) return blank('----')
  const r = meter.red.key, b = meter.black.key
  if (!r || !b) return blank('----', ['表筆沒有接觸到測量點。'])

  const currentJack = meter.redJack === 'MA' || meter.redJack === 'A'
  const fuseBlown = (meter.redJack === 'MA' && meter.fuseMA) || (meter.redJack === 'A' && meter.fuseA)

  if (meter.dial === 'DCV') {
    if (currentJack) {
      // leads in a current jack: the meter is a near short between the probes
      const shunt = SHUNT[meter.redJack as 'MA' | 'A']
      const el: Element = { kind: 'R', cid: '__meter', n1: r, n2: b, value: fuseBlown ? 1e12 : shunt }
      const res = solve(circuit, { powered, meterElements: [el] })
      const i = res.components['__meter']?.current ?? (voltageBetween(res, r, b) ?? 0) / el.value
      const blow = !fuseBlown && Math.abs(i) > FUSE[meter.redJack as 'MA' | 'A'] ? (meter.redJack as 'MA' | 'A') : undefined
      return { ...blank('LEAd', ['插孔錯誤：測電壓時紅色測試線必須插在 VΩ 插孔。電流插孔內阻很小，等於把電表短接在兩點之間！']), blowFuse: blow, result: res }
    }
    const el: Element = { kind: 'R', cid: '__meter', n1: r, n2: b, value: METER_V_R }
    const res = solve(circuit, { powered, meterElements: [el] })
    const v = voltageBetween(res, r, b)
    if (v === null) return blank('Err', ['電路狀態異常（短路或無解），無法量測。'])
    if (Math.abs(v) > V_MAX) return { display: 'OL', value: v, unit: 'V', warnings, result: res }
    if (v < 0) warnings.push('讀值為負：紅黑表筆接反了（紅筆所在點電位較低）。')
    return { display: fmt(v), value: v, unit: 'V', warnings, result: res }
  }

  if (meter.dial === 'DCA') {
    if (!currentJack) {
      warnings.push('插孔錯誤：測電流時紅色測試線必須插在 mA 或 A 插孔。VΩ 插孔內阻極大，電表等於斷路。')
      const el: Element = { kind: 'R', cid: '__meter', n1: r, n2: b, value: METER_V_R }
      const res = solve(circuit, { powered, meterElements: [el] })
      const i = res.components['__meter']?.current ?? 0
      return { display: fmt(i * 1e3), value: i, unit: 'mA', warnings, result: res, meterCurrent: i }
    }
    const jack = meter.redJack as 'MA' | 'A'
    if (fuseBlown) {
      const el: Element = { kind: 'R', cid: '__meter', n1: r, n2: b, value: 1e12 }
      const res = solve(circuit, { powered, meterElements: [el] })
      return { display: '0.000', value: 0, unit: jack === 'MA' ? 'mA' : 'A', warnings: [...warnings, `${jack === 'MA' ? 'mA' : 'A'} 插孔保險絲已熔斷，請按「更換保險絲」。`], result: res, meterCurrent: 0 }
    }
    const el: Element = { kind: 'R', cid: '__meter', n1: r, n2: b, value: SHUNT[jack] }
    const res = solve(circuit, { powered, meterElements: [el] })
    if (['source_shorted', 'conflicting_sources', 'unsolvable'].includes(res.status)) return blank('Err', ['電路狀態異常，無法量測。'])
    const i = res.components['__meter']?.current ?? 0
    if (Math.abs(i) > FUSE[jack]) {
      return {
        display: 'FUSE', value: i, unit: 'A', blowFuse: jack, result: res, meterCurrent: i,
        warnings: [...warnings, `電流 ${Math.abs(i).toFixed(2)} A 超過 ${jack} 插孔保險絲額定 ${FUSE[jack]} A，保險絲熔斷！${res.status === 'short_circuit' ? '電流表直接並聯在電源兩端會造成短路。' : ''}`],
      }
    }
    if (res.status === 'short_circuit') warnings.push('警告：電流表並聯在電源兩端形成短路！電流表必須串聯在電路中。')
    if (i < 0) warnings.push('讀值為負：電流從 COM 流入、紅筆流出，表筆方向相反。')
    const ar = jack === 'MA' ? { text: fmt(i * 1e3), unit: 'mA' } : autoRange(i, 'A')
    return { display: ar.text, value: i, unit: ar.unit, warnings, result: res, meterCurrent: i }
  }

  // OHM / CONT
  if (meter.redJack !== 'VOHM') return blank('----', ['插孔錯誤：量電阻時紅色測試線必須插在 VΩ 插孔。'])
  const activeSource = powered && circuit.components.some((c) => (c.type === 'battery' || c.type === 'dc_source' || c.type === 'current_source') && c.params.on !== false && (c.fault ?? 'none') !== 'open')
  if (activeSource) return blank('Err', ['電路仍在通電！量電阻前必須先關閉電源（下方「電源」按鈕），否則讀值錯誤且可能損壞電表。'])
  const unpowered: Circuit = { ...circuit, components: circuit.components.map((c) => (['battery', 'dc_source', 'current_source'].includes(c.type) ? { ...c, fault: 'open' as const } : c)) }
  const rr = equivalentResistance(unpowered, r, b)
  if (meter.dial === 'CONT') {
    const beep = rr < CONTINUITY_OHMS
    if (!Number.isFinite(rr) || rr > R_MAX) return { display: 'OL', value: Infinity, unit: 'Ω', warnings }
    return { display: fmt(rr), value: rr, unit: 'Ω', warnings, beep }
  }
  if (!Number.isFinite(rr) || rr > R_MAX) return { display: 'OL', value: Infinity, unit: 'Ω', warnings }
  const ar = autoRange(rr, 'Ω')
  return { display: ar.text, value: rr, unit: ar.unit, warnings }
}
