import { RoundedBox } from '@react-three/drei'
import { useFrame } from '@react-three/fiber'
import { useRef } from 'react'
import * as THREE from 'three'
import { surfaces, tile } from '../shaders/surfaces'
import { useStore } from '../state/store'

/**
 * Interior proxy de un auto de gama media argentina del 94 (referencia: Renault 19).
 *
 * Son cajas redondeadas, no un modelo. A esta luz la silueta es casi todo lo que se lee,
 * así que lo que importa acá son las PROPORCIONES, no el detalle. Están medidas de verdad:
 * techo a 1.35 m, ojos del conductor a 1.12, volante de 38 cm, DIN del stereo a 0.76.
 * Cuando entre el GLTF de Blender, reemplaza este archivo entero y nada más.
 *
 * Ejes: el auto mira hacia -Z. +X es la derecha del conductor. Y=0 es el piso.
 */

/**
 * Los materiales del interior.
 *
 * Acá está la diferencia entre un blockout y un interior. Un color plano y una
 * rugosidad constante hacen que cualquier pieza se lea como el polígono que es: no
 * tiene con qué devolver la luz distinto en cada milímetro, y cuando pasa un auto y
 * barre la cabina con los faros, la superficie entera se aclara de golpe y por igual.
 *
 * Con relieve pasa lo contrario: el mismo barrido recorre el grano del vinilo, la
 * trama de la tela y los bucles de la alfombra, y cada uno responde a su manera. Los
 * mapas salen de `shaders/surfaces.ts`, derivados de mapas de altura.
 *
 * Se arman en el primer acceso, no al importar el módulo, porque necesitan canvas.
 */
function buildMats() {
  const s = surfaces()
  return {
    dash: {
      color: '#0c0c10',
      roughness: 0.82,
      metalness: 0,
      normalMap: s.vinyl.normal,
      normalScale: [0.85, 0.85],
      roughnessMap: s.vinyl.roughness,
    },
    // la tapa del tablero junta polvo: es horizontal y nadie la limpia nunca
    dashTop: {
      color: '#0e0e13',
      roughness: 0.9,
      metalness: 0,
      normalMap: s.vinyl.normal,
      normalScale: [0.6, 0.6],
      roughnessMap: s.dustRough,
    },
    plastic: {
      color: '#0e0e12',
      roughness: 0.66,
      metalness: 0,
      normalMap: s.plastic.normal,
      normalScale: [0.7, 0.7],
      roughnessMap: s.plastic.roughness,
    },
    cloth: {
      color: '#ffffff', // el color lo pone el mapa jaspeado, no el material
      roughness: 0.96,
      metalness: 0,
      map: s.cloth.map,
      normalMap: s.cloth.normal,
      normalScale: [1.1, 1.1],
      roughnessMap: s.cloth.roughness,
    },
    headliner: {
      color: '#1b1b21',
      roughness: 0.99,
      metalness: 0,
      normalMap: s.headliner.normal,
      normalScale: [0.8, 0.8],
      roughnessMap: s.headliner.roughness,
    },
    carpet: {
      color: '#070709',
      roughness: 1,
      metalness: 0,
      normalMap: s.carpet.normal,
      normalScale: [1.3, 1.3],
      roughnessMap: s.carpet.roughness,
    },
    leather: {
      color: '#0b0b0e',
      roughness: 0.6,
      metalness: 0,
      normalMap: s.leather.normal,
      normalScale: [1.0, 1.0],
      roughnessMap: s.leather.roughness,
    },
    rubber: {
      color: '#09090c',
      roughness: 0.92,
      metalness: 0,
      normalMap: tile(s.plastic.normal, 40),
      normalScale: [0.9, 0.9],
    },
    chrome: { color: '#6a6a72', roughness: 0.32, metalness: 0.9 },
    glassTint: { color: '#05070b', roughness: 0.2, metalness: 0 },
  } as const
}

let _mats: ReturnType<typeof buildMats> | null = null
/** Proxy para que `MAT.dash` siga funcionando pero sin construir nada al importar. */
const MAT = new Proxy({} as ReturnType<typeof buildMats>, {
  get: (_t, k: string) => (_mats ??= buildMats())[k as keyof ReturnType<typeof buildMats>],
})

