import { Canvas, events as eventosR3F, useFrame, useThree } from '@react-three/fiber'
import type { RootStore } from '@react-three/fiber'
import { Suspense, useEffect, useState } from 'react'
import * as THREE from 'three'
import { useAudio } from './audio/useAudio'
import { Scene } from './scene/Scene'
import { useStore } from './state/store'
import { Cargando } from './ui/Cargando'
import { Hud } from './ui/Hud'
import { ajustesActuales, anotarCuadro, useCalidad } from './state/calidad'

/**
 * CUANTOS PIXELES SE DIBUJAN DE VERDAD POR CADA PIXEL DE PANTALLA.
 *
 * El piso sube de 1,25 a 1,5, y el motivo es un argumento viejo que resulto estar mal.
 *
 * El comentario de `multisampling={0}` en scene/Effects.tsx dice, para justificar que
 * la escena se dibuje sin MSAA: "con dpr en 2 la escena ya se renderiza al doble de
 * pixeles, que es supermuestreo de hecho". El problema es que `dpr` no lo elegimos
 * nosotros: R3F toma el de la PANTALLA y lo recorta a este rango. En un monitor comun
 * de 1080p, `devicePixelRatio` vale 1, asi que el piso de 1,25 es lo que se usa. El
 * "dpr en 2" del que hablaba el comentario solo pasa en pantallas Retina.
 *
 * O sea que la escena venia sin MSAA Y casi sin supermuestreo, y eso es exactamente
 * lo que Santi describio: "el Selection Tool tiene como poca resolucion y se ve el
 * escalonado", y despues "se ven algunos artifacts todavia" en la periferia. En la
 * captura se ven como lineas punteadas a lo largo de las aletas de las rejillas y del
 * canto del tablero: geometria mas fina que un pixel, que el rasterizador toma o deja.
 *
 * Y no se arregla con filtros. Probe las dos cosas que parecian:
 *
 *   SMAA (ronda 12): medido, 0,13632 contra 0,13492 en el decil de bordes mas duros.
 *   Nada, y del lado malo. Es logico: un filtro de pantalla suaviza un borde que YA
 *   se muestreo, no puede recuperar una aleta que nunca entro en ningun pixel.
 *
 *   Antialias especular por varianza de la normal (GSAA): tambien medido, tambien
 *   nada. Lo mire ademas a ojo, con las dos capturas al lado: las rejillas quedan
 *   igual de punteadas. Tiene sentido, porque el problema no es el brillo, es la
 *   COBERTURA: el pixel no esta decidiendo mal cuanta luz refleja la aleta, esta
 *   decidiendo si la aleta esta o no esta.
 *
 * Lo unico que resuelve cobertura es muestrear mas. MSAA esta descartado —N8AO no
 * puede leer la profundidad de un buffer multimuestreado y el cuadro sale negro— asi
 * que queda el supermuestreo, que es esto.
 *
 * EL COSTO, MEDIDO. Esto quedo abierto la ronda pasada porque "el panel estrangula
 * el dibujado y cualquier numero seria inventado". Era una excusa: el tiempo de GPU
 * NO se mide con el reloj de la pagina, se mide con una consulta de tiempo de WebGL2
 * (EXT_disjoint_timer_query_webgl2), que le pregunta a la placa cuanto tardo en
 * ejecutar los comandos de ese cuadro. Que rAF vaya a dos cuadros por segundo no le
 * afecta en nada.
 *
 * Barrido completo, mismo encuadre, ventana de 1440x820, cuartil inferior de las
 * muestras (que es el cuadro limpio; la mediana se ensucia con las pausas del panel):
 *
 *     dpr    pixeles         ms de GPU
 *     0,5    720x410         15,0
 *     1,0    1440x820        21,1
 *     1,25   1800x1025       19,8
 *     1,5    2160x1230       23,2
 *     1,75   2520x1435       23,1
 *     2,0    2880x1640       26,8
 *
 * Lo que dice la tabla: hay un PISO de unos 15 ms que no depende de la resolucion
 * —las llamadas de dibujo, el blanco de 256 del reflejo del asfalto, los cambios de
 * estado— y encima unos 2,5 ms por megapixel. O sea que pasar de 1,5 a 2 cuesta 3,5
 * ms de relleno, un 15 % del cuadro, no el doble que parecia.
 *
 * ASI QUE EL NUMERO NO ES UN NUMERO, ES UN PRESUPUESTO DE PIXELES.
 *
 * Fijar un dpr suelto esta mal en los dos extremos. En una ventana chica deja calidad
 * sin usar; en una pantalla de 1440 a pantalla completa, un dpr de 2 son 14,7
 * megapixeles —unos 37 ms solo de relleno— y la escena se arrastra. Lo que hay que
 * fijar es cuantos pixeles se dibujan EN TOTAL, y que el dpr salga de ahi:
 *
 *     dpr = raiz( PRESUPUESTO / (ancho * alto) ), recortado a [1,25 ; 2]
 *
 * Con 5 megapixeles de presupuesto: una ventana de 1440x820 se dibuja a 2 (el tope),
 * una de 1920x1080 a 1,55, y una de 2560x1440 cae al piso de 1,25. La escena se ve lo
 * mejor que puede en cada ventana sin que ninguna se vaya de presupuesto.
 *
 * Y va como NUMERO, no como rango. Un rango en R3F no fija el dpr: recorta el de la
 * PANTALLA a ese rango, que es justo el malentendido de arriba. Un numero se usa tal
 * cual, que es lo que hace falta para supermuestrear en un monitor comun.
 *
 * Se puede pisar con `?dpr=1.25` o `?dpr=2` para comparar sin recompilar.
 */
