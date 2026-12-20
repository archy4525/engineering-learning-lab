import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Calendar, CheckCircle2, Repeat } from 'lucide-react'
import { useState } from 'react'
import { api } from '../../lib/api'

interface ReviewItem {
  schedule_id: number; question_id: number; stage: number; interval_days: number; due_at: string | null; is_due: boolean
  question: {
    id: number; question_code: string; question_type: string; question: string
    options: { label: string; text: string }[]; explanation: string
  }
}
interface ReviewResp { intervals: number[]; due_count: number; due: ReviewItem[]; upcoming: ReviewItem[] }

export default function ReviewPage() {
  const qc = useQueryClient()
  const [ans, setAns] = useState<Record<number, string>>({})
  const [msg, setMsg] = useState<string | null>(null)

  const q = useQuery({ queryKey: ['review-due'], queryFn: () => api.get<ReviewResp>('/review/due') })
  const submitMut = useMutation({
    mutationFn: ({ qid, user_answer }: { qid: number; user_answer: string }) =>
      api.post<{ is_correct: boolean; next_review_days: number; explanation: string }>(`/review/${qid}/submit`, { user_answer, seconds_spent: 8 }),
    onSuccess: (d) => {
      setMsg(d.is_correct ? `複習答對！下次排程推進至 ${d.next_review_days} 天後。` : `答錯已重置為 1 天後複習。解析：${d.explanation}`)
      qc.invalidateQueries({ queryKey: ['review-due'] })
      qc.invalidateQueries({ queryKey: ['mistakes'] })
    },
  })

  const data = q.data
  const due = data?.due ?? []
  const upcoming = data?.upcoming ?? []

  return (
    <div className="mx-auto max-w-5xl space-y-4 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-xl font-bold">間隔複習（Spaced Repetition）</h1>
          <p className="text-sm text-ink-400">依艾賓浩斯遺忘曲線排程：<span className="font-mono text-brand-300">{(data?.intervals ?? [1, 3, 7, 14, 30]).join(' / ')} 天</span>。</p>
        </div>
        <span className="badge bg-brand-500/20 text-brand-300">今日待複習：{due.length} 題</span>
      </div>

      {msg && <div className="card border-brand-500/40 bg-brand-500/10 text-sm text-brand-200">{msg}</div>}

      <div className="space-y-3">
        <div className="label flex items-center gap-1.5"><Repeat size={13} />今日到期複習</div>
        {due.length === 0 ? (
          <div className="card py-8 text-center">
            <CheckCircle2 className="mx-auto text-emerald-400" size={28} />
            <div className="mt-2 font-semibold text-sm">今日到期的複習已全部完成！</div>
          </div>
        ) : (
          due.map((r) => {
            const val = ans[r.question_id] ?? ''
            return (
              <div key={r.schedule_id} className="card space-y-2.5">
                <div className="flex items-center justify-between text-xs text-ink-400">
                  <span className="font-mono text-brand-400">{r.question.question_code}</span>
                  <span>階段 {r.stage + 1}/5 · 間隔 {r.interval_days} 天</span>
                </div>
                <div className="text-sm font-medium">{r.question.question}</div>
                {r.question.options.length > 0 ? (
                  <div className="grid gap-1.5 sm:grid-cols-2">
                    {r.question.options.map((o) => (
                      <button key={o.label} onClick={() => setAns((p) => ({ ...p, [r.question_id]: o.label }))}
                        className={`rounded-lg border px-3 py-1.5 text-left text-xs ${val === o.label ? 'border-brand-500 bg-brand-500/15' : 'border-ink-800 bg-ink-950'}`}>
                        <span className="mr-1.5 font-mono font-bold text-brand-400">{o.label}.</span>{o.text.replace(/^[A-F]\.\s*/, '')}
                      </button>
                    ))}
                  </div>
                ) : (
                  <input className="w-full max-w-sm rounded-lg border border-ink-700 bg-ink-950 px-3 py-1.5 text-sm" value={val} onChange={(e) => setAns((p) => ({ ...p, [r.question_id]: e.target.value }))} placeholder="輸入答案…" />
                )}
                <button className="btn-primary text-xs" disabled={!val.trim() || submitMut.isPending} onClick={() => submitMut.mutate({ qid: r.question_id, user_answer: val })}>
                  送出複習結果
                </button>
              </div>
            )
          })
        )}
      </div>

      {upcoming.length > 0 && (
        <div className="space-y-2">
          <div className="label flex items-center gap-1.5"><Calendar size={13} />未來排程（{upcoming.length} 題）</div>
          <div className="grid gap-2 sm:grid-cols-2">
            {upcoming.map((u) => (
              <div key={u.schedule_id} className="card flex items-center justify-between gap-2 text-xs">
                <div className="min-w-0 flex-1 truncate">
                  <span className="mr-2 font-mono text-brand-400">{u.question.question_code}</span>
                  <span>{u.question.question}</span>
                </div>
                <span className="badge shrink-0 bg-ink-800">{u.interval_days} 天間隔</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}
