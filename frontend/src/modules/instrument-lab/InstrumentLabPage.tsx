import { useMutation } from '@tanstack/react-query'
import { Activity, AlertTriangle, CheckCircle2, Gauge, ShieldCheck } from 'lucide-react'
import { useMemo, useState } from 'react'
import { Link } from 'react-router'
import { CartesianGrid, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import KaTeXMath from '../../components/KaTeXMath'
import { api } from '../../lib/api'

type MeterDial = 'DCV' | 'DCA' | 'OHM' | 'CONT' | 'ACV' | 'DIODE'
type JackPos = 'VΩ' | 'mA' | '10A'
type TestTarget = 'battery_9v' | 'resistor_1k' | 'led_diode' | 'open_wire' | 'short_wire' | 'psu_12v_load'
type WaveKind = 'sine' | 'square' | 'pwm' | 'half_rect' | 'rc_step'

const TARGETS: Record<TestTarget, { label: string; powered: boolean; v: number; r: number; i_ma: number; vf?: number; note: string }> = {
  battery_9v: { label: '9V 直流電池（帶電）', powered: true, v: 9.12, r: 1.5, i_ma: 9120, note: '帶電電壓源，切勿用 Ω 檔或 mA 檔直接並聯！' },
  psu_12v_load: { label: '12V 電源串聯 100Ω 負載', powered: true, v: 12.0, r: 100, i_ma: 120, note: '正常負載迴路，串聯量電流為 120 mA。' },
  resistor_1k: { label: '已斷電 1 kΩ 色碼電阻', powered: false, v: 0, r: 1000, i_ma: 0, note: '棕-黑-紅-金，斷電後可用 Ω 檔精準測量。' },
  led_diode: { label: '已斷電 1N4148 矽二極體', powered: false, v: 0, r: 999999, i_ma: 0, vf: 0.68, note: '順向導通壓降約 0.68 V，逆向為 OL。' },
  open_wire: { label: '內部斷裂導線（開路）', powered: false, v: 0, r: Infinity, i_ma: 0, note: '斷線時導通檔不蜂鳴、Ω 檔顯示 OL。' },
  short_wire: { label: '完好銅導線（導通）', powered: false, v: 0, r: 0.3, i_ma: 0, note: '電阻 < 50 Ω，導通檔發出蜂鳴提示。' },
}

export default function InstrumentLabPage() {
  const [tab, setTab] = useState<'dmm' | 'scope'>('dmm')

  // Digital Multimeter state
  const [dial, setDial] = useState<MeterDial>('DCV')
  const [redJack, setRedJack] = useState<JackPos>('VΩ')
  const [target, setTarget] = useState<TestTarget>('psu_12v_load')
  const [reversed, setReversed] = useState(false)
  const [powerSwitch, setPowerSwitch] = useState(true)
  const [fuseBlown, setFuseBlown] = useState(false)

  // Oscilloscope state
  const [wave, setWave] = useState<WaveKind>('sine')
  const [amp, setAmp] = useState(10)
  const [freq, setFreq] = useState(100)
  const [duty, setDuty] = useState(50)

  const verifyMut = useMutation({
    mutationFn: () => api.post<{ ok: boolean; expected: number; unit: string }>('/simulators/verify', {
      verifier_key: 'ac_rms', params: { Vpeak: amp }, claimed: amp / Math.SQRT2,
    }),
  })

  const t = TARGETS[target]
  const isLive = t.powered && powerSwitch

  const meterReadout = useMemo(() => {
    const sign = reversed ? -1 : 1
    if (dial === 'DCA') {
      if (redJack === 'VΩ') return { display: 'LEAD Err', unit: '', status: 'err' as const, msg: '插孔錯誤！量電流時紅表筆必須從 VΩ 換插到 mA 或 10A 插孔。' }
      if (fuseBlown) return { display: 'FUSE OPEN', unit: '', status: 'err' as const, msg: 'mA 保險絲已熔斷！請點下方「更換虛擬保險絲」重置。' }
      if (target === 'battery_9v' && isLive) {
        return { display: 'OVERLOAD!', unit: 'FUSE!', status: 'danger' as const, msg: '危險！電流表內阻極低，直接並聯 9V 電池造成短路燒斷 mA 保險絲！' }
      }
      const val = isLive ? (t.i_ma * sign) : 0
      return { display: redJack === '10A' ? (val / 1000).toFixed(3) : val.toFixed(1), unit: redJack === '10A' ? 'A' : 'mA', status: 'ok' as const, msg: reversed ? '負號表示紅黑表筆反接（電流由黑筆流入）。' : '串聯電流讀值正常。' }
    }
    if (redJack !== 'VΩ') {
      return { display: 'JACK Err', unit: '', status: 'err' as const, msg: `目前檔位 (${dial}) 必須將紅線插回 VΩ 插孔！` }
    }
    if (dial === 'DCV') {
      const v = isLive ? t.v * sign : 0
      return { display: v.toFixed(2), unit: 'V DC', status: 'ok' as const, msg: reversed && isLive ? '讀值為負：紅黑表筆極性反接。' : isLive ? '高阻抗並聯量測直流電壓正常。' : '待測電路未通電，讀值 0.00 V。' }
    }
    if (dial === 'ACV') {
      return { display: isLive ? '0.00' : '0.00', unit: 'V AC', status: 'ok' as const, msg: '純直流電源的交流分量為 0 V（切換示波器可觀察交流有效值）。' }
    }
    if (dial === 'OHM') {
      if (isLive) return { display: 'Err LIVE!', unit: '', status: 'err' as const, msg: '安全警告！量測電阻前必須先關閉電源，帶電量歐姆會損壞電表並產生錯誤讀值。' }
      if (!Number.isFinite(t.r)) return { display: 'OL', unit: 'Ω', status: 'ok' as const, msg: 'OL (Over Limit)：開路／斷線，阻值趨近無窮大。' }
      return { display: t.r >= 1000 ? (t.r / 1000).toFixed(2) : t.r.toFixed(1), unit: t.r >= 1000 ? 'kΩ' : 'Ω', status: 'ok' as const, msg: '斷電量測電阻讀值正確。' }
    }
    if (dial === 'CONT') {
      if (isLive) return { display: 'Err LIVE!', unit: '', status: 'err' as const, msg: '導通檔須在斷電狀態下量測！' }
      if (t.r < 50) return { display: `${t.r.toFixed(1)} 🔔`, unit: 'Ω 導通', status: 'ok' as const, msg: '蜂鳴器響起！兩端電阻 < 50 Ω，線路導通良好。' }
      return { display: 'OL', unit: '不導通', status: 'ok' as const, msg: '未導通（無蜂鳴）。' }
    }
    // DIODE
    if (isLive) return { display: 'Err LIVE!', unit: '', status: 'err' as const, msg: '二極體檔請先斷電。' }
    if (t.vf) {
      return reversed
        ? { display: 'OL', unit: '逆向截止', status: 'ok' as const, msg: '逆向偏壓截止（OL），代表二極體單向導電功能完好！' }
        : { display: t.vf.toFixed(2), unit: 'V (Vf)', status: 'ok' as const, msg: '順向導通壓降約 0.68 V（標準矽二極體 PN 接面特性）。' }
    }
    return { display: t.r < 50 ? '0.00' : 'OL', unit: 'V', status: 'ok' as const, msg: '非二極體待測件。' }
  }, [dial, redJack, target, reversed, isLive, fuseBlown, t])

  const scopeData = useMemo(() => {
    const pts = []
    for (let i = 0; i <= 80; i++) {
      const phase = (i / 40) * Math.PI * 2 // 2 full cycles
      let ch1 = 0
      if (wave === 'sine') ch1 = amp * Math.sin(phase)
      else if (wave === 'square') ch1 = Math.sin(phase) >= 0 ? amp : -amp
      else if (wave === 'pwm') ch1 = ((i % 40) / 40) * 100 < duty ? amp : 0
      else if (wave === 'half_rect') ch1 = Math.max(0, amp * Math.sin(phase) - 0.7)
      else if (wave === 'rc_step') ch1 = amp * (1 - Math.exp(-i / 14))
      pts.push({ tMs: Number(((i / 40) * (1000 / freq)).toFixed(2)), ch1: Number(ch1.toFixed(3)) })
    }
    return pts
  }, [wave, amp, freq, duty])

  const rmsEst = wave === 'sine' ? amp / Math.SQRT2 : wave === 'square' ? amp : wave === 'pwm' ? amp * Math.sqrt(duty / 100) : wave === 'half_rect' ? amp / 2 : amp * 0.82

  return (
    <div className="mx-auto max-w-6xl space-y-4 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-xl font-bold">虛擬儀器實驗室（三用電表＋數位示波器）</h1>
          <p className="text-sm text-ink-400">練習正確插孔、檔位選擇、極性判讀、斷電安全檢查與波形量測；也可直接前往 2D 電路實驗室使用真實 MNA 表筆量測。</p>
        </div>
        <Link to="/circuit-lab/free" className="btn-ghost text-xs">前往自由電路實驗室接線量測 →</Link>
      </div>

      <div className="flex gap-2">
        <button className={tab === 'dmm' ? 'btn-primary text-sm' : 'btn-ghost text-sm'} onClick={() => setTab('dmm')}><Gauge size={15} />數位三用電表訓練台</button>
        <button className={tab === 'scope' ? 'btn-primary text-sm' : 'btn-ghost text-sm'} onClick={() => setTab('scope')}><Activity size={15} />雙軌訊號示波器</button>
      </div>

      {tab === 'dmm' ? (
        <div className="grid gap-4 lg:grid-cols-12">
          {/* Virtual Multimeter Body */}
          <div className="card space-y-4 border-amber-500/30 bg-slate-900 lg:col-span-5">
            <div className="flex items-center justify-between text-xs text-amber-300">
              <span className="font-bold tracking-wider">ENG-LAB DMM-890</span>
              <span>CAT III 600V（虛擬安全隔離）</span>
            </div>
            {/* LCD Screen */}
            <div className={`rounded-xl border-2 p-4 font-mono ${meterReadout.status === 'ok' ? 'border-emerald-700 bg-emerald-950/70 text-emerald-300' : 'border-rose-500 bg-rose-950/70 text-rose-200'}`}>
              <div className="flex justify-between text-[11px] opacity-75">
                <span>MODE: {dial}</span>
                <span>RED JACK: {redJack}</span>
              </div>
              <div className="mt-2 flex items-baseline justify-end gap-2">
                <span className="text-4xl font-bold tracking-tight">{meterReadout.display}</span>
                <span className="text-sm">{meterReadout.unit}</span>
              </div>
            </div>

            {/* Dial selector */}
            <div>
              <div className="label mb-1.5">1. 旋轉檔位旋鈕</div>
              <div className="grid grid-cols-3 gap-1.5">
                {([['DCV', 'DC V 直流電壓'], ['DCA', 'DC A 直流電流'], ['OHM', 'Ω 電阻'], ['CONT', '•)) 導通蜂鳴'], ['DIODE', '▶| 二極體'], ['ACV', 'AC V 交流']] as [MeterDial, string][]).map(([k, lbl]) => (
                  <button key={k} onClick={() => {
                    setDial(k)
                    if (k === 'DCA' && redJack !== 'VΩ' && target === 'battery_9v' && isLive) setFuseBlown(true)
                  }} className={`rounded-lg border px-2 py-1.5 text-xs ${dial === k ? 'border-amber-400 bg-amber-500/20 text-amber-200 font-semibold' : 'border-ink-800 bg-ink-950 text-ink-300'}`}>
                    {lbl}
                  </button>
                ))}
              </div>
            </div>

            {/* Jacks */}
            <div>
              <div className="label mb-1.5">2. 紅表筆測試線插孔（黑線固定插 COM）</div>
              <div className="grid grid-cols-3 gap-2">
                {(['VΩ', 'mA', '10A'] as JackPos[]).map((j) => (
                  <button key={j} onClick={() => {
                    setRedJack(j)
                    if (dial === 'DCA' && j !== 'VΩ' && target === 'battery_9v' && isLive) setFuseBlown(true)
                  }} className={`rounded-full border-2 py-1.5 font-mono text-xs font-bold ${redJack === j ? 'border-rose-500 bg-rose-500/25 text-rose-200' : 'border-ink-700 bg-ink-950 text-ink-400'}`}>
                    ● {j}
                  </button>
                ))}
              </div>
            </div>

            {fuseBlown && (
              <button className="btn-primary w-full text-xs" onClick={() => setFuseBlown(false)}>更換虛擬 200mA 保險絲</button>
            )}
          </div>

          {/* Test Bench Target Selector */}
          <div className="card space-y-4 lg:col-span-7">
            <div className="font-semibold">3. 選擇待測元件與電路條件</div>
            <div className="grid gap-2 sm:grid-cols-2">
              {(Object.entries(TARGETS) as [TestTarget, typeof TARGETS[TestTarget]][]).map(([k, item]) => (
                <button key={k} onClick={() => {
                  setTarget(k)
                  if (dial === 'DCA' && redJack !== 'VΩ' && k === 'battery_9v' && powerSwitch) setFuseBlown(true)
                }} className={`rounded-xl border p-3 text-left text-xs transition ${target === k ? 'border-brand-500 bg-brand-500/15' : 'border-ink-800 bg-ink-950/60 hover:border-ink-600'}`}>
                  <div className="font-semibold text-ink-100">{item.label}</div>
                  <div className="mt-0.5 text-ink-400">{item.note}</div>
                </button>
              ))}
            </div>

            <div className="flex flex-wrap gap-3">
              <label className="flex items-center gap-2 rounded-lg border border-ink-800 bg-ink-950 px-3 py-2 text-xs">
                <input type="checkbox" checked={powerSwitch} onChange={(e) => setPowerSwitch(e.target.checked)} />
                待測電路電源：{powerSwitch ? <span className="text-amber-300 font-semibold">通電中</span> : <span className="text-emerald-300 font-semibold">已斷電（安全）</span>}
              </label>
              <label className="flex items-center gap-2 rounded-lg border border-ink-800 bg-ink-950 px-3 py-2 text-xs">
                <input type="checkbox" checked={reversed} onChange={(e) => setReversed(e.target.checked)} />
                紅黑表筆反接（測試負號與二極體逆向）
              </label>
            </div>

            <div className={`rounded-xl border p-3 text-sm flex items-start gap-2 ${meterReadout.status === 'ok' ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-200' : 'border-rose-500/40 bg-rose-500/10 text-rose-200'}`}>
              {meterReadout.status === 'ok' ? <CheckCircle2 size={18} className="shrink-0 mt-0.5 text-emerald-400" /> : <AlertTriangle size={18} className="shrink-0 mt-0.5 text-rose-400" />}
              <div>
                <div className="font-semibold">量測診斷說明</div>
                <p className="mt-0.5 text-xs">{meterReadout.msg}</p>
              </div>
            </div>
          </div>
        </div>
      ) : (
        <div className="card space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="font-semibold">數位儲存示波器（DSO 波形分析）</div>
              <div className="text-xs text-ink-400">支援正弦波、方波、PWM 調變（用於 CPU 風扇與 VRM）、半波整流（二極體）與 RC 暫態階躍響應。</div>
            </div>
            <KaTeXMath latex="V_{rms} = \frac{V_{peak}}{\sqrt{2}},\quad T = \frac{1}{f}" className="text-brand-300" />
          </div>

          <div className="flex flex-wrap gap-1.5">
            {([['sine', 'AC 正弦波'], ['square', '數位方波'], ['pwm', 'PWM 脈波調變'], ['half_rect', '二極體半波整流'], ['rc_step', 'RC 充電階躍']] as [WaveKind, string][]).map(([k, lbl]) => (
              <button key={k} onClick={() => setWave(k)} className={wave === k ? 'btn-primary text-xs' : 'btn-ghost text-xs'}>{lbl}</button>
            ))}
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            <label className="text-xs">峰值電壓 Vpeak: <strong className="font-mono text-brand-300">{amp} V</strong>
              <input type="range" min={1} max={24} value={amp} onChange={(e) => setAmp(Number(e.target.value))} className="mt-1 w-full accent-brand-500" />
            </label>
            <label className="text-xs">頻率 f: <strong className="font-mono text-brand-300">{freq} Hz</strong>
              <input type="range" min={20} max={500} step={10} value={freq} onChange={(e) => setFreq(Number(e.target.value))} className="mt-1 w-full accent-brand-500" />
            </label>
            {wave === 'pwm' && (
              <label className="text-xs">佔空比 Duty Cycle: <strong className="font-mono text-amber-300">{duty}%</strong>
                <input type="range" min={10} max={90} step={5} value={duty} onChange={(e) => setDuty(Number(e.target.value))} className="mt-1 w-full accent-amber-500" />
              </label>
            )}
          </div>

          <div className="h-64 w-full rounded-xl border border-ink-800 bg-slate-950 p-2">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={scopeData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                <XAxis dataKey="tMs" stroke="#64748b" tickFormatter={(v) => `${v}ms`} fontSize={11} />
                <YAxis stroke="#64748b" domain={[-amp * 1.15, amp * 1.15]} fontSize={11} />
                <Tooltip contentStyle={{ background: '#0f172a', border: '1px solid #334155' }} />
                <ReferenceLine y={0} stroke="#475569" />
                <ReferenceLine y={rmsEst} stroke="#f59e0b" strokeDasharray="4 4" label={{ value: `RMS ${rmsEst.toFixed(2)}V`, fill: '#f59e0b', fontSize: 11 }} />
                <Line type={wave === 'square' || wave === 'pwm' ? 'stepAfter' : 'monotone'} dataKey="ch1" name="CH1 (V)" stroke="#22d3ee" strokeWidth={2.5} dot={false} />
              </LineChart>
            </ResponsiveContainer>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex flex-wrap gap-3 font-mono text-ink-300">
              <span>Vpp = {(wave === 'pwm' || wave === 'half_rect' || wave === 'rc_step' ? amp : amp * 2).toFixed(1)} V</span>
              <span>Vrms ≈ {rmsEst.toFixed(3)} V</span>
              <span>週期 T = {(1000 / freq).toFixed(2)} ms</span>
            </div>
            {wave === 'sine' && (
              <button className="btn-ghost text-xs" onClick={() => verifyMut.mutate()}>
                <ShieldCheck size={14} />{verifyMut.data ? `SymPy 驗算：${verifyMut.data.expected.toFixed(4)} V` : '用 SymPy 驗算正弦波 RMS'}
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
