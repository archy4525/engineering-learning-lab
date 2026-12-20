// Levels L21–L40: Kirchhoff, current divider, Wheatstone bridge, superposition,
// maximum power transfer, Thevenin, protection, continuity testing, DC steady-state C/L & capstone design.
import type { LevelDef } from './levels'
import { type Annotation, type Circuit, type CircuitComponent, type ComponentType, type Wire, infoOf } from './model'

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
const EDITABLE = { locked: { delete: true } }

const V = {
  basics: { title: '電壓、電流與電阻', startSec: 81 },
  network: { title: '電阻網路', startSec: 283 },
  kirchhoff: { title: '克希荷夫定律', startSec: 478 },
  nodal: { title: '節點電壓法', startSec: 561 },
  superposition: { title: '重疊定理', startSec: 923 },
  thevenin: { title: '戴維寧與諾頓', startSec: 1009 },
  maxpower: { title: '最大功率', startSec: 1306 },
  energy: { title: '電容與電感', startSec: 1432 },
}

// ---------------------------------------------------------------- initial circuits
const L21 = circuit('L21', [
  C('B1', 'battery', 140, 300, 90, { voltage: 12 }, LOCK),
  C('S1', 'switch', 300, 160, 0, { closed: true }, EDITABLE),
  C('S2', 'switch', 460, 160, 0, { closed: true }, EDITABLE),
  C('L1', 'lamp', 580, 300, 90, { resistance: 24, ratedPower: 6 }, LOCK),
])

const L22 = circuit('L22', [
  C('B1', 'battery', 140, 300, 90, { voltage: 12 }, LOCK),
  C('J1', 'junction', 260, 220, 0, {}, { locked: { edit: true } }),
  C('S1', 'switch', 380, 160, 0, { closed: false }, EDITABLE),
  C('S2', 'switch', 380, 280, 0, { closed: false }, EDITABLE),
  C('J2', 'junction', 500, 220, 0, {}, { locked: { edit: true } }),
  C('L1', 'lamp', 580, 360, 90, { resistance: 24, ratedPower: 6 }, LOCK),
])

const L23 = circuit('L23', [
  C('B1', 'battery', 120, 300, 90, { voltage: 24 }, LOCK),
  C('R1', 'resistor', 300, 140, 0, { resistance: 100 }, LOCK),
  C('R2', 'resistor', 480, 140, 0, { resistance: 200 }, LOCK),
  C('R3', 'resistor', 300, 300, 0, { resistance: 200 }, LOCK),
  C('R4', 'resistor', 480, 300, 0, { resistance: 300 }, LOCK),
  C('Vout', 'testpoint', 640, 220, 0, {}, LOCK),
  C('RL', 'resistor', 640, 340, 90, { resistance: 200 }, LOCK),
  C('GND', 'ground', 120, 500, 0, {}, LOCK),
], [
  W('w_load1', 'Vout.t', 'RL.a', [], { locked: true }),
  W('w_load2', 'RL.b', 'GND.g', [{ x: 640, y: 480 }, { x: 120, y: 480 }], { locked: true }),
  W('w_gnd', 'B1.neg', 'GND.g', [], { locked: true }),
])

const L24 = circuit('L24', [
  C('I1', 'current_source', 140, 300, 270, { current: 1 }, LOCK),
  C('R1', 'resistor', 340, 140, 0, { resistance: 20 }, LOCK),
  C('R2', 'resistor', 540, 140, 0, { resistance: 10 }, LOCK),
  C('R3', 'resistor', 340, 300, 0, { resistance: 30 }, LOCK),
  C('R4', 'resistor', 540, 300, 0, { resistance: 60 }, LOCK),
  C('J1', 'junction', 260, 440, 0, {}, { locked: { edit: true } }),
  C('J2', 'junction', 560, 440, 0, {}, { locked: { edit: true } }),
])

const L25 = circuit('L25', [
  C('B1', 'battery', 140, 300, 90, { voltage: 12 }, LOCK),
  C('R1', 'resistor', 300, 160, 0, { resistance: 100 }, LOCK),
  C('J1', 'junction', 440, 160, 0, {}, LOCK),
  C('R2', 'resistor', 440, 300, 90, { resistance: 200 }, LOCK),
  C('R3', 'resistor', 600, 300, 270, { resistance: 200 }, LOCK),
  C('J2', 'junction', 440, 440, 0, {}, LOCK),
], [
  W('w1', 'B1.pos', 'R1.a', [{ x: 140, y: 160 }], { locked: true }),
  W('w2', 'R1.b', 'J1.j', [], { locked: true }),
  W('w3', 'J1.j', 'R2.a', [], { locked: true }),
  W('w4', 'J1.j', 'R3.b', [{ x: 600, y: 160 }], { locked: true }),
  W('w5', 'R2.b', 'J2.j', [], { locked: true }),
  W('w6', 'R3.a', 'J2.j', [{ x: 600, y: 440 }], { locked: true }),
  W('w7', 'J2.j', 'B1.neg', [{ x: 140, y: 440 }], { locked: true }),
])

const L26 = circuit('L26', [
  C('B1', 'battery', 140, 300, 90, { voltage: 24 }, LOCK),
  C('R1', 'resistor', 320, 160, 0, { resistance: 100 }, LOCK),
  C('R2', 'resistor', 520, 160, 0, { resistance: 200 }, LOCK),
  C('R3', 'resistor', 620, 300, 90, { resistance: 300 }, LOCK),
], [
  W('w1', 'B1.pos', 'R1.a', [{ x: 140, y: 160 }], { locked: true }),
  W('w2', 'R1.b', 'R2.a', [], { locked: true }),
  W('w3', 'R2.b', 'R3.a', [{ x: 620, y: 160 }], { locked: true }),
  W('w4', 'R3.b', 'B1.neg', [{ x: 620, y: 440 }, { x: 140, y: 440 }], { locked: true }),
])

const L27 = circuit('L27', [
  C('B1', 'battery', 140, 300, 90, { voltage: 12 }, LOCK),
  C('J1', 'junction', 360, 120, 0, {}, LOCK),
  C('J2', 'junction', 360, 480, 0, {}, LOCK),
  C('R1', 'resistor', 360, 200, 90, { resistance: 100 }, LOCK),
  C('VA', 'testpoint', 360, 300, 0, {}, LOCK),
  C('R3', 'resistor', 360, 400, 90, { resistance: 150 }, LOCK),
  C('R2', 'resistor', 580, 200, 90, { resistance: 200 }, LOCK),
  C('VB', 'testpoint', 580, 300, 0, {}, LOCK),
  C('VR1', 'variable_resistor', 580, 400, 90, { resistance: 500, min: 10, max: 1000 }, EDITABLE),
], [
  W('w1', 'B1.pos', 'J1.j', [{ x: 140, y: 120 }], { locked: true }),
  W('w2', 'J1.j', 'R1.a', [], { locked: true }),
  W('w3', 'R1.b', 'VA.t', [], { locked: true }),
  W('w4', 'VA.t', 'R3.a', [], { locked: true }),
  W('w5', 'R3.b', 'J2.j', [], { locked: true }),
  W('w6', 'J1.j', 'R2.a', [{ x: 580, y: 120 }], { locked: true }),
  W('w7', 'R2.b', 'VB.t', [], { locked: true }),
  W('w8', 'VB.t', 'VR1.a', [], { locked: true }),
  W('w9', 'VR1.b', 'J2.j', [{ x: 580, y: 480 }], { locked: true }),
  W('w10', 'J2.j', 'B1.neg', [{ x: 140, y: 480 }], { locked: true }),
])

