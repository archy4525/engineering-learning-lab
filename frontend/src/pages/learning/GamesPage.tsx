import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { CheckCircle2, Gamepad2, RotateCcw, Sparkles, Trophy } from 'lucide-react'
import { useMemo, useState } from 'react'
import { api } from '../../lib/api'

interface GameTaskItem {
  id: number; task_code: string; template_key: string; title: string; difficulty: number; xp_reward: number
  payload: Record<string, unknown>
}
interface CatalogResp {
  templates: { key: string; name_zh: string; category: string; description: string }[]
  tasks: GameTaskItem[]
}

export default function GamesPage() {
  const qc = useQueryClient()
  const cat = useQuery({ queryKey: ['games-catalog'], queryFn: () => api.get<CatalogResp>('/games/catalog') })
  const [activeId, setActiveId] = useState<number | null>(null)
  const [banner, setBanner] = useState<string | null>(null)

  const seedMut = useMutation({
    mutationFn: () => api.post('/demo/seed'),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['games-catalog'] }),
  })
  const saveMut = useMutation({
    mutationFn: (body: { task_id: number; score: number; max_score: number; passed: boolean }) =>
      api.post<{ xp_earned: number; total_xp: number }>('/games/sessions', body),
    onSuccess: (d) => {
      qc.invalidateQueries({ queryKey: ['progress'] })
      setBanner(d.xp_earned > 0 ? `通關成功！獲得 +${d.xp_earned} XP（累計 ${d.total_xp} XP）` : '通關成功！（已完成過的關卡不重複刷分）')
    },
  })

  const tasks = cat.data?.tasks ?? []
  const active = tasks.find((t) => t.id === activeId) ?? tasks[0] ?? null

  return (
    <div className="mx-auto max-w-5xl space-y-4 p-4">
      <div>
        <h1 className="text-xl font-bold">電學互動小遊戲（模板驅動引擎）</h1>
        <p className="text-sm text-ink-400">所有小遊戲均由結構化 JSON 與前端安全模板引擎驅動，絕不執行外部或 AI 程式碼。</p>
      </div>

      {banner && <div className="card border-emerald-500/40 bg-emerald-500/10 text-sm text-emerald-300 flex items-center gap-2"><Trophy size={16} />{banner}</div>}

      {tasks.length === 0 ? (
        <div className="card py-10 text-center space-y-3">
          <Gamepad2 className="mx-auto text-brand-400" size={32} />
          <div className="font-semibold">尚未載入小遊戲關卡</div>
          <button className="btn-primary" onClick={() => seedMut.mutate()} disabled={seedMut.isPending}>
            <Sparkles size={15} />載入內建電學小遊戲
          </button>
        </div>
      ) : (
        <div className="grid gap-4 lg:grid-cols-12">
          <div className="space-y-2 lg:col-span-4">
            {tasks.map((t) => (
              <button
                key={t.id}
                onClick={() => { setActiveId(t.id); setBanner(null) }}
                className={`card w-full text-left transition ${active?.id === t.id ? 'border-brand-500 bg-brand-500/10' : 'hover:border-ink-600'}`}
              >
                <div className="flex items-center justify-between text-xs text-ink-400">
                  <span className="font-mono text-brand-400">{t.task_code}</span>
                  <span>+{t.xp_reward} XP</span>
                </div>
                <div className="mt-1 font-semibold text-sm">{t.title}</div>
                <div className="text-xs text-ink-400">難度 {'★'.repeat(t.difficulty)}</div>
              </button>
            ))}
          </div>

          <div className="card lg:col-span-8">
            {active?.template_key === 'term_match' && (
              <TermMatchRunner key={active.id} task={active} onFinish={(score, max) => saveMut.mutate({ task_id: active.id, score, max_score: max, passed: score === max })} />
            )}
            {active?.template_key === 'formula_puzzle' && (
              <FormulaPuzzleRunner key={active.id} task={active} onFinish={(score, max) => saveMut.mutate({ task_id: active.id, score, max_score: max, passed: score === max })} />
            )}
            {active?.template_key === 'numeric_sprint' && (
              <NumericSprintRunner key={active.id} task={active} onFinish={(score, max) => saveMut.mutate({ task_id: active.id, score, max_score: max, passed: score >= Math.ceil(max * 0.8) })} />
            )}
            {active?.template_key === 'scenario_lab' && (
              <ScenarioRunner key={active.id} task={active} onFinish={(score, max) => saveMut.mutate({ task_id: active.id, score, max_score: max, passed: score === max })} />
            )}
          </div>
        </div>
      )}
    </div>
  )
}

