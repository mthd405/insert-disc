import {
  Bloom,
  ChromaticAberration,
  DepthOfField,
  EffectComposer,
  Noise,
  ToneMapping,
  Vignette,
} from '@react-three/postprocessing'
import { useFrame, useThree } from '@react-three/fiber'
import { BlendFunction, ToneMappingMode } from 'postprocessing'
import { useEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import { RainGlassEffect } from '../shaders/RainGlassEffect'
import { useStore } from '../state/store'
import { FOCUS_POINT } from './focus'
import { useRainMask } from './RainMask'

/**
 * La cadena de post-procesado. Acá se define más del look que en toda la geometría junta.
 *
 * El orden importa y no es arbitrario:
 *   1. DOF       el desenfoque óptico, sobre la escena limpia
 *   2. Bloom     las luces florecen, como en un lente sucio de verdad
 *   3. Lluvia    las gotas deforman las luces YA florecidas. Si fuera al revés,
 *                cada gota se vería como mugre en vez de multiplicar los faroles
 *   4. ACES      recién acá se comprime el rango
 *   5. CA        aberración solo en los bordes del cuadro
 *   6. Viñeta
 *   7. Grano     lo último, como el negativo
 */

function RainGlass({ intensity, blur }: { intensity: number; blur: number }) {
  const camera = useThree((s) => s.camera)
  const size = useThree((s) => s.size)
  const mask = useRainMask()

  const effect = useMemo(() => new RainGlassEffect({ intensity, blur }), [])

  useEffect(() => {
    effect.intensity = intensity
    effect.blurAmount = blur
  }, [effect, intensity, blur])

  useEffect(() => {
    effect.mask = mask
  }, [effect, mask])

  useEffect(() => {
    effect.setSize(size.width, size.height)
  }, [effect, size.width, size.height])

  useFrame(() => {
    effect.syncCamera(camera as THREE.PerspectiveCamera)
  })

  return <primitive object={effect} dispose={null} />
}

/** ?raw=1 apaga todo el post. Sirve para ver qué está pasando de verdad en la escena. */
const RAW = typeof window !== 'undefined' && new URLSearchParams(location.search).has('raw')

/* Puntos de foco fijos. Constantes de módulo y no literales adentro del frame:
   crear tres Vector3 por cuadro es basura que el recolector después tiene que juntar. */
const AT_GLOVEBOX = new THREE.Vector3(0.39, 0.58, -0.46)
const AT_VISOR = new THREE.Vector3(-0.33, 1.26, -0.43)
const AT_STREET = new THREE.Vector3(0, 0.74, -0.45)
const AT_CONSOLE = new THREE.Vector3(-0.022, 0.39, 0.09)

export function Effects() {
  const view = useStore((s) => s.view)
  const openDrawer = useStore((s) => s.openDrawer)
  const consoleOpen = useStore((s) => s.consoleOpen)
  const dof = useRef<{ target: THREE.Vector3 } | null>(null)

  /**
   * Cuánta profundidad entra en foco en cada pose. Valores chicos = banda de foco
   * angosta = todo lo demás deshecho.
   *
   * Mirando la calle queremos que se deshaga: en las referencias afuera no hay nada
   * legible, es un campo de manchones de luz, y eso no se consigue modelando mejor la
   * ciudad sino con foco corto y bokeh grande. Eligiendo un disco a 25 cm, con ese
   * mismo foco no se lee un solo lomo, así que la banda se abre. Un ojo hace lo mismo:
   * no cambia de lente, cambia a qué le presta atención.
   */
  const lens = useMemo(() => {
    if (view === 'inspect') return { focal: 0.03, bokeh: 5 }
    if (consoleOpen) return { focal: 0.05, bokeh: 2.4 }
    if (openDrawer) return { focal: 0.06, bokeh: 2 }
    /*
      El foco va en el parabrisas y la banda tiene que ser lo bastante ancha como
      para que el tablero y el volante entren nitidos. En la referencia el interior
      esta en foco y lo unico deshecho es la calle; con la banda angosta que habia
      antes, el volante salia blando y la toma se leia a foto desenfocada en vez de
      a interior oscuro.
    */
    return { focal: 0.055, bokeh: 9 }
  }, [view, openDrawer, consoleOpen])

  /*
    El punto de foco se escribe cada frame, no por props.

    En inspect lo publica el propio JewelCase con su posición real de mundo
    (`FOCUS_POINT`), así el foco lo sigue mientras entra, respira y lo girás. Con un
    punto fijo la caja salía blanda y la ciudad nítida, que es justo lo contrario de
    lo que pasa cuando mirás algo a veinte centímetros.
  */
  useFrame(() => {
    if (!dof.current) return
    if (view === 'inspect') dof.current.target = FOCUS_POINT
    else if (consoleOpen) dof.current.target = AT_CONSOLE
    else if (openDrawer === 'glovebox') dof.current.target = AT_GLOVEBOX
    else if (openDrawer === 'visor') dof.current.target = AT_VISOR
    else dof.current.target = AT_STREET
  })

  if (RAW) return null

  return (
    <EffectComposer multisampling={4} enableNormalPass={false}>
      <DepthOfField
        ref={dof as never}
        target={FOCUS_POINT}
        focalLength={lens.focal}
        bokehScale={lens.bokeh}
        height={700}
      />
      <Bloom
        intensity={1.9}
        luminanceThreshold={0.6}
        luminanceSmoothing={0.4}
        mipmapBlur
        radius={0.9}
      />
      <RainGlass intensity={view === 'inspect' ? 0.45 : 1} blur={view === 'inspect' ? 0.5 : 1} />
      <ToneMapping mode={ToneMappingMode.ACES_FILMIC} />
      <ChromaticAberration
        offset={new THREE.Vector2(0.0007, 0.0007)}
        radialModulation
        modulationOffset={0.42}
        blendFunction={BlendFunction.NORMAL}
      />
      <Vignette offset={0.36} darkness={0.52} eskil={false} />
      <Noise opacity={0.042} premultiply blendFunction={BlendFunction.OVERLAY} />
    </EffectComposer>
  )
}
