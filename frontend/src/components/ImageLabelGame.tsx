// Image-based labelling on the original textbook figure. Answers are relative-coordinate regions
// stored with the figure; grading never uses absolute pixels.
import { CheckCircle2, RotateCcw, XCircle } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import type { FigureAnnotationT, Region } from '../lib/api'

type Pt = [number, number]
const TYPE_ZH: Record<string, string> = {
  resistor: '電阻', variable_resistor: '可變電阻', battery: '電池', dc_source: '直流電源', current_source: '電流源',
  capacitor: '電容', inductor: '電感', switch: '開關', lamp: '燈泡', diode: '二極體', led: 'LED', ground: '接地',
  voltmeter: '電壓表', ammeter: '電流表', ac_source: '交流電源', fuse: '保險絲',
}
const typeName = (t: string) => TYPE_ZH[t] ?? t
const inRect = (p: Pt, r: [number, number, number, number], pad = 0.015) => p[0] >= r[0] - pad && p[0] <= r[2] + pad && p[1] >= r[1] - pad && p[1] <= r[3] + pad

interface Props { imageUrl: string; task: FigureAnnotationT; onResult?: (ok: boolean) => void }

export default function ImageLabelGame({ imageUrl, task, onResult }: Props) {
  const imgRef = useRef<HTMLDivElement>(null)
  const regions = (task.answer_key.regions as Region[]) ?? []
  const [taps, setTaps] = useState<Pt[]>([])
  const [placed, setPlaced] = useState<Record<string, Pt>>({})
  const [carry, setCarry] = useState<string | null>(null)
  const [dragging, setDragging] = useState<string | null>(null)
  useEffect(() => {
    const clear = () => setDragging(null)
    window.addEventListener('pointerup', clear)
    return () => window.removeEventListener('pointerup', clear)
  }, [])
  const [checked, setChecked] = useState<null | { ok: boolean; detail: string[] }>(null)
  // chips name the component type: the textbook figure has no printed R1/R2 designators to match against
  const chips = useMemo(() => regions.filter((r) => r.type).map((r) => ({ id: r.id, type: r.type, text: typeName(r.type) }))
    .sort(() => Math.random() - 0.5), [task])
  const chipText = (id: string) => chips.find((c) => c.id === id)?.text ?? id

  const rel = (e: { clientX: number; clientY: number }): Pt => {
    const r = imgRef.current!.getBoundingClientRect()
    return [(e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height]
  }
  // touch pointers stay captured by the chip, so a drag is resolved where it is released
  const dropChip = (l: string, e: React.PointerEvent) => {
    const p = rel(e)
    if (p[0] < 0 || p[0] > 1 || p[1] < 0 || p[1] > 1) return
    setPlaced((cur) => ({ ...cur, [l]: p })); setCarry(null); setChecked(null)
  }
  const onImage = (e: React.PointerEvent) => {
    const p = rel(e)
    setChecked(null)
    if (task.task_type === 'label') {
      if (carry) { setPlaced({ ...placed, [carry]: p }); setCarry(null) }
      return
    }
    if (task.task_type === 'polarity' || task.task_type === 'point') { setTaps([p]); return }
    // select_all: tapping near an existing tap removes it
    const near = taps.findIndex((t) => Math.hypot(t[0] - p[0], t[1] - p[1]) < 0.04)
    setTaps(near >= 0 ? taps.filter((_, i) => i !== near) : [...taps, p])
  }

  const grade = () => {
    const detail: string[] = []
    let ok = false
    if (task.task_type === 'select_all') {
      const hit = regions.map((r) => taps.some((t) => inRect(t, r.rect)))
      const stray = taps.filter((t) => !regions.some((r) => inRect(t, r.rect))).length
      ok = hit.every(Boolean) && stray === 0
      detail.push(`找到 ${hit.filter(Boolean).length} / ${regions.length} 個`)
      if (stray) detail.push(`有 ${stray} 個點不在目標元件上`)
    } else if (task.task_type === 'label') {
      // same-type chips are interchangeable: each must sit on a distinct component of its type
      const used = new Set<string>()
      const wrong: string[] = []
      for (const c of chips) {
        const p = placed[c.id]
        const r = p && regions.find((x) => x.type === c.type && !used.has(x.id) && inRect(p, x.rect))
        if (r) used.add(r.id); else wrong.push(c.text)
      }
      ok = wrong.length === 0
      detail.push(ok ? '所有標籤位置正確' : `位置不正確或未放置：${wrong.join('、')}`)
    } else if (task.task_type === 'polarity') {
      const pts = (task.answer_key.plus_points as Pt[]) ?? []
      const p = taps[0]
      ok = !!p && pts.some((q) => Math.hypot(q[0] - p[0], q[1] - p[1]) < 0.08)
      detail.push(ok ? '正極位置正確' : '這裡不是正極（長線那一側才是正極）')
    } else if (task.task_type === 'point') {
      const pts = (task.answer_key.points as Pt[]) ?? []
      const radius = Number(task.answer_key.radius ?? 0.06)
      ok = !!taps[0] && pts.some((q) => Math.hypot(q[0] - taps[0][0], q[1] - taps[0][1]) < radius)
      detail.push(ok ? '位置正確' : '位置不正確')
    }
    setChecked({ ok, detail })
    onResult?.(ok)
  }

  const reset = () => { setTaps([]); setPlaced({}); setChecked(null); setCarry(null) }

  return (
    <div className="space-y-2" data-testid={`label-game-${task.task_type}`}>
      <div className="flex flex-wrap items-center gap-2">
        <div className="font-semibold text-amber-200">{task.prompt}</div>
        {!task.verified && <span className="chip border-amber-700 text-amber-300">答案由向量幾何自動產生，尚未人工驗證</span>}
        {task.verified && <span className="chip border-emerald-700 text-emerald-300">已人工驗證</span>}
      </div>
      {task.task_type === 'label' && (
        <div className="flex flex-wrap gap-1">
          {chips.map(({ id: l, text }) => (
            <button key={l} onClick={() => setCarry(carry === l ? null : l)} data-testid={`label-chip-${l}`}
              onPointerDown={() => setDragging(l)} onPointerUp={(e) => { setDragging(null); dropChip(l, e) }}
              className={`chip cursor-grab touch-none ${carry === l ? 'border-brand-400 bg-brand-500 text-ink-950' : placed[l] ? 'border-ink-600 text-ink-400' : 'border-brand-600 text-brand-300'}`}>{text}</button>
          ))}
          <span className="text-xs text-ink-400">{carry ? `點圖上的元件放置「${chipText(carry)}」` : '把標籤拖到圖上的元件，或先點標籤再點元件'}</span>
        </div>
      )}
      <div ref={imgRef} className="relative w-full max-w-3xl cursor-crosshair touch-none overflow-hidden rounded-lg bg-white" onPointerDown={onImage}
        onPointerUp={(e) => { if (dragging) { dropChip(dragging, e); setDragging(null) } }} data-testid="label-image">
        <img src={imageUrl} alt="教材原圖" className="block h-auto w-full select-none" draggable={false} />
        {taps.map((t, i) => <span key={i} className="pointer-events-none absolute h-5 w-5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-fuchsia-500 bg-fuchsia-400/30" style={{ left: `${t[0] * 100}%`, top: `${t[1] * 100}%` }} />)}
        {Object.entries(placed).map(([l, t]) => (
          <span key={l} className="pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 rounded bg-fuchsia-600 px-1 text-xs font-bold text-white" style={{ left: `${t[0] * 100}%`, top: `${t[1] * 100}%` }}>{chipText(l)}</span>
        ))}
        {checked && regions.map((r) => (
          <span key={r.id} className={`pointer-events-none absolute border-2 ${checked.ok ? 'border-emerald-500' : 'border-amber-400'} border-dashed`}
            style={{ left: `${r.rect[0] * 100}%`, top: `${r.rect[1] * 100}%`, width: `${(r.rect[2] - r.rect[0]) * 100}%`, height: `${(r.rect[3] - r.rect[1]) * 100}%` }} />
        ))}
      </div>
      <div className="flex items-center gap-2">
        <button className="btn-primary" onClick={grade} data-testid="label-check">檢查</button>
        <button className="btn-ghost" onClick={reset}><RotateCcw size={14} />重來</button>
        {checked && (
          <span className={`flex items-center gap-1 text-sm ${checked.ok ? 'text-emerald-300' : 'text-rose-300'}`} data-testid="label-result">
            {checked.ok ? <CheckCircle2 size={16} /> : <XCircle size={16} />}{checked.ok ? '正確！' : '再試試看'}：{checked.detail.join('；')}
          </span>
        )}
      </div>
    </div>
  )
}
