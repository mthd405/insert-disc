import { useFrame, useThree } from '@react-three/fiber'
import { useMemo, useRef } from 'react'
import * as THREE from 'three'
import { useStore } from '../state/store'

/**
 * Luz.
 *
 * De noche y bajo la lluvia casi no hay luz propia: todo lo que ilumina la cabina viene
 * de afuera y es prestado. Un farol de sodio naranja arriba a la izquierda, el cartel rojo
 * del hotel a la derecha, el rebote del asfalto mojado, y el display del stereo.
 * Nada de luces "de relleno": lo que no está iluminado tiene que quedar negro.
 */

/**
 * Sonda de entorno: captura la ciudad una vez y la usa como reflejo para todos los
 * materiales. Es lo que hace que el tablero y la caja del CD devuelvan los neones de
 * verdad en vez de un gris plano. Se captura una sola vez porque la ciudad no cambia
 * lo suficiente como para pagar seis renders por frame.
 */
function EnvironmentProbe() {
  const gl = useThree((s) => s.gl)
  const scene = useThree((s) => s.scene)
  const frames = useRef(0)
  const done = useRef(false)

  const { rt, cam } = useMemo(() => {
    const rt = new THREE.WebGLCubeRenderTarget(256, {
      generateMipmaps: true,
      minFilter: THREE.LinearMipmapLinearFilter,
    })
    const cam = new THREE.CubeCamera(0.2, 120, rt)
    cam.position.set(0, 1.1, -0.2)
    return { rt, cam }
  }, [])

  useFrame(() => {
    if (done.current) return
    frames.current++
    // esperamos unos frames a que todo esté construido y las texturas subidas
    if (frames.current < 25) return
    const prev = scene.environment
    scene.environment = null
    cam.update(gl, scene)
    scene.environment = rt.texture
    // Ojo con este numero: la sonda captura la ciudad ENTERA, asi que cada vez que
    // se agrega algo brillante afuera, el interior se aclara solo. Con la vidriera
    // nueva, 0.95 pintaba de naranja hasta el techo.
    scene.environmentIntensity = 0.5
    if (prev) prev.dispose?.()
    done.current = true
  })

  return null
}

/** El display del stereo tira su propia luz sobre el tablero y la palanca. */
function HeadUnitGlow() {
  const light = useRef<THREE.PointLight>(null)
  const power = useStore((s) => s.power)
  const playing = useStore((s) => s.playing)

  useFrame((state) => {
    if (!light.current) return
    const t = state.clock.elapsedTime
    // Un display alumbra el tablero que tiene AL LADO, no el auto entero. Con el
    // equipo en el centro del tablero y el apoyabrazos a 30 cm, cualquier valor por
    // encima de 0.1 pinta de verde la consola, la tapa y la palanca. Ya me paso dos
    // veces: es el error mas facil de cometer con una luz puntual en un espacio chico.
    const target = power ? (playing ? 0.055 : 0.04) : 0
    // el display de un equipo viejo no es estable, late apenas
    const flick = power ? 1 + Math.sin(t * 7.3) * 0.03 + Math.sin(t * 23.1) * 0.015 : 1
    light.current.intensity += (target * flick - light.current.intensity) * 0.08
  })

  return (
    <pointLight
      ref={light}
      position={[0.15, 0.52, -0.28]}
      color="#4fe39a"
      intensity={0}
      distance={0.3}
      decay={2}
    />
  )
}

/**
 * El plafón del techo.
 *
 * Es la única luz propia del auto y funciona como en uno de verdad: tenue, cálida,
 * cae desde arriba y adelante, y no alcanza para iluminar la cabina entera — apenas
 * te deja leer lo que tenés en la mano y deja el resto en penumbra. Esa penumbra es
 * el punto: un interior de noche bien iluminado se ve a escenario.
 *
 * Se prende sola al mirar un disco, que es lo que uno hace de verdad, y queda prendida
 * si además tocás el plafón.
 */
function DomeLight() {
  const light = useRef<THREE.PointLight>(null)
  const dome = useStore((s) => s.dome)
  const view = useStore((s) => s.view)
  const openDrawer = useStore((s) => s.openDrawer)
  // se prende sola cuando vas a buscar un disco o cuando lo tenés en la mano:
  // es exactamente el momento en que uno estira la mano y toca el plafón
  const on = dome || view === 'inspect' || openDrawer !== null

  useFrame((_, dt) => {
    if (!light.current) return
    // una lamparita de plafón tarda un instante en llegar a su brillo, no es un LED
    const k = 1 - Math.pow(0.0005, dt)
    light.current.intensity += ((on ? 0.17 : 0) - light.current.intensity) * k
  })

  return (
    <pointLight
      ref={light}
      /*
        A ras del techo DE ESTE auto. Estaba a 1.345 m, que era el techo del proxy;
        en el Jaguar el techo esta a 0.95 y la luz quedaba literalmente afuera, arriba
        de la chapa. Por eso el CD en la mano salia negro.
      */
      position={[-0.1, 0.9, 0.1]}
      color="#ffcf96"
      intensity={0}
      distance={1.7}
      decay={2}
    />
  )
}

export function Lighting() {
  return (
    <>
      {/*
        La neblina de lluvia. El color es el del cielo cerca del horizonte, no un gris
        neutro: así los edificios lejanos se funden con las nubes en vez de recortarse
        contra ellas.
      */}
      <fogExp2 attach="fog" args={['#15110e', 0.017]} />

      {/*
        El cielo nublado de una ciudad de noche nunca es negro: es naranja sucio.
        Los valores son bajos a propósito. Un interior de auto de noche está casi
        a oscuras: lo único que entra es lo que se cuela por los vidrios. Subir el
        ambiente "para que se vea" es exactamente lo que delata un render.
      */}
      {/*
        Ni hemisférica ni ambiente.
        
        Las dos se fueron cuando entró la luz horneada. Una luz ambiente es una
        mentira: aclara todo por igual, incluido el fondo de la guantera y la cara de
        abajo del tablero, que en un auto de noche están negras. El lightmap hace el
        trabajo bien, con rebotes de verdad calculados en Cycles.

        Queda una hemisférica mínima, casi homeopática, solo para los objetos que NO
        están horneados: las cajas de CD, que se mueven, y el disco en la mano. Sin
        ella esos salen en negro absoluto en cuanto se alejan de una luz.
      */}
      <hemisphereLight args={['#1b2436', '#2a160c', 0.022]} />

      {/* el farol de sodio que cae sobre el auto desde arriba a la izquierda */}
      <spotLight
        position={[-1.6, 6.4, -9]}
        angle={0.95}
        penumbra={0.9}
        intensity={54}
        distance={30}
        decay={2}
        color="#ff9640"
        target-position={[0, 0, -2]}
      />

      {/* rebote frío desde la calle mojada hacia el interior */}
      <pointLight position={[-2.2, 0.4, -3]} color="#2e5a86" intensity={26} distance={11} decay={2} />

      <HeadUnitGlow />
      <DomeLight />
      <EnvironmentProbe />
    </>
  )
}
