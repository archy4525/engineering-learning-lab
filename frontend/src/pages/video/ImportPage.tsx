import { useMutation, useQueryClient } from '@tanstack/react-query'
import { FileText, Sparkles, Upload, Video } from 'lucide-react'
import { useState } from 'react'
import { useNavigate } from 'react-router'
import { api } from '../../lib/api'

export default function ImportPage() {
  const qc = useQueryClient()
  const nav = useNavigate()
  const [tab, setTab] = useState<'youtube' | 'text' | 'upload'>('youtube')

  // YouTube state
  const [ytUrl, setYtUrl] = useState('https://www.youtube.com/watch?v=zhL1567ebgo')
  const [ytTitle, setYtTitle] = useState('')
  const [ytTimeline, setYtTimeline] = useState('')

  // Subtitle/text state
  const [txtTitle, setTxtTitle] = useState('歐姆定律與串並聯筆記')
  const [txtContent, setTxtContent] = useState('00:00 歐姆定律定義為 V = I × R，12 V 電源接 4 Ω 電阻時電流為 3 A。\n00:15 串聯電路等效電阻直接相加，例如 20 Ω 串聯 30 Ω 等於 50 Ω。\n00:30 並聯電路兩顆 10 Ω 電阻並聯，等效電阻為 5 Ω。')
  const [convertTw, setConvertTw] = useState(true)

  // File upload state
  const [file, setFile] = useState<File | null>(null)
  const [uploadTitle, setUploadTitle] = useState('')
  const [msg, setMsg] = useState<string | null>(null)

  const presetMut = useMutation({
    mutationFn: () => api.post<{ course_id: number; chapters: number }>('/courses/preset/electrical?with_demo=true'),
    onSuccess: (d) => {
      qc.invalidateQueries({ queryKey: ['courses'] })
      setMsg(`已建立預設電學課程（共 ${d.chapters} 個章節與範例題庫）！`)
      setTimeout(() => nav('/courses'), 800)
    },
  })

  const ytMut = useMutation({
    mutationFn: () => api.post<{ course_id: number; chapters: number }>('/videos/import/youtube', {
      url: ytUrl,
      title: ytTitle.trim() || undefined,
      description_timeline: ytTimeline.trim() || undefined,
    }),
    onSuccess: (d) => {
      qc.invalidateQueries({ queryKey: ['courses'] })
      setMsg(`YouTube 課程匯入成功（${d.chapters} 個章節）！`)
      setTimeout(() => nav('/courses'), 700)
    },
  })

  const txtMut = useMutation({
    mutationFn: () => api.post<{ course_id: number; segments: number; chapters: number }>('/videos/import/text', {
      title: txtTitle,
      content: txtContent,
      format: 'auto',
      convert_simplified: convertTw,
    }),
    onSuccess: (d) => {
      qc.invalidateQueries({ queryKey: ['courses'] })
      setMsg(`已匯入 ${d.segments} 段逐字稿並分成 ${d.chapters} 個章節！`)
      setTimeout(() => nav('/courses'), 700)
    },
  })

  const uploadMut = useMutation({
    mutationFn: async () => {
      if (!file) throw new Error('請先選擇檔案')
      const fd = new FormData()
      fd.append('file', file)
      fd.append('title', uploadTitle || file.name)
      fd.append('convert_simplified', String(convertTw))
      const res = await fetch('/api/videos/import/upload', { method: 'POST', body: fd })
      if (!res.ok) throw new Error(await res.text())
      return res.json()
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['courses'] })
      setMsg('本機檔案上傳匯入成功！')
      setTimeout(() => nav('/courses'), 700)
    },
  })

  return (
    <div className="mx-auto max-w-4xl space-y-4 p-4">
      <div>
        <h1 className="text-xl font-bold">匯入影片與教材文字</h1>
        <p className="text-sm text-ink-400">支援 YouTube 網址、SRT／VTT 字幕、純文字逐字稿或本機影片音訊（簡體字幕可自動透過 OpenCC 轉繁體）。</p>
      </div>

      <div className="card border-brand-500/40 bg-brand-500/5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-1.5 font-semibold text-brand-300">
              <Sparkles size={16} />一鍵載入預設長影片課程（0 元展示資料）
            </div>
            <p className="mt-0.5 text-xs text-ink-300">
              《一部影片以最簡單的方式學會電學》（03:55:18，48 個教學章節＋開場結尾、範例逐字稿、知識地圖與 14 題型驗證題庫）。
            </p>
          </div>
          <button className="btn-primary" onClick={() => presetMut.mutate()} disabled={presetMut.isPending}>
            {presetMut.isPending ? '載入中…' : '一鍵建立預設課程'}
          </button>
        </div>
      </div>

      {msg && <div className="card border-emerald-500/40 bg-emerald-500/10 text-sm text-emerald-300">{msg}</div>}
      {(presetMut.error || ytMut.error || txtMut.error || uploadMut.error) && (
        <div className="card border-rose-500/40 bg-rose-500/10 text-sm text-rose-300">
          {String((presetMut.error || ytMut.error || txtMut.error || uploadMut.error)?.message ?? '匯入失敗')}
        </div>
      )}

      <div className="flex gap-2">
        <button className={tab === 'youtube' ? 'btn-primary' : 'btn-ghost'} onClick={() => setTab('youtube')}><Video size={15} />YouTube 網址</button>
        <button className={tab === 'text' ? 'btn-primary' : 'btn-ghost'} onClick={() => setTab('text')}><FileText size={15} />貼上字幕／文字</button>
        <button className={tab === 'upload' ? 'btn-primary' : 'btn-ghost'} onClick={() => setTab('upload')}><Upload size={15} />上傳本機檔案</button>
      </div>

      {tab === 'youtube' && (
        <div className="card space-y-3">
          <div>
            <label className="label">YouTube 影片網址或 ID</label>
            <input className="mt-1 w-full rounded-lg border border-ink-700 bg-ink-950 px-3 py-2 text-sm" value={ytUrl} onChange={(e) => setYtUrl(e.target.value)} placeholder="https://www.youtube.com/watch?v=..." />
          </div>
          <div>
            <label className="label">自訂課程標題（選填，留空則自動讀取）</label>
            <input className="mt-1 w-full rounded-lg border border-ink-700 bg-ink-950 px-3 py-2 text-sm" value={ytTitle} onChange={(e) => setYtTitle(e.target.value)} placeholder="例如：電路學入門" />
          </div>
          <div>
            <label className="label">章節時間軸（選填，支援 00:00 章節名稱 格式）</label>
            <textarea rows={4} className="mt-1 w-full rounded-lg border border-ink-700 bg-ink-950 px-3 py-2 text-sm font-mono" value={ytTimeline} onChange={(e) => setYtTimeline(e.target.value)} placeholder={"00:00 開場\n01:21 電壓、電流與電阻\n04:43 電阻網路"} />
          </div>
          <button className="btn-primary" onClick={() => ytMut.mutate()} disabled={ytMut.isPending || !ytUrl.trim()}>
            {ytMut.isPending ? '匯入中…' : '匯入 YouTube 影片'}
          </button>
        </div>
      )}

      {tab === 'text' && (
        <div className="card space-y-3">
          <div>
            <label className="label">課程標題</label>
            <input className="mt-1 w-full rounded-lg border border-ink-700 bg-ink-950 px-3 py-2 text-sm" value={txtTitle} onChange={(e) => setTxtTitle(e.target.value)} />
          </div>
          <div>
            <label className="label">貼上 SRT、VTT 或純文字逐字稿</label>
            <textarea rows={7} className="mt-1 w-full rounded-lg border border-ink-700 bg-ink-950 px-3 py-2 text-sm font-mono" value={txtContent} onChange={(e) => setTxtContent(e.target.value)} />
          </div>
          <label className="flex items-center gap-2 text-xs text-ink-300">
            <input type="checkbox" checked={convertTw} onChange={(e) => setConvertTw(e.target.checked)} />
            自動將簡體中文透過 OpenCC 轉換為台灣繁體術語
          </label>
          <button className="btn-primary" onClick={() => txtMut.mutate()} disabled={txtMut.isPending || !txtTitle.trim() || !txtContent.trim()}>
            {txtMut.isPending ? '解析中…' : '解析並建立課程'}
          </button>
        </div>
      )}

      {tab === 'upload' && (
        <div className="card space-y-3">
          <div>
            <label className="label">選擇檔案（.srt / .vtt / .txt / .mp4 / .mp3 / .wav / .m4a）</label>
            <input type="file" className="mt-1 block w-full text-sm text-ink-300" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
          </div>
          <div>
            <label className="label">課程標題（選填）</label>
            <input className="mt-1 w-full rounded-lg border border-ink-700 bg-ink-950 px-3 py-2 text-sm" value={uploadTitle} onChange={(e) => setUploadTitle(e.target.value)} placeholder="留空使用檔名" />
          </div>
          <label className="flex items-center gap-2 text-xs text-ink-300">
            <input type="checkbox" checked={convertTw} onChange={(e) => setConvertTw(e.target.checked)} />
            字幕自動簡轉繁（OpenCC）
          </label>
          <button className="btn-primary" onClick={() => uploadMut.mutate()} disabled={uploadMut.isPending || !file}>
            {uploadMut.isPending ? '上傳中…' : '上傳並匯入'}
          </button>
        </div>
      )}
    </div>
  )
}
