import { useProgress } from '@react-three/drei'
import { useEffect, useRef, useState } from 'react'
import { abortarPrecalentado } from '../scene/Precalentar'
import { useStore } from '../state/store'

/**
 * La carga: el sol de mthd_405 llenándose de abajo hacia arriba.
 *
 * EL LOGO NO GIRA. Es la marca, no un spinner — un spinner es un objeto cualquiera que
 * da vueltas para decir "esperá", y poner la marca a hacer eso la convierte en un
 * objeto cualquiera. Lo que hace es llenarse: el contorno está desde el primer cuadro,
 * completo, y el relleno sube desde abajo. El sol está entero todo el tiempo; lo que
 * cambia es cuánto se encendió.
 *
 * SIN TEXTO. Ni "cargando", ni un porcentaje. Un cartel de carga le pide al que espera
 * que lea algo mientras espera, que es al revés de lo que uno quiere.
 *
 * ===========================================================================
 * POR QUÉ EL RELLENO NO LO MUEVE JAVASCRIPT, Y POR QUÉ ESO SOLO NO ALCANZA
 * ===========================================================================
 *
 * Compilar un shader bloquea el hilo principal, y son como ciento treinta. Todo lo que
 * viva en ese hilo se detiene con él: `requestAnimationFrame` no corre, React no
 * redibuja, un `setState` por cuadro no sirve de nada. La primera versión movía el
 * relleno así y se quedaba clavada en cada tanda. No estaba rota: estaba esperando su
 * turno en un hilo ocupado.
 *
 * La segunda versión pasó el movimiento a una transición CSS sobre `transform`, que el
 * navegador corre en su COMPOSITOR, otro hilo, y sigue andando con JS colgado. Mejor,
 * pero todavía mal, y la medición lo mostró: capturando la carga cuadro por cuadro y
 * contando píxeles encendidos, dos capturas seguidas dieron 1766 px las dos, idénticas
 * al píxel. O sea un cuadro congelado, que es exactamente lo que el criterio prohíbe.
 *
 * La razón es sutil y vale escribirla. Una transición ANIMA HACIA UN OBJETIVO, y el
 * objetivo lo escribe JavaScript. El compositor movía el relleno hasta ese objetivo
 * —eso andaba— y al llegar SE ESTACIONABA, porque el objetivo siguiente no llegaba
 * nunca: el hilo que tenía que escribirlo estaba compilando. Sacar la animación del
 * hilo principal no sirve si la META sigue viniendo del hilo principal.
 *
 * ---------------------------------------------------------------------------
 * LO QUE HAY AHORA
 *
 * Una sola animación (Web Animations API, sobre `transform`, o sea compositor) que
 * arranca al montarse y corre SOLA de punta a punta. Nadie tiene que alimentarla: el
 * compositor la va a seguir dibujando aunque el hilo principal esté muerto diez
 * segundos. Esa es la garantía de que no hay cuadro congelado, y no depende de que
 * algo salga bien.
 *
 * El progreso real no la empuja: la ADELANTA. Cuando llega una novedad —un archivo
 * bajado, una tanda compilada— se le mueve el reloj a la animación hasta donde
 * corresponde, y solo hacia adelante. Si la carga va rápida, el progreso real la
 * arrastra y el relleno sube rápido; si la carga se traba, la animación sigue sola a
 * su ritmo, cada vez más despacio. Nunca retrocede y nunca se queda quieta.
 *
 * Los veintiséis segundos de duración no son una promesa de cuánto tarda: son la
 * pendiente de la curva. Con la carga medida acá (unos ocho segundos) el progreso real
 * va casi siempre por delante, y la animación sola es la que tapa los silencios. En
 * una máquina más lenta el relleno se va frenando en vez de clavarse, que es lo que
 * uno quiere que haga una barra que no sabe cuánto falta.
 */

/*
  La curva del llenado: rápida al principio, cada vez más lenta. Es la misma forma que
  tiene la carga de verdad —los archivos entran todos juntos y después se compila de a
  poco— así que la animación sola se parece a lo que está pasando atrás.

  Es una cubic-bezier igual que las de CSS, pero escrita acá porque hace falta poder
  invertirla: dado un nivel de relleno, en qué momento de la animación está. Eso es lo
  que permite adelantar el reloj cuando llega el progreso real.
*/
const CURVA = [0.05, 0.62, 0.15, 1] as const
const DURACION = 26000
/*
  Arranca en 0.015 y no en 0: un relleno de altura cero no se ve, y el primer cuadro
  tiene que mostrar que la cosa empezó. Termina en 0.97 y no en 1 porque llegar al
  borde del logo es decir "listo", y mientras siga cargando no está listo.
*/
const DESDE = 0.015
const HASTA = 0.97

