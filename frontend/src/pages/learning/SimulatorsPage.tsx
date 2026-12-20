import { useMutation } from '@tanstack/react-query'
import { ShieldCheck } from 'lucide-react'
import { useMemo, useState } from 'react'
import { CartesianGrid, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import KaTeXMath from '../../components/KaTeXMath'
import { api } from '../../lib/api'

type SimTab = 'ohm' | 'series' | 'parallel' | 'divider' | 'rc' | 'ac'

export default function SimulatorsPage() {
  const [tab, setTab] = useState<SimTab>('ohm')
  const [verifyMsg, setVerifyMsg] = useState<string | null>(null)

  // 1. Ohm's Law (default: 12V / 4Ω = 3A)
  const [ohmV, setOhmV] = useState(12)
  const [ohmR, setOhmR] = useState(4)

  // 2. Series (default: 20Ω + 30Ω = 50Ω)
  const [serV, setSerV] = useState(10)
  const [serR1, setSerR1] = useState(20)
  const [serR2, setSerR2] = useState(30)

  // 3. Parallel (default: 10Ω || 10Ω = 5Ω)
  const [parV, setParV] = useState(10)
  const [parR1, setParR1] = useState(10)
  const [parR2, setParR2] = useState(10)

  // 4. Voltage divider (default: 12V, 100Ω, 100Ω -> 6V unloaded)
  const [divVin, setDivVin] = useState(12)
  const [divR1, setDivR1] = useState(100)
  const [divR2, setDivR2] = useState(100)
  const [useLoad, setUseLoad] = useState(false)
  const [divRL, setDivRL] = useState(100)

  // 5. RC Transient (default: 1000Ω * 100μF -> τ = 0.1 s, 63.2% at 1τ)
  const [rcVs, setRcVs] = useState(10)
  const [rcR, setRcR] = useState(1000)
  const [rcCuF, setRcCuF] = useState(100)

  // 6. AC Sine & RMS (default: Vpeak = 10V -> Vrms = 7.071V)
  const [acVp, setAcVp] = useState(10)
  const [acFreq, setAcFreq] = useState(60)
  const [acPhase, setAcPhase] = useState(0)

  const verifyMut = useMutation({
    mutationFn: (body: { verifier_key: string; params: Record<string, unknown>; claimed: number }) =>
      api.post<{ ok: boolean; expected: number; unit: string }>('/simulators/verify', body),
    onSuccess: (d) => setVerifyMsg(d.ok ? `SymPy 白名單驗算通過：${d.expected.toFixed(4)} ${d.unit}` : `驗算不符（預期 ${d.expected}）`),
  })

  // Derived values
  const ohmI = ohmV / ohmR
  const ohmP = ohmV * ohmI

  const serReq = serR1 + serR2
  const serI = serV / serReq

  const parReq = (parR1 * parR2) / (parR1 + parR2)
  const parIt = parV / parReq

  const r2Eff = useLoad ? (divR2 * divRL) / (divR2 + divRL) : divR2
  const divVout = divVin * (r2Eff / (divR1 + r2Eff))

  const rcTau = rcR * (rcCuF * 1e-6)
  const rcData = useMemo(() => {
    const pts = []
    for (let i = 0; i <= 50; i++) {
      const k = i * 0.1 // 0 to 5 tau
      const t = k * rcTau
      pts.push({
        tLabel: `${(t * 1000).toFixed(0)}ms`,
        tauMult: Number(k.toFixed(1)),
        charge: Number((rcVs * (1 - Math.exp(-k))).toFixed(3)),
        discharge: Number((rcVs * Math.exp(-k)).toFixed(3)),
      })
    }
    return pts
  }, [rcVs, rcTau])

  const acVrms = acVp / Math.SQRT2
  const acData = useMemo(() => {
    const pts = []
    const rad = (acPhase * Math.PI) / 180
    for (let deg = 0; deg <= 720; deg += 15) {
      const th = (deg * Math.PI) / 180
      pts.push({ deg, v: Number((acVp * Math.sin(th + rad)).toFixed(3)) })
    }
    return pts
  }, [acVp, acPhase])

  const tabs: { k: SimTab; label: string }[] = [
    { k: 'ohm', label: '1. 歐姆定律' },
    { k: 'series', label: '2. 串聯電路' },
    { k: 'parallel', label: '3. 並聯電路' },
    { k: 'divider', label: '4. 分壓電路' },
    { k: 'rc', label: '5. RC 充放電暫態' },
    { k: 'ac', label: '6. AC 正弦波與 RMS' },
  ]

  return (
    <div className="mx-auto max-w-5xl space-y-4 p-4">
      <div>
        <h1 className="text-xl font-bold">電學互動模擬器（6 大核心實驗）</h1>
        <p className="text-sm text-ink-400">拖曳滑桿即時觀察電流、電壓、時間常數與波形變化，並可一鍵呼叫後端 SymPy 白名單公式驗算。</p>
      </div>

      <div className="flex flex-wrap gap-1.5">
        {tabs.map((t) => (
          <button key={t.k} onClick={() => { setTab(t.k); setVerifyMsg(null) }} className={tab === t.k ? 'btn-primary text-xs' : 'btn-ghost text-xs'}>
            {t.label}
          </button>
        ))}
      </div>

      {verifyMsg && <div className="card border-emerald-500/40 bg-emerald-500/10 text-sm text-emerald-300 flex items-center gap-2"><ShieldCheck size={16} />{verifyMsg}</div>}

      {tab === 'ohm' && (
        <div className="card space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-semibold">歐姆定律模擬器（Ohm&apos;s Law）</h2>
            <KaTeXMath latex="I = \frac{V}{R},\quad P = V \cdot I" className="text-brand-300" />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <Slider label="電源電壓 V" value={ohmV} min={1} max={30} step={0.5} unit="V" onChange={setOhmV} />
            <Slider label="電阻 R" value={ohmR} min={1} max={100} step={1} unit="Ω" onChange={setOhmR} />
          </div>
          <div className="grid gap-3 sm:grid-cols-3">
            <Stat label="迴路電流 I" value={`${ohmI.toFixed(3)} A`} highlight />
            <Stat label="消耗功率 P" value={`${ohmP.toFixed(2)} W`} />
            <Stat label="電導 G = 1/R" value={`${(1 / ohmR).toFixed(3)} S`} />
          </div>
          <button className="btn-ghost text-xs" onClick={() => verifyMut.mutate({ verifier_key: 'ohm_current', params: { V: ohmV, R: ohmR }, claimed: ohmI })}>
            <ShieldCheck size={14} />用後端 SymPy 驗算電流 I
          </button>
        </div>
      )}

      {tab === 'series' && (
        <div className="card space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-semibold">串聯電路模擬器（Series Circuit）</h2>
            <KaTeXMath latex="R_{eq} = R_1 + R_2,\quad V_1 = I R_1,\quad V_2 = I R_2" className="text-brand-300" />
          </div>
          <div className="grid gap-4 sm:grid-cols-3">
            <Slider label="電源 V" value={serV} min={1} max={24} step={1} unit="V" onChange={setSerV} />
            <Slider label="電阻 R1" value={serR1} min={5} max={200} step={5} unit="Ω" onChange={setSerR1} />
            <Slider label="電阻 R2" value={serR2} min={5} max={200} step={5} unit="Ω" onChange={setSerR2} />
          </div>
          <div className="grid gap-3 sm:grid-cols-4">
            <Stat label="等效電阻 Req" value={`${serReq.toFixed(1)} Ω`} highlight />
            <Stat label="共同電流 I" value={`${serI.toFixed(3)} A`} />
            <Stat label="R1 壓降 V1" value={`${(serI * serR1).toFixed(2)} V`} />
            <Stat label="R2 壓降 V2" value={`${(serI * serR2).toFixed(2)} V`} />
          </div>
          <button className="btn-ghost text-xs" onClick={() => verifyMut.mutate({ verifier_key: 'series_resistance', params: { R: [serR1, serR2] }, claimed: serReq })}>
            <ShieldCheck size={14} />用後端 SymPy 驗算串聯 Req
          </button>
        </div>
      )}

      {tab === 'parallel' && (
        <div className="card space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-semibold">並聯電路模擬器（Parallel Circuit）</h2>
            <KaTeXMath latex="\frac{1}{R_{eq}} = \frac{1}{R_1} + \frac{1}{R_2},\quad I_{total} = I_1 + I_2" className="text-brand-300" />
          </div>
          <div className="grid gap-4 sm:grid-cols-3">
            <Slider label="電源 V" value={parV} min={1} max={24} step={1} unit="V" onChange={setParV} />
            <Slider label="電阻 R1" value={parR1} min={2} max={100} step={2} unit="Ω" onChange={setParR1} />
            <Slider label="電阻 R2" value={parR2} min={2} max={100} step={2} unit="Ω" onChange={setParR2} />
          </div>
          <div className="grid gap-3 sm:grid-cols-4">
            <Stat label="並聯等效 Req" value={`${parReq.toFixed(3)} Ω`} highlight />
            <Stat label="總電流 Itotal" value={`${parIt.toFixed(3)} A`} />
            <Stat label="支路電流 I1" value={`${(parV / parR1).toFixed(3)} A`} />
            <Stat label="支路電流 I2" value={`${(parV / parR2).toFixed(3)} A`} />
          </div>
          <button className="btn-ghost text-xs" onClick={() => verifyMut.mutate({ verifier_key: 'parallel_resistance', params: { R: [parR1, parR2] }, claimed: parReq })}>
            <ShieldCheck size={14} />用後端 SymPy 驗算並聯 Req
          </button>
        </div>
      )}

      {tab === 'divider' && (
        <div className="card space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-semibold">分壓電路與負載效應模擬器</h2>
            <KaTeXMath latex="V_{out} = V_{in}\frac{R_2 \parallel R_L}{R_1 + (R_2 \parallel R_L)}" className="text-brand-300" />
          </div>
          <div className="grid gap-4 sm:grid-cols-3">
            <Slider label="輸入電壓 Vin" value={divVin} min={1} max={24} step={1} unit="V" onChange={setDivVin} />
            <Slider label="上電阻 R1" value={divR1} min={10} max={500} step={10} unit="Ω" onChange={setDivR1} />
            <Slider label="下電阻 R2" value={divR2} min={10} max={500} step={10} unit="Ω" onChange={setDivR2} />
          </div>
          <label className="flex items-center gap-2 text-sm text-ink-300">
            <input type="checkbox" checked={useLoad} onChange={(e) => setUseLoad(e.target.checked)} />
            接上負載電阻 RL（觀察負載拉低輸出電壓的「負載效應」）
          </label>
          {useLoad && <Slider label="負載電阻 RL" value={divRL} min={10} max={1000} step={10} unit="Ω" onChange={setDivRL} />}
          <div className="grid gap-3 sm:grid-cols-3">
            <Stat label="輸出電壓 Vout" value={`${divVout.toFixed(3)} V`} highlight />
            <Stat label="無負載理想 Vout" value={`${(divVin * divR2 / (divR1 + divR2)).toFixed(3)} V`} />
            <Stat label="下臂等效電阻" value={`${r2Eff.toFixed(1)} Ω`} />
          </div>
          {!useLoad && (
            <button className="btn-ghost text-xs" onClick={() => verifyMut.mutate({ verifier_key: 'voltage_divider', params: { Vin: divVin, R1: divR1, R2: divR2 }, claimed: divVout })}>
              <ShieldCheck size={14} />用後端 SymPy 驗算分壓 Vout
            </button>
          )}
        </div>
      )}

      {tab === 'rc' && (
        <div className="card space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-semibold">RC 充放電暫態模擬器（Time Constant τ）</h2>
            <KaTeXMath latex="\tau = R C,\quad V_C(t) = V_s\left(1 - e^{-t/\tau}\right)" className="text-brand-300" />
          </div>
          <div className="grid gap-4 sm:grid-cols-3">
            <Slider label="電源電壓 Vs" value={rcVs} min={1} max={20} step={1} unit="V" onChange={setRcVs} />
            <Slider label="電阻 R" value={rcR} min={100} max={5000} step={100} unit="Ω" onChange={setRcR} />
            <Slider label="電容 C" value={rcCuF} min={10} max={500} step={10} unit="μF" onChange={setRcCuF} />
          </div>
          <div className="grid gap-3 sm:grid-cols-3">
            <Stat label="時間常數 τ = RC" value={`${rcTau.toFixed(4)} s`} highlight />
            <Stat label="1τ 充電達 (63.2%)" value={`${(rcVs * (1 - Math.exp(-1))).toFixed(3)} V`} />
            <Stat label="5τ 穩態時間 (99.3%)" value={`${(5 * rcTau).toFixed(3)} s`} />
          </div>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={rcData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                <XAxis dataKey="tauMult" stroke="#94a3b8" tickFormatter={(v) => `${v}τ`} />
                <YAxis stroke="#94a3b8" domain={[0, rcVs]} />
                <Tooltip contentStyle={{ background: '#0f172a', border: '1px solid #334155' }} />
                <ReferenceLine x={1} stroke="#fbbf24" strokeDasharray="4 4" label={{ value: '1τ (63.2%)', fill: '#fbbf24', fontSize: 11 }} />
                <Line type="monotone" dataKey="charge" name="充電 Vc(t)" stroke="#38bdf8" strokeWidth={2.5} dot={false} />
                <Line type="monotone" dataKey="discharge" name="放電 Vc(t)" stroke="#f43f5e" strokeWidth={2} dot={false} />
              </LineChart>
            </ResponsiveContainer>
          </div>
          <button className="btn-ghost text-xs" onClick={() => verifyMut.mutate({ verifier_key: 'rc_tau', params: { R: rcR, C: rcCuF * 1e-6 }, claimed: rcTau })}>
            <ShieldCheck size={14} />用後端 SymPy 驗算時間常數 τ
          </button>
        </div>
      )}

      {tab === 'ac' && (
        <div className="card space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-semibold">交流正弦波與有效值 RMS 模擬器</h2>
            <KaTeXMath latex="v(t) = V_{peak}\sin(2\pi f t + \phi),\quad V_{rms} = \frac{V_{peak}}{\sqrt{2}}" className="text-brand-300" />
          </div>
          <div className="grid gap-4 sm:grid-cols-3">
            <Slider label="峰值電壓 Vpeak" value={acVp} min={1} max={50} step={1} unit="V" onChange={setAcVp} />
            <Slider label="頻率 f" value={acFreq} min={10} max={200} step={10} unit="Hz" onChange={setAcFreq} />
            <Slider label="相角 φ" value={acPhase} min={-180} max={180} step={15} unit="°" onChange={setAcPhase} />
          </div>
          <div className="grid gap-3 sm:grid-cols-4">
            <Stat label="均方根值 Vrms" value={`${acVrms.toFixed(3)} V`} highlight />
            <Stat label="峰對峰值 Vpp" value={`${(acVp * 2).toFixed(1)} V`} />
            <Stat label="週期 T = 1/f" value={`${(1000 / acFreq).toFixed(2)} ms`} />
            <Stat label="角頻率 ω" value={`${(2 * Math.PI * acFreq).toFixed(1)} rad/s`} />
          </div>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={acData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                <XAxis dataKey="deg" stroke="#94a3b8" tickFormatter={(d) => `${d}°`} />
                <YAxis stroke="#94a3b8" domain={[-acVp * 1.15, acVp * 1.15]} />
                <Tooltip contentStyle={{ background: '#0f172a', border: '1px solid #334155' }} />
                <ReferenceLine y={0} stroke="#475569" />
                <ReferenceLine y={acVrms} stroke="#34d399" strokeDasharray="4 4" label={{ value: `Vrms=${acVrms.toFixed(2)}V`, fill: '#34d399', fontSize: 11 }} />
                <Line type="monotone" dataKey="v" name="v(t)" stroke="#38bdf8" strokeWidth={2.5} dot={false} />
              </LineChart>
            </ResponsiveContainer>
          </div>
          <button className="btn-ghost text-xs" onClick={() => verifyMut.mutate({ verifier_key: 'ac_rms', params: { Vpeak: acVp }, claimed: acVrms })}>
            <ShieldCheck size={14} />用後端 SymPy 驗算 Vrms
          </button>
        </div>
      )}
    </div>
  )
}

function Slider({ label, value, min, max, step, unit, onChange }: { label: string; value: number; min: number; max: number; step: number; unit: string; onChange: (n: number) => void }) {
  return (
    <div>
      <div className="flex justify-between text-xs"><span className="text-ink-300">{label}</span><span className="font-mono font-semibold text-brand-300">{value} {unit}</span></div>
      <input type="range" className="mt-1 w-full accent-brand-500" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} />
    </div>
  )
}

function Stat({ label, value, highlight = false }: { label: string; value: string; highlight?: boolean }) {
  return (
    <div className={`rounded-lg border p-3 ${highlight ? 'border-brand-500/40 bg-brand-500/10' : 'border-ink-800 bg-ink-950/60'}`}>
      <div className="text-xs text-ink-400">{label}</div>
      <div className={`mt-1 font-mono text-lg font-bold ${highlight ? 'text-brand-300' : 'text-ink-100'}`}>{value}</div>
    </div>
  )
}
