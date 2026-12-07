import { create } from 'zustand'
import { ALBUMS, albumById, type AlbumSource } from '../data/albums'

export type View = 'cabin' | 'inspect'

/**
 * A QUE LE ESTAS PRESTANDO ATENCION.
 *
 * "Me parece que en vez de cambiar de escena rapidamente, si hago clic en el lugar
 * donde esta la casetera, la camara va a ese lugar y queda como en zoom, y ahi puedo
 * toquetear el volumen, cambiar el track, apagarla, prenderla. Despues lo mismo con
 * la guantera: cuando hago clic, hago zoom, y ahi recien la puedo abrir. Porque
 * abrirla de una es como un poco raro."
 *
 * Tiene razon, y la razon es mas general que el ejemplo. Hasta ahora un clic hacia
 * DOS cosas a la vez: movia la camara y operaba el objeto. Eso convierte cualquier
 * pieza del auto en un boton — apretas la guantera y la guantera se abre, como un
 * menu— y es justo lo que la escena no quiere ser. Adentro de un auto uno no abre
 * nada sin antes mirarlo: primero girás la cabeza, despues estirás la mano. Son dos
 * gestos y tienen que ser dos clics.
 *
 * Asi que el foco se separa de la accion. Mientras no estas mirando una cosa, esa
 * cosa tiene UN solo blanco —todo el frente del equipo, toda la tapa de la guantera—
 * y lo unico que hace es traerte. Una vez que estas ahi, recien ahi aparecen los
 * botones, la perilla, la manija.
 *
 * El efecto de costado es que los controles chicos dejan de ser clickeables desde la
 * pose de cabina, donde miden cuatro pixeles y pegarle a uno es loteria. En la pose
 * del equipo un boton mide treinta.
 */
/*
  OJO: LA GUANTERA NO ESTA EN LA ESCENA.

  Santi dijo "despues lo mismo con la guantera, cuando hago clic hago zoom y ahi
  recien la puedo abrir". El compartimento que el abre es EL APOYABRAZOS: la guantera
  y la visera se sacaron de la escena hace varias rondas (ver el comentario en
  scene/Scene.tsx — el modelo del Jaguar no tiene hueco de guantera, y fabricarlo a
  ojo sobre geometria maciza se veia peor que no tenerlo). Asi que la regla se aplica
  donde de verdad vive: la tapa del apoyabrazos.

  'glovebox' y 'visor' se quedan en el tipo porque los componentes existen y estan
  listos —con su paso de foco ya puesto— para el dia que vuelvan.
*/
export type Foco = 'radio' | 'console' | 'glovebox' | 'visor' | null

interface State {
  /** la escena está lista: terminó la carga y el precalentado */
  started: boolean
  /**
   * La persona ENTRÓ: hizo clic en "enjoy the rain." de la pantalla de carga. Recién
   * ahí se crea el audio y empieza la lluvia, porque ese clic es el gesto que el
   * navegador exige para dejar sonar algo. Nada suena antes. Con `?auto=1`, entra solo
   * y sin sonido. Ver Cargando.tsx.
   */
  adentro: boolean
  entrar: () => void
  view: View

  /**
   * Que estas mirando de cerca. Ver el comentario de `Foco` arriba.
   *
   * No es lo mismo que `openDrawer`: podes estar mirando la guantera con la guantera
   * cerrada, que es justamente el estado que faltaba.
   */
  foco: Foco
  mirar: (f: Foco) => void

  /** qué compartimento está abierto */
  openDrawer: AlbumSource | null
  /** el CD que tengo en la mano, mirándolo de cerca */
  inspectId: string | null
  /**
   * Cuando se guardo la ultima caja (performance.now). La fila del apoyabrazos no
   * deja agarrar otra hasta que pase un momento: ver `GRACIA_FILA_MS` en Console.tsx.
   */
  guardadaEn: number
  /** la tapa de la caja está abierta */
  caseOpen: boolean
  /** estoy viendo la contratapa */
  caseFlipped: boolean

  /** el disco que está adentro del stereo */
  loadedId: string | null

  /**
   * EL DISCO QUE ESTA FUERA DE SU CAJA, en el equipo.
   *
   * No es lo mismo que `loadedId` y la diferencia es justo el punto 1.1.4: al
   * expulsar, `loadedId` queda en null —el equipo no tiene disco, el display dice
   * NO DISC— pero el disco sigue ahi, asomando por la ranura. Recien vuelve a su
   * caja cuando lo agarras.
   *
   * De aca sale tambien si una caja esta vacia (punto 1.1.2): una caja esta vacia
   * cuando su disco es este. No hace falta guardarlo aparte, y asi no puede quedar
   * descolgado —un disco en dos lugares a la vez, o una caja vacia para siempre—.
   */
  enRanura: string | null
  /** agarrar el disco que asoma: vuelve a su caja */
  sacarDeRanura: () => void
  /**
   * EL DISCO QUE ESTA VOLANDO DE VUELTA A SU CAJA, o null. Mientras vuela, su caja
   * del apoyabrazos no lo muestra: un disco no puede estar en dos lugares. Lo maneja
   * `DiscoDeVuelta` en HeadUnit.tsx.
   */
  volviendo: string | null

