import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Bookmark, ChevronLeft, ChevronRight, Columns2, PlayCircle, Search, StickyNote, Trash2, ZoomIn, ZoomOut } from 'lucide-react'
import { useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router'
import { type FigureSummary, PRESET_VIDEO_ID, api, fmtTime, youtubeAt } from '../../lib/api'

interface PageT {
  page_no: number; printed_page: string | null; chapter_code: string | null; text: string; text_source: string; headings: string[]; terms: string[]
  chapter: { title: string; video_chapter_title: string | null; video_start_sec: number | null; mapping_confidence: number | null } | null
  figures: FigureSummary[]
}
interface MaterialT { id: number; title: string; file_name: string; page_count: number; sections: { id: number; level: number; code: string; title: string; start_page: number }[] }
interface NoteT { id: number; page_no: number; kind: string; content: string; created_at: string }

export default function ReaderPage() {
  const { mid = '' } = useParams()
  const [params, setParams] = useSearchParams()
  const page = Math.max(1, Number(params.get('page')) || 1)
  const [zoom, setZoom] = useState(1)
  const [split, setSplit] = useState(true)
  const [q, setQ] = useState('')
  const [note, setNote] = useState('')
  const qc = useQueryClient()
  const mat = useQuery({ queryKey: ['material', mid], queryFn: () => api.get<MaterialT>(`/materials/${mid}`) })
  const pg = useQuery({ queryKey: ['page', mid, page], queryFn: () => api.get<PageT>(`/materials/${mid}/pages/${page}`) })
  const notes = useQuery({ queryKey: ['notes', mid], queryFn: () => api.get<NoteT[]>(`/materials/${mid}/notes`) })
  const hits = useMutation({ mutationFn: (term: string) => api.get<{ page_no: number; printed_page: string | null; snippet: string; count: number }[]>(`/materials/${mid}/search?q=${encodeURIComponent(term)}`) })
  const addNote = useMutation({ mutationFn: (b: object) => api.post(`/materials/${mid}/notes`, b), onSuccess: () => { setNote(''); qc.invalidateQueries({ queryKey: ['notes', mid] }) } })
  const delNote = useMutation({ mutationFn: (id: number) => api.del(`/materials/notes/${id}`), onSuccess: () => qc.invalidateQueries({ queryKey: ['notes', mid] }) })

  const go = (p: number) => { params.set('page', String(Math.min(Math.max(1, p), mat.data?.page_count ?? p))); setParams(params) }
  const chapters = mat.data?.sections.filter((s) => s.level === 1) ?? []
  const pageNotes = notes.data?.filter((n) => n.page_no === page) ?? []
  const bookmarked = pageNotes.some((n) => n.kind === 'bookmark')

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex flex-wrap items-center gap-2 border-b border-ink-800 bg-ink-900 px-3 py-2 text-sm">
        <Link to="/materials" className="text-xs text-ink-400 hover:text-brand-300">教材</Link>
        <span className="font-semibold">{mat.data?.title}</span>
        <select className="input max-w-56" value="" onChange={(e) => go(Number(e.target.value))}>
          <option value="">跳到章節…</option>
          {chapters.map((c) => <option key={c.id} value={c.start_page}>{c.code.replace('ch', '第 ')} 章 {c.title}</option>)}
        </select>
        <div className="flex items-center gap-1">
          <button className="btn-ghost px-2" onClick={() => go(page - 1)}><ChevronLeft size={14} /></button>
          <input className="input w-16 text-center" type="number" value={page} onChange={(e) => go(Number(e.target.value))} data-testid="page-input" />
          <span className="text-xs text-ink-400">/ {mat.data?.page_count}{pg.data?.printed_page && `（書上 p.${pg.data.printed_page}）`}</span>
          <button className="btn-ghost px-2" onClick={() => go(page + 1)}><ChevronRight size={14} /></button>
        </div>
        <button className="btn-ghost px-2" onClick={() => setZoom(Math.max(0.5, zoom - 0.25))}><ZoomOut size={14} /></button>
        <button className="btn-ghost px-2" onClick={() => setZoom(Math.min(3, zoom + 0.25))}><ZoomIn size={14} /></button>
        <button className={`btn-ghost px-2 ${split ? 'text-brand-300' : ''}`} onClick={() => setSplit(!split)} title="分割畫面"><Columns2 size={14} /></button>
        <button className={`btn-ghost px-2 ${bookmarked ? 'text-amber-300' : ''}`} onClick={() => !bookmarked && addNote.mutate({ page_no: page, kind: 'bookmark', content: pg.data?.headings[0] ?? `第 ${page} 頁` })} title="加入書籤"><Bookmark size={14} /></button>
        <form className="ml-auto flex gap-1" onSubmit={(e) => { e.preventDefault(); if (q.trim()) hits.mutate(q.trim()) }}>
          <input className="input w-40" placeholder="搜尋教材全文" value={q} onChange={(e) => setQ(e.target.value)} />
          <button className="btn-ghost px-2"><Search size={14} /></button>
        </form>
      </div>
      <div className="flex min-h-0 flex-1">
        <div className="scroll-thin min-w-0 flex-1 overflow-auto bg-ink-950 p-3">
          <img key={page} src={`/api/materials/${mid}/pages/${page}/image?dpi=${zoom > 1.5 ? 180 : 110}`} alt={`第 ${page} 頁`}
            className="mx-auto rounded bg-white shadow-xl" style={{ width: `${zoom * 100}%`, maxWidth: `${zoom * 820}px` }} />
        </div>
        {split && (
          <aside className="scroll-thin hidden w-96 shrink-0 space-y-3 overflow-y-auto border-l border-ink-800 bg-ink-900 p-3 text-sm md:block">
            {hits.data && (
              <div>
                <div className="label mb-1">搜尋「{q}」：{hits.data.length} 頁</div>
                <ul className="max-h-48 space-y-1 overflow-y-auto">
                  {hits.data.map((h) => <li key={h.page_no}><button className="w-full rounded px-1 text-left text-xs hover:bg-ink-800" onClick={() => go(h.page_no)}>p.{h.page_no}：…{h.snippet}…</button></li>)}
                </ul>
              </div>
            )}
            {pg.data?.chapter && (
              <div className="rounded-lg bg-ink-850 p-2 text-xs">
                <div className="font-semibold">{pg.data.chapter.title}</div>
                {pg.data.chapter.video_start_sec != null && (
                  <a className="mt-1 flex items-center gap-1 text-brand-300 hover:underline" href={youtubeAt(PRESET_VIDEO_ID, pg.data.chapter.video_start_sec)} target="_blank" rel="noreferrer">
                    <PlayCircle size={13} />重新觀看影片講解：{pg.data.chapter.video_chapter_title}（章節起點 {fmtTime(pg.data.chapter.video_start_sec)}）
                  </a>
                )}
              </div>
            )}
            {pg.data && pg.data.figures.length > 0 && (
              <div>
                <div className="label mb-1">本頁電路圖</div>
                {pg.data.figures.map((f) => (
                  <Link key={f.id} to={`/figures/${f.id}`} className="mb-1 block rounded-lg border border-ink-700 p-1.5 text-xs hover:border-brand-500">
                    圖 {f.figure_index}：{f.component_list.filter((c) => c.type !== 'junction').map((c) => c.value_text ?? c.label ?? c.type).join('、')}
                    <span className={`ml-1 ${f.solver_status === 'ok' ? 'text-emerald-400' : 'text-ink-500'}`}>{f.solver_status === 'ok' ? '可求解' : f.solver_status}</span>
                  </Link>
                ))}
              </div>
            )}
            {pg.data && pg.data.terms.length > 0 && <div className="text-xs"><span className="label">術語：</span>{pg.data.terms.join('、')}</div>}
            <div>
              <div className="label mb-1 flex items-center gap-1"><StickyNote size={12} />筆記</div>
              {pageNotes.map((n) => (
                <div key={n.id} className="mb-1 flex items-start gap-1 rounded bg-ink-850 p-1.5 text-xs">
                  <span className="flex-1">{n.kind === 'bookmark' ? '🔖 ' : ''}{n.content}</span>
                  <button onClick={() => delNote.mutate(n.id)} className="text-ink-500 hover:text-rose-400"><Trash2 size={12} /></button>
                </div>
              ))}
              <form className="flex gap-1" onSubmit={(e) => { e.preventDefault(); if (note.trim()) addNote.mutate({ page_no: page, kind: 'note', content: note.trim() }) }}>
                <input className="input flex-1" value={note} onChange={(e) => setNote(e.target.value)} placeholder="在這一頁寫筆記" maxLength={2000} />
                <button className="btn-ghost px-2 text-xs">新增</button>
              </form>
            </div>
            {notes.data && notes.data.some((n) => n.kind === 'bookmark') && (
              <div>
                <div className="label mb-1">全部書籤</div>
                {notes.data.filter((n) => n.kind === 'bookmark').map((n) => <button key={n.id} className="block text-left text-xs text-brand-300 hover:underline" onClick={() => go(n.page_no)}>p.{n.page_no} {n.content}</button>)}
              </div>
            )}
            <details className="text-xs">
              <summary className="cursor-pointer text-ink-400">本頁擷取文字（{pg.data?.text_source === 'ocr' ? 'OCR' : '原生文字'}）</summary>
              <pre className="mt-1 whitespace-pre-wrap font-sans text-ink-300">{pg.data?.text}</pre>
            </details>
          </aside>
        )}
      </div>
    </div>
  )
}
