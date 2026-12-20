import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { AlertTriangle, CheckCircle2, Play, ShieldCheck, Stethoscope, Wrench } from 'lucide-react'
import { useState } from 'react'
import { api } from '../../lib/api'

interface TestPoint {
  id: string
  label: string
  tool: '數位三用電表 (DCV)' | '數位三用電表 (Ω/導通)' | '紅外線溫度計' | '目視／聽覺檢查'
  requiresPowerOff: boolean
  reading: string
  normalRef: string
  isAbnormal: boolean
}

interface FaultCase {
  id: string
  code: string
  deviceKey: string
  deviceName: string
  title: string
  symptom: string
  confusers: string[]
  testPoints: TestPoint[]
  diagnosisOptions: { id: string; label: string }[]
  correctDiagnosisId: string
  repairActions: { id: string; label: string; isCorrect: boolean }[]
  postRepairResult: string
  explanation: string
}

const FAULT_CASES: FaultCase[] = [
  {
    id: 'case_a', code: '案例 A', deviceKey: 'desktop_pc', deviceName: '桌上型電腦', title: '電腦完全無法開機（無燈無風扇）',
    symptom: '按下機殼電源鍵後完全無反應，主機板待機燈不亮、電源風扇不轉。',
    confusers: ['機殼開機鍵微動開關壞掉', '主機板 BIOS 損壞', '電源插座無電'],
    testPoints: [
      { id: 'tp1', label: '牆壁插座 AC 電壓確認', tool: '目視／聽覺檢查', requiresPowerOff: false, reading: '插座指示燈亮，螢幕可正常開機', normalRef: '市電正常', isAbnormal: false },
      { id: 'tp2', label: '主機板 24-pin 紫線 (+5VSB)', tool: '數位三用電表 (DCV)', requiresPowerOff: false, reading: '0.00 V（無待機電壓）', normalRef: '+5.00 V ±5%', isAbnormal: true },
      { id: 'tp3', label: 'PSU 後方 24-pin 模組端插頭', tool: '目視／聽覺檢查', requiresPowerOff: true, reading: '24-pin 卡扣未插到底，鬆脫約 4 mm', normalRef: '卡扣完全扣緊', isAbnormal: true },
    ],
    diagnosisOptions: [
      { id: 'd1', label: '主機板 24-pin 供電接頭鬆脫未插緊導致無 +5VSB' },
      { id: 'd2', label: '顯示卡核心燒毀' },
      { id: 'd3', label: '硬碟壞軌無法開機' },
    ],
    correctDiagnosisId: 'd1',
    repairActions: [
      { id: 'r1', label: '斷電後重新壓緊 24-pin ATX 供電接頭至卡扣扣響', isCorrect: true },
      { id: 'r2', label: '直接更換整顆 CPU', isCorrect: false },
      { id: 'r3', label: '更換 CMOS 電池', isCorrect: false },
    ],
    postRepairResult: '測得 +5VSB = 5.06V，按下電源鍵後全機風扇運轉、POST 通過進入作業系統！',
    explanation: '無過電先查 +5VSB 待機電壓與 24-pin 供電接頭，避免盲目拆換 CPU 或主機板。',
  },
  {
    id: 'case_b', code: '案例 B', deviceKey: 'desktop_pc', deviceName: '桌上型電腦', title: '電腦開機通電但螢幕完全沒有畫面',
    symptom: '按電源鍵後 CPU 風扇與機殼燈號皆亮起，但螢幕顯示 No Signal，主機板 DRAM 除錯燈恆亮。',
    confusers: ['螢幕 HDMI 線鬆脫', '獨立顯示卡故障', 'CPU 8-pin 漏插'],
    testPoints: [
      { id: 'tp1', label: 'CPU 8-pin 供電電壓', tool: '數位三用電表 (DCV)', requiresPowerOff: false, reading: '+12.04 V', normalRef: '+12.0 V ±5%', isAbnormal: false },
      { id: 'tp2', label: '主機板 DRAM 除錯 LED 狀態', tool: '目視／聽覺檢查', requiresPowerOff: false, reading: '橘黃色 DRAM LED 恆亮不滅', normalRef: '自檢後熄滅', isAbnormal: true },
      { id: 'tp3', label: 'RAM 金手指與插槽卡榫', tool: '目視／聽覺檢查', requiresPowerOff: true, reading: 'RAM 下端卡榫未扣上，金手指有明顯氧化暗斑', normalRef: '上下卡榫扣牢、金手指潔亮', isAbnormal: true },
    ],
    diagnosisOptions: [
      { id: 'd1', label: '記憶體模組接觸不良（卡榫未扣緊與金手指氧化）' },
      { id: 'd2', label: '電源供應器瓦數不足' },
      { id: 'd3', label: 'SATA 硬碟未連接' },
    ],
    correctDiagnosisId: 'd1',
    repairActions: [
      { id: 'r1', label: '斷電後卸下 RAM 清潔金手指並重新壓緊至兩側卡榫扣牢', isCorrect: true },
      { id: 'r2', label: '重灌作業系統', isCorrect: false },
    ],
    postRepairResult: 'DRAM LED 順利熄滅，開機出現 BIOS 畫面並正常顯示輸出！',
    explanation: '通電無畫面時優先觀察主機板 Debug LED（CPU/DRAM/VGA/BOOT）可迅速縮小故障範圍。',
  },
  {
    id: 'case_c', code: '案例 C', deviceKey: 'desktop_pc', deviceName: '桌上型電腦', title: '電腦開機數十秒後溫度過高自動關機',
    symptom: '可正常進入系統，但不到 1 分鐘畫面卡頓並突然斷電重開。',
    confusers: ['電源過載保護', '機殼風道阻塞', '顯示卡過熱'],
    testPoints: [
      { id: 'tp1', label: 'CPU 散熱器底座溫度', tool: '紅外線溫度計', requiresPowerOff: false, reading: '98.4 °C（急劇攀升）', normalRef: '38–65 °C', isAbnormal: true },
      { id: 'tp2', label: 'CPU PWM 風扇轉動觀察', tool: '目視／聽覺檢查', requiresPowerOff: false, reading: '葉片抖動一下即卡住停轉（0 RPM）', normalRef: '1200–2200 RPM', isAbnormal: true },
      { id: 'tp3', label: 'CPU_FAN 排針供電電壓', tool: '數位三用電表 (DCV)', requiresPowerOff: false, reading: '+12.01 V', normalRef: '+12.0 V', isAbnormal: false },
    ],
    diagnosisOptions: [
      { id: 'd1', label: 'CPU 散熱風扇軸承卡死停轉（主機板供電正常）' },
      { id: 'd2', label: '主機板 CPU_FAN 供電腳位燒毀' },
      { id: 'd3', label: 'SSD 過熱' },
    ],
    correctDiagnosisId: 'd1',
    repairActions: [
      { id: 'r1', label: '斷電後拆換全新 CPU PWM 散熱風扇並確認重塗散熱膏', isCorrect: true },
      { id: 'r2', label: '更換更大瓦數電源供應器', isCorrect: false },
    ],
    postRepairResult: '新風扇穩定運轉 1650 RPM，滿載燒機 CPU 溫度維持 58°C 不再跳電！',
    explanation: '先測得排針有 +12V 即可排除主機板供電問題，確認為風扇本體機械卡死。',
  },
  {
    id: 'case_d', code: '案例 D', deviceKey: 'desk_fan', deviceName: '交流電風扇', title: '電風扇通電嗡嗡叫但扇葉無法旋轉',
    symptom: '按下強風鍵後馬達發出低沉 60Hz 嗡嗡聲，用手輕推扇葉可以緩慢轉動。',
    confusers: ['馬達溫度保險絲熔斷', '電源線斷線', '含油軸承完全咬死'],
    testPoints: [
      { id: 'tp1', label: '斷電手轉扇葉阻力檢查', tool: '目視／聽覺檢查', requiresPowerOff: true, reading: '手轉非常順暢無卡滯', normalRef: '旋轉順滑無阻力', isAbnormal: false },
      { id: 'tp2', label: '主／副繞組直流電阻', tool: '數位三用電表 (Ω/導通)', requiresPowerOff: true, reading: '主繞組 280 Ω / 副繞組 340 Ω（皆導通）', normalRef: '200–500 Ω 導通', isAbnormal: false },
      { id: 'tp3', label: '單相啟動電容 (1.5 μF) 檢測', tool: '數位三用電表 (Ω/導通)', requiresPowerOff: true, reading: '實測容值僅 0.28 μF（嚴重衰退）', normalRef: '1.5 μF ±5%', isAbnormal: true },
    ],
    diagnosisOptions: [
      { id: 'd1', label: '單相馬達啟動電容 (CBB61) 容量衰退，無法建立足夠旋轉磁場' },
      { id: 'd2', label: '溫度保險絲燒斷開路' },
      { id: 'd3', label: '軸承卡死' },
    ],
    correctDiagnosisId: 'd1',
    repairActions: [
      { id: 'r1', label: '斷電並放電後更換同規格 1.5 μF / 450VAC CBB61 啟動電容', isCorrect: true },
      { id: 'r2', label: '剪斷溫度保險絲短接', isCorrect: false },
    ],
    postRepairResult: '更換新啟動電容後，三段風速瞬間有力啟動且運轉安靜！',
    explanation: '手轉順暢＋嗡嗡叫＋推一下會轉，是單相交流馬達啟動電容容量衰退的經典症狀。',
  },
  {
    id: 'case_e', code: '案例 E', deviceKey: 'passive_speaker', deviceName: '被動式音箱', title: '音箱接上擴大機後低音單體完全沒有聲音',
    symptom: '高音單體有微弱高頻聲，但下方低音振膜完全無振動與聲音輸出。',
    confusers: ['擴大機聲道故障', '音箱外部喇叭線斷裂', 'LC 分音器電感斷路'],
    testPoints: [
      { id: 'tp1', label: '交叉測試左右聲道輸出', tool: '目視／聽覺檢查', requiresPowerOff: false, reading: '另一顆正常音箱接同條線發聲正常', normalRef: '擴大機與線材正常', isAbnormal: false },
      { id: 'tp2', label: '低音單體兩端直流電阻 (Re)', tool: '數位三用電表 (Ω/導通)', requiresPowerOff: true, reading: 'OL（無窮大開路）', normalRef: '5.5–7.2 Ω（8Ω 標稱）', isAbnormal: true },
      { id: 'tp3', label: '分音器低通電感導通性', tool: '數位三用電表 (Ω/導通)', requiresPowerOff: true, reading: '0.6 Ω（導通良好）', normalRef: '< 2 Ω', isAbnormal: false },
    ],
    diagnosisOptions: [
      { id: 'd1', label: '低音單體音圈過載燒斷（開路 OL）' },
      { id: 'd2', label: '擴大機功率級燒毀' },
      { id: 'd3', label: '高音電容短路' },
    ],
    correctDiagnosisId: 'd1',
    repairActions: [
      { id: 'r1', label: '更換同阻抗（8 Ω）低音喇叭單體並確保氣密鎖回', isCorrect: true },
      { id: 'r2', label: '把低音接線改接到高音端子', isCorrect: false },
    ],
    postRepairResult: '新單體測得 Re = 6.3 Ω，通訊號測試低頻飽滿、分音銜接正常！',
    explanation: '先用交叉測試排除擴大機，再斷電量測單體直流電阻 Re 即可一秒確認音圈是否燒斷。',
  },
  {
    id: 'case_f', code: '案例 F', deviceKey: 'toy_train', deviceName: '電動玩具火車', title: '電動火車通電馬達高速運轉但無法行駛',
    symptom: '打開開關後車廂內發出「滋滋」高速空轉聲，但四個車輪完全不轉。',
    confusers: ['電池沒電', '直流馬達碳刷磨損', '電源開關接觸不良'],
    testPoints: [
      { id: 'tp1', label: '電池盒輸出電壓', tool: '數位三用電表 (DCV)', requiresPowerOff: false, reading: '3.05 V', normalRef: '2.8–3.2 V', isAbnormal: false },
      { id: 'tp2', label: '馬達軸與第一級減速齒輪嚙合', tool: '目視／聽覺檢查', requiresPowerOff: true, reading: '第二級塑膠大齒輪有 3 顆齒崩斷，馬達齒空轉打滑', normalRef: '齒輪完整嚙合', isAbnormal: true },
    ],
    diagnosisOptions: [
      { id: 'd1', label: '減速齒輪組崩齒導致機械動力傳動中斷' },
      { id: 'd2', label: '直流馬達線圈燒斷' },
      { id: 'd3', label: '電池電量不足' },
    ],
    correctDiagnosisId: 'd1',
    repairActions: [
      { id: 'r1', label: '斷電拆殼並更換新的多級減速齒輪組，確認嚙合順暢', isCorrect: true },
      { id: 'r2', label: '改裝 9V 電池強制超壓驅動', isCorrect: false },
    ],
    postRepairResult: '齒輪順利將高轉速轉為大扭力，火車平穩有力沿軌道前進！',
    explanation: '聽覺已確認馬達有高速旋轉，因此故障位於馬達之後的機械減速傳動鏈而非供電電路。',
  },
  {
    id: 'case_g', code: '案例 G', deviceKey: 'refrigerator', deviceName: '家用電冰箱', title: '冷凍室有微弱冷感但完全無法結冰',
    symptom: '壓縮機持續運轉，冷藏室偏溫，冷凍室溫度停在 +4°C 無法降至 -18°C。',
    confusers: ['電源未插', '門磁開關故障', '照明燈泡燒毀'],
    testPoints: [
      { id: 'tp1', label: '蒸發器盤管外觀檢查', tool: '目視／聽覺檢查', requiresPowerOff: true, reading: '蒸發器表面結滿厚重白霜完全堵死風道', normalRef: '僅薄霜、風道暢通', isAbnormal: true },
      { id: 'tp2', label: '除霜加熱器電阻量測', tool: '數位三用電表 (Ω/導通)', requiresPowerOff: true, reading: 'OL（加熱管開路損壞）', normalRef: '30–80 Ω', isAbnormal: true },
      { id: 'tp3', label: '蒸發器循環風扇檢視', tool: '目視／聽覺檢查', requiresPowerOff: false, reading: '風扇轉動正常，但被冰塊阻擋出風微弱', normalRef: '送風強勁', isAbnormal: false },
    ],
    diagnosisOptions: [
      { id: 'd1', label: '除霜加熱器開路導致蒸發器結厚霜堵死冷風循環' },
      { id: 'd2', label: '冰箱插座沒電' },
      { id: 'd3', label: '冷藏室燈泡燒掉' },
    ],
    correctDiagnosisId: 'd1',
    repairActions: [
      { id: 'r1', label: '斷電徹底融霜並更換正常的除霜加熱器（實測 48 Ω）', isCorrect: true },
      { id: 'r2', label: '直接用尖刀鑿冰（危險！會刺破冷媒管）', isCorrect: false },
    ],
    postRepairResult: '蒸發器熱交換與冷風循環恢復，4 小時後冷凍室穩定降至 -18°C！',
    explanation: '厚霜像隔熱棉包裹蒸發器並堵住風道，斷電量除霜加熱管電阻即可精準定位；絕不可用利器鑿冰以免刺破冷媒管。',
  },
  {
    id: 'case_h', code: '案例 H', deviceKey: 'vacuum_cleaner', deviceName: '電動吸塵器', title: '吸塵器馬達大聲運轉但吸力嚴重不足',
    symptom: '馬達轉速尖銳偏高、機身後方排氣微弱且溫度偏高，幾乎吸不起紙屑。',
    confusers: ['電源線斷路', '碳刷完全磨光', '開關故障'],
    testPoints: [
      { id: 'tp1', label: '吸入口與軟管氣流檢查', tool: '目視／聽覺檢查', requiresPowerOff: true, reading: '軟管暢通無堵塞', normalRef: '無異物堵塞', isAbnormal: false },
      { id: 'tp2', label: 'HEPA 濾網與集塵筒檢查', tool: '目視／聽覺檢查', requiresPowerOff: true, reading: 'HEPA 濾網被細微粉塵完全塞死，幾乎不透光', normalRef: '濾網透氣乾淨', isAbnormal: true },
      { id: 'tp3', label: '馬達外殼工作溫度', tool: '紅外線溫度計', requiresPowerOff: false, reading: '79 °C（因進氣冷卻不足偏高）', normalRef: '45–60 °C', isAbnormal: true },
    ],
    diagnosisOptions: [
      { id: 'd1', label: 'HEPA 濾網嚴重堵塞造成氣流壓降過大與馬達散熱不足' },
      { id: 'd2', label: '馬達線圈燒斷' },
      { id: 'd3', label: '保險絲熔斷' },
    ],
    correctDiagnosisId: 'd1',
    repairActions: [
      { id: 'r1', label: '斷電清理集塵筒並更換全新 HEPA 濾網，確認密封圈密合', isCorrect: true },
      { id: 'r2', label: '拆除濾網直接裸奔運轉（粉塵會瞬間毀損高速馬達葉輪）', isCorrect: false },
    ],
    postRepairResult: '吸力恢復至額定真空度，馬達冷卻氣流順暢、機身溫度回降至 48°C！',
    explanation: '吸塵器依靠進氣流同時冷卻串激馬達；濾網堵死不但吸力歸零，更會導致馬達過熱燒毀。',
  },
]

