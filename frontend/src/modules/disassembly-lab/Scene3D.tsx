import { Html, OrbitControls } from '@react-three/drei'
import { Canvas, useFrame } from '@react-three/fiber'
import { useEffect, useMemo, useRef, useState } from 'react'
import * as THREE from 'three'
import type { AssemblyState, DeviceDefinition, PartDefinition, QualityPreset } from './types'

export interface Scene3DProps {
  device: DeviceDefinition
  state: AssemblyState
  selectedId: string | null
  guidedPartId?: string | null
  relatedPartIds?: string[]
  isolatedId: string | null
  shellTransparent: boolean
  hideShell: boolean
  sectionCut?: number | null
  focusVersion?: number
  powerOn: boolean
  flashlightOn: boolean
  quality: QualityPreset
  onSelectPart: (partId: string | null) => void
  onDoubleClickPart: (partId: string) => void
}

function makePcbTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas')
  c.width = 256
  c.height = 256
  const ctx = c.getContext('2d')!
  ctx.fillStyle = '#064e3b'
  ctx.fillRect(0, 0, 256, 256)
  ctx.strokeStyle = '#10b981'
  ctx.lineWidth = 1.5
  for (let i = 12; i < 250; i += 14) {
    ctx.beginPath()
    ctx.moveTo(8, i)
    ctx.lineTo(60 + (i % 50), i)
    ctx.lineTo(90 + (i % 50), i + 12)
    ctx.lineTo(246, i + 12)
    ctx.stroke()
  }
  ctx.fillStyle = '#eab308'
  for (let x = 20; x < 240; x += 28) {
    for (let y = 20; y < 240; y += 28) {
      ctx.beginPath()
      ctx.arc(x, y, 2.2, 0, Math.PI * 2)
      ctx.fill()
    }
  }
  const tex = new THREE.CanvasTexture(c)
  tex.needsUpdate = true
  return tex
}

function SpinningFanBlades({ radius, color, spinning }: { radius: number; color: string; spinning: boolean }) {
  const ref = useRef<THREE.Group>(null)
  useFrame((_, delta) => {
    if (spinning && ref.current) ref.current.rotation.z -= delta * 9
  })
  return (
    <group ref={ref}>
      <mesh rotation={[Math.PI / 2, 0, 0]}>
        <cylinderGeometry args={[radius * 0.25, radius * 0.25, 0.08, 12]} />
        <meshStandardMaterial color="#334155" metalness={0.5} roughness={0.4} />
      </mesh>
      {[0, 1, 2, 3, 4, 5, 6].map((i) => (
        <mesh key={i} rotation={[0.25, 0, (i * Math.PI * 2) / 7]} position={[Math.cos((i * Math.PI * 2) / 7) * radius * 0.52, Math.sin((i * Math.PI * 2) / 7) * radius * 0.52, 0]}>
          <boxGeometry args={[radius * 0.72, radius * 0.22, 0.025]} />
          <meshStandardMaterial color={color} roughness={0.45} />
        </mesh>
      ))}
    </group>
  )
}

function CableMesh({ points, color, emissive, opacity }: { points: [number, number, number][]; color: string; emissive: string; opacity: number }) {
  const geo = useMemo(() => {
    const curve = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(p[0], p[1], p[2])))
    return new THREE.TubeGeometry(curve, 24, 0.042, 8, false)
  }, [points])

  useEffect(() => () => geo.dispose(), [geo])

  const start = points[0]
  const end = points[points.length - 1]
  return (
    <group>
      <mesh geometry={geo}>
        <meshStandardMaterial color={color} emissive={emissive} emissiveIntensity={emissive === '#000000' ? 0 : 0.4} roughness={0.6} transparent={opacity < 1} opacity={opacity} />
      </mesh>
      <mesh position={start}><boxGeometry args={[0.14, 0.14, 0.14]} /><meshStandardMaterial color="#111827" /></mesh>
      <mesh position={end}><boxGeometry args={[0.14, 0.14, 0.14]} /><meshStandardMaterial color="#111827" /></mesh>
    </group>
  )
}

