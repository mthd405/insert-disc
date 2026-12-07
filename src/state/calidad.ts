import { create } from 'zustand'

/**
 * LA CALIDAD SE ACOMODA A LA COMPUTADORA (pedido de Santi: "que se pueda usar en
 * cualquier computadora, sin perder tanta calidad, pero que sea fluido").
 *
 * Lo que paso: con el enlace `?dpr=1` a sus amigos les anduvo mucho mejor, y uno con
 * una netbook pudo entrar pero no usarlo. La escena estaba hecha para una sola
 * maquina: 5 megapixeles de presupuesto, nunca menos de 1,25 veces la pantalla y los
 * ocho pases de imagen siempre. En una placa integrada eso es demasiado.
 *
 * DOS NIVELES. La primera version tuvo cuatro, y comparadas lado a lado la alta, la
 * media y la baja se veian practicamente iguales: la supermuestra a 2x y la oclusion
 * ambiental costaban mucho y casi no se notaban. Santi: "si son muy identicos, el
 * nivel maximo no vale la pena; resoluciones bajas y una muy baja para PCs malas".
 *
 *   1  normal   la resolucion de la pantalla (dpr 0,85 a 1, 2,5 Mpx), sin oclusion
 *               ambiental, desenfoque a 1080. Para todos.
 *   0  minima   0,7 Mpx (dpr 0,6 a 0,85), desenfoque a 480, sin aire, sin los autos de
 *               la avenida, el arte de los discos a 512. Para las computadoras que no
 *               llegan.
 *
 * El desenfoque y el bloom quedan hasta en la minima: sin ellos la calle sale nitida y
 * un farol es una mancha blanca dura, que es otra escena; a esa resolucion cuestan poco.
 *
 * DE DONDE SALE EL NIVEL
 *
 *   1. Una adivinanza antes de dibujar nada: un renderizador por software, o una placa
 *      integrada en una maquina de cuatro hilos o menos (una netbook), arrancan en la
 *      minima. Todo lo demas, en la normal.
 *   2. Despues, el ritmo de verdad: con la escena adentro se miden los cuadros en
 *      tandas de dos segundos. Si TRES tandas seguidas van lentas (la mediana por
 *      encima de 26 ms, unos 38 cuadros por segundo, o de 1,5 veces el ritmo que eligio
 *      la escena) pasa a la minima. Seis segundos lentos y no menos: abrir el
 *      apoyabrazos o agarrar un disco tiene sus tirones y no dicen nada de la maquina.
 *      Si en la minima va sobrada tres tandas seguidas, vuelve a la normal; si al
 *      volver cae otra vez en menos de 30 s, se queda en la minima y no anda subiendo
 *      y bajando. (Una ventana tapada por otra tambien puede ir lenta sin estar
 *      escondida: por eso puede volver.)
 *   3. Y se fija si bajar SIRVIO. A veces el ritmo no lo pone la placa: Chrome frena
 *      una ventana que no tiene el foco, y el ahorro de bateria de una notebook topa
 *      en 30 cuadros. Con eso los cuadros van lentos y parejos en cualquier nivel (en
 *      la 3080 de Santi, 27 ms clavados en la normal y en la minima). Si dos tandas
 *      despues de bajar la mediana no mejoro al menos un 10 %, bajar no sirvio: vuelve
 *      a la normal y ese ritmo ya no cuenta como lento; tiene que empeorar un 30 % mas
 *      para volver a bajar. Y sin el foco no se mide nada: lo que se ve de reojo mientras
 *      se usa otra ventana no dice como anda la escena.
 *
 * `?calidad=0` o `?calidad=1` lo fija y apaga el ajuste, para comparar. `?dpr=` sigue
 * pisando solo la resolucion. `__calidad.getState().historial` dice que paso y por que.
 */
export type Nivel = 0 | 1

export interface Ajustes {
  presupuestoPx: number
  dprMin: number
  dprMax: number
  /** muestras de la oclusion ambiental; 0 = sin oclusion */
  ao: number
  /** alto interno del desenfoque de foco; 0 = sin desenfoque */
  dof: number
  bloom: boolean
  aire: boolean
}

