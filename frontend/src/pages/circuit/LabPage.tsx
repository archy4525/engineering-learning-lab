import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Download, FolderOpen, LayoutGrid, Save, Upload } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useSearchParams } from 'react-router'
import EditorShell from '../../circuit/EditorShell'
import Inspector from '../../circuit/Inspector'
import { type Circuit, emptyCircuit } from '../../circuit/model'
import { useEditor } from '../../circuit/store'
import Toolbox from '../../circuit/Toolbox'
import { api } from '../../lib/api'

const LOCAL_KEY = 'vll.lab.autosave'

function validCircuit(x: unknown): x is Circuit {
  const c = x as Circuit
  return !!c && Array.isArray(c.components) && Array.isArray(c.wires) && c.components.length <= 300 && c.wires.length <= 600
}

export default function LabPage() {
  const s = useEditor()
  const qc = useQueryClient()
  const [params] = useSearchParams()
  const [savedId, setSavedId] = useState<number | null>(null)
  const [msg, setMsg] = useState<string | null>(null)
  const [showList, setShowList] = useState(false)
  const fileRef = useRef<HTMLInputElement>(null)
  const list = useQuery({ queryKey: ['circuits'], queryFn: () => api.get<{ id: number; name: string; origin: string; updated_at: string; components: number }[]>('/circuits'), enabled: showList })

  useEffect(() => {
    const id = params.get('circuit')
    if (id) {
      api.get<{ id: number; circuit: Circuit }>(`/circuits/${id}`).then((r) => { s.load(r.circuit); setSavedId(r.id); s.requestFit() }).catch((e) => setMsg(String(e)))
    } else {
      try {
        const raw = localStorage.getItem(LOCAL_KEY)
        const c = raw ? JSON.parse(raw) : null
        s.load(validCircuit(c) ? c : emptyCircuit('自由實驗'))
      } catch { s.load(emptyCircuit('自由實驗')) }
      setTimeout(s.requestFit, 0)
    }
    s.setTool('select'); s.setPowered(true); s.setMeter({ visible: true })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    const t = setTimeout(() => localStorage.setItem(LOCAL_KEY, JSON.stringify(s.circuit)), 400)
    return () => clearTimeout(t)
  }, [s.circuit])

  const save = async () => {
    const name = window.prompt('電路名稱', s.circuit.name || '我的電路')
    if (!name) return
    const body = { name, circuit: { ...s.circuit, name }, origin: 'user' }
    const r = savedId ? await api.put<{ id: number }>(`/circuits/${savedId}`, body) : await api.post<{ id: number }>('/circuits', body)
    setSavedId(r.id)
    setMsg(`已儲存「${name}」`)
    qc.invalidateQueries({ queryKey: ['circuits'] })
  }
  const exportJson = () => {
    const blob = new Blob([JSON.stringify(s.circuit, null, 2)], { type: 'application/json' })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = `${s.circuit.name || 'circuit'}.json`
    a.click()
    URL.revokeObjectURL(a.href)
  }
  const importJson = async (f: File) => {
    try {
      const c = JSON.parse(await f.text())
      if (!validCircuit(c)) throw new Error('檔案不是有效的電路 JSON')
      s.load(c); s.requestFit(); setSavedId(null); setMsg(`已匯入 ${f.name}`)
    } catch (e) { setMsg(`匯入失敗：${(e as Error).message}`) }
  }

  return (
    <div className="relative h-full">
      <EditorShell
        title={<span>自由實驗模式 <span className="text-xs text-ink-400">（自動暫存於瀏覽器）</span></span>}
        tools={['select', 'wire', 'arrow', 'plus', 'minus', 'text', 'rect', 'circle', 'path', 'eraser']}
        meter
        left={<Toolbox />}
        right={<Inspector allowFaults />}
        topRight={msg && <span className="text-xs text-brand-300">{msg}</span>}
        bottom={(
          <>
            <button className="btn-ghost px-2 text-xs" onClick={() => { if (window.confirm('清空目前電路？（可用復原找回）')) s.commit(() => emptyCircuit('自由實驗')) }}>清空</button>
            <button className="btn-ghost px-2 text-xs" onClick={s.autoArrange}><LayoutGrid size={14} />自動排列</button>
            <button className="btn-ghost px-2 text-xs" onClick={save}><Save size={14} />儲存</button>
            <button className="btn-ghost px-2 text-xs" onClick={() => setShowList(!showList)}><FolderOpen size={14} />開啟</button>
            <button className="btn-ghost px-2 text-xs" onClick={exportJson}><Download size={14} />匯出 JSON</button>
            <button className="btn-ghost px-2 text-xs" onClick={() => fileRef.current?.click()}><Upload size={14} />匯入 JSON</button>
            <input ref={fileRef} type="file" accept=".json,application/json" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) void importJson(f); e.target.value = '' }} />
          </>
        )}
      />
      {showList && (
        <div className="absolute bottom-14 right-4 z-30 w-80 card">
          <div className="mb-2 font-semibold">已儲存的電路</div>
          {list.isLoading && <div className="text-xs text-ink-400">載入中…</div>}
          {list.data?.length === 0 && <div className="text-xs text-ink-400">尚無儲存的電路</div>}
          <ul className="max-h-72 space-y-1 overflow-y-auto">
            {list.data?.map((c) => (
              <li key={c.id}>
                <button className="w-full rounded-lg px-2 py-1 text-left text-sm hover:bg-ink-800" onClick={async () => {
                  const r = await api.get<{ id: number; circuit: Circuit }>(`/circuits/${c.id}`)
                  s.load(r.circuit); s.requestFit(); setSavedId(r.id); setShowList(false)
                }}>
                  {c.name}<span className="ml-2 text-xs text-ink-400">{c.components} 個元件 · {c.origin}</span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  )
}
