import {
  Activity, BarChart3, BookMarked, BookOpen, Box, Brain, Building2, CircuitBoard, Coins, Cpu, FileText, FolderKanban, Gamepad2, Gauge, Home, Import,
  Menu, Moon, Network, NotebookPen, PanelLeftClose, PanelLeftOpen, Repeat, Settings, SlidersHorizontal, Sparkles, Stethoscope, Sun, Trophy, Wrench, X,
} from 'lucide-react'
import { type ReactNode, useEffect, useState } from 'react'
import { NavLink, Route, Routes, useLocation } from 'react-router'
import Dashboard from './pages/Dashboard'
import Diagnostics from './pages/Diagnostics'
import NotBuilt from './pages/NotBuilt'
import LabPage from './pages/circuit/LabPage'
import LevelPlay from './pages/circuit/LevelPlay'
import LevelsPage from './pages/circuit/LevelsPage'
import GamesPage from './pages/learning/GamesPage'
import KnowledgePage from './pages/learning/KnowledgePage'
import MistakesPage from './pages/learning/MistakesPage'
import QuestPage from './pages/learning/QuestPage'
import QuestionsPage from './pages/learning/QuestionsPage'
import ReviewPage from './pages/learning/ReviewPage'
import SimulatorsPage from './pages/learning/SimulatorsPage'
import ChapterGames from './pages/materials/ChapterGames'
import FigureStudio from './pages/materials/FigureStudio'
import MaterialsPage from './pages/materials/MaterialsPage'
import ReaderPage from './pages/materials/ReaderPage'
import CostsPage from './pages/system/CostsPage'
import SettingsPage from './pages/system/SettingsPage'
import StatsPage from './pages/system/StatsPage'
import CoursesPage from './pages/video/CoursesPage'
import ImportPage from './pages/video/ImportPage'
import ProcessingPage from './pages/video/ProcessingPage'
import TranscriptsPage from './pages/video/TranscriptsPage'
import DisassemblyLabPage from './modules/disassembly-lab/DisassemblyLabPage'
import ResidentialHousePage from './modules/residential-house/ResidentialHousePage'
import InstrumentLabPage from './modules/instrument-lab/InstrumentLabPage'
import FaultDiagnosisPage from './modules/diagnosis-lab/FaultDiagnosisPage'
import WorkingPrinciplePage from './modules/principle-lab/WorkingPrinciplePage'
import DeviceEditorPage from './modules/device-editor/DeviceEditorPage'
import MissionEnginePage from './modules/mission-engine/MissionEnginePage'

interface NavItem { to: string; label: string; icon: ReactNode }

const NAV: { group: string; items: NavItem[] }[] = [
  { group: '核心實驗室', items: [
    { to: '/', label: '首頁', icon: <Home size={16} /> },
    { to: '/circuit-lab/levels', label: '互動電路實驗室', icon: <CircuitBoard size={16} /> },
    { to: '/disassembly-lab', label: '3D 虛擬拆解', icon: <Box size={16} /> },
    { to: '/residential-house', label: '住宅水電透天厝', icon: <Building2 size={16} /> },
    { to: '/instrument-lab', label: '虛擬儀器', icon: <Gauge size={16} /> },
    { to: '/diagnosis-lab', label: '故障診斷', icon: <Stethoscope size={16} /> },
    { to: '/principle-lab', label: '運作原理', icon: <Cpu size={16} /> },
    { to: '/missions', label: '實作挑戰 / 雲端', icon: <Sparkles size={16} /> },
    { to: '/device-editor', label: '設備編輯器', icon: <Wrench size={16} /> },
  ] },
  { group: '教材與題庫', items: [
    { to: '/materials', label: '教材中心', icon: <BookOpen size={16} /> },
    { to: '/quest', label: '闖關模式', icon: <Trophy size={16} /> },
    { to: '/games', label: '小遊戲', icon: <Gamepad2 size={16} /> },
    { to: '/simulators', label: '模擬器', icon: <SlidersHorizontal size={16} /> },
    { to: '/questions', label: '題庫測驗', icon: <Brain size={16} /> },
    { to: '/mistakes', label: '錯題本', icon: <NotebookPen size={16} /> },
    { to: '/review', label: '間隔複習', icon: <Repeat size={16} /> },
  ] },
  { group: '影片分析', items: [
    { to: '/import', label: '匯入影片', icon: <Import size={16} /> },
    { to: '/courses', label: '課程', icon: <FolderKanban size={16} /> },
    { to: '/processing', label: '處理中心', icon: <Activity size={16} /> },
    { to: '/transcripts', label: '逐字稿', icon: <FileText size={16} /> },
    { to: '/knowledge', label: '知識地圖', icon: <Network size={16} /> },
  ] },
  { group: '系統', items: [
    { to: '/stats', label: '學習統計', icon: <BarChart3 size={16} /> },
    { to: '/costs', label: 'API 成本', icon: <Coins size={16} /> },
    { to: '/settings', label: '設定', icon: <Settings size={16} /> },
    { to: '/diagnostics', label: '系統診斷', icon: <Activity size={16} /> },
  ] },
]

