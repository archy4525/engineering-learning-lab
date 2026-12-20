import { COMPONENT_INFO, type CircuitComponent, type ComponentType } from './model'
import { useEditor } from './store'
import { SymbolPreview } from './symbols'

const preview = (type: ComponentType): CircuitComponent => ({
  id: 'p', type, label: '', x: 0, y: 0, rotation: 0, params: { ...COMPONENT_INFO.find((c) => c.type === type)!.defaults },
})

/** Click to drop at the view centre (works on touch); drag onto the canvas on desktop. */
export default function Toolbox({ allowed, className = '' }: { allowed?: ComponentType[]; className?: string }) {
  const { addComponent, view } = useEditor()
  const items = COMPONENT_INFO.filter((c) => !allowed || allowed.includes(c.type))
  const place = (type: ComponentType) => {
    const el = document.querySelector('[data-testid="circuit-canvas"]') as SVGSVGElement | null
    const r = el?.getBoundingClientRect()
    const cx = r ? (r.width / 2 - view.x) / view.zoom : 300
    const cy = r ? (r.height / 2 - view.y) / view.zoom : 300
    addComponent(type, cx + (Math.random() - 0.5) * 60, cy + (Math.random() - 0.5) * 60)
  }
  return (
    <div className={`space-y-1 ${className}`}>
      {[1, 2].map((phase) => (
        <div key={phase}>
          <div className="label mb-1 mt-2 px-1">{phase === 1 ? '元件（Phase 1）' : '第二階段（尚未開放）'}</div>
          <div className="grid grid-cols-2 gap-1">
            {items.filter((c) => c.phase === phase).map((c) => (
              <button key={c.type} disabled={c.phase === 2} draggable={c.phase === 1}
                onDragStart={(e) => e.dataTransfer.setData('application/x-circuit-component', c.type)}
                onClick={() => place(c.type)} data-testid={`tool-${c.type}`}
                className="flex flex-col items-center rounded-lg border border-ink-700 bg-ink-850 p-1 text-[11px] hover:border-brand-500 disabled:cursor-not-allowed disabled:opacity-40"
                title={`${c.nameZh}（${c.nameEn}）`}>
                <SymbolPreview c={preview(c.type)} disabled={c.phase === 2} />
                <span className="leading-tight">{c.nameZh.replace(/（.*）/, '')}</span>
                <span className="text-[9px] text-ink-400">{c.nameEn}</span>
              </button>
            ))}
          </div>
        </div>
      ))}
    </div>
  )
}