/*
  El presupuesto, el piso y el techo ya no son fijos: salen del nivel de calidad
  (state/calidad.ts): la resolucion de la pantalla en la normal y bastante menos en
  la minima, para las computadoras que no llegan. Lo de arriba (5 Mpx, 1,25 a 2) es
  la historia de como se llego: se veia casi igual y costaba el triple.
*/
function dprDeVentana(ancho: number, alto: number) {
  const { presupuestoPx, dprMin, dprMax } = ajustesActuales()
  const px = Math.max(1, ancho * alto)
  return Math.min(dprMax, Math.max(dprMin, Math.sqrt(presupuestoPx / px)))
}

const DPR_FIJO = (() => {
  if (typeof window === 'undefined') return null
  const v = parseFloat(new URLSearchParams(location.search).get('dpr') ?? '')
  return Number.isFinite(v) ? v : null
})()

/**
 * El dpr del presupuesto, recalculado cuando cambia el tamano de la ventana.
 *
 * Se redondea a un cuarto antes de guardarlo para que arrastrar el borde de la
 * ventana no dispare una reconstruccion de los buffers del compositor en cada pixel:
 * solo cuando el valor cruza un escalon de 0,25.
 */
function useDpr() {
  const nivel = useCalidad((s) => s.nivel)
  const [dpr, setDpr] = useState(() =>
    DPR_FIJO ?? (typeof window === 'undefined' ? 1.25 : dprDeVentana(window.innerWidth, window.innerHeight)),
  )
  useEffect(() => {
    if (DPR_FIJO) return
    const alCambiar = () => {
      // de a un vigesimo y no de a un cuarto: abajo de 1 un cuarto es demasiado salto
      const v = Math.round(dprDeVentana(window.innerWidth, window.innerHeight) * 20) / 20
      setDpr((antes) => (antes === v ? antes : v))
    }
    alCambiar()
    window.addEventListener('resize', alCambiar)
    return () => window.removeEventListener('resize', alCambiar)
  }, [nivel])
  return dpr
}

/*
  ===========================================================================
  LO QUE NO SE VE NO SE PUEDE TOCAR (ronda 19, doc 08 bloque A)
  ===========================================================================

  En three un objeto con `visible = false` sigue recibiendo rayos: el raycaster mira
  las capas, no la visibilidad. Esa trampa ya habia aparecido arreglada de a una (las
  cajas de la fila con la tapa cerrada, el disco fantasma en la mano) y seguia
  apareciendo: con la tapa cerrada habia zonas donde no se veia nada y el cartel
  decia "Open the armrest", y un clic sobre una caja de la fila caia en una pieza
  oculta de la de al lado.

  Se arregla de una vez aca: antes de repartir un evento se descarta todo impacto
  sobre algo que no se dibuja (el objeto o cualquiera de sus padres oculto). Las
  zonas invisibles A PROPOSITO —el plano que te acerca a la radio— lo dicen con
  `userData.clicInvisible`.
*/
function seDibuja(o: THREE.Object3D) {
  if (o.userData?.clicInvisible) return true
  for (let v: THREE.Object3D | null = o; v; v = v.parent) if (!v.visible) return false
  return true
}

