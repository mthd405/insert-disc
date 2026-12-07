import { useProgress } from '@react-three/drei'
import { useEffect, useRef, useState } from 'react'
import { audio, precargarLluvia } from '../audio/AudioEngine'
import { abortarPrecalentado } from '../scene/Precalentar'
import { useStore } from '../state/store'
import { contarDesdeAhora } from './pistas'
import { PERILLA_LOGO } from './radioPerilla'

/**
 * LA CARGA: LA RADIO DE NO DISC. Doc 14, A.
 *
 * En el centro, la radio del diseño de Santi (public/brand/radio_ref.svg) dibujada como
 * vector, con sus medidas y sus colores tal cual. El display es la barra de progreso:
 * arranca APAGADO —verde muy oscuro, con las celdas de la matriz de puntos apenas
 * visibles, como un LCD sin energía— y se va prendiendo de izquierda a derecha. Lo que
 * dice está escrito en matriz de puntos de 5 × 7, en un verde más oscuro que el fondo,
 * como los LCD de los 90: NO DISC, que alterna con READING mientras carga.
 *
 * SIN PORCENTAJE, aunque el doc lo permite. Se probó y mentía: el número es texto, lo
 * escribe React, y React vive en el hilo que la carga tiene ocupado. La grabación lo
 * mostró diciendo "2%" con el display a tres cuartos. El display prendiéndose ya ES el
 * porcentaje, y ese sí corre solo. (El número queda en `aria-valuenow`, para lectores
 * de pantalla.) Al terminar queda NO DISC fijo un instante, el
 * display parpadea una vez como un equipo que se prende y la pantalla funde a la escena.
 *
 * ===========================================================================
 * POR QUÉ NADA DE ESTO LO MUEVE JAVASCRIPT (lo que ya aprendió el loader anterior)
 * ===========================================================================
 *
 * Compilar shaders bloquea el hilo principal, a veces más de un segundo seguido, y todo
 * lo que vive en ese hilo se detiene con él. El loader del logo lo midió en dos pasos:
 *
 * 1. Mover el relleno con un `setState` por cuadro: se clavaba en cada tanda.
 * 2. Una transición CSS hacia un objetivo que escribe JS: el compositor la movía hasta
 *    el objetivo y SE ESTACIONABA, porque el objetivo siguiente no llegaba nunca. Dos
 *    capturas seguidas idénticas al píxel.
 *
 * Lo que anda es UNA animación (Web Animations, sobre `transform`, o sea compositor)
 * que arranca al montarse y corre SOLA de punta a punta. Nadie la alimenta.
 *
 * Y una diferencia con el loader anterior: ahí el progreso real ADELANTABA EL RELOJ de
 * la animación, o sea un salto, y el doc 14 pide "nunca a saltos". Se probó cambiar la
 * VELOCIDAD en lugar del reloj (`updatePlaybackRate`) y la grabación midió dos saltos
 * PARA ATRÁS, de 4 y 2 px: con el hilo principal trabado, el reloj que ve JavaScript va
 * detrás del que ve el compositor, y al cambiar la velocidad se resincroniza con el de
 * JavaScript. Así que durante la carga NADIE TOCA LA ANIMACIÓN. Es una curva fija en dos
 * tramos (ver CURVA) y el progreso real solo cuenta al final, cuando se completa desde
 * donde esté.
 *
 * El display se prende con DOS transformaciones opuestas: la "ventana" (que recorta)
 * entra desde la izquierda y su contenido se corre lo mismo para el otro lado, así el
 * texto queda quieto y lo que avanza es el borde de lo prendido. Un `scaleX` estiraría
 * las letras, y un `clip-path` animado no siempre va en el compositor.
 *
 * Las dos leyendas que alternan van cada una en su propio `<svg>`, porque la
 * opacidad de un elemento de adentro de un SVG no se compone en otro hilo y la de un
 * `<svg>` entero sí.
 */

