import { BookOpen, PlayCircle } from 'lucide-react'
import { Link } from 'react-router'
import { type FigureDetail, PRESET_VIDEO_ID, fmtTime, youtubeAt } from '../../lib/api'

const REVIEW_ZH = { UNCONFIRMED: '尚未人工確認', CONFIRMED: '已人工確認', REJECTED: '已退回（辨識錯誤）' } as const

/** Original crop + full citation (file, PDF page, printed page, chapter, video time, reliability). */
export default function FigureSource({ fig, compact = false }: { fig: FigureDetail; compact?: boolean }) {
  const src = fig.source
  return (
    <div className="space-y-2 text-xs">
      <img src={`/api/figures/${fig.id}/image`} alt="教材原圖" className="w-full rounded-lg bg-white" />
      <div className="space-y-0.5 text-ink-300">
        <div>教材：<span className="text-ink-100">{src.file_name}</span></div>
        <div>PDF 第 {src.pdf_page} 頁{src.printed_page && `（書上頁碼 ${src.printed_page}）`} · {src.chapter_code} {src.chapter_title}</div>
        {fig.caption && !compact && <div>圖說：{fig.caption}</div>}
        <div>辨識信心：{Math.round(fig.confidence * 100)}% · 狀態：
          <span className={fig.review_status === 'CONFIRMED' ? 'text-emerald-300' : fig.review_status === 'REJECTED' ? 'text-rose-300' : 'text-amber-300'}>{REVIEW_ZH[fig.review_status]}</span>
        </div>
      </div>
      <div className="flex flex-wrap gap-1">
        <Link className="btn-ghost px-2 py-1 text-xs" to={`/materials/${fig.material_id}/read?page=${fig.page_no}`}><BookOpen size={13} />回到教材原始頁面</Link>
        {src.video_start_sec != null && (
          <a className="btn-ghost px-2 py-1 text-xs" href={youtubeAt(PRESET_VIDEO_ID, src.video_start_sec)} target="_blank" rel="noreferrer">
            <PlayCircle size={13} />重新觀看影片講解
          </a>
        )}
      </div>
      {src.video_start_sec != null && (
        <div className="text-[11px] text-ink-400">
          影片「{src.video_chapter_title}」章節起點 {fmtTime(src.video_start_sec)}（提前 5 秒播放）。只知道章節時間，非精確講解時間點；對應可信度 {Math.round((src.video_mapping_confidence ?? 0) * 100)}%{src.video_mapping_note ? `，${src.video_mapping_note}` : ''}。
        </div>
      )}
    </div>
  )
}