export const AJUSTES: Record<Nivel, Ajustes> = {
  1: { presupuestoPx: 2.5e6, dprMin: 0.85, dprMax: 1, ao: 0, dof: 1080, bloom: true, aire: true },
  0: { presupuestoPx: 0.7e6, dprMin: 0.6, dprMax: 0.85, ao: 0, dof: 480, bloom: true, aire: false },
}

const FIJO: Nivel | null = (() => {
  if (typeof window === 'undefined') return null
  const v = parseInt(new URLSearchParams(location.search).get('calidad') ?? '', 10)
  return v === 0 || v === 1 ? v : null
})()

/** el nombre de la placa, de un contexto de prueba que se tira enseguida */
function nombreDeLaPlaca(): string {
  try {
    const c = document.createElement('canvas')
    const g = c.getContext('webgl2') ?? c.getContext('webgl')
    if (!g) return 'sin webgl'
    const ext = g.getExtension('WEBGL_debug_renderer_info')
    const nombre = String(ext ? g.getParameter(ext.UNMASKED_RENDERER_WEBGL) : g.getParameter(g.RENDERER))
    g.getExtension('WEBGL_lose_context')?.loseContext()
    return nombre
  } catch {
    return ''
  }
}

function adivinar(): { nivel: Nivel; placa: string } {
  if (typeof window === 'undefined') return { nivel: 1, placa: '' }
  const placa = nombreDeLaPlaca()
  const p = placa.toLowerCase()
  const software = /swiftshader|llvmpipe|softpipe|basic render|software|sin webgl/.test(p)
  const integrada =
    // las dedicadas primero: una NVIDIA o una Radeon RX en una notebook con Intel adentro
    !/nvidia|geforce|quadro|radeon rx|radeon pro|radeon r9|arc a/.test(p) &&
    /intel|uhd|iris|hd graphics|mali|adreno|powervr|radeon\(tm\) graphics|radeon graphics|vega \d+ graphics/.test(p)
  const hilos = navigator.hardwareConcurrency || 8
  return { nivel: software || (integrada && hilos <= 4) ? 0 : 1, placa }
}

interface EstadoCalidad {
  nivel: Nivel
  /** con que nivel arranco (la adivinanza) */
  inicial: Nivel
  placa: string
  /** volvio a la normal y cayo otra vez enseguida: se queda en la minima */
  trabado: boolean
  /** cuando volvio a la normal por ultima vez (performance.now), o null */
  subioEn: number | null
  /** que paso y por que, para leer desde la consola */
  historial: string[]
  bajar: (por: string) => void
  /** `deshacer`: bajar no sirvio; vuelve aunque este trabado y sin contar como rebote */
  subir: (por: string, deshacer?: boolean) => void
}

const primero = adivinar()
const seg = () => (performance.now() / 1000).toFixed(1) + ' s'

export const useCalidad = create<EstadoCalidad>((set, get) => ({
  nivel: FIJO ?? primero.nivel,
  inicial: FIJO ?? primero.nivel,
  placa: primero.placa,
  trabado: FIJO !== null,
  subioEn: null,
  historial: [`${seg()} arranca en ${FIJO ?? primero.nivel}${FIJO !== null ? ' (fijo)' : ''} · ${primero.placa}`],
  bajar: (por) => {
    const s = get()
    if (FIJO !== null || s.nivel === 0) return
    // si cae a menos de 30 s de haber vuelto, volver fue un error: se queda abajo. Si
    // cae mucho despues (la ventana quedo detras de otra, por ejemplo), puede volver.
    const enseguida = s.subioEn !== null && performance.now() - s.subioEn < 30000
    set({ nivel: 0, trabado: s.trabado || enseguida, historial: [...s.historial, `${seg()} baja a 0 · ${por}`] })
  },
  subir: (por, deshacer = false) => {
    const s = get()
    if (FIJO !== null || s.nivel === 1 || (s.trabado && !deshacer)) return
    set({
      nivel: 1,
      subioEn: deshacer ? s.subioEn : performance.now(),
      historial: [...s.historial, `${seg()} ${deshacer ? 'vuelve' : 'sube'} a 1 · ${por}`],
    })
  },
}))

