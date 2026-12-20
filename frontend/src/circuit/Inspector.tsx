import { RotateCw, Trash2 } from 'lucide-react'
import { useMemo } from 'react'
import { fmtSI } from './CircuitCanvas'
import { type CircuitComponent, infoOf, isTerminalEnd } from './model'
import { solve } from './solver'
import { useEditor } from './store'

const PARAM_META: Record<string, { label: string; unit: string; min: number; max: number; log?: boolean; step?: number }> = {
  resistance: { label: '電阻 Resistance', unit: 'Ω', min: 1, max: 1e6, log: true },
  voltage: { label: '電壓 Voltage', unit: 'V', min: 0, max: 48, step: 0.5 },
  internalResistance: { label: '內阻 Internal R', unit: 'Ω', min: 0, max: 10, step: 0.1 },
  current: { label: '電流 Current', unit: 'A', min: 0, max: 5, step: 0.01 },
  ratedPower: { label: '額定功率 Rated P', unit: 'W', min: 0.125, max: 100, log: true },
  capacitance: { label: '電容 Capacitance', unit: 'F', min: 1e-9, max: 1e-2, log: true },
  inductance: { label: '電感 Inductance', unit: 'H', min: 1e-6, max: 10, log: true },
}

const STATUS_ZH: Record<string, string> = {
  ok: '正常', open: '開路（沒有完整迴路）', short_circuit: '短路！', source_shorted: '電源被直接短路！',
  conflicting_sources: '電壓源互相衝突', unsolvable: '無法求解', empty: '空電路',
}

function ParamField({ c, k, disabled }: { c: CircuitComponent; k: string; disabled: boolean }) {
  const { setParam } = useEditor()
  const meta = PARAM_META[k]
  const v = Number(c.params[k] ?? 0)
  if (!meta) return null
  const toSlider = (x: number) => (meta.log ? Math.log10(Math.max(x, meta.min)) : x)
  const fromSlider = (x: number) => (meta.log ? +(10 ** x).toPrecision(3) : x)
  return (
    <label className="block space-y-1">
      <span className="label">{meta.label}</span>
      <div className="flex items-center gap-2">
        <input type="range" className="flex-1 accent-teal-400" disabled={disabled}
          min={toSlider(meta.min)} max={toSlider(meta.max)} step={meta.log ? 0.01 : meta.step ?? 0.1} value={toSlider(v)}
          onChange={(e) => setParam(c.id, k, fromSlider(Number(e.target.value)))} />
        <input type="number" className="input w-24" disabled={disabled} value={c.params[k] == null ? '' : v} step="any"
          data-testid={`param-${k}`}
          onChange={(e) => { const n = parseFloat(e.target.value); if (Number.isFinite(n) && n >= 0) setParam(c.id, k, n) }} />
        <span className="w-4 text-xs text-ink-400">{meta.unit}</span>
      </div>
    </label>
  )
}

