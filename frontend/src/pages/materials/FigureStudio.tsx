import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { CheckCircle2, Eye, Gamepad2, Save, Undo2, XCircle } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { Link, useParams } from 'react-router'
import EditorShell from '../../circuit/EditorShell'
import { fitBackdrop } from '../../circuit/fromFigure'
import Inspector from '../../circuit/Inspector'
import { TERMINAL_DEFS, infoOf, primaryValueText } from '../../circuit/model'
import { buildConnectivity, solve } from '../../circuit/solver'
import { useEditor } from '../../circuit/store'
import Toolbox from '../../circuit/Toolbox'
import { type FigureDetail, api } from '../../lib/api'
import FigureSource from './FigureSource'

const STATUS_ZH: Record<string, string> = { ok: '可求解', open: '開路', missing_values: '缺少數值', no_source: '沒有電源（只能做拓撲檢查）', unsupported: '含不支援元件', short_circuit: '短路', source_shorted: '電源短路' }

export default function FigureStudio() {
  const { fid = '' } = useParams()
  const qc = useQueryClient()
  const s = useEditor()
  const fig = useQuery({ queryKey: ['figure', Number(fid)], queryFn: () => api.get<FigureDetail>(`/figures/${fid}`) })
  const [overlay, setOverlay] = useState(0.35)
  const [msg, setMsg] = useState<string | null>(null)
  // the editor normalizes what it loads, so "dirty" compares against the loaded editor state, not the server JSON
  const [baseline, setBaseline] = useState<string | null>(null)
  const markClean = () => setBaseline(JSON.stringify(useEditor.getState().circuit))
  const loadOriginal = (f: FigureDetail) => { s.load(f.circuit); markClean() }

  useEffect(() => {
    if (fig.data) { loadOriginal(fig.data); s.setPowered(true); s.setTool('select'); s.setMeter({ visible: false }); setTimeout(s.requestFit, 0) }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fig.data?.id])

  const backdrop = useMemo(() => {
    if (!fig.data) return null
    const b = fitBackdrop(fig.data.circuit, fig.data.bbox)
    return b && overlay > 0 ? { href: `/api/figures/${fig.data.id}/image`, ...b, opacity: overlay } : null
  }, [fig.data, overlay])

  const save = useMutation({
    mutationFn: () => api.put<{ solver_report: FigureDetail['solver_report'] }>(`/figures/${fid}/circuit`, { circuit: s.circuit }),
    onSuccess: (r) => { markClean(); setMsg(`已儲存，求解結果：${STATUS_ZH[r.solver_report?.status ?? ''] ?? r.solver_report?.status}（修改後需重新確認）`); qc.invalidateQueries({ queryKey: ['figure', Number(fid)] }) },
    onError: (e) => setMsg(String(e)),
  })
  const review = useMutation({
    mutationFn: (status: string) => api.post(`/figures/${fid}/review`, { status }),
    onSuccess: () => { setMsg('審核狀態已更新'); qc.invalidateQueries({ queryKey: ['figure', Number(fid)] }) },
    onError: (e) => setMsg((e as Error).message),
  })
  const verify = useMutation({
    mutationFn: ({ id, verified }: { id: number; verified: boolean }) => api.post(`/annotations/${id}/verify`, { verified }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['figure', Number(fid)] }),
  })

  const res = useMemo(() => solve(s.circuit, { powered: true }), [s.circuit])
  const nodes = useMemo(() => {
    const { uf } = buildConnectivity(s.circuit)
    const groups = new Map<string, string[]>()
    for (const c of s.circuit.components) for (const t of TERMINAL_DEFS[c.type]) {
      if (c.type === 'junction') continue
      const r = uf.find(`${c.id}:${t.id}`)
      groups.set(r, [...(groups.get(r) ?? []), `${c.label}.${t.name || t.id}`])
    }
    return [...groups.values()].filter((g) => g.length > 1)
  }, [s.circuit])
  const dirty = baseline !== null && baseline !== JSON.stringify(s.circuit)

  if (!fig.data) return <div className="p-6 text-ink-400">{fig.isError ? String(fig.error) : '載入中…'}</div>
  const f = fig.data

  const left = (
    <div className="space-y-3">
      <FigureSource fig={f} />
      {f.recognition.problems && f.recognition.problems.length > 0 && (
        <div className="rounded-lg bg-amber-950/50 p-2 text-xs text-amber-200">
          <div className="mb-1 font-semibold">辨識問題</div>
          {f.recognition.problems.map((p, i) => <div key={i}>• {p}</div>)}
        </div>
      )}
      <details className="text-xs" open>
        <summary className="cursor-pointer font-semibold">半透明原圖疊圖（手動重建）</summary>
        <input type="range" min={0} max={0.9} step={0.05} value={overlay} onChange={(e) => setOverlay(Number(e.target.value))} className="mt-1 w-full accent-teal-400" />
        <div className="text-ink-400">透明度 {Math.round(overlay * 100)}%。辨識失敗時，可以照著底圖自己擺元件、接線。</div>
      </details>
      <details className="text-xs">
        <summary className="cursor-pointer font-semibold">元件工具箱</summary>
        <Toolbox />
      </details>
    </div>
  )

  const right = (
    <div className="space-y-3 text-sm">
      <div className="flex flex-wrap gap-1">
        <button className="btn-ghost text-xs" onClick={() => save.mutate()} disabled={!dirty}><Save size={14} />儲存修改</button>
        <button className="btn-ghost text-xs" onClick={() => loadOriginal(f)} disabled={!dirty}><Undo2 size={14} />還原辨識結果</button>
        <button className="btn-primary text-xs" onClick={() => review.mutate('CONFIRMED')} disabled={!!dirty || f.review_status === 'CONFIRMED'} data-testid="confirm-figure"><CheckCircle2 size={14} />確認與原圖相符</button>
        <button className="btn-danger text-xs" onClick={() => review.mutate('REJECTED')} disabled={f.review_status === 'REJECTED'}><XCircle size={14} />退回</button>
      </div>
      {dirty && <div className="text-xs text-amber-300">有未儲存的修改。先儲存再確認。</div>}
      {msg && <div className="text-xs text-brand-300">{msg}</div>}
      <div className="rounded-lg bg-ink-850 p-2 text-xs">
        <div className="font-semibold">求解器驗算（目前畫面）</div>
        <div className={res.status === 'ok' ? 'text-emerald-300' : 'text-amber-300'}>{STATUS_ZH[res.status] ?? res.status}</div>
        {res.issues.filter((i) => i.severity !== 'info').map((i, k) => <div key={k} className="text-amber-200">• {i.message}</div>)}
      </div>
      <div>
        <div className="label mb-1">元件清單</div>
        <table className="w-full text-xs">
          <tbody>
            {s.circuit.components.filter((c) => c.type !== 'junction').map((c) => (
              <tr key={c.id} className="border-t border-ink-800">
                <td className="py-0.5 font-semibold">{c.label}</td><td>{infoOf(c.type).nameZh}</td><td>{primaryValueText(c)}</td>
                <td className="text-right font-mono text-ink-400">{res.status === 'ok' && res.components[c.id] && c.type !== 'testpoint' ? `${+res.components[c.id].current.toPrecision(3)} A` : ''}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div>
        <div className="label mb-1">連接清單（電氣節點）</div>
        {nodes.map((n, i) => <div key={i} className="text-xs text-ink-300">N{i + 1}：{n.join('、')}</div>)}
      </div>
      <Inspector />
      <div>
        <div className="label mb-1">標示遊戲答案（相對座標）</div>
        {f.annotations.length === 0 && <div className="text-xs text-ink-500">無</div>}
        {f.annotations.map((a) => (
          <label key={a.id} className="flex items-center gap-2 text-xs">
            <input type="checkbox" checked={a.verified} onChange={(e) => verify.mutate({ id: a.id, verified: e.target.checked })} />
            <span className="flex-1">{a.prompt}<span className="ml-1 text-ink-500">（{a.origin === 'vector_auto' ? '向量自動' : '人工'}）</span></span>
            <Eye size={12} className={a.verified ? 'text-emerald-400' : 'text-ink-600'} />
          </label>
        ))}
        <div className="mt-1 text-[11px] text-ink-500">勾選＝我已對照原圖確認答案正確，才會當成正式答案。</div>
      </div>
      {f.source.chapter_code && (
        <Link className="btn-ghost w-full text-xs" to={`/materials/${f.material_id}/chapters/${f.source.chapter_code}/games?figure=${f.id}`}><Gamepad2 size={14} />用這張圖玩互動任務</Link>
      )}
    </div>
  )

  return (
    <EditorShell
      title={<span>圖片工作台：原圖 ↔ 重建電路 · p.{f.page_no} 圖 {f.figure_index}</span>}
      left={left} right={right} tools={['select', 'wire']} canvasProps={{ backdrop }}
    />
  )
}
