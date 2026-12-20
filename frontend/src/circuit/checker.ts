// Functional success-condition evaluation for circuit missions & levels.
import { type Circuit, TERMINAL_DEFS, terminalKey } from './model'
import { readMeter } from './meter'
import {
  type SolveResult, buildConnectivity, componentsInParallel, componentsInSeries, resistanceSeenBySource, solve, voltageBetween,
} from './solver'
import type { MeterState } from './store'
import { findByLabel } from './topology'

export interface Ref { label: string; terminal: string }

export type Condition =
  | { type: 'closed_circuit' }
  | { type: 'no_short_circuit' }
  | { type: 'all_connected' }
  | { type: 'source_current_magnitude'; target: number; tolerance: number; source?: string }
  | { type: 'component_current'; label: string; target: number; tolerance: number }
  | { type: 'lamp_lit'; label: string }
  | { type: 'lamp_off'; label: string }
  | { type: 'switch_controls_lamp'; switch: string; lamp: string }
  | { type: 'or_switches_control_lamp'; switches: [string, string]; lamp: string }
  | { type: 'fuse_protects_lamp'; fuse: string; lamp: string }
  | { type: 'equivalent_resistance'; target: number; tolerance: number; source?: string }
  | { type: 'voltage_between'; a: Ref; b: Ref; target: number; tolerance: number }
  | { type: 'series'; labels: string[] }
  | { type: 'parallel'; labels: string[] }
  | { type: 'connected'; a: Ref; b: Ref }
  | { type: 'uses_components'; componentType: string; min?: number; max?: number }
  | { type: 'identify_steps'; steps: { prompt: string; answers: string[][] }[] }
  | { type: 'polarity_marks'; labels: string[] }
  | { type: 'current_arrows'; labels: string[] }
  | { type: 'equipotential_selection'; minTerminals: number }
  | { type: 'meter_measure'; quantity: 'voltage' | 'current' | 'resistance'; across?: string; through?: string; tolerance: number; requirePositive?: boolean }
  | { type: 'find_fault'; answer: string[] }
  | { type: 'answer_value'; target: number; tolerance: number; unit: string }

export interface CheckContext {
  circuit: Circuit
  powered: boolean
  meter?: MeterState
  faultMarks?: string[]
  selectedTerminals?: string[]
  identifyAnswers?: string[][] // per step: labels the user selected
  answerValue?: number | null
}

export interface ConditionResult { ok: boolean; message: string; condition: Condition }

const pct = (v: number) => `${Math.abs(v) < 1e-9 ? 0 : +v.toPrecision(4)}`

function sources(circuit: Circuit) {
  return circuit.components.filter((c) => c.type === 'battery' || c.type === 'dc_source')
}

function refToKey(circuit: Circuit, r: Ref): string | null {
  const c = findByLabel(circuit, r.label)
  return c ? terminalKey(c.id, r.terminal) : null
}

