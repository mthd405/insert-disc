import { Environment, Lightformer } from '@react-three/drei'
import { useFrame, useThree } from '@react-three/fiber'
import { useEffect, useRef } from 'react'
import * as THREE from 'three'
import { INSPECT_ANCHOR, INSPECT_TILT } from '../scene/DriverCamera'
import { FOCUS_POINT } from '../scene/focus'
import { useInspectAlbum, useStore } from '../state/store'
import { JewelCase } from './JewelCase'

/**
 * El CD en la mano.
 *
 * Arrastrando se gira en los dos ejes, con tope en el cabeceo para que nunca quede de
 * canto perfecto y "desaparezca". Si lo soltás, sigue girando un poco y frena: esa inercia
 * es la diferencia entre sentir un objeto y mover un control.
 *
 * Cuando nadie lo toca hay un vaivén mínimo, como el pulso de una mano. No es decoración:
 * es lo que hace que el arcoíris del disco se mueva y se note que es difracción real.
 */

export function InspectView() {
  const album = useInspectAlbum()
  const view = useStore((s) => s.view)
  const caseOpen = useStore((s) => s.caseOpen)
  const flipped = useStore((s) => s.caseFlipped)
  const setHover = useStore((s) => s.setHover)

  const gl = useThree((s) => s.gl)

  const group = useRef<THREE.Group>(null)
  const rot = useRef({ yaw: 0, pitch: 0 })
  const vel = useRef({ yaw: 0, pitch: 0 })
  const dragging = useRef(false)
  const last = useRef({ x: 0, y: 0 })
  const appear = useRef(0)

  const active = view === 'inspect' && !!album

  // al agarrar un disco nuevo, arranca derecho
  useEffect(() => {
    if (active) {
      rot.current.yaw = -0.5
      rot.current.pitch = 0.22
      vel.current.yaw = 0
      vel.current.pitch = 0
      appear.current = 0
    }
  }, [album?.id, active])

  useEffect(() => {
    if (!active) return
    const el = gl.domElement

    const down = (e: PointerEvent) => {
      dragging.current = true
      last.current = { x: e.clientX, y: e.clientY }
      el.style.cursor = 'grabbing'
    }
    const move = (e: PointerEvent) => {
      if (!dragging.current) return
      const dx = e.clientX - last.current.x
      const dy = e.clientY - last.current.y
      last.current = { x: e.clientX, y: e.clientY }
      vel.current.yaw = dx * 0.009
      vel.current.pitch = dy * 0.009
      rot.current.yaw += vel.current.yaw
      rot.current.pitch += vel.current.pitch
    }
    const up = () => {
      dragging.current = false
      el.style.cursor = ''
    }

    el.addEventListener('pointerdown', down)
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
    return () => {
      el.removeEventListener('pointerdown', down)
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
      el.style.cursor = ''
    }
  }, [active, gl])

  useEffect(() => {
    if (active) setHover('Arrastrá para girarlo')
    else setHover(null)
  }, [active, setHover])

  useFrame((state, dt) => {
    const g = group.current
    if (!g) return

    const k = 1 - Math.pow(0.004, dt)
    appear.current += ((active ? 1 : 0) - appear.current) * k * 0.8

    if (!active && appear.current < 0.01) {
      g.visible = false
      return
    }
    g.visible = true

    if (!dragging.current) {
      // inercia: sigue girando y frena solo
      rot.current.yaw += vel.current.yaw
      rot.current.pitch += vel.current.pitch
      vel.current.yaw *= Math.pow(0.02, dt)
      vel.current.pitch *= Math.pow(0.02, dt)
    }

    // tope en el cabeceo: nunca se pone de canto
    rot.current.pitch = THREE.MathUtils.clamp(rot.current.pitch, -1.0, 1.0)

    const t = state.clock.elapsedTime
    const sway = dragging.current ? 0 : 1
    const breathYaw = Math.sin(t * 0.55) * 0.045 * sway
    const breathPitch = Math.sin(t * 0.78 + 1.1) * 0.03 * sway

    const flipTarget = flipped ? Math.PI : 0
    // el flip se suma al giro manual, no lo pisa
    const a = appear.current

    g.position.set(
      INSPECT_ANCHOR.x,
      INSPECT_ANCHOR.y - (1 - a) * 0.16,
      INSPECT_ANCHOR.z + (1 - a) * 0.08,
    )
    g.scale.setScalar(0.82 + a * 0.18)

    /*
      Le decimos al desenfoque dónde está la caja, de verdad y cada frame.
      El grupo cuelga de la raíz de la escena, así que su posición local ya es la de
      mundo. Antes el foco apuntaba a una constante y la caja, que entra desde abajo
      con animación, quedaba un par de centímetros fuera del plano enfocado: salía
      blanda ella y nítida la ciudad.
    */
    FOCUS_POINT.copy(g.position)

    const flipNow = g.userData.flip ?? 0
    const nextFlip = flipNow + (flipTarget - flipNow) * k * 0.7
    g.userData.flip = nextFlip

    g.rotation.set(
      INSPECT_TILT + rot.current.pitch + breathPitch,
      rot.current.yaw + nextFlip + breathYaw,
      Math.sin(t * 0.41) * 0.02 * sway,
    )
  })

  if (!album) return null

  return (
    <>
      {active && <InspectEnvironment />}
      <InspectLight on={active} />
      <group ref={group}>
        <JewelCase album={album} open={caseOpen ? 1 : 0} quality="high" />
      </group>
    </>
  )
}