/**
 * El tablero está partido en piezas y no es un bloque entero por una razón concreta:
 * la guantera necesita un hueco de verdad. Con un bloque macizo, la tapa se abría y
 * atrás había tablero sólido. Las medidas del hueco son las de GloveBox.tsx.
 */
function Dash() {
  // el vano de la guantera, en coordenadas del auto
  const GX0 = 0.19
  const GX1 = 0.65
  const GY0 = 0.45
  const GY1 = 0.71

  return (
    <group>
      {/* bloque del tablero, lado del conductor: entero */}
      <RoundedBox args={[0.84, 0.5, 0.5]} radius={0.05} smoothness={3} position={[-0.34, 0.6, -0.6]}>
        <meshStandardMaterial {...MAT.dash} />
      </RoundedBox>

      {/* lado del acompañante: solo el marco alrededor del vano */}
      <RoundedBox args={[0.68, 0.84 - GY1, 0.5]} radius={0.03} smoothness={2} position={[0.42, (GY1 + 0.84) / 2, -0.6]}>
        <meshStandardMaterial {...MAT.dash} />
      </RoundedBox>
      <RoundedBox args={[0.68, GY0 - 0.35, 0.5]} radius={0.03} smoothness={2} position={[0.42, (0.35 + GY0) / 2, -0.6]}>
        <meshStandardMaterial {...MAT.dash} />
      </RoundedBox>
      {([[0.08, GX0], [GX1, 0.76]] as const).map(([a, b]) => (
        <RoundedBox
          key={a}
          args={[b - a, GY1 - GY0, 0.5]}
          radius={0.025}
          smoothness={2}
          position={[(a + b) / 2, (GY0 + GY1) / 2, -0.6]}
        >
          <meshStandardMaterial {...MAT.dash} />
        </RoundedBox>
      ))}

      {/* tapa superior, inclinada hacia la base del parabrisas */}
      <RoundedBox
        args={[1.52, 0.1, 0.58]}
        radius={0.035}
        smoothness={3}
        position={[0, 0.92, -0.66]}
        rotation={[-0.19, 0, 0]}
      >
        <meshStandardMaterial {...MAT.dashTop} />
      </RoundedBox>

      {/* la capota sobre el instrumental: la curva que define el tablero de esta época */}
      <group position={[-0.38, 0.93, -0.42]}>
        <RoundedBox args={[0.56, 0.1, 0.3]} radius={0.045} smoothness={4} rotation={[-0.3, 0, 0]}>
          <meshStandardMaterial {...MAT.dashTop} />
        </RoundedBox>
      </group>

      {/* rejillas de ventilación: tres ranuras a cada lado */}
      <Vents position={[-0.72, 0.74, -0.34]} />
      <Vents position={[0.72, 0.74, -0.34]} />
    </group>
  )
}

function Vents({ position }: { position: [number, number, number] }) {
  return (
    <group position={position}>
      <RoundedBox args={[0.16, 0.11, 0.04]} radius={0.012} smoothness={2}>
        <meshStandardMaterial color="#09090c" roughness={0.5} />
      </RoundedBox>
      {[-0.03, 0, 0.03].map((y) => (
        <mesh key={y} position={[0, y, 0.021]}>
          <boxGeometry args={[0.14, 0.008, 0.005]} />
          <meshStandardMaterial color="#1e1e24" roughness={0.45} metalness={0.3} />
        </mesh>
      ))}
    </group>
  )
}

