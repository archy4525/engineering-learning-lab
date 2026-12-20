import {
  ArrowUpRight, Circle, Copy, Eraser, Expand, Grid3x3, Hand, Magnet, Minus, MousePointer2, Pencil, Plus, Power, Redo2,
  RotateCw, ScanSearch, Spline, Square, Trash2, Type, Undo2, Wrench, ZoomIn,
} from 'lucide-react'
import { type ReactNode, useRef, useState } from 'react'
import CircuitCanvas, { type Backdrop } from './CircuitCanvas'
import Multimeter from './Multimeter'
import { type Tool, useEditor } from './store'

const TOOL_META: Record<Tool, { icon: ReactNode; short: string; label: string; tip: string }> = {
  select: { icon: <MousePointer2 size={15} />, short: '選取', label: '選取／移動', tip: '點選元件可移動；直接從端子小圓點拖曳也能拉出導線；點兩下開關可切換。' },
  wire: { icon: <Spline size={15} />, short: '接線', label: '接線（從端子或導線拖出）', tip: '從任一端子小圓點按住拖曳到另一端子放開；拖到電線中間可建立分岔。' },
  pan: { icon: <Hand size={15} />, short: '平移', label: '平移畫面', tip: '按住拖曳移動畫面，滾輪或雙指可縮放。' },
  identify: { icon: <ScanSearch size={15} />, short: '辨識', label: '辨識（點選元件／端子）', tip: '依左側題目直接點選畫面上的元件或端子小圓點（再點一次可取消）。' },
  fault: { icon: <Wrench size={15} />, short: '標故障', label: '標記故障', tip: '點選你認為故障的元件或電線（再點一次可取消），最後按「檢查答案」。' },
  arrow: { icon: <ArrowUpRight size={15} />, short: '箭頭', label: '箭頭（電流方向）', tip: '在電阻旁沿著電流方向按住拖曳放開，畫出箭頭。' },
  text: { icon: <Type size={15} />, short: '文字', label: '文字', tip: '點擊畫布輸入文字標註。' },
  circle: { icon: <Circle size={15} />, short: '圓圈', label: '圓圈', tip: '拖曳畫出圓圈標註。' },
  rect: { icon: <Square size={15} />, short: '方框', label: '方框', tip: '拖曳畫出方框標註。' },
  path: { icon: <Pencil size={15} />, short: '手繪', label: '手繪', tip: '按住自由手繪標註。' },
  plus: { icon: <Plus size={15} />, short: '標 +', label: '標示 +', tip: '點在電阻高電位（電流流入）的那一端標上「+」。' },
  minus: { icon: <Minus size={15} />, short: '標 −', label: '標示 −', tip: '點在低電位端標上「−」。' },
  eraser: { icon: <Eraser size={15} />, short: '擦除', label: '刪除標註', tip: '點擊畫好的箭頭或「+」標註將它刪除。' },
}

interface Props {
  title: ReactNode
  topRight?: ReactNode
  left?: ReactNode
  right?: ReactNode
  bottom?: ReactNode
  tools: Tool[]
  meter?: boolean
  editable?: boolean
  canvasProps?: { onIdentify?: (id: string) => void; identifyPicks?: string[]; highlight?: string[]; backdrop?: Backdrop | null; showCurrents?: boolean; showValues?: boolean }
  allowPowerToggle?: boolean
}

