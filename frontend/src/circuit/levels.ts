// 40 hands-on circuit levels across 4 stages. Each has an initial circuit, functional success
// conditions, 4-tier hints and a reference solution (verified by src/circuit/levels.test.ts).
import type { Condition } from './checker'
import { EXTRA_LEVELS } from './levelsExtra'
import { type Annotation, type Circuit, type CircuitComponent, type ComponentType, type Wire, infoOf } from './model'
import type { MeterState, Tool } from './store'

export type LevelKind = 'identify' | 'build' | 'annotate' | 'measure' | 'troubleshoot' | 'design'

export interface LevelSolution {
  circuit?: Circuit
  powered?: boolean
  meter?: Partial<MeterState>
  identify?: string[][]
  faultMarks?: string[]
  terminals?: string[]
  answerValue?: number
}

export interface LevelDef {
  id: string
  number: number
  stage?: 1 | 2 | 3 | 4
  title: string
  concept: string
  difficulty: 1 | 2 | 3 | 4 | 5
  xp: number
  kind: LevelKind
  instructions: string
  tools: Tool[]
  meter?: boolean
  allowInspector?: boolean
  hideCurrents?: boolean
  initial: Circuit
  initialPowered?: boolean
  conditions: Condition[]
  hints: [string, string, string, string]
  steps: string[]
  explanation: string
  formula?: string
  solution: LevelSolution
  video?: { title: string; startSec: number }
}

export const LEVEL_STAGES = [
  { stage: 1 as const, title: '第一階段：電路基礎與串並聯（L01–L10）', subtitle: '元件符號、端子接線、閉合迴路、開關、串並聯與歐姆定律' },
  { stage: 2 as const, title: '第二階段：分壓、三用電表與故障排除（L11–L20）', subtitle: '無負載分壓、極性標示、電壓／電流／電阻量測與基礎檢修' },
  { stage: 3 as const, title: '第三階段：克希荷夫、橋式與電路定理（L21–L30）', subtitle: '邏輯開關、負載效應、分流、KCL／KVL、惠斯登電橋、重疊、最大功率與戴維寧' },
  { stage: 4 as const, title: '第四階段：保護元件、直流穩態與綜合挑戰（L31–L40）', subtitle: '保險絲、雙燈獨立控制、通路蜂鳴查線、調光、電容／電感直流特性與總決戰' },
]

export const stageOf = (l: LevelDef): 1 | 2 | 3 | 4 => l.stage ?? (l.number <= 10 ? 1 : l.number <= 20 ? 2 : l.number <= 30 ? 3 : 4)

const C = (id: string, type: ComponentType, x: number, y: number, rotation = 0, params: CircuitComponent['params'] = {}, extra: Partial<CircuitComponent> = {}): CircuitComponent => ({
  id, type, label: id, x, y, rotation, params: { ...infoOf(type).defaults, ...params }, fault: 'none', ...extra,
})
const end = (s: string) => { const [componentId, terminal] = s.split('.'); return { componentId, terminal } }
const W = (id: string, a: string, b: string, bends: { x: number; y: number }[] = [], extra: Partial<Wire> = {}): Wire => ({ id, a: end(a), b: end(b), bends, color: '#38bdf8', ...extra })
const circuit = (id: string, components: CircuitComponent[], wires: Wire[] = [], annotations: Annotation[] = []): Circuit => ({ id, name: id, version: 1, components, wires, annotations })
const withWires = (base: Circuit, wires: Wire[], patch?: (c: Circuit) => void): Circuit => {
  const c = structuredClone(base)
  c.wires = [...c.wires, ...wires]
  patch?.(c)
  return c
}
const LOCK = { locked: { edit: true, delete: true } }

const V = {
  basics: { title: '電壓、電流與電阻', startSec: 81 },
  network: { title: '電阻網路', startSec: 283 },
  kirchhoff: { title: '克希荷夫定律', startSec: 478 },
}

// ---------------------------------------------------------------- shared circuits
const seriesLoop = (v: number, r1: number, r2: number, flipR2 = false) => circuit('series', [
  C('B1', 'battery', 160, 300, 90, { voltage: v }, LOCK),
  C('R1', 'resistor', 360, 160, 0, { resistance: r1 }, LOCK),
  C('R2', 'resistor', 560, 300, flipR2 ? 270 : 90, { resistance: r2 }, LOCK),
], [
  W('w1', 'B1.pos', 'R1.a', [{ x: 160, y: 160 }]),
  W('w2', 'R1.b', flipR2 ? 'R2.b' : 'R2.a', [{ x: 560, y: 160 }]),
  W('w3', flipR2 ? 'R2.a' : 'R2.b', 'B1.neg', [{ x: 560, y: 440 }, { x: 160, y: 440 }]),
])

const parallelPair = (v: number, r1: number, r2: number) => circuit('parallel', [
  C('B1', 'battery', 140, 300, 90, { voltage: v }, LOCK),
  C('J1', 'junction', 340, 160, 0, {}, LOCK),
  C('J2', 'junction', 340, 440, 0, {}, LOCK),
  C('R1', 'resistor', 340, 300, 90, { resistance: r1 }, LOCK),
  C('R2', 'resistor', 560, 300, 90, { resistance: r2 }, LOCK),
], [
  W('w1', 'B1.pos', 'J1.j', [{ x: 140, y: 160 }]),
  W('w2', 'J1.j', 'R1.a'),
  W('w3', 'J1.j', 'R2.a', [{ x: 560, y: 160 }]),
  W('w4', 'R1.b', 'J2.j'),
  W('w5', 'R2.b', 'J2.j', [{ x: 560, y: 440 }]),
  W('w6', 'J2.j', 'B1.neg', [{ x: 140, y: 440 }]),
])

