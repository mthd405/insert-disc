import {
  Bloom,
  DepthOfField,
  EffectComposer,
  N8AO,
  Noise,
  ToneMapping,
  Vignette,
} from '@react-three/postprocessing'
import { useFrame, useThree } from '@react-three/fiber'
import { EffectPass, ToneMappingMode } from 'postprocessing'
import { useEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import { CICLO } from './Glass'
import { AireEffect } from '../shaders/AireEffect'
import { ContornoEffect } from '../shaders/ContornoEffect'
import { useHoverMask } from './HoverMask'
import { FilmEffect } from '../shaders/FilmEffect'
import { RainGlassEffect } from '../shaders/RainGlassEffect'
import { useStore } from '../state/store'
import { FOCUS_POINT } from './focus'
import { useRainMask } from './RainMask'
import { useAjustes } from '../state/calidad'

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
        // La halacion baja de 1.9 a 0.5. A 1.9 cada luz de la calle tenia un halo
        // rojo que cruzaba medio cuadro y se apoyaba sobre el tablero; se leia a
        // filtro, no a pelicula. En la referencia el sangrado rojo esta, pero es un
        // tinte alrededor del cartel, no una capa sobre toda la toma.
        halation: num('halation', 0.5),
        radius: 0.0085,
        grain: num('grain', 0.009),
        tono: num('tono', 1),
      }),
    [],
  )
  useEffect(() => {
    effect.setSize(size.width, size.height)
  }, [effect, size.width, size.height])
  return <primitive object={effect} dispose={null} />
}

/**
 * El aire (doc 11, punto 3): el halo de cada farol en la neblina y el velo frio de la
 * distancia. Ver `src/shaders/AireEffect.ts`. `?aireh=` mueve el halo, `?aired=` la
 * densidad del velo y `?airec=` el polvo de la cabina.
 */
function Aire() {
  const camera = useThree((s) => s.camera)
  const effect = useMemo(
    () => new AireEffect({ halo: num('aireh', 1), densidad: num('aired', 0.035), cabina: num('airec', 1) }),
    [],
  )
  /*
    En un pase PROPIO, y no suelto como los demas efectos.

    Suelto, el compositor lo fundia en un mismo pase con el desenfoque, que viene
    despues. Y el desenfoque arma su version borrosa de la imagen que ENTRA al pase
    —sin aire— y en la calle, que es toda desenfoque, eso es lo unico que queda: el
    aire desaparecia entero afuera. Encerrado en su EffectPass, el desenfoque recibe
    la imagen ya con aire.
  */
  const pase = useMemo(() => new EffectPass(camera, effect), [camera, effect])
  useEffect(() => () => pase.dispose(), [pase])
  useEffect(() => {
    if (import.meta.env.DEV && typeof window !== 'undefined') {
      ;(window as unknown as Record<string, unknown>).__aire = effect
    }
  }, [effect])
  useFrame(() => {
    effect.syncCamera(camera as THREE.PerspectiveCamera)
  })
  return <primitive object={pase} dispose={null} />
}

/**
 * El contorno del hover. Ver `src/shaders/ContornoEffect.ts` y `scene/HoverMask.tsx`.
 *
 * Los fundidos y la mascara se llevan en HoverMask.tsx y se dibujan desde el `update`
 * del efecto, durante el render del compositor (ronda 19, doc 08 bloque A).
 */
function Contorno() {
  const size = useThree((s) => s.size)
  const dpr = useThree((s) => s.viewport.dpr)
  const camera = useThree((s) => s.camera)
  const mascara = useHoverMask()
  const effect = useMemo(() => new ContornoEffect(), [])

  /*
    El efecto queda a mano en desarrollo desde un EFECTO y no desde el `useMemo`: en
    modo estricto React invoca el render DOS VECES y se queda con una de las dos
    instancias. Un `useEffect` corre en el commit, una sola vez y sobre la viva.
  */
  useEffect(() => {
    effect.mask = mascara.rt.texture
    effect.mascara = mascara
    effect.camara = camera
    if (import.meta.env.DEV && typeof window !== 'undefined') {
      ;(window as unknown as Record<string, unknown>).__contorno = effect
    }
  }, [effect, mascara, camera])

  useEffect(() => {
    effect.setMaskSize(Math.floor(size.width * dpr), Math.floor(size.height * dpr), dpr)
  }, [effect, size.width, size.height, dpr])

  return <primitive object={effect} dispose={null} />
}

