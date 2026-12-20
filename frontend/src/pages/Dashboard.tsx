import { useQuery } from '@tanstack/react-query'
import { BookOpen, Box, Brain, CircuitBoard, Cpu, Flame, Gamepad2, Gauge, Repeat, SlidersHorizontal, Star, Stethoscope, Trophy } from 'lucide-react'
import { Link } from 'react-router'
import { LEVELS } from '../circuit/levels'
import { pickDefaultFigure } from './materials/ChapterGames'
import type { ProgressT } from './circuit/LevelsPage'
import { type FigureSummary, type MaterialReport, api } from '../lib/api'

interface QuickStats {
  overview: { total_attempts: number; accuracy: number; due_reviews: number; mistakes_count: number; courses_count: number; questions_count: number }
}

export default function Dashboard() {
  const progress = useQuery({ queryKey: ['progress'], queryFn: () => api.get<ProgressT>('/progress') })
  const report = useQuery({ queryKey: ['materials-report'], queryFn: () => api.get<MaterialReport[]>('/materials/report') })
  const stats = useQuery({ queryKey: ['stats'], queryFn: () => api.get<QuickStats>('/stats') })
  const circuits = report.data?.find((m) => m.domain === 'circuits')
  const firstChapter = circuits?.chapters.find((c) => (c.stats.solvable_circuits ?? 0) > 0)
  const figs = useQuery({
    queryKey: ['figures', String(circuits?.id), firstChapter?.code],
    queryFn: () => api.get<FigureSummary[]>(`/materials/${circuits!.id}/figures?chapter=${firstChapter!.code}`),
    enabled: !!circuits && !!firstChapter,
  })
  const u = progress.data?.user
  const games = progress.data?.games ?? {}
  const done = LEVELS.filter((l) => games[l.id]?.completed).length
  const next = LEVELS.find((l) => !games[l.id]?.completed) ?? LEVELS[0]
  const fig = pickDefaultFigure(figs.data ?? [])
  const ov = stats.data?.overview

  return (
    <div className="mx-auto max-w-6xl space-y-4 p-4">
      <div>
        <h1 className="text-xl font-bold">歡迎回來{u ? `，${u.name}` : ''}</h1>
        <p className="text-sm text-ink-400">以教材為主、影片為輔，整合 40 關電路實驗室、48 章闖關地圖、6 大即時模擬器與間隔複習系統。</p>
      </div>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="card"><div className="label">等級</div><div className="text-2xl font-bold">Lv.{u?.level ?? 1}</div>
          <div className="mt-2 h-1.5 overflow-hidden rounded bg-ink-800"><div className="h-full bg-brand-500" style={{ width: `${(u?.level_progress ?? 0) * 100}%` }} /></div>
          <div className="mt-1 text-xs text-ink-400">{u?.xp ?? 0} XP</div></div>
        <div className="card"><div className="label flex items-center gap-1"><Flame size={12} />連續學習</div><div className="text-2xl font-bold">{u?.streak_days ?? 0} 天</div><div className="mt-1 text-xs text-ink-400">題庫正確率 {ov?.accuracy ?? 0}%</div></div>
        <div className="card"><div className="label flex items-center gap-1"><Star size={12} />電路關卡</div><div className="text-2xl font-bold">{done} / {LEVELS.length}</div><div className="mt-1 text-xs text-ink-400">題庫總題數 {ov?.questions_count ?? 0} 題</div></div>
        <div className="card"><div className="label flex items-center gap-1"><Repeat size={12} />今日複習／錯題</div><div className="text-2xl font-bold">{ov?.due_reviews ?? 0} / {ov?.mistakes_count ?? 0}</div><div className="mt-1 text-xs text-ink-400">學習時間 {Math.round((u?.total_study_seconds ?? 0) / 60)} 分</div></div>
      </div>
      <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
        <Link to={`/circuit-lab/levels/${next.id}`} className="card block hover:border-brand-500">
          <CircuitBoard className="text-brand-400" />
          <div className="mt-2 font-semibold">電路實驗室：第 {next.number} 關（共 {LEVELS.length} 關）</div>
          <div className="text-sm text-ink-400">{next.title}</div>
        </Link>
        <Link to="/disassembly-lab" className="card block hover:border-brand-500">
          <Box className="text-cyan-400" />
          <div className="mt-2 font-semibold">3D 虛擬拆解實驗室（18 台電器與 3C 示意模型）</div>
          <div className="text-sm text-ink-400">涵蓋桌機、手機、筆電、遊戲手把、耳機盒、電冰箱、洗衣機、吸塵器、微波爐、冷氣、吹風機、電鍋、馬達與變壓器，按需載入。</div>
        </Link>
        <Link to="/diagnosis-lab" className="card block hover:border-brand-500">
          <Stethoscope className="text-amber-400" />
          <div className="mt-2 font-semibold">故障診斷實作中心（案例 A–H）</div>
          <div className="text-sm text-ink-400">從無開機、RAM 接觸不良、PSU 欠壓到電扇電容失效，逐步安全量測與修復驗證。</div>
        </Link>
        <Link to="/principle-lab" className="card block hover:border-brand-500">
          <Cpu className="text-emerald-400" />
          <div className="mt-2 font-semibold">設備運作原理動態視覺化</div>
          <div className="text-sm text-ink-400">馬達、電風扇、冰箱冷媒循環、音箱與電腦開機訊號流互動圖層動畫。</div>
        </Link>
        <Link to="/instrument-lab" className="card block hover:border-brand-500">
          <Gauge className="text-sky-400" />
          <div className="mt-2 font-semibold">虛擬三用電表與示波器訓練台</div>
          <div className="text-sm text-ink-400">練習檔位插孔防呆、帶電量電阻安全警告、保險絲熔斷與正弦／PWM／RC 波形分析。</div>
        </Link>
        <Link to="/quest" className="card block hover:border-brand-500">
          <Trophy className="text-amber-400" />
          <div className="mt-2 font-semibold">48 章節電學闖關地圖</div>
          <div className="text-sm text-ink-400">電路學 → 電子學 → 電磁學循序破關，串聯影片與講義。</div>
        </Link>
        <Link to="/simulators" className="card block hover:border-brand-500">
          <SlidersHorizontal className="text-emerald-400" />
          <div className="mt-2 font-semibold">6 大電學即時模擬器</div>
          <div className="text-sm text-ink-400">歐姆定律、串並聯、分壓負載、RC 暫態、AC 正弦波 RMS 與 SymPy 驗算。</div>
        </Link>
        {circuits && firstChapter && (
          <Link to={`/materials/${circuits.id}/chapters/${firstChapter.code}/games${fig ? `?figure=${fig.id}` : ''}`} className="card block hover:border-brand-500" data-testid="dash-textbook-games">
            <Gamepad2 className="text-brand-400" />
            <div className="mt-2 font-semibold">教材互動任務：{firstChapter.title}</div>
            <div className="text-sm text-ink-400">{circuits.title} 第 {firstChapter.code.replace('ch0', '').replace('ch', '')} 章 · 可操作電路、元件標示、接線任務</div>
          </Link>
        )}
        <Link to="/questions" className="card block hover:border-brand-500">
          <Brain className="text-sky-400" />
          <div className="mt-2 font-semibold">14 題型驗證題庫</div>
          <div className="text-sm text-ink-400">內建雙段提示、自動錯題本收錄與 1/3/7/14/30 天間隔複習。</div>
        </Link>
        <Link to="/materials" className="card block hover:border-brand-500">
          <BookOpen className="text-brand-400" />
          <div className="mt-2 font-semibold">教材分析報告</div>
          <div className="text-sm text-ink-400">{report.data ? `${report.data.length} 份教材 · ${report.data.reduce((a, m) => a + m.page_count, 0)} 頁 · ${report.data.reduce((a, m) => a + m.circuit_figures, 0)} 張電路圖` : '載入中…'}</div>
        </Link>
      </div>
      {progress.isError && (
        import.meta.env.VITE_USE_HASH_ROUTER === 'true' ? (
          <div className="card border-brand-500/30 bg-brand-500/10 text-sm text-brand-200">
            ☁️ <strong>雲端純瀏覽器互動模式</strong>：18 台 3D 電器與 3C 虛擬拆解、40 關 2D MNA 電路實驗室、虛擬三用電表／示波器、案例 A–H 故障診斷、設備運作原理皆可直接於瀏覽器端流暢操作（免伺服器運算）。如需影片轉錄與本機 SQLite 存檔，請在本機執行 <code>start.bat</code>。
          </div>
        ) : (
          <div className="card text-sm text-rose-300">無法連線到後端（http://127.0.0.1:8000）。請用 start.bat 啟動。</div>
        )
      )}
    </div>
  )
}
