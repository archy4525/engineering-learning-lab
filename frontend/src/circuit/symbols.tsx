// Schematic symbols drawn in local coordinates: two-terminal parts span x = -40 … 40 at rotation 0
// (first terminal on the left). Kept purely presentational.
import type { CircuitComponent } from './model'

export type SymbolStyle = 'ansi' | 'iec'

interface Props {
  c: CircuitComponent
  style: SymbolStyle
  stroke: string
  /** 0…1 brightness for lamps */
  glow?: number
  /** fuse blown etc. */
  broken?: boolean
}

const lead = (x1: number, x2: number) => <line x1={x1} y1={0} x2={x2} y2={0} />

export function ComponentSymbol({ c, style, stroke, glow = 0, broken }: Props) {
  const common = { stroke, strokeWidth: 2.2, fill: 'none', strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const }
  switch (c.type) {
    case 'resistor':
    case 'variable_resistor':
      return (
        <g {...common}>
          {lead(-40, -22)}{lead(22, 40)}
          {style === 'iec'
            ? <rect x={-22} y={-8} width={44} height={16} rx={1} />
            : <polyline points="-22,0 -18,-8 -11,8 -4,-8 3,8 10,-8 17,8 22,0" />}
          {c.type === 'variable_resistor' && (
            <>
              <line x1={-18} y1={14} x2={18} y2={-14} />
              <polyline points="11,-14 18,-14 18,-7" />
            </>
          )}
        </g>
      )
    case 'battery':
      return (
        <g {...common}>
          {lead(-40, -5)}{lead(5, 40)}
          <line x1={-5} y1={-16} x2={-5} y2={16} strokeWidth={2.6} />
          <line x1={5} y1={-8} x2={5} y2={8} strokeWidth={4} />
          <text x={-17} y={-12} fill={stroke} stroke="none" fontSize={13} textAnchor="middle">+</text>
        </g>
      )
    case 'dc_source':
      return (
        <g {...common}>
          {lead(-40, -18)}{lead(18, 40)}
          <circle r={18} />
          <text x={-8} y={5} fill={stroke} stroke="none" fontSize={14} textAnchor="middle">+</text>
          <text x={9} y={5} fill={stroke} stroke="none" fontSize={14} textAnchor="middle">−</text>
        </g>
      )
    case 'current_source':
      return (
        <g {...common}>
          {lead(-40, -18)}{lead(18, 40)}
          <circle r={18} />
          <line x1={10} y1={0} x2={-9} y2={0} />
          <polyline points="-3,-6 -10,0 -3,6" />
        </g>
      )
    case 'switch': {
      const closed = !!c.params.closed
      return (
        <g {...common}>
          {lead(-40, -18)}{lead(18, 40)}
          <circle cx={-18} cy={0} r={3} fill={stroke} />
          <circle cx={18} cy={0} r={3} fill="none" />
          {closed ? <line x1={-18} y1={0} x2={18} y2={0} /> : <line x1={-18} y1={0} x2={14} y2={-16} />}
        </g>
      )
    }
    case 'lamp':
      return (
        <g {...common}>
          {lead(-40, -16)}{lead(16, 40)}
          {glow > 0.02 && <circle r={16 + 14 * glow} fill="#fde047" opacity={0.15 + 0.35 * glow} stroke="none" />}
          <circle r={16} fill={glow > 0.02 ? `rgba(253,224,71,${0.25 + 0.6 * glow})` : 'none'} />
          <line x1={-11} y1={-11} x2={11} y2={11} /><line x1={-11} y1={11} x2={11} y2={-11} />
        </g>
      )
    case 'ground':
      return (
        <g {...common}>
          <line x1={0} y1={-20} x2={0} y2={0} />
          <line x1={-14} y1={0} x2={14} y2={0} />
          <line x1={-9} y1={6} x2={9} y2={6} />
          <line x1={-4} y1={12} x2={4} y2={12} />
        </g>
      )
    case 'junction':
      return <circle r={4.5} fill={stroke} stroke="none" />
    case 'testpoint':
      return <circle r={6} fill="#0b1220" stroke={stroke} strokeWidth={2} />
    case 'voltmeter':
    case 'ammeter':
      return (
        <g {...common}>
          {lead(-40, -17)}{lead(17, 40)}
          <circle r={17} />
          <text y={6} fill={stroke} stroke="none" fontSize={16} fontWeight={700} textAnchor="middle">{c.type === 'voltmeter' ? 'V' : 'A'}</text>
        </g>
      )
    case 'capacitor':
      return (
        <g {...common}>
          {lead(-40, -5)}{lead(5, 40)}
          <line x1={-5} y1={-14} x2={-5} y2={14} strokeWidth={2.6} />
          <line x1={5} y1={-14} x2={5} y2={14} strokeWidth={2.6} />
        </g>
      )
    case 'inductor':
      return (
        <g {...common}>
          {lead(-40, -24)}{lead(24, 40)}
          <path d="M-24,0 a6,6 0 0 1 12,0 a6,6 0 0 1 12,0 a6,6 0 0 1 12,0 a6,6 0 0 1 12,0" />
        </g>
      )
    case 'fuse':
      return (
        <g {...common}>
          {lead(-40, -18)}{lead(18, 40)}
          <rect x={-18} y={-7} width={36} height={14} rx={3} />
          {broken ? <polyline points="-18,0 -4,0 0,-5 4,0 18,0" stroke="#f87171" /> : <line x1={-18} y1={0} x2={18} y2={0} />}
        </g>
      )
    default:
      return (
        <g {...common}>
          {lead(-40, -18)}{lead(18, 40)}
          <rect x={-18} y={-14} width={36} height={28} rx={4} strokeDasharray="4 3" />
          <text y={5} fill={stroke} stroke="none" fontSize={10} textAnchor="middle">{c.type}</text>
        </g>
      )
  }
}

/** Small preview used in the toolbox. */
export function SymbolPreview({ c, disabled }: { c: CircuitComponent; disabled?: boolean }) {
  return (
    <svg viewBox="-46 -26 92 52" className="h-8 w-14">
      <ComponentSymbol c={c} style="ansi" stroke={disabled ? '#475569' : '#a9b6d3'} />
    </svg>
  )
}
