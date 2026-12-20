// Thin fetch wrapper. All requests go to the local backend through the Vite proxy (/api → 127.0.0.1:8000).

export class ApiError extends Error {
  status: number
  constructor(status: number, message: string) { super(message); this.status = status }
}

async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  const res = await fetch(`/api${path}`, {
    method,
    headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  if (!res.ok) {
    let msg = `${res.status} ${res.statusText}`
    try {
      const j = await res.json()
      msg = typeof j.detail === 'string' ? j.detail : JSON.stringify(j.detail ?? j)
    } catch { /* non-JSON error body */ }
    throw new ApiError(res.status, msg)
  }
  return res.json() as Promise<T>
}

export const api = {
  get: <T>(p: string) => request<T>('GET', p),
  post: <T>(p: string, b?: unknown) => request<T>('POST', p, b ?? {}),
  put: <T>(p: string, b: unknown) => request<T>('PUT', p, b),
  del: <T>(p: string) => request<T>('DELETE', p),
}

export const youtubeAt = (videoId: string, sec: number) =>
  `https://www.youtube.com/watch?v=${videoId}&t=${Math.max(0, Math.floor(sec - 5))}s`

export const PRESET_VIDEO_ID = 'zhL1567ebgo'

export function fmtTime(sec: number | null | undefined): string {
  if (sec == null || !Number.isFinite(sec)) return '—'
  const s = Math.floor(sec)
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), r = s % 60
  return h ? `${h}:${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}` : `${m}:${String(r).padStart(2, '0')}`
}

// ------------------------------------------------------------------ shared response types
export interface ChapterReport {
  id: number; code: string; title: string; start_page: number; end_page: number; printed_page: string | null
  part: string | null; stats: Record<string, number>
  suitability: { wiring_game?: boolean; labeling_game?: boolean; dynamic_simulation?: boolean; reasons?: string[] }
  video_chapter_title: string | null; video_start_sec: number | null; mapping_confidence: number | null
}
export interface MaterialReport {
  id: number; file_name: string; title: string; domain: string; status: string; page_count: number
  text_pages: number; ocr_pages: number; needs_ocr: number; totals: Record<string, number>; top_terms: string[]
  circuit_figures: number; solvable_circuits: number; high_confidence_figures: number; chapters: ChapterReport[]
}
export interface FigureSummary {
  id: number; material_id: number; page_no: number; figure_index: number; caption: string | null; confidence: number
  review_status: 'UNCONFIRMED' | 'CONFIRMED' | 'REJECTED'; component_types: string[]
  component_list: { type: string; label: string | null; value: number | null; value_text: string | null }[]
  solver_status: string | null
}
export interface Region { id: string; type: string; label: string | null; rect: [number, number, number, number]; pos_point?: [number, number]; neg_point?: [number, number] }
export interface FigureAnnotationT { id: number; task_type: string; prompt: string; answer_key: Record<string, unknown>; origin: string; verified: boolean; status: string }
export interface FigureDetail extends FigureSummary {
  bbox: [number, number, number, number]; page_size: [number, number]
  circuit: import('../circuit/model').Circuit & { components: (import('../circuit/model').CircuitComponent & { pdfTerminals?: Record<string, [number, number]> })[] }
  recognition: { problems?: string[]; wire_segments?: number; junction_dots?: number; ports?: number }
  solver_report: {
    status: string; message?: string; closed?: boolean; issues?: { code: string; severity: string; message: string }[]
    components?: Record<string, { voltage: number; current: number; power: number }>
  } | null
  regions: Region[]
  annotations: FigureAnnotationT[]
  source: {
    file_name: string | null; pdf_page: number; printed_page: string | null; chapter_code: string | null; chapter_title: string | null
    video_chapter_title: string | null; video_start_sec: number | null; video_mapping_confidence: number | null; video_mapping_note: string | null
  }
}
