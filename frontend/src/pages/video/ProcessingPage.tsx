import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { AlertTriangle, CheckCircle2, Pause, Play, RefreshCw, XCircle } from 'lucide-react'
import { useState } from 'react'
import { api } from '../../lib/api'

interface JobStep { id: number; key: string; name_zh: string; status: string; progress: number; message: string | null }
interface JobItem {
  id: number; video_id: number; video_title: string; status: string; current_step: string; progress: number
  message: string | null; error: string | null
  needs_confirmation: { provider: string; model: string; duration_minutes: number; estimated_cost_usd: number; estimated_cost_twd: number; message: string } | null
  steps: JobStep[]
}
interface CourseBrief { id: number; title: string; videos: { id: number; title: string }[] }

export default function ProcessingPage() {
  const qc = useQueryClient()
  const [videoId, setVideoId] = useState<number>(0)
  const [whisperMode, setWhisperMode] = useState<'local' | 'openai'>('local')
  const [qMode, setQMode] = useState<'quick' | 'standard' | 'deep'>('standard')

  const courses = useQuery({ queryKey: ['courses'], queryFn: () => api.get<{ courses: CourseBrief[] }>('/courses') })
  const jobs = useQuery({
    queryKey: ['jobs'],
    queryFn: () => api.get<{ jobs: JobItem[] }>('/jobs'),
    refetchInterval: 2500,
  })

  const allVideos = (courses.data?.courses ?? []).flatMap((c) => c.videos.map((v) => ({ id: v.id, label: `${c.title} — ${v.title}` })))
  const selectedVid = videoId || allVideos[0]?.id || 0

  const startMut = useMutation({
    mutationFn: () => api.post('/jobs/start', { video_id: selectedVid, whisper_mode: whisperMode, question_mode: qMode, chapter_limit: 4 }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['jobs'] }),
  })
  const actMut = useMutation({
    mutationFn: ({ id, action }: { id: number; action: 'pause' | 'resume' | 'cancel' | 'confirm' }) => api.post(`/jobs/${id}/${action}`),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['jobs'] }),
  })

  return (
    <div className="mx-auto max-w-5xl space-y-4 p-4">
      <div>
        <h1 className="text-xl font-bold">處理中心（可斷點續跑）</h1>
        <p className="text-sm text-ink-400">管理語音轉錄、逐字稿清理、AI 概念分析與題目生成任務。支援暫停、續跑、取消；雲端 Whisper 會在送出前顯示預估費用並要求確認。</p>
      </div>

      <div className="card space-y-3">
        <div className="font-semibold">建立新處理任務</div>
        <div className="grid gap-3 md:grid-cols-3">
          <div>
            <label className="label">選擇影片</label>
            <select className="mt-1 w-full rounded-lg border border-ink-700 bg-ink-950 px-3 py-2 text-sm" value={selectedVid} onChange={(e) => setVideoId(Number(e.target.value))}>
              {allVideos.length === 0 ? <option value={0}>請先匯入課程或載入預設課程</option> : allVideos.map((v) => <option key={v.id} value={v.id}>{v.label}</option>)}
            </select>
          </div>
          <div>
            <label className="label">語音轉錄模式</label>
            <select className="mt-1 w-full rounded-lg border border-ink-700 bg-ink-950 px-3 py-2 text-sm" value={whisperMode} onChange={(e) => setWhisperMode(e.target.value as 'local' | 'openai')}>
              <option value="local">模式 A：本機 faster-whisper（免費）</option>
              <option value="openai">模式 B：OpenAI whisper-1（須費用確認）</option>
            </select>
          </div>
          <div>
            <label className="label">出題深度模式</label>
            <select className="mt-1 w-full rounded-lg border border-ink-700 bg-ink-950 px-3 py-2 text-sm" value={qMode} onChange={(e) => setQMode(e.target.value as 'quick' | 'standard' | 'deep')}>
              <option value="quick">Quick（快速體驗）</option>
              <option value="standard">Standard（標準推薦）</option>
              <option value="deep">Deep（深度 14 題型）</option>
            </select>
          </div>
        </div>
        <button className="btn-primary" onClick={() => startMut.mutate()} disabled={!selectedVid || startMut.isPending}>
          <Play size={15} />啟動處理流程
        </button>
      </div>

      <div className="space-y-3">
        {(jobs.data?.jobs ?? []).length === 0 ? (
          <div className="card text-center text-sm text-ink-400">目前沒有背景任務。</div>
        ) : (
          (jobs.data?.jobs ?? []).map((j) => (
            <div key={j.id} className="card space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="font-semibold">#{j.id} · {j.video_title}</div>
                  <div className="text-xs text-ink-400">狀態：<span className="font-mono text-brand-300">{j.status}</span> · {j.message}</div>
                </div>
                <div className="flex gap-1.5">
                  {j.status === 'RUNNING' && <button className="btn-ghost text-xs" onClick={() => actMut.mutate({ id: j.id, action: 'pause' })}><Pause size={13} />暫停</button>}
                  {j.status === 'PAUSED' && <button className="btn-primary text-xs" onClick={() => actMut.mutate({ id: j.id, action: 'resume' })}><RefreshCw size={13} />續跑</button>}
                  {['PENDING', 'RUNNING', 'PAUSED', 'NEEDS_CONFIRMATION'].includes(j.status) && (
                    <button className="btn-ghost text-xs text-rose-400" onClick={() => actMut.mutate({ id: j.id, action: 'cancel' })}><XCircle size={13} />取消</button>
                  )}
                </div>
              </div>

              <div className="h-2 overflow-hidden rounded bg-ink-800">
                <div className="h-full bg-brand-500 transition-all" style={{ width: `${Math.round(j.progress * 100)}%` }} />
              </div>

              {j.status === 'NEEDS_CONFIRMATION' && j.needs_confirmation && (
                <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-sm">
                  <div className="flex items-center gap-1.5 font-semibold text-amber-300">
                    <AlertTriangle size={16} />雲端語音轉錄費用確認
                  </div>
                  <p className="mt-1 text-xs text-amber-100">{j.needs_confirmation.message}</p>
                  <div className="mt-2 flex gap-2">
                    <button className="btn-primary text-xs" onClick={() => actMut.mutate({ id: j.id, action: 'confirm' })}>
                      我已了解預估費用，確認執行
                    </button>
                    <button className="btn-ghost text-xs" onClick={() => actMut.mutate({ id: j.id, action: 'cancel' })}>取消並改用本機免費模式</button>
                  </div>
                </div>
              )}

              <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
                {j.steps.map((s) => (
                  <div key={s.id} className="rounded-lg border border-ink-800 bg-ink-950/60 p-2 text-xs">
                    <div className="flex items-center justify-between gap-1">
                      <span className="font-medium">{s.name_zh}</span>
                      {s.status === 'DONE' && <CheckCircle2 size={14} className="text-emerald-400" />}
                    </div>
                    <div className="mt-1 font-mono text-[11px] text-ink-400">{s.status}</div>
                  </div>
                ))}
              </div>
              {j.error && <div className="text-xs text-rose-400">錯誤：{j.error}</div>}
            </div>
          ))
        )}
      </div>
    </div>
  )
}