function Sidebar({
  onNavigate, light, onToggleTheme, onCollapse,
}: { onNavigate?: () => void; light: boolean; onToggleTheme: () => void; onCollapse?: () => void }) {
  return (
    <nav className="scroll-thin flex h-full flex-col gap-3 overflow-y-auto p-3">
      <div className="flex items-center justify-between gap-1 px-1">
        <div className="flex items-center gap-2 min-w-0">
          <Gauge className="shrink-0 text-brand-400" size={20} />
          <div className="truncate">
            <div className="text-sm font-bold leading-tight truncate">Engineering Lab</div>
            <div className="text-[11px] text-ink-400 truncate">工程互動學習實驗室</div>
          </div>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          <button onClick={onToggleTheme} className="btn-ghost p-1.5" title={light ? '切換深色模式' : '切換淺色模式'} aria-label="切換深淺色主題">
            {light ? <Moon size={14} /> : <Sun size={14} />}
          </button>
          {onCollapse && (
            <button onClick={onCollapse} className="btn-ghost p-1.5" title="隱藏左側選單（Ctrl+B）擴大操作空間" aria-label="隱藏左側選單">
              <PanelLeftClose size={14} />
            </button>
          )}
        </div>
      </div>
      {NAV.map((g) => (
        <div key={g.group}>
          <div className="label px-2 pb-1">{g.group}</div>
          {g.items.map((it) => (
            <NavLink key={it.to} to={it.to} end={it.to === '/'} onClick={onNavigate}
              className={({ isActive }) => `flex items-center gap-2 rounded-lg px-2 py-1.5 text-sm ${isActive ? 'bg-brand-500/15 text-brand-300 font-medium' : 'text-ink-300 hover:bg-ink-800'}`}>
              {it.icon}<span className="flex-1">{it.label}</span>
            </NavLink>
          ))}
        </div>
      ))}
      <div className="mt-auto flex items-center gap-1 px-2 text-[11px] text-ink-600"><BookMarked size={12} />本機／雲端雙模式 · Ctrl+B 收合</div>
    </nav>
  )
}

