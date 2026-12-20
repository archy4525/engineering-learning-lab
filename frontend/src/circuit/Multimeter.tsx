import { AlertTriangle, ChevronDown, ChevronUp, RotateCcw } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { readMeter } from './meter'
import { type Dial, type Jack, useEditor } from './store'

const DIALS: { id: Dial; label: string; disabled?: boolean }[] = [
  { id: 'OFF', label: 'OFF' }, { id: 'DCV', label: 'V⎓' }, { id: 'ACV', label: 'V~', disabled: true },
  { id: 'DCA', label: 'A⎓' }, { id: 'OHM', label: 'Ω' }, { id: 'CONT', label: '•))' }, { id: 'DIODE', label: '→|', disabled: true },
]
const JACKS: { id: Jack; label: string; note: string }[] = [
  { id: 'A', label: '10A', note: '大電流（保險絲 10 A）' },
  { id: 'MA', label: 'mA', note: '小電流（保險絲 400 mA）' },
  { id: 'COM', label: 'COM', note: '共同端（黑線）' },
  { id: 'VOHM', label: 'VΩ', note: '電壓、電阻、通路' },
]

let audioCtx: AudioContext | null = null
function beep() {
  try {
    audioCtx ??= new AudioContext()
    const o = audioCtx.createOscillator(), g = audioCtx.createGain()
    o.frequency.value = 2700
    g.gain.value = 0.05
    o.connect(g).connect(audioCtx.destination)
    o.start()
    o.stop(audioCtx.currentTime + 0.18)
  } catch { /* audio unavailable */ }
}