// ---------------------------------------------------------------- levels
const L01 = circuit('L01', [
  C('B1', 'battery', 160, 300, 90, { voltage: 9 }, LOCK),
  C('S1', 'switch', 360, 160, 0, { closed: true }, LOCK),
  C('R1', 'resistor', 560, 300, 90, { resistance: 220 }, LOCK),
  C('R2', 'resistor', 360, 440, 180, { resistance: 330 }, LOCK),
], [
  W('w1', 'B1.pos', 'S1.a', [{ x: 160, y: 160 }]), W('w2', 'S1.b', 'R1.a', [{ x: 560, y: 160 }]),
  W('w3', 'R1.b', 'R2.a', [{ x: 560, y: 440 }]), W('w4', 'R2.b', 'B1.neg', [{ x: 160, y: 440 }]),
])

const L02 = circuit('L02', [
  C('B1', 'battery', 200, 300, 90, { voltage: 9 }, LOCK),
  C('R1', 'resistor', 520, 300, 90, { resistance: 100 }, LOCK),
])

const L03 = circuit('L03', [
  C('B1', 'battery', 200, 300, 90, { voltage: 12 }, LOCK),
  C('L1', 'lamp', 520, 300, 90, { resistance: 24, ratedPower: 6 }, LOCK),
])

const L04 = circuit('L04', [
  C('B1', 'battery', 160, 300, 90, { voltage: 12 }, LOCK),
  C('S1', 'switch', 360, 160, 0, { closed: false }, { locked: { delete: true } }),
  C('L1', 'lamp', 560, 300, 90, { resistance: 24, ratedPower: 6 }, LOCK),
])

const L06 = circuit('L06', [
  C('B1', 'battery', 160, 300, 90, { voltage: 12 }, LOCK),
  C('R1', 'resistor', 400, 180, 0, { resistance: 100 }, LOCK),
  C('R2', 'resistor', 400, 420, 0, { resistance: 200 }, LOCK),
])

const L08 = circuit('L08', [
  C('B1', 'battery', 140, 300, 90, { voltage: 12 }, LOCK),
  C('J1', 'junction', 320, 160, 0, {}, LOCK),
  C('R1', 'resistor', 320, 280, 90, { resistance: 100 }, LOCK),
  C('R2', 'resistor', 520, 280, 90, { resistance: 100 }, LOCK),
  C('J2', 'junction', 420, 400, 0, {}, LOCK),
  C('R3', 'resistor', 420, 500, 90, { resistance: 50 }, LOCK),
], [
  W('w1', 'B1.pos', 'J1.j', [{ x: 140, y: 160 }]), W('w2', 'J1.j', 'R1.a'), W('w3', 'J1.j', 'R2.a', [{ x: 520, y: 160 }]),
  W('w4', 'R1.b', 'J2.j', [{ x: 320, y: 400 }]), W('w5', 'R2.b', 'J2.j', [{ x: 520, y: 400 }]),
  W('w6', 'J2.j', 'R3.a'), W('w7', 'R3.b', 'B1.neg', [{ x: 420, y: 600 }, { x: 140, y: 600 }]),
])

const L09 = circuit('L09', [
  C('B1', 'battery', 120, 300, 90, { voltage: 15 }, LOCK),
  C('R1', 'resistor', 320, 140, 0, { resistance: 10 }, LOCK),
  C('R2', 'resistor', 520, 140, 0, { resistance: 5 }, LOCK),
  C('R3', 'resistor', 320, 300, 0, { resistance: 30 }, LOCK),
  C('R4', 'resistor', 520, 300, 0, { resistance: 30 }, LOCK),
  C('R5', 'resistor', 420, 460, 0, { resistance: 20 }, LOCK),
])

const L10 = circuit('L10', [
  C('B1', 'battery', 120, 300, 90, { voltage: 12 }, LOCK),
  C('R1', 'resistor', 320, 140, 0, { resistance: 12 }, LOCK),
  C('R2', 'resistor', 520, 140, 0, { resistance: 48 }, LOCK),
  C('R3', 'resistor', 320, 300, 0, { resistance: 48 }, LOCK),
  C('R4', 'resistor', 520, 300, 0, { resistance: 6 }, LOCK),
  C('J1', 'junction', 280, 460, 0, {}, { locked: { edit: true } }),
  C('J2', 'junction', 560, 460, 0, {}, { locked: { edit: true } }),
])

const L11 = circuit('L11', [
  C('B1', 'battery', 120, 300, 90, { voltage: 12 }, LOCK),
  C('R1', 'resistor', 320, 140, 0, { resistance: 1000 }, LOCK),
  C('R2', 'resistor', 520, 140, 0, { resistance: 1000 }, LOCK),
  C('R3', 'resistor', 320, 300, 0, { resistance: 2000 }, LOCK),
  C('R4', 'resistor', 520, 300, 0, { resistance: 3000 }, LOCK),
  C('Vout', 'testpoint', 700, 220, 0, {}, LOCK),
  C('GND', 'ground', 120, 520, 0, {}, LOCK),
])

const L13 = circuit('L13', [C('B1', 'battery', 400, 300, 90, { voltage: 9 }, LOCK)])

const L14 = (() => {
  const c = seriesLoop(12, 1000, 2000)
  c.id = 'L14'
  return c
})()

