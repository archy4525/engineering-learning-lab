import { Html, Line, OrbitControls } from '@react-three/drei'
import { Canvas, useFrame } from '@react-three/fiber'
import { useMemo, useRef } from 'react'
import type * as THREE from 'three'
import {
  FLOOR_HEIGHT_M,
  SYSTEM_COLORS,
  equipmentInSystems,
  type HouseEquipment,
  type LayerVisibility,
  type SegmentStatus,
  type TownhouseLayout,
  type TownhouseStatus,
} from '../disassembly-lab/devices/residential/townhouse4F'

const STATUS_COLORS: Record<SegmentStatus, string> = {
  ok: '',
  dead: '#475569',
  weak: '#facc15',
  leak: '#22d3ee',
  odor: '#a855f7',
  clog: '#dc2626',
}

interface Props {
  layout: TownhouseLayout
  visibility: LayerVisibility
  status: TownhouseStatus
  selectedId: string | null
  onSelect: (id: string | null) => void
}

/** 依高度判斷所屬樓層，樓層分離模式時往上平移 */
function explodeY(y: number, gap: number, floors: number): number {
  if (gap === 0) return y
  const idx = Math.min(floors, Math.max(0, Math.floor((y + 0.01) / FLOOR_HEIGHT_M)))
  return y + idx * gap
}

function FaultPulse({ position }: { position: [number, number, number] }) {
  const ref = useRef<THREE.Mesh>(null)
  useFrame(({ clock }) => {
    if (!ref.current) return
    const s = 1 + 0.35 * Math.sin(clock.elapsedTime * 4)
    ref.current.scale.setScalar(s)
  })
  return (
    <mesh ref={ref} position={position}>
      <sphereGeometry args={[0.32, 16, 16]} />
      <meshBasicMaterial color="#ef4444" transparent opacity={0.35} />
    </mesh>
  )
}

function EquipmentMarker({
  eq, y, color, faulty, dead, selected, emphasize, onSelect,
}: {
  eq: HouseEquipment; y: number; color: string; faulty: boolean; dead: boolean; selected: boolean; emphasize: boolean; onSelect: (id: string) => void
}) {
  const pos: [number, number, number] = [eq.position[0], y, eq.position[2]]
  const size = emphasize ? 0.3 : 0.22
  return (
    <group>
      <mesh
        position={pos}
        onClick={(e) => { e.stopPropagation(); onSelect(eq.id) }}
        onPointerOver={(e) => { e.stopPropagation(); document.body.style.cursor = 'pointer' }}
        onPointerOut={() => { document.body.style.cursor = 'auto' }}
      >
        {eq.deviceId ? <boxGeometry args={[size, size, size]} /> : <sphereGeometry args={[size * 0.6, 12, 12]} />}
        <meshStandardMaterial color={faulty ? '#ef4444' : dead ? '#475569' : color} emissive={selected ? '#ffffff' : faulty ? '#7f1d1d' : '#000000'} emissiveIntensity={selected ? 0.4 : 0.6} />
      </mesh>
      {faulty && <FaultPulse position={pos} />}
      {(selected || emphasize || faulty) && (
        <Html position={[pos[0], pos[1] + 0.35, pos[2]]} center distanceFactor={14} style={{ pointerEvents: 'none' }}>
          <div className={`whitespace-nowrap rounded px-1.5 py-0.5 text-[10px] font-semibold ${faulty ? 'bg-rose-600 text-white' : selected ? 'bg-brand-500 text-white' : 'bg-ink-900/85 text-ink-100'}`}>
            {eq.labelZh}{eq.deviceId ? ' ▣' : ''}
          </div>
        </Html>
      )}
    </group>
  )
}

