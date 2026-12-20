import { useQuery } from '@tanstack/react-query'
import { CheckCircle2, RefreshCw, XCircle } from 'lucide-react'
import { api } from '../lib/api'

interface Tool { installed: boolean; path?: string | null; version: string | null; error?: string }
interface Diag {
  app_version: string; yt_dlp: Tool; yt_dlp_ejs: boolean; deno: Tool; ffmpeg: Tool; ffprobe: Tool
  disk: { free_gb: number; total_gb: number }
  providers: { deepseek_configured: boolean; deepseek_model: string; openai_configured: boolean; gemini_configured: boolean; ai_provider: string }
  whisper: { mode: string; model: string; device: string; compute_type: string }
}

const INSTALL: Record<string, string> = {
  deno: 'winget install DenoLand.Deno',
  ffmpeg: 'winget install Gyan.FFmpeg',
  ffprobe: 'winget install Gyan.FFmpeg',
  yt_dlp_ejs: '.venv\\Scripts\\python -m pip install -U "yt-dlp[default]"',
}

function Row({ name, ok, detail, fix }: { name: string; ok: boolean; detail: string; fix?: string }) {
  return (
    <tr className="border-t border-ink-800">
      <td className="py-2">{ok ? <CheckCircle2 size={16} className="text-emerald-400" /> : <XCircle size={16} className="text-rose-400" />}</td>
      <td className="font-medium">{name}</td>
      <td className="text-ink-300">{detail}{!ok && fix && <div className="mt-0.5 font-mono text-xs text-amber-300">安裝：{fix}</div>}</td>
    </tr>
  )
}

export default function Diagnostics() {
  const q = useQuery({ queryKey: ['diagnostics'], queryFn: () => api.get<Diag>('/system/diagnostics') })
  const d = q.data
  return (
    <div className="mx-auto max-w-4xl space-y-4 p-4">
      <div className="flex items-center justify-between">
        <h1 className="text-xl font-bold">系統診斷</h1>
        <button className="btn-ghost" onClick={() => q.refetch()}><RefreshCw size={14} className={q.isFetching ? 'animate-spin' : ''} />重新檢查</button>
      </div>
      {q.isError && <div className="card text-rose-300">無法連線到後端：{String(q.error)}</div>}
      {d && (
        <>
          <div className="card">
            <table className="w-full text-left text-sm">
              <tbody>
                <Row name="yt-dlp" ok={d.yt_dlp.installed} detail={d.yt_dlp.version ?? '未安裝'} />
                <Row name="yt-dlp EJS（YouTube JS 挑戰）" ok={d.yt_dlp_ejs} detail={d.yt_dlp_ejs ? '已安裝' : '未安裝：部分 YouTube 影片可能無法取得字幕'} fix={INSTALL.yt_dlp_ejs} />
                <Row name="Deno（JavaScript runtime）" ok={d.deno.installed} detail={d.deno.version ?? '未安裝：yt-dlp 需要它處理 YouTube 的 JS 挑戰'} fix={INSTALL.deno} />
                <Row name="FFmpeg" ok={d.ffmpeg.installed} detail={d.ffmpeg.version ?? '未安裝'} fix={INSTALL.ffmpeg} />
                <Row name="FFprobe" ok={d.ffprobe.installed} detail={d.ffprobe.version ?? '未安裝'} fix={INSTALL.ffprobe} />
                <Row name="磁碟空間" ok={d.disk.free_gb > 5} detail={`可用 ${d.disk.free_gb} GB / 共 ${d.disk.total_gb} GB（4 小時影片音訊約需 0.5–1 GB）`} />
              </tbody>
            </table>
          </div>
          <div className="card text-sm">
            <div className="mb-2 font-semibold">AI 服務（金鑰只存在後端 .env，這裡只顯示是否已設定）</div>
            <ul className="space-y-1 text-ink-300">
              <li>DeepSeek：{d.providers.deepseek_configured ? `已設定（模型 ${d.providers.deepseek_model}）` : '未設定 → 使用 Mock AI（示範模式）'}</li>
              <li>OpenAI（whisper-1 雲端轉錄，選用）：{d.providers.openai_configured ? '已設定' : '未設定（本機 faster-whisper 仍可使用）'}</li>
              <li>Gemini Vision（選用）：{d.providers.gemini_configured ? '已設定' : '未設定'}</li>
              <li>本機語音辨識：faster-whisper {d.whisper.model} · {d.whisper.device} · {d.whisper.compute_type}</li>
            </ul>
          </div>
        </>
      )}
    </div>
  )
}
