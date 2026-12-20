import { useQuery } from '@tanstack/react-query'
import { Network } from 'lucide-react'
import { Link } from 'react-router'
import KaTeXMath from '../../components/KaTeXMath'
import { api } from '../../lib/api'

interface ConceptNode {
  id: number; concept_code: string; chapter_code: string | null; chapter_title: string | null
  title_zh: string; title_en: string | null; definition: string; physical_meaning: string
  units: string[]; prerequisites: string[]; misconceptions: string[]; applications: string[]
  difficulty: number; mastery: number; status: string
  formulas: { id: number; latex: string; variables: string[]; conditions: string[]; verifier_key: string | null }[]
}
interface KnowledgeResp { concepts: ConceptNode[]; edges: { from: number; to: number; relation: string }[] }

export default function KnowledgePage() {
  const km = useQuery({ queryKey: ['knowledge'], queryFn: () => api.get<KnowledgeResp>('/knowledge') })
  const concepts = km.data?.concepts ?? []
  const edges = km.data?.edges ?? []

  // Simple layered SVG layout for prerequisite graph
  const pos = new Map<number, { x: number; y: number }>()
  concepts.forEach((c, idx) => {
    const col = idx % 3
    const row = Math.floor(idx / 3)
    pos.set(c.id, { x: 115 + col * 240, y: 55 + row * 95 })
  })
  const svgH = Math.max(160, Math.ceil(concepts.length / 3) * 95 + 40)

  return (
    <div className="mx-auto max-w-6xl space-y-4 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-xl font-bold">知識地圖與先備關聯</h1>
          <p className="text-sm text-ink-400">以 KaTeX 呈現每個核心電學概念的定義、物理意義、常見迷思與公式，並追蹤個人掌握度。</p>
        </div>
        <Link to="/courses" className="btn-ghost text-sm">前往課程觸發更多章節分析</Link>
      </div>

      {concepts.length === 0 ? (
        <div className="card py-10 text-center">
          <Network className="mx-auto text-ink-500" size={32} />
          <div className="mt-2 font-semibold">尚未萃取知識概念</div>
          <p className="mt-1 text-sm text-ink-400">請先到「匯入影片」或「設定」載入預設課程，或在「課程」頁面點選章節的「分析概念」。</p>
        </div>
      ) : (
        <>
          <div className="card overflow-x-auto">
            <div className="label mb-2">概念關聯圖（共 {concepts.length} 個節點 · {edges.length} 條先備邊）</div>
            <svg viewBox={`0 0 720 ${svgH}`} className="w-full min-w-[600px]">
              <defs>
                <marker id="arrow-k" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto">
                  <path d="M0 0 L10 5 L0 10 z" fill="#38bdf8" />
                </marker>
              </defs>
              {edges.map((e, i) => {
                const a = pos.get(e.from), b = pos.get(e.to)
                if (!a || !b) return null
                return <line key={i} x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke="#38bdf8" strokeOpacity={0.45} strokeWidth={2} markerEnd="url(#arrow-k)" />
              })}
              {concepts.map((c) => {
                const p = pos.get(c.id)!
                const stroke = c.mastery >= 0.8 ? '#34d399' : c.mastery > 0 ? '#fbbf24' : '#475569'
                return (
                  <g key={c.id} transform={`translate(${p.x - 95}, ${p.y - 24})`}>
                    <rect width={190} height={48} rx={10} fill="#0f172a" stroke={stroke} strokeWidth={2} />
                    <text x={95} y={20} textAnchor="middle" fill="#f1f5f9" fontSize={12} fontWeight={600}>{c.title_zh.slice(0, 14)}</text>
                    <text x={95} y={37} textAnchor="middle" fill="#94a3b8" fontSize={10}>{c.chapter_code ?? ''} · 掌握 {Math.round(c.mastery * 100)}%</text>
                  </g>
                )
              })}
            </svg>
          </div>

          <div className="grid gap-3 md:grid-cols-2">
            {concepts.map((c) => (
              <div key={c.id} className="card space-y-2.5">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-mono text-xs text-brand-400">{c.concept_code}</span>
                      <span className="font-semibold">{c.title_zh}</span>
                      {c.title_en && <span className="text-xs text-ink-400">({c.title_en})</span>}
                    </div>
                    <div className="text-xs text-ink-500">難度 {'★'.repeat(c.difficulty)} · {c.chapter_title ?? '核心單元'}</div>
                  </div>
                  <span className="badge bg-ink-800 text-xs">{Math.round(c.mastery * 100)}%</span>
                </div>

                <p className="text-sm text-ink-200">{c.definition}</p>
                {c.physical_meaning && <p className="text-xs text-ink-400">物理意義：{c.physical_meaning}</p>}

                {c.formulas.length > 0 && (
                  <div className="space-y-1 rounded-lg border border-ink-800 bg-ink-950/70 p-2.5">
                    {c.formulas.map((f) => (
                      <div key={f.id} className="flex flex-wrap items-center justify-between gap-2">
                        <KaTeXMath latex={f.latex} className="text-sm text-brand-300" />
                        {f.verifier_key && <span className="badge bg-emerald-500/15 text-emerald-300 text-[10px]">SymPy: {f.verifier_key}</span>}
                      </div>
                    ))}
                  </div>
                )}

                {c.misconceptions.length > 0 && (
                  <div className="text-xs text-amber-300/90">
                    常見迷思：{c.misconceptions.join('；')}
                  </div>
                )}
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  )
}
