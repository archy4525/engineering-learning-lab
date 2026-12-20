import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { BookOpen, Gamepad2, RefreshCw } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { type MaterialReport, api, fmtTime } from '../../lib/api'

const DOMAIN_ZH: Record<string, string> = { circuits: '電路學', electronics: '電子學', electromagnetics: '電磁學', general: '一般' }

function Flag({ on, label }: { on?: boolean; label: string }) {
  return <span className={`chip ${on ? 'border-brand-600 text-brand-300' : 'border-ink-700 text-ink-600'}`}>{label}</span>
}

export default function MaterialsPage() {
  const qc = useQueryClient()
  const report = useQuery({ queryKey: ['materials-report'], queryFn: () => api.get<MaterialReport[]>('/materials/report') })
  const [polling, setPolling] = useState(false)
  const status = useQuery({
    queryKey: ['scan-status'], queryFn: () => api.get<{ running: boolean; progress: number; message: string; error: string | null }>('/materials/scan/status'),
    refetchInterval: polling ? 1000 : false,
  })
  const scan = useMutation({ mutationFn: (force: boolean) => api.post('/materials/scan', { force }), onSuccess: () => setPolling(true) })
  useEffect(() => {
    if (polling && status.data && !status.data.running) { setPolling(false); qc.invalidateQueries({ queryKey: ['materials-report'] }) }
  }, [polling, status.data, qc])

  return (
    <div className="mx-auto max-w-6xl space-y-4 p-4">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h1 className="text-xl font-bold">教材分析</h1>
          <p className="text-sm text-ink-400">教材是主要知識來源，影片為輔助。原始檔案只讀取不修改；分析結果以 SHA-256 快取，只重新分析有變動的檔案。全部在本機完成，不呼叫付費 API。</p>
        </div>
        <div className="flex gap-2">
          <button className="btn-ghost" onClick={() => scan.mutate(false)} disabled={polling}><RefreshCw size={14} className={polling ? 'animate-spin' : ''} />增量掃描</button>
          <button className="btn-ghost" onClick={() => window.confirm('重新分析全部教材（約 2 分鐘）？') && scan.mutate(true)} disabled={polling}>全部重新分析</button>
        </div>
      </div>
      {polling && status.data && (
        <div className="card">
          <div className="mb-1 text-sm">{status.data.message}</div>
          <div className="h-2 overflow-hidden rounded bg-ink-800"><div className="h-full bg-brand-500 transition-all" style={{ width: `${status.data.progress * 100}%` }} /></div>
        </div>
      )}
      {report.isLoading && <div className="text-ink-400">載入中…</div>}
      {report.data?.length === 0 && <div className="card text-sm">尚未掃描到教材。請把 PDF / PPTX / DOCX 等檔案放進 <code>materials/</code> 資料夾後按「增量掃描」。</div>}
      {report.data?.map((m) => (
        <section key={m.id} className="card space-y-3" data-testid={`material-${m.id}`}>
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <div className="text-lg font-semibold">{m.title}</div>
              <div className="text-xs text-ink-400">{m.file_name} · {DOMAIN_ZH[m.domain] ?? m.domain} · {m.page_count} 頁（原生文字 {m.text_pages} 頁、OCR {m.ocr_pages} 頁）</div>
            </div>
            <Link className="btn-ghost text-xs" to={`/materials/${m.id}/read`}><BookOpen size={14} />閱讀教材</Link>
          </div>
          <div className="grid grid-cols-2 gap-2 text-center text-xs sm:grid-cols-4 lg:grid-cols-8">
            {[
              ['章節', m.chapters.length], ['範例', m.totals.examples], ['影片範例', m.totals.video_examples], ['習題頁', m.totals.exercises],
              ['公式行', m.totals.formula_lines], ['推導', m.totals.derivations], ['電路圖', m.circuit_figures], ['可直接求解', m.solvable_circuits],
            ].map(([k, v]) => <div key={k as string} className="rounded-lg bg-ink-850 p-2"><div className="text-base font-semibold text-ink-100">{v ?? 0}</div><div className="text-ink-400">{k}</div></div>)}
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] text-left text-xs">
              <thead className="text-ink-400">
                <tr><th className="py-1">章</th><th>標題</th><th>頁</th><th>圖／可解</th><th>適合</th><th>對應影片章節</th><th /></tr>
              </thead>
              <tbody>
                {m.chapters.map((c) => (
                  <tr key={c.id} className="border-t border-ink-800">
                    <td className="py-1.5">{c.code.replace('ch', '')}</td>
                    <td><span className="text-ink-100">{c.title}</span>{c.part && <span className="ml-1 text-ink-500">· {c.part}</span>}</td>
                    <td className="whitespace-nowrap">{c.start_page}–{c.end_page}</td>
                    <td>{c.stats.circuit_figures ?? 0} / {c.stats.solvable_circuits ?? 0}</td>
                    <td className="space-x-1 whitespace-nowrap">
                      <Flag on={c.suitability.wiring_game} label="接線" /><Flag on={c.suitability.labeling_game} label="標示" /><Flag on={c.suitability.dynamic_simulation} label="動態" />
                    </td>
                    <td>
                      {c.video_chapter_title ? (
                        <span title={c.mapping_confidence && c.mapping_confidence < 0.9 ? '標題不完全相同，請人工確認' : undefined}>
                          {c.video_chapter_title} <span className="text-ink-500">{fmtTime(c.video_start_sec)}</span>
                          {c.mapping_confidence != null && c.mapping_confidence < 0.9 && <span className="ml-1 text-amber-400">待確認</span>}
                        </span>
                      ) : <span className="text-ink-600">影片未涵蓋</span>}
                    </td>
                    <td className="whitespace-nowrap text-right">
                      <Link className="mr-2 text-brand-300 hover:underline" to={`/materials/${m.id}/read?page=${c.start_page}`}>閱讀</Link>
                      {(c.stats.solvable_circuits ?? 0) > 0 && <Link className="inline-flex items-center gap-0.5 text-brand-300 hover:underline" to={`/materials/${m.id}/chapters/${c.code}/games`} data-testid={`games-${m.id}-${c.code}`}><Gamepad2 size={12} />互動任務</Link>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {m.top_terms.length > 0 && <div className="text-xs text-ink-400">常見術語：{m.top_terms.slice(0, 16).join('、')}</div>}
        </section>
      ))}
    </div>
  )
}
