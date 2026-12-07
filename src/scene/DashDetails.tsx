import { useFrame } from '@react-three/fiber'
import { useRef } from 'react'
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
 * LA HOJA EN EL VIDRIO SE FUE (doc 12, F). Venia de la referencia, a contraluz contra
 * la vidriera; en la escena se leia como una mancha negra pegada al lado del
 * retrovisor, no como un accidente de la lluvia.
 */

/**
 * Los testigos del tablero. Posiciones sobre la cara del instrumental ya medida.
 *
 * Doc 10, A3: iban a 4-5,5 de intensidad, muy por encima del umbral del bloom (0,8 de
 * luminancia). Un punto de dos milimetros con ese valor florecia en una estrella
 * deshilachada, quieta, que el grano de pelicula volvia ruidosa: se leia a destello de
 * lente sobre una fuente que no tiene brillo para tenerlo. Ahora quedan por debajo del
 * umbral —el rojo puro a 1,6 da 0,34 de luminancia— y son lo que son: puntitos rojos
 * saturados, sin halo.
 */
const LEDS: { p: [number, number, number]; c: [number, number, number]; parpadeo?: number }[] = [
  { p: [0.1, 0.458, -0.345], c: [1.6, 0.07, 0.04] },
  { p: [0.128, 0.458, -0.345], c: [1.3, 0.3, 0.03] },
  { p: [0.2, 0.47, -0.343], c: [1.5, 0.06, 0.03], parpadeo: 0.42 },
  { p: [-0.5, 0.468, -0.398], c: [1.4, 0.07, 0.04] },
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