const L28 = circuit('L28', [
  C('V1', 'dc_source', 140, 300, 90, { voltage: 12 }, LOCK),
  C('R1', 'resistor', 280, 160, 0, { resistance: 6 }, LOCK),
  C('J1', 'junction', 400, 160, 0, {}, { locked: { edit: true } }),
  C('R3', 'resistor', 400, 300, 90, { resistance: 3 }, LOCK),
  C('R2', 'resistor', 520, 160, 0, { resistance: 6 }, LOCK),
  C('V2', 'dc_source', 660, 300, 90, { voltage: 6 }, LOCK),
  C('GND', 'ground', 400, 460, 0, {}, LOCK),
])

const L29 = circuit('L29', [
  C('Vth', 'dc_source', 160, 300, 90, { voltage: 12 }, LOCK),
  C('Rth', 'resistor', 340, 160, 0, { resistance: 50 }, LOCK),
  C('VR1', 'variable_resistor', 540, 300, 90, { resistance: 200, min: 5, max: 500 }, EDITABLE),
], [
  W('w1', 'Vth.pos', 'Rth.a', [{ x: 160, y: 160 }], { locked: true }),
  W('w2', 'Rth.b', 'VR1.a', [{ x: 540, y: 160 }], { locked: true }),
  W('w3', 'VR1.b', 'Vth.neg', [{ x: 540, y: 440 }, { x: 160, y: 440 }], { locked: true }),
])

const L30 = circuit('L30', [
  C('Vth', 'dc_source', 140, 300, 90, { voltage: 10 }, LOCK),
  C('Rth', 'resistor', 340, 160, 0, { resistance: 5 }, LOCK),
  C('Rx', 'resistor', 340, 300, 0, { resistance: 20 }, LOCK),
  C('RL', 'resistor', 560, 300, 90, { resistance: 15 }, LOCK),
])

const L31 = circuit('L31', [
  C('B1', 'battery', 140, 300, 90, { voltage: 12 }, LOCK),
  C('F1', 'fuse', 280, 160, 0, { blown: false }, LOCK),
  C('S1', 'switch', 440, 160, 0, { closed: true }, EDITABLE),
  C('L1', 'lamp', 580, 300, 90, { resistance: 24, ratedPower: 6 }, LOCK),
])

const L32 = circuit('L32', [
  C('B1', 'battery', 120, 300, 90, { voltage: 12 }, LOCK),
  C('J1', 'junction', 240, 160, 0, {}, { locked: { edit: true } }),
  C('J2', 'junction', 240, 440, 0, {}, { locked: { edit: true } }),
  C('S1', 'switch', 340, 220, 90, { closed: false }, EDITABLE),
  C('L1', 'lamp', 340, 360, 90, { resistance: 24, ratedPower: 6 }, LOCK),
  C('S2', 'switch', 540, 220, 90, { closed: true }, EDITABLE),
  C('L2', 'lamp', 540, 360, 90, { resistance: 24, ratedPower: 6 }, LOCK),
])

const L33 = circuit('L33', [
  C('B1', 'battery', 140, 300, 90, { voltage: 12 }, LOCK),
  C('R1', 'resistor', 340, 160, 0, { resistance: 100 }, LOCK),
  C('R2', 'resistor', 340, 440, 180, { resistance: 100 }, LOCK),
], [
  W('w1', 'B1.pos', 'R1.a', [{ x: 140, y: 160 }], { locked: true }),
  W('w2', 'R1.b', 'R2.a', [{ x: 560, y: 160 }, { x: 560, y: 440 }], { locked: true, fault: 'open' }),
  W('w3', 'R2.b', 'B1.neg', [{ x: 140, y: 440 }], { locked: true }),
])

const L34 = circuit('L34', [
  C('B1', 'battery', 160, 300, 90, { voltage: 12 }, LOCK),
  C('VR1', 'variable_resistor', 360, 160, 0, { resistance: 100, min: 1, max: 200 }, EDITABLE),
  C('L1', 'lamp', 560, 300, 90, { resistance: 24, ratedPower: 6 }, LOCK),
], [
  W('w1', 'B1.pos', 'VR1.a', [{ x: 160, y: 160 }], { locked: true }),
  W('w2', 'VR1.b', 'L1.a', [{ x: 560, y: 160 }], { locked: true }),
  W('w3', 'L1.b', 'B1.neg', [{ x: 560, y: 440 }, { x: 160, y: 440 }], { locked: true }),
])

const L35 = circuit('L35', [
  C('B1', 'battery', 140, 300, 90, { voltage: 12 }, LOCK),
  C('J1', 'junction', 320, 160, 0, {}, LOCK),
  C('J2', 'junction', 320, 440, 0, {}, LOCK),
  C('C1', 'capacitor', 320, 240, 90, { capacitance: 0.0001 }, LOCK),
  C('R1', 'resistor', 320, 360, 90, { resistance: 100 }, LOCK),
  C('Lx1', 'inductor', 540, 240, 90, { inductance: 0.01 }, LOCK),
  C('R2', 'resistor', 540, 360, 90, { resistance: 100 }, LOCK),
], [
  W('w1', 'B1.pos', 'J1.j', [{ x: 140, y: 160 }], { locked: true }),
  W('w2', 'J1.j', 'C1.a', [], { locked: true }),
  W('w3', 'C1.b', 'R1.a', [], { locked: true }),
  W('w4', 'R1.b', 'J2.j', [], { locked: true }),
  W('w5', 'J1.j', 'Lx1.a', [{ x: 540, y: 160 }], { locked: true }),
  W('w6', 'Lx1.b', 'R2.a', [], { locked: true }),
  W('w7', 'R2.b', 'J2.j', [{ x: 540, y: 440 }], { locked: true }),
  W('w8', 'J2.j', 'B1.neg', [{ x: 140, y: 440 }], { locked: true }),
])

const L36 = circuit('L36', [
  C('B1', 'battery', 140, 300, 90, { voltage: 12 }, LOCK),
  C('C1', 'capacitor', 340, 220, 90, { capacitance: 0.0001 }, LOCK),
  C('L1', 'lamp', 340, 360, 90, { resistance: 24, ratedPower: 6 }, LOCK),
  C('Lx1', 'inductor', 540, 220, 90, { inductance: 0.01 }, LOCK),
  C('L2', 'lamp', 540, 360, 90, { resistance: 24, ratedPower: 6 }, LOCK),
])

const L37 = circuit('L37', [
  C('B1', 'battery', 120, 300, 90, { voltage: 12 }, LOCK),
  C('R1', 'resistor', 300, 160, 0, { resistance: 20 }, LOCK),
  C('R2', 'resistor', 500, 160, 0, { resistance: 60 }, LOCK),
  C('R3', 'resistor', 500, 300, 0, { resistance: 30 }, LOCK),
  C('R4', 'resistor', 300, 440, 0, { resistance: 100 }, LOCK),
])

