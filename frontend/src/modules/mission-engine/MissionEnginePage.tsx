import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { CheckCircle2, Cloud, Download, FolderOpen, ShieldCheck, Sparkles, Upload } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router'
import { api } from '../../lib/api'
import { ALL_BUILTIN_DEVICES } from '../disassembly-lab/devices'
import { DESKTOP_PC_DEVICE } from '../disassembly-lab/devices/desktopPc'

const ALL_DEV = ALL_BUILTIN_DEVICES

interface MissionsResp {
  supported_types: string[]
  custom_missions: { id: number; mission_code: string; device_key: string; title: string; mission_type: string; difficulty: number; xp_reward: number; validation_status: string; definition: Record<string, unknown> }[]
}
interface CloudStatusResp {
  app_mode: string
  supabase_configured: boolean
  gdrive_configured: boolean
  streamlit_ready: boolean
  note: string
}

export default function MissionEnginePage() {
  const qc = useQueryClient()
  const missionsQ = useQuery({ queryKey: ['eng-missions'], queryFn: () => api.get<MissionsResp>('/engineering/missions') })
  const cloudQ = useQuery({ queryKey: ['eng-cloud'], queryFn: () => api.get<CloudStatusResp>('/engineering/cloud/status') })

  const [deviceId, setDeviceId] = useState('desktop_pc')
  const dev = ALL_DEV.find((d) => d.id === deviceId) ?? DESKTOP_PC_DEVICE
  const [partId, setPartId] = useState('ram_01')
  const [mType, setMType] = useState('DISASSEMBLE')
  const [diff, setDiff] = useState(2)
  const [excerpt, setExcerpt] = useState('')
  const [gdriveUrl, setGdriveUrl] = useState('')
  const [msg, setMsg] = useState<string | null>(null)

  const genMut = useMutation({
    mutationFn: () => {
      const part = dev.parts.find((p) => p.id === partId) ?? dev.parts[0]
      return api.post<{ mission: { mission_id: string; title: string } }>('/engineering/missions/generate', {
        device_key: dev.id, mission_type: mType, target_part_id: part.id, target_part_name: part.nameZh, difficulty: diff, source_excerpt: excerpt,
      })
    },
    onSuccess: (d) => {
      qc.invalidateQueries({ queryKey: ['eng-missions'] })
      setMsg(`已生成結構化 JSON 任務「${d.mission.mission_id} · ${d.mission.title}」並通過 Schema 驗證，已可於 3D 實驗室遊玩！`)
    },
  })

  const importJsonMut = useMutation({
    mutationFn: async (file: File) => {
      const body = JSON.parse(await file.text())
      return api.post<{ imported_courses: number; imported_questions: number; imported_missions: number }>('/engineering/import/analysis-json', body)
    },
    onSuccess: (d) => {
      qc.invalidateQueries()
      setMsg(`已匯入本機分析 JSON（課程 ${d.imported_courses}、題目 ${d.imported_questions}、任務 ${d.imported_missions}），無須雲端跑 Whisper！`)
    },
  })

  const gdriveMut = useMutation({
    mutationFn: () => api.post<{ ok: boolean; message: string }>('/engineering/cloud/gdrive/import', { source: gdriveUrl }),
    onSuccess: (d) => setMsg(d.message),
    onError: (e) => setMsg(`Google Drive 匯入提示：${e instanceof Error ? e.message : String(e)}`),
  })

  const supaMut = useMutation({
    mutationFn: () => api.post<{ ok: boolean; message: string }>('/engineering/cloud/supabase/sync'),
    onSuccess: (d) => setMsg(d.message),
  })

  return (
    <div className="mx-auto max-w-6xl space-y-4 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-xl font-bold">AI 實作任務引擎 & 雲端／離線資料整合</h1>
          <p className="text-sm text-ink-400">以受限 JSON Schema 生成 3D 實作關卡（絕不執行 AI 程式碼），並支援本機分析 JSON 匯入、Supabase 永久儲存與 Google Drive 私人教材／模型掛載。</p>
        </div>
        <Link to="/disassembly-lab" className="btn-primary text-xs">前往 3D 實驗室挑戰任務 →</Link>
      </div>

      {msg && <div className="card border-emerald-500/40 bg-emerald-500/10 text-sm text-emerald-200 flex items-center gap-2"><CheckCircle2 size={16} />{msg}</div>}

      {/* Mission Generator */}
      <div className="card space-y-3">
        <div className="font-semibold flex items-center gap-1.5"><Sparkles size={16} className="text-brand-400" />自動產生結構化 3D 實作任務（支援 32 種 mission_type）</div>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <label className="label">目標設備</label>
            <select className="mt-1 w-full rounded-lg border border-ink-700 bg-ink-950 px-2.5 py-1.5 text-sm" value={deviceId} onChange={(e) => {
              setDeviceId(e.target.value)
              const d = ALL_DEV.find((x) => x.id === e.target.value)
              if (d?.parts[0]) setPartId(d.parts[0].id)
            }}>
              {ALL_DEV.map((d) => <option key={d.id} value={d.id}>{d.nameZh}</option>)}
            </select>
          </div>
          <div>
            <label className="label">目標零件</label>
            <select className="mt-1 w-full rounded-lg border border-ink-700 bg-ink-950 px-2.5 py-1.5 text-sm" value={partId} onChange={(e) => setPartId(e.target.value)}>
              {dev.parts.map((p) => <option key={p.id} value={p.id}>{p.nameZh}</option>)}
            </select>
          </div>
          <div>
            <label className="label">任務類型 (mission_type)</label>
            <select className="mt-1 w-full rounded-lg border border-ink-700 bg-ink-950 px-2.5 py-1.5 text-sm" value={mType} onChange={(e) => setMType(e.target.value)}>
              {(missionsQ.data?.supported_types ?? ['DISASSEMBLE', 'REASSEMBLE', 'IDENTIFY_PART', 'CONNECT_CABLE', 'REPLACE_PART']).map((t) => <option key={t} value={t}>{t}</option>)}
            </select>
          </div>
          <div>
            <label className="label">難度 (1–5)</label>
            <input type="number" min={1} max={5} className="mt-1 w-full rounded-lg border border-ink-700 bg-ink-950 px-2.5 py-1.5 text-sm" value={diff} onChange={(e) => setDiff(Number(e.target.value))} />
          </div>
        </div>
        <div>
          <label className="label">來源教材／影片摘錄（選填）</label>
          <input className="mt-1 w-full rounded-lg border border-ink-700 bg-ink-950 px-3 py-1.5 text-sm" value={excerpt} onChange={(e) => setExcerpt(e.target.value)} placeholder="貼上教材重點句以記錄 source_references…" />
        </div>
        <button className="btn-primary text-sm" onClick={() => genMut.mutate()} disabled={genMut.isPending}>
          <ShieldCheck size={15} />生成並驗證結構化 JSON 任務（NT$0）
        </button>
      </div>

      {/* Generated Missions List */}
      {(missionsQ.data?.custom_missions ?? []).length > 0 && (
        <div className="card space-y-2">
          <div className="font-semibold text-sm">已儲存的驗證任務（{missionsQ.data!.custom_missions.length} 筆）</div>
          <div className="grid gap-2 md:grid-cols-2">
            {missionsQ.data!.custom_missions.map((m) => (
              <div key={m.id} className="rounded-lg border border-ink-800 bg-ink-950/60 p-2.5 text-xs space-y-1">
                <div className="flex items-center justify-between">
                  <span className="font-mono text-brand-400">{m.mission_code}</span>
                  <span className="badge bg-emerald-500/20 text-emerald-300">{m.validation_status} · +{m.xp_reward} XP</span>
                </div>
                <div className="font-semibold text-sm">{m.title}</div>
                <div className="text-ink-400">設備：{m.device_key} · 類型：{m.mission_type}</div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Local-to-Cloud JSON, Supabase & Google Drive Panel */}
      <div className="card space-y-3 border-sky-500/30">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="font-semibold flex items-center gap-1.5"><Cloud size={16} className="text-sky-400" />本機／Streamlit 雲端模式與容量管理</div>
          {cloudQ.data && (
            <span className="badge bg-sky-500/20 text-sky-300">目前模式：{cloudQ.data.app_mode === 'cloud' ? '雲端模式 (Cloud)' : '本機模式 (Local)'}</span>
          )}
        </div>
        <p className="text-xs text-ink-400">
          大型影片與 Whisper 辨識僅於本機電腦執行，完成後匯出輕量 JSON 即可上傳至 Streamlit Community Cloud；私人教材與 3D 模型可透過 Google Drive API 掛載，學習紀錄可永久同步至 Supabase。
        </p>

        <div className="grid gap-3 md:grid-cols-3">
          <div className="rounded-xl border border-ink-800 bg-ink-950/60 p-3 space-y-2 text-xs">
            <div className="font-semibold">1. 本機分析 JSON 匯出／匯入</div>
            <div className="flex flex-wrap gap-1.5">
              <a href="/api/engineering/export/analysis-json" download="engineering-lab-analysis.json" className="btn-ghost px-2.5 py-1 text-xs">
                <Download size={13} />匯出輕量 JSON
              </a>
              <label className="btn-primary cursor-pointer px-2.5 py-1 text-xs">
                <Upload size={13} />匯入 JSON 成果
                <input type="file" accept=".json" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) importJsonMut.mutate(f) }} />
              </label>
            </div>
          </div>

          <div className="rounded-xl border border-ink-800 bg-ink-950/60 p-3 space-y-2 text-xs">
            <div className="font-semibold flex items-center gap-1"><FolderOpen size={13} />2. Google Drive 私人教材／模型</div>
            <input className="w-full rounded border border-ink-700 bg-ink-900 px-2 py-1 text-xs" value={gdriveUrl} onChange={(e) => setGdriveUrl(e.target.value)} placeholder="貼上 Drive 檔案 ID 或分享連結…" />
            <button className="btn-ghost w-full py-1 text-xs" onClick={() => gdriveMut.mutate()} disabled={!gdriveUrl.trim()}>解析並掛載 Drive 資源</button>
          </div>

          <div className="rounded-xl border border-ink-800 bg-ink-950/60 p-3 space-y-2 text-xs">
            <div className="font-semibold">3. Supabase 永久資料庫同步</div>
            <div className="text-ink-400">狀態：{cloudQ.data?.supabase_configured ? <span className="text-emerald-400">已連線 Supabase</span> : '本機 SQLite（於 .env 設定 SUPABASE_URL 即可啟用雲端同步）'}</div>
            <button className="btn-ghost w-full py-1 text-xs" onClick={() => supaMut.mutate()}>測試／同步至 Supabase</button>
          </div>
        </div>
      </div>
    </div>
  )
}