export default function FaultDiagnosisPage() {
  const qc = useQueryClient()
  const histQ = useQuery({ queryKey: ['eng-diag'], queryFn: () => api.get<{ best: Record<string, { score: number; repaired_successfully: boolean }> }>('/engineering/diagnosis/history') })

  const [caseId, setCaseId] = useState(FAULT_CASES[0].id)
  const cur = FAULT_CASES.find((c) => c.id === caseId) ?? FAULT_CASES[0]

  const [powerOff, setPowerOff] = useState(false)
  const [measuredIds, setMeasuredIds] = useState<string[]>([])
  const [safetyViolations, setSafetyViolations] = useState(0)
  const [safetyWarn, setSafetyWarn] = useState<string | null>(null)
  const [pickedDiag, setPickedDiag] = useState('')
  const [pickedRepair, setPickedRepair] = useState('')
  const [result, setResult] = useState<{ ok: boolean; score: number; xp: number; msg: string } | null>(null)

  const submitMut = useMutation({
    mutationFn: (body: { diagnosed_correctly: boolean; repaired_successfully: boolean; score: number; safety_ok: boolean; measurements_taken: number }) =>
      api.post<{ xp_earned: number }>('/engineering/diagnosis/submit', {
        case_id: cur.id, device_key: cur.deviceKey, ...body, unnecessary_removals: 0, seconds_spent: 45,
      }),
    onSuccess: (d, vars) => {
      qc.invalidateQueries({ queryKey: ['eng-diag'] })
      qc.invalidateQueries({ queryKey: ['eng-skills'] })
      qc.invalidateQueries({ queryKey: ['progress'] })
      setResult({
        ok: vars.repaired_successfully,
        score: vars.score,
        xp: d.xp_earned,
        msg: vars.repaired_successfully ? cur.postRepairResult : '診斷或維修方式有誤，尚未排除故障，請重新檢視量測數據！',
      })
    },
  })

  const selectCase = (id: string) => {
    setCaseId(id)
    setPowerOff(false)
    setMeasuredIds([])
    setSafetyViolations(0)
    setSafetyWarn(null)
    setPickedDiag('')
    setPickedRepair('')
    setResult(null)
  }

  const runTestPoint = (tp: TestPoint) => {
    if (tp.requiresPowerOff && !powerOff) {
      setSafetyViolations((v) => v + 1)
      setSafetyWarn(`虛擬安全警告！執行「${tp.label}（${tp.tool}）」前必須先切換上方「切斷電源」！`)
      return
    }
    setSafetyWarn(null)
    if (!measuredIds.includes(tp.id)) setMeasuredIds((m) => [...m, tp.id])
  }

  const handleSubmit = () => {
    const diagOk = pickedDiag === cur.correctDiagnosisId
    const repOk = !!cur.repairActions.find((r) => r.id === pickedRepair)?.isCorrect
    const repaired = diagOk && repOk
    const abnormalCount = cur.testPoints.filter((t) => t.isAbnormal && measuredIds.includes(t.id)).length
    let score = 0
    if (diagOk) score += 45
    if (repOk) score += 35
    score += Math.min(20, abnormalCount * 10 + (measuredIds.length > 0 ? 5 : 0))
    score = Math.max(0, Math.min(100, score - safetyViolations * 15))
    submitMut.mutate({
      diagnosed_correctly: diagOk,
      repaired_successfully: repaired,
      score,
      safety_ok: safetyViolations === 0,
      measurements_taken: measuredIds.length,
    })
  }

  const bestMap = histQ.data?.best ?? {}

  return (
    <div className="mx-auto max-w-6xl space-y-4 p-4">
      <div>
        <h1 className="text-xl font-bold">故障診斷實驗室（案例 A–H 實戰維修）</h1>
        <p className="text-sm text-ink-400">切勿憑症狀猜答案！先遵守虛擬斷電安全規範，逐步量測關鍵測點取得真實數據，再下診斷與執行修復並通過通電測試。</p>
      </div>

      <div className="grid gap-4 lg:grid-cols-12">
        {/* Case List */}
        <div className="space-y-2 lg:col-span-4">
          {FAULT_CASES.map((c) => {
            const b = bestMap[c.id]
            return (
              <button key={c.id} onClick={() => selectCase(c.id)}
                className={`card w-full text-left transition ${c.id === cur.id ? 'border-brand-500 bg-brand-500/10' : 'hover:border-ink-600'}`}>
                <div className="flex items-center justify-between text-xs">
                  <span className="font-mono text-brand-400">{c.code} · {c.deviceName}</span>
                  {b?.repaired_successfully && <span className="badge bg-emerald-500/20 text-emerald-300">已修復 {b.score}分</span>}
                </div>
                <div className="mt-1 font-semibold text-sm">{c.title}</div>
              </button>
            )
          })}
        </div>

        {/* Active Workbench */}
        <div className="card space-y-4 lg:col-span-8">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <div className="text-xs font-mono text-brand-400">{cur.code} · {cur.deviceName}</div>
              <h2 className="text-lg font-bold">{cur.title}</h2>
              <p className="mt-1 text-sm text-ink-200">症狀描述：{cur.symptom}</p>
              <p className="mt-0.5 text-xs text-ink-400">可能混淆原因：{cur.confusers.join('、')}</p>
            </div>
            <button onClick={() => { setPowerOff(!powerOff); setSafetyWarn(null) }}
              className={`rounded-lg border px-3 py-1.5 text-xs font-semibold ${powerOff ? 'border-emerald-500 bg-emerald-500/20 text-emerald-200' : 'border-amber-500 bg-amber-500/20 text-amber-200'}`}>
              {powerOff ? '🟢 已斷電（可安全測電阻／拆檢）' : '⚡ 設備通電中（可測帶電電壓／溫度）'}
            </button>
          </div>

          {safetyWarn && (
            <div className="rounded-lg border border-rose-500/40 bg-rose-500/15 p-2.5 text-xs text-rose-200 flex items-center gap-2">
              <AlertTriangle size={15} />{safetyWarn}（安全違規累計 {safetyViolations} 次）
            </div>
          )}

          {/* Step 1: Test Points */}
          <div className="space-y-2">
            <div className="label flex items-center gap-1"><Stethoscope size={13} />步驟 1：執行檢測與量測（不會預先洩漏答案）</div>
            <div className="space-y-2">
              {cur.testPoints.map((tp) => {
                const done = measuredIds.includes(tp.id)
                return (
                  <div key={tp.id} className="rounded-xl border border-ink-800 bg-ink-950/60 p-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <div className="text-sm font-medium">{tp.label}</div>
                        <div className="text-xs text-ink-400">工具：{tp.tool} · {tp.requiresPowerOff ? '須先斷電' : '須通電檢測'}</div>
                      </div>
                      <button className={done ? 'btn-ghost text-xs' : 'btn-primary text-xs'} onClick={() => runTestPoint(tp)}>
                        <Play size={12} />{done ? '重新量測' : '執行檢測'}
                      </button>
                    </div>
                    {done && (
                      <div className={`mt-2 rounded-lg px-2.5 py-1.5 text-xs ${tp.isAbnormal ? 'bg-rose-500/15 text-rose-200 border border-rose-500/30' : 'bg-emerald-500/10 text-emerald-200 border border-emerald-500/20'}`}>
                        <div><strong>實測結果：</strong>{tp.reading}</div>
                        <div className="opacity-80">正常參考值：{tp.normalRef}</div>
                      </div>
                    )}
                  </div>
                )
              })}
            </div>
          </div>

          {/* Step 2 & 3: Diagnose & Repair */}
          <div className="grid gap-3 md:grid-cols-2">
            <div className="space-y-1.5">
              <div className="label">步驟 2：判定根本故障原因</div>
              {cur.diagnosisOptions.map((d) => (
                <button key={d.id} onClick={() => setPickedDiag(d.id)}
                  className={`w-full rounded-lg border px-3 py-2 text-left text-xs ${pickedDiag === d.id ? 'border-brand-500 bg-brand-500/20 text-brand-200' : 'border-ink-800 bg-ink-950'}`}>
                  {d.label}
                </button>
              ))}
            </div>
            <div className="space-y-1.5">
              <div className="label flex items-center gap-1"><Wrench size={12} />步驟 3：選擇維修與更換處置</div>
              {cur.repairActions.map((r) => (
                <button key={r.id} onClick={() => setPickedRepair(r.id)}
                  className={`w-full rounded-lg border px-3 py-2 text-left text-xs ${pickedRepair === r.id ? 'border-emerald-500 bg-emerald-500/20 text-emerald-200' : 'border-ink-800 bg-ink-950'}`}>
                  {r.label}
                </button>
              ))}
            </div>
          </div>

          <button className="btn-primary text-sm" disabled={!pickedDiag || !pickedRepair || submitMut.isPending} onClick={handleSubmit}>
            <ShieldCheck size={16} />執行修復並進行通電驗收
          </button>

          {result && (
            <div className={`rounded-xl border p-3 text-sm ${result.ok ? 'border-emerald-500/40 bg-emerald-500/10' : 'border-rose-500/40 bg-rose-500/10'}`}>
              <div className="flex items-center gap-2 font-bold">
                {result.ok ? <CheckCircle2 className="text-emerald-400" size={18} /> : <AlertTriangle className="text-rose-400" size={18} />}
                <span>{result.ok ? `修復成功！綜合維修評分：${result.score} 分` : `修復失敗（得分 ${result.score}）`}</span>
                {result.xp > 0 && <span className="badge bg-amber-500/20 text-amber-300">+{result.xp} XP</span>}
              </div>
              <p className="mt-1 text-xs text-ink-200">{result.msg}</p>
              <p className="mt-1 text-xs text-brand-300">工程師解析：{cur.explanation}</p>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
