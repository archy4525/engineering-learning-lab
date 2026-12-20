import { useMutation, useQueryClient } from '@tanstack/react-query'
import { CheckCircle2, ChevronLeft, ChevronRight, Lightbulb, PlayCircle, RefreshCw, Star, XCircle } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { type CheckContext, describe, evaluateAll } from '../../circuit/checker'
import EditorShell from '../../circuit/EditorShell'
import Inspector from '../../circuit/Inspector'
import { LEVELS, levelById } from '../../circuit/levels'
import { useEditor } from '../../circuit/store'
import Formula from '../../components/Formula'
import { PRESET_VIDEO_ID, api, fmtTime, youtubeAt } from '../../lib/api'

export default function LevelPlay() {
  const { levelId = 'L01' } = useParams()
  const level = levelById(levelId)
  const nav = useNavigate()
  const s = useEditor()
  const qc = useQueryClient()
  const [hints, setHints] = useState(0)
  const [fails, setFails] = useState(0)
  const [step, setStep] = useState(0)
  const [picks, setPicks] = useState<string[]>([])
  const [answers, setAnswers] = useState<string[][]>([])
  const [answerText, setAnswerText] = useState('')
  const [stepMsg, setStepMsg] = useState<string | null>(null)
  const [result, setResult] = useState<null | { passed: boolean; messages: { ok: boolean; message: string }[] }>(null)
  const [usedSolution, setUsedSolution] = useState(false)
  const [done, setDone] = useState<null | { stars: number; xp: number }>(null)
  const started = useRef(Date.now())

  const reset = () => {
    if (!level) return
    s.load(level.initial)
    s.setPowered(level.initialPowered ?? true)
    s.setTool(level.tools[0])
    s.setMeter({ visible: !!level.meter, dial: 'OFF', redJack: null, blackJack: null, red: { key: null, x: 0, y: 0 }, black: { key: null, x: 0, y: 0 }, fuseMA: false, fuseA: false })
    if (level.allowInspector) {
      const editable = level.initial.components.find((c) => !c.locked?.edit)
      if (editable) s.select({ components: [editable.id] })
    }
    setHints(0); setFails(0); setStep(0); setPicks([]); setAnswers([]); setAnswerText(''); setStepMsg(null); setResult(null); setUsedSolution(false); setDone(null)
    started.current = Date.now()
    setTimeout(() => s.requestFit(), 0)
  }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(reset, [levelId])

  const identifyCond = level?.conditions.find((c) => c.type === 'identify_steps')
  const identifySteps = identifyCond?.type === 'identify_steps' ? identifyCond.steps : []
  const answerCond = level?.conditions.find((c) => c.type === 'answer_value')
  const parsedAnswer = answerText.trim() === '' ? null : Number(answerText)

  const ctx = (): CheckContext => ({
    circuit: s.circuit, powered: s.powered, meter: s.meter, faultMarks: s.faultMarks,
    selectedTerminals: s.selection.terminals, identifyAnswers: answers,
    answerValue: parsedAnswer !== null && Number.isFinite(parsedAnswer) ? parsedAnswer : null,
  })
  const live = useMemo(() => (level ? evaluateAll(level.conditions, ctx()) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [level, s.circuit, s.powered, s.meter, s.faultMarks, s.selection.terminals, answers, answerText])

  const record = useMutation({
    mutationFn: (body: object) => api.post<{ xp_earned: number }>('/game-sessions', body),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['progress'] }),
  })

  if (!level) return <div className="p-6">找不到關卡 <Link className="text-brand-300" to="/circuit-lab/levels">回到關卡列表</Link></div>

  const idx = LEVELS.findIndex((l) => l.id === level.id)
  const teach = s.mode === 'teach'

  const onIdentify = (id: string) => {
    if (step >= identifySteps.length) return
    const label = s.circuit.components.find((c) => c.id === id)?.label ?? id
    setPicks((p) => (p.includes(label) ? p.filter((x) => x !== label) : [...p, label]))
    setStepMsg(null)
  }
  const confirmStep = () => {
    const st = identifySteps[step]
    const good = st.answers.some((a) => a.length === picks.length && a.every((x) => picks.includes(x)))
    if (!good) { setFails((f) => f + 1); setStepMsg('還不對，再看一次符號的特徵。'); return }
    setAnswers((a) => { const n = [...a]; n[step] = picks; return n })
    setPicks([]); setStepMsg('正確！'); setStep(step + 1)
  }

  const check = () => {
    const r = evaluateAll(level.conditions, ctx())
    setResult({ passed: r.passed, messages: r.results.map((x) => ({ ok: x.ok, message: `${describe(x.condition)}：${x.message}` })) })
    if (!r.passed) { setFails((f) => f + 1); return }
    let stars = hints <= 1 && fails <= 1 ? 3 : hints <= 2 && fails <= 3 ? 2 : 1
    if (usedSolution) stars = Math.min(stars, 1)
    const xp = Math.round(level.xp * stars / 3)
    setDone({ stars, xp })
    record.mutate({ game_key: level.id, completed: true, stars, xp, seconds_spent: (Date.now() - started.current) / 1000, hints_used: hints,
      detail: { fails, used_solution: usedSolution, mode: s.mode } })
  }

  const showSolution = () => {
    const sol = level.solution
    if (sol.circuit) s.load(sol.circuit, { keepHistory: true })
    if (sol.powered !== undefined) s.setPowered(sol.powered)
    if (sol.meter) s.setMeter(sol.meter)
    if (sol.identify) { setAnswers(sol.identify); setStep(identifySteps.length) }
    if (sol.faultMarks) for (const m of sol.faultMarks) if (!useEditor.getState().faultMarks.includes(m)) s.toggleFaultMark(m)
    if (sol.terminals) s.select({ terminals: sol.terminals })
    if (sol.answerValue !== undefined) setAnswerText(String(sol.answerValue))
    setUsedSolution(true)
  }

  const left = (
    <div className="space-y-3 text-sm">
      <div>
        <div className="label">關卡 {level.number} · {level.concept}</div>
        <div className="mt-1 flex gap-0.5">{Array.from({ length: 5 }, (_, i) => <span key={i} className={`h-1.5 w-5 rounded ${i < level.difficulty ? 'bg-brand-400' : 'bg-ink-700'}`} />)}</div>
      </div>
      <p className="leading-relaxed text-ink-100" data-testid="level-instructions">{level.instructions}</p>
      {identifySteps.length > 0 && (
        <div className="rounded-lg border border-ink-700 bg-ink-850 p-2">
          {step < identifySteps.length ? (
            <>
              <div className="label">步驟 {step + 1} / {identifySteps.length}</div>
              <div className="my-1 font-semibold text-amber-200" data-testid="identify-prompt">{identifySteps[step].prompt}</div>
              <div className="text-xs text-ink-400">已選：{picks.join('、') || '（尚未選擇）'}</div>
              <button className="btn-primary mt-2 w-full" onClick={confirmStep} disabled={!picks.length} data-testid="confirm-step">確認這一步</button>
            </>
          ) : <div className="text-emerald-300">辨識步驟全部完成，按「檢查答案」。</div>}
          {stepMsg && <div className={`mt-1 text-xs ${stepMsg === '正確！' ? 'text-emerald-300' : 'text-rose-300'}`}>{stepMsg}</div>}
        </div>
      )}
      {level.conditions.some((c) => c.type === 'equipotential_selection') && (
        <div className="text-xs text-ink-300">已選端子：{s.selection.terminals.length} 個（用「辨識」工具點端子的小圓點，再點一次可取消）</div>
      )}
      {level.tools.includes('fault') && <div className="text-xs text-ink-300">已標記故障：{s.faultMarks.length ? s.faultMarks.join('、') : '無'}（用「標記故障」工具點元件或導線）</div>}
      <div>
        <div className="label mb-1">任務步驟</div>
        <ol className="list-decimal space-y-0.5 pl-5 text-xs text-ink-300">{level.steps.map((t, i) => <li key={i}>{t}</li>)}</ol>
      </div>
      {level.video && (
        <a className="flex items-center gap-1 text-xs text-brand-300 hover:underline" href={youtubeAt(PRESET_VIDEO_ID, level.video.startSec)} target="_blank" rel="noreferrer">
          <PlayCircle size={14} />重新觀看影片講解：{level.video.title}（章節起點 {fmtTime(level.video.startSec)}，提前 5 秒）
        </a>
      )}
    </div>
  )

  const right = (
    <div className="space-y-3 text-sm">
      <div>
        <div className="mb-1 font-semibold">成功條件</div>
        <ul className="space-y-1" data-testid="conditions">
          {level.conditions.map((c, i) => {
            const st = live?.results[i]
            const show = teach || result
            return (
              <li key={i} className="flex gap-1.5 text-xs">
                {show ? (st?.ok ? <CheckCircle2 size={14} className="mt-0.5 shrink-0 text-emerald-400" /> : <XCircle size={14} className="mt-0.5 shrink-0 text-ink-500" />) : <span className="mt-1 h-2 w-2 shrink-0 rounded-full bg-ink-600" />}
                <span><span className="text-ink-100">{describe(c)}</span>{show && st && <span className="block text-ink-400">{st.message}</span>}</span>
              </li>
            )
          })}
        </ul>
      </div>
      {level.allowInspector && (
        <div className="rounded-lg border border-ink-700 bg-ink-850 p-2">
          <div className="label mb-2">調整元件參數（點選畫布上的可調元件）</div>
          <Inspector />
        </div>
      )}
      {answerCond && answerCond.type === 'answer_value' && (
        <label className="block rounded-lg border border-ink-700 bg-ink-850 p-2">
          <span className="label">輸入你的答案（單位：{answerCond.unit}）</span>
          <div className="mt-1 flex items-center gap-2">
            <input type="number" step="any" className="input w-full" placeholder="請輸入數值" value={answerText}
              onChange={(e) => setAnswerText(e.target.value)} data-testid="answer-input" />
            <span className="text-xs text-ink-300">{answerCond.unit}</span>
          </div>
        </label>
      )}
      <button className="btn-primary w-full" onClick={check} data-testid="check">檢查答案</button>
      {result && !result.passed && (
        <div className="rounded-lg border border-rose-800 bg-rose-950/60 p-2 text-xs text-rose-200" data-testid="check-result">
          還沒完成：
          <ul className="mt-1 list-disc pl-4">{result.messages.filter((m) => !m.ok).map((m, i) => <li key={i}>{m.message}</li>)}</ul>
        </div>
      )}
      <div className="rounded-lg border border-ink-700 p-2">
        <div className="mb-1 flex items-center justify-between">
          <span className="flex items-center gap-1 font-semibold"><Lightbulb size={14} className="text-amber-300" />提示（{hints}/4）</span>
          <button className="btn-ghost px-2 py-0.5 text-xs" onClick={() => setHints(Math.min(4, hints + 1))} disabled={hints >= 4} data-testid="hint">下一層提示</button>
        </div>
        <ol className="space-y-1 text-xs text-ink-200">
          {level.hints.slice(0, hints).map((h, i) => <li key={i}><span className="text-amber-300">第 {i + 1} 層：</span>{h}</li>)}
        </ol>
        {hints >= 4 && teach && <button className="btn-ghost mt-2 w-full text-xs" onClick={showSolution} data-testid="show-solution">顯示參考解答（最多 1 星）</button>}
      </div>
      {(done || usedSolution || teach) && (
        <div className="rounded-lg bg-ink-850 p-2 text-xs leading-relaxed text-ink-200">
          <div className="mb-1 font-semibold text-ink-100">觀念說明</div>
          {level.explanation}
          {level.formula && <div className="mt-2"><Formula tex={level.formula} block /></div>}
        </div>
      )}
    </div>
  )

  return (
    <div className="relative h-full">
      <EditorShell
        title={<span>關卡 {level.number}：{level.title}</span>}
        topRight={<button className="btn-ghost px-2 text-xs" onClick={reset} title="重設關卡"><RefreshCw size={14} />重設</button>}
        left={left} right={right} tools={level.tools} meter={level.meter}
        editable={level.tools.includes('wire') || level.tools.includes('select')}
        canvasProps={{ onIdentify, identifyPicks: picks, showCurrents: !level.hideCurrents }}
        bottom={(
          <>
            <button className="btn-ghost px-2 text-xs" disabled={idx <= 0} onClick={() => nav(`/circuit-lab/levels/${LEVELS[idx - 1].id}`)}><ChevronLeft size={14} />上一關</button>
            <Link className="btn-ghost px-2 text-xs" to="/circuit-lab/levels">關卡列表</Link>
            <button className="btn-ghost px-2 text-xs" disabled={idx >= LEVELS.length - 1} onClick={() => nav(`/circuit-lab/levels/${LEVELS[idx + 1].id}`)}>下一關<ChevronRight size={14} /></button>
          </>
        )}
      />
      {done && (
        <div className="absolute inset-0 z-30 flex items-center justify-center bg-ink-950/70 p-4" data-testid="level-complete">
          <div className="card w-full max-w-sm text-center">
            <div className="text-lg font-bold text-emerald-300">過關！</div>
            <div className="my-3 flex justify-center gap-1">{[1, 2, 3].map((i) => <Star key={i} size={34} className={i <= done.stars ? 'fill-amber-300 text-amber-300' : 'text-ink-600'} />)}</div>
            <div className="text-sm text-ink-300">獲得 XP：{record.data ? record.data.xp_earned : '…'}{record.data && record.data.xp_earned === 0 && '（已用相同或更高星數過關，不重複計分）'}</div>
            <p className="mt-2 text-left text-xs leading-relaxed text-ink-300">{level.explanation}</p>
            <div className="mt-4 flex justify-center gap-2">
              <button className="btn-ghost" onClick={() => setDone(null)}>留在本關</button>
              {idx < LEVELS.length - 1 && <button className="btn-primary" onClick={() => nav(`/circuit-lab/levels/${LEVELS[idx + 1].id}`)}>下一關</button>}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