/** Velocímetro y cuentavueltas, con esa luz verde azulada de tablero viejo. */
function InstrumentCluster() {
  const needle = useRef<THREE.Group>(null)
  const power = useStore((s) => s.power)

  useFrame((state) => {
    if (!needle.current) return
    // la aguja del cuentavueltas tiembla apenas, como un motor al ralentí
    const t = state.clock.elapsedTime
    const idle = Math.sin(t * 11.3) * 0.012 + Math.sin(t * 7.1) * 0.008
    needle.current.rotation.z = -0.9 + idle
  })

  const glow = power ? 1 : 0.25

  return (
    <group position={[-0.38, 0.8, -0.37]} rotation={[-0.22, 0, 0]}>
      {/* fondo del tablero */}
      <mesh position={[0, 0, -0.01]}>
        <boxGeometry args={[0.46, 0.2, 0.02]} />
        <meshStandardMaterial color="#060608" roughness={0.9} />
      </mesh>

      {/* los dos relojes */}
      {[-0.1, 0.1].map((x, i) => (
        <group key={x} position={[x, 0, 0.002]}>
          <mesh>
            <circleGeometry args={[0.075, 48]} />
            <meshStandardMaterial
              color="#0a0f0c"
              emissive="#1d4a33"
              emissiveIntensity={0.5 * glow}
              roughness={0.9}
            />
          </mesh>
          {/* marcas */}
          {Array.from({ length: 9 }).map((_, k) => {
            const a = Math.PI * 0.75 - (k / 8) * Math.PI * 1.5
            return (
              <mesh
                key={k}
                position={[Math.cos(a) * 0.058, Math.sin(a) * 0.058, 0.003]}
                rotation={[0, 0, a]}
              >
                <planeGeometry args={[0.012, 0.003]} />
                <meshBasicMaterial color="#7fe3b0" transparent opacity={0.65 * glow} />
              </mesh>
            )
          })}
          {i === 1 && (
            <group ref={needle} position={[0, 0, 0.004]}>
              <mesh position={[0.028, 0, 0]}>
                <planeGeometry args={[0.058, 0.004]} />
                <meshBasicMaterial color="#ff5a3c" transparent opacity={0.85 * glow} />
              </mesh>
            </group>
          )}
        </group>
      ))}
    </group>
  )
}

function SteeringWheel() {
  const wheel = useRef<THREE.Group>(null)
  useFrame((state) => {
    if (!wheel.current) return
    // el auto está en marcha al ralentí: todo vibra un pelito
    wheel.current.position.y = Math.sin(state.clock.elapsedTime * 13.7) * 0.0008
  })

  return (
    <group ref={wheel} position={[-0.38, 0.76, -0.26]} rotation={[-0.38, 0, 0]}>
      {/* aro */}
      <mesh>
        <torusGeometry args={[0.185, 0.018, 24, 96]} />
        <meshStandardMaterial {...MAT.leather} />
      </mesh>
      {/* dos rayos, como corresponde a la época */}
      {[-1, 1].map((s) => (
        <mesh key={s} position={[s * 0.095, -0.03, 0.012]} rotation={[0, 0, s * 0.35]}>
          <boxGeometry args={[0.17, 0.028, 0.016]} />
          <meshStandardMaterial {...MAT.plastic} />
        </mesh>
      ))}
      {/* cubo central */}
      <mesh position={[0, -0.02, 0.018]}>
        <cylinderGeometry args={[0.055, 0.055, 0.03, 24]} />
        <meshStandardMaterial color="#0d0d11" roughness={0.65} />
      </mesh>
      {/* columna de dirección */}
      <mesh position={[0, -0.02, 0.1]} rotation={[Math.PI / 2, 0, 0]}>
        <cylinderGeometry args={[0.035, 0.045, 0.22, 16]} />
        <meshStandardMaterial {...MAT.plastic} />
      </mesh>
      {/* palanca de luces */}
      <mesh position={[-0.13, -0.05, 0.06]} rotation={[0, 0, 0.25]}>
        <capsuleGeometry args={[0.009, 0.1, 4, 8]} />
        <meshStandardMaterial {...MAT.plastic} />
      </mesh>
    </group>
  )
}

