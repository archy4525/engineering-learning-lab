import { AlertTriangle, Box, Dice5, Home, RotateCcw, Wrench } from 'lucide-react'
import { Component, type ErrorInfo, type ReactNode, Suspense, lazy, useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router'
import { ALL_BUILTIN_DEVICES } from '../disassembly-lab/devices'
import {
  RESIDENTIAL_MISSION_CATALOG,
  clearResidentialRepairs,
  loadResidentialRepairs,
  pickRandomResidentialMission,
  type ResidentialMissionCategory,
} from '../disassembly-lab/devices/residential/residentialMissions'
import {
  DISPLAY_MODES,
  MAX_FLOORS,
  MIN_FLOORS,
  buildTownhouse,
  computeTownhouseStatus,
  layerVisibility,
  type DisplayMode,
} from '../disassembly-lab/devices/residential/townhouse4F'
import PipelineEditorPanel from './PipelineEditorPanel'

const TownhouseScene = lazy(() => import('./TownhouseScene'))

class SceneBoundary extends Component<{ children: ReactNode }, { err: string | null }> {
  state = { err: null as string | null }
  static getDerivedStateFromError(error: Error) { return { err: error.message } }
  componentDidCatch(_err: Error, _info: ErrorInfo) { /* isolated to 3D viewport */ }
  render() {
    if (this.state.err) {
      return (
        <div className="flex h-full flex-col items-center justify-center gap-2 p-6 text-center">
          <AlertTriangle className="text-amber-400" size={28} />
          <div className="font-semibold text-amber-300">3D 透天厝初始化失敗（不影響其他功能）</div>
          <div className="text-xs text-ink-400">{this.state.err}</div>
        </div>
      )
    }
    return this.props.children
  }
}

const FAULTS_KEY = 'res-house-faults'
const CATEGORY_LABEL: Record<ResidentialMissionCategory, string> = { electrical: '⚡ 電力 01–10', plumbing: '🚰 給水衛浴 11–20', toilet_house: '🚽 馬桶與全屋 21–30' }

function loadFaults(): string[] {
  try {
    const parsed = JSON.parse(localStorage.getItem(FAULTS_KEY) ?? '[]')
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : []
  } catch {
    return []
  }
}

export default function ResidentialHousePage() {
  const navigate = useNavigate()
  const [tab, setTab] = useState<'house' | 'editor'>('house')
  const [floors, setFloors] = useState(4)
  const [mode, setMode] = useState<DisplayMode>('transparent_walls')
  const [boosterEnabled, setBoosterEnabled] = useState(true)
  const [mainOn, setMainOn] = useState(true)
  const [faults, setFaults] = useState<string[]>(() => {
    const repaired = new Set(loadResidentialRepairs())
    return loadFaults().filter((id) => !repaired.has(id))
  })
  const [repairedNow] = useState<string[]>(() => {
    const active = new Set(loadFaults())
    return loadResidentialRepairs().filter((id) => active.has(id))
  })
  const [scenario, setScenario] = useState<{ missionId: string; cause: string; symptom: string } | null>(null)
  const [selectedId, setSelectedId] = useState<string | null>(null)

  useEffect(() => {
    localStorage.setItem(FAULTS_KEY, JSON.stringify(faults))
  }, [faults])
  useEffect(() => {
    if (repairedNow.length > 0) clearResidentialRepairs()
  }, [repairedNow])

  const layout = useMemo(() => buildTownhouse(floors), [floors])
  const visibility = layerVisibility(mode)
  const status = useMemo(
    () => computeTownhouseStatus({ floorsCount: floors, activeFaultMissionIds: faults, boosterEnabled, mainBreakerOn: mainOn }),
    [floors, faults, boosterEnabled, mainOn],
  )
  const selected = layout.equipment.find((e) => e.id === selectedId) ?? null
  const selectedDevice = selected?.deviceId ? ALL_BUILTIN_DEVICES.find((d) => d.id === selected.deviceId) : null
  const selectedFaultMission = selected
    ? RESIDENTIAL_MISSION_CATALOG.find((m) => faults.includes(m.missionId) && m.houseEquipmentId === selected.id && m.deviceId === selected.deviceId)
    : undefined

  const toggleFault = (id: string) => setFaults((f) => (f.includes(id) ? f.filter((x) => x !== id) : [...f, id]))
  const randomScenario = () => {
    const { entry, causeZh } = pickRandomResidentialMission()
    setFaults((f) => (f.includes(entry.missionId) ? f : [...f, entry.missionId]))
    setScenario({ missionId: entry.missionId, cause: causeZh, symptom: entry.symptomZh })
    setMode('diagnosis')
  }
  const openDisassembly = () => {
    if (!selected?.deviceId) return
    const q = new URLSearchParams({ device: selected.deviceId })
    if (selectedFaultMission) q.set('mission', selectedFaultMission.missionId)
    navigate(`/disassembly-lab?${q.toString()}`)
  }

  const legs = status.panel.legCurrentA

  return (
    <div className="flex h-full flex-col bg-ink-950 text-xs">
      <div className="flex flex-wrap items-center gap-2 border-b border-ink-800 bg-ink-900 px-3 py-2">
        <Home size={16} className="text-brand-400" />
        <span className="font-semibold text-brand-200">住宅水電透天厝模擬</span>
        <div className="flex rounded-lg border border-ink-700">
          <button className={`px-2 py-1 ${tab === 'house' ? 'bg-brand-500/20 text-brand-200' : 'text-ink-300'}`} onClick={() => setTab('house')}>3D 透天厝</button>
          <button className={`px-2 py-1 ${tab === 'editor' ? 'bg-brand-500/20 text-brand-200' : 'text-ink-300'}`} onClick={() => setTab('editor')}>管線編輯器</button>
        </div>
        {tab === 'house' && (
          <>
            <label className="flex items-center gap-1">樓層
              <select className="rounded border border-ink-700 bg-ink-950 px-1 py-0.5" value={floors} onChange={(e) => setFloors(Number(e.target.value))} aria-label="樓層數">
                {Array.from({ length: MAX_FLOORS - MIN_FLOORS + 1 }, (_, i) => MIN_FLOORS + i).map((n) => <option key={n} value={n}>{n} 層</option>)}
              </select>
            </label>
            <button className={`rounded border px-2 py-1 ${mainOn ? 'border-emerald-500/50 text-emerald-300' : 'border-rose-500/50 text-rose-300'}`} onClick={() => setMainOn((v) => !v)}>總開關 {mainOn ? 'ON' : 'OFF'}</button>
            <button className={`rounded border px-2 py-1 ${boosterEnabled ? 'border-sky-500/50 text-sky-300' : 'border-ink-700 text-ink-400'}`} onClick={() => setBoosterEnabled((v) => !v)}>加壓馬達 {boosterEnabled ? '啟用' : '停用'}</button>
            <button className="flex items-center gap-1 rounded border border-amber-500/50 px-2 py-1 text-amber-200" onClick={randomScenario}><Dice5 size={13} />隨機故障出題</button>
            <button className="flex items-center gap-1 rounded border border-ink-700 px-2 py-1 text-ink-300" onClick={() => { setFaults([]); setScenario(null) }}><RotateCcw size={13} />清除全部故障</button>
          </>
        )}
      </div>

      {tab === 'editor' ? (
        <div className="min-h-0 flex-1"><PipelineEditorPanel /></div>
      ) : (
        <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
          <aside className="scroll-thin w-full shrink-0 overflow-y-auto border-b border-ink-800 bg-ink-900/90 p-2 lg:w-60 lg:border-b-0 lg:border-r">
            <div className="label mb-1">顯示模式（12 種）</div>
            <div className="grid grid-cols-2 gap-1">
              {DISPLAY_MODES.map((m) => (
                <button key={m.id} title={m.descriptionZh} onClick={() => setMode(m.id)}
                  className={`rounded border px-1.5 py-1 text-left text-[11px] ${mode === m.id ? 'border-brand-500 bg-brand-500/15 text-brand-200' : 'border-ink-800 text-ink-300 hover:border-ink-600'}`}>
                  {m.labelZh}
                </button>
              ))}
            </div>
            <div className="mt-1 text-[10px] text-ink-500">{DISPLAY_MODES.find((m) => m.id === mode)?.descriptionZh}</div>

            <div className="label mb-1 mt-3">故障情境（30 個住宅任務）</div>
            {(Object.keys(CATEGORY_LABEL) as ResidentialMissionCategory[]).map((cat) => (
              <div key={cat} className="mb-2">
                <div className="mb-0.5 text-[11px] font-semibold text-ink-300">{CATEGORY_LABEL[cat]}</div>
                {RESIDENTIAL_MISSION_CATALOG.filter((m) => m.category === cat).map((m) => (
                  <label key={m.missionId} className="flex cursor-pointer items-center gap-1 py-0.5 text-[11px] text-ink-300" title={m.symptomZh}>
                    <input type="checkbox" checked={faults.includes(m.missionId)} onChange={() => toggleFault(m.missionId)} />
                    <span className="font-mono text-ink-500">{m.missionId.slice(4)}</span>{m.titleZh}
                  </label>
                ))}
              </div>
            ))}
          </aside>

          <div className="relative min-h-[360px] flex-1">
            <SceneBoundary>
              <Suspense fallback={<div className="flex h-full items-center justify-center text-ink-400">載入 3D 透天厝…</div>}>
                <TownhouseScene layout={layout} visibility={visibility} status={status} selectedId={selectedId} onSelect={setSelectedId} />
              </Suspense>
            </SceneBoundary>
            <div className="pointer-events-none absolute bottom-2 left-2 flex flex-wrap gap-2 rounded bg-ink-900/80 px-2 py-1 text-[10px]">
              <span className="text-amber-300">━ 電力</span><span className="text-blue-400">━ 冷水</span><span className="text-red-400">━ 熱水</span>
              <span className="text-stone-400">━ 排水</span><span className="text-lime-400">━ 通氣</span>
              <span className="text-slate-500">━ 停電</span><span className="text-yellow-300">━ 水壓不足</span><span className="text-purple-400">┅ 臭氣</span><span className="text-cyan-300">┅ 漏水</span>
              <span className="text-ink-300">▣ 可進入 3D 拆解</span>
            </div>
          </div>

          <aside className="scroll-thin w-full shrink-0 overflow-y-auto border-t border-ink-800 bg-ink-900/90 p-2 lg:w-72 lg:border-l lg:border-t-0">
            {repairedNow.length > 0 && (
              <div className="mb-2 rounded border border-emerald-500/40 bg-emerald-500/10 p-2 text-emerald-200">
                已從 3D 拆解回寫修復：{repairedNow.join('、')}，對應故障已自動解除。
              </div>
            )}
            {scenario && (
              <div className="mb-2 rounded border border-amber-500/40 bg-amber-500/10 p-2 text-amber-100">
                <div className="font-semibold">🎲 出題：{scenario.missionId}</div>
                <div>現象：{scenario.symptom}</div>
                <div className="text-amber-300/80">（隱藏原因：{scenario.cause}，請點紅色閃爍設備進入 3D 拆解排除）</div>
              </div>
            )}

            {selected ? (
              <div className="mb-2 rounded border border-brand-500/40 bg-brand-500/10 p-2">
                <div className="font-semibold text-brand-100">{selected.labelZh}</div>
                <div className="text-ink-400">位置：{selected.floor === 0 ? '地面／地下' : selected.floor > floors ? '屋頂' : `${selected.floor}F`}{selected.panelBranchId ? ` · 分路：${status.panel.branches.find((b) => b.branchId === selected.panelBranchId)?.energized ? '有電' : '停電'}` : ''}</div>
                {status.faultyEquipmentIds.includes(selected.id) && <div className="text-rose-300">⚠ 此設備有故障</div>}
                {selectedDevice ? (
                  <button className="mt-1 flex items-center gap-1 rounded border border-brand-500 bg-brand-500/20 px-2 py-1 font-semibold text-brand-100" onClick={openDisassembly}>
                    <Box size={13} />進入 3D 拆解：{selectedDevice.nameZh.slice(0, 18)}…{selectedFaultMission ? `（${selectedFaultMission.missionId}）` : ''}
                  </button>
                ) : (
                  <div className="mt-1 text-ink-500">此項目為管線／示意設備，尚無獨立 3D 拆解模型。</div>
                )}
              </div>
            ) : (
              <div className="mb-2 text-ink-500">點選 3D 中的設備方塊（▣）可查看狀態並進入拆解。</div>
            )}

            <div className="label mb-1 flex items-center gap-1"><Wrench size={12} />三大求解器即時結果</div>
            <div className="space-y-1.5">
              <div className="rounded border border-ink-800 p-1.5">
                <div className="font-semibold text-amber-300">⚡ 電力網路</div>
                <div>L1 {legs.L1} A · L2 {legs.L2} A · N {status.panel.neutralCurrentA} A</div>
                <div>總用電 {(status.panel.totalPowerW / 1000).toFixed(2)} kW · 總開關 {status.panel.mainTripped || !mainOn ? '切斷' : '正常'}</div>
                {status.panel.deadZonesZh.length > 0 && <div className="text-ink-400">停電區域：{status.panel.deadZonesZh.join('、')}</div>}
              </div>
              <div className="rounded border border-ink-800 p-1.5">
                <div className="font-semibold text-sky-300">🚰 給水網路</div>
                <div>{floors}F 蓮蓬頭水壓 {status.topFloorShowerPressureKgf} kgf/cm²（舒適值 ≥ 0.7）</div>
                <div>水塔水位 {status.tank.finalLevelM} m · 溢流 {status.tank.overflowL} L</div>
                <div>加壓馬達啟動 {status.booster.startsPerHour} 次/小時</div>
              </div>
              <div className="rounded border border-ink-800 p-1.5">
                <div className="font-semibold text-stone-300">🌀 排水教學模擬</div>
                <div>立管壓力擾動 {status.drainage.stackPressureMm} mmH₂O · {status.drainage.odorDetected ? '偵測到臭氣路徑' : '水封完好'}</div>
                <div className="text-ink-400">{status.drainage.fixtures.map((x) => `${x.labelZh} ${x.sealAfterMm}mm`).join('；')}</div>
              </div>
            </div>
            {status.messagesZh.length > 0 && (
              <div className="mt-2 space-y-0.5">
                <div className="label">警示訊息</div>
                {status.messagesZh.slice(0, 12).map((m) => <div key={m} className="text-[11px] text-amber-100/90">{m}</div>)}
              </div>
            )}
            <div className="mt-2 text-[10px] text-ink-500">所有計算為教學簡化模型（市電 110/220V 與水力僅供虛擬學習），不可作為施工設計依據，嚴禁帶電實作。</div>
          </aside>
        </div>
      )}
    </div>
  )
}