/*
  LA CURVA DEL LLENADO: UN SOLO DESLIZAMIENTO, SUAVE DE PUNTA A PUNTA (pedido de Santi
  despues del doc 15: "que sea una animacion ease in, ease out todo el tiempo").

  La anterior iba en dos tramos: al 80 % en 12 s y despues arrastrandose hasta el 97 %
  en 28 s mas. Grabada en insert-disc.app (visita nueva, 29 s de carga) se veia lo que
  Santi llamo "a tironcitos": los primeros doce segundos a 12 px por segundo y despues
  a 1 o 2, o sea el borde avanzando de a UN pixel con pausas, y al final un salto de
  30 px en 0,45 s.

  Ahora el grueso es una sola curva de entrada y salida suaves, del 1,5 % al 95 % en
  24 s: arranca despacio, va parejo y se asienta. Si la carga tarda mas, sigue
  avanzando muy de a poco hasta el 98,5 % en los 32 s siguientes (nunca se queda
  quieto). Y el final ya no es un salto: ver FIN.
*/
const DURACION = 56000
const UNION = 24000 / DURACION
const NIVEL_UNION = 0.95
const TRAMO_1 = [0.42, 0, 0.32, 1] as const
/*
  Arranca en 0.015 y no en 0: el primer cuadro tiene que mostrar que la cosa empezó.
  Termina en 0.97 y no en 1: llegar al borde es decir "listo", y no está listo.
*/
const DESDE = 0.015
const HASTA = 0.985

/** La cubic-bezier de CSS, resuelta a mano, en los dos sentidos. */
function bezier(x1: number, y1: number, x2: number, y2: number) {
  const A = (a: number, b: number) => 1 - 3 * b + 3 * a
  const B = (a: number, b: number) => 3 * b - 6 * a
  const Cc = (a: number) => 3 * a
  const calc = (t: number, a: number, b: number) => ((A(a, b) * t + B(a, b)) * t + Cc(a)) * t
  const pend = (t: number, a: number, b: number) => 3 * A(a, b) * t * t + 2 * B(a, b) * t + Cc(a)
  const tDeX = (x: number) => {
    let t = x
    for (let i = 0; i < 8; i++) {
      const s = pend(t, x1, x2)
      if (Math.abs(s) < 1e-6) break
      t -= (calc(t, x1, x2) - x) / s
    }
    return Math.min(1, Math.max(0, t))
  }
  const y = (x: number) => calc(tDeX(Math.min(1, Math.max(0, x))), y1, y2)
  // la inversa por bisección: cerca de los extremos la pendiente tiende a cero y
  // Newton se va
  const xDeY = (objetivo: number) => {
    let lo = 0
    let hi = 1
    for (let i = 0; i < 24; i++) {
      const med = (lo + hi) / 2
      if (y(med) < objetivo) lo = med
      else hi = med
    }
    return (lo + hi) / 2
  }
  return { y, xDeY }
}

const B1 = bezier(...TRAMO_1)
const cb = (c: readonly number[]) => `cubic-bezier(${c.join(',')})`

/** De "en qué milisegundo va" a "cuánto está prendido": para empalmar el final. */
function nivelEn(ms: number) {
  const x = Math.min(1, Math.max(0, ms / DURACION))
  return x < UNION
    ? DESDE + (NIVEL_UNION - DESDE) * B1.y(x / UNION)
    : NIVEL_UNION + (HASTA - NIVEL_UNION) * ((x - UNION) / (1 - UNION))
}

// la ventana entra desde la izquierda y el contenido se corre al revés: ver arriba
const ventanaEn = (p: number) => `translateX(${((p - 1) * 100).toFixed(3)}%)`
const contenidoEn = (p: number) => `translateX(${((1 - p) * 100).toFixed(3)}%)`

/* ---------------------------------------------------------------------------
   LA MATRIZ DE PUNTOS. 5 × 7, las letras que hacen falta y nada más.
--------------------------------------------------------------------------- */