function TermMatchRunner({ task, onFinish }: { task: GameTaskItem; onFinish: (s: number, m: number) => void }) {
  const pairs = (task.payload.pairs as [string, string][]) ?? []
  const rightList = useMemo(() => [...pairs.map((p) => p[1])].sort(), [task.id])
  const [leftPick, setLeftPick] = useState<string | null>(null)
  const [matched, setMatched] = useState<Record<string, string>>({})
  const [wrongMsg, setWrongMsg] = useState<string | null>(null)

  const pickRight = (r: string) => {
    if (!leftPick) return
    const ok = pairs.some(([l, rr]) => l === leftPick && rr === r)
    if (ok) {
      const next = { ...matched, [leftPick]: r }
      setMatched(next)
      setLeftPick(null)
      setWrongMsg(null)
      if (Object.keys(next).length === pairs.length) onFinish(pairs.length, pairs.length)
    } else {
      setWrongMsg(`「${leftPick}」與「${r}」不是配對，再試一次！`)
    }
  }

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <div className="font-semibold">{task.title}（已配對 {Object.keys(matched).length}/{pairs.length}）</div>
        <button className="btn-ghost text-xs" onClick={() => { setMatched({}); setLeftPick(null); setWrongMsg(null) }}><RotateCcw size={13} />重玩</button>
      </div>
      <p className="text-xs text-ink-400">先點左邊術語，再點右邊對應的單位或定義。</p>
      {wrongMsg && <div className="text-xs text-rose-400">{wrongMsg}</div>}
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1.5">
          {pairs.map(([l]) => {
            const done = !!matched[l]
            return (
              <button key={l} disabled={done} onClick={() => setLeftPick(l)}
                className={`w-full rounded-lg border px-3 py-2 text-left text-sm ${done ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300' : leftPick === l ? 'border-brand-500 bg-brand-500/20' : 'border-ink-800 bg-ink-950'}`}>
                {l}
              </button>
            )
          })}
        </div>
        <div className="space-y-1.5">
          {rightList.map((r) => {
            const done = Object.values(matched).includes(r)
            return (
              <button key={r} disabled={done} onClick={() => pickRight(r)}
                className={`w-full rounded-lg border px-3 py-2 text-left text-sm ${done ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300' : 'border-ink-800 bg-ink-950 hover:border-brand-500'}`}>
                {r}
              </button>
            )
          })}
        </div>
      </div>
    </div>
  )
}

function FormulaPuzzleRunner({ task, onFinish }: { task: GameTaskItem; onFinish: (s: number, m: number) => void }) {
  const puzzles = (task.payload.puzzles as { prompt: string; answer: string[]; distractors: string[] }[]) ?? []
  const [idx, setIdx] = useState(0)
  const [picked, setPicked] = useState<string[]>([])
  const [score, setScore] = useState(0)
  const [msg, setMsg] = useState<string | null>(null)
  const cur = puzzles[idx]
  const pool = useMemo(() => (cur ? [...cur.answer, ...cur.distractors].sort() : []), [idx, task.id])

  if (!cur) return <div className="text-sm text-emerald-300 flex items-center gap-2"><CheckCircle2 size={18} />全部公式拼圖完成！得分 {score}/{puzzles.length}</div>

  const check = () => {
    const ok = picked.join(' ') === cur.answer.join(' ')
    if (ok) {
      const ns = score + 1
      setScore(ns)
      setMsg('正確！')
      if (idx + 1 >= puzzles.length) onFinish(ns, puzzles.length)
      setIdx(idx + 1)
      setPicked([])
    } else {
      setMsg(`順序不對，請清除重排（目標長度 ${cur.answer.length} 塊）`)
    }
  }

  return (
    <div className="space-y-3">
      <div className="text-xs text-ink-400">第 {idx + 1} / {puzzles.length} 題</div>
      <div className="font-semibold">{cur.prompt}</div>
      <div className="min-h-12 rounded-lg border border-dashed border-brand-500/50 bg-ink-950 p-3 flex flex-wrap gap-2">
        {picked.length === 0 ? <span className="text-xs text-ink-500">點選下方符號依序組合公式…</span> : picked.map((t, i) => (
          <button key={i} onClick={() => setPicked(picked.filter((_, k) => k !== i))} className="rounded bg-brand-500/20 px-2.5 py-1 font-mono text-sm text-brand-200">{t}</button>
        ))}
      </div>
      <div className="flex flex-wrap gap-2">
        {pool.map((t, i) => (
          <button key={i} onClick={() => setPicked([...picked, t])} className="rounded-lg border border-ink-700 bg-ink-900 px-3 py-1.5 font-mono text-sm hover:border-brand-500">{t}</button>
        ))}
      </div>
      {msg && <div className="text-xs text-amber-300">{msg}</div>}
      <div className="flex gap-2">
        <button className="btn-primary text-xs" onClick={check}>檢查公式</button>
        <button className="btn-ghost text-xs" onClick={() => setPicked([])}>清除</button>
      </div>
    </div>
  )
}