function PartMesh({
  part,
  installed,
  unlocked,
  faulty,
  selected,
  guided,
  related,
  hovered,
  exploded,
  shellTransparent,
  clippingPlanes,
  powerOn,
  pcbTex,
  onHover,
  onSelect,
  onDoubleClick,
}: {
  part: PartDefinition
  installed: boolean
  unlocked: boolean
  faulty: boolean
  selected: boolean
  guided: boolean
  related: boolean
  hovered: boolean
  exploded: number
  shellTransparent: boolean
  clippingPlanes: THREE.Plane[]
  powerOn: boolean
  pcbTex: THREE.CanvasTexture
  onHover: (id: string | null) => void
  onSelect: (id: string) => void
  onDoubleClick: (id: string) => void
}) {
  const [sx, sy, sz] = part.size
  const pos: [number, number, number] = [
    part.position[0] + part.explodeOffset[0] * exploded,
    part.position[1] + part.explodeOffset[1] * exploded,
    part.position[2] + part.explodeOffset[2] * exploded,
  ]
  const rot: [number, number, number] = part.rotation ?? [0, 0, 0]
  const latchRot: [number, number, number] = part.isLatch && unlocked ? [rot[0] + 0.55, rot[1], rot[2]] : rot

  const emissive = selected ? '#0284c7' : guided ? '#f59e0b' : related ? '#10b981' : hovered ? '#38bdf8' : faulty ? '#991b1b' : '#000000'
  const emInt = selected ? 0.5 : guided ? 0.42 : related ? 0.28 : hovered ? 0.16 : faulty ? 0.35 : 0
  const isGlass = part.shape === 'side_panel_vented' || (part.isShell && shellTransparent)
  const opacity = !installed ? 0.12 : isGlass ? (part.shape === 'side_panel_vented' ? 0.28 : 0.22) : 1

  // Cables use world-space points offset only by explodeOffset
  if (part.shape === 'cable_tube' && part.cablePoints && part.cablePoints.length >= 2) {
    if (!installed) return null
    const pts = part.cablePoints.map(
      (p) => [p[0] + part.explodeOffset[0] * exploded * 0.5, p[1] + part.explodeOffset[1] * exploded * 0.5, p[2] + part.explodeOffset[2] * exploded * 0.5] as [number, number, number],
    )
    return (
      <group
        onPointerOver={(e) => { e.stopPropagation(); onHover(part.id) }}
        onPointerOut={() => onHover(null)}
        onClick={(e) => { e.stopPropagation(); onSelect(part.id) }}
        onDoubleClick={(e) => { e.stopPropagation(); onDoubleClick(part.id) }}
      >
        <CableMesh points={pts} color={part.color} emissive={emissive} opacity={opacity} />
        {selected && <Html position={pts[Math.floor(pts.length / 2)]} center><div className="pointer-events-none select-none max-w-[180px] truncate rounded bg-slate-950/85 px-1.5 py-0.5 text-[10px] leading-tight text-sky-300 border border-sky-500/40">{part.nameZh}</div></Html>}
      </group>
    )
  }

  if (!installed) return null

  const mat = {
    color: part.color,
    emissive,
    emissiveIntensity: emInt,
    transparent: opacity < 1,
    opacity,
    clippingPlanes,
    roughness: part.kind === 'fastener' || part.kind === 'cooling' ? 0.3 : 0.58,
    metalness: part.kind === 'fastener' || part.kind === 'cooling' ? 0.72 : 0.2,
  }

  return (
    <group
      position={pos}
      rotation={latchRot}
      onPointerOver={(e) => { e.stopPropagation(); onHover(part.id) }}
      onPointerOut={() => onHover(null)}
      onClick={(e) => { e.stopPropagation(); onSelect(part.id) }}
      onDoubleClick={(e) => { e.stopPropagation(); onDoubleClick(part.id) }}
    >
      {part.shape === 'pc_chassis' && (
        <group>
          {/* Open-left hollow chassis walls: top, bottom, rear, motherboard tray */}
          <mesh position={[0, sy / 2 - 0.04, 0]}><boxGeometry args={[sx, 0.08, sz]} /><meshStandardMaterial {...mat} /></mesh>
          <mesh position={[0, -sy / 2 + 0.04, 0]}><boxGeometry args={[sx, 0.08, sz]} /><meshStandardMaterial {...mat} /></mesh>
          <mesh position={[-sx / 2 + 0.04, 0, 0]}><boxGeometry args={[0.08, sy, sz]} /><meshStandardMaterial {...mat} /></mesh>
          <mesh position={[0, 0, -sz / 2 + 0.22]}><boxGeometry args={[sx - 0.1, sy - 0.12, 0.05]} /><meshStandardMaterial color="#0f172a" roughness={0.7} /></mesh>
          {/* PSU shroud divider */}
          <mesh position={[-0.45, -sy / 2 + 0.78, 0]}><boxGeometry args={[sx * 0.65, 0.05, sz - 0.12]} /><meshStandardMaterial color="#111827" /></mesh>
        </group>
      )}

      {part.shape === 'side_panel_vented' && (
        <group>
          <mesh><boxGeometry args={[sx, sy, sz]} /><meshStandardMaterial {...mat} /></mesh>
          <mesh position={[0, sy / 2 - 0.06, 0]}><boxGeometry args={[sx, 0.12, sz + 0.01]} /><meshStandardMaterial color={part.accentColor ?? '#0f172a'} /></mesh>
          <mesh position={[0, -sy / 2 + 0.06, 0]}><boxGeometry args={[sx, 0.12, sz + 0.01]} /><meshStandardMaterial color={part.accentColor ?? '#0f172a'} /></mesh>
          <mesh position={[-sx / 2 + 0.06, 0, 0]}><boxGeometry args={[0.12, sy, sz + 0.01]} /><meshStandardMaterial color={part.accentColor ?? '#0f172a'} /></mesh>
          <mesh position={[sx / 2 - 0.06, 0, 0]}><boxGeometry args={[0.12, sy, sz + 0.01]} /><meshStandardMaterial color={part.accentColor ?? '#0f172a'} /></mesh>
        </group>
      )}

      {part.shape === 'front_bezel' && (
        <group>
          <mesh><boxGeometry args={[sx, sy, sz]} /><meshStandardMaterial {...mat} /></mesh>
          <mesh position={[sx / 2 + 0.01, sy * 0.36, 0]}><boxGeometry args={[0.02, 0.25, sz * 0.7]} /><meshStandardMaterial color={part.accentColor ?? '#06b6d4'} emissive={part.accentColor ?? '#06b6d4'} emissiveIntensity={powerOn ? 0.9 : 0.2} /></mesh>
          {[-0.7, -0.35, 0, 0.35].map((y) => (
            <mesh key={y} position={[sx / 2 + 0.005, y, 0]}><boxGeometry args={[0.015, 0.18, sz * 0.78]} /><meshStandardMaterial color="#1e293b" /></mesh>
          ))}
        </group>
      )}

      {part.shape === 'screw_phillips' && (
        <group>
          <mesh><cylinderGeometry args={[sx * 0.55, sx * 0.55, sy * 0.45, 14]} /><meshStandardMaterial {...mat} /></mesh>
          <mesh position={[0, -sy * 0.45, 0]}><cylinderGeometry args={[sx * 0.24, sx * 0.24, sy * 0.7, 10]} /><meshStandardMaterial color="#94a3b8" metalness={0.8} roughness={0.2} /></mesh>
          {/* Phillips cross slots */}
          <mesh position={[0, sy * 0.24, 0]}><boxGeometry args={[sx * 0.75, 0.02, sx * 0.16]} /><meshStandardMaterial color="#0f172a" /></mesh>
          <mesh position={[0, sy * 0.24, 0]}><boxGeometry args={[sx * 0.16, 0.02, sx * 0.75]} /><meshStandardMaterial color="#0f172a" /></mesh>
        </group>
      )}

      {part.shape === 'motherboard_pcb' && (
        <mesh>
          <boxGeometry args={[sx, sy, sz]} />
          <meshStandardMaterial map={pcbTex} emissive={emissive} emissiveIntensity={emInt} roughness={0.5} metalness={0.15} />
        </mesh>
      )}

      {part.shape === 'cpu_chip' && (
        <group>
          <mesh><boxGeometry args={[sx, sy, sz * 0.5]} /><meshStandardMaterial color="#047857" roughness={0.5} /></mesh>
          <mesh position={[0, 0, sz * 0.35]}><boxGeometry args={[sx * 0.82, sy * 0.82, sz * 0.55]} /><meshStandardMaterial {...mat} metalness={0.85} roughness={0.2} /></mesh>
          {/* Gold corner alignment mark */}
          <mesh position={[-sx * 0.38, -sy * 0.38, sz * 0.5]}><boxGeometry args={[0.06, 0.06, 0.03]} /><meshStandardMaterial color="#facc15" metalness={0.9} /></mesh>
        </group>
      )}

      {part.shape === 'cpu_socket' && (
        <group>
          <mesh><boxGeometry args={[sx, sy, sz]} /><meshStandardMaterial {...mat} /></mesh>
          <mesh position={[0, 0, sz * 0.4]}><boxGeometry args={[sx * 0.76, sy * 0.76, 0.02]} /><meshStandardMaterial color="#eab308" metalness={0.8} roughness={0.3} /></mesh>
        </group>
      )}

      {part.shape === 'heatsink_fins' && (
        <group>
          {/* Copper base plate */}
          <mesh position={[0, 0, -sz / 2 + 0.04]}><boxGeometry args={[sx * 0.72, sy * 0.72, 0.08]} /><meshStandardMaterial color="#d97706" metalness={0.85} roughness={0.25} /></mesh>
          {/* 9 Aluminum parallel cooling fins */}
          {Array.from({ length: 9 }).map((_, i) => (
            <mesh key={i} position={[0, -sy / 2 + 0.04 + (i * (sy - 0.08)) / 8, 0.02]}>
              <boxGeometry args={[sx, 0.025, sz * 0.86]} />
              <meshStandardMaterial {...mat} metalness={0.8} roughness={0.28} />
            </mesh>
          ))}
          {/* 2 Heatpipes */}
          {[-sx * 0.22, sx * 0.22].map((x) => (
            <mesh key={x} position={[x, 0, 0]} rotation={[Math.PI / 2, 0, 0]}>
              <cylinderGeometry args={[0.035, 0.035, sz * 0.95, 10]} />
              <meshStandardMaterial color="#b45309" metalness={0.9} roughness={0.2} />
            </mesh>
          ))}
        </group>
      )}

      {part.shape === 'axial_fan' && (
        <group>
          <mesh><boxGeometry args={[sx, sy, sz]} /><meshStandardMaterial {...mat} transparent opacity={0.55} /></mesh>
          <SpinningFanBlades radius={Math.min(sx, sy) * 0.44} color={part.accentColor ?? '#38bdf8'} spinning={powerOn && !faulty} />
        </group>
      )}

      {part.shape === 'ram_stick' && (
        <group>
          <mesh><boxGeometry args={[sx, sy, sz]} /><meshStandardMaterial {...mat} /></mesh>
          {/* Gold finger edge */}
          <mesh position={[0, 0, -sz / 2 - 0.015]}><boxGeometry args={[sx * 0.65, sy * 0.92, 0.03]} /><meshStandardMaterial color="#eab308" metalness={0.9} roughness={0.2} /></mesh>
          {/* Top LED accent bar */}
          <mesh position={[0, 0, sz / 2 + 0.01]}><boxGeometry args={[sx * 0.7, sy * 0.94, 0.025]} /><meshStandardMaterial color="#38bdf8" emissive="#38bdf8" emissiveIntensity={powerOn && !faulty ? 0.8 : 0.15} /></mesh>
        </group>
      )}

      {part.shape === 'ram_latch' && (
        <mesh><boxGeometry args={[sx, sy, sz]} /><meshStandardMaterial {...mat} /></mesh>
      )}

      {part.shape === 'ram_slot' && (
        <mesh><boxGeometry args={[sx, sy, sz]} /><meshStandardMaterial {...mat} /></mesh>
      )}

      {part.shape === 'gpu_card' && (
        <group>
          {/* Shroud & PCB */}
          <mesh><boxGeometry args={[sx, sy, sz]} /><meshStandardMaterial {...mat} /></mesh>
          {/* Top backplate accent */}
          <mesh position={[0, sy / 2 + 0.01, 0]}><boxGeometry args={[sx * 0.96, 0.02, sz * 0.94]} /><meshStandardMaterial color="#334155" metalness={0.7} roughness={0.3} /></mesh>
          {/* Glowing side logo strip */}
          <mesh position={[0.1, 0, sz / 2 + 0.01]}><boxGeometry args={[sx * 0.45, 0.06, 0.02]} /><meshStandardMaterial color={part.accentColor ?? '#22d3ee'} emissive={part.accentColor ?? '#22d3ee'} emissiveIntensity={powerOn && !faulty ? 0.9 : 0.2} /></mesh>
          {/* Dual bottom cooling fans */}
          {[-sx * 0.24, sx * 0.22].map((fx) => (
            <group key={fx} position={[fx, -sy / 2 - 0.01, 0]} rotation={[Math.PI / 2, 0, 0]}>
              <SpinningFanBlades radius={sz * 0.38} color="#475569" spinning={powerOn && !faulty} />
            </group>
          ))}
        </group>
      )}

      {part.shape === 'pcie_slot' && (
        <mesh><boxGeometry args={[sx, sy, sz]} /><meshStandardMaterial {...mat} metalness={0.75} roughness={0.25} /></mesh>
      )}

      {part.shape === 'psu_unit' && (
        <group>
          <mesh><boxGeometry args={[sx, sy, sz]} /><meshStandardMaterial {...mat} /></mesh>
          <mesh position={[0, 0, sz / 2 + 0.01]}><boxGeometry args={[sx * 0.6, sy * 0.45, 0.02]} /><meshStandardMaterial color={part.accentColor ?? '#f59e0b'} /></mesh>
          <mesh position={[-sx / 2 - 0.01, 0, 0]}><boxGeometry args={[0.02, sy * 0.55, sz * 0.45]} /><meshStandardMaterial color="#0f172a" /></mesh>
        </group>
      )}

      {part.shape === 'storage_drive' && (
        <group>
          <mesh><boxGeometry args={[sx, sy, sz]} /><meshStandardMaterial {...mat} /></mesh>
          <mesh position={[0, 0, sz / 2 + 0.008]}><boxGeometry args={[sx * 0.72, sy * 0.62, 0.012]} /><meshStandardMaterial color={part.accentColor ?? '#0f172a'} /></mesh>
        </group>
      )}

      {part.shape === 'm2_ssd' && (
        <group>
          <mesh><boxGeometry args={[sx, sy, sz]} /><meshStandardMaterial {...mat} /></mesh>
          {[-0.2, 0.05, 0.25].map((x) => (
            <mesh key={x} position={[x, 0, sz / 2 + 0.01]}><boxGeometry args={[0.16, sy * 0.72, 0.02]} /><meshStandardMaterial color="#1e293b" /></mesh>
          ))}
        </group>
      )}

      {part.shape === 'coin_battery' && (
        <mesh><cylinderGeometry args={[sx / 2, sx / 2, sy, 20]} /><meshStandardMaterial {...mat} metalness={0.92} roughness={0.18} /></mesh>
      )}

      {part.shape === 'chipset_block' && (
        <group>
          <mesh><boxGeometry args={[sx, sy, sz]} /><meshStandardMaterial {...mat} metalness={0.6} roughness={0.35} /></mesh>
          <mesh position={[0, 0, sz / 2 + 0.01]}><boxGeometry args={[sx * 0.6, sy * 0.2, 0.02]} /><meshStandardMaterial color={part.accentColor ?? '#38bdf8'} /></mesh>
        </group>
      )}

      {(part.shape === 'vrm_array' || part.shape === 'inductor_row' || part.shape === 'mosfet_row') && (
        <group>
          {Array.from({ length: 6 }).map((_, i) => (
            <mesh key={i} position={[-sx / 2 + (sx / 6) * (i + 0.5), 0, 0]}>
              <boxGeometry args={[sx / 7.5, sy, sz]} />
              <meshStandardMaterial {...mat} metalness={0.5} roughness={0.35} />
            </mesh>
          ))}
        </group>
      )}

      {part.shape === 'capacitor_bank' && (
        <group>
          {Array.from({ length: 5 }).map((_, i) => (
            <mesh key={i} position={[0, -sy / 2 + (sy / 5) * (i + 0.5), 0]} rotation={[Math.PI / 2, 0, 0]}>
              <cylinderGeometry args={[sx * 0.36, sx * 0.36, sz, 12]} />
              <meshStandardMaterial {...mat} metalness={0.75} roughness={0.25} />
            </mesh>
          ))}
        </group>
      )}

      {part.shape === 'fan_base' && (
        <group>
          <mesh><cylinderGeometry args={[sx * 0.48, sx * 0.52, sy, 24]} /><meshStandardMaterial {...mat} /></mesh>
          <mesh position={[0, 0.85, -0.18]}><cylinderGeometry args={[0.14, 0.16, 1.65, 16]} /><meshStandardMaterial color="#334155" /></mesh>
        </group>
      )}

      {part.shape === 'fan_grille' && (
        <group>
          <mesh><torusGeometry args={[sx * 0.47, 0.035, 10, 32]} /><meshStandardMaterial {...mat} /></mesh>
          <mesh><torusGeometry args={[sx * 0.28, 0.02, 8, 24]} /><meshStandardMaterial {...mat} /></mesh>
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <mesh key={i} rotation={[0, 0, (i * Math.PI) / 6]}>
              <boxGeometry args={[sx * 0.94, 0.025, 0.025]} />
              <meshStandardMaterial {...mat} />
            </mesh>
          ))}
        </group>
      )}

      {part.shape === 'fan_blades' && (
        <SpinningFanBlades radius={sx * 0.48} color={part.color} spinning={powerOn && !faulty} />
      )}

      {part.shape === 'motor_stator' && (
        <group rotation={[Math.PI / 2, 0, 0]}>
          <mesh><cylinderGeometry args={[sx * 0.48, sx * 0.48, sz, 20]} /><meshStandardMaterial {...mat} metalness={0.6} roughness={0.35} /></mesh>
          <mesh><torusGeometry args={[sx * 0.36, 0.09, 10, 20]} /><meshStandardMaterial color="#d97706" metalness={0.7} roughness={0.3} /></mesh>
        </group>
      )}

      {part.shape === 'motor_rotor' && (
        <group rotation={[Math.PI / 2, 0, 0]}>
          <mesh><cylinderGeometry args={[sx * 0.38, sx * 0.38, sz * 0.38, 16]} /><meshStandardMaterial {...mat} metalness={0.8} roughness={0.25} /></mesh>
          <mesh><cylinderGeometry args={[0.06, 0.06, sz, 12]} /><meshStandardMaterial color="#e2e8f0" metalness={0.9} roughness={0.18} /></mesh>
        </group>
      )}

      {part.shape === 'speaker_enclosure' && (
        <group>
          <mesh position={[0, sy / 2 - 0.06, 0]}><boxGeometry args={[sx, 0.12, sz]} /><meshStandardMaterial {...mat} /></mesh>
          <mesh position={[0, -sy / 2 + 0.06, 0]}><boxGeometry args={[sx, 0.12, sz]} /><meshStandardMaterial {...mat} /></mesh>
          <mesh position={[-sx / 2 + 0.06, 0, 0]}><boxGeometry args={[0.12, sy, sz]} /><meshStandardMaterial {...mat} /></mesh>
          <mesh position={[sx / 2 - 0.06, 0, 0]}><boxGeometry args={[0.12, sy, sz]} /><meshStandardMaterial {...mat} /></mesh>
          <mesh position={[0, 0, -sz / 2 + 0.06]}><boxGeometry args={[sx, sy, 0.12]} /><meshStandardMaterial {...mat} /></mesh>
        </group>
      )}

      {part.shape === 'speaker_cone' && (
        <group rotation={[Math.PI / 2, 0, 0]}>
          <mesh><cylinderGeometry args={[sx * 0.48, sx * 0.18, sz, 24, 1, true]} /><meshStandardMaterial {...mat} side={THREE.DoubleSide} /></mesh>
          <mesh position={[0, -sz * 0.2, 0]}><sphereGeometry args={[sx * 0.16, 16, 12]} /><meshStandardMaterial color={part.accentColor ?? '#f59e0b'} /></mesh>
          <mesh position={[0, sz * 0.48, 0]} rotation={[Math.PI / 2, 0, 0]}><torusGeometry args={[sx * 0.48, 0.04, 10, 24]} /><meshStandardMaterial color="#334155" /></mesh>
        </group>
      )}

      {part.shape === 'speaker_magnet' && (
        <mesh rotation={[Math.PI / 2, 0, 0]}><cylinderGeometry args={[sx * 0.46, sx * 0.46, sz, 20]} /><meshStandardMaterial {...mat} metalness={0.7} roughness={0.35} /></mesh>
      )}

      {part.shape === 'train_shell' && (
        <group>
          <mesh position={[-0.75, 0.2, 0]}><boxGeometry args={[1.2, sy, sz]} /><meshStandardMaterial {...mat} /></mesh>
          <mesh position={[0.45, -0.05, 0]} rotation={[0, 0, Math.PI / 2]}><cylinderGeometry args={[sz * 0.45, sz * 0.45, 1.5, 18]} /><meshStandardMaterial {...mat} /></mesh>
          <mesh position={[0.9, 0.45, 0]}><cylinderGeometry args={[0.16, 0.12, 0.42, 14]} /><meshStandardMaterial color="#111827" /></mesh>
        </group>
      )}

      {part.shape === 'gear_assembly' && (
        <group>
          <mesh rotation={[Math.PI / 2, 0, 0]}><cylinderGeometry args={[0.26, 0.26, 0.14, 12]} /><meshStandardMaterial {...mat} /></mesh>
          <mesh position={[-0.22, 0.14, 0.06]} rotation={[Math.PI / 2, 0, 0]}><cylinderGeometry args={[0.14, 0.14, 0.14, 10]} /><meshStandardMaterial color="#f59e0b" /></mesh>
          <mesh position={[0.22, -0.14, -0.06]} rotation={[Math.PI / 2, 0, 0]}><cylinderGeometry args={[0.18, 0.18, 0.14, 12]} /><meshStandardMaterial color="#eab308" /></mesh>
        </group>
      )}

      {part.shape === 'wheel_axle' && (
        <group rotation={[Math.PI / 2, 0, 0]}>
          <mesh><cylinderGeometry args={[0.05, 0.05, sz, 10]} /><meshStandardMaterial color="#cbd5e1" metalness={0.85} /></mesh>
          <mesh position={[0, sz / 2 - 0.08, 0]}><cylinderGeometry args={[sx * 0.48, sx * 0.48, 0.14, 20]} /><meshStandardMaterial {...mat} /></mesh>
          <mesh position={[0, -sz / 2 + 0.08, 0]}><cylinderGeometry args={[sx * 0.48, sx * 0.48, 0.14, 20]} /><meshStandardMaterial {...mat} /></mesh>
        </group>
      )}

      {part.shape === 'heating_coil' && (
        <group>
          <mesh rotation={[Math.PI / 2, 0, 0]}>
            <torusGeometry args={[Math.min(sx, sy) * 0.4, 0.055, 10, 26]} />
            <meshStandardMaterial color={powerOn && !faulty ? '#fb923c' : part.color} emissive={powerOn && !faulty ? '#ea580c' : emissive} emissiveIntensity={powerOn && !faulty ? 0.95 : emInt} metalness={0.65} roughness={0.3} />
          </mesh>
          <mesh rotation={[Math.PI / 2, 0, 0]}>
            <torusGeometry args={[Math.min(sx, sy) * 0.24, 0.045, 10, 22]} />
            <meshStandardMaterial color={powerOn && !faulty ? '#f97316' : (part.accentColor ?? '#94a3b8')} emissive={powerOn && !faulty ? '#ea580c' : emissive} emissiveIntensity={powerOn && !faulty ? 0.8 : emInt} metalness={0.7} roughness={0.3} />
          </mesh>
        </group>
      )}

      {part.shape === 'compressor_dome' && (
        <group>
          <mesh><cylinderGeometry args={[sx * 0.44, sx * 0.48, sy * 0.72, 20]} /><meshStandardMaterial {...mat} metalness={0.7} roughness={0.3} /></mesh>
          <mesh position={[0, sy * 0.36, 0]}><sphereGeometry args={[sx * 0.44, 18, 12]} /><meshStandardMaterial {...mat} metalness={0.7} roughness={0.3} /></mesh>
          <mesh position={[sx * 0.38, sy * 0.18, 0]} rotation={[0, 0, Math.PI / 2]}><cylinderGeometry args={[0.045, 0.045, 0.35, 10]} /><meshStandardMaterial color="#d97706" metalness={0.85} roughness={0.25} /></mesh>
          <mesh position={[-sx * 0.38, sy * 0.05, 0]} rotation={[0, 0, Math.PI / 2]}><cylinderGeometry args={[0.035, 0.035, 0.32, 10]} /><meshStandardMaterial color="#b45309" metalness={0.85} roughness={0.25} /></mesh>
        </group>
      )}

      {part.shape === 'serpentine_coil' && (
        <group>
          {Array.from({ length: 7 }).map((_, i) => (
            <mesh key={i} position={[0, -sy / 2 + 0.08 + (i * (sy - 0.16)) / 6, 0]} rotation={[0, 0, Math.PI / 2]}>
              <cylinderGeometry args={[0.038, 0.038, sx * 0.92, 10]} />
              <meshStandardMaterial {...mat} metalness={0.8} roughness={0.25} />
            </mesh>
          ))}
          {[-sx * 0.44, sx * 0.44].map((x) => (
            <mesh key={x} position={[x, 0, 0]}>
              <boxGeometry args={[0.06, sy * 0.95, sz * 0.7]} />
              <meshStandardMaterial color={part.accentColor ?? '#64748b'} metalness={0.6} roughness={0.4} />
            </mesh>
          ))}
        </group>
      )}

      {part.shape === 'drum_cylinder' && (
        <group>
          <mesh><cylinderGeometry args={[sx * 0.48, sx * 0.48, sy, 24, 1, true]} /><meshStandardMaterial {...mat} metalness={0.82} roughness={0.22} side={THREE.DoubleSide} /></mesh>
          <mesh position={[0, -sy / 2 + 0.04, 0]}><cylinderGeometry args={[sx * 0.48, sx * 0.48, 0.06, 24]} /><meshStandardMaterial {...mat} metalness={0.8} roughness={0.25} /></mesh>
          <mesh position={[0, sy / 2 - 0.02, 0]} rotation={[Math.PI / 2, 0, 0]}><torusGeometry args={[sx * 0.48, 0.045, 10, 24]} /><meshStandardMaterial color={part.accentColor ?? '#38bdf8'} /></mesh>
        </group>
      )}

      {part.shape === 'belt_pulley' && (
        <group>
          <mesh position={[-sx * 0.28, 0, 0]} rotation={[Math.PI / 2, 0, 0]}><cylinderGeometry args={[sy * 0.46, sy * 0.46, sz, 20]} /><meshStandardMaterial color="#cbd5e1" metalness={0.8} roughness={0.25} /></mesh>
          <mesh position={[sx * 0.34, 0, 0]} rotation={[Math.PI / 2, 0, 0]}><cylinderGeometry args={[sy * 0.24, sy * 0.24, sz, 16]} /><meshStandardMaterial color="#94a3b8" metalness={0.8} roughness={0.25} /></mesh>
          <mesh position={[0, sy * 0.34, 0]} rotation={[0, 0, -0.18]}><boxGeometry args={[sx * 0.72, 0.06, sz * 0.7]} /><meshStandardMaterial {...mat} roughness={0.85} /></mesh>
          <mesh position={[0, -sy * 0.34, 0]} rotation={[0, 0, 0.18]}><boxGeometry args={[sx * 0.72, 0.06, sz * 0.7]} /><meshStandardMaterial {...mat} roughness={0.85} /></mesh>
        </group>
      )}

      {part.shape === 'transformer_core' && (
        <group>
          <mesh position={[-sx * 0.38, 0, 0]}><boxGeometry args={[sx * 0.22, sy, sz]} /><meshStandardMaterial {...mat} metalness={0.78} roughness={0.32} /></mesh>
          <mesh position={[sx * 0.38, 0, 0]}><boxGeometry args={[sx * 0.22, sy, sz]} /><meshStandardMaterial {...mat} metalness={0.78} roughness={0.32} /></mesh>
          <mesh position={[0, sy * 0.38, 0]}><boxGeometry args={[sx, sy * 0.22, sz]} /><meshStandardMaterial {...mat} metalness={0.78} roughness={0.32} /></mesh>
          <mesh position={[0, -sy * 0.38, 0]}><boxGeometry args={[sx, sy * 0.22, sz]} /><meshStandardMaterial {...mat} metalness={0.78} roughness={0.32} /></mesh>
          <mesh><boxGeometry args={[sx * 0.26, sy * 0.72, sz * 0.92]} /><meshStandardMaterial {...mat} metalness={0.78} roughness={0.32} /></mesh>
        </group>
      )}

      {part.shape === 'copper_winding' && (
        <group>
          <mesh><cylinderGeometry args={[sx * 0.48, sx * 0.48, sy, 20]} /><meshStandardMaterial {...mat} metalness={0.86} roughness={0.24} /></mesh>
          {[-sy * 0.48, sy * 0.48].map((y) => (
            <mesh key={y} position={[0, y, 0]}><cylinderGeometry args={[sx * 0.54, sx * 0.54, 0.05, 20]} /><meshStandardMaterial color={part.accentColor ?? '#1e293b'} /></mesh>
          ))}
        </group>
      )}

      {part.shape === 'impeller_wheel' && (
        <group>
          <mesh rotation={[Math.PI / 2, 0, 0]}><cylinderGeometry args={[sx * 0.48, sx * 0.48, sz * 0.35, 20]} /><meshStandardMaterial {...mat} metalness={0.65} roughness={0.3} /></mesh>
          <SpinningFanBlades radius={Math.min(sx, sy) * 0.46} color={part.accentColor ?? '#38bdf8'} spinning={powerOn && !faulty} />
        </group>
      )}

      {part.shape === 'filter_cartridge' && (
        <group>
          <mesh><cylinderGeometry args={[sx * 0.46, sx * 0.46, sy, 18]} /><meshStandardMaterial {...mat} roughness={0.85} /></mesh>
          {[-sy * 0.48, sy * 0.48].map((y) => (
            <mesh key={y} position={[0, y, 0]}><cylinderGeometry args={[sx * 0.5, sx * 0.5, 0.07, 18]} /><meshStandardMaterial color={part.accentColor ?? '#0f172a'} /></mesh>
          ))}
        </group>
      )}

      {part.shape === 'magnetron_unit' && (
        <group>
          <mesh><boxGeometry args={[sx * 0.72, sy * 0.75, sz * 0.75]} /><meshStandardMaterial {...mat} metalness={0.78} roughness={0.28} /></mesh>
          <mesh position={[0, sy * 0.52, 0]}><cylinderGeometry args={[sx * 0.16, sx * 0.2, sy * 0.35, 14]} /><meshStandardMaterial color="#f8fafc" roughness={0.3} /></mesh>
          <mesh position={[0, sy * 0.72, 0]}><cylinderGeometry args={[sx * 0.12, sx * 0.12, 0.12, 14]} /><meshStandardMaterial color="#d97706" metalness={0.9} /></mesh>
        </group>
      )}

      {part.shape === 'hv_capacitor' && (
        <group>
          <mesh><cylinderGeometry args={[sx * 0.45, sx * 0.45, sy * 0.88, 18]} /><meshStandardMaterial {...mat} metalness={0.82} roughness={0.22} /></mesh>
          <mesh position={[0, sy * 0.18, 0]}><cylinderGeometry args={[sx * 0.47, sx * 0.47, sy * 0.16, 18]} /><meshStandardMaterial color={part.accentColor ?? '#f59e0b'} /></mesh>
          {[-sx * 0.16, sx * 0.16].map((x) => (
            <mesh key={x} position={[x, sy * 0.5, 0]}><boxGeometry args={[0.05, 0.16, 0.03]} /><meshStandardMaterial color="#e2e8f0" metalness={0.9} /></mesh>
          ))}
        </group>
      )}

      {part.shape === 'crossflow_blower' && (
        <group rotation={[0, 0, Math.PI / 2]}>
          <mesh><cylinderGeometry args={[sy * 0.44, sy * 0.44, sx, 16]} /><meshStandardMaterial {...mat} roughness={0.45} /></mesh>
          {[-sx * 0.35, 0, sx * 0.35].map((y) => (
            <mesh key={y} position={[0, y, 0]}><cylinderGeometry args={[sy * 0.48, sy * 0.48, 0.05, 16]} /><meshStandardMaterial color={part.accentColor ?? '#38bdf8'} /></mesh>
          ))}
        </group>
      )}

      {part.shape === 'phone_display' && (
        <group>
          <mesh><boxGeometry args={[sx, sy, sz]} /><meshStandardMaterial {...mat} metalness={0.5} roughness={0.18} /></mesh>
          <mesh position={[0, 0, sz / 2 + 0.008]}><boxGeometry args={[sx * 0.9, sy * 0.93, 0.01]} /><meshStandardMaterial color={powerOn && !faulty ? '#0ea5e9' : '#020617'} emissive={powerOn && !faulty ? '#0284c7' : '#000000'} emissiveIntensity={powerOn && !faulty ? 0.65 : 0} roughness={0.1} metalness={0.2} /></mesh>
          <mesh position={[0, sy * 0.42, sz / 2 + 0.014]}><boxGeometry args={[sx * 0.24, 0.07, 0.008]} /><meshStandardMaterial color="#0f172a" /></mesh>
        </group>
      )}

      {part.shape === 'camera_module' && (
        <group>
          <mesh><boxGeometry args={[sx, sy, sz]} /><meshStandardMaterial {...mat} metalness={0.75} roughness={0.25} /></mesh>
          {[[-sx * 0.22, sy * 0.22], [sx * 0.22, sy * 0.22], [-sx * 0.22, -sy * 0.22]].map(([lx, ly], idx) => (
            <group key={idx} position={[lx, ly, sz / 2 + 0.02]} rotation={[Math.PI / 2, 0, 0]}>
              <mesh><cylinderGeometry args={[sx * 0.19, sx * 0.19, 0.06, 18]} /><meshStandardMaterial color="#334155" metalness={0.9} roughness={0.2} /></mesh>
              <mesh position={[0, 0.032, 0]}><cylinderGeometry args={[sx * 0.12, sx * 0.12, 0.01, 16]} /><meshStandardMaterial color="#1d4ed8" metalness={0.85} roughness={0.1} /></mesh>
            </group>
          ))}
        </group>
      )}

      {part.shape === 'lipo_battery' && (
        <group>
          <mesh><boxGeometry args={[sx, sy, sz]} /><meshStandardMaterial {...mat} roughness={0.4} metalness={0.35} /></mesh>
          <mesh position={[0, 0, sz / 2 + 0.006]}><boxGeometry args={[sx * 0.72, sy * 0.45, 0.008]} /><meshStandardMaterial color={part.accentColor ?? '#f59e0b'} /></mesh>
        </group>
      )}

      {part.shape === 'wireless_coil' && (
        <group>
          {[0.46, 0.36, 0.26].map((r, i) => (
            <mesh key={i}>
              <torusGeometry args={[Math.min(sx, sy) * r, 0.028, 8, 28]} />
              <meshStandardMaterial {...mat} metalness={0.88} roughness={0.22} />
            </mesh>
          ))}
          <mesh position={[0, 0, -0.02]}><cylinderGeometry args={[Math.min(sx, sy) * 0.48, Math.min(sx, sy) * 0.48, 0.015, 24]} /><meshStandardMaterial color="#0f172a" /></mesh>
        </group>
      )}

      {part.shape === 'joystick_module' && (
        <group>
          <mesh><boxGeometry args={[sx * 0.8, sy * 0.8, sz * 0.45]} /><meshStandardMaterial color="#334155" metalness={0.6} roughness={0.35} /></mesh>
          <mesh position={[0, 0, sz * 0.32]} rotation={[Math.PI / 2, 0, 0]}><cylinderGeometry args={[sx * 0.14, sx * 0.18, sz * 0.45, 14]} /><meshStandardMaterial color="#64748b" /></mesh>
          <mesh position={[0, 0, sz * 0.56]} rotation={[Math.PI / 2, 0, 0]}><cylinderGeometry args={[sx * 0.46, sx * 0.42, 0.08, 20]} /><meshStandardMaterial {...mat} roughness={0.7} /></mesh>
        </group>
      )}

      {part.shape === 'box' && (
        <mesh><boxGeometry args={[sx, sy, sz]} /><meshStandardMaterial {...mat} /></mesh>
      )}

      {selected && (
        <Html position={[0, sy / 2 + 0.18, 0]} center>
          <div className="pointer-events-none select-none max-w-[200px] truncate rounded border border-sky-400/50 bg-slate-950/85 px-1.5 py-0.5 text-[10px] leading-tight font-medium text-sky-200 shadow">
            {part.nameZh} {faulty ? '⚠故障' : ''} {part.isLatch ? (unlocked ? '(已解開)' : '(已鎖定)') : ''}
          </div>
        </Html>
      )}
    </group>
  )
}

