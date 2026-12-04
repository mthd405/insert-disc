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
import { CICLO } from './Glass'
import { FilmEffect } from '../shaders/FilmEffect'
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
 *   7. Película  halation, revelado y grano, como el negativo
 */

/* Para el diagnóstico: `?sharpen=0&halation=0` apaga esas partes del pase de película
   sin tocar las demás. Sin parámetro, el valor que está en el código. */
function num(nombre: string, def: number) {
  if (typeof window === 'undefined') return def
  const v = new URLSearchParams(location.search).get(nombre)
  return v === null ? def : parseFloat(v)
}

function Film() {
  const size = useThree((s) => s.size)
  const effect = useMemo(
    () =>
      new FilmEffect({
        halation: num('halation', 1.9),
        radius: 0.0085,
        grain: num('grain', 0.011),
        sharpen: num('sharpen', 0.62),
      }),
    [],
  )
  useEffect(() => {
    effect.setSize(size.width, size.height)
  }, [effect, size.width, size.height])
  return <primitive object={effect} dispose={null} />
}

function RainGlass({ intensity, blur, scatter }: { intensity: number; blur: number; scatter: number }) {
  const camera = useThree((s) => s.camera)
  const size = useThree((s) => s.size)
  const mask = useRainMask()

  const effect = useMemo(() => new RainGlassEffect({ intensity, blur }), [])

  useEffect(() => {
    effect.intensity = intensity
    effect.blurAmount = blur
    effect.scatter = scatter
  }, [effect, intensity, blur, scatter])

  useEffect(() => {
    effect.mask = mask
  }, [effect, mask])

  // el mismo ciclo que mueve las escobillas, importado de Glass para que no se
  // puedan desincronizar por tocar un numero en un solo lado
  useEffect(() => {
    effect.setWipe(CICLO.periodo, CICLO.pasada, CICLO.remojado)
  }, [effect])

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

/**
 * Interruptor de pases, para diagnosticar.
 *
 * `?pases=dof,bloom` deja solo esos dos. Sin el parámetro están todos. Sirve para
 * contestar la única pregunta que importa cuando la imagen se ensucia: cuál de los
 * pases la ensució. Mirando la cadena entera no se puede saber, porque cada pase
 * recibe lo que ensució el anterior.
 */
const PASES: Set<string> | null = (() => {
  if (typeof window === 'undefined') return null
  const p = new URLSearchParams(location.search).get('pases')
  if (p === null) return null
  return new Set(p.split(',').map((s) => s.trim()).filter(Boolean))
})()
const pase = (nombre: string) => PASES === null || PASES.has(nombre)

/* Puntos de foco fijos. Constantes de módulo y no literales adentro del frame:
   crear tres Vector3 por cuadro es basura que el recolector después tiene que juntar. */
const AT_GLOVEBOX = new THREE.Vector3(0.39, 0.58, -0.46)
const AT_VISOR = new THREE.Vector3(-0.33, 1.26, -0.43)
/*
  El foco va en el TABLERO, no en el parabrisas.

  Parece contraintuitivo porque el parabrisas es el sujeto brillante, pero en la
  referencia lo nitido es el interior: se le lee el granulado al tablero y las paletas
  a las rejillas. Enfocando el vidrio, a 1.4 m, el tablero quedaba a 0.9 m y el volante
  a 1.2, los dos fuera de la banda, y la toma se leia a foto desenfocada en vez de a
  interior oscuro. La ciudad, a veinte metros, se deshace igual.
*/
const AT_STREET = new THREE.Vector3(-0.1, 0.60, -0.42)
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
    return { focal: 0.16, bokeh: 15 }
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

  /*
    multisampling 4 y no 8: con dpr en 2 la escena ya se renderiza al doble de
    pixeles, que es supermuestreo de hecho, y el MSAA sobre un target de ese tamano
    se paga caro para una diferencia que no se ve.
  */
  return (
    <EffectComposer multisampling={4} enableNormalPass={false}>
      {/*
        `height` es la resolucion interna del pase de desenfoque. A 700 px el
        remuestreo ablandaba tambien lo que estaba EN foco: el pase compone sobre
        una version reducida de la imagen y ese paso de ida y vuelta cuesta nitidez
        aunque el circulo de confusion sea cero.
      */}
      {pase('dof') && (
        <DepthOfField
          ref={dof as never}
          target={FOCUS_POINT}
          focalLength={lens.focal}
          bokehScale={lens.bokeh}
          height={1024}
        />
      )}
      {/*
        El bloom es lo que convierte la calle en una pared de luz.

        En la referencia el parabrisas es lo mas brillante del cuadro por lejos, y eso
        no sale de tener mas faroles: sale de que el agua sobre el vidrio dispersa cada
        luz en un manchon mucho mas grande que la luz misma. El umbral es bajo a
        proposito para que entren tambien los reflejos sobre el asfalto mojado, que es
        de donde viene la mitad del resplandor.
      */}
      {/*
        El umbral sube de 0.42 a 0.62. A 0.42 entraban al bloom los medios tonos del
        tablero, no solo las luces: el florecido se derramaba sobre los cantos y comia
        microcontraste justo donde hace falta. Ahora florecen las luces y nada mas.
      */}
      {pase('bloom') && (
        <Bloom
          intensity={2.9}
          luminanceThreshold={0.62}
          luminanceSmoothing={0.42}
          mipmapBlur
          radius={0.95}
        />
      )}
      {pase('rain') && (
        <RainGlass
          intensity={view === 'inspect' ? 0.45 : 1}
          blur={view === 'inspect' ? 0.5 : 1}
          scatter={view === 'cabin' && !openDrawer && !consoleOpen ? 1.15 : 0.12}
        />
      )}
      {pase('tone') && <ToneMapping mode={ToneMappingMode.ACES_FILMIC} />}
      {/*
        La aberración cromática va baja y solo en los bordes. Es un desplazamiento
        radial de los canales: pasado cierto punto deja de leerse como lente y
        empieza a leerse como arrastre, que es justo lo que no queremos.
      */}
      {pase('ca') && (
        <ChromaticAberration
          offset={new THREE.Vector2(0.00045, 0.00045)}
          radialModulation
          modulationOffset={0.55}
          blendFunction={BlendFunction.NORMAL}
        />
      )}
      {/*
        Halation y revelado van DESPUÉS del tone mapping, sobre valores ya
        comprimidos: es un proceso de copia, le pasa a la imagen y no a la escena.
        El grano viene adentro del mismo pase, pesado hacia las sombras, así que el
        Noise de antes se fue: dos granos encima del otro se leen a ruido de video.
      */}
      {pase('film') && <Film />}
      {pase('vignette') && <Vignette offset={0.34} darkness={0.5} eskil={false} />}
    </EffectComposer>
  )
}