  /**
   * UN AVISO CORTO EN EL DISPLAY DEL EQUIPO.
   *
   * Punto 1.1.6: "si un tema falla en YouTube, saltar al siguiente y mostrar el aviso
   * en el display". Saltar ya se hacia; lo que faltaba era decirlo. Sin aviso, un tema
   * que no se puede insertar se ve igual que un tema que dura cero segundos: el equipo
   * pasa solo al siguiente y parece que se volvio loco.
   *
   * Va en el store y no en el reproductor porque el que lo tiene que contar es el
   * display, que no sabe nada de YouTube ni tiene por que saberlo.
   *
   * `avisoHasta` es una marca de tiempo y no un temporizador: el display se redibuja
   * igual cada tres cuadros, asi que preguntar "¿ya paso?" sale gratis y no deja un
   * `setTimeout` suelto que pueda escribir sobre un aviso mas nuevo.
   */
  aviso: string | null
  avisoHasta: number
  avisar: (texto: string, ms?: number) => void
  /**
   * El equipo está LEYENDO el disco.
   *
   * Punto H1 del documento. Un reproductor de CD de los 90 no arranca cuando el disco
   * entra: el motor lo acelera, el láser busca el TOC y recién después suena. Son uno
   * o dos segundos en los que la pantalla dice READING y no pasa nada más, y esa
   * espera es la mitad de lo que hace que poner un disco se SIENTA como poner un
   * disco. Sin ella, meter el CD y que empiece a sonar en el mismo cuadro se lee a
   * botón de interfaz.
   */
  leyendo: boolean
  terminarLectura: () => void

  /**
   * Cuánto suena la lluvia, aparte de la música. Es un control de verdad del equipo
   * (punto H3): uno baja la lluvia para escuchar el disco, o baja el disco para
   * escuchar la lluvia, y las dos cosas son formas de estar ahí adentro.
   */
  rainVolume: number
  setRainVolume: (v: number) => void

  /**
   * Silencio total. Con tecla M y con un botón en la pantalla.
   *
   * Hace falta un control de verdad y no "bajá los dos volúmenes": esto es una
   * escena con lluvia constante, y a veces uno la quiere escuchar y a veces uno está
   * trabajando al lado. Sin un mudo a mano, la única salida es cerrar la pestaña.
   *
   * Se guarda en el navegador: si lo silenciaste una vez, la próxima vez que entres
   * sigue silenciado. Volver a hacer ruido sin avisar es de las cosas que más
   * molestan de una página.
   */
  mute: boolean
  toggleMute: () => void

  /**
   * Cuánto va del precalentado, de 0 a 1. Lo usa el logo de carga para llenarse.
   *
   * Va aparte del progreso de descarga que lleva three: bajar los archivos y
   * precalentar los estados son dos cosas distintas y la segunda es la que más
   * tarda. Ver `Cargando.tsx`.
   */
  progreso: number
  setProgreso: (v: number) => void
  power: boolean
  playing: boolean
  trackIndex: number
  volume: number

  /** segundos transcurridos del tema actual, para la pantallita */
  elapsed: number

  /** qué está señalando el cursor, para el cartelito de abajo */
  hover: string | null

  /**
   * El plafón del techo. Arranca apagado porque la cabina tiene que estar oscura:
   * la luz de adentro es un gesto, no el estado por defecto. Mirar un disco lo
   * prende solo (es lo que uno hace de verdad), y el interruptor lo deja prendido.
   */
  dome: boolean
  toggleDome: () => void

  /**
   * La luz del compartimento. Es un interruptor de verdad, no un automatismo: se
   * prende y se apaga con un clic y se queda como la dejaste. Antes se encendía sola
   * al abrir la tapa, que es lo que hace una guantera pero no un apoyabrazos, y
   * además no dejaba ver nunca los discos como se ven de verdad: con la luz de la
   * calle y nada más.
   */
  luzConsola: boolean
  toggleLuzConsola: () => void

  /**
   * Tenés el disco suelto en la mano, yendo hacia el equipo.
   *
   * Es el punto G7 del documento: mientras llevás un disco, TODO lo demás deja de
   * responder menos la ranura. Sin esto, al pasar el disco por encima del
   * apoyabrazos el clic de soltar le llegaba a la tapa y la volvía a abrir, con el
   * disco en el aire y la cámara yéndose a la consola. Un disco en la mano es una
   * mano ocupada: con la otra no estás abriendo nada.
   */
  discoEnMano: boolean
  setDiscoEnMano: (v: boolean) => void