export function describe(cond: Condition): string {
  switch (cond.type) {
    case 'closed_circuit': return '形成閉合迴路（電源有電流輸出）'
    case 'no_short_circuit': return '沒有短路'
    case 'all_connected': return '所有元件端子都已接線'
    case 'source_current_magnitude': return `電源電流 = ${pct(cond.target)} A（誤差 ±${pct(cond.tolerance)} A）`
    case 'component_current': return `${cond.label} 電流 = ${pct(cond.target)} A`
    case 'lamp_lit': return `燈泡 ${cond.label} 發亮`
    case 'lamp_off': return `燈泡 ${cond.label} 不發亮（無直流電流）`
    case 'switch_controls_lamp': return `開關 ${cond.switch} 能控制燈泡 ${cond.lamp}（閉合亮、斷開熄）`
    case 'or_switches_control_lamp': return `${cond.switches[0]} 或 ${cond.switches[1]} 任一閉合時 ${cond.lamp} 發亮，兩者皆斷開時熄滅`
    case 'fuse_protects_lamp': return `保險絲 ${cond.fuse} 串聯保護燈泡 ${cond.lamp}（熔斷時切斷電流）`
    case 'equivalent_resistance': return `電源看到的等效電阻 = ${pct(cond.target)} Ω（±${pct(cond.tolerance)} Ω）`
    case 'voltage_between': return `${cond.a.label} 與 ${cond.b.label} 之間電壓 = ${pct(cond.target)} V（±${pct(cond.tolerance)} V）`
    case 'series': return `${cond.labels.join('、')} 互相串聯`
    case 'parallel': return `${cond.labels.join('、')} 互相並聯`
    case 'connected': return `${cond.a.label}(${cond.a.terminal}) 與 ${cond.b.label}(${cond.b.terminal}) 電氣相連`
    case 'uses_components': return `使用 ${cond.componentType}${cond.min !== undefined ? ` 至少 ${cond.min} 個` : ''}${cond.max !== undefined ? ` 至多 ${cond.max} 個` : ''}`
    case 'identify_steps': return `完成 ${cond.steps.length} 個辨識步驟`
    case 'polarity_marks': return `在 ${cond.labels.join('、')} 的高電位端標示「+」`
    case 'current_arrows': return `在 ${cond.labels.join('、')} 上畫出傳統電流方向`
    case 'equipotential_selection': return `選出至少 ${cond.minTerminals} 個等電位的端子`
    case 'meter_measure': return `用三用電表測量${cond.quantity === 'voltage' ? `${cond.across} 兩端電壓` : cond.quantity === 'current' ? `流過 ${cond.through} 的電流` : `${cond.across} 兩端電阻`}`
    case 'find_fault': return '標記出故障位置'
    case 'answer_value': return `輸入正確數值（${cond.unit}）`
  }
}

