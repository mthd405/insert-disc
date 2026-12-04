import { useFrame } from '@react-three/fiber'
import { useMemo, useRef } from 'react'
import * as THREE from 'three'
import { NOCHE } from './City'

/** el mismo escalador de colores que usa la ciudad */
const esc = (c: readonly number[], k = 1) =>
  c.map((v) => v * k) as unknown as THREE.ColorRepresentation

/*
  LA LUZ QUE BARRE LA CABINA NO BAJA, y es a proposito.

  Los faros y las luces de posicion son objetos de la calle y bajan con el resto
  (NOCHE.fuentes). La luz puntual que viaja con el auto, en cambio, no esta
  alumbrando la calle: esta alumbrando el interior, y es el momento mas fuerte que
  tiene la escena —un auto pasa y por un segundo se ve todo el tablero—. Bajarla
  seria apagar la cabina, que es justo lo contrario de lo que se pidio.
*/
import { audio } from '../audio/AudioEngine'

/**
 * Lo que se mueve alrededor: autos que pasan y gente con paraguas en la vereda.
 *
 * Los autos que vienen de contramano son los importantes. No por cómo se ven ellos,
 * sino porque al pasar barren el interior con los faros y por un segundo te iluminan
 * el tablero y las manos. Esa es la vida de la escena.
 */

/**
 * `?quieto=1` congela el trafico y le apaga los faros.
 *
 * Es una herramienta de medicion, no una opcion. Comparar dos capturas del interior
 * con los autos pasando no mide nada: el faro de un auto a tres metros es, por un
 * segundo, la luz mas fuerte que entra a la cabina, asi que dos cuadros tomados con
 * un segundo de diferencia pueden salir el doble de claros uno que otro sin que nadie
 * haya tocado una sola linea. Con esto, la unica variable es la que uno cambio.
 */
const QUIETO =
  typeof window !== 'undefined' && new URLSearchParams(location.search).has('quieto')

const Z_START = 38
const Z_END = -66
const SPAN = Z_START - Z_END

interface CarCfg {
  lane: number // posición X
  dir: 1 | -1 // 1 va hacia +Z (contramano, viene de frente), -1 se aleja
  speed: number
  offset: number
  color: string
  width: number
  height: number
  length: number
}

function PassingCar({ cfg, headlight }: { cfg: CarCfg; headlight: boolean }) {
  const group = useRef<THREE.Group>(null)
  const light = useRef<THREE.PointLight>(null)
  const sono = useRef(false)

  useFrame((state) => {
    if (!group.current) return
    if (QUIETO) {
      if (light.current) light.current.intensity = 0
      group.current.position.z = Z_START
      return
    }
    const t = state.clock.elapsedTime * cfg.speed + cfg.offset
    const p = ((t % 1) + 1) % 1
    // dir -1 se aleja (de Z_START a Z_END), dir 1 viene hacia vos
    const z = cfg.dir === -1 ? Z_START - p * SPAN : Z_END + p * SPAN
    group.current.position.z = z
    // rebote de suspensión sobre el pavimento roto
    group.current.position.y = Math.sin(t * 90) * 0.012 + cfg.height / 2
    group.current.rotation.x = Math.sin(t * 73) * 0.006

    /*
      El sonido se dispara cuando el auto entra en el tramo cercano, no cuando ya
      esta al lado: un auto se escucha ANTES de verse pasar, y si el audio arranca
      en el punto mas cercano se pierde justo la parte que el oido usa para saber
      que algo se acerca.
      `sono` evita repetirlo mientras sigue adentro del tramo.
      */
    const lejos = Math.abs(z) > 26
    if (lejos) sono.current = false
    else if (!sono.current && Math.abs(z) < 24) {
      sono.current = true
      audio.passBy(cfg.lane < -3 ? -1 : 1, cfg.speed * 26, Math.abs(cfg.lane) / 4)
    }

    if (light.current) {
      // la luz solo existe cuando el auto está cerca: no gastamos una luz en algo a 50 m
      const d = Math.abs(z)
      const close = THREE.MathUtils.clamp(1 - d / 22, 0, 1)
      /*
        De 110 a 26. Un faro con 26 m de alcance apuntando a la cabina es, de lejos,
        la luz más fuerte que le llega: a tres metros daba 12 W/m², seis veces el
        presupuesto entero del interior. Con el albedo viejo no se notaba porque el
        tablero no devolvía nada; con el albedo real, cada auto que pasa lavaba la
        cabina entera. El barrido sigue estando, que es lo que vale: ahora pasa por
        encima del tablero en vez de encenderlo.
      */
      light.current.intensity = close * close * 26
    }
  })

  const facing = cfg.dir === 1 ? 1 : -1

  return (
    <group ref={group} position={[cfg.lane, cfg.height / 2, 0]}>
      {/* carrocería */}
      <mesh>
        <boxGeometry args={[cfg.width, cfg.height, cfg.length]} />
        <meshStandardMaterial color={cfg.color} roughness={0.32} metalness={0.6} />
      </mesh>
      {/* techo */}
      <mesh position={[0, cfg.height * 0.55, cfg.length * 0.04]}>
        <boxGeometry args={[cfg.width * 0.88, cfg.height * 0.52, cfg.length * 0.5]} />
        <meshStandardMaterial color="#060608" roughness={0.2} metalness={0.5} />
      </mesh>

      {/* faros, siempre en el frente según hacia dónde va */}
      {[-1, 1].map((s) => (
        <mesh
          key={`h${s}`}
          position={[s * cfg.width * 0.33, 0.04, (facing * cfg.length) / 2 + facing * 0.01]}
        >
          <sphereGeometry args={[0.095, 12, 10]} />
          <meshBasicMaterial color={esc([9.0, 8.2, 6.6], NOCHE.fuentes)} />
        </mesh>
      ))}
      {/* luces traseras */}
      {[-1, 1].map((s) => (
        <mesh
          key={`t${s}`}
          position={[s * cfg.width * 0.36, 0.05, (-facing * cfg.length) / 2 - facing * 0.01]}
        >
          <boxGeometry args={[0.16, 0.09, 0.03]} />
          <meshBasicMaterial color={esc([6.0, 0.35, 0.18], NOCHE.fuentes)} />
        </mesh>
      ))}

      {headlight && (
        <pointLight
          ref={light}
          position={[0, 0.1, (facing * cfg.length) / 2 + facing * 0.6]}
          color="#ffe9c0"
          intensity={0}
          distance={26}
          decay={2}
        />
      )}
    </group>
  )
}

