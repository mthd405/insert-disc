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
import { useEffect, useMemo } from 'react'
import * as THREE from 'three'
import { RainGlassEffect } from '../shaders/RainGlassEffect'
import { useStore } from '../state/store'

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

  const effect = useMemo(() => new RainGlassEffect({ intensity, blur }), [])

  useEffect(() => {
    effect.intensity = intensity
    effect.blurAmount = blur
  }, [effect, intensity, blur])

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

export function Effects() {
  const view = useStore((s) => s.view)
  const openDrawer = useStore((s) => s.openDrawer)

  // El foco sigue a dónde estás mirando, como el ojo. Mirando la calle, enfoca el
  // parabrisas y la ciudad queda en bokeh; buscando un disco, enfoca los lomos y la
  // calle se deshace. Si quedara fijo, la guantera se vería borrosa justo cuando elegís.
  const focus = useMemo<[number, number, number]>(() => {
    if (view === 'inspect') return [-0.36, 1.06, -0.17]
    if (openDrawer === 'glovebox') return [0.39, 0.58, -0.46]
    if (openDrawer === 'visor') return [-0.33, 1.26, -0.43]
    return [0, 1.05, -1.0]
  }, [view, openDrawer])

  /**
   * Cuánta profundidad entra en foco en cada pose. Valores chicos = banda de foco
   * angosta = todo lo demás deshecho.
   */
  const lens = useMemo(() => {
    if (view === 'inspect') return { focal: 0.05, bokeh: 2.4 }
    if (openDrawer) return { focal: 0.06, bokeh: 2.0 }
    return { focal: 0.013, bokeh: 16 }
  }, [view, openDrawer])

  if (RAW) return null

  return (
    <EffectComposer multisampling={4} enableNormalPass={false}>
      {/*
        El foco está en el parabrisas, no en el infinito. Tablero, volante y gotas quedan
        nítidos; la calle se deshace en bokeh. `focalLength` acá es cuánta profundidad
        entra en foco: si es muy corto se desenfocan hasta los relojes del tablero, que
        están a medio metro de los ojos.
      */}
      {/*
        El bokeh es media escena.

        En las tres referencias que mandó el cliente afuera NO HAY NADA LEGIBLE: la
        calle es un campo de manchones de luz. Eso no se consigue modelando mejor la
        ciudad, se consigue con un foco corto y un bokeh grande. El foco está en el
        parabrisas, así que las gotas quedan nítidas y todo lo que está del otro lado
        del vidrio se deshace. Encima tapa lo que la ciudad tiene de pobre, que es
        justo lo que hace una lente de verdad a f/1.8 de noche.

        Pero el desenfoque no puede ser el mismo en todas las poses. Mirando la calle
        queremos que se deshaga; eligiendo un disco a 25 cm, con ese mismo foco no se
        lee un solo lomo. Un ojo hace lo mismo: no cambia de lente, cambia a qué le
        presta atención y cuánta profundidad acepta.
      */}
      <DepthOfField
        target={focus}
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
