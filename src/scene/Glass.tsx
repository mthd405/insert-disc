import { useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'

/**
 * Los vidrios y la chapa que se ve desde adentro.
 *
 * Clave para el efecto de lluvia: los vidrios NO escriben profundidad (depthWrite=false).
 * El pase de lluvia en post usa el depth buffer para saber qué píxeles están "del otro lado
 * del vidrio" y distorsionar solo esos. Si el parabrisas escribiera depth, las gotas
 * taparían también el tablero y se rompería todo.
 *
 * De noche el vidrio no es invisible: te devuelve el reflejo del interior. Por eso
 * metalness alta y roughness baja, para que agarre el environment map de la cabina.
 */

const WINDSHIELD = {
  width: 1.44,
  height: 0.56,
  pos: [0, 1.15, -0.73] as [number, number, number],
  tilt: 0.658, // 37.7° respecto de la vertical
}

function GlassMaterial({ opacity = 0.055 }: { opacity?: number }) {
  return (
    <meshStandardMaterial
      color="#070a10"
      transparent
      opacity={opacity}
      roughness={0.08}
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
    // tiemblan con el motor
    group.current.rotation.z = Math.sin(state.clock.elapsedTime * 12.1) * 0.002
  })
  return (
    <group ref={group} position={[0, 0.93, -0.9]} rotation={[WINDSHIELD.tilt, 0, 0]}>
      {[-0.34, 0.36].map((x, i) => (
        <mesh key={x} position={[x, 0.03, 0.012]} rotation={[0, 0, i === 0 ? 0.08 : -0.06]}>
          <boxGeometry args={[0.56, 0.012, 0.008]} />
          <meshStandardMaterial color="#0a0a0c" roughness={0.85} />
        </mesh>
      ))}
    </group>
  )
}

export function Glass() {
  return (
    <group>
      {/* parabrisas */}
      <mesh position={WINDSHIELD.pos} rotation={[WINDSHIELD.tilt, 0, 0]} renderOrder={10}>
        <planeGeometry args={[WINDSHIELD.width, WINDSHIELD.height]} />
        <GlassMaterial />
      </mesh>

      {/* ventanillas laterales */}
      {[-1, 1].map((s) => (
        <mesh
          key={s}
          position={[s * 0.8, 1.14, -0.05]}
          rotation={[0, s * Math.PI * 0.5, 0]}
          renderOrder={10}
        >
          <planeGeometry args={[0.92, 0.4]} />
          <GlassMaterial opacity={0.07} />
        </mesh>
      ))}

      {/* luneta trasera, apenas insinuada */}
      <mesh position={[0, 1.16, 1.5]} rotation={[-0.5, 0, 0]} renderOrder={10}>
        <planeGeometry args={[1.3, 0.5]} />
        <GlassMaterial opacity={0.09} />
      </mesh>

      {/* pilares A: el marco que encuadra la escena */}
      {[-1, 1].map((s) => (
        <mesh
          key={s}
          position={[s * 0.73, 1.16, -0.65]}
          rotation={[WINDSHIELD.tilt, s * 0.13, s * 0.1]}
        >
          <boxGeometry args={[0.1, 0.62, 0.07]} />
          <meshStandardMaterial color="#0c0c10" roughness={0.78} />
        </mesh>
      ))}

      {/* marco superior del parabrisas */}
      <mesh position={[0, 1.37, -0.56]} rotation={[WINDSHIELD.tilt, 0, 0]}>
        <boxGeometry args={[1.5, 0.07, 0.05]} />
        <meshStandardMaterial color="#0d0d11" roughness={0.8} />
      </mesh>

      {/* zócalo del parabrisas, con los limpiaparabrisas */}
      <mesh position={[0, 0.915, -0.91]} rotation={[WINDSHIELD.tilt, 0, 0]}>
        <boxGeometry args={[1.5, 0.06, 0.06]} />
        <meshStandardMaterial color="#0b0b0e" roughness={0.85} />
      </mesh>
      <Wipers />

      {/*
        El capó. Desde el asiento se ve apenas una franja: si ocupa más, deja de ser un auto
        y pasa a ser un mostrador. Oscuro y rugoso, porque el agua sobre pintura vieja no
        es un espejo — devuelve el naranja de los faroles en manchones, no en reflejos.
      */}
      <mesh position={[0, 0.845, -1.42]} rotation={[-Math.PI / 2 + 0.06, 0, 0]}>
        <planeGeometry args={[1.62, 1.0]} />
        <meshStandardMaterial color="#070809" roughness={0.34} metalness={0.62} />
      </mesh>
    </group>
  )
}
