import { RoundedBox } from '@react-three/drei'
import { useFrame } from '@react-three/fiber'
import { useEffect, useMemo, useRef, useState } from 'react'
import * as THREE from 'three'
import { albumById } from '../data/albums'
import { useStore } from '../state/store'

/**
 * El equipo de CD. Un frente DIN de 178 x 50 mm metido en el hueco del tablero:
 * el equipo que se le puso después a un auto del 94, que es lo que pasaba siempre.
 *
 * El display se dibuja en un canvas y se sube como textura. Da el aliasing y el espaciado
 * de un LCD de verdad, y evita depender de una fuente externa.
 */

/*
  DONDE VA EL EQUIPO. Medido, no estimado.

  El modelo trae SU radio dibujada en el tablero —la que Santi marcó en celeste en
  docs/capturas/03-radio-a-reemplazar.png— y el equipo tiene que encastrar ahí. El
  problema es que esa radio no es un objeto con nombre: es un puñado de las 4.660
  islas de geometría sueltas del modelo, y todas las islas de la zona central están
  pegadas entre sí, así que ningún criterio de distancia las separa.

  El camino que sí funciona va al revés: parte de la IMAGEN. `blender/medir_radio.py`
  tira rayos por el rectángulo de píxeles donde se ve la radio en el render de Cycles
  —cuya cámara está definida exactamente, es la misma que la de la escena— y pregunta
  qué geometría hay detrás. Lo que devolvió:

      X  -0.0093 ..  0.1922     ancho  0.2015
      Y   0.4404 ..  0.4946     alto   0.0542
      Z  -0.4354 .. -0.4278     una cara plana en -0.4316

  Contra eso, el equipo estaba en (0.15, 0.502, -0.341): 6 cm corrido a la derecha,
  3,5 cm alto y —lo importante— NUEVE CENTÍMETROS por delante de la cara del tablero.
  O sea que no estaba mal puesto: estaba flotando en el aire delante del tablero. Eso
  explica por qué se veía corrido desde cualquier ángulo.

  El frente va 2 mm por delante de la cara del tablero, como un equipo de verdad
  atornillado en el hueco, y un poco MÁS GRANDE que el hueco original (20,6 x 5,8
  contra 20,15 x 5,42) para que tape por completo la radio dibujada en el modelo, que
  no se puede ocultar por separado. Es lo que hace un frente aftermarket: se come el
  borde del hueco.
*/
const UNIT_X = 0.0915
const UNIT_Y = 0.4675
/* la cara del tablero está en -0.4316; el bisel del equipo sale 14,3 mm del origen
   del grupo, así que el origen va 2 mm más atrás de eso */
const UNIT_Z = -0.4316 - 0.0143 - 0.002
const W = 0.206
const H = 0.058

/*
  Todo lo que va ADENTRO del frente (display, botones, ranura, perilla) está escrito
  en medidas pensadas para un frente de 17,8 cm. Al agrandarlo a 20,6 para que tape el
  hueco del modelo, esas piezas quedaban todas corridas hacia el centro y con el
  frente sobrándoles por los costados.

  Se escala el grupo entero en X e Y, y en Z no: el relieve de los botones y la
  profundidad de la ranura miden lo que miden, no cambian porque el frente sea más
  ancho. Escalar X e Y por igual además mantiene redondas la perilla y las teclas.
*/
const K = W / 0.178

function fmt(s: number) {
  const m = Math.floor(s / 60)
  const r = Math.floor(s % 60)
  return `${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`
}