function eventosVisibles(store: RootStore) {
  return {
    ...eventosR3F(store),
    filter: (hits: THREE.Intersection[]) => hits.filter((h) => seDibuja(h.object)),
  }
}

/*
  ===========================================================================
  RONDA 23: EL RITMO DE CUADROS. PAREJO ANTES QUE RAPIDO
  ===========================================================================

  "Se ve mucho mas trabado." Medido en una pantalla de 165 Hz: el cuadro tiene 6,06 ms
  y la escena entera, con todos los pases y el presupuesto de 5 Mpx, pide entre 6 y
  9 ms de GPU. No entra, pero por poco, y lo que sale es lo peor de los dos mundos:
  la mayoria de los cuadros a 6 ms y uno de cada tantos a 12, sin patron. El ojo no
  ve "120 cuadros por segundo", ve una camara que tropieza cada vez que se mueve.

  Un ritmo parejo mas bajo se ve mas fluido que uno alto y desparejo. En pantallas de
  mas de 100 Hz se dibuja UNO DE CADA DOS refrescos (82 cuadros en 165 Hz, 72 en 144,
  60 en 120): cada cuadro dura exactamente lo mismo, y la GPU tiene el doble de margen
  y deja de pelearse con el navegador. En 60 Hz no cambia nada.

  La frecuencia se mide al arrancar (el percentil 20 de los intervalos de rAF, que es
  el refresco aunque haya cuadros lentos mezclados) y `?fps=` la pisa: `?fps=0` dibuja
  en cada refresco, como antes; `?fps=60` apunta a 60.
*/
function Ritmo() {
  const advance = useThree((s) => s.advance)
  const setFrameloop = useThree((s) => s.setFrameloop)
  const clock = useThree((s) => s.clock)
  // en desarrollo, cuando se dibujo cada cuadro: para medir el ritmo de verdad
  useFrame(() => {
    if (!import.meta.env.DEV) return
    const w = window as unknown as { __dibujos?: number[] }
    const d = (w.__dibujos ??= [])
    d.push(performance.now())
    if (d.length > 4000) d.splice(0, 2000)
  })
  useEffect(() => {
    const pedido = parseFloat(new URLSearchParams(location.search).get('fps') ?? '')
    let raf = 0
    let previo = 0
    const muestras: number[] = []
    let paso = 1
    let cuenta = 0
    /*
      OJO CON LAS UNIDADES. Con frameloop 'never', R3F calcula el delta de cada
      useFrame como "timestamp - clock.elapsedTime", y el reloj esta en SEGUNDOS. La
      primera version le pasaba el tiempo de rAF en milisegundos y cada useFrame
      recibia un delta de "12 segundos": los resortes y las animaciones llegaban al
      final en un cuadro. Se pasa en segundos y con una base que empalma con el reloj
      que venia corriendo, para que el primer delta sea de un cuadro y no un salto.
    */
    let base = 0
    const dibujar = (t: number) => {
      raf = requestAnimationFrame(dibujar)
      if (++cuenta % paso === 0) advance(base + t / 1000)
    }
    const medir = (t: number) => {
      if (previo) muestras.push(t - previo)
      previo = t
      if (muestras.length < 90) {
        raf = requestAnimationFrame(medir)
        return
      }
      muestras.sort((a, b) => a - b)
      const hz = 1000 / muestras[Math.floor(muestras.length * 0.2)]
      const meta = Number.isFinite(pedido) ? pedido : hz > 100 ? hz / 2 : hz
      paso = meta > 0 ? Math.max(1, Math.round(hz / meta)) : 1
      ;(window as unknown as Record<string, unknown>).__ritmo = { hz: Math.round(hz), paso }
      if (paso > 1) {
        base = clock.elapsedTime - t / 1000
        setFrameloop('never')
        raf = requestAnimationFrame(dibujar)
      }
    }
    raf = requestAnimationFrame(medir)
    return () => {
      cancelAnimationFrame(raf)
      setFrameloop('always')
    }
  }, [advance, setFrameloop, clock])
  return null
}

