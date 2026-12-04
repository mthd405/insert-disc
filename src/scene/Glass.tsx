import { useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { markAsGlass } from './RainMask'

/**
 * Los vidrios y la chapa que se ve desde adentro.
 *
 * Las cotas salen de medir el modelo del Jaguar, no de inventarlas: el borde
 * delantero del techo cae en Z -0.337 a 85 cm del piso, y el tope del tablero en
 * Y 0.632. Entre esos dos puntos hay 30 cm de vidrio con 45 grados de inclinacion,
 * que es lo que corresponde a un deportivo de los 90 y no se parece en nada al
 * parabrisas casi vertical que tenia el proxy.
 *
 * Clave para el efecto de lluvia: los vidrios NO escriben profundidad y van marcados
 * con `markAsGlass`, que los manda a una capa propia. Esa capa es la que le dice al
 * pase de lluvia donde hay vidrio (ver RainMask.tsx). Como la mascara ademas compara
 * profundidades, el vidrio puede ser mas grande que la abertura sin que llueva sobre
 * el pilar A o el espejo: lo que esta delante del vidrio queda seco solo.
 */

const WINDSHIELD = {
  width: 1.5,
  height: 0.42,
  pos: [0, 0.741, -0.444] as [number, number, number],
  tilt: 0.775, // 44.4 grados respecto de la vertical
}

function GlassMaterial({ opacity = 0.05 }: { opacity?: number }) {
  return (
    <meshStandardMaterial
      color="#070a10"
      transparent
      opacity={opacity}
      roughness={0.07}
      metalness={0.92}
      depthWrite={false}
      side={THREE.DoubleSide}
    />
  )
}

/**
 * Los limpiaparabrisas.
 *
 * El ciclo tiene que ser EL MISMO que el del pase de lluvia, porque si la escobilla
 * pasa en un momento y el agua se limpia en otro, el ojo lo descubre al instante: lo
 * que vende el gesto no es la escobilla, es que el agua desaparezca justo debajo de
 * ella. Período y duración viven en `CICLO` y los lee también `Effects.tsx`.
 *
 * Entre pasada y pasada no quedan quietos: vibran apenas con el motor al ralentí.
 */
export const CICLO = { periodo: 9, pasada: 0.75, remojado: 5 }

function Wipers() {
  const izq = useRef<THREE.Group>(null)
  const der = useRef<THREE.Group>(null)

  useFrame((state) => {
    const t = state.clock.elapsedTime
    const tc = t % CICLO.periodo
    let barrido = 0
    if (tc < CICLO.pasada) {
      // la ida: limpia
      barrido = tc / CICLO.pasada
    } else if (tc < CICLO.pasada * 2) {
      // la vuelta: la escobilla regresa a su descanso
      barrido = 1 - (tc - CICLO.pasada) / CICLO.pasada
    }
    // easing: una escobilla arranca y frena, no se mueve a velocidad constante
    const e = barrido * barrido * (3 - 2 * barrido)
    const tiembla = Math.sin(t * 12.1) * 0.0015
    if (izq.current) izq.current.rotation.z = -e * 1.25 + tiembla
    if (der.current) der.current.rotation.z = -e * 1.2 + tiembla
  })

  return (
    <group position={[0, 0.6, -0.62]} rotation={[WINDSHIELD.tilt, 0, 0]}>
      {([
        [-0.46, izq],
        [0.1, der],
      ] as const).map(([x, ref], i) => (
        <group key={i} ref={ref} position={[x, 0.02, 0.012]}>
          {/* el brazo nace en el pivote: por eso la pala va corrida media longitud */}
          <mesh position={[0.26, 0, 0]}>
            <boxGeometry args={[0.52, 0.009, 0.006]} />
            <meshStandardMaterial color="#070708" roughness={0.9} />
          </mesh>
          <mesh position={[0.1, 0, -0.004]}>
            <boxGeometry args={[0.2, 0.006, 0.006]} />
            <meshStandardMaterial color="#0a0a0c" roughness={0.7} metalness={0.3} />
          </mesh>
        </group>
      ))}
    </group>
  )
}

export function Glass() {
  return (
    <group>
      {/* parabrisas */}
      <mesh
        ref={markAsGlass}
        position={WINDSHIELD.pos}
        rotation={[WINDSHIELD.tilt, 0, 0]}
        renderOrder={10}
      >
        <planeGeometry args={[WINDSHIELD.width, WINDSHIELD.height]} />
        <GlassMaterial />
      </mesh>

      {/* ventanillas laterales */}
      {[-1, 1].map((s) => (
        <mesh
          key={s}
          ref={markAsGlass}
          position={[s * 0.76, 0.76, 0.1]}
          rotation={[0, s * Math.PI * 0.5, 0]}
          renderOrder={10}
        >
          <planeGeometry args={[0.8, 0.3]} />
          <GlassMaterial opacity={0.065} />
        </mesh>
      ))}

      {/*
        El capo. Desde el asiento se ve apenas una franja por debajo del parabrisas:
        si ocupa mas, deja de ser un auto y pasa a ser un mostrador. Oscuro y rugoso,
        porque el agua sobre pintura vieja no es un espejo: devuelve el naranja de los
        faroles en manchones, no en reflejos.
      */}
      <mesh position={[0, 0.5, -1.5]} rotation={[-Math.PI / 2 + 0.05, 0, 0]}>
        <planeGeometry args={[1.7, 1.1]} />
        <meshStandardMaterial color="#060708" roughness={0.36} metalness={0.6} />
      </mesh>

      <Wipers />
    </group>
  )
}
