import { RoundedBox } from '@react-three/drei'
import { useFrame } from '@react-three/fiber'
import { useRef, useState } from 'react'
import * as THREE from 'three'
import { albumsIn, type Album } from '../data/albums'
import { useStore } from '../state/store'
import { JewelCase } from './JewelCase'

/**
 * El porta-CD de tela en la visera del conductor.
 *
 * Los discos van superpuestos como tejas, que es como quedan de verdad: ves una franja de
 * cada portada y la entera del último. Al pasarles por encima se deslizan hacia afuera,
 * que es el gesto de ir separándolos con el pulgar para ver cuál es cuál.
 */

const PIVOT: [number, number, number] = [-0.36, 1.345, -0.38]
const VISOR_L = 0.21
const DOWN = THREE.MathUtils.degToRad(-74)

export function VisorHolder() {
  const visor = useRef<THREE.Group>(null)
  const downRef = useRef(0)
  const [hoverVisor, setHoverVisor] = useState(false)

  const openDrawer = useStore((s) => s.openDrawer)
  const toggleDrawer = useStore((s) => s.toggleDrawer)
  // la misma regla que la guantera y el equipo: primero mirarla. Ver `Foco` en el store.
  const foco = useStore((s) => s.foco)
  const mirar = useStore((s) => s.mirar)
  const enfocada = foco === 'visor'
  const setHover = useStore((s) => s.setHover)
  const started = useStore((s) => s.started)

  const albums = albumsIn('visor')
  const isDown = openDrawer === 'visor'

  useFrame((_, dt) => {
    if (!visor.current) return
    const k = 1 - Math.pow(0.0025, dt)
    downRef.current += ((isDown ? 1 : 0) - downRef.current) * k
    visor.current.rotation.x = downRef.current * DOWN
  })

  return (
    <group position={PIVOT}>
      <group ref={visor}>
        {/* la visera */}
        <RoundedBox
          args={[0.3, 0.014, VISOR_L]}
          radius={0.006}
          smoothness={3}
          position={[0, 0, -VISOR_L / 2]}
          onClick={(e) => {
            e.stopPropagation()
            if (!started) return
            if (enfocada) toggleDrawer('visor')
            else mirar('visor')
          }}
          onPointerOver={(e) => {
            e.stopPropagation()
            setHoverVisor(true)
            setHover(
              enfocada
                ? isDown
                  ? 'Put the visor up'
                  : 'Pull the visor down'
                : 'Look up at the visor',
            )
          }}
          onPointerOut={() => {
            setHoverVisor(false)
            setHover(null)
          }}
        >
          <meshStandardMaterial
            color={hoverVisor ? '#22222a' : '#1a1a20'}
            roughness={0.96}
            metalness={0}
          />
        </RoundedBox>

        {/* el porta-CD de tela cosido a la visera */}
        <mesh position={[0, -0.009, -VISOR_L / 2]} rotation={[Math.PI / 2, 0, 0]}>
          <planeGeometry args={[0.62, VISOR_L - 0.015]} />
          <meshStandardMaterial color="#14141a" roughness={1} side={THREE.DoubleSide} />
        </mesh>
        {/* la costura del borde */}
        <mesh position={[0, -0.0095, -VISOR_L + 0.012]} rotation={[Math.PI / 2, 0, 0]}>
          <planeGeometry args={[0.62, 0.004]} />
          <meshStandardMaterial color="#2e2e36" roughness={0.9} side={THREE.DoubleSide} />
        </mesh>

        {albums.map((a, i) => (
          <VisorCase key={a.id} album={a} index={i} />
        ))}
      </group>

      {/*
        Bajar la visera prende la luz de cortesía del techo, como en cualquier auto.
        Vive fuera del grupo de la visera porque la lámpara está en el techo y no
        tiene que girar con ella.
      */}
      <CourtesyLight on={isDown} />
    </group>
  )
}

/** La lámpara del techo. Tarda en encender, como los plafones viejos. */
function CourtesyLight({ on }: { on: boolean }) {
  const light = useRef<THREE.PointLight>(null)
  const bulb = useRef<THREE.MeshBasicMaterial>(null)

  // coordenadas relativas al pivote de la visera: la lámpara está en el centro del techo
  const pos: [number, number, number] = [0.38, 0.04, 0.18]

  useFrame((_, dt) => {
    const k = 1 - Math.pow(0.02, dt)
    if (light.current) light.current.intensity += ((on ? 0.62 : 0) - light.current.intensity) * k
    if (bulb.current) bulb.current.opacity += ((on ? 1 : 0) - bulb.current.opacity) * k
  })

  return (
    <group position={pos}>
      <pointLight ref={light} color="#ffe6bd" intensity={0} distance={1.1} decay={2} />
      <mesh position={[0, 0.002, 0]} rotation={[Math.PI / 2, 0, 0]}>
        <planeGeometry args={[0.09, 0.045]} />
        <meshBasicMaterial ref={bulb} color={[1.9, 1.75, 1.42]} transparent opacity={0} />
      </mesh>
    </group>
  )
}

function VisorCase({ album, index }: { album: Album; index: number }) {
  const g = useRef<THREE.Group>(null)
  const [hovered, setHovered] = useState(false)
  const out = useRef(0)

  const inspect = useStore((s) => s.inspect)
  const setHover = useStore((s) => s.setHover)
  const isDown = useStore((s) => s.openDrawer === 'visor')

  const baseZ = -0.042 - index * 0.03
  const baseY = -0.013 - index * 0.0022

  useFrame((_, dt) => {
    if (!g.current) return
    const k = 1 - Math.pow(0.004, dt)
    out.current += ((hovered && isDown ? 1 : 0) - out.current) * k
    g.current.position.y = baseY - out.current * 0.022
    g.current.position.z = baseZ - out.current * 0.012
  })

  if (!isDown) return null

  return (
    <group
      ref={g}
      position={[0, baseY, baseZ]}
      rotation={[Math.PI / 2, 0, 0]}
      onClick={(e) => {
        e.stopPropagation()
        inspect(album.id)
      }}
      onPointerOver={(e) => {
        e.stopPropagation()
        setHovered(true)
        setHover(`Pick up a CD
${album.artist} — ${album.title}`)
      }}
      onPointerOut={() => {
        setHovered(false)
        setHover(null)
      }}
    >
      <JewelCase album={album} quality="low" showDisc={false} />
    </group>
  )
}
