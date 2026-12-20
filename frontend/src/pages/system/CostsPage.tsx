import { useMutation, useQuery } from '@tanstack/react-query'
import { Calculator } from 'lucide-react'
import { useState } from 'react'
import { api } from '../../lib/api'

interface CostSummary {
  total_usd: number; total_twd: number; usd_to_twd: number; total_input_tokens: number; total_output_tokens: number
  by_provider: { provider: string; calls: number; usd: number; tokens: number }[]
  by_category: { category: string; calls: number; usd: number }[]
  recent: { id: number; provider: string; model: string; category: string; input_tokens: number; output_tokens: number; estimated_cost_usd: number; estimated_cost_twd: number; cache_hit: boolean; created_at: string | null }[]
}

export default function CostsPage() {
  const sum = useQuery({ queryKey: ['costs'], queryFn: () => api.get<CostSummary>('/costs/summary') })

  const [mins, setMins] = useState(235)
  const [whisper, setWhisper] = useState<'local' | 'openai'>('local')
  const [chapters, setChapters] = useState(48)
  const [qmode, setQmode] = useState<'quick' | 'standard' | 'deep'>('standard')
  const [provider, setProvider] = useState<'mock' | 'deepseek'>('deepseek')

  const estMut = useMutation({
    mutationFn: () => api.post<{ stt_usd: number; llm_usd: number; total_usd: number; total_twd: number }>('/costs/estimate', {
      duration_minutes: mins, whisper_mode: whisper, chapters, question_mode: qmode, ai_provider: provider,
    }),
  })

  const d = sum.data

  return (
    <div className="mx-auto max-w-5xl space-y-4 p-4">
      <div>
        <h1 className="text-xl font-bold">API 成本追蹤與執行前估算</h1>
        <p className="text-sm text-ink-400">每次 AI 呼叫皆記錄 token、快取命中與美金／新台幣估算。預設 Mock 模式與本機 faster-whisper 皆為 NT$0。</p>
      </div>

      {d && (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="card"><div className="label">累計費用（USD）</div><div className="text-2xl font-bold text-brand-300">${d.total_usd.toFixed(4)}</div></div>
          <div className="card"><div className="label">累計費用（TWD）</div><div className="text-2xl font-bold">NT${d.total_twd.toFixed(2)}</div><div className="text-xs text-ink-400">匯率 1 USD = {d.usd_to_twd} TWD</div></div>
          <div className="card"><div className="label">Input Tokens</div><div className="text-2xl font-bold">{d.total_input_tokens.toLocaleString()}</div></div>
          <div className="card"><div className="label">Output Tokens</div><div className="text-2xl font-bold">{d.total_output_tokens.toLocaleString()}</div></div>
        </div>
      )}

      <div className="card space-y-3">
        <div className="font-semibold flex items-center gap-1.5"><Calculator size={16} className="text-brand-400" />長影片處理費用試算器</div>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <div>
            <label className="label">影片長度（分）</label>
            <input type="number" className="mt-1 w-full rounded border border-ink-700 bg-ink-950 px-2.5 py-1.5 text-sm" value={mins} onChange={(e) => setMins(Number(e.target.value))} />
          </div>
          <div>
            <label className="label">章節數</label>
            <input type="number" className="mt-1 w-full rounded border border-ink-700 bg-ink-950 px-2.5 py-1.5 text-sm" value={chapters} onChange={(e) => setChapters(Number(e.target.value))} />
          </div>
          <div>
            <label className="label">語音轉錄</label>
            <select className="mt-1 w-full rounded border border-ink-700 bg-ink-950 px-2 py-1.5 text-sm" value={whisper} onChange={(e) => setWhisper(e.target.value as 'local' | 'openai')}>
              <option value="local">本機 Whisper ($0)</option>
              <option value="openai">OpenAI whisper-1</option>
            </select>
          </div>
          <div>
            <label className="label">出題深度</label>
            <select className="mt-1 w-full rounded border border-ink-700 bg-ink-950 px-2 py-1.5 text-sm" value={qmode} onChange={(e) => setQmode(e.target.value as 'quick' | 'standard' | 'deep')}>
              <option value="quick">Quick</option>
              <option value="standard">Standard</option>
              <option value="deep">Deep</option>
            </select>
          </div>
          <div>
            <label className="label">AI 提供者</label>
            <select className="mt-1 w-full rounded border border-ink-700 bg-ink-950 px-2 py-1.5 text-sm" value={provider} onChange={(e) => setProvider(e.target.value as 'mock' | 'deepseek')}>
              <option value="deepseek">DeepSeek API</option>
              <option value="mock">Mock 本機 ($0)</option>
            </select>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <button className="btn-primary text-xs" onClick={() => estMut.mutate()}>試算預估費用</button>
          {estMut.data && (
            <span className="text-sm text-brand-300">
              預估總費用：<strong>US${estMut.data.total_usd.toFixed(4)}（約 NT${estMut.data.total_twd.toFixed(1)}）</strong>
              （語音 ${estMut.data.stt_usd.toFixed(4)} ＋ LLM ${estMut.data.llm_usd.toFixed(4)}）
            </span>
          )}
        </div>
      </div>

      {d && d.recent.length > 0 && (
        <div className="card space-y-2 overflow-x-auto">
          <div className="font-semibold text-sm">最近呼叫紀錄</div>
          <table className="w-full text-left text-xs">
            <thead className="border-b border-ink-800 text-ink-400">
              <tr><th className="py-1.5">Provider</th><th>模型</th><th>類別</th><th>Tokens (In/Out)</th><th>快取</th><th>USD</th><th>TWD</th></tr>
            </thead>
            <tbody className="divide-y divide-ink-800/70">
              {d.recent.map((r) => (
                <tr key={r.id}>
                  <td className="py-1.5 font-mono">{r.provider}</td>
                  <td>{r.model}</td>
                  <td>{r.category}</td>
                  <td className="font-mono">{r.input_tokens}/{r.output_tokens}</td>
                  <td>{r.cache_hit ? '命中' : '—'}</td>
                  <td className="font-mono">${r.estimated_cost_usd.toFixed(5)}</td>
                  <td className="font-mono">NT${r.estimated_cost_twd.toFixed(2)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}
