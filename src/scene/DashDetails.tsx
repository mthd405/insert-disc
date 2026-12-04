import { useFrame } from '@react-three/fiber'
import { useMemo, useRef } from 'react'
import * as THREE from 'three'

/**
 * Los detalles chicos que la foto tiene y una escena 3D siempre olvida.
 *
 * Dos cosas, y ninguna es decorativa.
 *
 * LOS PUNTITOS ROJOS. En la referencia, abajo a la derecha del tablero, hay tres o
 * cuatro LEDs minúsculos y saturadísimos. Ocupan diez píxeles en total y son de lo
 * primero que ve el ojo, porque son los únicos rojos puros del cuadro. Un tablero sin
 * un solo testigo encendido se lee a maqueta: en un auto en marcha siempre hay algo
 * prendido, aunque sea la alarma o el reloj.
 *
 * LA HOJA EN EL VIDRIO. La referencia tiene una hoja pegada al parabrisas, y es
 * probablemente el elemento que más trabaja de toda la foto: está a contraluz contra
 * la zona más brillante, con el borde definido, y por contraste nos dice que todo lo
 * demás está detrás de un vidrio. Es el accidente que una escena generada nunca tiene,
 * y justamente por eso convence.
 */

/** Los testigos del tablero. Posiciones sobre la cara del instrumental ya medida. */
const LEDS: { p: [number, number, number]; c: [number, number, number]; parpadeo?: number }[] = [
  { p: [0.1, 0.458, -0.345], c: [5.5, 0.22, 0.12] },
  { p: [0.128, 0.458, -0.345], c: [4.2, 0.9, 0.1] },
  { p: [0.2, 0.47, -0.343], c: [5.0, 0.18, 0.1], parpadeo: 0.42 },
  { p: [-0.5, 0.468, -0.398], c: [4.6, 0.2, 0.12] },
]

export function DashDetails() {
  const grupo = useRef<THREE.Group>(null)

  useFrame((state) => {
    if (!grupo.current) return
    const t = state.clock.elapsedTime
    grupo.current.children.forEach((hijo, i) => {
      const parpadeo = LEDS[i]?.parpadeo
      if (parpadeo === undefined) return
      const m = (hijo as THREE.Mesh).material as THREE.MeshBasicMaterial
      // la alarma late: encendido corto, apagado largo
      m.opacity = Math.sin(t / parpadeo) > 0.55 ? 1 : 0.04
    })
  })

  return (
    <group ref={grupo}>
      {LEDS.map((l, i) => (
        <mesh key={i} position={l.p}>
          <circleGeometry args={[0.0022, 10]} />
          <meshBasicMaterial color={l.c} transparent opacity={1} />
        </mesh>
      ))}
    </group>
  )
}

/**
 * La hoja pegada al parabrisas, del lado de afuera.
 *
 * Va oscura y apenas traslúcida: está a contraluz, así que lo que se ve es su
 * silueta con las nervaduras insinuadas donde la luz la atraviesa. Se mueve un
 * poquito, lo que el viento le permite a algo pegado por el agua.
 */
export function HojaEnElVidrio() {
  const g = useRef<THREE.Group>(null)

  const geo = useMemo(() => {
    const s = new THREE.Shape()
    // una hoja: dos arcos que se encuentran en la punta y en el pecíolo
    s.moveTo(0, -0.035)
    s.bezierCurveTo(0.03, -0.012, 0.032, 0.018, 0, 0.045)
    s.bezierCurveTo(-0.032, 0.018, -0.03, -0.012, 0, -0.035)
    return new THREE.ShapeGeometry(s, 24)
  }, [])

  useFrame((state) => {
    if (!g.current) return
    const t = state.clock.elapsedTime
    // pegada por el agua: tiembla, no vuela
    g.current.rotation.z = 0.5 + Math.sin(t * 0.7) * 0.03 + Math.sin(t * 2.3) * 0.008
  })

  return (
    /*
      Va corrida hacia la izquierda para que caiga DELANTE de la vidriera: una hoja
      contra un fondo oscuro no se ve, y lo que la hace funcionar en la referencia es
      justamente que esta a contraluz contra la zona mas brillante del cuadro.
    */
    // sobre el plano NUEVO del parabrisas: antes estaba en las cotas viejas, que
    // quedaban por encima del cabezal del techo
    <group position={[-0.47, 0.753, -0.321]} rotation={[0.651, 0, 0]} scale={1.5}>
      <group ref={g}>
        <mesh geometry={geo}>
          {/* casi negra: a contraluz una hoja mojada es una silueta, no un objeto verde */}
          <meshStandardMaterial
            color="#06080a"
            roughness={0.55}
            metalness={0}
            side={THREE.DoubleSide}
          />
        </mesh>
        {/* el pecíolo */}
        <mesh position={[0, -0.042, 0]}>
          <planeGeometry args={[0.0022, 0.016]} />
          <meshStandardMaterial color="#141a0c" roughness={0.8} side={THREE.DoubleSide} />
        </mesh>
      </group>
    </group>
  )
}