const L17 = circuit('L17', [
  C('B1', 'battery', 140, 300, 90, { voltage: 12 }, LOCK),
  C('S1', 'switch', 340, 160, 0, { closed: true }, LOCK),
  C('R1', 'resistor', 560, 300, 90, { resistance: 10 }, LOCK),
  C('L1', 'lamp', 340, 440, 180, { resistance: 24, ratedPower: 6 }, LOCK),
], [
  W('w1', 'B1.pos', 'S1.a', [{ x: 140, y: 160 }], { locked: true }), W('w2', 'S1.b', 'R1.a', [{ x: 560, y: 160 }], { locked: true }),
  W('w3', 'R1.b', 'L1.a', [{ x: 560, y: 440 }], { locked: true, fault: 'open' }), W('w4', 'L1.b', 'B1.neg', [{ x: 140, y: 440 }], { locked: true }),
])

const L18 = circuit('L18', [
  C('B1', 'battery', 140, 300, 90, { voltage: 12 }, LOCK),
  C('R1', 'resistor', 340, 160, 0, { resistance: 100 }, LOCK),
  C('R2', 'resistor', 560, 300, 90, { resistance: 100 }, { ...LOCK, fault: 'short' }),
  C('R3', 'resistor', 340, 440, 180, { resistance: 100 }, LOCK),
], [
  W('w1', 'B1.pos', 'R1.a', [{ x: 140, y: 160 }], { locked: true }), W('w2', 'R1.b', 'R2.a', [{ x: 560, y: 160 }], { locked: true }),
  W('w3', 'R2.b', 'R3.a', [{ x: 560, y: 440 }], { locked: true }), W('w4', 'R3.b', 'B1.neg', [{ x: 140, y: 440 }], { locked: true }),
])

const L19 = circuit('L19', [
  C('B1', 'battery', 160, 300, 90, { voltage: 12 }, LOCK),
  C('S1', 'switch', 360, 160, 0, { closed: false }, { locked: { delete: true } }),
  C('L1', 'lamp', 560, 300, 90, { resistance: 24, ratedPower: 6 }, LOCK),
], [
  W('w1', 'B1.pos', 'S1.a', [{ x: 160, y: 160 }]),
  W('w2', 'S1.b', 'L1.a', [{ x: 560, y: 160 }]),
  { id: 'w3', a: end('L1.b'), b: { x: 300, y: 500 }, bends: [{ x: 560, y: 500 }], color: '#38bdf8' },
])

const L20 = circuit('L20', [
  C('B1', 'battery', 120, 300, 90, { voltage: 9 }, LOCK),
  C('R1', 'resistor', 340, 140, 0, { resistance: 100 }, LOCK),
  C('R2', 'resistor', 340, 300, 0, { resistance: 100 }, LOCK),
  C('R3', 'resistor', 340, 460, 0, { resistance: 100 }, LOCK),
  C('J1', 'junction', 560, 220, 0, {}, { locked: { edit: true } }),
  C('J2', 'junction', 560, 400, 0, {}, { locked: { edit: true } }),
])

const meterOn = (dial: MeterState['dial'], redJack: MeterState['redJack'], red: string, black: string): Partial<MeterState> => ({
  visible: true, dial, redJack, blackJack: 'COM', red: { key: red, x: 0, y: 0 }, black: { key: black, x: 0, y: 0 },
})