function hasWebGL(): boolean {
  try {
    const c = document.createElement('canvas')
    return !!(c.getContext('webgl2') || c.getContext('webgl'))
  } catch {
    return false
  }
}

function CameraFocusRig({
  targetPos,
  focusVersion,
}: {
  targetPos: [number, number, number] | null
  focusVersion: number
}) {
  const goalTarget = useRef<THREE.Vector3 | null>(null)
  const goalCam = useRef<THREE.Vector3 | null>(null)

  useEffect(() => {
    if (!focusVersion || !targetPos) return
    const t = new THREE.Vector3(targetPos[0], targetPos[1], targetPos[2])
    goalTarget.current = t
    goalCam.current = t.clone().add(new THREE.Vector3(1.5, 1.0, 2.0))
  }, [focusVersion, targetPos])

  useFrame((state, delta) => {
    if (!goalTarget.current || !goalCam.current) return
    const step = Math.min(1, delta * 5.5)
    state.camera.position.lerp(goalCam.current, step)
    const controls = state.controls as { target?: THREE.Vector3; update?: () => void } | null
    if (controls?.target) {
      controls.target.lerp(goalTarget.current, step)
      controls.update?.()
    }
    if (state.camera.position.distanceTo(goalCam.current) < 0.04) {
      goalTarget.current = null
      goalCam.current = null
    }
  })

  return null
}