function CenterConsole() {
  return (
    <group>
      {/* túnel central: queda por debajo del tablero para no taparle el frente al stereo */}
      <RoundedBox args={[0.3, 0.42, 0.3]} radius={0.025} smoothness={3} position={[0, 0.38, -0.2]}>
        <meshStandardMaterial {...MAT.plastic} />
      </RoundedBox>

      {/* controles de clima, en el tablero justo debajo del stereo */}
      <group position={[0, 0.63, -0.345]}>
        {[-0.08, 0, 0.08].map((x) => (
          <mesh key={x} position={[x, 0, 0.01]} rotation={[Math.PI / 2, 0, 0]}>
            <cylinderGeometry args={[0.022, 0.024, 0.022, 20]} />
            <meshStandardMaterial color="#14141a" roughness={0.45} />
          </mesh>
        ))}
        {/* la franja azul/rojo de temperatura */}
        <mesh position={[0.08, 0.045, 0.004]}>
          <planeGeometry args={[0.07, 0.008]} />
          <meshBasicMaterial color="#c0392b" transparent opacity={0.5} />
        </mesh>
        <mesh position={[-0.08, 0.045, 0.004]}>
          <planeGeometry args={[0.07, 0.008]} />
          <meshBasicMaterial color="#2a6fb0" transparent opacity={0.5} />
        </mesh>
      </group>

      {/* palanca de cambios */}
      <group position={[0.02, 0.42, 0.04]}>
        <mesh position={[0, 0.08, 0]} rotation={[-0.12, 0, 0]}>
          <cylinderGeometry args={[0.012, 0.016, 0.2, 12]} />
          <meshStandardMaterial {...MAT.chrome} roughness={0.5} />
        </mesh>
        <mesh position={[0, 0.19, -0.015]}>
          <sphereGeometry args={[0.035, 20, 16]} />
          <meshStandardMaterial color="#0c0c10" roughness={0.42} />
        </mesh>
        {/* fuelle */}
        <mesh position={[0, 0.0, 0.01]}>
          <coneGeometry args={[0.07, 0.1, 16, 1, true]} />
          <meshStandardMaterial {...MAT.cloth} side={THREE.DoubleSide} />
        </mesh>
      </group>

      {/* freno de mano */}
      <mesh position={[0.02, 0.34, 0.26]} rotation={[-0.5, 0, 0]}>
        <capsuleGeometry args={[0.016, 0.2, 4, 10]} />
        <meshStandardMaterial color="#0a0a0d" roughness={0.6} />
      </mesh>
    </group>
  )
}

function Seats() {
  const Seat = ({ x }: { x: number }) => (
    <group position={[x, 0, 0.42]}>
      {/* banquina */}
      <RoundedBox args={[0.5, 0.14, 0.5]} radius={0.06} smoothness={3} position={[0, 0.42, 0]}>
        <meshStandardMaterial {...MAT.cloth} />
      </RoundedBox>
      {/* respaldo */}
      <RoundedBox
        args={[0.5, 0.66, 0.16]}
        radius={0.06}
        smoothness={3}
        position={[0, 0.78, 0.26]}
        rotation={[0.14, 0, 0]}
      >
        <meshStandardMaterial {...MAT.cloth} />
      </RoundedBox>
      {/* apoyacabeza */}
      <RoundedBox args={[0.24, 0.16, 0.1]} radius={0.04} smoothness={3} position={[0, 1.17, 0.31]}>
        <meshStandardMaterial {...MAT.cloth} />
      </RoundedBox>
    </group>
  )
  return (
    <>
      <Seat x={-0.38} />
      <Seat x={0.38} />
    </>
  )
}

function Doors() {
  const Door = ({ s }: { s: number }) => (
    <group position={[s * 0.78, 0, -0.1]}>
      {/* panel */}
      <RoundedBox args={[0.06, 0.62, 1.1]} radius={0.03} smoothness={3} position={[0, 0.62, 0]}>
        <meshStandardMaterial {...MAT.plastic} />
      </RoundedBox>
      {/* inserto de tela */}
      <mesh position={[-s * 0.032, 0.6, 0]} rotation={[0, s * Math.PI * 0.5, 0]}>
        <planeGeometry args={[0.78, 0.3]} />
        <meshStandardMaterial {...MAT.cloth} />
      </mesh>
      {/* apoyabrazos */}
      <RoundedBox args={[0.1, 0.07, 0.4]} radius={0.025} smoothness={3} position={[-s * 0.02, 0.76, 0.08]}>
        <meshStandardMaterial {...MAT.plastic} />
      </RoundedBox>
      {/* manija */}
      <mesh position={[-s * 0.04, 0.84, -0.22]}>
        <boxGeometry args={[0.03, 0.025, 0.12]} />
        <meshStandardMaterial {...MAT.chrome} />
      </mesh>
      {/* manivela de la ventanilla */}
      <mesh position={[-s * 0.045, 0.7, 0.1]} rotation={[0, 0, Math.PI / 2]}>
        <cylinderGeometry args={[0.012, 0.012, 0.05, 10]} />
        <meshStandardMaterial color="#141418" roughness={0.5} />
      </mesh>
      {/* parlante en la puerta: por acá sale la música */}
      <mesh position={[-s * 0.031, 0.38, -0.3]} rotation={[0, s * Math.PI * 0.5, 0]}>
        <circleGeometry args={[0.065, 24]} />
        <meshStandardMaterial color="#0a0a0c" roughness={0.95} />
      </mesh>
    </group>
  )
  return (
    <>
      <Door s={-1} />
      <Door s={1} />
    </>
  )
}

