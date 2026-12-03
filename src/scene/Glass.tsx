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

/** Los limpiaparabrisas en reposo, apoyados abajo del parabrisas. */
function Wipers() {
  const group = useRef<THREE.Group>(null)
  useFrame((state) => {
    if (!group.current) return
    group.current.rotation.z = Math.sin(state.clock.elapsedTime * 12.1) * 0.002
  })
  return (
    <group ref={group} position={[0, 0.6, -0.62]} rotation={[WINDSHIELD.tilt, 0, 0]}>
      {[-0.3, 0.32].map((x, i) => (
        <mesh key={x} position={[x, 0.02, 0.01]} rotation={[0, 0, i === 0 ? 0.07 : -0.05]}>
          <boxGeometry args={[0.5, 0.011, 0.007]} />
          <meshStandardMaterial color="#080809" roughness={0.88} />
        </mesh>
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