export default function Scene3D(props: Scene3DProps) {
  const [hoveredId, setHoveredId] = useState<string | null>(null)
  const [webglOk] = useState(() => hasWebGL())
  const pcbTex = useMemo(() => makePcbTexture(), [])
  const clippingPlanes = useMemo(
    () => (typeof props.sectionCut === 'number' ? [new THREE.Plane(new THREE.Vector3(0, 0, -1), props.sectionCut)] : []),
    [props.sectionCut],
  )
  const relatedSet = useMemo(() => new Set(props.relatedPartIds ?? []), [props.relatedPartIds])
  const focusTargetPos = useMemo<[number, number, number] | null>(() => {
    if (!props.selectedId) return null
    const p = props.device.parts.find((x) => x.id === props.selectedId)
    if (!p) return null
    const e = props.state.explodedRatio
    return [p.position[0] + p.explodeOffset[0] * e, p.position[1] + p.explodeOffset[1] * e, p.position[2] + p.explodeOffset[2] * e]
  }, [props.device.parts, props.selectedId, props.state.explodedRatio])

  // Release dynamically generated GPU texture on unmount
  useEffect(() => () => pcbTex.dispose(), [pcbTex])

  if (!webglOk) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-3 p-6 text-center bg-ink-950">
        <div className="text-sm font-semibold text-amber-300">偵測到目前環境未啟用 WebGL，已切換至 2D 互動降級模式</div>
        <div className="grid max-w-2xl grid-cols-3 gap-2">
          {props.device.parts.filter((p) => props.state.parts[p.id]?.installed).map((p) => (
            <button key={p.id} onClick={() => props.onSelectPart(p.id)}
              className={`rounded-lg border p-2 text-left text-xs ${props.selectedId === p.id ? 'border-brand-500 bg-brand-500/20' : 'border-ink-800 bg-ink-900'}`}>
              <div className="font-semibold">{p.nameZh}</div>
              <div className="text-[10px] text-ink-400">{p.nameEn}</div>
            </button>
          ))}
        </div>
      </div>
    )
  }

  const dpr: [number, number] = props.quality === 'low' ? [1, 1] : props.quality === 'medium' ? [1, 1.25] : [1, 1.5]
  const visibleParts = props.device.parts.filter((p) => {
    if (props.isolatedId && p.id !== props.isolatedId) return false
    if (props.hideShell && p.isShell && p.id !== props.selectedId) return false
    return true
  })

  return (
    <div className={`relative h-full w-full bg-gradient-to-b from-slate-950 via-slate-900 to-slate-950 ${hoveredId ? 'cursor-pointer' : 'cursor-grab'}`}>
      <Canvas
        dpr={dpr}
        shadows={props.quality === 'high'}
        camera={{ position: props.device.cameraPosition, fov: 44, near: 0.1, far: 100 }}
        gl={{ antialias: props.quality !== 'low', powerPreference: 'low-power', localClippingEnabled: true }}
        onPointerMissed={() => props.onSelectPart(null)}
      >
        <color attach="background" args={['#090e1a']} />
        <ambientLight intensity={props.flashlightOn ? 1.35 : 0.72} />
        <directionalLight position={[6, 8, 6]} intensity={props.flashlightOn ? 1.6 : 1.15} />
        <directionalLight position={[-5, -3, -5]} intensity={0.45} color="#7dd3fc" />
        <gridHelper args={[10, 20, '#1e293b', '#0f172a']} position={[0, -1.75, 0]} />
        <OrbitControls makeDefault target={props.device.cameraTarget ?? [0, 0, 0]} enableDamping dampingFactor={0.08} minDistance={1.0} maxDistance={11} />
        <CameraFocusRig targetPos={focusTargetPos} focusVersion={props.focusVersion ?? 0} />
        {visibleParts.map((part) => {
          const st = props.state.parts[part.id]
          return (
            <PartMesh
              key={part.id}
              part={part}
              installed={st?.installed ?? true}
              unlocked={!!st?.unlocked}
              faulty={!!st?.faulty}
              selected={props.selectedId === part.id}
              guided={props.guidedPartId === part.id}
              related={relatedSet.has(part.id)}
              hovered={hoveredId === part.id}
              exploded={props.state.explodedRatio}
              shellTransparent={props.shellTransparent}
              clippingPlanes={clippingPlanes}
              powerOn={props.powerOn}
              pcbTex={pcbTex}
              onHover={setHoveredId}
              onSelect={props.onSelectPart}
              onDoubleClick={props.onDoubleClickPart}
            />
          )
        })}
      </Canvas>
      <div className="pointer-events-none absolute bottom-2 left-2 rounded-lg border border-ink-800 bg-ink-950/80 px-2.5 py-1 text-[11px] text-ink-300">
        左鍵拖曳旋轉 · 滾輪縮放 · 右鍵平移 · 點擊零件顯示知識卡與關聯高亮 · 雙擊直接拆卸／解鎖
      </div>
    </div>
  )
}