const L38 = circuit('L38', [
  C('B1', 'battery', 120, 300, 90, { voltage: 12 }, LOCK),
  C('J1', 'junction', 280, 160, 0, {}, LOCK),
  C('J2', 'junction', 280, 440, 0, {}, LOCK),
  C('R1', 'resistor', 280, 300, 90, { resistance: 100 }, LOCK),
  C('R2', 'resistor', 440, 300, 90, { resistance: 100 }, { ...LOCK, fault: 'open' }),
  C('R3', 'resistor', 600, 300, 90, { resistance: 100 }, LOCK),
], [
  W('w1', 'B1.pos', 'J1.j', [{ x: 120, y: 160 }], { locked: true }),
  W('w_r1', 'J1.j', 'R1.a'),
  W('w_r2', 'J1.j', 'R2.a', [{ x: 440, y: 160 }]),
  W('w_r3', 'J1.j', 'R3.a', [{ x: 600, y: 160 }]),
  W('w4', 'R1.b', 'J2.j', [], { locked: true }),
  W('w5', 'R2.b', 'J2.j', [{ x: 440, y: 440 }], { locked: true }),
  W('w6', 'R3.b', 'J2.j', [{ x: 600, y: 440 }], { locked: true }),
  W('w7', 'J2.j', 'B1.neg', [{ x: 120, y: 440 }], { locked: true }),
])

const L39 = circuit('L39', [
  C('B1', 'battery', 140, 300, 90, { voltage: 12 }, LOCK),
  C('J1', 'junction', 340, 160, 0, {}, LOCK),
  C('J2', 'junction', 340, 440, 0, {}, LOCK),
  C('L1', 'lamp', 340, 300, 90, { resistance: 24, ratedPower: 6 }, LOCK),
  C('L2', 'lamp', 560, 300, 90, { resistance: 24, ratedPower: 6 }, LOCK),
], [
  W('w1', 'B1.pos', 'J1.j', [{ x: 140, y: 160 }]),
  W('w2', 'J1.j', 'L1.a'),
  W('w3', 'L1.b', 'J2.j'),
  W('w_bad', 'L1.a', 'L1.b', [{ x: 410, y: 260 }, { x: 410, y: 340 }], { color: '#fb7185' }),
  W('w4', 'J1.j', 'L2.a', [{ x: 560, y: 160 }]),
  { id: 'w_open', a: end('L2.b'), b: { x: 500, y: 440 }, bends: [{ x: 560, y: 440 }], color: '#38bdf8' },
  W('w5', 'J2.j', 'B1.neg', [{ x: 140, y: 440 }]),
])

const L40 = circuit('L40', [
  C('B1', 'battery', 120, 300, 90, { voltage: 12 }, LOCK),
  C('R1', 'resistor', 320, 140, 0, { resistance: 1000 }, LOCK),
  C('V1', 'testpoint', 500, 140, 0, {}, LOCK),
  C('R2', 'resistor', 500, 260, 90, { resistance: 2000 }, LOCK),
  C('V2', 'testpoint', 500, 380, 0, {}, LOCK),
  C('R3', 'resistor', 320, 440, 0, { resistance: 1000 }, LOCK),
  C('R4', 'resistor', 660, 260, 90, { resistance: 4000 }, LOCK),
  C('GND', 'ground', 120, 500, 0, {}, LOCK),
])

