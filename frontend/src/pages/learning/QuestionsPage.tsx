import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { CheckCircle2, ExternalLink, Flag, HelpCircle, Search, ShieldCheck, Star, XCircle } from 'lucide-react'
import { useState } from 'react'
import { useSearchParams } from 'react-router'
import KaTeXMath from '../../components/KaTeXMath'
import { api } from '../../lib/api'

const TYPE_LABEL: Record<string, string> = {
  single_choice: '單選題',
  multiple_choice: '複選題',
  true_false: '是非題',
  fill_blank: '填空題',
  calculation: '計算題',
  numeric_input: '數值輸入',
  matching: '配對題',
  ordering: '排序題',
  formula_assembly: '公式拼組',
  scenario_judgment: '情境判斷',
  error_spotting: '找錯題',
  short_answer: '簡答題',
  concept_compare: '概念比較',
  circuit_analysis: '電路分析',
}

interface QuestionItem {
  id: number; question_code: string; chapter_id: number | null; chapter_code: string | null; chapter_title: string | null
  question_type: string; difficulty: number; question: string
  options: { label: string; text: string }[]; correct_answer: string; explanation: string; formula: string | null
  calculation_steps: string[]; hint_1: string | null; hint_2: string | null
  validation_status: string; is_favorite: boolean; user_flagged: boolean; jump_url: string | null
}
interface AttemptRes {
  is_correct: boolean; correct_answer: string; explanation: string; xp_earned: number; next_review_days: number; in_mistake_book: boolean
}