export const ajustesActuales = () => AJUSTES[useCalidad.getState().nivel]
export const useAjustes = () => useCalidad((s) => AJUSTES[s.nivel])

if (typeof window !== 'undefined') {
  ;(window as unknown as Record<string, unknown>).__calidad = useCalidad
}

/* ------------------------------------------------------------------ el ajuste */

const TANDA_MS = 2000
/** despues de entrar y de cada cambio de nivel: los buffers se rearman y hay shaders nuevos */
const ESPERA_MS = 3500

let tanda: number[] = []
let previo = 0
let inicioTanda = 0
let quietoHasta = 0
let lentas = 0
let buenas = 0
/** recien bajo: la mediana de antes, para ver si bajar sirvio */
let prueba: { antes: number; tandas: number } | null = null
/** un ritmo que no depende de la escena (bajar no lo mejoro); 0 = ninguno */
let topeExterno = 0

/**
 * Lo llama un useFrame en cada cuadro dibujado (ver `AjusteDeCalidad` en App.tsx).
 * Junta los intervalos y cada dos segundos decide. `esperado` es cuanto deberia durar
 * un cuadro con el ritmo que eligio la escena (en 165 Hz se dibuja uno de cada dos).
 */
export function anotarCuadro(ahora: number, esperado: number, enEscena: boolean) {
  if (FIJO !== null) return
  if (!enEscena || document.visibilityState !== 'visible' || !document.hasFocus()) {
    // pestaña escondida, ventana sin foco o todavia cargando: nada de esto mide la escena
    previo = 0
    tanda = []
    lentas = 0
    buenas = 0
    quietoHasta = Math.max(quietoHasta, ahora + ESPERA_MS)
    return
  }
  if (previo) tanda.push(ahora - previo)
  previo = ahora
  if (!inicioTanda) inicioTanda = ahora
  if (ahora < quietoHasta) {
    tanda = []
    inicioTanda = ahora
    return
  }
  if (ahora - inicioTanda < TANDA_MS || tanda.length < 6) return

  const orden = tanda.slice().sort((a, b) => a - b)
  const mediana = orden[Math.floor(orden.length / 2)]
  const p90 = orden[Math.floor(orden.length * 0.9)]
  tanda = []
  inicioTanda = ahora

  const { nivel, trabado } = useCalidad.getState()
  const limite = Math.max(esperado * 1.5, 26)
  const dato = `mediana ${mediana.toFixed(1)} ms, p90 ${p90.toFixed(1)} ms, limite ${limite.toFixed(1)}`
  if (import.meta.env.DEV) {
    const w = window as unknown as { __tandas?: string[] }
    ;(w.__tandas ??= []).push(`${seg()} ${dato}`)
  }
  if (prueba) {
    if (nivel !== 0 || mediana < prueba.antes * 0.9) prueba = null // sirvio (o ya volvio)
    else if (++prueba.tandas >= 2) {
      const antes = prueba.antes
      prueba = null
      topeExterno = antes
      lentas = 0
      useCalidad.getState().subir(`bajar no sirvio (${antes.toFixed(1)} -> ${dato}): el ritmo lo pone otra cosa`, true)
      quietoHasta = ahora + ESPERA_MS
      return
    }
  }
  if (mediana > limite && (!topeExterno || mediana > topeExterno * 1.3)) {
    buenas = 0
    if (++lentas >= 3 && nivel === 1) {
      lentas = 0
      useCalidad.getState().bajar(dato)
      prueba = { antes: mediana, tandas: 0 }
      quietoHasta = ahora + ESPERA_MS
    }
    return
  }
  lentas = 0
  if (nivel === 0 && !trabado && mediana <= esperado * 1.1 && p90 < limite) {
    if (++buenas >= 3) {
      buenas = 0
      useCalidad.getState().subir(dato)
      quietoHasta = ahora + ESPERA_MS
    }
  } else buenas = 0
}