export function evaluate(cond: Condition, ctx: CheckContext, res: SolveResult): ConditionResult {
  const { circuit } = ctx
  const ok = (b: boolean, msg: string): ConditionResult => ({ ok: b, message: msg, condition: cond })
  switch (cond.type) {
    case 'closed_circuit':
      return ok(ctx.powered && res.closed && res.status !== 'source_shorted', res.closed ? '已形成閉合迴路' : ctx.powered ? '電源沒有輸出電流：電路是開路' : '電源尚未開啟')
    case 'no_short_circuit':
      return ok(!['short_circuit', 'source_shorted'].includes(res.status), res.status.includes('short') ? '偵測到短路！' : '沒有短路')
    case 'all_connected': {
      const dangling = res.issues.filter((i) => i.code === 'dangling_terminal')
      return ok(dangling.length === 0, dangling.length ? dangling.map((d) => d.message).join('；') : '所有端子都已連接')
    }
    case 'source_current_magnitude': {
      const src = cond.source ? findByLabel(circuit, cond.source) : sources(circuit)[0]
      const i = src ? Math.abs(res.components[src.id]?.current ?? 0) : 0
      return ok(Math.abs(i - cond.target) <= cond.tolerance && res.status === 'ok', `目前電源電流 ${pct(i)} A`)
    }
    case 'component_current': {
      const c = findByLabel(circuit, cond.label)
      const i = c ? Math.abs(res.components[c.id]?.current ?? 0) : 0
      return ok(Math.abs(i - cond.target) <= cond.tolerance, `目前 ${cond.label} 電流 ${pct(i)} A`)
    }
    case 'lamp_lit': {
      const c = findByLabel(circuit, cond.label)
      const p = c ? Math.abs(res.components[c.id]?.power ?? 0) : 0
      const rated = Number(c?.params.ratedPower ?? 6)
      return ok(p > rated * 0.2 && res.status === 'ok', p > 0 ? `燈泡功率 ${pct(p)} W` : '燈泡沒有電流')
    }
    case 'lamp_off': {
      const c = findByLabel(circuit, cond.label)
      const p = c ? Math.abs(res.components[c.id]?.power ?? 0) : 0
      const wired = !!c && isWired(circuit, c.id)
      const good = wired && p < 0.01 && res.status === 'ok'
      return ok(good, !wired ? `${cond.label} 尚未接線` : p < 0.01 ? `${cond.label} 沒有直流電流` : `${cond.label} 目前發亮（${pct(p)} W）`)
    }
    case 'switch_controls_lamp': {
      const sw = findByLabel(circuit, cond.switch), lamp = findByLabel(circuit, cond.lamp)
      if (!sw || !lamp) return ok(false, '找不到開關或燈泡')
      const withSwitch = (closed: boolean) => solve({ ...circuit, components: circuit.components.map((c) => (c.id === sw.id ? { ...c, params: { ...c.params, closed } } : c)) }, { powered: ctx.powered })
      const on = withSwitch(true), off = withSwitch(false)
      const pOn = Math.abs(on.components[lamp.id]?.power ?? 0), pOff = Math.abs(off.components[lamp.id]?.power ?? 0)
      const rated = Number(lamp.params.ratedPower ?? 6)
      const good = pOn > rated * 0.2 && pOff < rated * 0.01 && on.status === 'ok'
      return ok(good, good ? '開關可以控制燈泡' : pOn <= rated * 0.2 ? '開關閉合時燈泡不亮' : '開關斷開時燈泡仍然亮著（開關沒有串在燈泡迴路上）')
    }
    case 'or_switches_control_lamp': {
      const s1 = findByLabel(circuit, cond.switches[0]), s2 = findByLabel(circuit, cond.switches[1]), lamp = findByLabel(circuit, cond.lamp)
      if (!s1 || !s2 || !lamp) return ok(false, '找不到開關或燈泡')
      const rated = Number(lamp.params.ratedPower ?? 6)
      const run = (c1: boolean, c2: boolean) => solve({
        ...circuit,
        components: circuit.components.map((c) => (c.id === s1.id ? { ...c, params: { ...c.params, closed: c1 } } : c.id === s2.id ? { ...c, params: { ...c.params, closed: c2 } } : c)),
      }, { powered: ctx.powered })
      const ff = run(false, false), tf = run(true, false), ft = run(false, true), tt = run(true, true)
      const lit = (r: SolveResult) => r.status === 'ok' && Math.abs(r.components[lamp.id]?.power ?? 0) > rated * 0.2
      const dark = (r: SolveResult) => Math.abs(r.components[lamp.id]?.power ?? 0) < rated * 0.01
      const good = dark(ff) && lit(tf) && lit(ft) && lit(tt)
      return ok(good, good ? '任一開關閉合皆可點亮燈泡' : !dark(ff) ? '兩顆開關都斷開時燈泡不該亮' : '請讓兩顆開關並聯後再與燈泡串聯')
    }
    case 'fuse_protects_lamp': {
      const f = findByLabel(circuit, cond.fuse), lamp = findByLabel(circuit, cond.lamp)
      if (!f || !lamp) return ok(false, '找不到保險絲或燈泡')
      const rated = Number(lamp.params.ratedPower ?? 6)
      const run = (blown: boolean) => solve({
        ...circuit,
        components: circuit.components.map((c) => (c.id === f.id ? { ...c, params: { ...c.params, blown } } : c)),
      }, { powered: ctx.powered })
      const normal = run(false), tripped = run(true)
      const pNormal = Math.abs(normal.components[lamp.id]?.power ?? 0), pTripped = Math.abs(tripped.components[lamp.id]?.power ?? 0)
      const good = normal.status === 'ok' && pNormal > rated * 0.2 && pTripped < rated * 0.01
      return ok(good, good ? '保險絲正常串聯在燈泡迴路上' : pNormal <= rated * 0.2 ? '保險絲正常時燈泡沒有亮' : '保險絲熔斷後燈泡仍亮著（沒有串聯在迴路上）')
    }
    case 'equivalent_resistance': {
      const src = cond.source ? findByLabel(circuit, cond.source) : sources(circuit)[0]
      if (!src) return ok(false, '電路中沒有電源')
      const r = resistanceSeenBySource(circuit, src.id)
      return ok(Number.isFinite(r) && Math.abs(r - cond.target) <= cond.tolerance, Number.isFinite(r) ? `目前等效電阻 ${pct(r)} Ω` : '電源兩端沒有連通的路徑（開路）')
    }
    case 'voltage_between': {
      const ka = refToKey(circuit, cond.a), kb = refToKey(circuit, cond.b)
      const v = ka && kb ? voltageBetween(res, ka, kb) : null
      return ok(v !== null && Math.abs(v - cond.target) <= cond.tolerance && res.status === 'ok', v === null ? '無法計算電壓' : `目前電壓 ${pct(v)} V`)
    }
    case 'series': {
      const ids = cond.labels.map((l) => findByLabel(circuit, l)?.id).filter(Boolean) as string[]
      const good = ids.length === cond.labels.length && componentsInSeries(circuit, ids)
      return ok(good, good ? '是串聯' : '目前不是串聯（串聯時兩元件之間的節點不可有分岔）')
    }
    case 'parallel': {
      const ids = cond.labels.map((l) => findByLabel(circuit, l)?.id).filter(Boolean) as string[]
      const good = ids.length === cond.labels.length && componentsInParallel(circuit, ids)
      return ok(good, good ? '是並聯' : '目前不是並聯（並聯元件的兩端必須接在同樣兩個節點）')
    }
    case 'connected': {
      const ka = refToKey(circuit, cond.a), kb = refToKey(circuit, cond.b)
      if (!ka || !kb) return ok(false, '找不到指定端子')
      const { uf } = buildConnectivity(circuit)
      return ok(uf.find(ka) === uf.find(kb), uf.find(ka) === uf.find(kb) ? '已連接' : '尚未連接')
    }
    case 'uses_components': {
      const n = circuit.components.filter((c) => c.type === cond.componentType && (c.fault ?? 'none') === 'none' && isWired(circuit, c.id)).length
      const good = (cond.min === undefined || n >= cond.min) && (cond.max === undefined || n <= cond.max)
      return ok(good, `目前電路中接線的 ${cond.componentType}：${n} 個`)
    }
    case 'identify_steps': {
      const ans = ctx.identifyAnswers ?? []
      const bad = cond.steps.findIndex((s, i) => !s.answers.some((a) => sameSet(a, ans[i] ?? [])))
      return ok(bad === -1, bad === -1 ? '全部辨識正確' : `第 ${bad + 1} 題「${cond.steps[bad].prompt}」尚未正確`)
    }
    case 'polarity_marks': {
      const marks = (circuit.annotations ?? []).filter((a) => a.kind === 'plus' && a.targetComponentId)
      const wrong: string[] = []
      for (const label of cond.labels) {
        const c = findByLabel(circuit, label)
        if (!c) continue
        const r = res.components[c.id]
        const terms = TERMINAL_DEFS[c.type]
        const high = (r?.voltage ?? 0) >= 0 ? terms[0].id : terms[1].id
        const m = marks.find((a) => a.targetComponentId === c.id)
        if (!m || m.targetTerminal !== high) wrong.push(label)
      }
      return ok(wrong.length === 0, wrong.length ? `${wrong.join('、')} 的「+」位置不正確或尚未標示` : '極性全部正確')
    }
    case 'current_arrows': {
      const arrows = (circuit.annotations ?? []).filter((a) => a.kind === 'arrow' && a.targetComponentId)
      const wrong: string[] = []
      for (const label of cond.labels) {
        const c = findByLabel(circuit, label)
        if (!c) continue
        const i = res.components[c.id]?.current ?? 0
        const want = i >= 0 ? 'a_to_b' : 'b_to_a'
        const m = arrows.find((a) => a.targetComponentId === c.id)
        if (!m || m.direction !== want) wrong.push(label)
      }
      return ok(wrong.length === 0, wrong.length ? `${wrong.join('、')} 的電流方向不正確或尚未標示` : '電流方向全部正確')
    }
    case 'equipotential_selection': {
      const sel = ctx.selectedTerminals ?? []
      if (sel.length < cond.minTerminals) return ok(false, `請至少選 ${cond.minTerminals} 個端子（目前 ${sel.length} 個）`)
      const { uf } = buildConnectivity(circuit)
      const nodes = new Set(sel.map((k) => uf.find(k)))
      const comps = new Set(sel.map((k) => k.split(':')[0]))
      const good = nodes.size === 1 && comps.size >= 2
      return ok(good, good ? '這些端子在同一個節點上，電位相同' : nodes.size > 1 ? '選取的端子不在同一個節點上' : '請選擇不同元件上的端子')
    }
    case 'meter_measure': {
      const m = ctx.meter
      if (!m) return ok(false, '尚未使用三用電表')
      const reading = readMeter(circuit, m, ctx.powered)
      const target = cond.across ? findByLabel(circuit, cond.across) : cond.through ? findByLabel(circuit, cond.through) : undefined
      if (!target) return ok(false, '找不到量測目標')
      const terms = TERMINAL_DEFS[target.type]
      const { uf } = buildConnectivity(circuit)
      if (!m.red.key || !m.black.key) return ok(false, '表筆尚未接觸測量點')
      if (cond.quantity === 'voltage') {
        if (m.dial !== 'DCV' || m.redJack !== 'VOHM') return ok(false, '請把旋鈕轉到 DC V，紅色測試線插 VΩ')
        const nodes = [uf.find(terminalKey(target.id, terms[0].id)), uf.find(terminalKey(target.id, terms[1].id))]
        const probe = [uf.find(m.red.key), uf.find(m.black.key)]
        const across = (probe[0] === nodes[0] && probe[1] === nodes[1]) || (probe[0] === nodes[1] && probe[1] === nodes[0])
        if (!across) return ok(false, `表筆沒有跨接在 ${target.label} 兩端`)
        if (cond.requirePositive && (reading.value ?? 0) < 0) return ok(false, '讀值為負：紅黑表筆接反了')
        const expected = voltageBetween(res, m.red.key, m.black.key) ?? 0
        return ok(reading.value !== null && Math.abs((reading.value ?? 0) - expected) <= cond.tolerance, `電表讀值 ${reading.display} ${reading.unit}`)
      }
      if (cond.quantity === 'current') {
        if (m.dial !== 'DCA' || (m.redJack !== 'MA' && m.redJack !== 'A')) return ok(false, '請把旋鈕轉到 DC A，紅色測試線插 mA 或 A 插孔')
        const mr = reading.result
        const iMeter = reading.meterCurrent ?? 0
        const iT = mr?.components[target.id]?.current ?? 0
        const series = Math.abs(iMeter) > 1e-6 && Math.abs(Math.abs(iMeter) - Math.abs(iT)) <= Math.max(cond.tolerance, Math.abs(iT) * 0.01)
        return ok(series && mr?.status === 'ok', series ? `電表讀值 ${reading.display} ${reading.unit}` : '電表沒有串聯在該支路上（電流表必須讓待測電流全部流過電表）')
      }
      if (m.dial !== 'OHM' || m.redJack !== 'VOHM') return ok(false, '請把旋鈕轉到 Ω，紅色測試線插 VΩ')
      if (ctx.powered) return ok(false, '量電阻前要先關閉電源')
      const nodes = [uf.find(terminalKey(target.id, terms[0].id)), uf.find(terminalKey(target.id, terms[1].id))]
      const probe = [uf.find(m.red.key), uf.find(m.black.key)]
      const across = (probe[0] === nodes[0] && probe[1] === nodes[1]) || (probe[0] === nodes[1] && probe[1] === nodes[0])
      return ok(across && reading.value !== null && Number.isFinite(reading.value), across ? `電表讀值 ${reading.display} ${reading.unit}` : `表筆沒有跨接在 ${target.label} 兩端`)
    }
    case 'find_fault': {
      const marks = ctx.faultMarks ?? []
      const good = sameSet(marks, cond.answer)
      return ok(good, good ? '故障位置正確' : marks.length ? '標記的位置不是故障點（或還有遺漏）' : '尚未標記故障位置')
    }
    case 'answer_value': {
      const v = ctx.answerValue
      return ok(v !== null && v !== undefined && Math.abs(v - cond.target) <= cond.tolerance, v == null ? '尚未輸入數值' : `你輸入 ${v} ${cond.unit}`)
    }
  }
}

function sameSet(a: string[], b: string[]) {
  return a.length === b.length && a.every((x) => b.includes(x))
}

function isWired(circuit: Circuit, cid: string) {
  return circuit.wires.some((w) => ('componentId' in w.a && w.a.componentId === cid) || ('componentId' in w.b && w.b.componentId === cid))
}

export function evaluateAll(conds: Condition[], ctx: CheckContext): { passed: boolean; results: ConditionResult[]; solve: SolveResult } {
  const res = solve(ctx.circuit, { powered: ctx.powered })
  const results = conds.map((c) => evaluate(c, ctx, res))
  return { passed: results.every((r) => r.ok), results, solve: res }
}