/** El LCD: verde azulado, dot matrix, con el título corriendo si no entra. */
function useLcdTexture() {
  const canvas = useMemo(() => {
    const c = document.createElement('canvas')
    c.width = 512
    c.height = 144
    return c
  }, [])

  const texture = useMemo(() => {
    const t = new THREE.CanvasTexture(canvas)
    t.colorSpace = THREE.SRGBColorSpace
    t.anisotropy = 4
    return t
  }, [canvas])

  const loadedId = useStore((s) => s.loadedId)
  const power = useStore((s) => s.power)
  const playing = useStore((s) => s.playing)
  const trackIndex = useStore((s) => s.trackIndex)
  const elapsed = useStore((s) => s.elapsed)
  const volume = useStore((s) => s.volume)

  const frame = useRef(0)

  useFrame((state) => {
    frame.current++
    if (frame.current % 3 !== 0) return

    const ctx = canvas.getContext('2d')!
    const W = canvas.width
    const Hh = canvas.height
    const album = albumById(loadedId)

    ctx.fillStyle = '#04120c'
    ctx.fillRect(0, 0, W, Hh)

    if (!power) {
      texture.needsUpdate = true
      return
    }

    const ON = '#6effb0'
    const DIM = 'rgba(110,255,176,0.22)'

    if (!album) {
      ctx.fillStyle = ON
      ctx.font = 'bold 54px "Courier New", monospace'
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillText('NO DISC', W / 2, Hh / 2)
    } else {
      const track = album.tracks[trackIndex]

      // fila de arriba: pista y tiempo
      ctx.fillStyle = ON
      ctx.font = 'bold 40px "Courier New", monospace'
      ctx.textAlign = 'left'
      ctx.textBaseline = 'top'
      ctx.fillText(`TR ${String(trackIndex + 1).padStart(2, '0')}`, 16, 12)
      ctx.textAlign = 'right'
      ctx.fillText(fmt(elapsed), W - 16, 12)

      // el título, corriendo si no entra
      ctx.font = '30px "Courier New", monospace'
      ctx.textAlign = 'left'
      const title = track.title.toUpperCase()
      const tw = ctx.measureText(title).width
      const area = W - 32
      let x = 16
      if (tw > area) {
        const t = state.clock.elapsedTime * 38
        x = 16 - (t % (tw + 70))
      }
      ctx.save()
      ctx.beginPath()
      ctx.rect(16, 56, area, 36)
      ctx.clip()
      ctx.fillStyle = ON
      ctx.fillText(title, x, 58)
      if (tw > area) ctx.fillText(title, x + tw + 70, 58)
      ctx.restore()

      // indicadores de abajo
      ctx.font = 'bold 22px "Courier New", monospace'
      ctx.fillStyle = playing ? ON : DIM
      ctx.fillText('▶', 16, 108)
      ctx.fillStyle = ON
      ctx.fillText('CD', 50, 108)
      ctx.fillStyle = DIM
      ctx.fillText('RPT', 100, 108)
      ctx.fillStyle = album.burned ? ON : DIM
      ctx.fillText('CD-R', 160, 108)

      // barra de volumen
      for (let i = 0; i < 14; i++) {
        ctx.fillStyle = i / 14 < volume ? ON : DIM
        ctx.fillRect(W - 16 - (14 - i) * 14, 110, 9, 18)
      }
    }

    // las líneas de la matriz del LCD, que es lo que lo hace leer como pantalla vieja
    ctx.fillStyle = 'rgba(0,0,0,0.30)'
    for (let y = 0; y < Hh; y += 3) ctx.fillRect(0, y, W, 1)

    texture.needsUpdate = true
  })

  return texture
}

