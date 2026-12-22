import { useMemo, useState } from 'react'
import {
  NODE_PALETTE,
  checkPipelineScene,
  createStarterPipelineScene,
  type EditorLink,
  type EditorNodeKind,
  type LinkMedium,
  type PipelineScene,
} from '../disassembly-lab/devices/residential/pipelineEditor'

const CELL = 56
const COLS = 12
const ROWS = 7

const MEDIUM_COLOR: Record<LinkMedium, string> = { water: '#3b82f6', drain: '#a8a29e', wire: '#f59e0b' }
const MEDIUM_LABEL: Record<LinkMedium, string> = { water: '給水管', drain: '排水管', wire: '電線' }
const NODE_ICON: Record<EditorNodeKind, string> = {
  water_source: '🛢️', junction: '•', elbow: '⌐', tee: '┳', valve: '⊗', reducer: '⊳', fixture: '🚰', trap: '∪', drain_outlet: '⬇',
  power_source: '⚡', breaker: '⎍', load: '💡',
}

type Mode = { kind: 'select' } | { kind: 'place'; node: EditorNodeKind } | { kind: 'link'; from: string | null }

export default function PipelineEditorPanel() {
  const [scene, setScene] = useState<PipelineScene>(() => createStarterPipelineScene())
  const [mode, setMode] = useState<Mode>({ kind: 'select' })
  const [medium, setMedium] = useState<LinkMedium>('water')
  const [diameter, setDiameter] = useState(20)
  const [wireSize, setWireSize] = useState<NonNullable<EditorLink['wireSize']>>(2.0)
  const [slopeDen, setSlopeDen] = useState(50)
  const [selected, setSelected] = useState<string | null>(null)
  const result = useMemo(() => checkPipelineScene(scene), [scene])
  const nodeAt = (x: number, y: number) => scene.nodes.find((n) => n.x === x && n.y === y)

  const clickCell = (x: number, y: number) => {
    const existing = nodeAt(x, y)
    if (mode.kind === 'place') {
      if (existing) return
      const label = NODE_PALETTE.find((p) => p.kind === mode.node)?.labelZh ?? mode.node
      const id = `${mode.node}_${Date.now().toString(36)}`
      setScene((s) => ({ ...s, nodes: [...s.nodes, { id, kind: mode.node, labelZh: label.replace(/（.*）/, ''), x, y, closed: false, ratedA: mode.node === 'breaker' ? 20 : undefined }] }))
      return
    }
    if (!existing) {
      setSelected(null)
      return
    }
    if (mode.kind === 'link') {
      if (!mode.from) {
        setMode({ kind: 'link', from: existing.id })
        return
      }
      if (mode.from === existing.id) return
      const link: EditorLink = {
        id: `l_${Date.now().toString(36)}`,
        from: mode.from,
        to: existing.id,
        medium,
        diameterMm: medium === 'wire' ? undefined : diameter,
        wireSize: medium === 'wire' ? wireSize : undefined,
        slope: medium === 'drain' ? 1 / slopeDen : undefined,
      }
      setScene((s) => ({ ...s, links: [...s.links, link] }))
      setMode({ kind: 'link', from: null })
      return
    }
    setSelected(existing.id)
    if (existing.kind === 'valve' || existing.kind === 'breaker') {
      setScene((s) => ({ ...s, nodes: s.nodes.map((n) => (n.id === existing.id ? { ...n, closed: !n.closed } : n)) }))
    }
  }

  const deleteSelected = () => {
    if (!selected) return
    setScene((s) => ({
      nodes: s.nodes.filter((n) => n.id !== selected),
      links: s.links.filter((l) => l.id !== selected && l.from !== selected && l.to !== selected),
    }))
    setSelected(null)
  }

  const pos = (id: string) => {
    const n = scene.nodes.find((x) => x.id === id)
    return n ? { x: n.x * CELL + CELL / 2, y: n.y * CELL + CELL / 2 } : { x: 0, y: 0 }
  }
  const selectedNode = scene.nodes.find((n) => n.id === selected)

  return (
    <div className="flex h-full min-h-0 flex-col gap-2 overflow-auto p-3 text-xs lg:flex-row">
      <div className="flex w-full flex-col gap-2 lg:w-64 lg:shrink-0">
        <div className="label">操作模式</div>
        <div className="flex flex-wrap gap-1">
          <button className={`btn-ghost border px-2 py-1 ${mode.kind === 'select' ? 'border-brand-500 text-brand-200' : 'border-ink-700'}`} onClick={() => setMode({ kind: 'select' })}>選取／開關閥門</button>
          <button className={`btn-ghost border px-2 py-1 ${mode.kind === 'link' ? 'border-brand-500 text-brand-200' : 'border-ink-700'}`} onClick={() => setMode({ kind: 'link', from: null })}>連線</button>
        </div>
        <div className="label mt-1">放置元件（點選後點格子）</div>
        <div className="grid grid-cols-2 gap-1">
          {NODE_PALETTE.map((p) => (
            <button
              key={p.kind}
              onClick={() => setMode({ kind: 'place', node: p.kind })}
              className={`truncate rounded border px-1.5 py-1 text-left text-[11px] ${mode.kind === 'place' && mode.node === p.kind ? 'border-brand-500 bg-brand-500/15 text-brand-200' : 'border-ink-800 text-ink-300 hover:border-ink-600'}`}
              title={p.labelZh}
            >
              {NODE_ICON[p.kind]} {p.labelZh}
            </button>
          ))}
        </div>
        <div className="label mt-1">連線規格</div>
        <div className="grid grid-cols-2 items-center gap-1">
          <span>介質</span>
          <select className="rounded border border-ink-700 bg-ink-950 px-1 py-0.5" value={medium} onChange={(e) => setMedium(e.target.value as LinkMedium)}>
            <option value="water">給水管</option>
            <option value="drain">排水管</option>
            <option value="wire">電線</option>
          </select>
          {medium !== 'wire' ? (
            <>
              <span>管徑 (mm)</span>
              <select className="rounded border border-ink-700 bg-ink-950 px-1 py-0.5" value={diameter} onChange={(e) => setDiameter(Number(e.target.value))}>
                {[13, 20, 25, 32, 40, 50, 75, 100].map((d) => <option key={d} value={d}>{d}</option>)}
              </select>
            </>
          ) : (
            <>
              <span>線徑</span>
              <select className="rounded border border-ink-700 bg-ink-950 px-1 py-0.5" value={wireSize} onChange={(e) => setWireSize(Number(e.target.value) as NonNullable<EditorLink['wireSize']>)}>
                <option value={2.0}>2.0 mm 單心線</option>
                <option value={3.5}>3.5 mm² 絞線</option>
                <option value={5.5}>5.5 mm² 絞線</option>
                <option value={8}>8 mm² 絞線</option>
              </select>
            </>
          )}
          {medium === 'drain' && (
            <>
              <span>坡度 1/</span>
              <input type="number" min={10} max={500} className="rounded border border-ink-700 bg-ink-950 px-1 py-0.5" value={slopeDen} onChange={(e) => setSlopeDen(Math.max(1, Number(e.target.value)))} />
            </>
          )}
        </div>
        {selectedNode && (
          <div className="rounded border border-ink-700 p-2">
            <div className="font-semibold text-ink-100">{selectedNode.labelZh}</div>
            {selectedNode.kind === 'breaker' && (
              <label className="mt-1 flex items-center gap-1">額定
                <select className="rounded border border-ink-700 bg-ink-950 px-1" value={selectedNode.ratedA ?? 20}
                  onChange={(e) => setScene((s) => ({ ...s, nodes: s.nodes.map((n) => (n.id === selectedNode.id ? { ...n, ratedA: Number(e.target.value) } : n)) }))}>
                  {[15, 20, 30, 40].map((a) => <option key={a} value={a}>{a}A</option>)}
                </select>
              </label>
            )}
            {(selectedNode.kind === 'valve' || selectedNode.kind === 'breaker') && <div className="text-ink-400">狀態：{selectedNode.closed ? '關閉／斷開' : '開啟／閉合'}（再點一次切換）</div>}
            <button className="mt-1 rounded border border-rose-500/50 px-2 py-0.5 text-rose-300" onClick={deleteSelected}>刪除元件與連線</button>
          </div>
        )}
        <div className="flex gap-1">
          <button className="btn-ghost border border-ink-700 px-2 py-1" onClick={() => { setScene(createStarterPipelineScene()); setSelected(null) }}>載入範例</button>
          <button className="btn-ghost border border-ink-700 px-2 py-1" onClick={() => { setScene({ nodes: [], links: [] }); setSelected(null) }}>清空</button>
        </div>
      </div>

      <div className="flex min-w-0 flex-1 flex-col gap-2">
        <div className="text-ink-400">
          {mode.kind === 'link' ? (mode.from ? '請點選第二個元件完成連線' : `連線模式（${MEDIUM_LABEL[medium]}）：請點選起點元件`) : mode.kind === 'place' ? '點選空白格放置元件' : '點選閥門／斷路器可切換開關；點選元件後可刪除'}
        </div>
        <div className="overflow-auto rounded-lg border border-ink-800 bg-ink-950">
          <svg width={COLS * CELL} height={ROWS * CELL} role="img" aria-label="住宅管線編輯器畫布">
            {Array.from({ length: COLS * ROWS }, (_, i) => {
              const x = i % COLS
              const y = Math.floor(i / COLS)
              return <rect key={i} x={x * CELL} y={y * CELL} width={CELL} height={CELL} fill="transparent" stroke="#1e293b" onClick={() => clickCell(x, y)} />
            })}
            {scene.links.map((l) => {
              const a = pos(l.from)
              const b = pos(l.to)
              return (
                <g key={l.id} onClick={() => setSelected(l.id)} style={{ cursor: 'pointer' }}>
                  <line x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke={MEDIUM_COLOR[l.medium]} strokeWidth={selected === l.id ? 7 : l.medium === 'drain' ? 6 : 4} strokeDasharray={l.medium === 'wire' ? '6 4' : undefined} />
                  <text x={(a.x + b.x) / 2} y={(a.y + b.y) / 2 - 6} fill="#cbd5e1" fontSize={9} textAnchor="middle">
                    {l.medium === 'wire' ? `${l.wireSize}` : `Ø${l.diameterMm}`}{l.slope ? ` 1/${Math.round(1 / l.slope)}` : ''}
                  </text>
                </g>
              )
            })}
            {scene.nodes.map((n) => {
              const p = pos(n.id)
              const unreachable = result.unreachableTargetIds.includes(n.id)
              const linkStart = mode.kind === 'link' && mode.from === n.id
              return (
                <g key={n.id} onClick={() => clickCell(n.x, n.y)} style={{ cursor: 'pointer' }}>
                  <circle cx={p.x} cy={p.y} r={18} fill={n.closed ? '#7f1d1d' : '#0f172a'} stroke={linkStart || selected === n.id ? '#38bdf8' : unreachable ? '#ef4444' : '#475569'} strokeWidth={2.5} />
                  <text x={p.x} y={p.y + 5} fontSize={15} textAnchor="middle">{NODE_ICON[n.kind]}</text>
                  <text x={p.x} y={p.y + 30} fontSize={9} fill="#e2e8f0" textAnchor="middle">{n.labelZh}</text>
                </g>
              )
            })}
          </svg>
        </div>
        <div className={`rounded-lg border p-2 ${result.ok ? 'border-emerald-500/40 bg-emerald-500/10' : 'border-amber-500/40 bg-amber-500/10'}`}>
          <div className="font-semibold">{result.ok ? '✅ 管線檢查通過：全部器具有水、負載有電、排水皆經存水彎' : '⚠️ 管線檢查發現問題'}</div>
          {result.errors.map((e) => <div key={e} className="text-rose-300">✖ {e}</div>)}
          {result.warnings.map((w) => <div key={w} className="text-amber-200">• {w}</div>)}
          <div className="mt-1 text-[10px] text-ink-500">教學簡化：線徑載流為常見教學值；排水坡度 Ø≤75 mm ≥ 1/50、Ø≥100 mm ≥ 1/100。非施工設計依據。</div>
        </div>
      </div>
    </div>
  )
}
