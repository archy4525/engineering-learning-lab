import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { CheckCircle2, Code2, Download, Plus, Save, Trash2, Upload } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router'
import { api } from '../../lib/api'
import type { DeviceDefinition } from '../disassembly-lab/types'

const STARTER_DEVICE: DeviceDefinition = {
  id: 'custom_power_box',
  nameZh: '自訂直流電源模組（教育示意模型）',
  nameEn: 'Custom DC Power Module',
  category: 'custom',
  description: '透過設備編輯器自訂的 3D 可拆解設備範本，可自由增減零件、螺絲、依賴關係與關卡。',
  cameraPosition: [3.2, 1.8, 3.4],
  cameraTarget: [0, 0, 0],
  parts: [
    {
      id: 'base_case', nameZh: '金屬底座外殼', nameEn: 'Metal Base Chassis', kind: 'shell', shape: 'box',
      color: '#1e293b', position: [0, -0.5, 0], size: [2.2, 0.25, 1.6], explodeOffset: [0, -0.5, 0],
      requiredTool: 'hand', removable: false, isShell: true, blockedBy: [],
      material: '鋁合金', functionZh: '承載電源板與變壓器。', physicsPrinciple: '結構支撐與散熱', commonFaults: ['接地不良'],
    },
    {
      id: 'top_screw', nameZh: '上蓋十字螺絲', nameEn: 'Top Cover Screw', kind: 'fastener', shape: 'screw_phillips',
      color: '#cbd5e1', position: [0, 0.68, 0], size: [0.18, 0.18, 0.18], explodeOffset: [0, 1.5, 0],
      requiredTool: 'phillips_screwdriver', removable: true, blockedBy: [], installRequires: ['top_cover'],
      material: '不鏽鋼', functionZh: '固定絕緣保護上蓋。', physicsPrinciple: '螺紋緊固', commonFaults: ['滑牙'],
    },
    {
      id: 'top_cover', nameZh: '透明防護上蓋', nameEn: 'Protective Cover', kind: 'shell', shape: 'side_panel_vented',
      color: '#38bdf8', position: [0, 0.55, 0], size: [2.15, 0.1, 1.55], explodeOffset: [0, 1.1, 0],
      requiredTool: 'hand', removable: true, isShell: true, blockedBy: ['top_screw'], installRequires: ['base_case'],
      material: '聚碳酸酯', functionZh: '防止誤觸內部電路板。', physicsPrinciple: '絕緣隔離', commonFaults: ['破裂'],
    },
    {
      id: 'main_pcb', nameZh: '穩壓濾波電路板', nameEn: 'Regulator PCB', kind: 'pcb', shape: 'motherboard_pcb',
      color: '#065f46', position: [0, -0.2, 0], size: [1.8, 0.12, 1.2], explodeOffset: [0, 0.3, 0],
      requiredTool: 'phillips_screwdriver', removable: true, blockedBy: ['top_cover'], installRequires: ['base_case'],
      material: 'FR-4 PCB', functionZh: '整流濾波並穩壓輸出 +12V。', physicsPrinciple: '橋式整流＋電容濾波', commonFaults: ['濾波電容鼓包'],
    },
  ],
  missions: [
    {
      mission_id: 'CUST-01', number: 1, title: '拆解並檢視穩壓電路板', device_id: 'custom_power_box',
      mission_type: 'DISASSEMBLE', difficulty: 1, target_parts: ['main_pcb'],
      required_tools: ['phillips_screwdriver', 'hand'],
      instructions: '先用十字螺絲起子卸除上蓋螺絲，再取下透明上蓋，最後拆卸穩壓電路板。',
      success_conditions: [{ type: 'part_removed', part_id: 'main_pcb' }],
      hints: ['依序拆除：上蓋十字螺絲 → 透明防護上蓋 → 穩壓濾波電路板。'],
      xp_reward: 100, skill_keys: ['disassembly'],
    },
  ],
}

interface SavedDev { id: number; device_key: string; name_zh: string; category: string; definition: DeviceDefinition }