function NumericSprintRunner({ task, onFinish }: { task: GameTaskItem; onFinish: (s: number, m: number) => void }) {
  const items = (task.payload.items as { prompt: string; answer: number; tol: number; unit: string }[]) ?? []
  const [vals, setVals] = useState<Record<number, string>>({})
  const [checked, setChecked] = useState<Record<number, boolean>>({})

  const submitAll = () => {
    const res: Record<number, boolean> = {}
    let ok = 0
    items.forEach((it, i) => {
      const n = Number(vals[i])
      const hit = Number.isFinite(n) && Math.abs(n - it.answer) <= it.tol
      res[i] = hit
      if (hit) ok++
    })
    setChecked(res)
    onFinish(ok, items.length)
  }

  return (
    <div className="space-y-3">
      <div className="font-semibold">{task.title}</div>
      {items.map((it, i) => (
        <div key={i} className="flex flex-wrap items-center gap-2 rounded-lg border border-ink-800 bg-ink-950/60 p-2.5 text-sm">
          <span className="flex-1">{i + 1}. {it.prompt}</span>
          <input className="w-28 rounded border border-ink-700 bg-ink-900 px-2 py-1 font-mono text-sm" value={vals[i] ?? ''} onChange={(e) => setVals({ ...vals, [i]: e.target.value })} placeholder="數值" />
          <span className="w-8 text-xs text-ink-400">{it.unit}</span>
          {checked[i] !== undefined && (
            <span className={`text-xs font-semibold ${checked[i] ? 'text-emerald-400' : 'text-rose-400'}`}>
              {checked[i] ? '正確' : `正解 ${it.answer}`}
            </span>
          )}
        </div>
      ))}
      <button className="btn-primary text-sm" onClick={submitAll}>提交全部數值</button>
    </div>
  )
}

function ScenarioRunner({ task, onFinish }: { task: GameTaskItem; onFinish: (s: number, m: number) => void }) {
  const cases = (task.payload.cases as { situation: string; options: string[]; answer: number; explain: string }[]) ?? []
  const [picks, setPicks] = useState<Record<number, number>>({})
  const [done, setDone] = useState(false)

  const submit = () => {
    let ok = 0
    cases.forEach((c, i) => { if (picks[i] === c.answer) ok++ })
    setDone(true)
    onFinish(ok, cases.length)
  }

  return (
    <div className="space-y-3">
      <div className="font-semibold">{task.title}</div>
      {cases.map((c, i) => (
        <div key={i} className="rounded-lg border border-ink-800 bg-ink-950/60 p-3 space-y-2">
          <div className="text-sm font-medium">{i + 1}. {c.situation}</div>
          <div className="grid gap-1.5 sm:grid-cols-2">
            {c.options.map((op, oi) => (
              <button key={oi} onClick={() => setPicks({ ...picks, [i]: oi })}
                className={`rounded border px-2.5 py-1.5 text-left text-xs ${picks[i] === oi ? 'border-brand-500 bg-brand-500/20 text-brand-200' : 'border-ink-800 bg-ink-900'}`}>
                {op}
              </button>
            ))}
          </div>
          {done && <div className={`text-xs ${picks[i] === c.answer ? 'text-emerald-300' : 'text-amber-300'}`}>解析：{c.explain}</div>}
        </div>
      ))}
      <button className="btn-primary text-sm" onClick={submit}>送出判斷</button>
    </div>
  )
}