/**
 * El nivel de calidad se ajusta con el ritmo de verdad (state/calidad.ts): cada cuadro
 * dibujado se anota con lo que deberia durar segun el ritmo que eligio `Ritmo`.
 */
function AjusteDeCalidad() {
  useFrame(() => {
    const r = (window as unknown as { __ritmo?: { hz: number; paso: number } }).__ritmo
    const esperado = r ? (1000 * r.paso) / r.hz : 1000 / 60
    anotarCuadro(performance.now(), esperado, useStore.getState().started && !document.querySelector('.cargando'))
  })
  return null
}

export function App() {
  useAudio()
  const dpr = useDpr()

  return (
    <>
      <Canvas
        // mas pixeles de verdad: el resto de la cadena solo puede conservar
        // detalle, no inventarlo
        dpr={dpr}
        gl={{
          // el antialias del contexto no se usa cuando hay EffectComposer: lo
          // resuelve el `multisampling` del composer, que es donde hay que subirlo
          antialias: false,
          powerPreference: 'high-performance',
          alpha: false,
          toneMapping: THREE.NoToneMapping,
          /*
            `?medir=1` deja el buffer de dibujo en pie despues de presentar.

            Hace falta porque las capturas de pantalla de este entorno no pasan de la
            resolucion del panel, y el criterio del bloque C de docs/05-correcciones.md
            esta escrito en pixeles de una captura de 1920x1080: medir las gotas en una
            imagen de 739 px de ancho y multiplicar por dos y medio no mide nada,
            porque a ese tamano una gota ocupa menos de un pixel y lo que se cuenta es
            el remuestreo. Con esto la medicion corre ADENTRO de la pagina, leyendo el
            canvas a su tamano real.

            Normalmente va apagado: conservar el buffer obliga al navegador a no
            reciclarlo y cuesta memoria y algo de velocidad en cada cuadro. Es una
            herramienta de medicion, no una opcion.
          */
          preserveDrawingBuffer:
            typeof window !== 'undefined' &&
            new URLSearchParams(location.search).has('medir'),
        }}
        camera={{ fov: 37.8, near: 0.05, far: 220, position: [-0.3657, 0.782, 0.9569] }}
        events={eventosVisibles}
        /*
          CLIC AFUERA DE LA RADIO: TE ALEJA (doc 10, D3). Ahora que al poner un disco la
          camara se queda en el equipo, tiene que haber una salida con el mouse ademas
          de la rueda: un clic que no le pega a nada que responda. Solo con la radio
          enfocada; el frente del equipo tiene un plano que se traga los clics (ver
          HeadUnit), asi que errarle por un pelo a un boton no te saca.
        */
        onPointerMissed={(e) => {
          if (e.button !== 0) return
          const s = useStore.getState()
          if (s.view === 'cabin' && s.foco === 'radio' && !s.discoEnMano) s.mirar(null)
        }}
        onCreated={({ gl }) => {
          gl.setClearColor('#04060a')
          /*
            Recorte local: lo usa el disco que entra en la ranura para desaparecer
            detras del frente del equipo. Ver `DiscoRanura` en cd/HeadUnit.tsx. Sin
            esto, three ignora los planos de recorte de los materiales y el disco se
            ve entero, atravesando el tablero.
          */
          gl.localClippingEnabled = true
        }}
      >
        <Ritmo />
        <AjusteDeCalidad />
        <Suspense fallback={null}>
          <Scene />
        </Suspense>
      </Canvas>
      <Hud />
      {/*
        El logo de carga va FUERA del Canvas y por encima de todo: mientras la escena
        se arma —y el armado incluye precalentar todos los estados, que es lo que mas
        tarda— esto es lo unico que se ve. Ver src/ui/Cargando.tsx.
      */}
      <Cargando />
    </>
  )
}
