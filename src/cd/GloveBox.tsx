import { RoundedBox } from '@react-three/drei'
import { useFrame } from '@react-three/fiber'
import { useRef, useState } from 'react'
import * as THREE from 'three'
import { albumsIn } from '../data/albums'
import { useStore } from '../state/store'
import { JewelCase } from './JewelCase'

/**
 * La guantera. Los CDs van parados de canto como libros, con el lomo hacia el conductor:
 * así se eligen leyendo, que es como se elegía de verdad.
 *
 * La puerta pivotea desde el borde de abajo, igual que todas las guanteras.
 */

const DOOR_W = 0.46
const DOOR_H = 0.26
const DOOR_X = 0.42
const DOOR_BOTTOM = 0.45
const DOOR_Z = -0.345
/** cuánto giran las cajas hacia el conductor, en radianes. 0 = de frente al acompañante */
const FAN = 1.0

export function GloveBox() {
  const door = useRef<THREE.Group>(null)
  const openRef = useRef(0)
  const [hoverDoor, setHoverDoor] = useState(false)

  const openDrawer = useStore((s) => s.openDrawer)
  // con un disco en la mano no responde nada mas que la ranura (punto G7)
  const discoEnMano = useStore((s) => s.discoEnMano)
  const toggleDrawer = useStore((s) => s.toggleDrawer)
  /*
    Primero mirarla, despues abrirla. Ver el comentario de `Foco` en state/store.ts.

    "Cuando hago clic en la guantera, como que hago zoom a la guantera y ahi recien la
    puedo abrir. Porque abrirla de una es como un poco raro."

    Lo raro, puesto en palabras: la guantera esta a un metro y pico, a la derecha, al
    borde del cuadro. Un clic ahi abria la puerta Y movia la camara en el mismo
    instante, asi que lo primero que veias de la guantera era la guantera ya abierta.
    Nunca la viste cerrada de cerca, que es el momento en que uno decide abrirla.
  */
  const foco = useStore((s) => s.foco)
  const mirar = useStore((s) => s.mirar)
  const enfocada = foco === 'glovebox'
  const inspect = useStore((s) => s.inspect)
  const setHover = useStore((s) => s.setHover)
  const started = useStore((s) => s.started)

  const albums = albumsIn('glovebox')
  const isOpen = openDrawer === 'glovebox'

  useFrame((_, dt) => {
    if (!door.current) return
    const k = 1 - Math.pow(0.002, dt)
    openRef.current += ((isOpen ? 1 : 0) - openRef.current) * k
    door.current.rotation.x = openRef.current * THREE.MathUtils.degToRad(78)
  })

  return (
    <group>
      {/* el hueco: una caja abierta hacia el conductor */}
      <group position={[DOOR_X, DOOR_BOTTOM + DOOR_H / 2, DOOR_Z - 0.12]}>
        <mesh>
          <boxGeometry args={[DOOR_W - 0.01, DOOR_H - 0.01, 0.24]} />
          <meshStandardMaterial color="#09090b" roughness={0.95} side={THREE.BackSide} />
        </mesh>
      </group>

      {/*
        La lucecita de la guantera. No es un truco de iluminación: todos los autos la
        tienen y se prende con la tapa. Sin ella no se ve un solo lomo y hay que elegir
        el disco a ciegas.
      */}
      <GloveLight on={isOpen} />
      {isOpen && (
        <mesh position={[DOOR_X + 0.19, DOOR_BOTTOM + DOOR_H - 0.03, DOOR_Z - 0.1]}>
          <boxGeometry args={[0.022, 0.009, 0.014]} />
          <meshBasicMaterial color={[1.6, 1.3, 0.8]} />
        </mesh>
      )}

      {/*
        Los discos, parados de canto como libros.
        No miran a +Z sino girados hacia el asiento del conductor: desde ahí los lomos se
        leen de frente. Mirando derecho al acompañante se veían todos de canto y no se
        podía elegir leyendo, que es lo único que hace que valga la pena tenerlos parados.
        Por eso se apilan a lo largo de su propia normal y no del eje X.
      */}
      {/*
        Montadas siempre, visibles solo con la guantera abierta. Es lo mismo que se
        hizo con la fila del apoyabrazos y por la misma razon medida: montar la fila
        cuesta mas de cien milisegundos de CPU cada vez que se abre, y un objeto
        invisible no cuesta nada porque three lo descarta antes de dibujarlo.
      */}
      <group visible={isOpen && !discoEnMano}>
        {albums.map((a, i) => {
          const off = (i - (albums.length - 1) / 2) * 0.0195
          return (
            <GloveCase
              key={a.id}
              x={DOOR_X - 0.02 + off * Math.sin(FAN)}
              y={DOOR_BOTTOM + DOOR_H / 2 - 0.004}
              z={DOOR_Z - 0.115 + off * Math.cos(FAN)}
              album={a}
              onPick={() => inspect(a.id)}
              onHover={(h) => setHover(h ? `Pick up a CD
${a.artist} — ${a.title}` : null)}
            />
          )
        })}
      </group>

      {/* la puerta */}
      <group ref={door} position={[DOOR_X, DOOR_BOTTOM, DOOR_Z]}>
        <group position={[0, DOOR_H / 2, 0]}>
          <RoundedBox
            args={[DOOR_W, DOOR_H, 0.022]}
            radius={0.008}
            smoothness={3}
            onClick={(e) => {
              e.stopPropagation()
              if (!started) return
              if (enfocada) toggleDrawer('glovebox')
              else mirar('glovebox')
            }}
            onPointerOver={(e) => {
              e.stopPropagation()
              setHoverDoor(true)
              setHover(
                enfocada
                  ? isOpen
                    ? 'Close the glovebox'
                    : 'Open the glovebox'
                  : 'Lean over to the glovebox',
              )
            }}
            onPointerOut={() => {
              setHoverDoor(false)
              setHover(null)
            }}
          >
            <meshStandardMaterial
              color={hoverDoor ? '#1b1b22' : '#121217'}
              roughness={0.66}
              metalness={0.02}
            />
          </RoundedBox>
          {/* manija */}
          <mesh position={[0, DOOR_H / 2 - 0.035, 0.016]}>
            <boxGeometry args={[0.1, 0.018, 0.016]} />
            <meshStandardMaterial color="#17171d" roughness={0.45} metalness={0.25} />
          </mesh>
          {/* la línea de sombra del panel */}
          <mesh position={[0, -DOOR_H / 2 + 0.004, 0.012]}>
            <boxGeometry args={[DOOR_W, 0.003, 0.004]} />
            <meshStandardMaterial color="#060608" roughness={1} />
          </mesh>
        </group>
      </group>
    </group>
  )
}