/**
 * La cápsula oscura que encierra todo.
 *
 * Son paneles sueltos y no una caja cerrada a propósito: una caja taparía el parabrisas
 * y las ventanillas con una pared negra. Lo que queda abierto es exactamente el vidrio.
 */
function Shell() {
  const wall = { color: '#070709', roughness: 0.95 } as const
  const X = 0.86
  const BELT = 0.96 // línea de cintura: de acá para arriba es vidrio

  return (
    <group>
      {/* laterales por debajo de las ventanillas */}
      {[-1, 1].map((s) => (
        <mesh key={`low${s}`} position={[s * X, BELT / 2, 0.3]} rotation={[0, s * Math.PI * 0.5, 0]}>
          <planeGeometry args={[2.6, BELT]} />
          <meshStandardMaterial {...wall} side={THREE.DoubleSide} />
        </mesh>
      ))}

      {/* laterales por encima, solo donde NO hay ventanilla */}
      {[-1, 1].map((s) => (
        <group key={`hi${s}`}>
          <mesh position={[s * X, 1.19, -0.76]} rotation={[0, s * Math.PI * 0.5, 0]}>
            <planeGeometry args={[0.5, 0.46]} />
            <meshStandardMaterial {...wall} side={THREE.DoubleSide} />
          </mesh>
          <mesh position={[s * X, 1.19, 0.98]} rotation={[0, s * Math.PI * 0.5, 0]}>
            <planeGeometry args={[1.24, 0.46]} />
            <meshStandardMaterial {...wall} side={THREE.DoubleSide} />
          </mesh>
        </group>
      ))}

      {/* mampara del motor, por debajo del tablero */}
      <mesh position={[0, 0.48, -0.88]}>
        <planeGeometry args={[1.72, 0.96]} />
        <meshStandardMaterial {...wall} side={THREE.DoubleSide} />
      </mesh>

      {/* asientos traseros y luneta */}
      <mesh position={[0, 0.7, 1.58]}>
        <planeGeometry args={[1.72, 1.45]} />
        <meshStandardMaterial {...wall} side={THREE.DoubleSide} />
      </mesh>

      {/* techo de pana, un poco más claro para que se note arriba */}
      <mesh position={[0, 1.4, 0.1]} rotation={[Math.PI / 2, 0, 0]}>
        <planeGeometry args={[1.6, 1.9]} />
        <meshStandardMaterial {...MAT.headliner} side={THREE.DoubleSide} />
      </mesh>
      {/* luz de cortesía apagada */}
      <mesh position={[0, 1.385, -0.2]} rotation={[Math.PI / 2, 0, 0]}>
        <planeGeometry args={[0.1, 0.05]} />
        <meshStandardMaterial color="#2a2a28" roughness={0.6} />
      </mesh>
      {/* alfombra */}
      <mesh position={[0, 0.02, 0.2]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[1.5, 1.8]} />
        <meshStandardMaterial {...MAT.carpet} />
      </mesh>
    </group>
  )
}

function RearviewMirror() {
  return (
    <group position={[0.04, 1.26, -0.58]} rotation={[0.08, 0.1, 0]}>
      <RoundedBox args={[0.24, 0.07, 0.03]} radius={0.012} smoothness={3}>
        <meshStandardMaterial color="#0d0d11" roughness={0.5} />
      </RoundedBox>
      <mesh position={[0, 0, 0.017]}>
        <planeGeometry args={[0.21, 0.052]} />
        <meshStandardMaterial color="#13161c" roughness={0.08} metalness={0.95} />
      </mesh>
      {/* el arbolito aromatizante, que no puede faltar */}
      <group position={[0, -0.1, 0.01]} rotation={[0, 0, 0.1]}>
        <mesh>
          <planeGeometry args={[0.001, 0.08]} />
          <meshBasicMaterial color="#222" />
        </mesh>
        <mesh position={[0, -0.075, 0]}>
          <coneGeometry args={[0.035, 0.085, 3]} />
          <meshStandardMaterial color="#1d4d2a" roughness={0.9} side={THREE.DoubleSide} />
        </mesh>
      </group>
    </group>
  )
}

export function CarInterior() {
  return (
    <group>
      <Shell />
      <Dash />
      <InstrumentCluster />
      <SteeringWheel />
      <CenterConsole />
      <Seats />
      <Doors />
      <RearviewMirror />
    </group>
  )
}