/** La cubic-bezier de CSS, resuelta a mano, en los dos sentidos. */
function bezier(x1: number, y1: number, x2: number, y2: number) {
  const A = (a: number, b: number) => 1 - 3 * b + 3 * a
  const B = (a: number, b: number) => 3 * b - 6 * a
  const Cc = (a: number) => 3 * a
  const calc = (t: number, a: number, b: number) => ((A(a, b) * t + B(a, b)) * t + Cc(a)) * t
  const pend = (t: number, a: number, b: number) => 3 * A(a, b) * t * t + 2 * B(a, b) * t + Cc(a)

  // de x (fracción de tiempo) a t (parámetro de la curva), por Newton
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

  /*
    El sentido inverso por bisección y no por Newton: la curva es monótona pero cerca
    del final su pendiente tiende a cero, y ahí Newton da pasos enormes y se va. La
    bisección es más lenta y no falla nunca, y son veinticuatro iteraciones sobre un
    número: no se nota.
  */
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

const CURVA_RESUELTA = bezier(CURVA[0], CURVA[1], CURVA[2], CURVA[3])

/** De "cuánto quiero que esté lleno" a "en qué milisegundo de la animación es eso". */
function momentoDe(nivel: number) {
  const n = (Math.min(HASTA, Math.max(DESDE, nivel)) - DESDE) / (HASTA - DESDE)
  return CURVA_RESUELTA.xDeY(n) * DURACION
}

/** De "en qué milisegundo va" a "cuánto está lleno". Para empalmar el tramo final. */
function nivelEn(ms: number) {
  return DESDE + CURVA_RESUELTA.y(Math.min(1, Math.max(0, ms / DURACION))) * (HASTA - DESDE)
}

export function Cargando() {
  const started = useStore((s) => s.started)
  const progresoPaso = useStore((s) => s.progreso)
  /*
    Dos fuentes de progreso, porque la carga tiene dos mitades muy distintas:

      1. BAJAR archivos — el modelo del auto y los cinco sets de texturas. Eso lo sabe
         el gestor de carga de three, que es lo que `useProgress` expone.
      2. PRECALENTAR — llevar la escena a cada estado para que compile sus shaders. Eso
         no baja nada, así que el gestor no lo ve, y es lo que MÁS tarda.

    Si solo se mirara lo primero, la barra llegaría al final y después se quedaría
    quieta varios segundos, que es la peor forma de mostrar progreso. Lo primero ocupa
    el 45 % y lo segundo el 55 %.
  */
  const { progress } = useProgress()
  const objetivo = Math.max(progress / 100, 0) * 0.45 + progresoPaso * 0.55

  const ref = useRef<HTMLDivElement>(null)
  const animacion = useRef<Animation | null>(null)
  /*
    Quien pidió ver menos movimiento ve el logo lleno y quieto. Un relleno que sube
    durante veintiséis segundos es, justamente, movimiento sostenido.
  */
  const [quieto] = useState(
    () =>
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches === true,
  )

  // la animación que corre sola. Se crea una vez y nadie más la toca salvo para
  // adelantarla.
  useEffect(() => {
    const el = ref.current
    if (!el || quieto) return
    const a = el.animate(
      [{ transform: `scaleY(${DESDE})` }, { transform: `scaleY(${HASTA})` }],
      {
        duration: DURACION,
        easing: `cubic-bezier(${CURVA.join(',')})`,
        fill: 'forwards',
      },
    )
    animacion.current = a
    return () => {
      a.cancel()
      animacion.current = null
    }
  }, [quieto])

  // el progreso real adelanta el reloj. Solo hacia adelante.
  useEffect(() => {
    const a = animacion.current
    if (!a || started) return
    const va = typeof a.currentTime === 'number' ? a.currentTime : 0
    const quiero = momentoDe(objetivo)
    if (quiero > va) a.currentTime = quiero
  }, [objetivo, started])

  /*
    El final. No es un salto a 1: se empalma desde donde esté el relleno en ese momento
    y se completa en cuatro décimas, que es más rápido que el resto y se lee como "ya
    está", sin ser un corte. Para entonces el hilo principal ya está libre —la escena
    terminó de compilar, que es justamente lo que nos hace llegar acá— así que esta sí
    puede nacer desde JavaScript sin riesgo.
  */
  useEffect(() => {
    if (!started) return
    const el = ref.current
    const a = animacion.current
    if (!el) return
    const desde = a && typeof a.currentTime === 'number' ? nivelEn(a.currentTime) : HASTA
    a?.cancel()
    const fin = el.animate(
      [{ transform: `scaleY(${desde})` }, { transform: 'scaleY(1)' }],
      { duration: 400, easing: 'cubic-bezier(0.3, 0, 0.1, 1)', fill: 'forwards' },
    )
    animacion.current = fin
    return () => fin.cancel()
  }, [started])

  /*
    LA RED DE SEGURIDAD: la carga nunca se queda colgada.

    El perro guardián mira si el progreso SE DETUVO, no cuánto tardó en total. Un tope
    de tiempo fijo es lo primero que uno escribe y está mal: la carga tarda lo que tarde
    la máquina —compilar ciento treinta shaders en una vieja puede ser el doble que en
    una nueva— así que cualquier número que uno elija va a cortar una carga sana en
    algún lado. Lo que de verdad distingue "lento" de "colgado" es si avanza.

    Doce segundos sin moverse un pelo y se entra igual, cortando el precalentado por las
    malas para que no deje la escena a medio apagar. Lo que se pierde es que alguna
    transición tenga un tirón la primera vez; lo que se gana es que la escena SIEMPRE
    abra. Ya hubo un bug que la dejó colgada para siempre y del otro lado hay alguien
    mirando un logo a medio llenar sin saber si esperar o recargar.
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

  const [montado, setMontado] = useState(true)
  /*
    El desmontaje va DESPUÉS del fundido, no junto con él: si el nodo se va en el mismo
    momento en que empieza a desaparecer no hay fundido, hay un corte.
  */
  useEffect(() => {
    if (!started) return
    const t = setTimeout(() => setMontado(false), 1000)
    return () => clearTimeout(t)
  }, [started])

  if (!montado) return null

  return (
    <div className="cargando" data-listo={started}>
      <div className="cargando-logo">
        <div className="cargando-borde" />
        <div className="cargando-hueco" />
        <div
          ref={ref}
          className="cargando-lleno"
          style={quieto ? { transform: `scaleY(${started ? 1 : objetivo})` } : undefined}
        />
      </div>
    </div>
  )
}