function Button({
  position,
  size = [0.014, 0.009],
  label,
  onClick,
  hint,
  active,
}: {
  position: [number, number, number]
  size?: [number, number]
  label?: string
  onClick: () => void
  hint: string
  active?: boolean
}) {
  const [hovered, setHovered] = useState(false)
  const setHover = useStore((s) => s.setHover)

  return (
    <group position={position}>
      <RoundedBox
        args={[size[0], size[1], 0.005]}
        radius={0.0015}
        smoothness={2}
        onClick={(e) => {
          e.stopPropagation()
          onClick()
        }}
        onPointerOver={(e) => {
          e.stopPropagation()
          setHovered(true)
          setHover(hint)
        }}
        onPointerOut={() => {
          setHovered(false)
          setHover(null)
        }}
      >
        <meshStandardMaterial
          color={hovered ? '#34343e' : '#1a1a20'}
          roughness={0.52}
          metalness={0.1}
          emissive={active ? '#2a6a48' : '#000000'}
          emissiveIntensity={active ? 0.25 : 0}
        />
      </RoundedBox>
      {label && (
        <mesh position={[0, 0, 0.0028]}>
          <planeGeometry args={[size[0] * 0.6, size[1] * 0.45]} />
          <meshBasicMaterial color={hovered ? '#6fbe92' : '#35493e'} transparent opacity={0.8} />
        </mesh>
      )}
    </group>
  )
}

/**
 * La boca de la ranura, EN COORDENADAS DE MUNDO.
 *
 * Se exporta desde acá y no se escribe a mano del otro lado porque es un punto que
 * depende de dónde esté el equipo: la ranura está a (-0.028, -0.015) del centro del
 * frente. Teniéndola escrita en dos lados, mover el equipo dejaba el blanco del
 * arrastre donde estaba antes, y el disco no entraba en ningún lado.
 */
export const RANURA = new THREE.Vector3(
  UNIT_X - 0.028 * K,
  UNIT_Y - 0.015 * K,
  UNIT_Z + 0.0146,
)