  /** la tapa apoyabrazos de la consola, donde vive la colección */
  consoleOpen: boolean
  toggleConsole: () => void
  /** qué disco de la fila está señalando el cursor */
  hoverId: string | null
  setHoverId: (id: string | null) => void

  start: () => void
  setHover: (h: string | null) => void
  toggleDrawer: (d: AlbumSource) => void
  closeDrawer: () => void
  inspect: (id: string) => void
  stopInspect: () => void
  toggleCase: () => void
  flipCase: () => void
  load: (id: string) => void
  eject: () => void
  togglePower: () => void
  togglePlay: () => void
  next: () => void
  prev: () => void
  setVolume: (v: number) => void
  setElapsed: (s: number) => void
}

export const useStore = create<State>((set, get) => ({
  /*
    `started` ya no es "el usuario apretó el botón": es "la escena está lista".

    La portada con el botón se fue (punto I1). Ahora esto se enciende solo cuando
    termina el precalentado, y lo que hace es dos cosas: levantar el logo de carga y
    habilitar el movimiento de cámara con el mouse.

    `?auto=1` lo enciende de entrada, sin esperar. Es para capturar: con el
    precalentado, la carga tarda varios segundos y no tiene sentido pagarlos en cada
    captura. El audio no arranca hasta que haya un gesto de verdad del usuario — eso
    lo exige el navegador, no nosotros — así que saltearlo no rompe nada.
  */
  started: typeof window !== 'undefined' && new URLSearchParams(location.search).has('auto'),
  adentro: typeof window !== 'undefined' && new URLSearchParams(location.search).has('auto'),
  entrar: () => set({ adentro: true }),
  view: 'cabin',
  foco: null,
  openDrawer: null,
  inspectId: null,
  guardadaEn: -1e9,
  caseOpen: false,
  caseFlipped: false,
  loadedId: null,
  enRanura: null,
  volviendo: null,
  aviso: null,
  avisoHasta: 0,
  leyendo: false,
  /*
    G1: la lluvia arranca BAJA.

    Estaba en 0,75 y era lo primero que se escuchaba al entrar, por encima de la
    musica. Y esta al reves de lo que la escena quiere decir: la lluvia es el lugar
    donde estas, no lo que estas haciendo. Un ambiente que tapa es un ambiente que
    pide atencion, y lo que uno queria era poder quedarse.

    0,3 la deja presente —se oye el repiqueteo en el techo, que es la mitad del clima—
    y por debajo de un disco a volumen normal. El que la quiera mas fuerte la sube
    desde la barra de abajo; el que no, no tiene que hacer nada.
  */
  rainVolume: 0.3,
  mute: typeof window !== 'undefined' && localStorage.getItem('mthd_mute') === '1',
  progreso: 0,
  power: false,
  playing: false,
  trackIndex: 0,
  volume: 0.65,
  elapsed: 0,
  hover: null,
  dome: false,
  consoleOpen: false,
  luzConsola: false,
  discoEnMano: false,
  hoverId: null,

  toggleDome: () => set((s) => ({ dome: !s.dome })),
  // abrir el apoyabrazos es estar mirando el apoyabrazos
  toggleConsole: () =>
    set((s) => ({
      consoleOpen: !s.consoleOpen,
      hoverId: null,
      foco: 'console',
      openDrawer: null,
    })),
  toggleLuzConsola: () => set((s) => ({ luzConsola: !s.luzConsola })),
  setDiscoEnMano: (discoEnMano) => set({ discoEnMano }),
  setHoverId: (hoverId) => set({ hoverId }),

  start: () => set({ started: true }),
  setHover: (hover) => set({ hover }),

  /*
    Irse de un compartimento lo CIERRA.

    Podria dejarse abierto, y al principio lo deje: cuesta menos y no rompe nada. Pero
    lo que se ve despues es una guantera abierta a tus espaldas mientras mirás la
    radio, y eso no es un estado que exista adentro de un auto — uno cierra la
    guantera cuando termina, sin pensarlo. Dejarla abierta hace que el auto parezca
    una maqueta con partes movibles en vez de un auto.
  */
  mirar: (foco) =>
    set((s) => {
      if (foco === s.foco) return {}
      const cerrar = s.openDrawer && s.openDrawer !== foco ? { openDrawer: null } : {}
      return { foco, hover: null, ...cerrar }
    }),

  toggleDrawer: (d) =>
    set((s) => ({ openDrawer: s.openDrawer === d ? null : d, hover: null })),
  closeDrawer: () => set({ openDrawer: null }),

  inspect: (id) =>
    set({ view: 'inspect', inspectId: id, caseOpen: false, caseFlipped: false, foco: null }),
  stopInspect: () =>
    set((s) => ({
      view: 'cabin',
      inspectId: null,
      caseOpen: false,
      caseFlipped: false,
      guardadaEn: s.view === 'inspect' ? performance.now() : s.guardadaEn,
    })),

  toggleCase: () => set((s) => ({ caseOpen: !s.caseOpen })),
  flipCase: () => set((s) => ({ caseFlipped: !s.caseFlipped })),

  load: (id) =>
    set({
      loadedId: id,
      aviso: null,
      avisoHasta: 0,
      /*
        El disco que estaba —si habia— vuelve solo a su caja con esto, porque
        `enRanura` es UNO solo: punto 1.1.5, "si ponés otro, el que estaba sale solo".
      */
      enRanura: id,
      view: 'cabin',
      inspectId: null,
      caseOpen: false,
      caseFlipped: false,
      openDrawer: null,
      /*
        Doc 10, D3: la camara se QUEDA en la radio. Antes volvia sola a la vista de
        manejo en cuanto el disco entraba, y te perdias justo lo que acababas de hacer:
        el disco tragado, READING, el primer tema en el display. Sale el que quiere, con
        la rueda hacia abajo o con un clic afuera (ver `onPointerMissed` en App.tsx).
      */
      foco: 'radio',
      // al poner el disco se cierra el apoyabrazos: tenes una mano ocupada
      consoleOpen: false,
      hoverId: null,
      power: true,
      // no arranca sonando: primero lee. Ver `leyendo`.
      leyendo: true,
      playing: false,
      trackIndex: 0,
      elapsed: 0,
    }),

  terminarLectura: () => set((s) => (s.loadedId ? { leyendo: false, playing: true } : {})),
  setRainVolume: (v) => set({ rainVolume: Math.min(1, Math.max(0, v)) }),

  setProgreso: (progreso) => set({ progreso }),

  toggleMute: () =>
    set((s) => {
      const mute = !s.mute
      try {
        localStorage.setItem('mthd_mute', mute ? '1' : '0')
      } catch {
        // navegacion privada o almacenamiento bloqueado: el mudo igual funciona,
        // solo que no se acuerda. No es motivo para romper nada.
      }
      return { mute }
    }),

  /*
    Expulsar NO devuelve el disco a su caja: lo deja asomando. Por eso `enRanura` no
    se toca aca. Ver el comentario de `enRanura`.
  */
  eject: () =>
    set({ loadedId: null, playing: false, leyendo: false, trackIndex: 0, elapsed: 0, aviso: null }),

  sacarDeRanura: () => set({ enRanura: null }),

  avisar: (texto, ms = 2600) => set({ aviso: texto, avisoHasta: performance.now() + ms }),

  togglePower: () =>
    set((s) => {
      const power = !s.power
      return { power, playing: power ? s.playing && !!s.loadedId : false }
    }),

  togglePlay: () =>
    set((s) => (s.loadedId && s.power ? { playing: !s.playing } : {})),

  next: () =>
    set((s) => {
      const a = albumById(s.loadedId)
      if (!a) return {}
      return { trackIndex: (s.trackIndex + 1) % a.tracks.length, elapsed: 0, playing: true }
    }),

  prev: () =>
    set((s) => {
      const a = albumById(s.loadedId)
      if (!a) return {}
      // como en un equipo de verdad: si pasaron más de 3 segundos, vuelve al principio del tema
      if (s.elapsed > 3) return { elapsed: 0 }
      return { trackIndex: (s.trackIndex - 1 + a.tracks.length) % a.tracks.length, elapsed: 0 }
    }),

  setVolume: (v) => set({ volume: Math.min(1, Math.max(0, v)) }),
  setElapsed: (elapsed) => set({ elapsed }),
}))

/*
  El store a mano desde la consola, solo en desarrollo.

  Es la unica forma de PROBAR a proposito las cosas que dependen del estado sin tener
  que llegar a ellas a fuerza de clics. El punto E2 del documento pide literalmente
  "probalo a proposito: soltá el clic afuera de la ventana, cambiá de pestaña a mitad
  de arrastre", y para eso hay que poder poner la escena en el estado del arrastre y
  despues disparar el evento. Hacerlo a mano, a ojo, no prueba nada: no se puede
  repetir ni decir despues si el caso que fallaba es el que se probo.
*/
if (import.meta.env.DEV && typeof window !== 'undefined') {
  ;(window as unknown as Record<string, unknown>).__store = useStore
}

/** el álbum que está sonando ahora */
export const useLoadedAlbum = () => albumById(useStore((s) => s.loadedId))
export const useInspectAlbum = () => albumById(useStore((s) => s.inspectId))

export { ALBUMS }
