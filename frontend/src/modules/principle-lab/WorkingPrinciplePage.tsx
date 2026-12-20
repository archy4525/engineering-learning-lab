import { Pause, Play, RotateCcw, StepForward } from 'lucide-react'
import { useEffect, useState } from 'react'
import KaTeXMath from '../../components/KaTeXMath'

type DeviceAnim = 'motor' | 'fan' | 'fridge' | 'speaker' | 'pc'

const DEVICES: {
  id: DeviceAnim; title: string; subtitle: string
  fidelity: '實際物理計算結果' | '簡化物理模型' | '純教學示意動畫'
  formula: string; explain: string
}[] = [
  {
    id: 'motor', title: '電動馬達（電磁力與旋轉磁場）', subtitle: '定子磁場 × 電樞電流 → 勞侖茲轉矩',
    fidelity: '簡化物理模型', formula: '\\vec{F} = I\\vec{L} \\times \\vec{B},\\quad \\tau = N B I A \\sin\\theta',
    explain: '電流進入轉子線圈並在定子磁場中受到方向相反的上下電磁力偶，產生持續轉矩將電能轉換為機械動能。',
  },
  {
    id: 'fan', title: '電風扇（旋轉磁場＋氣流動量）', subtitle: '單相交流＋啟動電容移相 → 葉片推動空氣',
    fidelity: '簡化物理模型', formula: 'F = \\dot{m} \\Delta v',
    explain: '主副繞組透過電容產生相位差建立旋轉磁場，帶動傾斜翼型扇葉將後方空氣持續推向前方。',
  },
  {
    id: 'fridge', title: '冰箱冷凍循環（蒸氣壓縮熱力學）', subtitle: '壓縮機 → 冷凝器放熱 → 毛細管節流 → 蒸發器吸熱',
    fidelity: '純教學示意動畫', formula: '\\text{COP} = \\frac{Q_L}{W_{in}}',
    explain: '冷媒在蒸發器低壓沸騰吸走箱內熱量，經壓縮機升壓升溫後於背部冷凝器向室外放熱，再經節流降壓循環。',
  },
  {
    id: 'speaker', title: '被動式音箱（電聲換能器）', subtitle: '音頻交流訊號 → 音圈前後往復 → 空氣疏密聲波',
    fidelity: '簡化物理模型', formula: 'F(t) = B L \\cdot i(t)',
    explain: '交變音頻電流流經位於永磁場磁隙中的音圈，依電流方向前後推動振膜壓縮與舒張空氣傳遞聲波。',
  },
  {
    id: 'pc', title: '桌上型電腦（供電、訊號與散熱）', subtitle: 'PSU 12V → VRM 降壓 1.1V → CPU/RAM 訊號匯流排 → 風道散熱',
    fidelity: '純教學示意動畫', formula: 'V_{core} = D \\cdot V_{12V},\\quad P = C V^2 f',
    explain: '電源供應器提供 12V 直流電，經 VRM 多相降壓給 CPU，同時 CPU 與 RAM/SSD 進行高速資料交換並由風扇排熱。',
  },
]

