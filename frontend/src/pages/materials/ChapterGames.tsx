import { useMutation, useQuery } from '@tanstack/react-query'
import { Cable, CircuitBoard, Tags } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router'
import EditorShell from '../../circuit/EditorShell'
import { normalizeLabels, polarityMission, wiringMission } from '../../circuit/fromFigure'
import Inspector from '../../circuit/Inspector'
import { useEditor } from '../../circuit/store'
import ImageLabelGame from '../../components/ImageLabelGame'
import MissionRunner from '../../components/MissionRunner'
import { type FigureDetail, type FigureSummary, api } from '../../lib/api'
import FigureSource from './FigureSource'

type Tab = 'operate' | 'label' | 'wire'

/** Pick a good first figure: solvable, at least two resistors, fewest problems. */
export function pickDefaultFigure(figs: FigureSummary[]): FigureSummary | undefined {
  const ok = figs.filter((f) => f.solver_status === 'ok')
  const multi = ok.filter((f) => f.component_list.filter((c) => c.type === 'resistor').length >= 2 && f.component_types.every((t) => t === 'resistor' || t === 'battery'))
  return multi[0] ?? ok[0]
}

export default function ChapterGames() {
  const { mid = '', code = '' } = useParams()
  const [params, setParams] = useSearchParams()
  const [tab, setTab] = useState<Tab>((params.get('tab') as Tab) || 'operate')
  const [labelTask, setLabelTask] = useState(0)
  const s = useEditor()

  const figs = useQuery({ queryKey: ['figures', mid, code], queryFn: () => api.get<FigureSummary[]>(`/materials/${mid}/figures?chapter=${code}`) })
  const solvable = (figs.data ?? []).filter((f) => f.solver_status === 'ok')
  const figId = Number(params.get('figure')) || pickDefaultFigure(figs.data ?? [])?.id
  const fig = useQuery({ queryKey: ['figure', figId], queryFn: () => api.get<FigureDetail>(`/figures/${figId}`), enabled: !!figId })
  const record = useMutation({ mutationFn: (b: object) => api.post('/game-sessions', b) })

  const circuit = useMemo(() => (fig.data ? normalizeLabels(fig.data.circuit) : null), [fig.data])
  const wiring = useMemo(() => (circuit ? wiringMission(circuit) : null), [circuit])
  const polarity = useMemo(() => (circuit ? polarityMission(circuit) : null), [circuit])
  const confirmed = fig.data?.review_status === 'CONFIRMED'
  const imageTasks = (fig.data?.annotations ?? []).filter((a) => ['select_all', 'label', 'polarity', 'point'].includes(a.task_type))
  const labelTabs = [...imageTasks.map((t) => ({ kind: 'image' as const, t })), ...(polarity ? [{ kind: 'polarity' as const, t: null }] : [])]

  useEffect(() => {
    if (tab === 'operate' && circuit) {
      s.load(circuit); s.setPowered(true); s.setTool('select'); s.setMeter({ visible: true })
      setTimeout(s.requestFit, 0)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab, circuit])

  const choose = (id: number) => { params.set('figure', String(id)); setParams(params) }
  const switchTab = (t: Tab) => { setTab(t); params.set('tab', t); setParams(params) }

  const passed = (key: string) => (info: { hints: number; fails: number; seconds: number }) => {
    // provisional (unconfirmed) reconstructions are practice only: recorded without XP
    const stars = info.hints <= 1 && info.fails <= 1 ? 3 : info.hints <= 2 ? 2 : 1
    record.mutate({ game_key: `fig${figId}:${key}`, completed: true, stars, xp: confirmed ? 40 * stars : 0, seconds_spent: info.seconds, hints_used: info.hints, detail: { provisional: !confirmed } })
  }

  if (figs.isLoading) return <div className="p-6 text-ink-400">載入章節圖片…</div>
  if (!figs.data?.length) return <div className="p-6">這個章節沒有辨識到電路圖。<Link to="/materials" className="text-brand-300">回到教材</Link></div>

  const sourcePanel = fig.data && (
    <div className="space-y-3">
      <FigureSource fig={fig.data} compact />
      <label className="block text-xs">
        <span className="label">換一張本章電路圖（{solvable.length} 張可求解）</span>
        <select className="input mt-1 w-full" value={figId} onChange={(e) => choose(Number(e.target.value))}>
          {solvable.map((f) => <option key={f.id} value={f.id}>p.{f.page_no} · {f.component_list.filter((c) => c.type !== 'junction').map((c) => c.value_text ?? c.label ?? c.type).join('、')}</option>)}
        </select>
      </label>
      <Link to={`/figures/${figId}`} className="btn-ghost w-full text-xs">開啟圖片工作台（對照、修正、確認）</Link>
    </div>
  )

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex flex-wrap items-center gap-2 border-b border-ink-800 bg-ink-900 px-3 py-2">
        <Link to="/materials" className="text-xs text-ink-400 hover:text-brand-300">教材</Link>
        <span className="text-xs text-ink-600">/</span>
        <span className="text-sm font-semibold">{fig.data?.source.chapter_title ?? code} · 教材互動任務</span>
        <div className="ml-auto flex gap-1 rounded-lg bg-ink-850 p-0.5 text-xs">
          {([['operate', '可操作電路', CircuitBoard], ['label', '元件標示遊戲', Tags], ['wire', '接線任務', Cable]] as const).map(([k, label, Icon]) => (
            <button key={k} onClick={() => switchTab(k)} data-testid={`tab-${k}`} className={`flex items-center gap-1 rounded-md px-2 py-1 ${tab === k ? 'bg-brand-500 text-ink-950' : 'text-ink-300'}`}><Icon size={14} />{label}</button>
          ))}
        </div>
      </div>
      <div className="min-h-0 flex-1">
        {!fig.data || !circuit ? <div className="p-6 text-ink-400">載入圖片…</div> : tab === 'operate' ? (
          <EditorShell
            title={<span>可操作電路：教材 p.{fig.data.page_no} {!confirmed && <span className="chip ml-2 border-amber-700 text-amber-300">未確認重建</span>}</span>}
            left={sourcePanel}
            right={(
              <div className="space-y-3">
                <p className="text-xs text-ink-300">這是從教材向量圖自動重建的電路。可以調整數值、開關電源、用三用電表量測，觀察電流與電壓怎麼變。數值改變後即時重新求解（MNA）。</p>
                <Inspector allowFaults />
              </div>
            )}
            tools={['select', 'wire', 'arrow', 'plus', 'eraser']} meter
          />
        ) : tab === 'wire' ? (
          wiring ? (
            <MissionRunner missionKey={`wire-${figId}`} mission={wiring} tools={['select', 'wire']} left={sourcePanel} provisional={!confirmed}
              title={`接線任務：照教材 p.${fig.data.page_no} 把電路接起來`}
              instructions={<p>導線都被拔掉了。請參考左邊的教材原圖，把元件用導線接回去。評分看的是電路功能（每顆電阻的電流），只要等效就算對，不需要畫得和原圖一樣。</p>}
              onPassed={passed('wire')} />
          ) : <div className="p-6 text-ink-400">這張圖無法產生接線任務（需要電源與至少一個電阻，且可求解）。</div>
        ) : (
          <div className="flex h-full min-h-0 flex-col">
            <div className="flex flex-wrap gap-1 border-b border-ink-800 px-3 py-1.5 text-xs">
              {labelTabs.map((lt, i) => (
                <button key={i} onClick={() => setLabelTask(i)} data-testid={`label-task-${i}`} className={`rounded-md px-2 py-1 ${labelTask === i ? 'bg-ink-700 text-brand-300' : 'text-ink-300 hover:bg-ink-800'}`}>
                  {lt.kind === 'polarity' ? '電路圖上標示極性與電流方向' : lt.t!.prompt}
                </button>
              ))}
            </div>
            <div className="min-h-0 flex-1">
              {labelTabs[labelTask]?.kind === 'image' ? (
                <div className="flex h-full flex-col gap-4 overflow-y-auto p-4 lg:flex-row">
                  <div className="min-w-0 flex-1">
                    <ImageLabelGame key={labelTabs[labelTask].t!.id} imageUrl={`/api/figures/${figId}/image`} task={labelTabs[labelTask].t!}
                      onResult={(ok) => ok && passed(`label-${labelTabs[labelTask].t!.task_type}`)({ hints: 0, fails: 0, seconds: 0 })} />
                  </div>
                  <div className="w-full shrink-0 text-xs lg:w-72">{sourcePanel}</div>
                </div>
              ) : polarity ? (
                <MissionRunner missionKey={`pol-${figId}`} mission={polarity} tools={['arrow', 'plus', 'eraser', 'select']} left={sourcePanel} provisional={!confirmed}
                  title="元件標示：電壓極性與電流方向"
                  instructions={<p>用「箭頭」在每顆電阻上畫出傳統電流方向，再用「+」標出每顆電阻的高電位端。由電路求解器評分。</p>}
                  onPassed={passed('polarity')} />
              ) : <div className="p-6 text-ink-400">沒有可用的標示任務。</div>}
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
