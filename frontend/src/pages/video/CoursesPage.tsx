import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Brain, ChevronDown, ChevronRight, ExternalLink, FolderKanban, Play, Sparkles, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { api, fmtTime } from '../../lib/api'

interface CourseBrief {
  id: number; title: string; domain: string; description: string | null; is_demo: boolean
  video_count: number; chapter_count: number; segment_count: number; concept_count: number; question_count: number
  videos: { id: number; title: string; source_type: string; duration: number | null; youtube_id: string | null }[]
}
interface ChapterItem {
  id: number; chapter_code: string; order_index: number; title: string; section: string | null
  start_sec: number; start_label: string; is_teaching: boolean; analysis_status: string; question_status: string; jump_url: string | null
}
interface CourseDetail {
  id: number; title: string
  videos: { id: number; title: string; duration: number | null; chapters: ChapterItem[] }[]
}

export default function CoursesPage() {
  const qc = useQueryClient()
  const nav = useNavigate()
  const [expanded, setExpanded] = useState<number | null>(null)
  const [toast, setToast] = useState<string | null>(null)

  const list = useQuery({ queryKey: ['courses'], queryFn: () => api.get<{ courses: CourseBrief[] }>('/courses') })
  const detail = useQuery({
    queryKey: ['course-detail', expanded],
    queryFn: () => api.get<CourseDetail>(`/courses/${expanded}`),
    enabled: expanded !== null,
  })

  const seedMut = useMutation({
    mutationFn: () => api.post('/demo/seed'),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['courses'] }); setToast('已載入預設 48 章節電學課程！') },
  })
  const analyzeMut = useMutation({
    mutationFn: (chId: number) => api.post<{ concepts: unknown[] }>(`/chapters/${chId}/analyze`),
    onSuccess: (d) => { qc.invalidateQueries({ queryKey: ['course-detail', expanded] }); qc.invalidateQueries({ queryKey: ['courses'] }); setToast(`已萃取 ${d.concepts.length} 個核心概念`) },
  })
  const genQMut = useMutation({
    mutationFn: (chId: number) => api.post<{ count: number }>('/questions/generate', { chapter_id: chId, mode: 'standard' }),
    onSuccess: (d) => { qc.invalidateQueries({ queryKey: ['course-detail', expanded] }); qc.invalidateQueries({ queryKey: ['courses'] }); setToast(`已生成並驗證 ${d.count} 題`) },
  })
  const startJobMut = useMutation({
    mutationFn: (videoId: number) => api.post('/jobs/start', { video_id: videoId, whisper_mode: 'local', question_mode: 'standard', chapter_limit: 4 }),
    onSuccess: () => nav('/processing'),
  })
  const delMut = useMutation({
    mutationFn: (id: number) => api.del(`/courses/${id}`),
    onSuccess: () => { setExpanded(null); qc.invalidateQueries({ queryKey: ['courses'] }) },
  })

  const courses = list.data?.courses ?? []

  return (
    <div className="mx-auto max-w-6xl space-y-4 p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold">課程與章節管理</h1>
          <p className="text-sm text-ink-400">查看每部影片的章節結構、跳轉影片原始時間點（自動提前 5 秒），並逐章觸發 AI 概念分析與題目生成。</p>
        </div>
        <div className="flex gap-2">
          <button className="btn-ghost" onClick={() => seedMut.mutate()} disabled={seedMut.isPending}>
            <Sparkles size={15} />載入預設電學課程
          </button>
          <Link to="/import" className="btn-primary">匯入新課程</Link>
        </div>
      </div>

      {toast && <div className="card border-emerald-500/40 bg-emerald-500/10 text-sm text-emerald-300">{toast}</div>}

      {courses.length === 0 ? (
        <div className="card py-10 text-center">
          <FolderKanban className="mx-auto text-ink-500" size={32} />
          <div className="mt-2 font-semibold">尚無課程</div>
          <p className="mt-1 text-sm text-ink-400">點上方「載入預設電學課程」即可零成本體驗完整 48 章節課程，或前往匯入自己的影片／字幕。</p>
        </div>
      ) : (
        <div className="space-y-3">
          {courses.map((c) => {
            const open = expanded === c.id
            return (
              <div key={c.id} className="card space-y-3">
                <div className="flex flex-wrap items-center gap-3">
                  <button className="btn-ghost px-2" onClick={() => setExpanded(open ? null : c.id)}>
                    {open ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
                  </button>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold">{c.title}</span>
                      {c.is_demo && <span className="badge bg-brand-500/20 text-brand-300">預設課程</span>}
                    </div>
                    <div className="mt-0.5 text-xs text-ink-400">
                      {c.chapter_count} 章節 · {c.segment_count} 逐字稿段落 · {c.concept_count} 知識概念 · {c.question_count} 題庫題目
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {c.videos[0] && (
                      <button className="btn-ghost text-xs" onClick={() => startJobMut.mutate(c.videos[0].id)}>
                        <Play size={13} />背景流程處理
                      </button>
                    )}
                    <Link to="/quest" className="btn-ghost text-xs">前往闖關</Link>
                    <button className="btn-ghost px-2 text-rose-400" title="刪除課程" onClick={() => delMut.mutate(c.id)}>
                      <Trash2 size={14} />
                    </button>
                  </div>
                </div>

                {open && detail.data && (
                  <div className="space-y-2 border-t border-ink-800 pt-3">
                    {detail.data.videos.map((v) => (
                      <div key={v.id} className="space-y-2">
                        <div className="flex items-center justify-between text-xs text-ink-400">
                          <span>影片：{v.title}（總長 {fmtTime(v.duration)}）</span>
                          <Link to="/transcripts" className="text-brand-400 hover:underline">檢視逐字稿 →</Link>
                        </div>
                        <div className="max-h-96 space-y-1.5 overflow-y-auto pr-1">
                          {v.chapters.map((ch) => (
                            <div key={ch.id} className="flex flex-wrap items-center gap-2 rounded-lg border border-ink-800 bg-ink-950/60 px-3 py-2 text-sm">
                              <span className="font-mono text-xs text-brand-400">{ch.chapter_code}</span>
                              {ch.section && <span className="badge bg-ink-800 text-ink-300">{ch.section}</span>}
                              <span className="flex-1 font-medium">{ch.title}</span>
                              <span className="font-mono text-xs text-ink-500">{ch.start_label}</span>
                              {ch.jump_url && (
                                <a href={ch.jump_url} target="_blank" rel="noreferrer" className="btn-ghost px-2 py-1 text-xs" title="影片起點前 5 秒">
                                  <ExternalLink size={12} />章節起點
                                </a>
                              )}
                              {ch.is_teaching && (
                                <>
                                  <button className="btn-ghost px-2 py-1 text-xs" onClick={() => analyzeMut.mutate(ch.id)} disabled={analyzeMut.isPending}>
                                    {ch.analysis_status === 'DONE' ? '已分析' : '分析概念'}
                                  </button>
                                  <button className="btn-ghost px-2 py-1 text-xs" onClick={() => genQMut.mutate(ch.id)} disabled={genQMut.isPending}>
                                    <Brain size={12} />{ch.question_status === 'DONE' ? '再出題' : '生成題目'}
                                  </button>
                                </>
                              )}
                            </div>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