const FUENTE: Record<string, string> = {
  ' ': '00000 00000 00000 00000 00000 00000 00000',
  N: '10001 10001 11001 10101 10011 10001 10001',
  O: '01110 10001 10001 10001 10001 10001 01110',
  D: '11100 10010 10001 10001 10001 10010 11100',
  I: '01110 00100 00100 00100 00100 00100 01110',
  S: '01111 10000 10000 01110 00001 00001 11110',
  C: '01110 10001 10000 10000 10000 10001 01110',
  R: '11110 10001 10001 11110 10100 10010 10001',
  E: '11111 10000 10000 11110 10000 10000 11111',
  A: '01110 10001 10001 10001 11111 10001 10001',
  G: '01110 10001 10000 10111 10001 10001 01111',
  '0': '01110 10001 10011 10101 11001 10001 01110',
  '1': '00100 01100 00100 00100 00100 00100 01110',
  '2': '01110 10001 00001 00010 00100 01000 11111',
  '3': '11111 00010 00100 00010 00001 10001 01110',
  '4': '00010 00110 01010 10010 11111 00010 00010',
  '5': '11111 10000 11110 00001 00001 10001 01110',
  '6': '00110 01000 10000 11110 10001 10001 01110',
  '7': '11111 00001 00010 00100 01000 01000 01000',
  '8': '01110 10001 10001 01110 10001 10001 01110',
  '9': '01110 10001 10001 01111 00001 00010 01100',
  '%': '11000 11001 00010 00100 01000 10011 00011',
}

/** Una fila de celdas en matriz de puntos, como un solo `path` (barato de dibujar). */
function puntos(texto: string, x0: number, y0: number, paso: number, todos = false) {
  const lado = paso * 0.78
  let d = ''
  for (let c = 0; c < texto.length; c++) {
    const filas = (FUENTE[texto[c]] ?? FUENTE[' ']).split(' ')
    for (let f = 0; f < 7; f++) {
      for (let k = 0; k < 5; k++) {
        if (!todos && filas[f][k] !== '1') continue
        const x = x0 + (c * 6 + k) * paso
        const y = y0 + f * paso
        d += `M${x.toFixed(1)} ${y.toFixed(1)}h${lado.toFixed(1)}v${lado.toFixed(1)}h-${lado.toFixed(1)}z`
      }
    }
  }
  return d
}

// el display, en las coordenadas del diseño: el interior del rectángulo verde
const LCD = { x: 88, y: 126, w: 944, h: 180 }
// la fila grande: once celdas centradas
const CELDAS = 11
const PASO = 8.8
const FILA_X = (LCD.w - (CELDAS * 6 - 1) * PASO) / 2
const FILA_Y = (LCD.h - 7 * PASO) / 2 - 4

const centrar = (t: string) => {
  const sobra = CELDAS - t.length
  return ' '.repeat(Math.floor(sobra / 2)) + t + ' '.repeat(Math.ceil(sobra / 2))
}
const FANTASMA = puntos(' '.repeat(CELDAS), FILA_X, FILA_Y, PASO, true)
const NO_DISC = puntos(centrar('NO DISC'), FILA_X, FILA_Y, PASO)
const READING = puntos(centrar('READING'), FILA_X, FILA_Y, PASO)

const CAJA = `0 0 ${LCD.w} ${LCD.h}`

/** Letras de LCD: el segmento y, corrida medio punto, la sombra que tira sobre el fondo. */
function Letras({ d, className }: { d: string; className: string }) {
  return (
    <svg className={className} viewBox={CAJA} aria-hidden>
      <path d={d} className="lcd-sombra" transform="translate(1.6 1.8)" />
      <path d={d} className="lcd-segmento" />
    </svg>
  )
}