export default function EditorShell({ title, topRight, left, right, bottom, tools, meter, editable = true, canvasProps, allowPowerToggle = true }: Props) {
  const s = useEditor()
  const rootRef = useRef<HTMLDivElement>(null)
  const [panel, setPanel] = useState<'left' | 'right' | null>(null)
  const toggleFull = () => {
    if (document.fullscreenElement) void document.exitFullscreen()
    else void rootRef.current?.requestFullscreen?.()
  }
  const allTools: Tool[] = [...new Set<Tool>([...tools, 'pan'])]
  const teach = s.mode === 'teach'

  return (
    <div ref={rootRef} className="flex h-full min-h-0 flex-col bg-ink-950">
      {/* top bar */}
      <div className="flex flex-wrap items-center gap-2 border-b border-ink-800 px-3 py-2">
        <div className="min-w-0 flex-1 truncate font-semibold">{title}</div>
        <div className="flex items-center gap-1 rounded-lg bg-ink-850 p-0.5 text-xs">
          {(['teach', 'exam'] as const).map((m) => (
            <button key={m} onClick={() => s.setMode(m)} className={`rounded-md px-2 py-1 ${s.mode === m ? 'bg-brand-500 text-ink-950' : 'text-ink-300'}`} data-testid={`mode-${m}`}>
              {m === 'teach' ? '教學模式' : '考試模式'}
            </button>
          ))}
        </div>
        {topRight}
        <button className="btn-ghost px-2" onClick={toggleFull} title="全螢幕"><Expand size={16} /></button>
      </div>

      <div className="relative flex min-h-0 flex-1">
        {left && (
          <aside className={`${panel === 'left' ? 'absolute inset-y-0 left-0 z-20 w-72 shadow-2xl' : 'hidden'} scroll-thin overflow-y-auto border-r border-ink-800 bg-ink-900 p-2 lg:static lg:block lg:w-60`}>
            {left}
          </aside>
        )}
        <main className="relative min-w-0 flex-1">
          <CircuitCanvas editable={editable} showCurrents={teach && (canvasProps?.showCurrents ?? true)} showValues={canvasProps?.showValues ?? true} {...canvasProps} />
          {/* tool palette */}
          <div className="absolute left-2 top-2 flex flex-col gap-1 rounded-xl border border-ink-700 bg-ink-900/90 p-1">
            {allTools.map((t) => (
              <button key={t} onClick={() => s.setTool(t)} title={TOOL_META[t].label} data-testid={`toolbtn-${t}`}
                className={`flex items-center gap-1.5 rounded-lg px-2 py-1.5 text-xs ${s.tool === t ? 'bg-brand-500 font-semibold text-ink-950' : 'text-ink-300 hover:bg-ink-800'}`}>
                {TOOL_META[t].icon}
                <span className="hidden sm:inline">{TOOL_META[t].short}</span>
              </button>
            ))}
          </div>
          {teach && (
            <div className="pointer-events-none absolute left-1/2 top-2 hidden max-w-[60%] -translate-x-1/2 truncate rounded-full border border-ink-700/80 bg-ink-900/85 px-3 py-1 text-[11px] text-ink-200 md:block">
              {meter && s.tool === 'select' ? '三用電表：右下角選檔位並插好紅／黑插孔，再把左下角「紅筆／黑筆」拖到端子上。' : TOOL_META[s.tool].tip}
            </div>
          )}
          {meter && <div className="absolute bottom-2 right-2 z-10"><Multimeter /></div>}
          <div className="absolute right-2 top-2 flex gap-1 lg:hidden">
            {left && <button className="btn-ghost px-2 text-xs" onClick={() => setPanel(panel === 'left' ? null : 'left')}>工具</button>}
            {right && <button className="btn-ghost px-2 text-xs" onClick={() => setPanel(panel === 'right' ? null : 'right')}>資訊</button>}
          </div>
        </main>
        {right && (
          <aside className={`${panel === 'right' ? 'absolute inset-y-0 right-0 z-20 w-80 shadow-2xl' : 'hidden'} scroll-thin overflow-y-auto border-l border-ink-800 bg-ink-900 p-3 lg:static lg:block lg:w-80`}>
            {right}
          </aside>
        )}
      </div>

      {/* bottom controls */}
      <div className="flex flex-wrap items-center gap-1 border-t border-ink-800 px-2 py-1.5">
        {allowPowerToggle && (
          <button onClick={() => s.setPowered(!s.powered)} data-testid="power-toggle"
            className={`btn ${s.powered ? 'bg-emerald-500 text-ink-950' : 'bg-ink-800 text-ink-300'}`}>
            <Power size={15} />電源 {s.powered ? 'ON' : 'OFF'}
          </button>
        )}
        <button className="btn-ghost px-2" onClick={s.undo} disabled={!s.past.length} title="復原 Ctrl+Z" data-testid="undo"><Undo2 size={15} /></button>
        <button className="btn-ghost px-2" onClick={s.redo} disabled={!s.future.length} title="重做 Ctrl+Y" data-testid="redo"><Redo2 size={15} /></button>
        {editable && (
          <>
            <button className="btn-ghost px-2" onClick={s.rotateSelection} disabled={!s.selection.components.length} title="旋轉 R"><RotateCw size={15} /></button>
            <button className="btn-ghost px-2" onClick={s.duplicateSelection} disabled={!s.selection.components.length} title="複製 Ctrl+D"><Copy size={15} /></button>
            <button className="btn-ghost px-2" onClick={s.deleteSelection} disabled={!s.selection.components.length && !s.selection.wires.length && !s.selection.annotations.length} title="刪除 Del" data-testid="delete"><Trash2 size={15} /></button>
          </>
        )}
        <button className="btn-ghost px-2" onClick={s.requestFit} title="縮放至全部"><ZoomIn size={15} /></button>
        <button className={`btn-ghost px-2 ${s.showGrid ? 'text-brand-300' : ''}`} onClick={s.toggleGrid} title="格線"><Grid3x3 size={15} /></button>
        <button className={`btn-ghost px-2 ${s.snapOn ? 'text-brand-300' : ''}`} onClick={s.toggleSnap} title="吸附格點"><Magnet size={15} /></button>
        <span className="ml-1 text-xs text-ink-400">{Math.round(s.view.zoom * 100)}%</span>
        <div className="ml-auto flex flex-wrap items-center gap-1">{bottom}</div>
      </div>
    </div>
  )
}
