import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { CheckCircle2, NotebookPen } from 'lucide-react'
import { useState } from 'react'
import { api } from '../../lib/api'

interface MistakeItem {
  schedule_id: number; question_id: number; wrong_count: number; correct_streak: number; interval_days: number
  question: {
    id: number; question_code: string; question_type: string; question: string
    options: { label: string; text: string }[]; correct_answer: string; explanation: string
  }
}

export default function MistakesPage() {
  const qc = useQueryClient()
  const [ans, setAns] = useState<Record<number, string>>({})
  const [fb, setFb] = useState<Record<number, { ok: boolean; text: string }>>({})

  const list = useQuery({ queryKey: ['mistakes'], queryFn: () => api.get<{ total: number; mistakes: MistakeItem[] }>('/mistakes') })
  const retryMut = useMutation({
    mutationFn: ({ qid, user_answer }: { qid: number; user_answer: string }) =>
      api.post<{ is_correct: boolean; explanation: string; next_review_days: number }>(`/review/${qid}/submit`, { user_answer, seconds_spent: 8 }),
    onSuccess: (d, v) => {
      setFb((p) => ({ ...p, [v.qid]: { ok: d.is_correct, text: d.is_correct ? `答對！下次複習排在 ${d.next_review_days} 天後。${d.explanation}` : `仍不正確：${d.explanation}` } }))
      qc.invalidateQueries({ queryKey: ['mistakes'] })
      qc.invalidateQueries({ queryKey: ['review-due'] })
    },
  })
  const resolveMut = useMutation({
    mutationFn: (qid: number) => api.post(`/mistakes/${qid}/resolve`),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['mistakes'] }),
  })

  const items = list.data?.mistakes ?? []

  return (
    <div className="mx-auto max-w-5xl space-y-4 p-4">
      <div>
        <h1 className="text-xl font-bold">錯題本</h1>
        <p className="text-sm text-ink-400">所有曾答錯的題目會自動收錄於此。連續答對 2 次後自動移出錯題本，也可手動標記已學會。</p>
      </div>

      {items.length === 0 ? (
        <div className="card py-10 text-center">
          <NotebookPen className="mx-auto text-emerald-400" size={32} />
          <div className="mt-2 font-semibold">目前沒有未解決的錯題！</div>
          <p className="mt-1 text-sm text-ink-400">繼續挑戰題庫或闖關地圖吧。</p>
        </div>
      ) : (
        <div className="space-y-3">
          {items.map((m) => {
            const q = m.question
            const val = ans[q.id] ?? ''
            return (
              <div key={m.schedule_id} className="card space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-brand-400">{q.question_code}</span>
                    <span className="badge bg-rose-500/15 text-rose-300">答錯 {m.wrong_count} 次</span>
                    <span className="badge bg-ink-800 text-ink-300">連對 {m.correct_streak}/2</span>
                  </div>
                  <button className="btn-ghost px-2 py-1 text-xs" onClick={() => resolveMut.mutate(q.id)}>
                    <CheckCircle2 size={13} />標記已學會
                  </button>
                </div>
                <div className="text-sm font-medium">{q.question}</div>
                {q.options.length > 0 ? (
                  <div className="grid gap-1.5 sm:grid-cols-2">
                    {q.options.map((o) => (
                      <button key={o.label} onClick={() => setAns((p) => ({ ...p, [q.id]: o.label }))}
                        className={`rounded-lg border px-3 py-1.5 text-left text-xs ${val === o.label ? 'border-brand-500 bg-brand-500/15' : 'border-ink-800 bg-ink-950'}`}>
                        <span className="mr-1.5 font-mono font-bold text-brand-400">{o.label}.</span>{o.text.replace(/^[A-F]\.\s*/, '')}
                      </button>
                    ))}
                  </div>
                ) : (
                  <input className="w-full max-w-sm rounded-lg border border-ink-700 bg-ink-950 px-3 py-1.5 text-sm" value={val} onChange={(e) => setAns((p) => ({ ...p, [q.id]: e.target.value }))} placeholder="重新作答…" />
                )}
                <button className="btn-primary text-xs" disabled={!val.trim() || retryMut.isPending} onClick={() => retryMut.mutate({ qid: q.id, user_answer: val })}>
                  重做檢查
                </button>
                {fb[q.id] && (
                  <div className={`rounded-lg border p-2.5 text-xs ${fb[q.id].ok ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-200' : 'border-rose-500/40 bg-rose-500/10 text-rose-200'}`}>
                    {fb[q.id].text}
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