export default function DeviceEditorPage() {
  const qc = useQueryClient()
  const listQ = useQuery({ queryKey: ['eng-devices'], queryFn: () => api.get<{ devices: SavedDev[] }>('/engineering/devices') })
  const [jsonText, setJsonText] = useState(() => JSON.stringify(STARTER_DEVICE, null, 2))
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)

  const saveMut = useMutation({
    mutationFn: () => {
      const defn = JSON.parse(jsonText) as DeviceDefinition
      return api.post('/engineering/devices', {
        device_key: defn.id, name_zh: defn.nameZh, name_en: defn.nameEn ?? defn.id, category: defn.category ?? 'custom', definition: defn,
      })
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['eng-devices'] })
      setMsg({ ok: true, text: '設備通過 DAG 無循環與零件依賴驗證，已儲存至資料庫！可立即前往「3D 拆解實驗室」操作！' })
    },
    onError: (err) => setMsg({ ok: false, text: `儲存或驗證失敗：${err instanceof Error ? err.message : String(err)}` }),
  })

  const delMut = useMutation({
    mutationFn: (key: string) => api.del(`/engineering/devices/${encodeURIComponent(key)}`),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['eng-devices'] }); setMsg({ ok: true, text: '已刪除自訂設備。' }) },
  })

  const exportJson = () => {
    const blob = new Blob([jsonText], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = 'device-template.json'
    a.click()
    URL.revokeObjectURL(url)
  }

  return (
    <div className="mx-auto max-w-6xl space-y-4 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-xl font-bold">設備編輯器（Device Editor · 無須改程式碼新增 3D 設備）</h1>
          <p className="text-sm text-ink-400">以資料驅動 JSON 建立自訂學習設備、零件位置、拆卸依賴圖與關卡；後端會自動檢查循環依賴（DAG）與零件 ID 完整性。</p>
        </div>
        <Link to="/disassembly-lab" className="btn-primary text-xs">前往 3D 拆解實驗室遊玩 →</Link>
      </div>

      {msg && (
        <div className={`card text-sm flex items-center gap-2 ${msg.ok ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-200' : 'border-rose-500/40 bg-rose-500/10 text-rose-200'}`}>
          <CheckCircle2 size={16} />{msg.text}
        </div>
      )}

      <div className="grid gap-4 lg:grid-cols-12">
        <div className="card space-y-3 lg:col-span-4">
          <div className="flex items-center justify-between">
            <span className="font-semibold text-sm">已儲存的自訂設備</span>
            <button className="btn-ghost px-2 py-1 text-xs" onClick={() => setJsonText(JSON.stringify(STARTER_DEVICE, null, 2))}><Plus size={13} />載入範本</button>
          </div>
          {(listQ.data?.devices ?? []).length === 0 ? (
            <div className="text-xs text-ink-400">尚無自訂設備。可直接點右側「驗證並儲存設備」將內建直流電源模組範本加入 3D 實驗室！</div>
          ) : (
            <div className="space-y-2">
              {(listQ.data?.devices ?? []).map((d) => (
                <div key={d.device_key} className="flex items-center justify-between gap-2 rounded-lg border border-ink-800 bg-ink-950 p-2 text-xs">
                  <button className="min-w-0 flex-1 text-left" onClick={() => setJsonText(JSON.stringify(d.definition, null, 2))}>
                    <div className="font-semibold text-brand-300 truncate">{d.name_zh}</div>
                    <div className="font-mono text-[10px] text-ink-500">{d.device_key} · {d.definition.parts?.length ?? 0} 零件</div>
                  </button>
                  <button className="btn-ghost px-1.5 text-rose-400" onClick={() => delMut.mutate(d.device_key)} title="刪除"><Trash2 size={13} /></button>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="card space-y-3 lg:col-span-8">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-semibold text-sm flex items-center gap-1.5"><Code2 size={15} className="text-brand-400" />DeviceDefinition JSON</span>
            <div className="flex gap-1.5">
              <button className="btn-ghost px-2.5 py-1 text-xs" onClick={exportJson}><Download size={13} />匯出 JSON</button>
              <label className="btn-ghost cursor-pointer px-2.5 py-1 text-xs">
                <Upload size={13} />匯入 JSON
                <input type="file" accept=".json" className="hidden" onChange={async (e) => { const f = e.target.files?.[0]; if (f) setJsonText(await f.text()) }} />
              </label>
              <button className="btn-primary px-3 py-1 text-xs" onClick={() => saveMut.mutate()} disabled={saveMut.isPending}>
                <Save size={13} />驗證並儲存設備
              </button>
            </div>
          </div>
          <textarea
            rows={20}
            className="w-full rounded-xl border border-ink-800 bg-ink-950 p-3 font-mono text-xs text-ink-100"
            value={jsonText}
            onChange={(e) => setJsonText(e.target.value)}
          />
        </div>
      </div>
    </div>
  )
}
