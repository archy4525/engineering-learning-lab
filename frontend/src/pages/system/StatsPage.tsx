import { useQuery } from '@tanstack/react-query'
import { Award, Compass, Flame, Trophy } from 'lucide-react'
import { Bar, BarChart, CartesianGrid, PolarAngleAxis, PolarGrid, PolarRadiusAxis, Radar, RadarChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { api } from '../../lib/api'

interface StatsResp {
  user: { name: string; xp: number; level: number; next_level_xp: number; streak_days: number; total_study_minutes: number }
  overview: { total_attempts: number; total_correct: number; accuracy: number; mistakes_count: number; due_reviews: number; game_passes: number; courses_count: number; concepts_count: number; questions_count: number }
  by_type: { type: string; attempts: number; correct: number; accuracy: number }[]
  mastery: { concept_id: number; title: string; mastery: number; attempts: number; status: string }[]
  achievements: { key: string; name_zh: string; description: string; unlocked: boolean }[]
}

interface SkillsResp {
  axes: { key: string; label: string; score: number }[]
  average: number
}

export default function StatsPage() {
  const q = useQuery({ queryKey: ['stats'], queryFn: () => api.get<StatsResp>('/stats') })
  const skills = useQuery({ queryKey: ['eng-skills'], queryFn: () => api.get<SkillsResp>('/engineering/skills') })
  const d = q.data

  return (
    <div className="mx-auto max-w-6xl space-y-4 p-4">
      <div>
        <h1 className="text-xl font-bold">學習統計與成就徽章</h1>
        <p className="text-sm text-ink-400">追蹤各題型正確率、概念掌握度、連續學習天數與已解鎖成就。</p>
      </div>

      {d && (
        <>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div className="card"><div className="label flex items-center gap-1"><Trophy size={12} />等級與經驗</div><div className="text-2xl font-bold">Lv.{d.user.level}</div><div className="text-xs text-ink-400">{d.user.xp} / {d.user.next_level_xp} XP</div></div>
            <div className="card"><div className="label">總正確率</div><div className="text-2xl font-bold text-emerald-400">{d.overview.accuracy}%</div><div className="text-xs text-ink-400">{d.overview.total_correct} / {d.overview.total_attempts} 次作答</div></div>
            <div className="card"><div className="label flex items-center gap-1"><Flame size={12} />連續學習</div><div className="text-2xl font-bold">{d.user.streak_days} 天</div><div className="text-xs text-ink-400">累計 {d.user.total_study_minutes} 分鐘</div></div>
            <div className="card"><div className="label">待複習／錯題</div><div className="text-2xl font-bold">{d.overview.due_reviews} / {d.overview.mistakes_count}</div><div className="text-xs text-ink-400">小遊戲通關 {d.overview.game_passes} 次</div></div>
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            <div className="card space-y-2">
              <div className="font-semibold text-sm">各題型正確率（%）</div>
              {d.by_type.length === 0 ? (
                <div className="py-10 text-center text-xs text-ink-400">尚無作答紀錄，前往「題庫」練習後即顯示圖表。</div>
              ) : (
                <div className="h-56 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={d.by_type}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                      <XAxis dataKey="type" stroke="#94a3b8" fontSize={11} />
                      <YAxis stroke="#94a3b8" domain={[0, 100]} />
                      <Tooltip contentStyle={{ background: '#0f172a', border: '1px solid #334155' }} />
                      <Bar dataKey="accuracy" name="正確率 %" fill="#38bdf8" radius={[4, 4, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}
            </div>

            <div className="card space-y-2.5">
              <div className="font-semibold text-sm">概念掌握進度</div>
              {d.mastery.length === 0 ? (
                <div className="py-10 text-center text-xs text-ink-400">作答與知識概念綁定的題目後會自動累積掌握度。</div>
              ) : (
                <div className="space-y-2">
                  {d.mastery.map((m) => (
                    <div key={m.concept_id} className="space-y-1">
                      <div className="flex justify-between text-xs"><span>{m.title}</span><span className="font-mono text-brand-300">{m.mastery}%</span></div>
                      <div className="h-2 overflow-hidden rounded bg-ink-800"><div className="h-full bg-emerald-500" style={{ width: `${m.mastery}%` }} /></div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          <div className="card space-y-2">
            <div className="flex items-center justify-between">
              <div className="font-semibold text-sm flex items-center gap-1.5"><Compass size={16} className="text-brand-400" />10 維工程實作能力雷達圖</div>
              <span className="text-xs text-ink-400">平均能力指標：{skills.data?.average ?? 0} / 100</span>
            </div>
            {skills.data && (
              <div className="grid gap-4 lg:grid-cols-2 items-center">
                <div className="h-72 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <RadarChart data={skills.data.axes}>
                      <PolarGrid stroke="#334155" />
                      <PolarAngleAxis dataKey="label" tick={{ fill: '#94a3b8', fontSize: 11 }} />
                      <PolarRadiusAxis angle={30} domain={[0, 100]} tick={{ fill: '#64748b', fontSize: 10 }} />
                      <Radar name="工程能力" dataKey="score" stroke="#2dd4bf" fill="#14b8a6" fillOpacity={0.35} />
                      <Tooltip contentStyle={{ background: '#0f172a', border: '1px solid #334155' }} />
                    </RadarChart>
                  </ResponsiveContainer>
                </div>
                <div className="grid grid-cols-2 gap-2 text-xs">
                  {skills.data.axes.map((ax) => (
                    <div key={ax.key} className="rounded-lg border border-ink-800 bg-ink-950/60 p-2">
                      <div className="flex justify-between"><span>{ax.label}</span><span className="font-mono text-brand-300">{ax.score}</span></div>
                      <div className="mt-1 h-1.5 overflow-hidden rounded bg-ink-800"><div className="h-full bg-brand-400" style={{ width: `${ax.score}%` }} /></div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          <div className="card space-y-3">
            <div className="font-semibold text-sm flex items-center gap-1.5"><Award size={16} className="text-amber-400" />成就徽章</div>
            <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
              {d.achievements.map((a) => (
                <div key={a.key} className={`rounded-lg border p-3 ${a.unlocked ? 'border-amber-500/40 bg-amber-500/10' : 'border-ink-800 bg-ink-950/50 opacity-60'}`}>
                  <div className="flex items-center justify-between text-sm font-semibold">
                    <span>{a.name_zh}</span>
                    <span className="text-xs">{a.unlocked ? '已解鎖' : '未解鎖'}</span>
                  </div>
                  <div className="mt-0.5 text-xs text-ink-400">{a.description}</div>
                </div>
              ))}
            </div>
          </div>
        </>
      )}
    </div>
  )
}
