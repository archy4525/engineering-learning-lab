import { useQuery } from '@tanstack/react-query'
import { CheckCircle2, Star } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router'
import { LEVEL_STAGES, LEVELS, stageOf } from '../../circuit/levels'
import { api } from '../../lib/api'

export interface ProgressT {
  user: { name: string; xp: number; level: number; level_progress: number; streak_days: number; total_study_seconds: number }
  games: Record<string, { best_stars: number; attempts: number; completed: boolean }>
}

const KIND_ZH = { identify: '辨識', build: '接線', annotate: '標示', measure: '量測', troubleshoot: '故障排除', design: '設計' } as const

export default function LevelsPage() {
  const { data } = useQuery({ queryKey: ['progress'], queryFn: () => api.get<ProgressT>('/progress') })
  const [stageFilter, setStageFilter] = useState<0 | 1 | 2 | 3 | 4>(0)
  const games = data?.games ?? {}
  const doneCount = LEVELS.filter((l) => games[l.id]?.completed).length
  const totalStars = LEVELS.reduce((acc, l) => acc + (games[l.id]?.best_stars ?? 0), 0)
  const stages = stageFilter === 0 ? LEVEL_STAGES : LEVEL_STAGES.filter((s) => s.stage === stageFilter)

  return (
    <div className="mx-auto max-w-6xl space-y-5 p-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold">互動電路實驗室 · {LEVELS.length} 個關卡</h1>
          <p className="text-sm text-ink-400">真實接線、拔線、三用電表量測、調參平衡與故障排除。評分依電路功能判定，任何等效接法都算過關。</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className="chip border-ink-700 text-ink-200"><CheckCircle2 size={13} className="text-emerald-400" />已完成 {doneCount} / {LEVELS.length}</span>
          <span className="chip border-ink-700 text-amber-300"><Star size={13} className="fill-amber-300" />{totalStars} / {LEVELS.length * 3}</span>
          <Link to="/circuit-lab/free" className="btn-primary">自由實驗模式</Link>
        </div>
      </div>

      <div className="flex flex-wrap gap-1.5 text-xs">
        <button onClick={() => setStageFilter(0)} className={`rounded-lg px-3 py-1.5 ${stageFilter === 0 ? 'bg-brand-500 font-semibold text-ink-950' : 'bg-ink-850 text-ink-300 hover:bg-ink-800'}`}>
          全部（{LEVELS.length} 關）
        </button>
        {LEVEL_STAGES.map((st) => {
          const list = LEVELS.filter((l) => stageOf(l) === st.stage)
          const done = list.filter((l) => games[l.id]?.completed).length
          return (
            <button key={st.stage} onClick={() => setStageFilter(st.stage)}
              className={`rounded-lg px-3 py-1.5 ${stageFilter === st.stage ? 'bg-brand-500 font-semibold text-ink-950' : 'bg-ink-850 text-ink-300 hover:bg-ink-800'}`}>
              第 {st.stage} 階段（{done}/{list.length}）
            </button>
          )
        })}
      </div>

      {stages.map((st) => {
        const list = LEVELS.filter((l) => stageOf(l) === st.stage)
        return (
          <section key={st.stage} className="space-y-2.5">
            <div>
              <h2 className="text-base font-semibold text-ink-100">{st.title}</h2>
              <p className="text-xs text-ink-400">{st.subtitle}</p>
            </div>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {list.map((l) => {
                const g = games[l.id]
                return (
                  <Link key={l.id} to={`/circuit-lab/levels/${l.id}`} data-testid={`level-card-${l.id}`}
                    className={`card block transition hover:border-brand-500 ${g?.completed ? 'border-emerald-800/70' : ''}`}>
                    <div className="flex items-center justify-between text-xs text-ink-400">
                      <span>第 {l.number} 關 · {KIND_ZH[l.kind]}</span>
                      <span className="flex">{[1, 2, 3].map((k) => <Star key={k} size={13} className={k <= (g?.best_stars ?? 0) ? 'fill-amber-300 text-amber-300' : 'text-ink-600'} />)}</span>
                    </div>
                    <div className="mt-1 font-semibold">{l.title}</div>
                    <div className="mt-1 text-xs text-ink-400">{l.concept} · {l.xp} XP</div>
                  </Link>
                )
              })}
            </div>
          </section>
        )
      })}
    </div>
  )
}