// ---------------------------------------------------------------- level definitions (L21–L40)
export const EXTRA_LEVELS: LevelDef[] = [
  {
    id: 'L21', number: 21, stage: 3, title: '雙開關串聯控制（AND 安全鎖）', concept: '串聯開關邏輯', difficulty: 2, xp: 100, kind: 'build',
    instructions: '把 S1 與 S2 和燈泡 L1 串聯，做出「安全雙鍵」：必須兩顆開關同時閉合，燈泡才會亮。',
    tools: ['select', 'wire'], initial: L21,
    conditions: [{ type: 'switch_controls_lamp', switch: 'S1', lamp: 'L1' }, { type: 'switch_controls_lamp', switch: 'S2', lamp: 'L1' }, { type: 'no_short_circuit' }],
    hints: ['任一顆開關斷開都要能切斷電流。', '兩顆開關與燈泡全部排成同一條路徑（串聯）。', '路徑：B1+ → S1 → S2 → L1 → B1−。', '從 B1+ 接 S1 a，S1 b 接 S2 a，S2 b 接 L1 a，L1 b 接回 B1−。'],
    steps: ['B1 + 接 S1 a', 'S1 b 接 S2 a', 'S2 b 接 L1 a', 'L1 b 接 B1 −'],
    explanation: '兩個開關串聯就是數位邏輯的 AND（且）閘：只有 S1 與 S2 都閉合時迴路才導通。常見於工廠雙手安全啟動開關。',
    solution: { circuit: withWires(L21, [W('s1', 'B1.pos', 'S1.a', [{ x: 140, y: 160 }]), W('s2', 'S1.b', 'S2.a'), W('s3', 'S2.b', 'L1.a', [{ x: 580, y: 160 }]), W('s4', 'L1.b', 'B1.neg', [{ x: 580, y: 440 }, { x: 140, y: 440 }])]) },
    video: V.basics,
  },
  {
    id: 'L22', number: 22, stage: 3, title: '雙開關並聯控制（OR 邏輯）', concept: '並聯開關邏輯', difficulty: 2, xp: 110, kind: 'build',
    instructions: '接出「任一開關閉合就能點亮 L1、兩者都斷開才熄滅」的電路。',
    tools: ['select', 'wire'], initial: L22,
    conditions: [{ type: 'or_switches_control_lamp', switches: ['S1', 'S2'], lamp: 'L1' }, { type: 'no_short_circuit' }],
    hints: ['電流要有兩條替代路徑可以通過開關。', '把 S1 與 S2 並聯，再將並聯組合與 L1 串聯。', 'J1 接 S1 a、S2 a；S1 b、S2 b 接 J2；J2 接 L1。', 'B1+ → J1 → (S1 ∥ S2) → J2 → L1 → B1−。'],
    steps: ['B1 + 接 J1', 'J1 分別接 S1 a 與 S2 a', 'S1 b 與 S2 b 都接 J2', 'J2 接 L1 a，L1 b 接 B1 −'],
    explanation: '兩個開關並聯就是 OR（或）邏輯：只要 S1 或 S2 任一閉合，電流就能通過並點亮燈泡。',
    solution: { circuit: withWires(L22, [W('s1', 'B1.pos', 'J1.j', [{ x: 140, y: 220 }]), W('s2', 'J1.j', 'S1.a', [{ x: 260, y: 160 }]), W('s3', 'J1.j', 'S2.a', [{ x: 260, y: 280 }]), W('s4', 'S1.b', 'J2.j', [{ x: 500, y: 160 }]), W('s5', 'S2.b', 'J2.j', [{ x: 500, y: 280 }]), W('s6', 'J2.j', 'L1.a', [{ x: 580, y: 220 }]), W('s7', 'L1.b', 'B1.neg', [{ x: 580, y: 460 }, { x: 140, y: 460 }])]) },
    video: V.network,
  },
  {
    id: 'L23', number: 23, stage: 3, title: '有負載的分壓電路（負載效應）', concept: '負載分壓', difficulty: 3, xp: 140, kind: 'design',
    instructions: '24 V 電源要供應 8 V 給已經接好的 200 Ω 負載 RL。請從左側電阻中選出合適元件接線，使 Vout 對 GND = 8 V。',
    tools: ['select', 'wire'], initial: L23,
    conditions: [{ type: 'voltage_between', a: { label: 'Vout', terminal: 't' }, b: { label: 'GND', terminal: 'g' }, target: 8, tolerance: 0.1 }, { type: 'closed_circuit' }, { type: 'no_short_circuit' }],
    hints: ['RL 已經接在 Vout 與 GND 之間，任何接在 Vout–GND 的電阻都會與 RL 並聯。', '要從 24 V 分出 8 V，上段電阻要是下段等效電阻的 2 倍。', '方法 A：上段用 R2 (200 Ω)，下段再並聯 R3 (200 Ω) → 200 ∥ 200 = 100 Ω。', '方法 B：上段把 R1 (100 Ω) 與 R4 (300 Ω) 串成 400 Ω，直接接 Vout，兩種都會過關。'],
    steps: ['B1 + 接 R2 a', 'R2 b 接 Vout', 'Vout 接 R3 a', 'R3 b 接 GND（或 B1 −）'],
    explanation: '接上負載 RL 後，分壓器的下段電阻會變成 R_bot ∥ RL，使輸出電壓低於空載計算值，這就是「負載效應」。設計時必須把 RL 一併算進去。',
    formula: 'V_{out} = V_{in}\\frac{R_{bot} \\parallel R_L}{R_{top} + (R_{bot} \\parallel R_L)}',
    solution: { circuit: withWires(L23, [W('s1', 'B1.pos', 'R2.a', [{ x: 120, y: 100 }, { x: 440, y: 100 }]), W('s2', 'R2.b', 'Vout.t', [{ x: 640, y: 140 }]), W('s3', 'Vout.t', 'R3.b', [{ x: 340, y: 220 }]), W('s4', 'R3.a', 'GND.g', [{ x: 240, y: 300 }, { x: 240, y: 480 }])]) },
    video: V.network,
  },
  {
    id: 'L24', number: 24, stage: 3, title: '設計 1 A 並聯分流電路', concept: '分流定律 Current Divider', difficulty: 3, xp: 140, kind: 'design',
    instructions: 'I1 是 1 A 直流電流源。請將 R1（20 Ω）與另一顆電阻並聯接到 I1，使流過 R1 的電流剛好為 0.75 A。',
    tools: ['select', 'wire'], initial: L24,
    conditions: [{ type: 'component_current', label: 'R1', target: 0.75, tolerance: 0.01 }, { type: 'closed_circuit' }, { type: 'no_short_circuit' }],
    hints: ['並聯分流時，電阻越小的支路分到越多電流。', '分流公式：I_R1 = I_total × R_other / (R1 + R_other)。', '0.75 = 1 × R_other / (20 + R_other) → R_other = 60 Ω（就是 R4）。', '把 I1 兩端同時並聯接到 R1 與 R4 兩端。'],
    steps: ['I1 上端（出）接 J1', 'J1 接 R1 a 與 R4 a', 'R1 b 與 R4 b 接 J2', 'J2 接 I1 下端（入）'],
    explanation: '並聯分流定律：兩支路電流與電阻成反比。20 Ω 與 60 Ω 並聯時，20 Ω 分到 60/(20+60) = 75% 的總電流（0.75 A），60 Ω 分到 0.25 A。',
    formula: 'I_1 = I_{total}\\frac{R_2}{R_1 + R_2}',
    solution: { circuit: withWires(L24, [W('s1', 'I1.pos', 'J1.j', [{ x: 140, y: 440 }]), W('s2', 'J1.j', 'R1.a', [{ x: 260, y: 140 }]), W('s3', 'J1.j', 'R4.a', [{ x: 460, y: 440 }, { x: 460, y: 300 }]), W('s4', 'R1.b', 'J2.j', [{ x: 640, y: 140 }, { x: 640, y: 440 }]), W('s5', 'R4.b', 'J2.j', [{ x: 600, y: 300 }, { x: 600, y: 440 }]), W('s6', 'J2.j', 'I1.neg', [{ x: 560, y: 500 }, { x: 140, y: 500 }])]) },
    video: V.network,
  },
  {
    id: 'L25', number: 25, stage: 3, title: '串並聯網路的 KCL 電流與極性標示', concept: 'KCL 節點電流與極性', difficulty: 3, xp: 140, kind: 'annotate',
    instructions: '在 R1、R2、R3 上各畫出傳統電流方向（箭頭），並在每顆電阻的高電位端標上「+」。注意 R3 是倒過來擺放的。',
    tools: ['arrow', 'plus', 'eraser', 'select'], initial: L25,
    conditions: [{ type: 'current_arrows', labels: ['R1', 'R2', 'R3'] }, { type: 'polarity_marks', labels: ['R1', 'R2', 'R3'] }],
    hints: ['電流由 B1+ 流出，先經過 R1，在 J1 分成兩條支路流過 R2 與 R3。', 'R2 與 R3 的電流都是由上（J1）往下（J2）流。', '電流流進的那一端電位較高，要標「+」。', '箭頭：R1 由左往右、R2 與 R3 由上往下；「+」標在 R1 左端、R2 上端、R3 上端。'],
    steps: ['選「箭頭」，在 R1 往右、R2 往下、R3 往下拖曳', '選「標 +」，點 R1 左端、R2 上端、R3 上端', '按「檢查答案」'],
    explanation: '在節點 J1，進入的電流 I_R1 = 60 mA，流出到兩條相同支路各 30 mA（60 = 30 + 30，KCL）。不管元件符號怎麼旋轉，電流進入端永遠是「+」。',
    formula: '\\sum I_{in} = \\sum I_{out}',
    solution: { circuit: (() => { const c = structuredClone(L25); c.annotations = [
      { id: 'a1', kind: 'arrow', points: [{ x: 270, y: 130 }, { x: 330, y: 130 }], targetComponentId: 'R1', direction: 'a_to_b' },
      { id: 'a2', kind: 'arrow', points: [{ x: 470, y: 270 }, { x: 470, y: 330 }], targetComponentId: 'R2', direction: 'a_to_b' },
      { id: 'a3', kind: 'arrow', points: [{ x: 630, y: 270 }, { x: 630, y: 330 }], targetComponentId: 'R3', direction: 'b_to_a' },
      { id: 'p1', kind: 'plus', points: [{ x: 260, y: 140 }], targetComponentId: 'R1', targetTerminal: 'a' },
      { id: 'p2', kind: 'plus', points: [{ x: 440, y: 260 }], targetComponentId: 'R2', targetTerminal: 'a' },
      { id: 'p3', kind: 'plus', points: [{ x: 600, y: 260 }], targetComponentId: 'R3', targetTerminal: 'b' },
    ]; return c })() },
    video: V.kirchhoff,
  },
  {
    id: 'L26', number: 26, stage: 3, title: 'KVL 串聯迴路電壓計算與量測', concept: 'KVL 克希荷夫電壓定律', difficulty: 2, xp: 120, kind: 'measure',
    instructions: '24 V 電池串聯 R1（100 Ω）、R2（200 Ω）、R3（300 Ω）。請心算或用三用電表量出 R3 兩端電壓，填入右側數值框。',
    tools: ['select'], meter: true, hideCurrents: true, initial: L26,
    conditions: [{ type: 'answer_value', target: 12, tolerance: 0.1, unit: 'V' }],
    hints: ['三顆電阻串聯，總電阻 R_total = 100 + 200 + 300 = 600 Ω。', '迴路電流 I = 24 / 600 = 0.04 A（40 mA）。', 'R3 兩端電壓 V_R3 = I × R3 = 0.04 × 300 = 12 V（也可用電表 V⎓ 跨量 R3 驗證）。', '在右側輸入 12 後按「檢查答案」。'],
    steps: ['計算總電阻 600 Ω 或用電表 V⎓ 量 R3', '算出 V_R3 = 12 V', '在右側數值框輸入 12，按「檢查答案」'],
    explanation: 'KVL 指出封閉迴路中所有電壓降總和等於電源電壓：4 V + 8 V + 12 V = 24 V。本關故意隱藏畫面上的自動電流標示，讓你親自算或量。',
    formula: 'V_{R1} + V_{R2} + V_{R3} = V_s',
    solution: { answerValue: 12 },
    video: V.kirchhoff,
  },
  {
    id: 'L27', number: 27, stage: 3, title: '調整惠斯登電橋達成平衡', concept: '惠斯登電橋 Wheatstone Bridge', difficulty: 4, xp: 170, kind: 'design',
    instructions: '點選可變電阻 VR1，在右側參數區調整它的電阻值，使中點 VA 與 VB 之間的電位差剛好為 0 V（電橋平衡）。',
    tools: ['select'], meter: true, allowInspector: true, initial: L27,
    conditions: [{ type: 'voltage_between', a: { label: 'VA', terminal: 't' }, b: { label: 'VB', terminal: 't' }, target: 0, tolerance: 0.05 }, { type: 'closed_circuit' }, { type: 'no_short_circuit' }],
    hints: ['當左、右兩條分壓支路的比例相同時，VA 與 VB 等電位（差值 0 V）。', '平衡條件：R1 / R3 = R2 / VR1。', 'VR1 = R2 × R3 / R1 = 200 × 150 / 100 = 300 Ω。', '點畫布上的 VR1，在右側輸入電阻 300 Ω（可用電表跨在 VA、VB 確認 0.000 V）。'],
    steps: ['點選畫布上的 VR1', '在右側「電阻 Resistance」輸入 300', '確認 VA 與 VB 電壓差為 0 V 後按「檢查答案」'],
    explanation: '惠斯登電橋在 R1·VR1 = R2·R3 時達到平衡，中點電位差為 0。工業上常用它把微小的應變規或感測器電阻變化轉成精確電壓訊號。',
    formula: '\\frac{R_1}{R_3} = \\frac{R_2}{R_x} \\implies R_x = \\frac{R_2 R_3}{R_1}',
    solution: { circuit: (() => { const c = structuredClone(L27); c.components.find((x) => x.id === 'VR1')!.params.resistance = 300; return c })() },
    video: V.nodal,
  },
  {
    id: 'L28', number: 28, stage: 3, title: '雙電源重疊電路組裝', concept: '重疊定理 Superposition', difficulty: 4, xp: 170, kind: 'design',
    instructions: '組裝經典雙電源電路：V1 (12 V) 經 R1 (6 Ω) 接到中點 J1；V2 (6 V) 經 R2 (6 Ω) 也接到 J1；負載 R3 (3 Ω) 接在 J1 與 GND 之間；兩個電源負極都接地。',
    tools: ['select', 'wire'], initial: L28,
    conditions: [
      { type: 'component_current', label: 'R3', target: 1.5, tolerance: 0.02 },
      { type: 'connected', a: { label: 'V1', terminal: 'neg' }, b: { label: 'GND', terminal: 'g' } },
      { type: 'connected', a: { label: 'V2', terminal: 'neg' }, b: { label: 'GND', terminal: 'g' } },
      { type: 'closed_circuit' },
      { type: 'no_short_circuit' },
    ],
    hints: ['兩個電源共用 GND 作為參考地，兩者正極透過各自電阻匯流到 J1。', '不要把 V1+ 和 V2+ 直接相連（電壓源衝突）。', '用節點電壓法：V_J1 = (12/6 + 6/6) / (1/6 + 1/6 + 1/3) = 4.5 V，所以 I_R3 = 4.5 / 3 = 1.5 A。', 'V1+ → R1 → J1；V2+ → R2 → J1；J1 → R3 → GND；V1− 與 V2− 都接 GND。'],
    steps: ['V1 + → R1 a，R1 b → J1', 'V2 + → R2 b，R2 a → J1', 'J1 → R3 a，R3 b → GND', 'V1 − 與 V2 − 都接 GND'],
    explanation: '用重疊定理拆解：只看 V1 時 R3 電流 1.0 A；只看 V2 時 R3 電流 0.5 A；兩個電源同時作用時線性相加，得到 1.0 + 0.5 = 1.5 A。',
    formula: 'I_{R3} = I_{R3}^{(V_1)} + I_{R3}^{(V_2)} = 1.0 + 0.5 = 1.5\\text{ A}',
    solution: { circuit: withWires(L28, [
      W('s1', 'V1.pos', 'R1.a', [{ x: 140, y: 160 }]), W('s2', 'R1.b', 'J1.j'),
      W('s3', 'V2.pos', 'R2.b', [{ x: 660, y: 160 }]), W('s4', 'R2.a', 'J1.j'),
      W('s5', 'J1.j', 'R3.a'), W('s6', 'R3.b', 'GND.g'),
      W('s7', 'V1.neg', 'GND.g', [{ x: 140, y: 440 }]), W('s8', 'V2.neg', 'GND.g', [{ x: 660, y: 440 }]),
    ]) },
    video: V.superposition,
  },
  {
    id: 'L29', number: 29, stage: 3, title: '調出最大功率轉移（阻抗匹配）', concept: '最大功率轉移', difficulty: 3, xp: 150, kind: 'design',
    instructions: '戴維寧等效電源 Vth = 12 V、Rth = 50 Ω。點選負載可變電阻 VR1，在右側調整它的阻值，讓 VR1 獲得「最大功率」。',
    tools: ['select'], allowInspector: true, initial: L29,
    conditions: [{ type: 'component_current', label: 'VR1', target: 0.12, tolerance: 0.003 }, { type: 'voltage_between', a: { label: 'VR1', terminal: 'a' }, b: { label: 'VR1', terminal: 'b' }, target: 6, tolerance: 0.15 }],
    hints: ['試著拉動滑桿，觀察右側「功率 P」何時達到最大值。', '最大功率轉移定理：當負載電阻 R_L = R_th 時，負載獲得最大功率。', '這裡 Rth = 50 Ω，所以 VR1 也要調到 50 Ω。', '點 VR1，把電阻設為 50 Ω（此時 V = 6 V、I = 0.12 A、P = 0.72 W）。'],
    steps: ['點選畫布上的 VR1', '調整右側電阻並觀察功率 P 的變化', '將 VR1 設為 50 Ω（P 達最大值 0.72 W）', '按「檢查答案」'],
    explanation: '當 R_L = R_th 時，負載得到一半的開路電壓（6 V）與最大功率 P_max = Vth² / (4 Rth) = 144 / 200 = 0.72 W；此時電源效率為 50%。',
    formula: 'R_L = R_{th},\\quad P_{max} = \\frac{V_{th}^2}{4 R_{th}}',
    solution: { circuit: (() => { const c = structuredClone(L29); c.components.find((x) => x.id === 'VR1')!.params.resistance = 50; return c })() },
    video: V.maxpower,
  },
  {
    id: 'L30', number: 30, stage: 3, title: '建立戴維寧等效電路', concept: '戴維寧定理 Thevenin', difficulty: 3, xp: 150, kind: 'design',
    instructions: '一個 20 V 電源經兩顆 10 Ω 電阻分壓後，其戴維寧等效為 Vth = 10 V、Rth = 5 Ω。請選出正確元件接出戴維寧等效電路驅動負載 RL (15 Ω)，使 RL 電流為 0.5 A。',
    tools: ['select', 'wire'], initial: L30,
    conditions: [{ type: 'component_current', label: 'RL', target: 0.5, tolerance: 0.01 }, { type: 'uses_components', componentType: 'resistor', min: 2, max: 2 }, { type: 'closed_circuit' }, { type: 'no_short_circuit' }],
    hints: ['戴維寧等效電路是「Vth 與 Rth 串聯」，再接上負載 RL。', '兩顆 10 Ω 並聯的等效內阻是 5 Ω（Rth），不是 20 Ω（Rx 是干擾項）。', '總電阻 = Rth + RL = 5 + 15 = 20 Ω，電流 = 10 / 20 = 0.5 A。', 'Vth+ → Rth → RL → Vth−（不要接 Rx）。'],
    steps: ['Vth + 接 Rth a', 'Rth b 接 RL a', 'RL b 接 Vth −（Rx 留空不接）'],
    explanation: '戴維寧定理把複雜的線性網路簡化成單一電壓源 Vth 串聯 Rth。求 Rth 時把獨立電壓源短路：兩顆 10 Ω 並聯 = 5 Ω，而非串聯 20 Ω。',
    formula: 'I_L = \\frac{V_{th}}{R_{th} + R_L} = \\frac{10}{5 + 15} = 0.5\\text{ A}',
    solution: { circuit: withWires(L30, [W('s1', 'Vth.pos', 'Rth.a', [{ x: 140, y: 160 }]), W('s2', 'Rth.b', 'RL.a', [{ x: 560, y: 160 }]), W('s3', 'RL.b', 'Vth.neg', [{ x: 560, y: 440 }, { x: 140, y: 440 }])]) },
    video: V.thevenin,
  },
  // ---------------------------------------------------------------- Stage 4 (L31–L40)
  {
    id: 'L31', number: 31, stage: 4, title: '保險絲過流保護迴路', concept: '保險絲與保護設計', difficulty: 2, xp: 110, kind: 'build',
    instructions: '把保險絲 F1、開關 S1 與燈泡 L1 串聯在 12 V 電源上，確保無論正常開關還是保險絲熔斷都能切斷燈泡電流。',
    tools: ['select', 'wire'], initial: L31,
    conditions: [{ type: 'fuse_protects_lamp', fuse: 'F1', lamp: 'L1' }, { type: 'switch_controls_lamp', switch: 'S1', lamp: 'L1' }, { type: 'no_short_circuit' }],
    hints: ['保險絲要裝在主電流必經之處，不能並聯在燈泡旁邊。', '把 B1、F1、S1、L1 全部串成一個單一迴路。', '順序可以互換，慣例是電源正極先接保險絲 F1。', 'B1+ → F1 → S1 → L1 → B1−。'],
    steps: ['B1 + 接 F1 a', 'F1 b 接 S1 a', 'S1 b 接 L1 a', 'L1 b 接 B1 −'],
    explanation: '保險絲必須串聯在電源輸出端。當後方發生過流或短路時，保險絲熔斷形成開路，保護電池與導線不致過熱起火。',
    solution: { circuit: withWires(L31, [W('s1', 'B1.pos', 'F1.a', [{ x: 140, y: 160 }]), W('s2', 'F1.b', 'S1.a'), W('s3', 'S1.b', 'L1.a', [{ x: 580, y: 160 }]), W('s4', 'L1.b', 'B1.neg', [{ x: 580, y: 440 }, { x: 140, y: 440 }])]) },
    video: V.basics,
  },
  {
    id: 'L32', number: 32, stage: 4, title: '居家雙燈獨立並聯控制', concept: '獨立並聯支路', difficulty: 3, xp: 150, kind: 'build',
    instructions: '接出兩盞獨立照明支路：S1 只控制 L1，S2 只控制 L2；目前 S1 斷開、S2 閉合，接好後 L2 應該獨立發亮，且兩顆開關都能各自控制自己的燈。',
    tools: ['select', 'wire'], initial: L32,
    conditions: [{ type: 'lamp_lit', label: 'L2' }, { type: 'switch_controls_lamp', switch: 'S1', lamp: 'L1' }, { type: 'switch_controls_lamp', switch: 'S2', lamp: 'L2' }, { type: 'no_short_circuit' }],
    hints: ['家裡的電燈都是並聯接在電源上，每條支路有自己的開關。', '支路 1：J1 → S1 → L1 → J2；支路 2：J1 → S2 → L2 → J2。', '不要把 S1 接在主幹線上，否則關 S1 會連 L2 一起熄滅。', 'B1+ → J1，J1 分別接 S1 a 與 S2 a；S1 b → L1 a、S2 b → L2 a；L1 b 與 L2 b 都接 J2 → B1−。'],
    steps: ['B1 + 接 J1，J2 接 B1 −', '支路 1：J1 → S1 → L1 → J2', '支路 2：J1 → S2 → L2 → J2', '檢查 L2 是否亮著，並可點兩下 S1 測試 L1'],
    explanation: '家用配電採用並聯支路：每盞燈都拿到完整的額定電壓（12 V），其中一盞開關切斷或燈泡燒毀，不會影響其他支路。',
    solution: { circuit: withWires(L32, [
      W('s1', 'B1.pos', 'J1.j', [{ x: 120, y: 160 }]), W('s2', 'J1.j', 'S1.a', [{ x: 340, y: 160 }]),
      W('s3', 'S1.b', 'L1.a'), W('s4', 'L1.b', 'J2.j', [{ x: 340, y: 440 }]),
      W('s5', 'J1.j', 'S2.a', [{ x: 540, y: 160 }]), W('s6', 'S2.b', 'L2.a'),
      W('s7', 'L2.b', 'J2.j', [{ x: 540, y: 440 }]), W('s8', 'J2.j', 'B1.neg', [{ x: 120, y: 440 }]),
    ]) },
    video: V.network,
  },
  {
    id: 'L33', number: 33, stage: 4, title: '斷電通路檔（蜂鳴器）抓斷線', concept: '通路檢測 Continuity', difficulty: 3, xp: 140, kind: 'troubleshoot', meter: true,
    instructions: '電路已斷電，其中一條導線內部斷裂。把三用電表轉到通路檔「•))」（紅插 VΩ、黑插 COM），逐條量導線兩端：正常會響嗶聲，斷線顯示 OL。找出後用「標故障」點選它。',
    tools: ['select', 'fault'], initial: L33, initialPowered: false,
    conditions: [{ type: 'find_fault', answer: ['w2'] }],
    hints: ['通路檔（•))）與電阻檔（Ω）都必須在電源關閉時使用。', '把紅、黑表筆分別碰到同一條導線的兩個端點。', '正常導線電阻 ≈ 0 Ω 且顯示 ♪ BEEP；斷線顯示 OL。', 'R1 b 與 R2 a 之間（右側那條導線 w2）顯示 OL，用「標故障」點選它。'],
    steps: ['確認電源 OFF，紅線插 VΩ、黑線插 COM，轉到「•))」', '依序量 w1（B1+ 到 R1 a）、w2（R1 b 到 R2 a）、w3（R2 b 到 B1−）', '切到「標故障」工具，點選顯示 OL 的右側導線'],
    explanation: '在電源關閉的情況下，通路蜂鳴檔（Continuity）是工程師查線最快的工具：兩點導通（< 50 Ω）就發出提示音，斷路則顯示 OL。',
    solution: { powered: false, faultMarks: ['w2'] },
    video: V.basics,
  },
  {
    id: 'L34', number: 34, stage: 4, title: '可變電阻調光器（Dimmer）', concept: '可變電阻串聯分壓', difficulty: 2, xp: 120, kind: 'design',
    instructions: '這是一個簡易調光電路（12 V 電源、可變電阻 VR1、24 Ω 燈泡 L1）。點選 VR1 在右側調整阻值，使燈泡兩端電壓剛好為 8 V。',
    tools: ['select'], allowInspector: true, initial: L34,
    conditions: [{ type: 'voltage_between', a: { label: 'L1', terminal: 'a' }, b: { label: 'L1', terminal: 'b' }, target: 8, tolerance: 0.2 }, { type: 'lamp_lit', label: 'L1' }],
    hints: ['VR1 與 L1 (24 Ω) 串聯分壓，總電壓 12 V。', 'L1 要分到 8 V，代表 VR1 要分走剩下的 4 V。', '電壓比 = 電阻比：VR1 / 24 = 4 / 8 → VR1 = 12 Ω。', '點 VR1，在右側將電阻調成 12 Ω。'],
    steps: ['點選畫布上的 VR1', '將右側電阻調整為 12 Ω', '觀察 L1 變亮且電壓為 8 V，按「檢查答案」'],
    explanation: '改變串聯可變電阻會改變迴路電流與分壓比例：VR1 = 12 Ω 時，I = 12 / 36 = 0.333 A，L1 電壓 = 8 V、功率 = 2.67 W。',
    formula: 'V_{L1} = 12 \\times \\frac{24}{VR_1 + 24} = 8\\text{ V} \\implies VR_1 = 12\\,\\Omega',
    solution: { circuit: (() => { const c = structuredClone(L34); c.components.find((x) => x.id === 'VR1')!.params.resistance = 12; return c })() },
    video: V.network,
  },
  {
    id: 'L35', number: 35, stage: 4, title: '辨識直流穩態下的電容與電感', concept: '電容與電感直流穩態', difficulty: 2, xp: 110, kind: 'identify',
    instructions: '觀察畫布上的直流電路與流動動畫（教學模式），依左側題目用「辨識」工具選出正確的儲能元件。',
    tools: ['identify'], initial: L35,
    conditions: [{ type: 'identify_steps', steps: [
      { prompt: '請點選在直流穩態下相當於「開路（沒有電流）」的元件', answers: [['C1']] },
      { prompt: '請點選在直流穩態下相當於「導線（壓降 0 V）」的元件', answers: [['Lx1']] },
    ] }],
    hints: ['觀察哪一條支路有黃色電流流動、哪一條電流為 0。', '電容（兩條等長平行線）充飽電後阻隔直流，視為開路。', '電感（線圈波浪）在電流穩定不變時感應電壓為 0，視為短路導線。', '第 1 步點 C1 → 確認；第 2 步點 Lx1 → 確認。'],
    steps: ['點選 C1（電容），按「確認這一步」', '點選 Lx1（電感），按「確認這一步」', '按右側「檢查答案」'],
    explanation: '直流穩態時 dV/dt = 0 且 dI/dt = 0：電容電流 I = C·dV/dt = 0（開路）；電感電壓 V = L·dI/dt = 0（短路導線）。',
    formula: 'I_C = C\\frac{dV}{dt} = 0,\\quad V_L = L\\frac{dI}{dt} = 0',
    solution: { identify: [['C1'], ['Lx1']] },
    video: V.energy,
  },
  {
    id: 'L36', number: 36, stage: 4, title: '實驗：電容隔直流、電感通直流', concept: '儲能元件直流實驗', difficulty: 3, xp: 140, kind: 'build',
    instructions: '把「C1 與 L1 串聯」以及「Lx1 與 L2 串聯」兩條支路都接到 12 V 電池上，所有端子都要接上線，親眼驗證只有串電感的 L2 會亮。',
    tools: ['select', 'wire'], initial: L36,
    conditions: [{ type: 'all_connected' }, { type: 'lamp_lit', label: 'L2' }, { type: 'lamp_off', label: 'L1' }, { type: 'no_short_circuit' }],
    hints: ['建立兩條並聯支路接到 B1+ 與 B1−。', '左側支路：B1+ → C1 → L1 → B1−。', '右側支路：B1+ → Lx1 → L2 → B1−。', '記得兩條支路都必須接完整，不能留懸空端子。'],
    steps: ['B1 + 接 C1 a，C1 b 接 L1 a，L1 b 接 B1 −', 'B1 + 接 Lx1 a，Lx1 b 接 L2 a，L2 b 接 B1 −', '確認 L2 亮、L1 不亮後按「檢查答案」'],
    explanation: '在直流穩態下，C1 阻隔直流電流所以 L1 熄滅；Lx1 像理想導線一樣通過直流，所以 L2 得到全部 12 V 而發亮。',
    solution: { circuit: withWires(L36, [
      W('s1', 'B1.pos', 'C1.a', [{ x: 140, y: 160 }, { x: 340, y: 160 }]), W('s2', 'C1.b', 'L1.a'),
      W('s3', 'L1.b', 'B1.neg', [{ x: 340, y: 440 }, { x: 140, y: 440 }]),
      W('s4', 'B1.pos', 'Lx1.a', [{ x: 140, y: 140 }, { x: 540, y: 140 }]), W('s5', 'Lx1.b', 'L2.a'),
      W('s6', 'L2.b', 'B1.neg', [{ x: 540, y: 460 }, { x: 140, y: 460 }]),
    ]) },
    video: V.energy,
  },
  {
    id: 'L37', number: 37, stage: 4, title: '三顆電阻混聯設計 40 Ω', concept: '串並聯混聯設計', difficulty: 4, xp: 170, kind: 'design',
    instructions: '從四顆電阻（20 Ω、60 Ω、30 Ω、100 Ω）中剛好選出 3 顆，接到 12 V 電池上，使等效電阻為 40 Ω。',
    tools: ['select', 'wire'], initial: L37,
    conditions: [{ type: 'equivalent_resistance', target: 40, tolerance: 0.2 }, { type: 'uses_components', componentType: 'resistor', min: 3, max: 3 }, { type: 'closed_circuit' }, { type: 'no_short_circuit' }],
    hints: ['試著先把 40 Ω 拆成「一顆串聯 + 兩顆並聯」。', '60 Ω 與 30 Ω 並聯：60 × 30 / (60 + 30) = 20 Ω。', '20 Ω (R1) 再串聯 (R2 ∥ R3 = 20 Ω) = 40 Ω。', 'B1+ → R1 → (R2 與 R3 並聯) → B1−（不要接 R4）。'],
    steps: ['B1 + 接 R1 a', 'R1 b 分別接 R2 a 與 R3 a', 'R2 b 與 R3 b 都接回 B1 −（R4 不接）'],
    explanation: '混聯等效電阻由內而外化簡：R2 ∥ R3 = (60×30)/(60+30) = 20 Ω，再與 R1 (20 Ω) 串聯得 40 Ω，總電流 = 12 / 40 = 0.3 A。',
    formula: 'R_{eq} = R_1 + (R_2 \\parallel R_3) = 20 + \\frac{60 \\times 30}{60 + 30} = 40\\,\\Omega',
    solution: { circuit: withWires(L37, [
      W('s1', 'B1.pos', 'R1.a', [{ x: 120, y: 160 }]), W('s2', 'R1.b', 'R2.a'),
      W('s3', 'R1.b', 'R3.a', [{ x: 400, y: 160 }, { x: 400, y: 300 }]),
      W('s4', 'R2.b', 'B1.neg', [{ x: 600, y: 160 }, { x: 600, y: 520 }, { x: 120, y: 520 }]),
      W('s5', 'R3.b', 'B1.neg', [{ x: 580, y: 300 }, { x: 580, y: 520 }, { x: 120, y: 520 }]),
    ]) },
    video: V.network,
  },
  {
    id: 'L38', number: 38, stage: 4, title: '並聯支路開路排查', concept: '故障排除：並聯開路', difficulty: 4, xp: 180, kind: 'troubleshoot', meter: true,
    instructions: '三顆 100 Ω 並聯接 12 V，正常總電流應為 360 mA，但現在只剩 240 mA。請找出哪一顆電阻內部開路，用「標故障」點選它。（小提示：量電壓每顆都是 12 V，想想看該怎麼查！）',
    tools: ['select', 'wire', 'fault'], initial: L38,
    conditions: [{ type: 'find_fault', answer: ['R2'] }],
    hints: ['並聯支路開路時，壞掉那顆兩端電壓依然是 12 V，不能只靠量電壓判斷。', '方法 A（教學模式）：直接觀察三條支路的電流標示，哪顆是 0 A？', '方法 B（電表實測）：關電源後，拔掉一條支路上方導線並用 Ω 檔量該電阻，開路會顯示 OL。', 'R2 內部開路（電流 0 A），切到「標故障」點選 R2。'],
    steps: ['觀察各支路電流，或斷電拔線後用 Ω 檔逐顆測量', '確認 R2 沒有電流（或阻值 OL）', '切到「標故障」點選 R2，按「檢查答案」'],
    explanation: '並聯電路中單一支路開路，電壓維持不變、總電流下降。現場檢修時必須量支路電流，或斷電拆線量單顆電阻才能準確定位。',
    solution: { faultMarks: ['R2'] },
    video: V.kirchhoff,
  },
  {
    id: 'L39', number: 39, stage: 4, title: '雙重故障檢修：排除短路與斷線', concept: '綜合檢修進階', difficulty: 4, xp: 180, kind: 'troubleshoot',
    instructions: '這組並聯雙燈電路同時有兩個故障：一條接錯的紅色短路導線把電池短路了，還有一條橘色懸空線頭沒接好。請修好它，讓 L1 與 L2 都正常發亮。',
    tools: ['select', 'wire'], initial: L39,
    conditions: [{ type: 'lamp_lit', label: 'L1' }, { type: 'lamp_lit', label: 'L2' }, { type: 'no_short_circuit' }],
    hints: ['先處理危險的短路：看看 L1 旁邊那條把 L1 a、L1 b 直接接在一起的紅色電線。', '點一下紅色短路導線，按鍵盤 Delete（或下方垃圾桶）刪除它。', 'L2 下方有一條橘色懸空線頭尚未接到 J2（或 B1 −）。', '刪除紅色導線，再把橘色懸空端點拖到 J2 放開。'],
    steps: ['點選 L1 右側的紅色短路導線並刪除（Del）', '按住 L2 下方的橘色懸空端點，拖到 J2 放開', '確認 L1 與 L2 都亮起後按「檢查答案」'],
    explanation: '遇到複合故障時，應優先移除短路路徑（避免燒毀電源與保險絲），再逐條補齊開路支路。',
    solution: { circuit: (() => {
      const c = structuredClone(L39)
      c.wires = c.wires.filter((w) => w.id !== 'w_bad')
      const open = c.wires.find((w) => w.id === 'w_open')!
      open.b = end('J2.j')
      return c
    })() },
    video: V.network,
  },
  {
    id: 'L40', number: 40, stage: 4, title: '總決戰：雙輸出分壓電源（9 V 與 3 V）', concept: '多段分壓與綜合設計', difficulty: 5, xp: 240, kind: 'design',
    instructions: '利用 12 V 電池與合適電阻組出三段串聯分壓鏈，同時讓測試點 V1 對 GND = 9 V、測試點 V2 對 GND = 3 V。',
    tools: ['select', 'wire'], initial: L40,
    conditions: [
      { type: 'voltage_between', a: { label: 'V1', terminal: 't' }, b: { label: 'GND', terminal: 'g' }, target: 9, tolerance: 0.1 },
      { type: 'voltage_between', a: { label: 'V2', terminal: 't' }, b: { label: 'GND', terminal: 'g' }, target: 3, tolerance: 0.1 },
      { type: 'connected', a: { label: 'GND', terminal: 'g' }, b: { label: 'B1', terminal: 'neg' } },
      { type: 'closed_circuit' },
      { type: 'no_short_circuit' },
    ],
    hints: ['12 V 要分出 9 V 與 3 V，三段壓降分別是：上段 3 V、中段 6 V、下段 3 V。', '壓降比 = 電阻比 = 1 : 2 : 1。', '選用 R1 (1 kΩ)、R2 (2 kΩ)、R3 (1 kΩ) 串聯（R4 不必用）。', 'B1+ → R1 → V1 → R2 → V2 → R3 → B1−，並把 GND 接到 B1−。'],
    steps: ['B1 + 接 R1 a，R1 b 接 V1', 'V1 接 R2 a，R2 b 接 V2', 'V2 接 R3 b，R3 a 接 B1 −', 'GND 接 B1 −'],
    explanation: '總電阻 1k + 2k + 1k = 4 kΩ，電流 3 mA。各段壓降依序為 3 V、6 V、3 V，所以對地電位分別是 12 V → V1 = 9 V → V2 = 3 V → GND = 0 V。',
    formula: 'V_1 = 12\\frac{R_2 + R_3}{R_1 + R_2 + R_3} = 9\\text{ V},\\quad V_2 = 12\\frac{R_3}{R_1 + R_2 + R_3} = 3\\text{ V}',
    solution: { circuit: withWires(L40, [
      W('s1', 'B1.pos', 'R1.a', [{ x: 120, y: 140 }]), W('s2', 'R1.b', 'V1.t'),
      W('s3', 'V1.t', 'R2.a'), W('s4', 'R2.b', 'V2.t'),
      W('s5', 'V2.t', 'R3.b', [{ x: 500, y: 440 }]), W('s6', 'R3.a', 'B1.neg', [{ x: 120, y: 440 }]),
      W('s7', 'GND.g', 'B1.neg'),
    ]) },
    video: V.network,
  },
]