/**
 * El entorno reflejado mientras mirás un disco.
 *
 * El problema: el resto de la escena usa como environment una sonda que captura la
 * ciudad, y la ciudad de noche es casi negra. Un plástico brillante reflejando negro
 * no se ve como plástico, se ve como cartón pintado — no tiene nada que devolver.
 *
 * Acá lo reemplazamos por un set armado a mano, que es lo que haría un fotógrafo de
 * producto: tres fuentes, cada una con su excusa física adentro del auto. Lo que de
 * verdad importa es la TERCERA, la franja finita y fuerte: es la que dibuja la línea
 * de luz que recorre los biseles de 0,35 mm de la caja cuando la girás. Sin una
 * fuente chica y dura, un bisel no tiene con qué existir.
 *
 * `frames={1}` lo hornea una sola vez. Al salir de inspect el componente se
 * desmonta y drei devuelve la sonda de la ciudad.
 */
function InspectEnvironment() {
  return (
    <Environment frames={1} resolution={256} environmentIntensity={1.0}>
      {/* el plafón del techo: cálido, ancho y desde arriba */}
      <Lightformer
        form="rect"
        intensity={2.4}
        color="#ffcf96"
        scale={[2.2, 0.7, 1]}
        position={[0, 3.2, 0.6]}
        rotation={[Math.PI / 2, 0, 0]}
      />
      {/* el parabrisas: una franja fría y grande que entra de frente */}
      <Lightformer
        form="rect"
        intensity={0.85}
        color="#7fa6d8"
        scale={[4, 2.2, 1]}
        position={[0, 0.4, -3.4]}
        rotation={[0, 0, 0]}
      />
      {/* el farol de la esquina por la ventanilla: chico y duro, el que dibuja el bisel */}
      <Lightformer
        form="rect"
        intensity={7}
        color="#fff2e0"
        scale={[0.1, 1.6, 1]}
        position={[-2.6, 1.6, -0.6]}
        rotation={[0, -Math.PI / 2, 0]}
      />
    </Environment>
  )
}

/**
 * Luz para mirar el disco.
 *
 * El grueso lo hace el plafón del techo, que se prende solo al agarrar un disco: es la
 * luz que usarías de verdad. Acá quedan solamente dos apoyos muy bajos y con excusa
 * física: el naranja del farol de la esquina entrando por la ventanilla, y un punto
 * chiquito que es el que hace brillar el plástico al girarlo. Sin un specular duro una
 * caja de CD parece de cartón, pero si se suben, el disco deja de verse "a la luz de la
 * lamparita" y pasa a verse de estudio, que es justo lo que no queremos.
 */
function InspectLight({ on }: { on: boolean }) {
  const key = useRef<THREE.PointLight>(null)
  const fill = useRef<THREE.PointLight>(null)
  const spec = useRef<THREE.PointLight>(null)

  useFrame((_, dt) => {
    const k = 1 - Math.pow(0.02, dt)
    const t = on ? 1 : 0
    if (key.current) key.current.intensity += (t * 0.2 - key.current.intensity) * k
    if (fill.current) fill.current.intensity += (t * 0.07 - fill.current.intensity) * k
    if (spec.current) spec.current.intensity += (t * 0.16 - spec.current.intensity) * k
  })

  return (
    <group>
      <pointLight
        ref={key}
        position={[-0.63, 0.92, 0.80]}
        color="#ffb877"
        intensity={0}
        distance={0.9}
        decay={2}
      />
      <pointLight
        ref={fill}
        position={[-0.14, 0.66, 0.44]}
        color="#7fa6d8"
        intensity={0}
        distance={0.9}
        decay={2}
      />
      <pointLight
        ref={spec}
        position={[-0.30, 0.95, 0.95]}
        color="#ffffff"
        intensity={0}
        distance={0.55}
        decay={2}
      />
    </group>
  )
}
