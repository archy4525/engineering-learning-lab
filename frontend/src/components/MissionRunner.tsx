import { CheckCircle2, Lightbulb, XCircle } from 'lucide-react'
import { type ReactNode, useEffect, useMemo, useRef, useState } from 'react'
import { describe, evaluateAll } from '../circuit/checker'
import EditorShell from '../circuit/EditorShell'
import type { Mission } from '../circuit/fromFigure'
import { type Tool, useEditor } from '../circuit/store'

interface Props {
  missionKey: string
  mission: Mission
  title: ReactNode
  instructions: ReactNode
  tools: Tool[]
  left?: ReactNode
  provisional?: boolean
  onPassed?: (info: { hints: number; fails: number; seconds: number }) => void
}

export default function MissionRunner({ missionKey, mission, title, instructions, tools, left, provisional, onPassed }: Props) {
  const s = useEditor()
  const [hints, setHints] = useState(0)
  const [fails, setFails] = useState(0)
  const [result, setResult] = useState<null | { passed: boolean; msgs: string[] }>(null)
  const started = useRef(Date.now())

  useEffect(() => {
    s.load(mission.initial)
    s.setPowered(true)
    s.setTool(tools[0])
    s.setMeter({ visible: false })
    setHints(0); setFails(0); setResult(null)
    started.current = Date.now()
    setTimeout(s.requestFit, 0)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [missionKey])

  const live = useMemo(() => evaluateAll(mission.conditions, { circuit: s.circuit, powered: s.powered }), [mission, s.circuit, s.powered])
  const teach = s.mode === 'teach'

  const check = () => {
    const r = evaluateAll(mission.conditions, { circuit: s.circuit, powered: s.powered })
    setResult({ passed: r.passed, msgs: r.results.filter((x) => !x.ok).map((x) => `${describe(x.condition)}：${x.message}`) })
    if (r.passed) onPassed?.({ hints, fails, seconds: (Date.now() - started.current) / 1000 })
    else setFails(fails + 1)
  }

  const right = (
    <div className="space-y-3 text-sm">
      <div className="text-ink-100">{instructions}</div>
      {provisional && <div className="rounded-lg border border-amber-700 bg-amber-950/50 p-2 text-xs text-amber-200">此電路由教材圖片自動重建、尚未人工確認。結果僅供練習，不列為正確答案、不計 XP。請先到「圖片工作台」對照原圖確認。</div>}
      <ul className="space-y-1" data-testid="mission-conditions">
        {mission.conditions.map((c, i) => (
          <li key={i} className="flex gap-1.5 text-xs">
            {teach || result ? (live.results[i]?.ok ? <CheckCircle2 size={14} className="mt-0.5 shrink-0 text-emerald-400" /> : <XCircle size={14} className="mt-0.5 shrink-0 text-ink-500" />) : <span className="mt-1 h-2 w-2 shrink-0 rounded-full bg-ink-600" />}
            <span>{describe(c)}{(teach || result) && <span className="block text-ink-400">{live.results[i]?.message}</span>}</span>
          </li>
        ))}
      </ul>
      <button className="btn-primary w-full" onClick={check} data-testid="mission-check">檢查答案</button>
      {result && (
        <div className={`rounded-lg p-2 text-xs ${result.passed ? 'bg-emerald-950 text-emerald-200' : 'bg-rose-950/60 text-rose-200'}`} data-testid="mission-result">
          {result.passed ? mission.successText : <ul className="list-disc pl-4">{result.msgs.map((m, i) => <li key={i}>{m}</li>)}</ul>}
        </div>
      )}
      <div className="rounded-lg border border-ink-700 p-2">
        <div className="mb-1 flex items-center justify-between">
          <span className="flex items-center gap-1 font-semibold"><Lightbulb size={14} className="text-amber-300" />提示（{hints}/4）</span>
          <button className="btn-ghost px-2 py-0.5 text-xs" onClick={() => setHints(Math.min(4, hints + 1))} disabled={hints >= 4} data-testid="mission-hint">下一層提示</button>
        </div>
        <ol className="space-y-1 whitespace-pre-line text-xs text-ink-200">
          {mission.hints.slice(0, hints).map((h, i) => <li key={i}><span className="text-amber-300">第 {i + 1} 層：</span>{h}</li>)}
        </ol>
      </div>
    </div>
  )

  return <EditorShell title={title} left={left} right={right} tools={tools} editable={tools.includes('wire') || tools.includes('select')} />
}
