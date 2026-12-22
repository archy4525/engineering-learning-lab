import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  AlertTriangle, ArrowLeft, BookOpen, CheckCircle2, ChevronLeft, ChevronRight, Crosshair, Eye, EyeOff, Flashlight,
  Layers, Maximize2, Minimize2, Power, Redo2, RotateCcw, Save, Scissors, ShieldAlert, Sparkles, Star, Undo2, Wrench, ZoomIn,
} from 'lucide-react'
import { Component, type ErrorInfo, type ReactNode, Suspense, lazy, useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router'
import KaTeXMath from '../../components/KaTeXMath'
import { api } from '../../lib/api'
import { DESKTOP_PC_DEVICE } from './devices/desktopPc'
import { PLANNED_DEVICES } from './devices/extraDevices'
import { ALL_BUILTIN_DEVICES, DEVICE_CATEGORY_GROUPS } from './devices'
import {
  createInitialState, evaluateMission, getNextTeachingAction, markInspected, performInstallOrLock, performRemoveOrUnlock,
} from './engine'
import { resolvePartKnowledge } from './partKnowledge'
import { MEASURING_TOOLS, TOOLS, toolSatisfies, type AssemblyState, type DeviceDefinition, type LabMode, type MissionDefinition, type QualityPreset, type SubAssemblyDefinition, type ToolId } from './types'
import { recordResidentialRepair } from './devices/residential/residentialMissions'

// Strictly lazy-loaded 3D bundle: Three.js / R3F / Drei only load when entering this page!
const Scene3D = lazy(() => import('./Scene3D'))

class SceneErrorBoundary extends Component<{ children: ReactNode }, { err: string | null }> {
  state = { err: null as string | null }
  static getDerivedStateFromError(error: Error) { return { err: error.message } }
  componentDidCatch(_err: Error, _info: ErrorInfo) { /* isolated to 3D viewport */ }
  render() {
    if (this.state.err) {
      return (
        <div className="flex h-full flex-col items-center justify-center gap-2 p-6 text-center">
          <AlertTriangle className="text-amber-400" size={28} />
          <div className="font-semibold text-amber-300">3D 視圖初始化失敗（不影響網站其餘功能）</div>
          <div className="text-xs text-ink-400">{this.state.err}</div>
        </div>
      )
    }
    return this.props.children
  }
}

interface CustomDeviceRow { device_key: string; name_zh: string; definition: DeviceDefinition }
interface MissionsResp {
  completed: Record<string, { completed: boolean; stars: number; best_score: number }>
  custom_missions: { mission_code: string; device_key: string; definition: MissionDefinition }[]
}

export default function DisassemblyLabPage() {
  const qc = useQueryClient()
  const customDevQ = useQuery({ queryKey: ['eng-devices'], queryFn: () => api.get<{ devices: CustomDeviceRow[] }>('/engineering/devices') })
  const missionsQ = useQuery({ queryKey: ['eng-missions'], queryFn: () => api.get<MissionsResp>('/engineering/missions') })

  const allDevices: DeviceDefinition[] = useMemo(() => {
    const customs = (customDevQ.data?.devices ?? []).map((d) => d.definition).filter((d) => d && Array.isArray(d.parts))
    const byId = new Map<string, DeviceDefinition>()
    for (const d of [...ALL_BUILTIN_DEVICES, ...customs]) byId.set(d.id, d)
    return Array.from(byId.values())
  }, [customDevQ.data])

  const [searchParams] = useSearchParams()
  const [deviceId, setDeviceId] = useState<string>(() => searchParams.get('device') ?? 'desktop_pc')
  const device = allDevices.find((d) => d.id === deviceId) ?? DESKTOP_PC_DEVICE

  // Merge built-in missions + AI/custom missions for current device
  const deviceMissions: MissionDefinition[] = useMemo(() => {
    const extra = (missionsQ.data?.custom_missions ?? [])
      .filter((m) => m.device_key === device.id)
      .map((m, idx) => ({ ...m.definition, number: device.missions.length + idx + 1, skill_keys: m.definition.skill_keys ?? ['disassembly'] }))
    return [...device.missions, ...extra]
  }, [device, missionsQ.data])

  const [missionId, setMissionId] = useState<string>(() => {
    const fromUrl = searchParams.get('mission')
    if (fromUrl) return fromUrl
    const linked = searchParams.get('device')
    return linked ? (ALL_BUILTIN_DEVICES.find((d) => d.id === linked)?.missions[0]?.mission_id ?? 'free') : 'PC-02'
  })
  const activeMission = deviceMissions.find((m) => m.mission_id === missionId) ?? null

  const [mode, setMode] = useState<LabMode>('teach')
  const [quality, setQuality] = useState<QualityPreset>('low')
  const [activeTool, setActiveTool] = useState<ToolId>('phillips_screwdriver')
  const [autoTool, setAutoTool] = useState(true)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [isolatedId, setIsolatedId] = useState<string | null>(null)
  const [shellTransparent, setShellTransparent] = useState(false)
  const [hideShell, setHideShell] = useState(false)
  const [sectionCutEnabled, setSectionCutEnabled] = useState(false)
  const [sectionCutPos, setSectionCutPos] = useState(0.15)
  const [focusVersion, setFocusVersion] = useState(0)
  const [showSourcesModal, setShowSourcesModal] = useState(false)
  const [showFullKnowledge, setShowFullKnowledge] = useState(true)
  const [subStack, setSubStack] = useState<{ parentPartId: string; sub: SubAssemblyDefinition }[]>([])
  const [subStates, setSubStates] = useState<Record<string, AssemblyState>>({})
  const [powerOn, setPowerOn] = useState(false)
  const [leftOpen, setLeftOpen] = useState(true)
  const [rightOpen, setRightOpen] = useState(true)
  const [fullscreen, setFullscreen] = useState(false)
  const [deepDiveIdx, setDeepDiveIdx] = useState<number>(0)
  const [hintsShown, setHintsShown] = useState(0)
  const [feedback, setFeedback] = useState<{ kind: 'info' | 'ok' | 'err'; text: string } | null>(null)

  // Assembly state + Undo/Redo stacks
  const [state, setState] = useState<AssemblyState>(() => createInitialState(device, activeMission))
  const [undoStack, setUndoStack] = useState<AssemblyState[]>([])
  const [redoStack, setRedoStack] = useState<AssemblyState[]>([])

  // Restore saved progress from SQLite when switching device/mission
  const stateKey = activeMission ? activeMission.mission_id : 'free'
  const savedStateQ = useQuery({
    queryKey: ['eng-state', device.id, stateKey],
    queryFn: () => api.get<{ found: boolean; part_states?: AssemblyState['parts']; tray_order?: string[]; exploded_ratio?: number }>(`/engineering/states/${device.id}?mission_key=${encodeURIComponent(stateKey)}`),
  })

  useEffect(() => {
    const base = createInitialState(device, activeMission)
    if (savedStateQ.data?.found && savedStateQ.data.part_states) {
      setState({
        ...base,
        parts: { ...base.parts, ...savedStateQ.data.part_states },
        trayOrder: savedStateQ.data.tray_order ?? base.trayOrder,
        explodedRatio: savedStateQ.data.exploded_ratio ?? 0,
      })
    } else {
      setState(base)
    }
    setUndoStack([])
    setRedoStack([])
    setIsolatedId(null)
    setHintsShown(0)
    setFeedback(null)
  }, [device.id, stateKey, savedStateQ.data?.found])

  const saveStateMut = useMutation({
    mutationFn: (st: AssemblyState) => api.put(`/engineering/states/${device.id}`, {
      mission_key: stateKey,
      part_states: st.parts,
      tray_order: st.trayOrder,
      operation_history: st.history.slice(-60),
      exploded_ratio: st.explodedRatio,
    }),
    onSuccess: () => setFeedback({ kind: 'ok', text: '拆解進度已儲存至本機資料庫（重新整理可自動恢復）。' }),
  })

  const completeMut = useMutation({
    mutationFn: () => {
      const m = activeMission!
      const stars = state.errorsCount === 0 && hintsShown === 0 ? 3 : state.errorsCount <= 2 ? 2 : 1
      return api.post<{ xp_earned: number; total_xp: number; level: number }>(`/engineering/missions/${m.mission_id}/complete`, {
        device_key: device.id,
        mode,
        score: Math.max(60, 100 - state.errorsCount * 10 - hintsShown * 5),
        stars,
        xp_reward: m.xp_reward,
        errors_count: state.errorsCount,
        hints_used: hintsShown,
        seconds_spent: Math.max(15, state.history.length * 4),
        skill_keys: m.skill_keys ?? ['disassembly', 'part_id'],
      })
    },
    onSuccess: (d) => {
      qc.invalidateQueries({ queryKey: ['eng-missions'] })
      qc.invalidateQueries({ queryKey: ['progress'] })
      qc.invalidateQueries({ queryKey: ['eng-skills'] })
      setFeedback({ kind: 'ok', text: d.xp_earned > 0 ? `任務通關！獲得 +${d.xp_earned} XP（累計 ${d.total_xp} XP · Lv.${d.level}）` : '任務通關！（此關卡已完成過，不重複刷分）' })
    },
  })

  const currentSubEntry = subStack.length > 0 ? subStack[subStack.length - 1] : null
  const activeViewDevice: DeviceDefinition = useMemo(() => {
    if (!currentSubEntry) return device
    return {
      ...device,
      id: `${device.id}__${currentSubEntry.sub.id}`,
      nameZh: currentSubEntry.sub.titleZh,
      nameEn: currentSubEntry.sub.titleEn,
      description: currentSubEntry.sub.description,
      cameraPosition: currentSubEntry.sub.cameraPosition,
      cameraTarget: currentSubEntry.sub.cameraTarget ?? [0, 0, 0],
      parts: currentSubEntry.sub.parts,
      missions: [],
    }
  }, [device, currentSubEntry])

  const activeViewState: AssemblyState = currentSubEntry
    ? (subStates[currentSubEntry.sub.id] ?? createInitialState(activeViewDevice))
    : state

  const setActiveViewState = (updater: AssemblyState | ((prev: AssemblyState) => AssemblyState)) => {
    if (!currentSubEntry) {
      setState(updater)
      return
    }
    const subId = currentSubEntry.sub.id
    setSubStates((prev) => {
      const cur = prev[subId] ?? createInitialState(activeViewDevice)
      const next = typeof updater === 'function' ? updater(cur) : updater
      return { ...prev, [subId]: next }
    })
  }

  const enterSubAssembly = (parentPartId: string, sub: SubAssemblyDefinition) => {
    setSubStates((prev) => {
      if (prev[sub.id]) return prev
      const virtualDev: DeviceDefinition = { ...device, id: `${device.id}__${sub.id}`, parts: sub.parts, missions: [] }
      return { ...prev, [sub.id]: createInitialState(virtualDev) }
    })
    setSubStack((s) => [...s, { parentPartId, sub }])
    setSelectedId(null)
    setIsolatedId(null)
    setFeedback({ kind: 'info', text: `已深入 3D 內部子總成：${sub.titleZh}（可自由檢視、爆炸與拆解，隨時點上方麵包屑返回整機）。` })
  }

  const exitToDepth = (depth: number) => {
    setSubStack((s) => s.slice(0, depth))
    setSelectedId(null)
    setIsolatedId(null)
  }

  const commitState = (next: AssemblyState) => {
    if (currentSubEntry) {
      setActiveViewState(next)
      return
    }
    setUndoStack((s) => [...s.slice(-30), state])
    setRedoStack([])
    setState(next)
  }

  const handleUndo = () => {
    if (undoStack.length === 0) return
    const prev = undoStack[undoStack.length - 1]
    setRedoStack((r) => [...r, state])
    setUndoStack((s) => s.slice(0, -1))
    setState(prev)
  }
  const handleRedo = () => {
    if (redoStack.length === 0) return
    const nxt = redoStack[redoStack.length - 1]
    setUndoStack((s) => [...s, state])
    setRedoStack((r) => r.slice(0, -1))
    setState(nxt)
  }

  const handleSelectPart = (partId: string | null) => {
    setSelectedId(partId)
    setDeepDiveIdx(0)
    if (!partId) return
    const p = activeViewDevice.parts.find((x) => x.id === partId)
    if (!p) return
    let clickTool = activeTool
    let autoSwitched = false
    if (autoTool && !currentSubEntry && activeMission && mode === 'teach') {
      const na = getNextTeachingAction(activeViewDevice, activeViewState, activeMission)
      if (na?.actionKind === 'measure' && na.partId === partId && na.requiredTool && na.requiredTool !== activeTool) {
        clickTool = na.requiredTool
        autoSwitched = true
        setActiveTool(clickTool)
      }
    }
    const next = markInspected(activeViewState, partId, p.nameZh, clickTool)
    if (next !== activeViewState) setActiveViewState(next)

    const toolLabel = TOOLS.find((t) => t.id === clickTool)?.nameZh ?? '儀器'
    if (MEASURING_TOOLS.includes(clickTool)) {
      const st = activeViewState.parts[partId]
      const rd = st?.faulty ? p.meterReadingFaulty : p.meterReadingNormal
      if (rd?.mode === 'AIRFLOW' && clickTool !== 'anemometer') {
        setFeedback({ kind: 'info', text: `【${toolLabel}不適用】${p.nameZh} 是濾材零件，量不到風速——請切換「風速計」量測出風口風速，或用放大鏡目視檢查積塵。` })
      } else if (rd) {
        const modeLabel = rd.mode === 'AIRFLOW' ? '風速' : rd.mode
        setFeedback({ kind: st?.faulty ? 'err' : 'ok', text: `【${toolLabel}量測${autoSwitched ? ' · 已自動切換' : ''}】${p.nameZh}（${modeLabel}）：${rd.value} — ${rd.note}` })
      } else {
        setFeedback({ kind: 'info', text: `【${toolLabel}檢測】${p.nameZh} 讀數在正常範圍內。` })
      }
    } else if (clickTool === 'magnifier') {
      const st = activeViewState.parts[partId]
      const view = st?.faulty ? `發現異常：${p.commonFaults[0] ?? '表面有破損或積垢'}` : (p.magnifierDetail ?? p.material)
      setFeedback({ kind: st?.faulty ? 'err' : 'info', text: `【放大鏡細節】${p.nameZh}：${view}` })
    } else if (clickTool === 'endoscope') {
      const st = activeViewState.parts[partId]
      const view = st?.faulty ? `發現異常：${p.commonFaults[0] ?? '內部有沉積'}` : `內部狀態良好。${p.internalStructure ?? ''}`
      setFeedback({ kind: st?.faulty ? 'err' : 'info', text: `【管路內視鏡】${p.nameZh}：${view}` })
    } else if (clickTool === 'caliper' || clickTool === 'spirit_level') {
      const spec = p.dimensionsWeight ?? p.mechanicalSpecs ?? p.material
      setFeedback({ kind: 'info', text: `【${toolLabel}】${p.nameZh}：${spec}` })
    }
  }

  const toolNameOf = (id: ToolId) => TOOLS.find((t) => t.id === id)?.nameZh ?? id
  const resolveActionTool = (required: ToolId): { tool: ToolId; switched: boolean } => {
    if (!autoTool || toolSatisfies(required, activeTool)) return { tool: activeTool, switched: false }
    setActiveTool(required)
    return { tool: required, switched: true }
  }

  const handleRemoveSelected = (partId: string) => {
    if (powerOn) {
      setFeedback({ kind: 'err', text: '安全警告！請先點上方「關閉電源」斷電後再進行拆卸操作！' })
      setActiveViewState((s) => ({ ...s, errorsCount: s.errorsCount + 1 }))
      return
    }
    const partDef = activeViewDevice.parts.find((x) => x.id === partId)
    const { tool: actionTool, switched } = resolveActionTool(partDef?.requiredTool ?? activeTool)
    const { next, check } = performRemoveOrUnlock(activeViewDevice, activeViewState, partId, actionTool)
    if (!check.ok) {
      setActiveViewState(next)
      setFeedback({ kind: 'err', text: check.reason ?? '無法拆卸此零件' })
      return
    }
    commitState(next)
    const p = activeViewDevice.parts.find((x) => x.id === partId)!
    const swappedNote = switched ? `已自動切換至「${toolNameOf(actionTool)}」` : ''
    setFeedback({ kind: 'ok', text: `${swappedNote}${p.isLatch ? `已解除「${p.nameZh}」卡榫！` : `已拆卸「${p.nameZh}」並放入下方零件盤。`}` })
  }

  const handleInstallPart = (partId: string, asReplacement = false) => {
    if (powerOn) {
      setFeedback({ kind: 'err', text: '安全警告！安裝零件前請先關閉電源！' })
      return
    }
    const partDef = activeViewDevice.parts.find((x) => x.id === partId)
    const { tool: actionTool, switched } = resolveActionTool(partDef?.requiredTool ?? activeTool)
    const { next, check } = performInstallOrLock(activeViewDevice, activeViewState, partId, actionTool, asReplacement)
    if (!check.ok) {
      setActiveViewState(next)
      setFeedback({ kind: 'err', text: check.reason ?? '無法安裝此零件' })
      return
    }
    commitState(next)
    const p = activeViewDevice.parts.find((x) => x.id === partId)!
    const swappedNote = switched ? `已自動切換至「${toolNameOf(actionTool)}」並` : ''
    setFeedback({ kind: 'ok', text: p.isLatch ? `${swappedNote}已鎖緊「${p.nameZh}」卡榫！` : asReplacement ? `${swappedNote}已更換全新「${p.nameZh}」並裝回原位！` : `${swappedNote}已將「${p.nameZh}」裝回原位！` })
  }

  const selectedPart = activeViewDevice.parts.find((p) => p.id === selectedId) ?? null
  const selectedSt = selectedId ? activeViewState.parts[selectedId] : null
  const resolvedKnowledge = useMemo(
    () => (selectedPart ? resolvePartKnowledge(selectedPart, activeViewDevice.parts, device) : null),
    [selectedPart, activeViewDevice.parts, device],
  )
  const relatedPartIds = useMemo(
    () => (resolvedKnowledge ? resolvedKnowledge.f18_relatedParts.map((r) => r.id) : []),
    [resolvedKnowledge],
  )
  const missionEval = !currentSubEntry && activeMission ? evaluateMission(device, state, activeMission) : null
  const nextAction = !currentSubEntry && activeMission && mode === 'teach' ? getNextTeachingAction(device, state, activeMission) : null
  const guidedPartId = nextAction?.partId ?? null
  const completedMap = missionsQ.data?.completed ?? {}

  useEffect(() => {
    if (missionEval?.passed && activeMission) recordResidentialRepair(device.id, activeMission.mission_id)
  }, [missionEval?.passed, activeMission, device.id])

  const switchDevice = (newId: string) => {
    setDeviceId(newId)
    const dev = allDevices.find((d) => d.id === newId)
    setMissionId(dev?.missions[0]?.mission_id ?? 'free')
    setSelectedId(null)
    setSubStack([])
    setSubStates({})
    setSectionCutEnabled(false)
  }

  return (
    <div className={`flex flex-col bg-ink-950 ${fullscreen ? 'fixed inset-0 z-50' : 'h-full'}`}>
      {/* Top Bar */}
      <div className="flex flex-wrap items-center gap-2 border-b border-ink-800 bg-ink-900 px-3 py-2 text-xs">
        <select className="rounded-lg border border-ink-700 bg-ink-950 px-2 py-1 font-semibold text-brand-300" value={device.id} onChange={(e) => switchDevice(e.target.value)} aria-label="選擇3D設備">
          {DEVICE_CATEGORY_GROUPS.map((grp) => (
            <optgroup key={grp.key} label={grp.label}>
              {grp.ids.map((id) => {
                const d = allDevices.find((x) => x.id === id)
                return d ? <option key={d.id} value={d.id}>{d.nameZh}</option> : null
              })}
            </optgroup>
          ))}
          {allDevices.some((d) => !DEVICE_CATEGORY_GROUPS.some((g) => g.ids.includes(d.id))) && (
            <optgroup label="🛠️ 自訂設備">
              {allDevices.filter((d) => !DEVICE_CATEGORY_GROUPS.some((g) => g.ids.includes(d.id))).map((d) => (
                <option key={d.id} value={d.id}>{d.nameZh}</option>
              ))}
            </optgroup>
          )}
        </select>
        {device.verificationStatus === 'verified_real_model' ? (
          <button
            onClick={() => setShowSourcesModal(true)}
            className="badge flex items-center gap-1 bg-emerald-500/15 text-emerald-300 hover:bg-emerald-500/25 text-[10px]"
            title="檢視原廠規格與公開技術來源"
          >
            <BookOpen size={11} />真實型號：{device.modelNumber ?? device.nameEn}
          </button>
        ) : (
          <span className="badge bg-amber-500/15 text-amber-300 text-[10px]" title="尚未完成真實型號升級之教育示意模型">
            教育示意模型（升級中）
          </span>
        )}

        <select className="max-w-xs rounded-lg border border-ink-700 bg-ink-950 px-2 py-1" value={missionId} onChange={(e) => setMissionId(e.target.value)} aria-label="選擇關卡">
          <option value="free">自由探索模式（無限制拆裝）</option>
          {deviceMissions.map((m) => (
            <option key={m.mission_id} value={m.mission_id}>
              {completedMap[m.mission_id]?.completed ? '✓ ' : ''}{m.mission_id} · {m.title}
            </option>
          ))}
        </select>

        <div className="flex rounded-lg border border-ink-800 bg-ink-950 p-0.5">
          {(['teach', 'challenge', 'exam', 'free'] as LabMode[]).map((m) => (
            <button key={m} onClick={() => setMode(m)} className={`rounded px-2 py-0.5 ${mode === m ? 'bg-brand-500/25 text-brand-300' : 'text-ink-400 hover:text-ink-200'}`}>
              {m === 'teach' ? '教學' : m === 'challenge' ? '挑戰' : m === 'exam' ? '考試' : '自由'}
            </button>
          ))}
        </div>

        <label className="flex items-center gap-1.5 text-ink-300">
          <Layers size={13} className="text-brand-400" />爆炸圖
          <input type="range" min={0} max={100} value={Math.round(activeViewState.explodedRatio * 100)} onChange={(e) => setActiveViewState((s) => ({ ...s, explodedRatio: Number(e.target.value) / 100 }))} className="w-20 accent-brand-500" />
        </label>

        <button className={`btn-ghost px-2 py-1 ${shellTransparent ? 'text-brand-300' : ''}`} onClick={() => setShellTransparent(!shellTransparent)} title="外殼透明化">
          {shellTransparent ? <Eye size={13} /> : <EyeOff size={13} />}透明
        </button>
        <button className={`btn-ghost px-2 py-1 ${hideShell ? 'text-amber-300' : ''}`} onClick={() => setHideShell(!hideShell)}>
          {hideShell ? '顯示外殼' : '隱藏外殼'}
        </button>
        <button className={`btn-ghost px-2 py-1 ${sectionCutEnabled ? 'text-sky-300 bg-sky-500/15' : ''}`} onClick={() => setSectionCutEnabled(!sectionCutEnabled)} title="3D 剖面觀察">
          <Scissors size={13} />剖面
        </button>
        {sectionCutEnabled && (
          <input type="range" min={-150} max={150} value={Math.round(sectionCutPos * 100)} onChange={(e) => setSectionCutPos(Number(e.target.value) / 100)} className="w-16 accent-sky-400" title="剖面深度" />
        )}
        <button className={`btn-ghost px-2 py-1 ${powerOn ? 'bg-emerald-500/20 text-emerald-300' : ''}`} onClick={() => setPowerOn(!powerOn)}>
          <Power size={13} />{powerOn ? '通電測試中' : '已斷電'}
        </button>

        <select className="ml-auto rounded border border-ink-800 bg-ink-950 px-1.5 py-0.5 text-[11px]" value={quality} onChange={(e) => setQuality(e.target.value as QualityPreset)} title="3D畫質（內顯推薦 Low）">
          <option value="low">畫質 Low（內顯推薦）</option>
          <option value="medium">畫質 Medium</option>
          <option value="high">畫質 High</option>
        </select>

        <button className="btn-ghost px-2 py-1" onClick={() => setFullscreen(!fullscreen)} title="全螢幕">
          {fullscreen ? <Minimize2 size={14} /> : <Maximize2 size={14} />}
        </button>
      </div>

      {/* Sub-Assembly 3D Breadcrumb Bar */}
      {subStack.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 border-b border-sky-500/30 bg-sky-500/10 px-3 py-1.5 text-xs text-sky-200">
          <button onClick={() => exitToDepth(subStack.length - 1)} className="flex items-center gap-1 rounded bg-sky-500/25 px-2 py-0.5 font-semibold text-sky-100 hover:bg-sky-500/40">
            <ArrowLeft size={12} />返回上一層
          </button>
          <button onClick={() => exitToDepth(0)} className="hover:underline">{device.nameZh}</button>
          {subStack.map((entry, idx) => (
            <span key={entry.sub.id} className="flex items-center gap-1">
              <span className="text-sky-400">›</span>
              <button onClick={() => exitToDepth(idx + 1)} className={idx === subStack.length - 1 ? 'font-bold text-white' : 'hover:underline'}>
                {entry.sub.titleZh}
              </button>
            </span>
          ))}
        </div>
      )}

      {/* Teaching Guide + Actionable Next-Step Bar */}
      {(nextAction || feedback) && (
        <div className="flex flex-col border-b border-ink-800 text-xs">
          {nextAction && (
            <div className="flex flex-wrap items-center justify-between gap-2 bg-amber-500/10 px-3 py-1.5 text-amber-100">
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded bg-amber-500/25 px-1.5 py-0.5 text-[11px] font-bold text-amber-300">下一步</span>
                <span className="font-medium">{nextAction.text}</span>
                {nextAction.requiredTool && activeTool !== nextAction.requiredTool && (
                  <button
                    onClick={() => setActiveTool(nextAction.requiredTool!)}
                    className="rounded-md border border-amber-400/50 bg-amber-500/20 px-2 py-0.5 text-[11px] font-semibold text-amber-200 hover:bg-amber-500/35"
                  >
                    🔧 一鍵切換為「{TOOLS.find((t) => t.id === nextAction.requiredTool)?.nameZh}」
                  </button>
                )}
                {nextAction.requiredTool && activeTool === nextAction.requiredTool && (
                  <span className="rounded bg-emerald-500/20 px-1.5 py-0.5 text-[10px] text-emerald-300">✓ 工具已就緒</span>
                )}
                {nextAction.partId && (
                  <button
                    onClick={() => handleSelectPart(nextAction.partId!)}
                    className="rounded-md border border-sky-400/50 bg-sky-500/20 px-2 py-0.5 text-[11px] font-semibold text-sky-200 hover:bg-sky-500/35"
                  >
                    🎯 標示此零件位置
                  </button>
                )}
              </div>
              {activeMission && (
                <span className="font-mono text-[11px] text-ink-300">
                  目標 {missionEval?.completedCount}/{missionEval?.totalCount} · 錯誤 {state.errorsCount} 次 · +{activeMission.xp_reward} XP
                </span>
              )}
            </div>
          )}
          {feedback && (
            <div className={`flex items-center justify-between gap-2 px-3 py-1 text-[11px] ${
              feedback.kind === 'err' ? 'bg-rose-500/15 text-rose-200'
                : feedback.kind === 'ok' ? 'bg-emerald-500/15 text-emerald-200'
                  : 'bg-brand-500/10 text-brand-200'
            }`}>
              <span>{feedback.text}</span>
              <button onClick={() => setFeedback(null)} className="text-ink-400 hover:text-ink-100">✕</button>
            </div>
          )}
        </div>
      )}

      {/* Main 3-Column Studio */}
      <div className="flex min-h-0 flex-1 overflow-hidden">
        {/* Left Collapsible: Toolbox + Structure Tree */}
        {leftOpen ? (
          <aside className="scroll-thin flex w-64 shrink-0 flex-col gap-3 overflow-y-auto border-r border-ink-800 bg-ink-900/95 p-2.5 text-xs">
            <div className="flex items-center justify-between">
              <span className="label flex items-center gap-1"><Wrench size={12} />虛擬工具箱</span>
              <button className="btn-ghost px-1 py-0.5" onClick={() => setLeftOpen(false)}><ChevronLeft size={14} /></button>
            </div>
            <button
              onClick={() => setAutoTool((v) => !v)}
              title="開啟時，拆卸、安裝與任務量測會自動切到正確工具，不用頻繁手動換；關閉則恢復手動選工具。"
              className={`rounded-md border px-2 py-1 text-left text-[11px] ${autoTool ? 'border-emerald-500/50 bg-emerald-500/15 text-emerald-200' : 'border-ink-700 text-ink-400 hover:border-ink-600'}`}
            >
              智慧切換工具：{autoTool ? '開啟（自動換對的工具）' : '關閉（手動選工具）'}
            </button>
            <div className="grid grid-cols-2 gap-1">
              {TOOLS.map((t) => (
                <button
                  key={t.id}
                  disabled={!t.implemented}
                  onClick={() => setActiveTool(t.id)}
                  title={`${t.description}（適用：${t.suitableFor}）`}
                  className={`rounded-lg border px-2 py-1.5 text-left text-[11px] transition ${
                    !t.implemented ? 'cursor-not-allowed border-ink-800/60 bg-ink-950/30 text-ink-600'
                      : activeTool === t.id ? 'border-brand-500 bg-brand-500/20 text-brand-200 font-semibold'
                        : 'border-ink-800 bg-ink-950/70 text-ink-300 hover:border-ink-600'
                  }`}
                >
                  <div className="truncate">{t.nameZh}</div>
                  {!t.implemented && <div className="text-[9px] text-ink-500">規劃中</div>}
                </button>
              ))}
            </div>

            <div className="border-t border-ink-800 pt-2">
              <div className="label mb-1.5">{currentSubEntry ? '子總成結構樹' : '設備結構樹'}（{activeViewDevice.parts.length} 件）</div>
              <div className="space-y-1">
                {activeViewDevice.parts.map((p) => {
                  const st = activeViewState.parts[p.id]
                  return (
                    <button
                      key={p.id}
                      onClick={() => handleSelectPart(p.id)}
                      className={`flex w-full items-center justify-between gap-1 rounded px-2 py-1 text-left text-[11px] ${
                        selectedId === p.id ? 'bg-brand-500/20 text-brand-200' : relatedPartIds.includes(p.id) ? 'bg-emerald-500/10 text-emerald-200' : 'text-ink-300 hover:bg-ink-800'
                      }`}
                    >
                      <span className="flex items-center gap-1 truncate">
                        {guidedPartId === p.id && <span className="rounded bg-amber-500/25 px-1 text-[9px] font-bold text-amber-300">下一步</span>}
                        {p.subAssembly && <span className="rounded bg-sky-500/25 px-1 text-[9px] font-bold text-sky-300">3D內部</span>}
                        <span className="truncate">{p.nameZh}</span>
                      </span>
                      <span className="shrink-0 font-mono text-[10px]">
                        {st?.faulty ? <span className="text-rose-400">故障</span>
                          : p.isLatch ? (st?.unlocked ? <span className="text-amber-300">已開</span> : <span className="text-ink-500">鎖定</span>)
                            : st?.installed ? <span className="text-emerald-400">在位</span> : <span className="text-sky-400">零件盤</span>}
                      </span>
                    </button>
                  )
                })}
              </div>
            </div>

            <div className="border-t border-ink-800 pt-2 text-[10px] text-ink-500">
              <div className="font-semibold text-ink-400">規劃擴充設備（誠實標示，尚未開放 3D）：</div>
              <div>{PLANNED_DEVICES.slice(0, 6).map((d) => d.nameZh).join('、')}…</div>
            </div>
          </aside>
        ) : (
          <button onClick={() => setLeftOpen(true)} className="border-r border-ink-800 bg-ink-900 px-1 text-ink-400 hover:text-ink-200" title="展開工具箱"><ChevronRight size={14} /></button>
        )}

        {/* Center 3D Viewport */}
        <div className="relative min-w-0 flex-1">
          <SceneErrorBoundary>
            <Suspense fallback={<div className="flex h-full items-center justify-center text-sm text-brand-300">正在按需載入 3D 工程引擎（Three.js）…</div>}>
              <Scene3D
                key={activeViewDevice.id}
                device={activeViewDevice}
                state={activeViewState}
                selectedId={selectedId}
                guidedPartId={guidedPartId}
                relatedPartIds={relatedPartIds}
                isolatedId={isolatedId}
                shellTransparent={shellTransparent}
                hideShell={hideShell}
                sectionCut={sectionCutEnabled ? sectionCutPos : null}
                focusVersion={focusVersion}
                powerOn={powerOn}
                flashlightOn={activeTool === 'flashlight'}
                quality={quality}
                onSelectPart={handleSelectPart}
                onDoubleClickPart={(pid) => {
                  const st = activeViewState.parts[pid]
                  const p = activeViewDevice.parts.find((x) => x.id === pid)
                  if (p?.isLatch && st?.unlocked) handleInstallPart(pid)
                  else handleRemoveSelected(pid)
                }}
              />
            </Suspense>
          </SceneErrorBoundary>
          {activeTool === 'flashlight' && (
            <div className="pointer-events-none absolute right-3 top-3 flex items-center gap-1 rounded-full bg-amber-500/20 px-2.5 py-1 text-[11px] text-amber-200 border border-amber-400/40">
              <Flashlight size={12} />手電筒強光照明開啟
            </div>
          )}
        </div>

        {/* Right Collapsible: Part Inspector + Multi-Level Deep Dive + Mission Panel */}
        {rightOpen ? (
          <aside className="scroll-thin flex w-80 shrink-0 flex-col gap-3 overflow-y-auto border-l border-ink-800 bg-ink-900/95 p-3 text-xs">
            <div className="flex items-center justify-between">
              <span className="label">零件詳細資料與任務</span>
              <button className="btn-ghost px-1 py-0.5" onClick={() => setRightOpen(false)}><ChevronRight size={14} /></button>
            </div>

            {selectedPart && selectedSt ? (
              <div className="space-y-2.5 rounded-xl border border-ink-800 bg-ink-950/70 p-2.5">
                <div>
                  <div className="flex items-center justify-between gap-1">
                    <span className="text-sm font-bold text-ink-100">{selectedPart.nameZh}</span>
                    {selectedSt.faulty && <span className="badge bg-rose-500/20 text-rose-300">疑似故障</span>}
                  </div>
                  <div className="text-[11px] text-brand-400">{selectedPart.nameEn}</div>
                </div>

                {/* Action buttons for selected part */}
                <div className="flex flex-wrap gap-1.5">
                  {selectedPart.isLatch ? (
                    selectedSt.unlocked ? (
                      <button className="btn-primary px-2.5 py-1 text-xs" onClick={() => handleInstallPart(selectedPart.id)}>扣回鎖定卡榫</button>
                    ) : (
                      <button className="btn-primary px-2.5 py-1 text-xs" onClick={() => handleRemoveSelected(selectedPart.id)}>撥開解除卡榫</button>
                    )
                  ) : selectedPart.removable ? (
                    selectedSt.installed ? (
                      <button className="btn-primary px-2.5 py-1 text-xs" onClick={() => handleRemoveSelected(selectedPart.id)}>拆卸此零件</button>
                    ) : (
                      <>
                        <button className="btn-primary px-2.5 py-1 text-xs" onClick={() => handleInstallPart(selectedPart.id, false)}>裝回原位</button>
                        {selectedSt.faulty && (
                          <button className="rounded-lg bg-emerald-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-emerald-500" onClick={() => handleInstallPart(selectedPart.id, true)}>
                            更換新品並裝回
                          </button>
                        )}
                      </>
                    )
                  ) : (
                    <span className="badge bg-ink-800 text-ink-400">基準結構件</span>
                  )}

                  <button className="btn-ghost px-2 py-1 text-xs" onClick={() => setIsolatedId(isolatedId === selectedPart.id ? null : selectedPart.id)}>
                    {isolatedId === selectedPart.id ? '顯示全機' : '單獨顯示'}
                  </button>
                  <button className="btn-ghost flex items-center gap-1 px-2 py-1 text-xs" onClick={() => setFocusVersion((v) => v + 1)} title="鏡頭平滑聚焦此零件">
                    <Crosshair size={12} />聚焦
                  </button>
                  {selectedPart.subAssembly && (
                    <button
                      className="flex items-center gap-1 rounded-lg bg-sky-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-sky-500"
                      onClick={() => enterSubAssembly(selectedPart.id, selectedPart.subAssembly!)}
                    >
                      <ZoomIn size={12} />深入內部 3D（{selectedPart.subAssembly.parts.length} 件）
                    </button>
                  )}
                </div>

                {resolvedKnowledge && (
                  <div className="space-y-1.5 text-[11px] leading-relaxed text-ink-300">
                    <div><span className="text-ink-500">所需工具：</span>{TOOLS.find((t) => t.id === selectedPart.requiredTool)?.nameZh}</div>
                    <div><span className="text-ink-500">原廠料號：</span><span className="font-mono text-amber-200">{resolvedKnowledge.f04_oemPartNumber}</span></div>
                    <div><span className="text-ink-500">安裝位置：</span>{resolvedKnowledge.f06_locationInDevice}</div>
                    <div><span className="text-ink-500">功能：</span>{resolvedKnowledge.f07_mainFunction}</div>
                    <div><span className="text-ink-500">材質：</span>{resolvedKnowledge.f08_material}</div>
                    <div><span className="text-ink-500">物理原理：</span>{resolvedKnowledge.f15_workingPrinciple}</div>
                    {selectedPart.electricalParams && <div><span className="text-ink-500">電氣參數：</span><span className="font-mono text-brand-300">{selectedPart.electricalParams}</span></div>}
                    {selectedPart.relatedFormula && (
                      <div className="rounded bg-ink-900 p-1.5"><KaTeXMath latex={selectedPart.relatedFormula} className="text-brand-300" /></div>
                    )}
                    {selectedPart.blockedBy.length > 0 && (
                      <div className="text-amber-300/90">
                        拆卸前置：{selectedPart.blockedBy.map((id) => activeViewDevice.parts.find((x) => x.id === id)?.nameZh ?? id).join('、')}
                      </div>
                    )}
                    {resolvedKnowledge.f18_relatedParts.length > 0 && (
                      <div className="space-y-1 pt-0.5">
                        <div className="text-ink-500">關聯零件（點擊跳轉並於 3D 高亮）：</div>
                        <div className="flex flex-wrap gap-1">
                          {resolvedKnowledge.f18_relatedParts.map((rp) => (
                            <button
                              key={rp.id}
                              onClick={() => handleSelectPart(rp.id)}
                              title={rp.relation}
                              className="rounded border border-emerald-500/40 bg-emerald-500/10 px-1.5 py-0.5 text-[10px] text-emerald-200 hover:bg-emerald-500/25"
                            >
                              {rp.nameZh}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}

                    <button
                      onClick={() => setShowFullKnowledge((v) => !v)}
                      className="text-[10px] font-semibold text-brand-400 hover:underline"
                    >
                      {showFullKnowledge ? '▾ 收合完整 24 欄工程知識卡' : '▸ 展開完整 24 欄工程知識卡'}
                    </button>

                    {showFullKnowledge && (
                      <div className="space-y-1 rounded-lg border border-ink-800 bg-ink-900/80 p-2 text-[10.5px]">
                        <div><span className="text-ink-500">俗稱：</span>{resolvedKnowledge.f03_commonAliasesZh}</div>
                        <div><span className="text-ink-500">外觀特徵：</span>{resolvedKnowledge.f05_appearance}</div>
                        <div><span className="text-ink-500">選材理由：</span>{resolvedKnowledge.f09_materialReason}</div>
                        <div><span className="text-ink-500">製造方式：</span>{resolvedKnowledge.f10_manufacturingMethod}</div>
                        <div><span className="text-ink-500">內部構造：</span>{resolvedKnowledge.f11_internalStructure}</div>
                        <div><span className="text-ink-500">機械規格：</span>{resolvedKnowledge.f13_mechanicalSpecs}</div>
                        <div><span className="text-ink-500">尺寸重量：</span>{resolvedKnowledge.f14_dimensionsWeight}</div>
                        <div><span className="text-ink-500">輸入輸出：</span>{resolvedKnowledge.f16_ioSpec}</div>
                        <div><span className="text-ink-500">能量轉換：</span>{resolvedKnowledge.f17_energyConversion}</div>
                        <div><span className="text-ink-500">正常狀態：</span>{resolvedKnowledge.f19_normalOperatingState}</div>
                        <div><span className="text-ink-500">常見故障：</span>{resolvedKnowledge.f20_commonFaults.join('；')}</div>
                        <div><span className="text-ink-500">故障現象：</span>{resolvedKnowledge.f21_faultSymptoms.join('；')}</div>
                        <div><span className="text-ink-500">檢測方式：</span>{resolvedKnowledge.f22_testMethod}</div>
                        <div><span className="text-ink-500">維修建議：</span>{resolvedKnowledge.f23_repairNotes}</div>
                        <div className="text-amber-300/90"><span className="text-amber-400">安全注意：</span>{resolvedKnowledge.f24_safetyNotes}</div>
                      </div>
                    )}
                  </div>
                )}

                {/* Multi-level Deep Dive Breadcrumb (Section 16) */}
                {selectedPart.deepDive && selectedPart.deepDive.length > 0 && (
                  <div className="space-y-1.5 border-t border-ink-800 pt-2">
                    <div className="text-[11px] font-semibold text-brand-300">深入內部構造（點麵包屑切換層級）</div>
                    <div className="flex flex-wrap items-center gap-1">
                      {selectedPart.deepDive.map((node, i) => (
                        <button key={i} onClick={() => setDeepDiveIdx(i)}
                          className={`rounded px-1.5 py-0.5 text-[10px] ${deepDiveIdx === i ? 'bg-brand-500/25 text-brand-200' : 'bg-ink-900 text-ink-400 hover:text-ink-200'}`}>
                          {i > 0 ? '→ ' : ''}{node.titleZh}
                        </button>
                      ))}
                    </div>
                    {selectedPart.deepDive[deepDiveIdx] && (
                      <div className="rounded-lg bg-ink-900 p-2 text-[11px] space-y-1">
                        <div className="font-semibold text-ink-100">{selectedPart.deepDive[deepDiveIdx].titleZh} ({selectedPart.deepDive[deepDiveIdx].titleEn})</div>
                        <div className="text-ink-300">{selectedPart.deepDive[deepDiveIdx].summary}</div>
                        <div className="text-sky-300">原理：{selectedPart.deepDive[deepDiveIdx].principle}</div>
                        {selectedPart.deepDive[deepDiveIdx].formula && <KaTeXMath latex={selectedPart.deepDive[deepDiveIdx].formula!} className="text-brand-300" />}
                      </div>
                    )}
                  </div>
                )}
              </div>
            ) : (
              <div className="rounded-lg border border-ink-800 p-3 text-ink-400">點選 3D 模型中的任意零件即可檢視構造與原理。</div>
            )}

            {/* Mission Card */}
            {activeMission && missionEval && (
              <div className="space-y-2 rounded-xl border border-brand-500/30 bg-brand-500/5 p-2.5">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-brand-300">{activeMission.title}</span>
                  <span className="text-amber-400">{'★'.repeat(activeMission.difficulty)}</span>
                </div>
                <p className="text-[11px] leading-relaxed text-ink-200">{activeMission.instructions}</p>
                <div className="space-y-1">
                  {missionEval.details.map((d, i) => (
                    <div key={i} className={`flex items-center gap-1.5 text-[11px] ${d.done ? 'text-emerald-300' : 'text-ink-300'}`}>
                      <CheckCircle2 size={13} className={d.done ? 'text-emerald-400' : 'text-ink-600'} />
                      <span>{d.label}</span>
                    </div>
                  ))}
                </div>
                {mode !== 'exam' && activeMission.hints.length > 0 && (
                  <div className="space-y-1 pt-1">
                    {hintsShown < activeMission.hints.length && (
                      <button className="btn-ghost px-2 py-0.5 text-[11px]" onClick={() => setHintsShown((h) => h + 1)}>
                        <Sparkles size={12} />顯示提示 ({hintsShown}/{activeMission.hints.length})
                      </button>
                    )}
                    {activeMission.hints.slice(0, hintsShown).map((h, i) => (
                      <div key={i} className="rounded bg-ink-900 px-2 py-1 text-[11px] text-amber-200">提示 {i + 1}：{h}</div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </aside>
        ) : (
          <button onClick={() => setRightOpen(true)} className="border-l border-ink-800 bg-ink-900 px-1 text-ink-400 hover:text-ink-200" title="展開資訊欄"><ChevronLeft size={14} /></button>
        )}
      </div>

      {/* Bottom Bar: Parts Tray (零件盤) + Undo / Redo / Save / Complete */}
      <div className="flex flex-wrap items-center gap-2 border-t border-ink-800 bg-ink-900 px-3 py-2 text-xs">
        <div className="flex min-w-0 flex-1 items-center gap-1.5 overflow-x-auto">
          <span className="shrink-0 font-semibold text-ink-400">零件盤 ({activeViewState.trayOrder.length})：</span>
          {activeViewState.trayOrder.length === 0 ? (
            <span className="text-ink-500">尚未拆下零件</span>
          ) : (
            activeViewState.trayOrder.map((pid) => {
              const p = activeViewDevice.parts.find((x) => x.id === pid)
              const st = activeViewState.parts[pid]
              if (!p) return null
              return (
                <div key={pid} className="flex shrink-0 items-center gap-1 rounded-lg border border-ink-700 bg-ink-950 px-2 py-1">
                  <button onClick={() => handleSelectPart(pid)} className="font-medium text-sky-300 hover:underline">{p.nameZh}</button>
                  <button onClick={() => handleInstallPart(pid, false)} className="rounded bg-brand-500/20 px-1.5 py-0.5 text-[10px] text-brand-200 hover:bg-brand-500/35">裝回</button>
                  {st?.faulty && (
                    <button onClick={() => handleInstallPart(pid, true)} className="rounded bg-emerald-600/80 px-1.5 py-0.5 text-[10px] text-white hover:bg-emerald-500">換新裝回</button>
                  )}
                </div>
              )
            })
          )}
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          <button className="btn-ghost px-2 py-1" onClick={handleUndo} disabled={!!currentSubEntry || undoStack.length === 0} title="復原 (Undo)"><Undo2 size={14} /></button>
          <button className="btn-ghost px-2 py-1" onClick={handleRedo} disabled={!!currentSubEntry || redoStack.length === 0} title="重做 (Redo)"><Redo2 size={14} /></button>
          <button className="btn-ghost px-2 py-1" onClick={() => {
            if (currentSubEntry) {
              setActiveViewState(createInitialState(activeViewDevice))
              setFeedback({ kind: 'info', text: '已重置子總成 3D 拆解狀態。' })
            } else {
              setState(createInitialState(device, activeMission))
              setUndoStack([])
              setRedoStack([])
              setFeedback({ kind: 'info', text: '已重置為關卡初始狀態。' })
            }
          }}>
            <RotateCcw size={13} />重來
          </button>
          <button className="btn-ghost px-2 py-1" onClick={() => saveStateMut.mutate(state)} disabled={saveStateMut.isPending}>
            <Save size={13} />儲存進度
          </button>
          {activeMission && !currentSubEntry && (
            <button
              className={missionEval?.passed ? 'btn-primary px-3 py-1' : 'btn-ghost px-3 py-1 opacity-60'}
              onClick={() => {
                if (!missionEval?.passed) {
                  setFeedback({ kind: 'err', text: `尚未達成全部目標（已完成 ${missionEval?.completedCount}/${missionEval?.totalCount} 項），請查看右側任務清單！` })
                } else {
                  completeMut.mutate()
                }
              }}
            >
              {missionEval?.passed ? <><Star size={13} />完成任務 (+{activeMission.xp_reward} XP)</> : <><ShieldAlert size={13} />檢查答案</>}
            </button>
          )}
        </div>
      </div>

      {/* Real-Model Technical Sources & Specs Modal */}
      {showSourcesModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4" onClick={() => setShowSourcesModal(false)}>
          <div className="scroll-thin max-h-[85vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-ink-700 bg-ink-900 p-4 text-xs text-ink-200 shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <div className="mb-3 flex items-center justify-between border-b border-ink-800 pb-2">
              <div>
                <div className="text-sm font-bold text-emerald-300">{device.nameZh}</div>
                <div className="text-[11px] text-ink-400">{device.manufacturer} · {device.modelNumber} · {device.productRevision} ({device.releaseYear})</div>
              </div>
              <button className="btn-ghost px-2 py-1" onClick={() => setShowSourcesModal(false)}>✕</button>
            </div>
            {device.overallSpecs && (
              <div className="mb-3 space-y-1 rounded-xl border border-ink-800 bg-ink-950/70 p-3 text-[11px]">
                <div className="font-semibold text-brand-300">整機原廠規格摘要</div>
                {device.overallSpecs.powerRating && <div><span className="text-ink-500">額定電力：</span>{device.overallSpecs.powerRating}</div>}
                {device.overallSpecs.dimensions && <div><span className="text-ink-500">外觀尺寸：</span>{device.overallSpecs.dimensions}</div>}
                {device.overallSpecs.weight && <div><span className="text-ink-500">整機重量：</span>{device.overallSpecs.weight}</div>}
                {device.overallSpecs.operatingParams && <div><span className="text-ink-500">關鍵參數：</span>{device.overallSpecs.operatingParams}</div>}
                {device.overallSpecs.keyArchitecture && <div><span className="text-ink-500">內部架構：</span>{device.overallSpecs.keyArchitecture}</div>}
              </div>
            )}
            <div className="space-y-2">
              <div className="font-semibold text-brand-300">公開技術文件與拆解來源（共 {device.sources?.length ?? 0} 筆）</div>
              {(device.sources ?? []).map((src, i) => (
                <div key={i} className="space-y-0.5 rounded-xl border border-ink-800 bg-ink-950/60 p-2.5 text-[11px]">
                  <a href={src.sourceUrl} target="_blank" rel="noreferrer" className="font-semibold text-sky-300 hover:underline">{src.sourceTitle}</a>
                  <div className="text-ink-400">{src.manufacturer} · {src.modelNumber} · {src.documentType} ({src.pageNumber})</div>
                  <div className="text-ink-500">版本：{src.productRevision} · 檢索日期：{src.accessDate} · 驗證：{src.verificationStatus}</div>
                  <div className="text-ink-500">授權說明：{src.licenseInformation}</div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