/**
 * Cuanta mugre tiene el vidrio por dentro. Se compara con `?mugre=0`.
 *
 * 0,5 porque es un auto de veinte anios con el que nadie tuvo cuidado, pero la mugre
 * NO puede competir con el agua: lo que se ve tiene que ser lluvia y, abajo de la
 * lluvia, un vidrio que nunca se limpio del lado de adentro.
 */
const MUGRE = (() => {
  const v = num('mugre', 1)
  // ?mugre=ver enciende la salida de medicion y no es un numero
  return Number.isFinite(v) ? v : 1
})()

function RainGlass({ intensity, blur, scatter }: { intensity: number; blur: number; scatter: number }) {
  const camera = useThree((s) => s.camera)
  const size = useThree((s) => s.size)
  const mask = useRainMask()

  const effect = useMemo(() => {
    const e = new RainGlassEffect({ intensity, blur, mugre: MUGRE })
    // a mano desde la consola: es lo que permite encender la salida de medicion de
    // gotas y mover sus numeros sin recargar. Ver el bloque C de docs/05.
    if (import.meta.env.DEV && typeof window !== 'undefined') {
      ;(window as unknown as Record<string, unknown>).__lluvia = e
    }
    return e
  }, [])

  useEffect(() => {
    effect.intensity = intensity
    effect.blurAmount = blur
    effect.scatter = scatter
  }, [effect, intensity, blur, scatter])

  useEffect(() => {
    effect.mask = mask
  }, [effect, mask])

  /*
    El azulejo de gotas, calculado con scripts/gotas_tile.py (antes blender/gotas_tile.py).

    NoColorSpace: es una normal y un espesor, no un color; pasado por sRGB la
    pendiente de cada gota saldria torcida. Y con mipmaps y anisotropico, que aca no
    son un lujo: sobre el vidrio hay 1,2 px de pantalla por milimetro y en la textura
    hay diez, asi que se lee casi siempre achicada, y el parabrisas se mira muy de
    costado.
  */
  const gl = useThree((s) => s.gl)
  useEffect(() => {
    let vivo = true
    new THREE.TextureLoader().load('/textures/gotas.png', (t) => {
      if (!vivo) return
      t.colorSpace = THREE.NoColorSpace
      t.wrapS = t.wrapT = THREE.RepeatWrapping
      t.anisotropy = Math.min(4, gl.capabilities.getMaxAnisotropy())
      t.needsUpdate = true
      // a la placa ya, detras del logo de carga: no en el primer cuadro con lluvia
      gl.initTexture(t)
      effect.tile = t
    })
    return () => {
      vivo = false
    }
  }, [effect, gl])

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
const AT_CONSOLE = new THREE.Vector3(-0.022, 0.39, 0.23)

/*
  DOC 12: EL DESENFOQUE EN LA CABINA TIENE QUE SER MUY SUTIL.

  El pase que calcula cuanto se desenfoca cada pixel usa una rampa suave desde el
  foco: a mitad de la banda ya da medio bokeh. Elevandola al cuadrado, lo que esta
  cerca del foco (toda la cabina) casi no se toca y lo lejano llega igual al maximo.
  Se parchea el shader una sola vez por efecto: el componente de React puede
  rearmarlo, y entonces se vuelve a parchear.
*/
const parcheados = new WeakSet<object>()
const RAMPA = 'float magnitude=smoothstep(0.0,focusRange,abs(signedDistance));'
function cocAlCuadrado(efecto: object) {
  if (parcheados.has(efecto)) return
  parcheados.add(efecto)
  const m = (efecto as { cocMaterial?: THREE.ShaderMaterial }).cocMaterial
  if (!m || !m.fragmentShader.includes(RAMPA)) return
  m.fragmentShader = m.fragmentShader.replace(RAMPA, RAMPA + 'magnitude*=magnitude;')
  m.needsUpdate = true
}

export function Effects() {
  const view = useStore((s) => s.view)
  const openDrawer = useStore((s) => s.openDrawer)
  const consoleOpen = useStore((s) => s.consoleOpen)
  const dof = useRef<{ target: THREE.Vector3 } | null>(null)
  // lo que entra segun el nivel de calidad (state/calidad.ts): la normal o la minima
  const aj = useAjustes()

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
    /*
      G1: EN LA MANO VA NITIDO ENTERO.

      Estaba en 0.03 de banda con bokeh 5, que es una banda de tres centimetros: la
      caja mide doce de alto y esta inclinada, asi que la mitad caia fuera de foco y
      la portada se leia blanda. El documento es explicito —"nitido entero, sin
      desenfoque"— y tiene razon por un motivo que no es tecnico: cuando uno levanta
      un objeto para mirarlo, el ojo lo enfoca ENTERO. El desenfoque de fondo lo pone
      la distancia a la calle, que son veinte metros, y para eso con un bokeh chico
      alcanza y sobra.
    */
    if (view === 'inspect') return { focal: 0.32, bokeh: 1.6 }
    /*
      DOC 12, nota de Santi: "en el exterior esta bien hacer todo blureado pero en el
      interior del auto tiene que ser muy sutil". Con 5 y 6 cm de banda, lo que rodea
      la consola o la guantera abierta salia deshecho y la toma se leia a foto
      desenfocada. La banda se abre a 30 cm: lo que esta a mano queda nitido y lo
      unico que se va es lo lejano.
    */
    if (consoleOpen) return { focal: 0.3, bokeh: 2.4 }
    if (openDrawer) return { focal: 0.3, bokeh: 2 }
    /*
      El foco va en el parabrisas y la banda tiene que ser lo bastante ancha como
      para que el tablero y el volante entren nitidos. En la referencia el interior
      esta en foco y lo unico deshecho es la calle; con la banda angosta que habia
      antes, el volante salia blando y la toma se leia a foto desenfocada en vez de
      a interior oscuro.
    */
    /*
      El foco pasa de 0.16 a 0.80 y el bokeh de 15 a 14.

      Estaba al reves de la referencia: el interior salia blando y la calle a medio
      enfocar. Con una banda de 0.16 el tablero entero quedaba fuera de foco, porque
      la cabina ocupa de 30 cm a metro y medio y eso no entra en una banda angosta.
      Con 0.80 la cabina entera queda nitida —se leen las paletas de las rejillas y
      las agujas— y la ciudad, a veinte metros, se deshace igual en manchones. Que es
      exactamente el contraste de 01-referencia-nitidez.png: adentro nitido, afuera
      destruido.
    */
    /*
      DOC 12: DE 0,8 A 3,5, Y LA CURVA AL CUADRADO (ver mas abajo, cocAlCuadrado).

      El circulo de confusion de postprocessing es smoothstep(0, banda, |d - foco|), y
      es simetrico: con el foco en el tablero (1,15 m) y una banda de 0,8, el volante a
      55 cm y la puerta a 35 ya estaban a 0,6 y 0,8 m del foco, o sea casi al maximo
      del bokeh de 14 px. El interior cercano se veia blando y la imagen entera
      parecia fuera de foco. Con 3,5 m de banda y la curva al cuadrado la puerta da
      0,02 (un cuarto de pixel), un auto a cuatro metros 0,8 y la calle, a veinte, 1:
      adentro nitido, afuera deshecho.
    */
    return { focal: num('focal', 3.5), bokeh: num('bokeh', 14) }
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
    cocAlCuadrado(dof.current)
    if (view === 'inspect') dof.current.target = FOCUS_POINT
    else if (consoleOpen) dof.current.target = AT_CONSOLE
    else if (openDrawer === 'glovebox') dof.current.target = AT_GLOVEBOX
    else if (openDrawer === 'visor') dof.current.target = AT_VISOR
    else dof.current.target = AT_STREET
  })

  if (RAW) return null

  /*
    multisampling en CERO, y no es por costo: N8AO no funciona con MSAA.

    El sintoma es categorico —el cuadro entero sale negro en cuanto hay un efecto
    despues de la oclusion— y la causa es que el pase de oclusion necesita LEER la
    textura de profundidad del buffer de entrada, y la profundidad de un target
    multimuestreado no se puede leer como una textura comun. Con los pases sueltos no
    se ve: `?pases=ao` anda, porque no hay nadie despues que lea el resultado.

    Lo que se pierde es poco. Con dpr en 2 la escena ya se renderiza al doble de
    pixeles, que es supermuestreo de hecho, y en una toma que es casi toda superficie
    oscura y continua casi no hay bordes de alto contraste donde el MSAA haga falta.
    Los que hay —el canto del tablero contra el parabrisas— los resuelve el
    supermuestreo.
  */
  return (
    <EffectComposer multisampling={0} enableNormalPass={false}>
      {/*
        `height` es la resolucion interna del pase de desenfoque. Sube a 1440: el
        pase compone sobre una version reducida de la imagen y, con el lienzo a 1600
        de ancho, a 1024 ese ida y vuelta ablandaba tambien lo que estaba EN foco,
        aunque el circulo de confusion fuera cero.
      */}
      {/*
        Oclusión ambiental en tiempo real, PRIMERA de la cadena.

        Va primera porque es lo único que mira la geometría: trabaja con profundidad y
        normales, así que necesita la imagen antes de que el desenfoque la ablande y
        antes de que el florecido le meta luz encima.

        Qué agrega sobre el lightmap, que ya trae oclusión horneada. El lightmap la
        trae a escala de pieza —el fondo de la guantera está oscuro, el rincón entre
        el túnel y el asiento también— pero no a escala de JUNTA, porque está en una
        textura de 2048 repartida entre 4.660 islas: una ranura de tres milímetros
        entre el marco de una rejilla y el tablero no tiene ni un píxel donde
        guardarse. Y esa es exactamente la escala a la que el ojo decide si dos piezas
        se tocan o si una flota sobre la otra. En 02-referencia-luz-blender.png lo que
        hace legible el tablero no es su color, es que cada rejilla tiene su sombrita
        en el borde.

        El radio va en metros y es chico a propósito: las uniones de una cabina son de
        centímetros. Con el radio grande que uno usaría en una habitación, la
        oclusión deja de leerse como contacto y se vuelve una mancha que oscurece
        zonas enteras.
      */}
      {pase('ao') && aj.ao > 0 && (
        <N8AO
          aoRadius={0.17}
          distanceFalloff={0.5}
          intensity={2.6}
          // media resolución: la oclusión es de baja frecuencia y a resolución
          // completa cuesta el doble para una diferencia que no se ve
          halfRes
          aoSamples={num('aos', aj.ao)}
          denoiseSamples={num('aod', aj.ao >= 16 ? 8 : 4)}
          denoiseRadius={10}
          color="#06060a"
        />
      )}
      {pase('aire') && aj.aire && <Aire />}
      {pase('dof') && aj.dof > 0 && (
        /*
          `focusRange` y NO `focalLength`, que es su nombre viejo y hace lo mismo.

          No es cosmetico: son 140 ms de tiron cada vez que cambia la pose. El
          envoltorio de React tiene `focalLength` entre las dependencias con las que
          CONSTRUYE el efecto, asi que tocarlo tira el DepthOfFieldEffect y arma uno
          nuevo, y armar un efecto nuevo obliga al EffectComposer a volver a compilar
          el programa de toda la cadena. `focusRange` esta en la lista de propiedades
          vivas: es un uniform y se escribe en el acto.

          Lo encontro la prueba del flujo midiendo cuadro por cuadro: el tiron no
          estaba donde parecia —al montar la caja del CD— sino en `view`, y seguia
          ahi con la caja sin montar.
        */
        <DepthOfField
          ref={dof as never}
          target={FOCUS_POINT}
          focusRange={lens.focal}
          bokehScale={lens.bokeh}
          height={num('dofh', aj.dof)}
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
      {pase('bloom') && aj.bloom && (
        <Bloom
          /*
            El umbral sube de 0.62 a 0.80 y la intensidad baja de 2.9 a 1.5.

            A 0.62 entraba al bloom el tablero entero. Un tablero de cuero oscuro
            bajo un farol lejano no florece: florecen las LUCES. El resultado era
            una patina naranja encima de todo el interior que se comia los cantos,
            y era la mitad del aspecto lavado. Ahora el umbral deja afuera cualquier
            superficie del auto y solo entran los faroles, la vidriera y el reflejo
            sobre el asfalto, que es donde el florecido tiene sentido fisico.
          */
          intensity={1.5}
          luminanceThreshold={0.8}
          luminanceSmoothing={0.25}
          mipmapBlur
          radius={0.85}
        />
      )}
      {pase('rain') && (
        <RainGlass
          intensity={view === 'inspect' ? 0.45 : 1}
          blur={view === 'inspect' ? 0.5 : 1}
          /*
            La dispersion baja de 1.15 a 0.45. Es real —una pelicula de agua sobre
            el vidrio dispersa la luz hacia adelante y el vidrio se vuelve luminoso—
            pero a 1.15 sumaba un desenfoque ancho de la ciudad sobre medio cuadro y,
            junto con el bloom, dejaba la cabina entera lechosa. A 0.45 el parabrisas
            sigue siendo lo mas brillante y el tablero recupera su negro.
          */
          scatter={view === 'cabin' && !openDrawer && !consoleOpen ? 0.45 : 0.08}
        />
      )}
      {/*
        AgX y no ACES, y es la correccion mas de fondo del bloque B.

        La vara de este proyecto es `docs/capturas/R0-cycles-cabina.png`, un render de
        Cycles con el mismo modelo, la misma camara y las mismas luces. Comparando zona
        por zona contra esa vara, la cabina daba entre cuatro y once pasos abajo. La
        primera lectura fue "falta luz" y era falsa: lo que faltaba era la misma CURVA.

        Blender rinde ese archivo con AgX. La web estaba con ACES Filmic. Las dos
        comprimen el rango alto parecido, pero en la punta de abajo no se parecen en
        nada: ACES tiene un pie mucho mas duro y manda al negro todo lo que esta por
        debajo de un par de milesimas. Esta escena vive ENTERA ahi abajo —un interior
        de auto de noche— asi que esa diferencia no es un matiz de grade, es la escena.

        Lo que pasaba, puesto en orden: como la cabina salia negra, se subian las
        luces; como las luces subidas quemaban lo poco que si llegaba, se bajaba el
        horneado; y asi ronda tras ronda, calibrando contra una curva que no era la de
        la vara. Con las dos curvas iguales la comparacion vuelve a medir algo.
      */}
      {pase('tone') && <ToneMapping mode={ToneMappingMode.AGX} />}
      {/*
        Aca estaba la aberracion cromatica y se fue.

        El criterio para esta ronda es menos pases, no mas: un grade suave y una
        pasada de grano fino, y nada mas. La aberracion aportaba poco —un
        desplazamiento de canales en los bordes del cuadro— y costaba caro: sobre
        cada luz chica el corrimiento radial se lee a arrastre, que es justo lo que
        no queremos. Si alguna vez vuelve, vuelve en los bordes y en la mitad.
      */}
      {/*
        ACA SE PROBO SMAA Y NO SE QUEDO. Vale anotarlo para no volver a probarlo.

        El razonamiento parecia solido: el compositor va con `multisampling={0}` —N8AO
        necesita leer la profundidad del buffer de entrada y la de un buffer
        multimuestreado no se puede leer como textura— asi que la geometria se dibuja
        sin antialias y cada canto del auto deberia venir escalonado.

        Medido, no. Se comparo el mismo cuadro con y sin SMAA con una medida de
        escalon: la segunda diferencia de luminancia sobre los pixeles de borde. En el
        decil de bordes MAS DUROS, que es donde se ve el escalonado si lo hay:

            sin SMAA   0,13492        con SMAA   0,13632

        O sea nada, y del lado malo. La razon es que la escena ya se dibuja
        SUPERMUESTREADA: `dpr={[1.25, 2]}` en `App.tsx` nunca baja de 1,25, y en una
        pantalla de densidad doble el buffer es el doble en cada lado y se reduce al
        presentar. Eso es antialias por supermuestreo, que es el bueno, y SMAA sobre
        eso solo agrega un pase de pantalla completa y un poco de borroneo.

        Lo que SI se veia escalonado era el contorno de seleccion, y era otra cosa: su
        mascara iba a un cuarto de resolucion. Ver `scene/HoverMask.tsx`.
      */}

      {/*
        El contorno va DESPUES del mapeo de tono y antes del grano.

        Si fuera antes, el filo y el rayado pasarian por la curva de color junto con la
        escena, y en una cabina tan oscura AgX los comprimiria hasta desaparecer: una
        marca de interfaz al 20 % de opacidad sobre un negro no sobrevive a una curva
        pensada para negros. Despues del tono se dibuja sobre la imagen ya revelada,
        que es donde una marca de interfaz tiene que vivir.
      */}
      {pase('tone') && <Contorno />}
      {pase('film') && <Film />}
      {pase('vignette') && <Vignette offset={0.42} darkness={0.38} eskil={false} />}
    </EffectComposer>
  )
}