export const LEVELS: LevelDef[] = [
  {
    id: 'L01', number: 1, title: '辨識電池、電阻及開關', concept: '電路元件符號', difficulty: 1, xp: 50, kind: 'identify',
    instructions: '依照左側題目，用「辨識」工具點選電路圖中對應的元件，每一步完成後按「確認這一步」。',
    tools: ['identify'], initial: L01,
    conditions: [{ type: 'identify_steps', steps: [
      { prompt: '請點選電池（Battery）', answers: [['B1']] },
      { prompt: '請點選所有電阻（Resistor）', answers: [['R1', 'R2']] },
      { prompt: '請點選開關（Switch）', answers: [['S1']] },
    ] }],
    hints: ['電路符號是元件的「簡筆畫」。', '電池＝一長一短兩條平行線；電阻＝鋸齒線；開關＝一段可以掀開的斜線。', '這個電路有兩顆電阻，要一起選。', '依序點 B1 → 確認；點 R1、R2 → 確認；點 S1 → 確認。'],
    steps: ['點選 B1，按「確認這一步」', '點選 R1 與 R2，按「確認這一步」', '點選 S1，按「確認這一步」'],
    explanation: '電池的長線是正極、短線是負極；電阻以鋸齒線表示；開關以可轉動的刀片表示。辨識符號是讀懂電路圖的第一步。',
    solution: { identify: [['B1'], ['R1', 'R2'], ['S1']] }, video: V.basics,
  },
  {
    id: 'L02', number: 2, title: '將電線連接到指定端子', concept: '端子與導線', difficulty: 1, xp: 60, kind: 'build',
    instructions: '用導線把電池正極（+）接到 R1 的 a 端，再把 R1 的 b 端接回電池負極（−）。從端子按住拖曳即可拉出電線。',
    tools: ['select', 'wire'], initial: L02,
    conditions: [
      { type: 'connected', a: { label: 'B1', terminal: 'pos' }, b: { label: 'R1', terminal: 'a' } },
      { type: 'connected', a: { label: 'R1', terminal: 'b' }, b: { label: 'B1', terminal: 'neg' } },
      { type: 'no_short_circuit' },
    ],
    hints: ['每個元件兩端的小圓點就是「端子」。', '導線只有接到端子上才算電氣連接。', '電池上方標「+」的端子是正極；R1 上方是 a 端。', '從 B1 的 + 端子拖到 R1 上方端子放開；再從 R1 下方端子拖到 B1 的 − 端子。'],
    steps: ['從 B1 + 拖曳到 R1 a', '從 R1 b 拖曳到 B1 −'],
    explanation: '電路中的連接是「端子對端子」的關係，跟畫面上的線怎麼彎無關。只要兩個端子之間有導線，它們就是同一個電氣節點。',
    solution: { circuit: withWires(L02, [W('s1', 'B1.pos', 'R1.a', [{ x: 200, y: 200 }, { x: 520, y: 200 }]), W('s2', 'R1.b', 'B1.neg', [{ x: 520, y: 400 }, { x: 200, y: 400 }])]) },
    video: V.basics,
  },
  {
    id: 'L03', number: 3, title: '建立第一個閉合電路', concept: '閉合迴路', difficulty: 1, xp: 70, kind: 'build',
    instructions: '把電池與燈泡接成一個閉合迴路，讓燈泡發亮。',
    tools: ['select', 'wire'], initial: L03,
    conditions: [{ type: 'closed_circuit' }, { type: 'no_short_circuit' }, { type: 'lamp_lit', label: 'L1' }],
    hints: ['電流必須能「從電源出發、繞一圈、回到電源」。', 'I = V / R：12 V ÷ 24 Ω = 0.5 A。', '燈泡兩端都要接線，且不能把電池兩端直接接在一起。', '連接 B1+ → L1 a，L1 b → B1−。'],
    steps: ['B1 + 接到 L1 a', 'L1 b 接到 B1 −'],
    explanation: '電流需要一條完整的迴路。燈泡 24 Ω 接 12 V，電流 0.5 A，功率 P = VI = 6 W，正好是額定功率。',
    formula: 'I = \\frac{V}{R},\\; P = VI',
    solution: { circuit: withWires(L03, [W('s1', 'B1.pos', 'L1.a', [{ x: 200, y: 200 }, { x: 520, y: 200 }]), W('s2', 'L1.b', 'B1.neg', [{ x: 520, y: 400 }, { x: 200, y: 400 }])]) },
    video: V.basics,
  },
  {
    id: 'L04', number: 4, title: '使用開關控制燈泡', concept: '開關與串聯', difficulty: 1, xp: 80, kind: 'build',
    instructions: '連接電池、開關和燈泡，讓開關閉合時燈泡亮、斷開時燈泡熄滅。點兩下開關可以切換。',
    tools: ['select', 'wire'], initial: L04,
    conditions: [{ type: 'switch_controls_lamp', switch: 'S1', lamp: 'L1' }, { type: 'no_short_circuit' }],
    hints: ['開關要「切斷」燈泡唯一的電流路徑。', '開關斷開＝電阻無限大；閉合＝導線。', '開關必須和燈泡串聯，不能並聯在燈泡兩端。', 'B1+ → S1 a，S1 b → L1 a，L1 b → B1−。'],
    steps: ['B1 + 接 S1 a', 'S1 b 接 L1 a', 'L1 b 接 B1 −', '點兩下開關測試'],
    explanation: '開關與燈泡串聯時，斷開開關就切斷整個迴路。若把開關並聯在燈泡上，閉合時反而會把燈泡短路。',
    solution: { circuit: withWires(L04, [W('s1', 'B1.pos', 'S1.a', [{ x: 160, y: 160 }]), W('s2', 'S1.b', 'L1.a', [{ x: 560, y: 160 }]), W('s3', 'L1.b', 'B1.neg', [{ x: 560, y: 440 }, { x: 160, y: 440 }])]) },
    video: V.basics,
  },
  {
    id: 'L05', number: 5, title: '標示傳統電流方向', concept: '傳統電流方向', difficulty: 2, xp: 90, kind: 'annotate',
    instructions: '用「箭頭」工具，在 R1 與 R2 旁邊各畫一個箭頭，表示傳統電流（正電荷）流動的方向。',
    tools: ['arrow', 'eraser', 'select'], initial: seriesLoop(12, 100, 200),
    conditions: [{ type: 'current_arrows', labels: ['R1', 'R2'] }],
    hints: ['傳統電流從電源正極流出，經過外部電路回到負極。', '電池長線（+）在上方。', '沿著導線追蹤：B1+ → R1 → R2 → B1−。', '在 R1 上由左往右拖出箭頭；在 R2 上由上往下拖出箭頭。'],
    steps: ['選箭頭工具', '在 R1 上由左往右拖曳', '在 R2 上由上往下拖曳'],
    explanation: '傳統電流方向定義為正電荷移動的方向：在電源外部由高電位（+）流向低電位（−）。電子實際的移動方向相反。',
    solution: { circuit: (() => { const c = seriesLoop(12, 100, 200); c.annotations = [
      { id: 'a1', kind: 'arrow', points: [{ x: 330, y: 140 }, { x: 390, y: 140 }], targetComponentId: 'R1', direction: 'a_to_b' },
      { id: 'a2', kind: 'arrow', points: [{ x: 580, y: 270 }, { x: 580, y: 330 }], targetComponentId: 'R2', direction: 'a_to_b' },
    ]; return c })() },
    video: V.basics,
  },
  {
    id: 'L06', number: 6, title: '建立兩顆電阻串聯電路', concept: '串聯', difficulty: 2, xp: 100, kind: 'build',
    instructions: '用 12 V 電池、R1（100 Ω）、R2（200 Ω）組成串聯電路。',
    tools: ['select', 'wire'], initial: L06,
    conditions: [{ type: 'series', labels: ['R1', 'R2'] }, { type: 'closed_circuit' }, { type: 'no_short_circuit' }, { type: 'component_current', label: 'R2', target: 0.04, tolerance: 0.0005 }],
    hints: ['串聯＝頭尾相接，排成一條路。', 'R_eq = R1 + R2 = 300 Ω，I = 12/300 = 0.04 A。', 'R1 與 R2 之間的接點不能再分岔到其他地方。', 'B1+ → R1 a，R1 b → R2 a，R2 b → B1−。'],
    steps: ['B1 + 接 R1 a', 'R1 b 接 R2 a', 'R2 b 接 B1 −'],
    explanation: '串聯時同一個電流流過每顆電阻，總電阻直接相加：300 Ω，電流 0.04 A；R1 分到 4 V，R2 分到 8 V，合計 12 V（KVL）。',
    formula: 'R_{eq} = R_1 + R_2',
    solution: { circuit: withWires(L06, [W('s1', 'B1.pos', 'R1.a', [{ x: 160, y: 180 }]), W('s2', 'R1.b', 'R2.a', [{ x: 480, y: 300 }, { x: 320, y: 300 }, { x: 320, y: 420 }]), W('s3', 'R2.b', 'B1.neg', [{ x: 520, y: 420 }, { x: 520, y: 520 }, { x: 160, y: 520 }])]) },
    video: V.network,
  },
  {
    id: 'L07', number: 7, title: '建立兩顆電阻並聯電路', concept: '並聯', difficulty: 2, xp: 100, kind: 'build',
    instructions: '用同樣的元件組成並聯電路：R1 與 R2 兩端分別接在同樣兩個節點上。',
    tools: ['select', 'wire'], initial: (() => { const c = structuredClone(L06); c.id = 'L07'; return c })(),
    conditions: [{ type: 'parallel', labels: ['R1', 'R2'] }, { type: 'closed_circuit' }, { type: 'no_short_circuit' }, { type: 'source_current_magnitude', target: 0.18, tolerance: 0.001 }],
    hints: ['並聯＝頭接頭、尾接尾。', '1/R_eq = 1/100 + 1/200，R_eq ≈ 66.7 Ω，總電流 0.18 A。', '同一個端子可以接很多條線；也可以點電線中間建立分支。', 'B1+ 同時接 R1 a 與 R2 a；R1 b 與 R2 b 同時接回 B1−。'],
    steps: ['B1 + 接 R1 a', 'B1 + 再拉一條到 R2 a', 'R1 b 接 B1 −', 'R2 b 接 B1 −'],
    explanation: '並聯時每顆電阻兩端電壓相同（12 V）。R1 電流 0.12 A、R2 電流 0.06 A，總電流 0.18 A = 兩支路電流相加（KCL）。',
    formula: '\\frac{1}{R_{eq}} = \\frac{1}{R_1} + \\frac{1}{R_2}',
    solution: { circuit: withWires(L06, [W('s1', 'B1.pos', 'R1.a', [{ x: 160, y: 180 }]), W('s2', 'B1.pos', 'R2.a', [{ x: 160, y: 180 }, { x: 260, y: 180 }, { x: 260, y: 420 }]), W('s3', 'R1.b', 'B1.neg', [{ x: 600, y: 180 }, { x: 600, y: 520 }, { x: 160, y: 520 }]), W('s4', 'R2.b', 'B1.neg', [{ x: 600, y: 420 }, { x: 600, y: 520 }, { x: 160, y: 520 }])]) },
    video: V.network,
  },
  {
    id: 'L08', number: 8, title: '辨識相同電位的節點', concept: '節點與等電位', difficulty: 2, xp: 100, kind: 'identify',
    instructions: '用「辨識」工具點選端子（小圓點），選出至少 3 個「電位相同」、而且分屬不同元件的端子。',
    tools: ['identify'], initial: L08,
    conditions: [{ type: 'equipotential_selection', minTerminals: 3 }],
    hints: ['理想導線兩端的電位相同。', '用導線連在一起的所有端子＝同一個節點。', '找一個接了很多條線的接點，例如 J2。', '例如：R1 下端、R2 下端、R3 上端。'],
    steps: ['點選 R1 的 b 端子', '點選 R2 的 b 端子', '點選 R3 的 a 端子', '按「檢查答案」'],
    explanation: '節點是由理想導線連在一起的所有點，整個節點只有一個電位。節點電壓法就是以「每個節點一個未知電位」來列方程式。',
    solution: { terminals: ['R1:b', 'R2:b', 'R3:a'] }, video: V.kirchhoff,
  },
  {
    id: 'L09', number: 9, title: '使用兩個電阻組成 15 Ω', concept: '等效電阻', difficulty: 3, xp: 120, kind: 'design',
    instructions: '從 5 顆電阻中選出 2 顆，接到 15 V 電池上，使電池看到的等效電阻為 15 Ω。任何正確接法都算過關。',
    tools: ['select', 'wire'], initial: L09,
    conditions: [{ type: 'equivalent_resistance', target: 15, tolerance: 0.05 }, { type: 'uses_components', componentType: 'resistor', min: 2, max: 2 }, { type: 'closed_circuit' }, { type: 'no_short_circuit' }],
    hints: ['可以串聯，也可以並聯。', '串聯：R1 + R2；並聯：R1R2/(R1+R2)。', '10 + 5 = 15；30 ∥ 30 = 15。', '例如：B1+ → R1 → R2 → B1−。'],
    steps: ['B1 + 接 R1 a', 'R1 b 接 R2 a', 'R2 b 接 B1 −'],
    explanation: '有兩種解：10 Ω 與 5 Ω 串聯，或兩顆 30 Ω 並聯。系統以實際等效電阻判定，所以兩種接法都會過關。',
    formula: 'R_s = R_1 + R_2,\\quad R_p = \\frac{R_1 R_2}{R_1 + R_2}',
    solution: { circuit: withWires(L09, [W('s1', 'B1.pos', 'R1.a', [{ x: 120, y: 140 }]), W('s2', 'R1.b', 'R2.a'), W('s3', 'R2.b', 'B1.neg', [{ x: 620, y: 140 }, { x: 620, y: 560 }, { x: 120, y: 560 }])]) },
    video: V.network,
  },
  {
    id: 'L10', number: 10, title: '利用 12 V 電源產生 0.5 A 電流', concept: "歐姆定律 Ohm's Law", difficulty: 3, xp: 130, kind: 'design',
    instructions: '使用指定元件，讓 12 V 電池輸出的電流為 0.5 A（±0.005 A）。',
    tools: ['select', 'wire'], initial: L10,
    conditions: [{ type: 'source_current_magnitude', target: 0.5, tolerance: 0.005 }, { type: 'no_short_circuit' }],
    hints: ["先回想歐姆定律 Ohm's Law。", 'R = V / I = 12 / 0.5 = 24 Ω。', '沒有 24 Ω 的電阻，但兩顆 48 Ω 並聯就是 24 Ω。', 'B1+ → J1，J1 → R2 a 與 R3 a，R2 b、R3 b → J2，J2 → B1−。'],
    steps: ['B1 + 接 J1', 'J1 分別接 R2 a、R3 a', 'R2 b、R3 b 接 J2', 'J2 接 B1 −'],
    explanation: '需要的總電阻是 24 Ω。兩顆相同電阻並聯，等效電阻是一半：48 ∥ 48 = 24 Ω，電流 12/24 = 0.5 A。',
    formula: 'R = \\frac{V}{I}',
    solution: { circuit: withWires(L10, [W('s1', 'B1.pos', 'J1.j', [{ x: 120, y: 460 }]), W('s2', 'J1.j', 'R2.a', [{ x: 280, y: 220 }, { x: 480, y: 220 }]), W('s3', 'J1.j', 'R3.a'), W('s4', 'R2.b', 'J2.j', [{ x: 600, y: 140 }, { x: 600, y: 460 }]), W('s5', 'R3.b', 'J2.j', [{ x: 360, y: 380 }, { x: 560, y: 380 }]), W('s6', 'J2.j', 'B1.neg', [{ x: 560, y: 560 }, { x: 120, y: 560 }])]) },
    video: V.basics,
  },
  {
    id: 'L11', number: 11, title: '建立 12 V 轉 6 V 的無負載分壓電路', concept: '分壓定律', difficulty: 3, xp: 140, kind: 'design',
    instructions: '用電阻組成分壓電路，使測試點 Vout 對 GND 的電壓為 6 V。注意：這是「無負載」分壓，Vout 不接任何負載。',
    tools: ['select', 'wire'], initial: L11,
    conditions: [{ type: 'voltage_between', a: { label: 'Vout', terminal: 't' }, b: { label: 'GND', terminal: 'g' }, target: 6, tolerance: 0.05 }, { type: 'connected', a: { label: 'GND', terminal: 'g' }, b: { label: 'B1', terminal: 'neg' } }, { type: 'closed_circuit' }, { type: 'no_short_circuit' }],
    hints: ['分壓定律：Vout = Vin × R2 / (R1 + R2)。', '要剛好一半，上下兩段電阻要相等。', '1 kΩ + 1 kΩ，或 2 kΩ 與 (1 kΩ + 1 kΩ) 都可以。', 'B1+ → R1 → Vout → R2 → B1−，GND 接 B1−。'],
    steps: ['B1 + 接 R1 a', 'R1 b 接 Vout', 'Vout 接 R2 a', 'R2 b 接 B1 −', 'GND 接 B1 −'],
    explanation: '無負載時，流過上下電阻的是同一個電流，所以電壓依電阻比例分配。若在 Vout 接上負載，負載會與下方電阻並聯，輸出電壓就會下降。',
    formula: 'V_{out} = V_{in}\\frac{R_2}{R_1 + R_2}',
    solution: { circuit: withWires(L11, [W('s1', 'B1.pos', 'R1.a', [{ x: 120, y: 140 }]), W('s2', 'R1.b', 'Vout.t', [{ x: 360, y: 220 }]), W('s3', 'Vout.t', 'R2.a', [{ x: 480, y: 220 }, { x: 480, y: 140 }]), W('s4', 'R2.b', 'B1.neg', [{ x: 620, y: 140 }, { x: 620, y: 420 }, { x: 120, y: 420 }]), W('s5', 'GND.g', 'B1.neg')]) },
    video: V.network,
  },
  {
    id: 'L12', number: 12, title: '標示每顆電阻的電壓極性', concept: '被動符號慣例', difficulty: 3, xp: 120, kind: 'annotate',
    instructions: '用「+」工具，點在每顆電阻「電位較高」的那一端。注意 R2 的擺放方向和 R1 不同。',
    tools: ['plus', 'eraser', 'select'], initial: seriesLoop(9, 100, 200, true),
    conditions: [{ type: 'polarity_marks', labels: ['R1', 'R2'] }],
    hints: ['電流流入電阻的那一端電位較高（被動符號慣例）。', '傳統電流由電池 + 流出。', '沿著電流方向追蹤，每經過一顆電阻電位就下降。', 'R1 的左端、R2 的上端是高電位端。'],
    steps: ['選「+」工具', '點 R1 左端', '點 R2 上端'],
    explanation: '電阻是被動元件，電流由「+」端流入、由「−」端流出。判斷極性要看實際電流方向，而不是元件畫在哪個方向。',
    solution: { circuit: (() => { const c = seriesLoop(9, 100, 200, true); c.annotations = [
      { id: 'p1', kind: 'plus', points: [{ x: 320, y: 140 }], targetComponentId: 'R1', targetTerminal: 'a' },
      { id: 'p2', kind: 'plus', points: [{ x: 580, y: 260 }], targetComponentId: 'R2', targetTerminal: 'b' },
    ]; return c })() },
    video: V.basics,
  },
  {
    id: 'L13', number: 13, title: '使用三用電表測量電池電壓', concept: '電壓量測', difficulty: 2, xp: 100, kind: 'measure', meter: true,
    instructions: '開啟三用電表：黑線插 COM、紅線插 VΩ，旋鈕轉到 DC V，再把紅筆碰電池 +、黑筆碰電池 −。',
    tools: ['select'], initial: L13,
    conditions: [{ type: 'meter_measure', quantity: 'voltage', across: 'B1', tolerance: 0.01, requirePositive: true }],
    hints: ['測電壓：電表要「並聯」在待測元件兩端。', '直流電壓檔是「V⎓」。', '紅筆接高電位、黑筆接低電位，讀值才是正的。', '拖曳紅色表筆到 B1 的 + 端子，黑色表筆到 − 端子。'],
    steps: ['把黑色插頭拖到 COM', '把紅色插頭拖到 VΩ', '旋鈕轉到 DC V', '紅筆碰 B1 +、黑筆碰 B1 −'],
    explanation: '電壓表內阻很大（10 MΩ），並聯在兩點之間幾乎不影響電路，讀到的是兩點的電位差。',
    solution: { meter: meterOn('DCV', 'VOHM', 'B1:pos', 'B1:neg') }, video: V.basics,
  },
  {
    id: 'L14', number: 14, title: '使用三用電表測量電阻電壓降', concept: '串聯分壓量測', difficulty: 2, xp: 110, kind: 'measure', meter: true,
    instructions: '測量 R2 兩端的電壓降（讀值需為正）。',
    tools: ['select'], initial: L14,
    conditions: [{ type: 'meter_measure', quantity: 'voltage', across: 'R2', tolerance: 0.01, requirePositive: true }],
    hints: ['把電表並聯在 R2 兩端。', '串聯分壓：V_R2 = 12 × 2k / 3k = 8 V。', '電流從 R2 上端流入，上端電位較高。', '紅筆碰 R2 上端、黑筆碰 R2 下端。'],
    steps: ['電表設定 DC V（VΩ / COM）', '紅筆碰 R2 a', '黑筆碰 R2 b'],
    explanation: 'R2 的電壓降 = I × R2 = 4 mA × 2 kΩ = 8 V。量測結果應與分壓定律一致。',
    formula: 'V_{R2} = V \\frac{R_2}{R_1 + R_2}',
    solution: { meter: meterOn('DCV', 'VOHM', 'R2:a', 'R2:b') }, video: V.network,
  },
  {
    id: 'L15', number: 15, title: '使用三用電表測量支路電流', concept: '電流量測（串聯插入）', difficulty: 4, xp: 160, kind: 'measure', meter: true,
    instructions: '測量流過 R2 支路的電流。電流表必須「串聯」：先拔掉 R2 支路的一條電線，再讓電表接在斷開的兩點之間。',
    tools: ['select', 'wire'], initial: parallelPair(12, 100, 200),
    conditions: [{ type: 'meter_measure', quantity: 'current', through: 'R2', tolerance: 0.0005 }, { type: 'no_short_circuit' }],
    hints: ['電流表要讓待測電流「全部流過」電表。', 'I_R2 = 12 / 200 = 60 mA，可用 mA 插孔（保險絲 400 mA）。', '選取 J1→R2 那條電線後按 Delete（或拖開它的端點），R2 上端就空出來了。', '紅筆碰 J1、黑筆碰 R2 上端，旋鈕 DC A，紅線插 mA。'],
    steps: ['刪除 J1 到 R2 a 的電線', '紅線插 mA、黑線插 COM、旋鈕 DC A', '紅筆碰 J1', '黑筆碰 R2 a'],
    explanation: '電流表內阻很小，若直接並聯在電源兩端會造成短路並燒斷保險絲。正確做法是斷開支路、把電表串進去。',
    solution: {
      circuit: (() => { const c = parallelPair(12, 100, 200); c.wires = c.wires.filter((w) => w.id !== 'w3'); return c })(),
      meter: meterOn('DCA', 'MA', 'J1:j', 'R2:a'),
    },
    video: V.basics,
  },
  {
    id: 'L16', number: 16, title: '使用三用電表測量斷電電阻', concept: '電阻量測', difficulty: 3, xp: 130, kind: 'measure', meter: true,
    instructions: '測量 R1 兩端的電阻。注意：量電阻前一定要先關閉電源；並注意並聯路徑對讀值的影響。',
    tools: ['select'], initial: parallelPair(9, 1000, 1000), initialPowered: true,
    conditions: [{ type: 'meter_measure', quantity: 'resistance', across: 'R1', tolerance: 1 }],
    hints: ['歐姆檔是由電表送出小電流來量電阻，電路帶電時讀值不可信。', '先按下方「電源」關閉虛擬電源。', 'R1 與 R2 並聯，電表會量到 1k ∥ 1k = 500 Ω，而不是 1 kΩ。', '關電源 → 旋鈕 Ω → 紅筆 R1 上端、黑筆 R1 下端。'],
    steps: ['關閉電源', '旋鈕轉到 Ω（紅線 VΩ、黑線 COM）', '紅筆碰 R1 a、黑筆碰 R1 b'],
    explanation: '在電路上直接量電阻，會量到所有並聯路徑的等效電阻。要量單一顆電阻的真實值，必須把它的一端拆下來。',
    solution: { powered: false, meter: meterOn('OHM', 'VOHM', 'R1:a', 'R1:b') }, video: V.network,
  },
  {
    id: 'L17', number: 17, title: '找出斷路的電線', concept: '故障排除：開路', difficulty: 4, xp: 160, kind: 'troubleshoot', meter: true,
    instructions: '開關已閉合但燈泡不亮。其中一條電線內部斷了（外觀看不出來）。用三用電表量測，找出它後用「標記故障」工具點選它。',
    tools: ['select', 'fault'], initial: L17,
    conditions: [{ type: 'find_fault', answer: ['w3'] }],
    hints: ['斷路時迴路電流為 0，正常電阻兩端電壓也為 0。', '整個電源電壓會出現在「斷開的地方」兩端。', '逐一量每條電線兩端的電壓：正常導線兩端電壓為 0。', '量 R1 下端與燈泡右端之間的電壓會是 12 V，那條線就是斷線。'],
    steps: ['電表設定 DC V', '量每條電線兩端', '找到電壓 = 12 V 的那條', '用「標記故障」點選它'],
    explanation: '開路時沒有電流，所有電阻都沒有電壓降，所以電源電壓全部落在斷點兩端。這是現場檢修最常用的方法。',
    solution: { faultMarks: ['w3'] }, video: V.basics,
  },
  {
    id: 'L18', number: 18, title: '找出短路位置', concept: '故障排除：短路', difficulty: 4, xp: 160, kind: 'troubleshoot', meter: true,
    instructions: '三顆 100 Ω 串聯接 12 V，理論上每顆分到 4 V，但實際電流偏大。找出被短路的元件，用「標記故障」點選它。',
    tools: ['select', 'fault'], initial: L18,
    conditions: [{ type: 'find_fault', answer: ['R2'] }],
    hints: ['短路的元件兩端被導通，電壓為 0。', '正常時每顆電阻電壓 4 V。', '逐一量三顆電阻的電壓。', 'R2 兩端量到 0 V，其他兩顆各 6 V。'],
    steps: ['電表設定 DC V', '分別量 R1、R2、R3', '標記電壓為 0 的那顆'],
    explanation: '被短路的元件沒有電壓降，剩下的電阻分到更多電壓、總電流也變大（12/200 = 60 mA，而非 40 mA）。',
    solution: { faultMarks: ['R2'] }, video: V.network,
  },
  {
    id: 'L19', number: 19, title: '修復無法發亮的燈泡電路', concept: '綜合檢修', difficulty: 3, xp: 150, kind: 'troubleshoot',
    instructions: '這個燈泡電路有兩個問題，請修好它讓燈泡發亮（不能造成短路）。',
    tools: ['select', 'wire'], initial: L19,
    conditions: [{ type: 'lamp_lit', label: 'L1' }, { type: 'closed_circuit' }, { type: 'no_short_circuit' }],
    hints: ['檢查迴路是否完整：每個端子都接好了嗎？', '有一條線的一端沒有插在任何端子上。', '開關目前是斷開的。', '把懸空的電線端點拖到 B1 −，再點兩下開關讓它閉合。'],
    steps: ['拖曳懸空的電線端點到 B1 −', '點兩下 S1 使其閉合'],
    explanation: '電路要能工作，必須同時滿足：迴路完整（沒有懸空端點）、開關閉合、沒有短路。',
    solution: { circuit: (() => { const c = structuredClone(L19); c.wires[2] = { ...c.wires[2], b: end('B1.neg'), bends: [{ x: 560, y: 500 }, { x: 160, y: 500 }] }; c.components[1].params.closed = true; return c })() },
    video: V.basics,
  },
  {
    id: 'L20', number: 20, title: '使用有限元件完成指定電路設計', concept: '串並聯綜合設計', difficulty: 5, xp: 200, kind: 'design',
    instructions: '只能用 9 V 電池與三顆 100 Ω 電阻（三顆都要用），讓電池輸出 60 mA。',
    tools: ['select', 'wire'], initial: L20,
    conditions: [{ type: 'source_current_magnitude', target: 0.06, tolerance: 0.001 }, { type: 'uses_components', componentType: 'resistor', min: 3, max: 3 }, { type: 'no_short_circuit' }],
    hints: ['先算需要的總電阻。', 'R = 9 / 0.06 = 150 Ω。', '150 = 100 + 50，而 50 = 100 ∥ 100。', 'B1+ → R1 → J1，J1 → R2、R3（並聯）→ J2 → B1−。'],
    steps: ['B1 + 接 R1 a', 'R1 b 接 J1', 'J1 接 R2 a、R3 a', 'R2 b、R3 b 接 J2', 'J2 接 B1 −'],
    explanation: '設計題常要把目標值拆成串、並聯組合：150 Ω = 100 Ω + (100 Ω ∥ 100 Ω)。',
    formula: 'R_{eq} = R_1 + \\frac{R_2 R_3}{R_2 + R_3}',
    solution: { circuit: withWires(L20, [W('s1', 'B1.pos', 'R1.a', [{ x: 120, y: 140 }]), W('s2', 'R1.b', 'J1.j', [{ x: 560, y: 140 }]), W('s3', 'J1.j', 'R2.a', [{ x: 260, y: 220 }, { x: 260, y: 300 }]), W('s4', 'J1.j', 'R3.a', [{ x: 240, y: 220 }, { x: 240, y: 460 }]), W('s5', 'R2.b', 'J2.j', [{ x: 400, y: 400 }]), W('s6', 'R3.b', 'J2.j', [{ x: 560, y: 460 }]), W('s7', 'J2.j', 'B1.neg', [{ x: 640, y: 400 }, { x: 640, y: 560 }, { x: 120, y: 560 }])]) },
    video: V.network,
  },
  ...EXTRA_LEVELS,
]

export const levelById = (id: string) => LEVELS.find((l) => l.id === id)