/** Una persona con paraguas. De noche y con lluvia es una silueta y poco más. */
function Pedestrian({
  x,
  dir,
  speed,
  offset,
  umbrella,
}: {
  x: number
  dir: 1 | -1
  speed: number
  offset: number
  umbrella: string
}) {
  const group = useRef<THREE.Group>(null)

  useFrame((state) => {
    if (!group.current) return
    const t = state.clock.elapsedTime * speed + offset
    const p = ((t % 1) + 1) % 1
    group.current.position.z = dir === -1 ? 30 - p * 76 : -46 + p * 76
    // el balanceo de caminar: subibaja corto y rotación mínima
    const step = state.clock.elapsedTime * 5.5 + offset * 20
    group.current.position.y = Math.abs(Math.sin(step)) * 0.035
    group.current.rotation.z = Math.sin(step) * 0.025
  })

  return (
    <group ref={group} position={[x, 0, 0]} rotation={[0, dir === 1 ? 0 : Math.PI, 0]}>
      {/* cuerpo */}
      <mesh position={[0, 0.95, 0]}>
        <capsuleGeometry args={[0.17, 0.72, 4, 10]} />
        <meshStandardMaterial color="#08080b" roughness={0.95} />
      </mesh>
      {/* cabeza */}
      <mesh position={[0, 1.58, 0]}>
        <sphereGeometry args={[0.105, 14, 12]} />
        <meshStandardMaterial color="#0a0a0d" roughness={0.9} />
      </mesh>
      {/* piernas */}
      {[-1, 1].map((s) => (
        <mesh key={s} position={[s * 0.08, 0.3, 0]}>
          <capsuleGeometry args={[0.065, 0.42, 4, 8]} />
          <meshStandardMaterial color="#070709" roughness={0.95} />
        </mesh>
      ))}
      {/* paraguas: lo único que agarra color en toda la silueta */}
      <group position={[0.1, 1.75, 0]} rotation={[0.06, 0, -0.12]}>
        <mesh>
          <sphereGeometry args={[0.42, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2.4]} />
          <meshStandardMaterial color={umbrella} roughness={0.42} metalness={0.05} side={THREE.DoubleSide} />
        </mesh>
        <mesh position={[0, -0.26, 0]}>
          <cylinderGeometry args={[0.012, 0.012, 0.52, 6]} />
          <meshStandardMaterial color="#111" roughness={0.8} />
        </mesh>
      </group>
    </group>
  )
}

export function PassingTraffic() {
  const cars = useMemo<CarCfg[]>(
    () => [
      // carril que se aleja
      { lane: -2.4, dir: -1, speed: 0.055, offset: 0.0, color: '#141822', width: 1.7, height: 1.35, length: 4.3 },
      { lane: -2.4, dir: -1, speed: 0.042, offset: 0.46, color: '#1d1512', width: 1.8, height: 1.55, length: 4.6 },
      { lane: -2.4, dir: -1, speed: 0.07, offset: 0.76, color: '#0f1a16', width: 1.65, height: 1.3, length: 4.1 },
      // contramano: estos vienen de frente y barren el interior
      { lane: -5.5, dir: 1, speed: 0.05, offset: 0.2, color: '#191a1f', width: 1.75, height: 1.4, length: 4.4 },
      { lane: -5.5, dir: 1, speed: 0.038, offset: 0.62, color: '#22150f', width: 1.9, height: 1.7, length: 5.0 },
      { lane: -5.5, dir: 1, speed: 0.063, offset: 0.9, color: '#101418', width: 1.7, height: 1.35, length: 4.2 },
    ],
    [],
  )

  const people = useMemo(
    () => [
      { x: 2.3, dir: 1 as const, speed: 0.035, offset: 0.1, umbrella: '#1b1b24' },
      { x: 3.0, dir: -1 as const, speed: 0.028, offset: 0.55, umbrella: '#3a1420' },
      { x: 2.6, dir: -1 as const, speed: 0.041, offset: 0.82, umbrella: '#14222e' },
      { x: 3.3, dir: 1 as const, speed: 0.024, offset: 0.33, umbrella: '#2a2410' },
      { x: 2.1, dir: 1 as const, speed: 0.045, offset: 0.68, umbrella: '#101010' },
    ],
    [],
  )

  return (
    <group>
      {cars.map((c, i) => (
        // solo los de contramano gastan una luz real
        <PassingCar key={i} cfg={c} headlight={c.dir === 1 && i < 5} />
      ))}
      {people.map((p, i) => (
        <Pedestrian key={i} {...p} />
      ))}
    </group>
  )
}
