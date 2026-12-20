import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Download, Save, Shield, Sparkles, Upload } from 'lucide-react'
import { useEffect, useState } from 'react'
import { api } from '../../lib/api'

interface SettingsResp {
  user_name: string
  preferences: { ai_provider_mode: string; whisper_mode: string; default_question_mode: string; convert_simplified: boolean; usd_to_twd: number }
  environment: { bind_host: string; port: number; deepseek_configured: boolean; openai_configured: boolean; gemini_configured: boolean; whisper_local_model: string; whisper_device: string }
}

export default function SettingsPage() {
  const qc = useQueryClient()
  const q = useQuery({ queryKey: ['settings'], queryFn: () => api.get<SettingsResp>('/settings') })

  const [name, setName] = useState('')
  const [aiMode, setAiMode] = useState('auto')
  const [whisper, setWhisper] = useState('local')
  const [qmode, setQmode] = useState('standard')
  const [msg, setMsg] = useState<string | null>(null)

  useEffect(() => {
    if (q.data) {
      setName(q.data.user_name)
      setAiMode(q.data.preferences.ai_provider_mode)
      setWhisper(q.data.preferences.whisper_mode)
      setQmode(q.data.preferences.default_question_mode)
    }
  }, [q.data])

  const saveMut = useMutation({
    mutationFn: () => api.put('/settings', { user_name: name, preferences: { ai_provider_mode: aiMode, whisper_mode: whisper, default_question_mode: qmode } }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['settings'] }); qc.invalidateQueries({ queryKey: ['progress'] }); setMsg('設定已儲存！') },
  })
  const seedMut = useMutation({
    mutationFn: () => api.post<{ chapters: number }>('/demo/seed'),
    onSuccess: (d) => { qc.invalidateQueries(); setMsg(`已載入預設電學課程與範例資料（${d.chapters} 章節，費用 NT$0）！`) },
  })
  const restoreMut = useMutation({
    mutationFn: async (file: File) => {
      const json = JSON.parse(await file.text())
      return api.post('/backup/restore', json)
    },
    onSuccess: () => { qc.invalidateQueries(); setMsg('備份還原成功！') },
  })

  const env = q.data?.environment

  return (
    <div className="mx-auto max-w-4xl space-y-4 p-4">
      <div>
        <h1 className="text-xl font-bold">系統設定、備份還原與展示資料</h1>
        <p className="text-sm text-ink-400">管理個人偏好、一鍵建立展示課程，以及學習進度 JSON 備份。所有 API 金鑰僅存放於後端 `.env`，絕不顯示或傳送給前端。</p>
      </div>

      {msg && <div className="card border-emerald-500/40 bg-emerald-500/10 text-sm text-emerald-300">{msg}</div>}

      <div className="card space-y-3">
        <div className="font-semibold">學習與 AI 偏好</div>
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label className="label">學習者名稱</label>
            <input className="mt-1 w-full rounded-lg border border-ink-700 bg-ink-950 px-3 py-2 text-sm" value={name} onChange={(e) => setName(e.target.value)} />
          </div>
          <div>
            <label className="label">AI 提供者模式</label>
            <select className="mt-1 w-full rounded-lg border border-ink-700 bg-ink-950 px-3 py-2 text-sm" value={aiMode} onChange={(e) => setAiMode(e.target.value)}>
              <option value="auto">自動（有 Key 用 DeepSeek，無 Key 用 Mock 免費）</option>
              <option value="mock">強制 Mock（完全離線免費）</option>
              <option value="deepseek">優先使用 DeepSeek API</option>
            </select>
          </div>
          <div>
            <label className="label">預設語音轉錄模式</label>
            <select className="mt-1 w-full rounded-lg border border-ink-700 bg-ink-950 px-3 py-2 text-sm" value={whisper} onChange={(e) => setWhisper(e.target.value)}>
              <option value="local">模式 A：本機 faster-whisper（免費）</option>
              <option value="openai">模式 B：OpenAI whisper-1（執行前確認費用）</option>
            </select>
          </div>
          <div>
            <label className="label">預設出題模式</label>
            <select className="mt-1 w-full rounded-lg border border-ink-700 bg-ink-950 px-3 py-2 text-sm" value={qmode} onChange={(e) => setQmode(e.target.value)}>
              <option value="quick">Quick（快速）</option>
              <option value="standard">Standard（標準推薦）</option>
              <option value="deep">Deep（深度 14 題型）</option>
            </select>
          </div>
        </div>
        <button className="btn-primary text-sm" onClick={() => saveMut.mutate()} disabled={saveMut.isPending}>
          <Save size={15} />儲存設定
        </button>
      </div>

      <div className="card space-y-2.5">
        <div className="font-semibold flex items-center gap-1.5"><Shield size={16} className="text-emerald-400" />本機環境與金鑰安全狀態</div>
        {env && (
          <div className="grid gap-2 text-xs sm:grid-cols-2">
            <div className="rounded-lg border border-ink-800 bg-ink-950/60 p-2.5">綁定位址：<span className="font-mono text-emerald-300">{env.bind_host}:{env.port}</span>（僅本機）</div>
            <div className="rounded-lg border border-ink-800 bg-ink-950/60 p-2.5">本機 Whisper：<span className="font-mono">{env.whisper_local_model} ({env.whisper_device})</span></div>
            <div className="rounded-lg border border-ink-800 bg-ink-950/60 p-2.5">DEEPSEEK_API_KEY：{env.deepseek_configured ? <span className="text-emerald-400">已於 .env 設定</span> : <span className="text-ink-400">未設定（使用 Mock $0）</span>}</div>
            <div className="rounded-lg border border-ink-800 bg-ink-950/60 p-2.5">OPENAI_API_KEY：{env.openai_configured ? <span className="text-emerald-400">已於 .env 設定</span> : <span className="text-ink-400">未設定（使用本機 Whisper）</span>}</div>
          </div>
        )}
      </div>

      <div className="card flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="font-semibold">展示資料與學習進度備份</div>
          <p className="text-xs text-ink-400">可隨時匯出個人 XP、偏好與複習排程為 JSON，或一鍵重置／補齊預設課程。</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button className="btn-ghost text-xs" onClick={() => seedMut.mutate()} disabled={seedMut.isPending}>
            <Sparkles size={14} />一鍵建立展示資料
          </button>
          <a href="/api/backup/export" download="video-learning-lab-backup.json" className="btn-ghost text-xs">
            <Download size={14} />匯出進度備份
          </a>
          <label className="btn-ghost cursor-pointer text-xs">
            <Upload size={14} />還原備份 JSON
            <input type="file" accept=".json" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) restoreMut.mutate(f) }} />
          </label>
        </div>
      </div>
    </div>
  )
}
