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

/*
  Las cotas salen de medir el modelo, no de estimarlas: `scripts/medir_aberturas.py`
  recorre interior.glb y devuelve el borde delantero del techo y el tope del tablero,
  que son los dos rieles de la abertura.

    riel de arriba (cabezal del techo):  z -0.290, y +0.800
    riel de abajo  (tope del tablero):   z -0.418, y +0.632

  De ahi salen el centro, el largo y la inclinacion. El valor viejo tenia 0.42 de
  alto —el doble de la abertura real, 0.211— y por eso el borde de arriba se metia
  dentro del techo: de ahi las gotas sobre la chapa. Y 1.5 de ancho en una cabina de
  1.45, asi que tambien se pasaba por los costados.
*/
const WINDSHIELD = {
  width: 1.41,
  height: 0.215,
  pos: [0, 0.716, -0.354] as [number, number, number],
  tilt: 0.651, // 37.3 grados respecto de la vertical
}

const VENTANILLA = { x: 0.7, y: 0.845, z: 0.08, largo: 0.78, alto: 0.19 }

/** `?vidrio=1` pinta los vidrios de fucsia opaco, para verificar que calcen. */
const DEBUG_VIDRIO =
  typeof window !== 'undefined' && new URLSearchParams(location.search).has('vidrio')

function GlassMaterial({ opacity = 0.05 }: { opacity?: number }) {
  if (DEBUG_VIDRIO) return <meshBasicMaterial color="#ff00aa" side={THREE.DoubleSide} />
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
    // El barrido baja de 1.25 rad a 0.62: el parabrisas nuevo mide 21 cm de alto,
    // no 42, asi que una escobilla que gira 70 grados se sale del vidrio por arriba
    // y por abajo en vez de barrerlo.
    if (izq.current) izq.current.rotation.z = -e * 0.62 + tiembla
    if (der.current) der.current.rotation.z = -e * 0.6 + tiembla
  })

  return (
    /*
      Al pie del parabrisas NUEVO. El grupo se apoya en el borde de abajo del vidrio,
      calculado desde su centro: bajar media altura a lo largo del plano inclinado.
    */
    <group
      position={[
        0,
        WINDSHIELD.pos[1] - (WINDSHIELD.height / 2) * Math.cos(WINDSHIELD.tilt),
        WINDSHIELD.pos[2] - (WINDSHIELD.height / 2) * Math.sin(WINDSHIELD.tilt),
      ]}
      rotation={[WINDSHIELD.tilt, 0, 0]}
    >
      {([
        [-0.5, izq],
        [0.06, der],
      ] as const).map(([x, ref], i) => (
        <group key={i} ref={ref} position={[x, 0.02, 0.012]}>
          {/* el brazo nace en el pivote: por eso la pala va corrida media longitud */}
          <mesh position={[0.21, 0, 0]}>
            <boxGeometry args={[0.42, 0.008, 0.005]} />
            <meshStandardMaterial color="#070708" roughness={0.9} />
          </mesh>
          <mesh position={[0.08, 0, -0.004]}>
            <boxGeometry args={[0.16, 0.005, 0.005]} />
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

      {/*
        Ventanillas laterales.

        Estaban de 0.61 a 0.91 de alto, o sea que medio vidrio caia POR DEBAJO del
        alfeizar, encima del panel de la puerta: por eso aparecian gotas sobre el
        tapizado. Ahora arrancan en el alfeizar.
      */}
      {[-1, 1].map((s) => (
        <mesh
          key={s}
          ref={markAsGlass}
          position={[s * VENTANILLA.x, VENTANILLA.y, VENTANILLA.z]}
          rotation={[0, s * Math.PI * 0.5, 0]}
          renderOrder={10}
        >
          <planeGeometry args={[VENTANILLA.largo, VENTANILLA.alto]} />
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