export default function Inspector({ allowFaults = false }: { allowFaults?: boolean }) {
  const s = useEditor()
  const { circuit, selection, powered, mode } = s
  const res = useMemo(() => solve(circuit, { powered }), [circuit, powered])
  const comp = selection.components.length === 1 ? circuit.components.find((c) => c.id === selection.components[0]) : undefined
  const wire = selection.wires.length === 1 ? circuit.wires.find((w) => w.id === selection.wires[0]) : undefined

  if (comp) {
    const r = res.components[comp.id]
    const info = infoOf(comp.type)
    const editLocked = !!comp.locked?.edit
    return (
      <div className="space-y-3 text-sm" data-testid="inspector">
        <div className="flex items-center justify-between">
          <div>
            <div className="font-semibold">{comp.label}</div>
            <div className="text-xs text-ink-400">{info.nameZh}（{info.nameEn}）</div>
          </div>
          <div className="flex gap-1">
            <button className="btn-ghost px-2" onClick={() => s.rotateSelection()} title="旋轉 (R)" disabled={!!comp.locked?.move}><RotateCw size={14} /></button>
            <button className="btn-danger px-2" onClick={() => s.deleteSelection()} title="刪除 (Del)" disabled={!!comp.locked?.delete}><Trash2 size={14} /></button>
          </div>
        </div>
        {!editLocked && (
          <label className="block">
            <span className="label">標籤 Label</span>
            <input className="input mt-1 w-full" value={comp.label} maxLength={12} onChange={(e) => s.updateComponent(comp.id, { label: e.target.value })} />
          </label>
        )}
        {Object.keys(comp.params).filter((k) => k in PARAM_META).map((k) => <ParamField key={k} c={comp} k={k} disabled={editLocked} />)}
        {comp.type === 'switch' && (
          <button className="btn-primary w-full" onClick={() => s.setParam(comp.id, 'closed', !comp.params.closed)} data-testid="toggle-switch">
            {comp.params.closed ? '斷開開關' : '閉合開關'}（目前：{comp.params.closed ? '閉合' : '斷開'}）
          </button>
        )}
        {allowFaults && mode === 'teach' && comp.type !== 'junction' && (
          <label className="block">
            <span className="label">故障模擬 Fault</span>
            <select className="input mt-1 w-full" value={comp.fault ?? 'none'} onChange={(e) => s.updateComponent(comp.id, { fault: e.target.value as CircuitComponent['fault'] })}>
              <option value="none">正常</option><option value="open">開路（斷線）</option><option value="short">短路</option>
            </select>
          </label>
        )}
        {r && mode === 'teach' && comp.type !== 'junction' && comp.type !== 'ground' && comp.type !== 'testpoint' && (
          <div className="grid grid-cols-3 gap-1 rounded-lg bg-ink-850 p-2 text-center text-xs">
            <div><div className="label">電壓 V</div><div className="font-mono">{fmtSI(r.voltage, 'V')}</div></div>
            <div><div className="label">電流 I</div><div className="font-mono">{fmtSI(r.current, 'A')}</div></div>
            <div><div className="label">功率 P</div><div className="font-mono">{fmtSI(r.power, 'W')}</div></div>
          </div>
        )}
        {comp.recognized && <p className="text-xs text-amber-300">此元件由教材圖片自動辨識，數值請對照原圖確認。</p>}
      </div>
    )
  }

  if (wire) {
    const describeEnd = (side: 'a' | 'b') => {
      const e = wire[side]
      if (!isTerminalEnd(e)) return '（懸空，未接任何端子）'
      const c = circuit.components.find((x) => x.id === e.componentId)
      return `${c?.label ?? '?'} 的 ${e.terminal} 端`
    }
    return (
      <div className="space-y-3 text-sm" data-testid="inspector">
        <div className="flex items-center justify-between">
          <div className="font-semibold">導線 Wire</div>
          <button className="btn-danger px-2" onClick={() => s.deleteSelection()} disabled={wire.locked}><Trash2 size={14} /></button>
        </div>
        <div className="text-xs text-ink-300">端點 A：{describeEnd('a')}<br />端點 B：{describeEnd('b')}</div>
        {!wire.locked && (
          <>
            <label className="block"><span className="label">顏色</span>
              <div className="mt-1 flex gap-1">
                {['#38bdf8', '#ef4444', '#22c55e', '#facc15', '#e2e8f0', '#a78bfa'].map((col) => (
                  <button key={col} className={`h-6 w-6 rounded-full border-2 ${wire.color === col ? 'border-white' : 'border-transparent'}`} style={{ background: col }} onClick={() => s.updateWire(wire.id, { color: col })} />
                ))}
              </div>
            </label>
            <label className="block"><span className="label">標籤</span>
              <input className="input mt-1 w-full" value={wire.label ?? ''} maxLength={20} onChange={(e) => s.updateWire(wire.id, { label: e.target.value })} />
            </label>
            <p className="text-xs text-ink-400">拖曳兩端的圓形把手可以拔除或改接；雙擊導線可新增轉折點，雙擊轉折點可刪除。</p>
          </>
        )}
      </div>
    )
  }

  const errors = res.issues.filter((i) => i.severity !== 'info')
  return (
    <div className="space-y-2 text-sm" data-testid="inspector">
      <div className="font-semibold">電路狀態</div>
      <div className={`rounded-lg px-2 py-1 text-xs ${res.status === 'ok' ? 'bg-emerald-950 text-emerald-300' : res.status.includes('short') ? 'bg-rose-950 text-rose-300' : 'bg-ink-850 text-ink-300'}`} data-testid="circuit-status">
        {powered ? STATUS_ZH[res.status] ?? res.status : '電源關閉'}
      </div>
      {mode === 'teach' && errors.map((i, k) => <div key={k} className="text-xs text-amber-300">• {i.message}</div>)}
      <p className="text-xs text-ink-400">點選元件或導線可查看與修改參數。從端子拖曳可拉出導線；交叉的導線不會連通，只有接到端子或接點才算連接。</p>
    </div>
  )
}