export default function App() {
  const [open, setOpen] = useState(false)
  const [sidebarHidden, setSidebarHidden] = useState(() => localStorage.getItem('eng-lab-sidebar') === 'hidden')
  const [light, setLight] = useState(() => localStorage.getItem('eng-lab-theme') === 'light')
  const loc = useLocation()
  const fullBleed = /^\/(disassembly-lab|residential-house|circuit-lab\/(free|levels\/)|figures\/|materials\/\d+\/(read|chapters))/.test(loc.pathname)

  useEffect(() => {
    document.documentElement.classList.toggle('light', light)
    localStorage.setItem('eng-lab-theme', light ? 'light' : 'dark')
  }, [light])

  useEffect(() => {
    localStorage.setItem('eng-lab-sidebar', sidebarHidden ? 'hidden' : 'open')
  }, [sidebarHidden])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'b') {
        e.preventDefault()
        setSidebarHidden((v) => !v)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  return (
    <div className="flex h-full">
      {!sidebarHidden ? (
        <aside className="hidden w-56 shrink-0 border-r border-ink-800 bg-ink-900 md:block">
          <Sidebar light={light} onToggleTheme={() => setLight((v) => !v)} onCollapse={() => setSidebarHidden(true)} />
        </aside>
      ) : (
        <div className="hidden md:flex flex-col items-center border-r border-ink-800 bg-ink-900/90 py-2 px-1 gap-2 shrink-0">
          <button
            onClick={() => setSidebarHidden(false)}
            className="btn-ghost p-1.5 text-brand-300"
            title="展開左側選單（Ctrl+B）"
            aria-label="展開左側選單"
          >
            <PanelLeftOpen size={16} />
          </button>
          <button
            onClick={() => setLight((v) => !v)}
            className="btn-ghost p-1.5"
            title={light ? '切換深色模式' : '切換淺色模式'}
            aria-label="切換深淺色主題"
          >
            {light ? <Moon size={14} /> : <Sun size={14} />}
          </button>
        </div>
      )}
      {open && (
        <div className="fixed inset-0 z-40 md:hidden">
          <div className="absolute inset-0 bg-black/60" onClick={() => setOpen(false)} />
          <aside className="absolute inset-y-0 left-0 w-64 bg-ink-900">
            <Sidebar onNavigate={() => setOpen(false)} light={light} onToggleTheme={() => setLight((v) => !v)} />
          </aside>
        </div>
      )}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex items-center gap-2 border-b border-ink-800 bg-ink-900 px-3 py-2 md:hidden">
          <button onClick={() => setOpen(!open)} className="btn-ghost px-2" aria-label="選單">{open ? <X size={16} /> : <Menu size={16} />}</button>
          <span className="text-sm font-semibold">Engineering Learning Lab</span>
        </header>
        <div className={`min-h-0 flex-1 ${fullBleed ? 'overflow-hidden' : 'overflow-y-auto'}`}>
          <Routes>
            <Route path="/" element={<Dashboard />} />
            <Route path="/disassembly-lab" element={<DisassemblyLabPage />} />
            <Route path="/residential-house" element={<ResidentialHousePage />} />
            <Route path="/instrument-lab" element={<InstrumentLabPage />} />
            <Route path="/diagnosis-lab" element={<FaultDiagnosisPage />} />
            <Route path="/principle-lab" element={<WorkingPrinciplePage />} />
            <Route path="/device-editor" element={<DeviceEditorPage />} />
            <Route path="/missions" element={<MissionEnginePage />} />
            <Route path="/materials" element={<MaterialsPage />} />
            <Route path="/materials/:mid/read" element={<ReaderPage />} />
            <Route path="/materials/:mid/chapters/:code/games" element={<ChapterGames />} />
            <Route path="/figures/:fid" element={<FigureStudio />} />
            <Route path="/circuit-lab/levels" element={<LevelsPage />} />
            <Route path="/circuit-lab/levels/:levelId" element={<LevelPlay />} />
            <Route path="/circuit-lab/free" element={<LabPage />} />
            <Route path="/quest" element={<QuestPage />} />
            <Route path="/games" element={<GamesPage />} />
            <Route path="/simulators" element={<SimulatorsPage />} />
            <Route path="/questions" element={<QuestionsPage />} />
            <Route path="/mistakes" element={<MistakesPage />} />
            <Route path="/review" element={<ReviewPage />} />
            <Route path="/import" element={<ImportPage />} />
            <Route path="/courses" element={<CoursesPage />} />
            <Route path="/processing" element={<ProcessingPage />} />
            <Route path="/transcripts" element={<TranscriptsPage />} />
            <Route path="/knowledge" element={<KnowledgePage />} />
            <Route path="/stats" element={<StatsPage />} />
            <Route path="/costs" element={<CostsPage />} />
            <Route path="/settings" element={<SettingsPage />} />
            <Route path="/diagnostics" element={<Diagnostics />} />
            <Route path="*" element={<NotBuilt title="找不到頁面" />} />
          </Routes>
        </div>
      </div>
    </div>
  )
}