export default function QuestionsPage() {
  const qc = useQueryClient()
  const [sp] = useSearchParams()
  const chapterFilter = sp.get('chapter_id') || ''

  const [qType, setQType] = useState('')
  const [favOnly, setFavOnly] = useState(false)
  const [search, setSearch] = useState('')
  const [answers, setAnswers] = useState<Record<number, string>>({})
  const [hints, setHints] = useState<Record<number, number>>({})
  const [results, setResults] = useState<Record<number, AttemptRes>>({})

  const params = new URLSearchParams()
  if (chapterFilter) params.set('chapter_id', chapterFilter)
  if (qType) params.set('question_type', qType)
  if (favOnly) params.set('favorite_only', 'true')
  if (search) params.set('search', search)

  const list = useQuery({
    queryKey: ['questions', params.toString()],
    queryFn: () => api.get<{ total: number; question_types: string[]; questions: QuestionItem[] }>(`/questions?${params.toString()}`),
  })

  const attemptMut = useMutation({
    mutationFn: ({ id, ans, usedHint }: { id: number; ans: string; usedHint: boolean }) =>
      api.post<AttemptRes>(`/questions/${id}/attempt`, { user_answer: ans, seconds_spent: 10, used_hint: usedHint }),
    onSuccess: (res, vars) => {
      setResults((prev) => ({ ...prev, [vars.id]: res }))
      qc.invalidateQueries({ queryKey: ['progress'] })
      qc.invalidateQueries({ queryKey: ['stats'] })
    },
  })
  const favMut = useMutation({
    mutationFn: (id: number) => api.post(`/questions/${id}/favorite`),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['questions'] }),
  })
  const flagMut = useMutation({
    mutationFn: (id: number) => api.post(`/questions/${id}/flag`, { reason: '使用者回報需複核' }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['questions'] }),
  })

  const questions = list.data?.questions ?? []

  const toggleMulti = (qid: number, label: string) => {
    const cur = (answers[qid] || '').split(',').map((s) => s.trim()).filter(Boolean)
    const next = cur.includes(label) ? cur.filter((x) => x !== label) : [...cur, label].sort()
    setAnswers((p) => ({ ...p, [qid]: next.join(',') }))
  }

  return (
    <div className="mx-auto max-w-5xl space-y-4 p-4">
      <div>
        <h1 className="text-xl font-bold">互動題庫（支援 14 種題型與公式驗算）</h1>
        <p className="text-sm text-ink-400">答錯會自動加入「錯題本」並排入 1/3/7/14/30 天間隔複習；每題提供兩段提示與 SymPy 數學驗證狀態。</p>
      </div>

      <div className="card flex flex-wrap items-center gap-2">
        <div className="relative min-w-48 flex-1">
          <Search size={14} className="absolute left-3 top-2.5 text-ink-500" />
          <input className="w-full rounded-lg border border-ink-700 bg-ink-950 py-1.5 pl-8 pr-3 text-sm" placeholder="搜尋題幹或解析…" value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
        <select className="rounded-lg border border-ink-700 bg-ink-950 px-2.5 py-1.5 text-sm" value={qType} onChange={(e) => setQType(e.target.value)}>
          <option value="">全部 14 種題型</option>
          {(list.data?.question_types ?? Object.keys(TYPE_LABEL)).map((t) => (
            <option key={t} value={t}>{TYPE_LABEL[t] ?? t}</option>
          ))}
        </select>
        <button className={favOnly ? 'btn-primary text-xs' : 'btn-ghost text-xs'} onClick={() => setFavOnly(!favOnly)}>
          <Star size={13} />只看收藏
        </button>
        <span className="text-xs text-ink-400">共 {questions.length} 題</span>
      </div>

      {questions.length === 0 ? (
        <div className="card py-8 text-center text-sm text-ink-400">找不到符合條件的題目。可先到「匯入影片」一鍵載入預設電學課程。</div>
      ) : (
        <div className="space-y-3">
          {questions.map((q) => {
            const ans = answers[q.id] ?? ''
            const res = results[q.id]
            const hLv = hints[q.id] ?? 0
            const hasOpts = q.options.length > 0
            const isMulti = q.question_type === 'multiple_choice'
            return (
              <div key={q.id} className="card space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="font-mono text-brand-400">{q.question_code}</span>
                    <span className="badge bg-ink-800">{TYPE_LABEL[q.question_type] ?? q.question_type}</span>
                    <span className="text-amber-400">{'★'.repeat(q.difficulty)}</span>
                    {q.validation_status === 'VERIFIED' && (
                      <span className="badge bg-emerald-500/15 text-emerald-300 flex items-center gap-0.5"><ShieldCheck size={11} />已驗證</span>
                    )}
                    {q.chapter_code && <span className="text-ink-400">{q.chapter_code} {q.chapter_title}</span>}
                  </div>
                  <div className="flex items-center gap-1">
                    {q.jump_url && (
                      <a href={q.jump_url} target="_blank" rel="noreferrer" className="btn-ghost px-2 py-1 text-xs"><ExternalLink size={12} />回看</a>
                    )}
                    <button className={`btn-ghost px-2 py-1 ${q.is_favorite ? 'text-amber-400' : ''}`} onClick={() => favMut.mutate(q.id)} title="收藏">
                      <Star size={13} fill={q.is_favorite ? 'currentColor' : 'none'} />
                    </button>
                    <button className={`btn-ghost px-2 py-1 ${q.user_flagged ? 'text-rose-400' : ''}`} onClick={() => flagMut.mutate(q.id)} title="回報題目疑問">
                      <Flag size={13} />
                    </button>
                  </div>
                </div>

                <div className="text-sm font-medium leading-relaxed">{q.question}</div>

                {hasOpts ? (
                  <div className="grid gap-1.5 sm:grid-cols-2">
                    {q.options.map((o) => {
                      const picked = isMulti ? ans.split(',').includes(o.label) : ans === o.label
                      return (
                        <button
                          key={o.label}
                          onClick={() => isMulti ? toggleMulti(q.id, o.label) : setAnswers((p) => ({ ...p, [q.id]: o.label }))}
                          className={`rounded-lg border px-3 py-2 text-left text-sm transition ${picked ? 'border-brand-500 bg-brand-500/15 text-brand-200' : 'border-ink-800 bg-ink-950/60 hover:border-ink-600'}`}
                        >
                          <span className="mr-2 font-mono font-bold text-brand-400">{o.label}.</span>{o.text.replace(/^[A-F]\.\s*/, '')}
                        </button>
                      )
                    })}
                  </div>
                ) : q.question_type === 'true_false' ? (
                  <div className="flex gap-2">
                    {[{ v: 'True', t: '正確 (True)' }, { v: 'False', t: '錯誤 (False)' }].map((it) => (
                      <button
                        key={it.v}
                        onClick={() => setAnswers((p) => ({ ...p, [q.id]: it.v }))}
                        className={`rounded-lg border px-4 py-2 text-sm ${ans === it.v ? 'border-brand-500 bg-brand-500/15 text-brand-200' : 'border-ink-800 bg-ink-950/60'}`}
                      >{it.t}</button>
                    ))}
                  </div>
                ) : (
                  <input
                    className="w-full max-w-md rounded-lg border border-ink-700 bg-ink-950 px-3 py-2 text-sm"
                    placeholder="輸入答案（數值或文字）…"
                    value={ans}
                    onChange={(e) => setAnswers((p) => ({ ...p, [q.id]: e.target.value }))}
                  />
                )}

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    className="btn-primary text-xs"
                    disabled={!ans.trim() || attemptMut.isPending}
                    onClick={() => attemptMut.mutate({ id: q.id, ans, usedHint: hLv > 0 })}
                  >送出作答</button>
                  {(q.hint_1 || q.hint_2) && hLv < 2 && (
                    <button className="btn-ghost text-xs" onClick={() => setHints((p) => ({ ...p, [q.id]: Math.min(2, hLv + 1) }))}>
                      <HelpCircle size={13} />提示 {hLv + 1}
                    </button>
                  )}
                </div>

                {hLv >= 1 && q.hint_1 && <div className="rounded bg-ink-800/70 px-3 py-1.5 text-xs text-amber-200">提示 1：{q.hint_1}</div>}
                {hLv >= 2 && q.hint_2 && <div className="rounded bg-ink-800/70 px-3 py-1.5 text-xs text-amber-200">提示 2：{q.hint_2}</div>}

                {res && (
                  <div className={`rounded-lg border p-3 text-sm ${res.is_correct ? 'border-emerald-500/40 bg-emerald-500/10' : 'border-rose-500/40 bg-rose-500/10'}`}>
                    <div className="flex items-center gap-1.5 font-semibold">
                      {res.is_correct ? <CheckCircle2 size={16} className="text-emerald-400" /> : <XCircle size={16} className="text-rose-400" />}
                      {res.is_correct ? `答對了！${res.xp_earned ? ` +${res.xp_earned} XP` : ''}` : `答錯了（正確答案：${res.correct_answer}）`}
                      <span className="ml-auto text-xs font-normal text-ink-300">下次複習：{res.next_review_days} 天後</span>
                    </div>
                    <p className="mt-1.5 text-xs leading-relaxed text-ink-200">{res.explanation}</p>
                    {q.formula && <div className="mt-1.5"><KaTeXMath latex={q.formula} className="text-sm text-brand-300" /></div>}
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
