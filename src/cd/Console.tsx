import { useFrame } from '@react-three/fiber'
import { useRef, useState } from 'react'
import * as THREE from 'three'
import { audio } from '../audio/AudioEngine'
import { albumsIn, type Album } from '../data/albums'
import { useConsoleParts } from '../scene/Interior'
import { useStore } from '../state/store'
import { JewelCase } from './JewelCase'

/**
 * El compartimento de CDs de la consola central.
 *
 * Es donde vive la colección entera: diecinueve cajas paradas en fila, hundidas, con
 * el lomo hacia arriba. Esa orientación no es un capricho — el lomo de una caja de CD
 * es la cara de 10 x 125 mm, así que para leerlo desde arriba la caja tiene que estar
 * parada sobre su canto largo: 125 mm en horizontal y 142 mm en vertical, de los
 * cuales solo asoman 18. Es exactamente como quedaban los CDs en un auto de verdad:
 * veías la franja de los lomos y elegías leyendo.
 *
 * El hueco y la tapa salen de Blender (`blender/car_interior.py`), en la posición que
 * el cliente dejó marcada en su escena. La tapa tiene el origen sobre la bisagra, que
 * es lo único que permite abrirla con una sola rotación.
 */

const K = {
  cx: -0.022,
  top: 0.378,
  z0: -0.012,
  z1: 0.186,
}

/** cuánto asoma cada caja por encima de la boca del hueco */
const ASOMA = 0.018
const CASE_H = 0.142 // la caja parada: su ancho de 142 mm queda vertical
const PITCH = 0.0104

/**
 * Cuánto sube una caja al pasarle el cursor por encima. El documento pide entre 15 y
 * 20 mm: menos no se percibe, más y parece que salta.
 */
const HOVER_LIFT = 0.018

/**
 * Cuánto abre la tapa, en radianes.
 *
 * 143 grados, no 90. Con la bisagra atrás, a 90 grados la tapa queda parada justo
 * entre el conductor y los discos: tapa media pantalla. Hay que pasarse de la
 * vertical para que se pliegue hacia atrás y se apoye sobre la consola trasera, que
 * es como queda un apoyabrazos de verdad cuando lo abrís.
 */
const ABIERTA = 2.5

export function Console() {
  const albums = albumsIn('console')
  const open = useStore((s) => s.consoleOpen)
  const inspectId = useStore((s) => s.inspectId)

  const lid = useRef<THREE.Group>(null)
  const openRef = useRef(0)
  const { tapa, material } = useConsoleParts()

  useFrame((_, dt) => {
    if (!lid.current) return
    /*
      La tapa tiene peso. Se abre con un amortiguado que arranca decidido y frena
      sobre el final, como una tapa con bisagra de verdad; cerrar es más rápido que
      abrir, porque la gravedad ayuda. Una interpolación lineal se lee a animación
      de menú al instante.
    */
    const target = open ? 1 : 0
    const k = 1 - Math.pow(open ? 0.006 : 0.0015, dt)
    openRef.current += (target - openRef.current) * k
    lid.current.rotation.x = openRef.current * ABIERTA
  })

  return (
    <group>
      {/* la tapa, pivotando sobre su bisagra trasera */}
      <group position={[K.cx, K.top, K.z1 + 0.007]}>
        <group ref={lid}>
          <group position={[-K.cx, -K.top, -(K.z1 + 0.007)]}>
            <mesh
              geometry={tapa?.geometry}
              material={material}
              onClick={(e) => {
                e.stopPropagation()
                const abierta = useStore.getState().consoleOpen
                useStore.getState().toggleConsole()
                // al cerrar suena el golpe; al abrir, el chasquido del pestillo
                if (abierta) audio.thud()
                else audio.clickPlastic(0.5)
              }}
              onPointerOver={(e) => {
                e.stopPropagation()
                useStore.getState().setHover(open ? 'Cerrar el apoyabrazos' : 'Abrir el apoyabrazos')
              }}
              onPointerOut={() => useStore.getState().setHover(null)}
            />
          </group>
        </group>
      </group>

      {/* la fila de discos: solo existe con la tapa abierta */}
      {openRefVisible(open) &&
        albums.map((a, i) => (
          <Slot
            key={a.id}
            album={a}
            z={K.z0 + 0.007 + i * PITCH}
            hidden={inspectId === a.id}
          />
        ))}

      <ConsoleLight on={open} />
    </group>
  )
}

/** la fila aparece apenas la tapa empieza a abrirse, no de golpe al final */
function openRefVisible(open: boolean) {
  return open
}

function Slot({ album, z, hidden }: { album: Album; z: number; hidden: boolean }) {
  const g = useRef<THREE.Group>(null)
  const [over, setOver] = useState(false)
  const lift = useRef(0)

  const inspect = useStore((s) => s.inspect)
  const setHover = useStore((s) => s.setHover)

  useFrame((_, dt) => {
    if (!g.current) return
    // easing suave: sube decidido y se asienta, no rebota
    const k = 1 - Math.pow(0.004, dt)
    lift.current += ((over && !hidden ? 1 : 0) - lift.current) * k
    g.current.position.y = baseY() + lift.current * HOVER_LIFT
    g.current.visible = !hidden
  })

  return (
    <group
      ref={g}
      position={[K.cx, baseY(), z]}
      /*
        Girada 90 grados sobre Z: el ancho de 142 mm de la caja pasa a ser su altura
        y el lomo, que vive en el canto, queda mirando al techo.
      */
      rotation={[0, 0, Math.PI / 2]}
      onPointerOver={(e) => {
        e.stopPropagation()
        setOver(true)
        setHover(`${album.artist} — ${album.title}`)
        // el golpecito de la caja al despegarse de las vecinas
        audio.clickPlastic(0.35)
      }}
      onPointerOut={() => {
        setOver(false)
        setHover(null)
      }}
      onClick={(e) => {
        e.stopPropagation()
        audio.slide()
        inspect(album.id)
      }}
    >
      <JewelCase album={album} quality="low" />
    </group>
  )
}

function baseY() {
  return K.top + ASOMA - CASE_H / 2
}

/**
 * La lucecita de adentro del compartimento.
 *
 * Como la de la guantera: cálida, chiquita y de alcance corto. No está para iluminar
 * la cabina sino para que se puedan leer los lomos, que es lo único que hay que ver
 * ahí abajo.
 */
function ConsoleLight({ on }: { on: boolean }) {
  const light = useRef<THREE.PointLight>(null)
  useFrame((_, dt) => {
    if (!light.current) return
    const k = 1 - Math.pow(0.01, dt)
    light.current.intensity += ((on ? 0.1 : 0) - light.current.intensity) * k
  })
  return (
    <pointLight
      ref={light}
      position={[K.cx, K.top + 0.05, (K.z0 + K.z1) / 2]}
      color="#ffd2a0"
      intensity={0}
      distance={0.42}
      decay={2}
    />
  )
}
