import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { BookOpen, Crown, ExternalLink, Sparkles, Star, Trophy } from 'lucide-react'
import { Link } from 'react-router'
import { api } from '../../lib/api'

interface QuestNode {
  chapter_id: number; chapter_code: string; order_index: number; title: string; section: string
  start_label: string; jump_url: string | null; question_count: number; solved_count: number
  stars: number; is_boss: boolean; material_doc_id: number | null; material_section_code: string | null
}
interface QuestResp {
  course: { id: number; title: string } | null
  summary: { total: number; completed: number; xp: number; level: number; streak_days: number }
  sections: { name: string; nodes: QuestNode[] }[]
}

export default function QuestPage() {
  const qc = useQueryClient()
  const q = useQuery({ queryKey: ['quest-map'], queryFn: () => api.get<QuestResp>('/quest/map') })
  const genMut = useMutation({
    mutationFn: (chId: number) => api.post('/questions/generate', { chapter_id: chId, mode: 'quick' }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['quest-map'] }),
  })
  const seedMut = useMutation({
    mutationFn: () => api.post('/demo/seed'),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['quest-map'] }),
  })

  const data = q.data

  return (
    <div className="mx-auto max-w-6xl space-y-4 p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold">48 章節電學闖關地圖</h1>
          <p className="text-sm text-ink-400">按電路學 → 電子學 → 電磁學循序破關，每 8 章設有 Boss 挑戰，並串聯本機教材與影片時間點。</p>
        </div>
        {data && (
          <div className="flex items-center gap-3 rounded-xl border border-ink-800 bg-ink-900 px-3 py-2 text-xs">
            <span className="flex items-center gap-1 font-semibold text-brand-300"><Trophy size={14} />Lv.{data.summary.level}</span>
            <span>{data.summary.xp} XP</span>
            <span>完成 {data.summary.completed} / {data.summary.total} 章</span>
          </div>
        )}
      </div>

      {!data?.course ? (
        <div className="card py-10 text-center space-y-3">
          <Trophy className="mx-auto text-brand-400" size={34} />
          <div className="font-semibold">尚未建立闖關課程</div>
          <p className="text-sm text-ink-400">一鍵建立預設 48 章節電學課程，即可展開完整電學冒險！</p>
          <button className="btn-primary" onClick={() => seedMut.mutate()} disabled={seedMut.isPending}>
            <Sparkles size={15} />建立 48 章節闖關地圖
          </button>
        </div>
      ) : (
        <div className="space-y-5">
          {data.sections.map((sec) => (
            <div key={sec.name} className="space-y-2.5">
              <div className="flex items-center gap-2">
                <span className="badge bg-brand-500/20 text-brand-300 text-xs">{sec.name}</span>
                <span className="text-xs text-ink-400">{sec.nodes.length} 個章節關卡</span>
              </div>
              <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                {sec.nodes.map((n) => (
                  <div key={n.chapter_id} className={`card space-y-2 ${n.is_boss ? 'border-amber-500/40 bg-amber-500/5' : ''}`}>
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-xs text-brand-400">#{n.order_index} · {n.chapter_code}</span>
                      <div className="flex items-center gap-0.5 text-amber-400">
                        {n.is_boss && <Crown size={14} className="mr-1 text-amber-300" />}
                        {[1, 2, 3].map((s) => <Star key={s} size={12} fill={s <= n.stars ? 'currentColor' : 'none'} className={s <= n.stars ? '' : 'text-ink-700'} />)}
                      </div>
                    </div>
                    <div className="font-semibold text-sm">{n.title}</div>
                    <div className="text-xs text-ink-400">
                      題目進度：{n.solved_count} / {n.question_count} 題 · 起點 {n.start_label}
                    </div>
                    <div className="flex flex-wrap gap-1.5 pt-1">
                      {n.question_count > 0 ? (
                        <Link to={`/questions?chapter_id=${n.chapter_id}`} className="btn-primary px-2.5 py-1 text-xs">挑戰本章</Link>
                      ) : (
                        <button className="btn-ghost px-2.5 py-1 text-xs" onClick={() => genMut.mutate(n.chapter_id)} disabled={genMut.isPending}>
                          生成本章題目
                        </button>
                      )}
                      {n.material_doc_id && n.material_section_code && (
                        <Link to={`/materials/${n.material_doc_id}/chapters/${n.material_section_code}/games`} className="btn-ghost px-2 py-1 text-xs">
                          <BookOpen size={12} />講義互動
                        </Link>
                      )}
                      {n.jump_url && (
                        <a href={n.jump_url} target="_blank" rel="noreferrer" className="btn-ghost px-2 py-1 text-xs">
                          <ExternalLink size={12} />影片
                        </a>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
