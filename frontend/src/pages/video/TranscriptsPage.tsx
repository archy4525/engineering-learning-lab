import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Download, ExternalLink, Save, Search } from 'lucide-react'
import { useState } from 'react'
import { api } from '../../lib/api'

interface CourseBrief { id: number; title: string; videos: { id: number; title: string }[] }
interface SegmentRow {
  id: number; seg_index: number; start_sec: number; time_label: string; text: string; terms: string[]; status: string; jump_url: string | null
}

export default function TranscriptsPage() {
  const qc = useQueryClient()
  const [videoId, setVideoId] = useState<number>(0)
  const [search, setSearch] = useState('')
  const [editingId, setEditingId] = useState<number | null>(null)
  const [draft, setDraft] = useState('')

  const courses = useQuery({ queryKey: ['courses'], queryFn: () => api.get<{ courses: CourseBrief[] }>('/courses') })
  const videos = (courses.data?.courses ?? []).flatMap((c) => c.videos.map((v) => ({ id: v.id, label: `${c.title} — ${v.title}` })))
  const activeVid = videoId || videos[0]?.id || 0

  const tr = useQuery({
    queryKey: ['transcript', activeVid, search],
    queryFn: () => api.get<{ video: { id: number; title: string }; segments: SegmentRow[] }>(`/videos/${activeVid}/transcript${search ? `?q=${encodeURIComponent(search)}` : ''}`),
    enabled: activeVid > 0,
  })

  const saveMut = useMutation({
    mutationFn: ({ id, text }: { id: number; text: string }) => api.put(`/transcript/${id}`, { text_edited: text }),
    onSuccess: () => { setEditingId(null); qc.invalidateQueries({ queryKey: ['transcript', activeVid] }) },
  })

  const segs = tr.data?.segments ?? []

  return (
    <div className="mx-auto max-w-5xl space-y-4 p-4">
      <div>
        <h1 className="text-xl font-bold">逐字稿檢視、編輯與匯出</h1>
        <p className="text-sm text-ink-400">可搜尋專有名詞、即時微調口語錯誤、一鍵跳轉影片原時間點（提前 5 秒），並匯出 TXT / SRT / Markdown / JSON。</p>
      </div>

      <div className="card flex flex-wrap items-center gap-3">
        <select className="rounded-lg border border-ink-700 bg-ink-950 px-3 py-2 text-sm" value={activeVid} onChange={(e) => setVideoId(Number(e.target.value))}>
          {videos.length === 0 ? <option value={0}>尚無影片</option> : videos.map((v) => <option key={v.id} value={v.id}>{v.label}</option>)}
        </select>
        <div className="relative min-w-48 flex-1">
          <Search size={14} className="absolute left-3 top-2.5 text-ink-500" />
          <input className="w-full rounded-lg border border-ink-700 bg-ink-950 py-2 pl-8 pr-3 text-sm" placeholder="搜尋逐字稿關鍵字…" value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
        {activeVid > 0 && (
          <div className="flex gap-1">
            {(['txt', 'srt', 'md', 'json'] as const).map((fmt) => (
              <a key={fmt} href={`/api/videos/${activeVid}/transcript/export?format=${fmt}`} download={`transcript_${activeVid}.${fmt}`} className="btn-ghost px-2.5 py-1.5 text-xs uppercase">
                <Download size={12} />{fmt}
              </a>
            ))}
          </div>
        )}
      </div>

      {segs.length === 0 ? (
        <div className="card text-center text-sm text-ink-400">目前此影片沒有符合條件的逐字稿段落。</div>
      ) : (
        <div className="space-y-2">
          {segs.map((s) => (
            <div key={s.id} className="card space-y-2">
              <div className="flex items-center justify-between gap-2 text-xs text-ink-400">
                <div className="flex items-center gap-2">
                  <span className="font-mono text-brand-400">[{s.time_label}]</span>
                  <span className="badge bg-ink-800">{s.status}</span>
                  {s.terms.map((t) => <span key={t} className="badge bg-brand-500/15 text-brand-300">{t}</span>)}
                </div>
                <div className="flex gap-1.5">
                  {s.jump_url && (
                    <a href={s.jump_url} target="_blank" rel="noreferrer" className="btn-ghost px-2 py-0.5 text-xs">
                      <ExternalLink size={12} />回看影片
                    </a>
                  )}
                  {editingId !== s.id && (
                    <button className="btn-ghost px-2 py-0.5 text-xs" onClick={() => { setEditingId(s.id); setDraft(s.text) }}>編輯</button>
                  )}
                </div>
              </div>
              {editingId === s.id ? (
                <div className="space-y-2">
                  <textarea rows={2} className="w-full rounded-lg border border-ink-700 bg-ink-950 p-2 text-sm" value={draft} onChange={(e) => setDraft(e.target.value)} />
                  <div className="flex gap-2">
                    <button className="btn-primary text-xs" onClick={() => saveMut.mutate({ id: s.id, text: draft })}><Save size={12} />儲存</button>
                    <button className="btn-ghost text-xs" onClick={() => setEditingId(null)}>取消</button>
                  </div>
                </div>
              ) : (
                <div className="text-sm leading-relaxed text-ink-100">{s.text}</div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