function HouseShell({ layout, visibility }: { layout: TownhouseLayout; visibility: LayerVisibility }) {
  const gap = visibility.explodeGapM
  const opacity = visibility.walls === 'solid' ? 1 : visibility.walls === 'transparent' ? 0.12 : 0
  const n = layout.floorsCount
  return (
    <group>
      {layout.floors.map((f) => {
        const baseY = f.elevationM + (f.level - 1) * gap
        return (
          <group key={f.level}>
            <mesh position={[0, baseY - 0.1, 0]} receiveShadow>
              <boxGeometry args={[5.2, 0.2, 12.2]} />
              <meshStandardMaterial color="#9ca3af" transparent opacity={visibility.walls === 'hidden' ? 0.25 : 0.9} />
            </mesh>
            {f.rooms.map((r) => (
              <group key={r.id}>
                <mesh position={[r.x, baseY + 0.005, r.z]} rotation={[-Math.PI / 2, 0, 0]}>
                  <planeGeometry args={[r.w - 0.08, r.d - 0.08]} />
                  <meshStandardMaterial color={r.labelZh === '浴室' ? '#bae6fd' : r.labelZh === '樓梯' ? '#d6d3d1' : '#e7e5e4'} transparent opacity={0.55} />
                </mesh>
                {visibility.walls !== 'solid' && (
                  <Html position={[r.x, baseY + 0.05, r.z]} center distanceFactor={18} style={{ pointerEvents: 'none' }}>
                    <div className="whitespace-nowrap text-[9px] text-ink-300/80">{f.labelZh} {r.labelZh}</div>
                  </Html>
                )}
              </group>
            ))}
            {opacity > 0 && (
              <group>
                <mesh position={[-2.55, baseY + FLOOR_HEIGHT_M / 2, 0]}>
                  <boxGeometry args={[0.1, FLOOR_HEIGHT_M, 12.2]} />
                  <meshStandardMaterial color="#e7e5e4" transparent opacity={opacity} />
                </mesh>
                {!visibility.section && (
                  <mesh position={[2.55, baseY + FLOOR_HEIGHT_M / 2, 0]}>
                    <boxGeometry args={[0.1, FLOOR_HEIGHT_M, 12.2]} />
                    <meshStandardMaterial color="#e7e5e4" transparent opacity={opacity} />
                  </mesh>
                )}
                <mesh position={[0, baseY + FLOOR_HEIGHT_M / 2, -6.05]}>
                  <boxGeometry args={[5.2, FLOOR_HEIGHT_M, 0.1]} />
                  <meshStandardMaterial color="#f5f5f4" transparent opacity={opacity * (visibility.walls === 'solid' ? 0.9 : 1)} />
                </mesh>
                <mesh position={[0, baseY + FLOOR_HEIGHT_M / 2, 6.05]}>
                  <boxGeometry args={[5.2, FLOOR_HEIGHT_M, 0.1]} />
                  <meshStandardMaterial color="#e7e5e4" transparent opacity={opacity} />
                </mesh>
              </group>
            )}
          </group>
        )
      })}
      <mesh position={[0, layout.roofElevationM + n * gap - 0.1, 0]}>
        <boxGeometry args={[5.2, 0.2, 12.2]} />
        <meshStandardMaterial color="#78716c" transparent opacity={visibility.walls === 'hidden' ? 0.3 : 0.95} />
      </mesh>
      <mesh position={[0, -0.02, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[30, 30]} />
        <meshStandardMaterial color="#1e293b" />
      </mesh>
    </group>
  )
}

export default function TownhouseScene({ layout, visibility, status, selectedId, onSelect }: Props) {
  const gap = visibility.explodeGapM
  const n = layout.floorsCount
  const faulty = useMemo(() => new Set(status.faultyEquipmentIds), [status.faultyEquipmentIds])
  const dead = useMemo(() => new Set(status.deadEquipmentIds), [status.deadEquipmentIds])
  const ey = (y: number) => explodeY(y, gap, n)

  const visibleSegments = layout.segments.filter((s) => visibility.systems.includes(s.system))
  const visibleEquipment = layout.equipment.filter((eq) =>
    visibility.showEquipment && (visibility.emphasizeEquipment || visibility.systems.length === 0 || visibility.highlightFaults || equipmentInSystems(eq, visibility.systems)),
  )
  const panel = layout.equipment.find((e) => e.id === 'eq_panel')!
  const tank = layout.equipment.find((e) => e.id === 'eq_roof_tank')!

  return (
    <Canvas camera={{ position: [16, layout.roofElevationM + 6, 16], fov: 45 }} onPointerMissed={() => onSelect(null)} dpr={[1, 1.5]}>
      <color attach="background" args={['#0b1120']} />
      <ambientLight intensity={0.7} />
      <directionalLight position={[10, 25, 8]} intensity={1.1} />
      <HouseShell layout={layout} visibility={visibility} />

      {visibleSegments.map((s) => {
        const st = status.segmentStatus[s.id] ?? 'ok'
        const color = st === 'ok' ? SYSTEM_COLORS[s.system] : visibility.highlightFaults || st === 'dead' ? STATUS_COLORS[st] : SYSTEM_COLORS[s.system]
        return (
          <Line
            key={s.id}
            points={s.points.map(([x, y, z]) => [x, ey(y), z] as [number, number, number])}
            color={color}
            lineWidth={visibility.highlightFaults && st !== 'ok' ? 5 : s.system === 'drain' ? 4 : 2.5}
            dashed={st === 'leak' || st === 'odor'}
            dashSize={0.25}
            gapSize={0.15}
          />
        )
      })}

      {visibility.showConnections && visibleEquipment.map((eq) => {
        const hub = eq.system === 'electrical' ? panel : eq.system === 'cold' || eq.system === 'mixed' ? tank : null
        if (!hub || hub.id === eq.id) return null
        return (
          <Line
            key={`c_${eq.id}`}
            points={[[hub.position[0], ey(hub.position[1]), hub.position[2]], [eq.position[0], ey(eq.position[1]), eq.position[2]]]}
            color={eq.system === 'electrical' ? '#fde68a' : '#93c5fd'}
            lineWidth={1}
            dashed
            dashSize={0.2}
            gapSize={0.2}
            transparent
            opacity={0.6}
          />
        )
      })}

      {visibleEquipment.map((eq) => (
        <EquipmentMarker
          key={eq.id}
          eq={eq}
          y={ey(eq.position[1])}
          color={eq.system === 'mixed' ? '#38bdf8' : SYSTEM_COLORS[eq.system]}
          faulty={faulty.has(eq.id)}
          dead={dead.has(eq.id)}
          selected={selectedId === eq.id}
          emphasize={visibility.emphasizeEquipment}
          onSelect={onSelect}
        />
      ))}

      <OrbitControls target={[0, layout.roofElevationM / 2 + (gap * n) / 2, 0]} maxPolarAngle={Math.PI * 0.49} />
    </Canvas>
  )
}