/** La lamparita del hueco: sube y baja con la tapa, no de golpe. */
function GloveLight({ on }: { on: boolean }) {
  const light = useRef<THREE.PointLight>(null)
  useFrame((_, dt) => {
    if (!light.current) return
    const k = 1 - Math.pow(0.01, dt)
    // Con decay cuadrático a 20 cm cualquier valor alto llega como un flash, pero
    // con el ambiente de la cabina ya casi en cero hace falta más de lo que parecía:
    // esto es lo único que deja leer los lomos sin blanquear el tapizado.
    light.current.intensity += ((on ? 0.8 : 0) - light.current.intensity) * k
  })
  return (
    <pointLight
      ref={light}
      position={[DOOR_X + 0.16, DOOR_BOTTOM + DOOR_H - 0.04, DOOR_Z - 0.1]}
      color="#ffd8a0"
      intensity={0}
      distance={0.62}
      decay={2}
    />
  )
}

function GloveCase({
  x,
  y,
  z,
  album,
  onPick,
  onHover,
}: {
  x: number
  y: number
  z: number
  album: ReturnType<typeof albumsIn>[number]
  onPick: () => void
  onHover: (h: boolean) => void
}) {
  const g = useRef<THREE.Group>(null)
  const [hovered, setHovered] = useState(false)
  const out = useRef(0)

  useFrame((_, dt) => {
    if (!g.current) return
    const k = 1 - Math.pow(0.004, dt)
    // al pasarle por encima el disco sale un poco, como cuando lo vas a agarrar
    out.current += ((hovered ? 1 : 0) - out.current) * k
    // sale hacia el conductor siguiendo su propio lomo, no en línea recta
    g.current.position.x = x - out.current * 0.03 * Math.cos(FAN)
    g.current.position.z = z + out.current * 0.03 * Math.sin(FAN)
    g.current.position.y = y + out.current * 0.004
    g.current.rotation.z = out.current * 0.035
  })

  return (
    <group
      ref={g}
      position={[x, y, z]}
      rotation={[0, FAN, 0]}
      onClick={(e) => {
        e.stopPropagation()
        onPick()
      }}
      onPointerOver={(e) => {
        e.stopPropagation()
        setHovered(true)
        onHover(true)
      }}
      onPointerOut={() => {
        setHovered(false)
        onHover(false)
      }}
    >
      <JewelCase album={album} quality="low" />
    </group>
  )
}