export default function Multimeter({ className = '' }: { className?: string }) {
  const { circuit, meter, powered, setMeter } = useEditor()
  const reading = useMemo(() => readMeter(circuit, meter, powered), [circuit, meter, powered])
  const [carry, setCarry] = useState<'red' | 'black' | null>(null)
  const [open, setOpen] = useState(true)
  const [flash, setFlash] = useState<string | null>(null)
  const lastBeep = useRef(0)

  useEffect(() => {
    if (reading.blowFuse) {
      setMeter(reading.blowFuse === 'MA' ? { fuseMA: true } : { fuseA: true })
      setFlash(reading.warnings[reading.warnings.length - 1] ?? '保險絲熔斷')
    }
  }, [reading.blowFuse, reading.warnings, setMeter])

  useEffect(() => {
    if (reading.beep && meter.beep && Date.now() - lastBeep.current > 600) { lastBeep.current = Date.now(); beep() }
  }, [reading.beep, reading.value, meter.beep])

  const plug = (which: 'red' | 'black', jack: Jack | null) => {
    setMeter(which === 'red' ? { redJack: jack } : { blackJack: jack })
    setCarry(null)
  }

  const onPlugUp = (e: React.PointerEvent) => {
    if (!carry) return
    const el = document.elementFromPoint(e.clientX, e.clientY) as HTMLElement | null
    const jack = el?.closest('[data-jack]')?.getAttribute('data-jack') as Jack | null
    if (jack) plug(carry, jack)
  }

  const plugIn = (jack: Jack) => {
    if (carry) { plug(carry, jack); return }
    // tapping an occupied jack pulls that lead out
    if (meter.redJack === jack) setMeter({ redJack: null })
    else if (meter.blackJack === jack) setMeter({ blackJack: null })
  }

  return (
    <div className={`w-64 select-none rounded-2xl border-2 border-amber-600/70 bg-gradient-to-b from-amber-500/90 to-amber-700/90 p-2 text-ink-950 shadow-2xl ${className}`}
      onPointerUp={onPlugUp} data-testid="multimeter">
      <div className="flex items-center justify-between px-1 text-[11px] font-bold">
        <span>DIGITAL MULTIMETER 三用電表</span>
        <button className="rounded p-0.5 hover:bg-amber-400" onClick={() => setOpen(!open)} aria-label="收合">{open ? <ChevronDown size={14} /> : <ChevronUp size={14} />}</button>
      </div>
      <div className="mt-1 rounded-lg border-4 border-ink-800 bg-[#b9c9a5] px-2 py-1 font-mono text-ink-950 shadow-inner" data-testid="meter-lcd">
        <div className="flex items-baseline justify-end gap-1">
          <span className="text-3xl font-bold tracking-wider">{reading.display || ' '}</span>
          <span className="w-10 text-sm">{reading.unit}</span>
        </div>
        <div className="flex justify-between text-[10px]">
          <span>{meter.dial === 'OFF' ? '' : meter.dial}</span>
          <span>{reading.beep ? '♪ BEEP' : ''}{meter.fuseMA ? ' mA-FUSE✕' : ''}{meter.fuseA ? ' A-FUSE✕' : ''}</span>
        </div>
      </div>
      {open && (
        <>
          <div className="mt-2 grid grid-cols-4 gap-1">
            {DIALS.map((d) => (
              <button key={d.id} disabled={d.disabled} onClick={() => setMeter({ dial: d.id })} data-testid={`dial-${d.id}`}
                className={`rounded-md px-1 py-1 text-xs font-bold ${meter.dial === d.id ? 'bg-ink-900 text-amber-300' : 'bg-amber-200/80 hover:bg-amber-100'} disabled:opacity-40`}
                title={d.disabled ? '第二階段功能' : undefined}>{d.label}</button>
            ))}
          </div>
          <div className="mt-2 grid grid-cols-4 gap-1">
            {JACKS.map((j) => {
              const red = meter.redJack === j.id, black = meter.blackJack === j.id
              return (
                <button key={j.id} data-jack={j.id} onClick={() => plugIn(j.id)} title={j.note} data-testid={`jack-${j.id}`}
                  className={`flex flex-col items-center rounded-md bg-ink-900 py-1 text-[10px] font-bold ${carry ? 'ring-2 ring-white/70' : ''}`}>
                  <span className={`mb-0.5 h-5 w-5 rounded-full border-4 ${red ? 'border-red-500 bg-red-600' : black ? 'border-slate-400 bg-slate-700' : 'border-ink-600 bg-black'}`} />
                  <span className="text-amber-200">{j.label}</span>
                </button>
              )
            })}
          </div>
          <div className="mt-2 flex items-center justify-between gap-1 text-[11px]">
            {(['red', 'black'] as const).map((w) => (
              <button key={w} onPointerDown={() => setCarry(carry === w ? null : w)} data-testid={`plug-${w}`}
                className={`flex-1 rounded-md px-1 py-1 font-semibold ${w === 'red' ? 'bg-red-600 text-white' : 'bg-slate-700 text-white'} ${carry === w ? 'ring-2 ring-white' : ''}`}>
                {carry === w ? '點選插孔…' : `${w === 'red' ? '紅' : '黑'}線插頭`}
              </button>
            ))}
            <button className="rounded-md bg-ink-900 px-1.5 py-1 text-amber-200" title="更換保險絲" onClick={() => { setMeter({ fuseMA: false, fuseA: false }); setFlash(null) }} data-testid="replace-fuse">
              <RotateCcw size={12} />
            </button>
          </div>
          <p className="mt-1 text-[10px] leading-snug text-ink-900/80">拖曳或點選插頭再點插孔；在畫布上把紅、黑表筆拖到測量點。</p>
        </>
      )}
      {(reading.warnings.length > 0 || flash) && (
        <div className="mt-1 space-y-0.5 rounded-md bg-ink-950/90 p-1.5 text-[11px] text-amber-200" data-testid="meter-warnings">
          {flash && <div className="flex gap-1 text-rose-300"><AlertTriangle size={12} className="mt-0.5 shrink-0" />{flash}</div>}
          {reading.warnings.map((w, i) => <div key={i}>• {w}</div>)}
        </div>
      )}
    </div>
  )
}
