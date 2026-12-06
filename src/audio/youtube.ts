/**
 * El reproductor embebido oficial de YouTube, manejado desde la radio del auto.
 *
 * ===========================================================================
 * POR QUE ESTO Y NO ARCHIVOS DE AUDIO
 * ===========================================================================
 *
 * Esta escena tiene discos de verdad adentro. La musica es de quien la hizo, y la
 * unica forma de que suene acá sin apropiarse de nada es la que el dueño del catalogo
 * ya autorizo: el reproductor embebido de YouTube, que cuenta las reproducciones y
 * las paga igual que si pasaran en youtube.com. No se baja, no se guarda y no se
 * sirve un solo byte de audio desde este proyecto; lo unico que viaja en los datos es
 * el identificador de un video.
 *
 * ===========================================================================
 * LAS REGLAS QUE HAY QUE CUMPLIR, Y DONDE SE CUMPLEN
 * ===========================================================================
 *
 * https://developers.google.com/youtube/terms/required-minimum-functionality
 *
 *   - El reproductor mide por lo menos 200 x 200 px y esta A LA VISTA. Eso lo
 *     garantiza `ui/NowPlaying.tsx`, que es el que lo aloja: no se puede esconder, y
 *     el boton de achicar llega hasta el minimo y no mas.
 *   - Nada se dibuja encima. El iframe esta solo en su caja.
 *   - No se modifica el reproductor ni se le tapan los controles.
 *   - El titulo, el canal y el link al video estan visibles al lado.
 *
 * La radio del auto no reemplaza al reproductor: lo CONTROLA, con la API oficial. Es
 * exactamente para lo que la API existe.
 *
 * ===========================================================================
 * LO QUE NO SE PUEDE SABER DE ANTEMANO
 * ===========================================================================
 *
 * Que un video se deje insertar. El dueño puede desactivar la insercion, y desde
 * afuera eso no se nota: la pagina existe, el video existe, el buscador lo devuelve.
 * Recien cuando lo pones adentro de un reproductor contesta error 101 o 150. Asi que
 * se maneja en vivo: el que falla se anota y se saltea, y el disco sigue sonando con
 * los temas que si entran. Un disco al que le falta un tema es mucho mejor que un
 * disco que se cuelga.
 */

/** los codigos de error de la API que significan "este video no se puede insertar" */
const NO_EMBEBIBLE = new Set([101, 150])
/** y estos significan "este video no existe o no se puede reproducir" */
const NO_REPRODUCIBLE = new Set([2, 5, 100])

export type EstadoYT = 'vacio' | 'cargando' | 'listo' | 'sonando' | 'pausado' | 'fin' | 'error'

interface YTPlayer {
  loadVideoById(id: string): void
  cueVideoById(id: string): void
  playVideo(): void
  pauseVideo(): void
  stopVideo(): void
  setVolume(v: number): void
  mute(): void
  unMute(): void
  getCurrentTime(): number
  getDuration(): number
  getPlayerState(): number
  destroy(): void
}

declare global {
  interface Window {
    YT?: {
      Player: new (el: HTMLElement | string, opciones: unknown) => YTPlayer
      PlayerState: { ENDED: number; PLAYING: number; PAUSED: number; BUFFERING: number; CUED: number }
    }
    onYouTubeIframeAPIReady?: () => void
  }
}

let apiPendiente: Promise<void> | null = null

/**
 * Carga el script de la API una sola vez por pagina.
 *
 * `onYouTubeIframeAPIReady` es un nombre global que la API llama cuando termina: es
 * de los ultimos rincones de la web donde todavia se hace asi. Si ya estaba definido
 * —porque otro pedazo de codigo lo puso— se respeta y se lo llama tambien, en vez de
 * pisarlo.
 */
export function cargarAPI(): Promise<void> {
  if (typeof window === 'undefined') return Promise.resolve()
  if (window.YT?.Player) return Promise.resolve()
  if (apiPendiente) return apiPendiente

  apiPendiente = new Promise<void>((resolver, rechazar) => {
    const anterior = window.onYouTubeIframeAPIReady
    window.onYouTubeIframeAPIReady = () => {
      anterior?.()
      resolver()
    }
    const s = document.createElement('script')
    s.src = 'https://www.youtube.com/iframe_api'
    s.async = true
    s.onerror = () => rechazar(new Error('no se pudo cargar la API de YouTube'))
    document.head.appendChild(s)
    // Sin conexion el script no llega y la promesa no se resuelve nunca. La radio
    // tiene que poder decir NO DISC DATA en vez de quedarse esperando para siempre.
    setTimeout(() => rechazar(new Error('la API de YouTube no contesto')), 15000)
  })
  return apiPendiente
}

export interface AvisosYT {
  onEstado?: (e: EstadoYT) => void
  /** el tema termino solo: hay que pasar al siguiente */
  onFin?: () => void
  /** este video no se puede insertar o no existe */
  onVideoCaido?: (videoId: string, codigo: number) => void
}

/**
 * Un reproductor, con la lista de temas del disco que esta puesto.
 *
 * Carga UN video por vez y no una playlist de YouTube, aunque los datos traigan el id
 * de la playlist. La razon es el control: con una playlist adentro del reproductor,
 * el orden, el salteo y el "que esta sonando" los decide YouTube, y la radio del auto
 * pasa a ser una sugerencia. Cargando video por video, el disco es nuestro —el orden
 * es el del disco de verdad, el boton de siguiente es el de la radio— y los temas que
 * no se dejan insertar se pueden saltear sin que el reproductor se trabe.
 *
 * El id de la playlist igual se guarda en los datos: es de donde salieron los temas y
 * va en los creditos.
 */