/** La radio, tal cual radio_ref.svg (1362 × 432). */
function Radio() {
  return (
    <svg className="radio-cuerpo" viewBox="0 0 1362 432" aria-hidden>
      <rect x="11.5" y="6.5" width="1344" height="419" rx="32.5" fill="#171717" strokeWidth="13" stroke="#262626" />
      <rect x="6.5" y="6.5" width="1344" height="419" rx="32.5" fill="#171717" strokeWidth="13" stroke="#262626" />
      {/* el display va por HTML encima (ver .lcd); acá solo su hueco */}
      <rect x="81.5" y="119.5" width="957" height="193" rx="32.5" fill="#101813" />
      {/* la ranura del CD */}
      <rect x="79" y="53" width="962" height="26" rx="13" fill="#171717" strokeWidth="8" stroke="#262626" />
      {[76, 333, 590, 847, 1104].map((x) => (
        <rect key={x} x={x} y="335" width="197" height="56" rx="16" fill="#262626" fillOpacity="0.2" strokeWidth="2" stroke="#464646" />
      ))}
      {/* expulsar */}
      <rect x="1167" y="38" width="134" height="56" rx="16" fill="#262626" fillOpacity="0.2" strokeWidth="2" stroke="#464646" />
      {/* la perilla, con el sol de mthd_405 */}
      <circle cx="1202" cy="215" r="88" fill="#262626" strokeWidth="2" stroke="#464646" />
      <path d={PERILLA_LOGO} fill="#333333" />
    </svg>
  )
}

/** El marco del display, por encima de las capas HTML: deja el canto limpio. */
function MarcoDelDisplay() {
  return (
    <svg className="radio-marco" viewBox="0 0 1362 432" aria-hidden>
      <rect x="81.5" y="119.5" width="957" height="193" rx="32.5" fill="none" strokeWidth="13" stroke="#262626" />
    </svg>
  )
}

/*
  LAS TRES FRASES (pedido de Santi): abajo de la radio, lo que hay que hacer, en tres
  tiempos. Aparecen una tras otra mientras se llena el display y quedan fijas.

  El fundido es una animacion CSS de opacidad y `transform` con su demora escrita en el
  estilo: la arranca el navegador al montarse y la mueve el compositor, asi que no se
  traba aunque el hilo principal este compilando sombreadores (ver el comentario de
  arriba: nada de lo que se mueve en la carga lo mueve JavaScript).

  La ultima es tambien la puerta: cuando termina la carga queda como invitacion, y su
  clic es el gesto que el navegador exige para dejar sonar algo. La lluvia arranca con
  ese clic y nunca antes.
*/
const FRASES = ['grab a cd.', 'press play.', 'enjoy the rain.'] as const
/** cuando aparece cada una, en segundos desde que se monta la carga */
const FRASE_DEMORA = [0.6, 2.1, 3.6]

type Fase = 'carga' | 'fin' | 'espera' | 'fundido'