export function HeadUnit() {
  const lcd = useLcdTexture()

  const power = useStore((s) => s.power)
  const playing = useStore((s) => s.playing)
  const loadedId = useStore((s) => s.loadedId)
  const inspectId = useStore((s) => s.inspectId)
  const volume = useStore((s) => s.volume)
  const togglePower = useStore((s) => s.togglePower)
  const togglePlay = useStore((s) => s.togglePlay)
  const next = useStore((s) => s.next)
  const prev = useStore((s) => s.prev)
  const eject = useStore((s) => s.eject)
  const load = useStore((s) => s.load)
  const setVolume = useStore((s) => s.setVolume)
  const setHover = useStore((s) => s.setHover)

  const knob = useRef<THREE.Group>(null)
  useFrame(() => {
    if (knob.current) knob.current.rotation.z = -volume * Math.PI * 1.4 + Math.PI * 0.7
  })

  // el disco asoma de la ranura un momento cuando entra
  const [inserting, setInserting] = useState(0)
  useEffect(() => {
    if (!loadedId) return
    setInserting(1)
    const t = setTimeout(() => setInserting(0), 1100)
    return () => clearTimeout(t)
  }, [loadedId])

  return (
    <group position={[UNIT_X, UNIT_Y, UNIT_Z]} scale={[K, K, 1]}>
      {/* carcasa */}
      <RoundedBox args={[W / K, H / K, 0.016]} radius={0.003} smoothness={3} position={[0, 0, 0.004]}>
        <meshStandardMaterial color="#0c0c10" roughness={0.45} metalness={0.3} />
      </RoundedBox>

      {/* el bisel plateado del frente, muy de equipo aftermarket */}
      <RoundedBox
        args={[W / K - 0.004, H / K - 0.004, 0.003]}
        radius={0.002}
        smoothness={3}
        position={[0, 0, 0.0128]}
      >
        <meshStandardMaterial color="#2a2a30" roughness={0.34} metalness={0.75} />
      </RoundedBox>

      {/* display */}
      <mesh position={[-0.028, 0.009, 0.0146]}>
        <planeGeometry args={[0.1, 0.021]} />
        {/*
          El display va con toneMapped activo y opacidad baja. Con toneMapped={false}
          el LCD se saltea el ACES y queda en verde puro saturado, que a 30 cm del
          tablero mancha media consola. Un LCD de equipo viejo es tenue: se lee porque
          todo lo demas esta oscuro, no porque brille.
        */}
        <meshBasicMaterial map={lcd} transparent opacity={0.34} />
      </mesh>
      {/* el vidrio del display */}
      <mesh position={[-0.028, 0.009, 0.0152]}>
        <planeGeometry args={[0.104, 0.024]} />
        <meshPhysicalMaterial
          color="#0a1410"
          transparent
          opacity={0.25}
          roughness={0.12}
          metalness={0.2}
        />
      </mesh>

      {/* ranura del CD */}
      <group
        onClick={(e) => {
          e.stopPropagation()
          if (inspectId) load(inspectId)
        }}
        onPointerOver={(e) => {
          e.stopPropagation()
          setHover(inspectId ? 'Meter el disco' : loadedId ? 'Hay un disco adentro' : 'Ranura del CD')
        }}
        onPointerOut={() => setHover(null)}
      >
        <mesh position={[-0.028, -0.015, 0.0146]}>
          <planeGeometry args={[0.112, 0.004]} />
          <meshStandardMaterial color="#030304" roughness={1} />
        </mesh>
        {/* el fieltro de la ranura */}
        <mesh position={[-0.028, -0.015, 0.0143]}>
          <planeGeometry args={[0.112, 0.0055]} />
          <meshStandardMaterial color="#17171a" roughness={1} />
        </mesh>
      </group>

      {/* el disco entrando, apenas un segundo */}
      {inserting > 0 && (
        <mesh position={[-0.028, -0.013, 0.012]}>
          <planeGeometry args={[0.1, 0.012]} />
          <meshStandardMaterial color="#c9ced6" metalness={0.9} roughness={0.2} />
        </mesh>
      )}

      {/* perilla de volumen */}
      <group
        position={[0.062, 0.006, 0.014]}
        onWheel={(e) => {
          setVolume(volume - Math.sign(e.deltaY) * 0.06)
        }}
        onClick={(e) => {
          e.stopPropagation()
          togglePower()
        }}
        onPointerOver={(e) => {
          e.stopPropagation()
          setHover(power ? 'Apagar · rueda para el volumen' : 'Encender')
        }}
        onPointerOut={() => setHover(null)}
      >
        <mesh rotation={[Math.PI / 2, 0, 0]}>
          <cylinderGeometry args={[0.012, 0.0125, 0.009, 24]} />
          <meshStandardMaterial color="#17171d" roughness={0.38} metalness={0.45} />
        </mesh>
        <group ref={knob} position={[0, 0, 0.005]}>
          <mesh position={[0, 0.008, 0]}>
            <boxGeometry args={[0.0018, 0.007, 0.001]} />
            <meshBasicMaterial color={power ? '#45a877' : '#222'} />
          </mesh>
        </group>
      </group>

      {/* botones de transporte */}
      <Button
        position={[0.0255, -0.0145, 0.0146]}
        label="prev"
        hint="Tema anterior"
        onClick={prev}
      />
      <Button
        position={[0.0445, -0.0145, 0.0146]}
        label="play"
        hint={playing ? 'Pausa' : 'Reproducir'}
        onClick={togglePlay}
        active={playing}
      />
      <Button
        position={[0.0635, -0.0145, 0.0146]}
        label="next"
        hint="Tema siguiente"
        onClick={next}
      />
      <Button
        position={[0.0445, 0.019, 0.0146]}
        size={[0.012, 0.007]}
        hint="Expulsar el disco"
        onClick={eject}
      />

      {/* presets 1 a 6, decorativos como en todo equipo */}
      {Array.from({ length: 6 }).map((_, i) => (
        <mesh key={i} position={[-0.072 + i * 0.0168, -0.0215, 0.0146]}>
          <boxGeometry args={[0.012, 0.004, 0.003]} />
          <meshStandardMaterial color="#17171c" roughness={0.5} metalness={0.2} />
        </mesh>
      ))}
    </group>
  )
}
