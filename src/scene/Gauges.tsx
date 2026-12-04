import { useFrame } from '@react-three/fiber'
import { useMemo, useRef } from 'react'
import * as THREE from 'three'
import { gaugeFace } from '../shaders/textures'
import { useStore } from '../state/store'

/**
 * Los relojes del tablero.
 *
 * El modelo trae el bulto del instrumental pero sin caras: dos huecos redondos y nada
 * adentro. Las caras se imprimen por código (`gaugeFace`) y se montan justo delante
 * de la cara que mira al conductor, medida en el modelo: X −0.383, Y 0.514, Z −0.40.
 *
 * La luz es verde y MUY tenue a propósito. En un tablero de los 90 la iluminación de
 * fondo apenas se ve de noche: lo que se lee son los números y la aguja, no un panel
 * encendido. Si el reloj brilla, la escena entera deja de ser una cabina a oscuras.
 */

const AT = { x: -0.383, y: 0.514, z: -0.4 }
const TILT = -0.22
const R = 0.058

export function Gauges() {
  const power = useStore((s) => s.power)
  const tach = useRef<THREE.Group>(null)
  const speed = useRef<THREE.Group>(null)
  const glow = useRef<THREE.PointLight>(null)
  const lit = useRef(0)

  const faces = useMemo(
    () => ({
      speed: gaugeFace(260, 40, 'km/h'),
      tach: gaugeFace(8, 1, 'x1000 r/min', { redline: 6 }),
    }),
    [],
  )

  const mats = useMemo(
    () => ({
      speed: new THREE.MeshBasicMaterial({ map: faces.speed, transparent: true, opacity: 0.4 }),
      tach: new THREE.MeshBasicMaterial({ map: faces.tach, transparent: true, opacity: 0.4 }),
    }),
    [faces],
  )

  useFrame((state, dt) => {
    const t = state.clock.elapsedTime
    const k = 1 - Math.pow(0.02, dt)
    /*
      Los relojes estan prendidos SIEMPRE, no cuando prendes el equipo.

      Eran dos cosas distintas confundidas en una: `power` es el equipo de musica, y
      la luz del instrumental depende del contacto, que esta puesto —el motor esta al
      ralenti, es la premisa de la escena—. Con el equipo apagado el tablero quedaba
      casi a oscuras y el auto se leia a auto estacionado y muerto. Prender el equipo
      ahora solo agrega un poco mas de brillo, como cuando sube la carga del
      alternador.
    */
    lit.current += ((power ? 1 : 0.82) - lit.current) * k

    /*
      El motor está al ralentí: la aguja del cuentavueltas no está quieta, tiembla
      sobre las 800 rpm. Ese temblor es lo único que dice que el auto está encendido
      cuando no se escucha nada.
    */
    if (tach.current) {
      const idle = 0.8 + Math.sin(t * 9.1) * 0.035 + Math.sin(t * 3.7) * 0.02
      tach.current.rotation.z = angleFor(idle, 8)
    }
    if (speed.current) speed.current.rotation.z = angleFor(0, 260)

    const g = 0.016 * lit.current
    if (glow.current) glow.current.intensity = g
    // la esfera sube de 0.36 a 0.52 como maximo: en la referencia el velocimetro se
    // LEE —se distinguen los numeros— sin ser lo mas brillante del cuadro
    const o = 0.1 + lit.current * 0.42
    mats.speed.opacity = o
    mats.tach.opacity = o
  })

  return (
    <group position={[AT.x, AT.y, AT.z]} rotation={[TILT, 0, 0]}>
      {([
        ['speed', -0.075],
        ['tach', 0.075],
      ] as const).map(([which, dx]) => (
        <group key={which} position={[dx, 0, 0]}>
          <mesh>
            <circleGeometry args={[R, 48]} />
            <primitive object={mats[which]} attach="material" />
          </mesh>
          <group ref={which === 'tach' ? tach : speed} position={[0, 0, 0.002]}>
            {/* la aguja, con su contrapeso del otro lado del eje */}
            <mesh position={[R * 0.36, 0, 0]}>
              <planeGeometry args={[R * 0.72, 0.0025]} />
              <meshBasicMaterial color={[2.4, 0.35, 0.22]} transparent opacity={0.9} />
            </mesh>
            <mesh position={[-R * 0.1, 0, 0]}>
              <planeGeometry args={[R * 0.2, 0.004]} />
              <meshBasicMaterial color={[1.1, 0.2, 0.14]} transparent opacity={0.8} />
            </mesh>
          </group>
        </group>
      ))}

      {/* el resplandor que tira el tablero sobre las manos y el volante */}
      {/*
        El resplandor del tablero sobre las manos. Tiene que ser casi nada: con 0.055
        y 30 cm de alcance pintaba de verde el aro entero del volante y la toma se
        llenaba de un manchon que en la referencia no existe. Un tablero de verdad
        apenas se delata en los nudillos.
      */}
      <pointLight ref={glow} position={[0, 0, 0.05]} color="#6fe0a0" intensity={0} distance={0.17} decay={2} />
    </group>
  )
}

/** el barrido clásico de 270 grados: de 225° a −45° */
function angleFor(value: number, max: number) {
  const A0 = Math.PI * 1.25
  return A0 - (value / max) * Math.PI * 1.5
}