export class ReproductorYT {
  private player: YTPlayer | null = null
  private pendiente: { id: string; arrancar: boolean } | null = null
  private avisos: AvisosYT = {}
  private listo = false
  /** los videos que contestaron que no se dejan insertar */
  readonly caidos = new Set<string>()

  async montar(contenedor: HTMLElement, avisos: AvisosYT) {
    this.avisos = avisos
    await cargarAPI()
    if (!window.YT?.Player) throw new Error('la API de YouTube no quedo disponible')

    /*
      En desarrollo queda a mano desde la consola, como __store y __scene. Es lo que
      permite contestar "¿suenan los 19?" sin escucharlos uno por uno: el reproductor
      dice en que estado esta y cuanto avanzo, y los temas que no se dejan insertar
      quedan en `caidos`.
    */
    if (import.meta.env.DEV) (window as unknown as Record<string, unknown>).__yt = this

    this.player = new window.YT.Player(contenedor, {
      width: '100%',
      height: '100%',
      playerVars: {
        /*
          `playsinline` para que en vez de apoderarse de la pantalla se quede en su
          caja, `rel: 0` para que al terminar no ofrezca videos de otros, y `origin`
          porque la API lo pide para hablar con el iframe desde otra pagina.

          No se le tocan los controles: las reglas de YouTube dicen que el
          reproductor va como viene.
        */
        playsinline: 1,
        rel: 0,
        origin: window.location.origin,
      },
      events: {
        onReady: () => {
          this.listo = true
          this.avisos.onEstado?.('listo')
          if (this.pendiente) {
            const p = this.pendiente
            this.pendiente = null
            this.poner(p.id, p.arrancar)
          }
        },
        onStateChange: (e: { data: number }) => {
          const S = window.YT!.PlayerState
          if (e.data === S.ENDED) {
            this.avisos.onEstado?.('fin')
            this.avisos.onFin?.()
          } else if (e.data === S.PLAYING) this.avisos.onEstado?.('sonando')
          else if (e.data === S.PAUSED) this.avisos.onEstado?.('pausado')
          else if (e.data === S.BUFFERING) this.avisos.onEstado?.('cargando')
        },
        onError: (e: { data: number }) => {
          const id = this.videoActual
          if (id && (NO_EMBEBIBLE.has(e.data) || NO_REPRODUCIBLE.has(e.data))) {
            this.caidos.add(id)
            this.avisos.onVideoCaido?.(id, e.data)
          } else {
            this.avisos.onEstado?.('error')
          }
        },
      },
    })
  }

  private videoActual: string | null = null

  /** el estado crudo del reproductor y cuanto avanzo, para la verificacion a mano */
  diagnostico() {
    return {
      listo: this.listo,
      video: this.videoActual,
      estado: this.player?.getPlayerState?.() ?? null,
      segundo: (this.player as unknown as { getCurrentTime?: () => number })?.getCurrentTime?.() ?? null,
      caidos: [...this.caidos],
    }
  }

  /** pone un video. `arrancar` false lo deja cargado y quieto (es el READING del equipo) */
  poner(videoId: string, arrancar: boolean) {
    this.videoActual = videoId
    if (!this.player || !this.listo) {
      this.pendiente = { id: videoId, arrancar }
      return
    }
    if (arrancar) this.player.loadVideoById(videoId)
    else this.player.cueVideoById(videoId)
  }

  /*
    LOS METODOS DEL REPRODUCTOR EXISTEN RECIEN CUANDO ESTA LISTO.

    `new YT.Player` devuelve el objeto en el acto, pero `stopVideo`, `setVolume` y
    compañia los pega la API despues, cuando el iframe termino de cargar. Llamarlos
    antes tira un TypeError, y como estas llamadas salen de un efecto de React, el
    error tumbaba la pagina entera: la prueba del flujo lo encontro expulsando un disco
    con el reproductor todavia cargando (doc 09). Antes de `onReady` no hay nada que
    parar ni que bajar: lo que importa queda en `pendiente` o se aplica al llegar.
  */
  private llamar(f: (p: NonNullable<typeof this.player>) => void) {
    if (!this.player || !this.listo) return
    try {
      f(this.player)
    } catch {
      // el iframe se fue o la API cambio: el equipo sigue andando sin musica
    }
  }

  play() {
    this.llamar((p) => p.playVideo())
  }

  pause() {
    this.llamar((p) => p.pauseVideo())
  }

  stop() {
    this.videoActual = null
    this.pendiente = null
    this.llamar((p) => p.stopVideo())
    this.avisos.onEstado?.('vacio')
  }

  /** volumen de 0 a 1, como lo maneja la perilla */
  setVolumen(v: number) {
    this.llamar((p) => p.setVolume(Math.round(Math.min(1, Math.max(0, v)) * 100)))
  }

  setMudo(m: boolean) {
    this.llamar((p) => (m ? p.mute() : p.unMute()))
  }

  /** segundos del tema, leidos del reproductor. Es lo que muestra el display. */
  get tiempo() {
    try {
      return this.player?.getCurrentTime() ?? 0
    } catch {
      return 0
    }
  }

  get duracion() {
    try {
      return this.player?.getDuration() ?? 0
    } catch {
      return 0
    }
  }

  get hayReproductor() {
    return !!this.player && this.listo
  }

  get video() {
    return this.videoActual
  }

  destruir() {
    try {
      this.player?.destroy()
    } catch {
      // si el iframe ya se fue, destruirlo tira: no es un problema de nadie
    }
    this.player = null
    this.listo = false
  }
}