export function Cargando() {
  const started = useStore((s) => s.started)
  const progresoPaso = useStore((s) => s.progreso)
  /*
    Dos fuentes de progreso: BAJAR archivos (lo sabe el gestor de carga de three, 45 %)
    y PRECALENTAR los estados de la escena, que no baja nada y es lo que más tarda (55 %).
  */
  const { progress } = useProgress()
  const objetivo = Math.max(progress / 100, 0) * 0.45 + progresoPaso * 0.55

  const ventana = useRef<HTMLDivElement>(null)
  const contenido = useRef<HTMLDivElement>(null)
  const anims = useRef<Animation[]>([])
  const [fase, setFase] = useState<Fase>('carga')

  // quien pidió menos movimiento ve el display prenderse a saltos, sin animación
  const [quieto] = useState(
    () =>
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches === true,
  )

  // la lluvia se baja mientras tanto, asi suena apenas se entra (ver AudioEngine)
  useEffect(() => precargarLluvia(), [])

  // la animación que corre sola, una vez
  useEffect(() => {
    const v = ventana.current
    const c = contenido.current
    if (!v || !c || quieto) return
    const op: KeyframeAnimationOptions = { duration: DURACION, fill: 'forwards' }
    const curva = (en: (p: number) => string): Keyframe[] => [
      { transform: en(DESDE), easing: cb(TRAMO_1) },
      { transform: en(NIVEL_UNION), offset: UNION, easing: 'linear' },
      { transform: en(HASTA) },
    ]
    anims.current = [v.animate(curva(ventanaEn), op), c.animate(curva(contenidoEn), op)]
    return () => {
      anims.current.forEach((a) => a.cancel())
      anims.current = []
    }
  }, [quieto])

  /*
    EL FINAL. Se empalma desde donde esté y se completa en 450 ms; NO DISC queda fijo;
    el display parpadea una vez, como un equipo que se prende; y la pantalla funde. Para
    entonces el hilo principal ya está libre (terminó de compilar, por eso estamos acá).
  */
  useEffect(() => {
    if (!started) return
    const v = ventana.current
    const c = contenido.current
    if (!v || !c) return
    const [a] = anims.current
    const desde = a && typeof a.currentTime === 'number' ? nivelEn(a.currentTime) : HASTA
    anims.current.forEach((x) => x.cancel())
    const timers: number[] = []
    const llenar = quieto ? 0 : Math.round(Math.min(1200, 700 + 1000 * (1 - desde)))
    // el cierre arranca cuando el display termino de prenderse
    const corrido = Math.max(0, llenar - 450)
    if (quieto) {
      v.style.transform = ventanaEn(1)
      c.style.transform = contenidoEn(1)
    } else {
      /*
        FIN: lo que falta se completa en un deslizamiento suave, mas largo cuanto mas
        falta (de 0,7 s si ya estaba casi lleno a 1,2 s si estaba por la mitad), y no
        en 0,45 s fijos: eso era el salto del final.
      */
      const op: KeyframeAnimationOptions = { duration: llenar, easing: 'cubic-bezier(0.35, 0.1, 0.25, 1)', fill: 'forwards' }
      anims.current = [
        v.animate([{ transform: ventanaEn(desde) }, { transform: ventanaEn(1) }], op),
        c.animate([{ transform: contenidoEn(desde) }, { transform: contenidoEn(1) }], op),
      ]
    }
    setFase('fin')
    /*
      EL CIERRE, en cuatro tiempos (Santi: "que cuando termina de cargar haga algún
      parpadeo o algo pase, y ahí entrás a la escena"). Todo es opacidad o transform:
      compositor.

        0,0 s  el display termina de prenderse (en 0,7 a 1,2 s; lo que pase de 0,45 s
               corre todo lo demas)
        0,5 s  NO DISC titila dos veces, como una radio a la que no le pusiste disco
        1,6 s  el display entero hace el parpadeo de un equipo que se prende
        2,0 s  la radio y el negro funden a la escena (1,1 s), sin moverse: Santi
               probó que la radio se viniera encima y pidió solo el fundido
    */
    const letras = v.closest('.radio-carga')?.querySelector('.lcd-a') as SVGElement | null
    const paso = (opacity: number, offset?: number) =>
      offset === undefined ? { opacity } : { opacity, offset, easing: 'steps(1, end)' }
    if (!quieto) {
      timers.push(
        window.setTimeout(() => {
          letras?.animate(
            [paso(1, 0), paso(0, 0.25), paso(1, 0.5), paso(0, 0.75), paso(1)],
            { duration: 1000 },
          )
        }, 500 + corrido),
        window.setTimeout(() => {
          // se corta, vuelve a medias, se prende del todo
          v.animate([paso(1, 0), paso(0.08, 0.25), paso(0.7, 0.55), paso(0.35, 0.7), paso(1)], {
            duration: 260,
          })
        }, 1600 + corrido),
      )
    }
    /*
      Terminado el cierre NO se entra solo: queda esperando el clic en "enjoy the
      rain." (fase `espera`). Solo con `?auto=1`, que ya entra, funde directo.
    */
    timers.push(
      window.setTimeout(
        () => setFase(useStore.getState().adentro ? 'fundido' : 'espera'),
        quieto ? 600 : 2000 + corrido,
      ),
    )
    return () => {
      timers.forEach(clearTimeout)
      anims.current.forEach((x) => x.cancel())
    }
  }, [started, quieto])

  /*
    LA RED DE SEGURIDAD: la carga nunca se queda colgada. Doce segundos sin que el
    progreso se mueva un pelo y se entra igual, cortando el precalentado. Mira si se
    DETUVO, no cuánto tardó: una máquina lenta tarda más y está sana.
  */
  const start = useStore((s) => s.start)
  useEffect(() => {
    if (started) return
    const t = setTimeout(() => {
      abortarPrecalentado()
      start()
    }, 12000)
    return () => clearTimeout(t)
  }, [started, start, objetivo])

  // el desmontaje va DESPUÉS del fundido; si no, es un corte
  const [montado, setMontado] = useState(true)
  useEffect(() => {
    if (fase !== 'fundido') return
    const t = setTimeout(() => {
      setMontado(false)
      // las pistas cuentan la inactividad desde que se VE la escena (doc 13, C)
      contarDesdeAhora()
    }, 1200)
    return () => clearTimeout(t)
  }, [fase])

  /*
    LA PUERTA. El clic (o Enter) en "enjoy the rain." hace las tres cosas en el mismo
    gesto: crea y despierta el audio (adentro del gesto, que es lo que el navegador
    pide), marca que se entro, y arranca el fundido de las palabras y la radio a la
    escena. La lluvia entra sola con su fundido de 2 s (ver `entrarLluvia`).
  */
  const boton = useRef<HTMLButtonElement>(null)
  const entrar = () => {
    if (fase !== 'espera') return
    audio.init()
    audio.despertar()
    useStore.getState().entrar()
    setFase('fundido')
  }
  // lista para entrar: el foco va a la puerta, asi Enter tambien entra
  useEffect(() => {
    if (fase === 'espera') boton.current?.focus({ preventScroll: true })
  }, [fase])

  // el cartel "click to enter" que sigue al cursor sobre la invitacion
  const cartel = useRef<HTMLSpanElement>(null)
  const moverCartel = (e: React.PointerEvent) => {
    const c = cartel.current
    if (c) c.style.transform = `translate3d(${e.clientX + 14}px, ${e.clientY + 16}px, 0)`
  }

  if (!montado) return null

  const quietoEstilo = quieto && !started
  return (
    <div className="cargando" data-fase={fase} data-listo={fase === 'fundido'} data-quieto={quieto}>
      <div className="radio-carga" role="progressbar" aria-label="NO DISC" aria-valuemin={0} aria-valuemax={100} aria-valuenow={started ? 100 : Math.round(objetivo * 100)}>
        <Radio />
        <div className="lcd">
          <svg className="lcd-capa" viewBox={CAJA} aria-hidden>
            <path d={FANTASMA} className="lcd-fantasma-apagado" />
          </svg>
          <div
            ref={ventana}
            className="lcd-luz"
            style={quietoEstilo ? { transform: ventanaEn(Math.max(DESDE, objetivo)) } : undefined}
          >
            <div
              ref={contenido}
              className="lcd-luz-int"
              style={quietoEstilo ? { transform: contenidoEn(Math.max(DESDE, objetivo)) } : undefined}
            >
              <svg className="lcd-capa" viewBox={CAJA} aria-hidden>
                <path d={FANTASMA} className="lcd-fantasma" />
              </svg>
              <Letras d={NO_DISC} className="lcd-capa lcd-a" />
              <Letras d={READING} className="lcd-capa lcd-b" />
            </div>
          </div>
        </div>
        <MarcoDelDisplay />
        <p className="frases">
          {FRASES.map((f, i) =>
            i < FRASES.length - 1 ? (
              <span key={f} className="frase" style={{ "--demora": `${FRASE_DEMORA[i]}s` } as React.CSSProperties}>
                {f}
              </span>
            ) : (
              <button
                key={f}
                ref={boton}
                type="button"
                className="frase frase-puerta"
                style={{ "--demora": `${FRASE_DEMORA[i]}s` } as React.CSSProperties}
                disabled={fase !== 'espera'}
                aria-label="Enjoy the rain: click to enter"
                onClick={entrar}
                onPointerEnter={moverCartel}
                onPointerMove={moverCartel}
              >
                {f}
              </button>
            ),
          )}
        </p>
      </div>
      <span ref={cartel} className="entrar-cartel" aria-hidden>
        click to enter
      </span>
    </div>
  )
}