export default function WorkingPrinciplePage() {
  const [dev, setDev] = useState<DeviceAnim>('motor')
  const [playing, setPlaying] = useState(true)
  const [slow, setSlow] = useState(false)
  const [phase, setPhase] = useState(0)

  const [showInternal, setShowInternal] = useState(true)
  const [showEnergy, setShowEnergy] = useState(true)
  const [showCurrent, setShowCurrent] = useState(true)
  const [showForce, setShowForce] = useState(true)

  useEffect(() => {
    if (!playing) return
    const iv = window.setInterval(() => {
      setPhase((p) => (p + (slow ? 2 : 6)) % 360)
    }, 40)
    return () => window.clearInterval(iv)
  }, [playing, slow])

  const meta = DEVICES.find((d) => d.id === dev)!
  const rad = (phase * Math.PI) / 180
  const sinVal = Math.sin(rad)

  return (
    <div className="mx-auto max-w-6xl space-y-4 p-4">
      <div>
        <h1 className="text-xl font-bold">設備運作原理實驗室（動態物理教學）</h1>
        <p className="text-sm text-ink-400">可控制播放、暫停、慢速與單步觀察內部能量流、電流方向、訊號流與機械受力，並清楚標示每項動畫之物理精準度等級。</p>
      </div>

      <div className="flex flex-wrap gap-1.5">
        {DEVICES.map((d) => (
          <button key={d.id} onClick={() => setDev(d.id)} className={dev === d.id ? 'btn-primary text-xs' : 'btn-ghost text-xs'}>
            {d.title.split('（')[0]}
          </button>
        ))}
      </div>

      <div className="card space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="font-bold">{meta.title}</h2>
              <span className={`badge text-[11px] ${meta.fidelity === '簡化物理模型' ? 'bg-sky-500/20 text-sky-300' : 'bg-amber-500/20 text-amber-300'}`}>
                模型標示：{meta.fidelity}
              </span>
            </div>
            <div className="text-xs text-ink-400">{meta.subtitle}</div>
          </div>
          <KaTeXMath latex={meta.formula} className="text-brand-300" />
        </div>

        {/* Playback Controls */}
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <button className="btn-primary px-3 py-1" onClick={() => setPlaying(!playing)}>
            {playing ? <><Pause size={13} />暫停</> : <><Play size={13} />播放</>}
          </button>
          <button className="btn-ghost px-2.5 py-1" onClick={() => { setPlaying(false); setPhase((p) => (p + 15) % 360) }}>
            <StepForward size={13} />單步 (+15°)
          </button>
          <button className={`btn-ghost px-2.5 py-1 ${slow ? 'text-amber-300' : ''}`} onClick={() => setSlow(!slow)}>
            {slow ? '慢速 0.3x 中' : '切換慢速播放'}
          </button>
          <button className="btn-ghost px-2.5 py-1" onClick={() => setPhase(0)}><RotateCcw size={13} />重置</button>

          <div className="ml-auto flex flex-wrap gap-3 text-ink-300">
            <label className="flex items-center gap-1"><input type="checkbox" checked={showInternal} onChange={(e) => setShowInternal(e.target.checked)} />內部構造</label>
            <label className="flex items-center gap-1"><input type="checkbox" checked={showEnergy} onChange={(e) => setShowEnergy(e.target.checked)} />能量流動</label>
            <label className="flex items-center gap-1"><input type="checkbox" checked={showCurrent} onChange={(e) => setShowCurrent(e.target.checked)} />電流／訊號</label>
            <label className="flex items-center gap-1"><input type="checkbox" checked={showForce} onChange={(e) => setShowForce(e.target.checked)} />力與運動方向</label>
          </div>
        </div>

        {/* Interactive SVG Stage */}
        <div className="overflow-hidden rounded-xl border border-ink-800 bg-slate-950 p-2">
          <svg viewBox="0 0 760 320" className="h-72 w-full">
            {dev === 'motor' && (
              <g>
                {/* Stator Magnets N & S */}
                <rect x="60" y="95" width="110" height="130" rx="14" fill="#991b1b" stroke="#ef4444" strokeWidth="2" />
                <text x="115" y="168" textAnchor="middle" fill="#fff" fontSize="28" fontWeight="bold">N 極</text>
                <rect x="590" y="95" width="110" height="130" rx="14" fill="#1d4ed8" stroke="#3b82f6" strokeWidth="2" />
                <text x="645" y="168" textAnchor="middle" fill="#fff" fontSize="28" fontWeight="bold">S 極</text>
                {/* Magnetic field lines B */}
                {showEnergy && [120, 160, 200].map((y) => (
                  <g key={y}>
                    <line x1="178" y1={y} x2="580" y2={y} stroke="#38bdf8" strokeDasharray="8 6" strokeOpacity="0.45" strokeWidth="2" />
                    <text x="380" y={y - 6} textAnchor="middle" fill="#38bdf8" fontSize="11">磁場 B →</text>
                  </g>
                ))}
                {/* Rotating Rotor */}
                <g transform={`translate(380,160) rotate(${phase})`}>
                  {showInternal && <circle r="86" fill="#0f172a" fillOpacity="0.7" stroke="#64748b" strokeWidth="3" />}
                  <rect x="-65" y="-16" width="130" height="32" rx="8" fill="#d97706" stroke="#facc15" strokeWidth="2" />
                  <circle cx="-50" cy="0" r="10" fill="#111827" stroke="#f59e0b" strokeWidth="2" />
                  <circle cx="50" cy="0" r="10" fill="#111827" stroke="#f59e0b" strokeWidth="2" />
                  {showCurrent && (
                    <>
                      <text x="-50" y="4" textAnchor="middle" fill="#facc15" fontSize="13" fontWeight="bold">⊗</text>
                      <text x="50" y="4" textAnchor="middle" fill="#22d3ee" fontSize="13" fontWeight="bold">⊙</text>
                    </>
                  )}
                  {showForce && (
                    <>
                      <line x1="-50" y1="-16" x2="-50" y2="-56" stroke="#34d399" strokeWidth="3" />
                      <text x="-50" y="-62" textAnchor="middle" fill="#34d399" fontSize="11" fontWeight="bold">↑ F = IL×B</text>
                      <line x1="50" y1="16" x2="50" y2="56" stroke="#34d399" strokeWidth="3" />
                      <text x="50" y="70" textAnchor="middle" fill="#34d399" fontSize="11" fontWeight="bold">↓ F</text>
                    </>
                  )}
                </g>
                <text x="380" y="300" textAnchor="middle" fill="#94a3b8" fontSize="12">轉角 θ = {phase}° · 瞬時轉矩比 sin(θ) = {Math.abs(sinVal).toFixed(2)}</text>
              </g>
            )}

            {dev === 'fan' && (
              <g>
                {/* Motor housing */}
                <rect x="110" y="110" width="160" height="100" rx="16" fill="#1e293b" stroke="#475569" strokeWidth="2" />
                {showInternal && (
                  <>
                    <rect x="135" y="128" width="110" height="64" rx="8" fill="#b45309" stroke="#f59e0b" />
                    <text x="190" y="165" textAnchor="middle" fill="#fef3c7" fontSize="12" fontWeight="bold">定子＋轉子馬達</text>
                  </>
                )}
                <line x1="270" y1="160" x2="365" y2="160" stroke="#cbd5e1" strokeWidth="8" />
                {/* Spinning Blades */}
                <g transform={`translate(365,160) scale(1, ${0.45 + 0.55 * Math.abs(Math.cos(rad))})`}>
                  <ellipse cx="0" cy="-65" rx="20" ry="58" fill="#38bdf8" fillOpacity="0.85" />
                  <ellipse cx="0" cy="65" rx="20" ry="58" fill="#0284c7" fillOpacity="0.85" />
                  <circle r="16" fill="#0f172a" stroke="#38bdf8" strokeWidth="2" />
                </g>
                {/* Airflow streamlines */}
                {showForce && [95, 135, 185, 225].map((y, idx) => {
                  const xOff = ((phase * 3 + idx * 55) % 280)
                  return (
                    <g key={y}>
                      <line x1={400 + xOff} y1={y} x2={465 + xOff} y2={y} stroke="#22d3ee" strokeWidth="3" strokeLinecap="round" />
                      <polygon points={`${470 + xOff},${y} ${458 + xOff},${y - 5} ${458 + xOff},${y + 5}`} fill="#22d3ee" />
                    </g>
                  )
                })}
                {showEnergy && <text x="540" y="295" textAnchor="middle" fill="#22d3ee" fontSize="13">電能 → 旋轉磁場 → 扇葉推進高速氣流 → 強制對流散熱</text>}
              </g>
            )}

            {dev === 'fridge' && (
              <g>
                {/* Closed refrigerant loop */}
                <rect x="130" y="65" width="500" height="190" rx="24" fill="none" stroke="#334155" strokeWidth="10" />
                {/* 4 Major Components */}
                <rect x="305" y="220" width="150" height="58" rx="10" fill="#1e293b" stroke="#f59e0b" strokeWidth="2" />
                <text x="380" y="253" textAnchor="middle" fill="#fde68a" fontSize="13" fontWeight="bold">1. 壓縮機 (加壓升溫)</text>

                <rect x="550" y="105" width="140" height="110" rx="10" fill="#7f1d1d" stroke="#ef4444" strokeWidth="2" />
                <text x="620" y="155" textAnchor="middle" fill="#fecaca" fontSize="13" fontWeight="bold">2. 冷凝器</text>
                <text x="620" y="175" textAnchor="middle" fill="#fca5a5" fontSize="11">向外放熱 → 液化</text>

                <rect x="305" y="38" width="150" height="52" rx="10" fill="#0f172a" stroke="#94a3b8" strokeWidth="2" />
                <text x="380" y="68" textAnchor="middle" fill="#e2e8f0" fontSize="12" fontWeight="bold">3. 毛細管節流降壓</text>

                <rect x="70" y="105" width="140" height="110" rx="10" fill="#0c4a6e" stroke="#38bdf8" strokeWidth="2" />
                <text x="140" y="155" textAnchor="middle" fill="#bae6fd" fontSize="13" fontWeight="bold">4. 蒸發器</text>
                <text x="140" y="175" textAnchor="middle" fill="#7dd3fc" fontSize="11">箱內吸熱 → 沸騰氣化</text>

                {/* Animated refrigerant particle */}
                {showEnergy && (() => {
                  const p = (phase / 360) * 4
                  let cx = 380, cy = 250, col = '#f97316'
                  if (p < 1) { cx = 380 + p * 240; cy = 250 - p * 90; col = '#ef4444' }
                  else if (p < 2) { cx = 620 - (p - 1) * 240; cy = 160 - (p - 1) * 95; col = '#f59e0b' }
                  else if (p < 3) { cx = 380 - (p - 2) * 240; cy = 65 + (p - 2) * 95; col = '#38bdf8' }
                  else { cx = 140 + (p - 3) * 240; cy = 160 + (p - 3) * 90; col = '#06b6d4' }
                  return <circle cx={cx} cy={cy} r="10" fill={col} stroke="#fff" strokeWidth="2" />
                })()}
              </g>
            )}

            {dev === 'speaker' && (
              <g>
                {/* Permanent Magnet */}
                <rect x="90" y="95" width="110" height="130" rx="10" fill="#334155" stroke="#94a3b8" strokeWidth="2" />
                <text x="145" y="165" textAnchor="middle" fill="#e2e8f0" fontSize="13" fontWeight="bold">永久磁鐵</text>
                {/* Moving Voice Coil & Cone */}
                <g transform={`translate(${sinVal * 26}, 0)`}>
                  <rect x="190" y="132" width="55" height="56" rx="4" fill="#d97706" stroke="#facc15" strokeWidth="2" />
                  <text x="217" y="164" textAnchor="middle" fill="#fff" fontSize="10">音圈</text>
                  <polygon points="245,132 355,60 355,260 245,188" fill="#1e293b" stroke="#38bdf8" strokeWidth="3" />
                  <text x="315" y="165" textAnchor="middle" fill="#bae6fd" fontSize="13" fontWeight="bold">振膜</text>
                </g>
                {/* Acoustic Pressure Waves */}
                {showForce && [0, 1, 2, 3].map((i) => {
                  const r = 45 + ((phase * 1.1 + i * 75) % 300)
                  const op = Math.max(0.08, 1 - r / 340)
                  return <path key={i} d={`M ${375 + r * 0.9} ${160 - r * 0.35} A ${r} ${r} 0 0 1 ${375 + r * 0.9} ${160 + r * 0.35}`} fill="none" stroke="#38bdf8" strokeWidth="3" strokeOpacity={op} />
                })}
                {showCurrent && <text x="380" y="300" textAnchor="middle" fill="#facc15" fontSize="12">音頻瞬時電流 i(t) = {sinVal.toFixed(2)} A · 振膜位移 Δx = {(sinVal * 4).toFixed(1)} mm</text>}
              </g>
            )}

            {dev === 'pc' && (
              <g>
                {[
                  { x: 40, y: 120, w: 120, h: 80, t: 'PSU 電源', s: '110V AC → 12V DC', c: '#f59e0b' },
                  { x: 205, y: 120, w: 120, h: 80, t: 'VRM 降壓', s: '12V → 1.15V', c: '#fb923c' },
                  { x: 375, y: 120, w: 130, h: 80, t: 'CPU 核心', s: '高速 CMOS 運算', c: '#38bdf8' },
                  { x: 560, y: 55, w: 150, h: 70, t: 'RAM 記憶體', s: '高速指令／資料暫存', c: '#34d399' },
                  { x: 560, y: 195, w: 150, h: 70, t: 'GPU / SSD', s: 'PCIe 渲染與儲存', c: '#a78bfa' },
                ].map((b) => (
                  <g key={b.t}>
                    <rect x={b.x} y={b.y} width={b.w} height={b.h} rx="12" fill="#0f172a" stroke={b.c} strokeWidth="2" />
                    <text x={b.x + b.w / 2} y={b.y + 34} textAnchor="middle" fill="#f1f5f9" fontSize="13" fontWeight="bold">{b.t}</text>
                    <text x={b.x + b.w / 2} y={b.y + 54} textAnchor="middle" fill={b.c} fontSize="10">{b.s}</text>
                  </g>
                ))}
                {/* Animated Power & Signal Packets */}
                {showCurrent && (
                  <>
                    <line x1="160" y1="160" x2="205" y2="160" stroke="#f59e0b" strokeWidth="3" />
                    <line x1="325" y1="160" x2="375" y2="160" stroke="#fb923c" strokeWidth="3" />
                    <line x1="505" y1="145" x2="560" y2="95" stroke="#34d399" strokeWidth="2.5" strokeDasharray="5 4" />
                    <line x1="505" y1="175" x2="560" y2="225" stroke="#a78bfa" strokeWidth="2.5" strokeDasharray="5 4" />
                    <circle cx={160 + ((phase * 0.6) % 215)} cy={160} r="5" fill="#fde047" />
                  </>
                )}
                {showForce && <text x="440" y="295" textAnchor="middle" fill="#ef4444" fontSize="12">↑ CPU 熱能經銅底散熱器與 PWM 風扇強制排熱 ↑</text>}
              </g>
            )}
          </svg>
        </div>

        <p className="text-sm leading-relaxed text-ink-200">{meta.explain}</p>
      </div>
    </div>
  )
}
