import { useEffect, useRef, useState, type ReactNode } from 'react'
import { useInspectAlbum, useLoadedAlbum, useStore } from '../state/store'
import { ALBUMS, HAY_DISCOS_REALES } from '../data/albums'
import { audio } from '../audio/AudioEngine'
import { NowPlaying, usePrecargaYouTube } from './NowPlaying'
import { pista } from './pistas'
import { gestoUsado, sentidoZoom, usarGesto } from './rueda'
import { Sugerir } from './Sugerir'
import logoSvg from '../../public/brand/mthd_logo.svg?raw'

/**
 * La interfaz es lo más chica posible a propósito. Todo lo que se puede hacer con el objeto
 * se hace tocando el objeto; acá quedan solo los gestos que no tienen equivalente físico
 * con un mouse, como dar vuelta la caja.
 */

function fmt(s: number) {
  const m = Math.floor(s / 60)
  const r = Math.floor(s % 60)
  return `${m}:${String(r).padStart(2, '0')}`
}

export function Hud() {
  const started = useStore((s) => s.started)
  const view = useStore((s) => s.view)
  // deja bajado el script del reproductor antes de que haga falta
  usePrecargaYouTube()

  // en desarrollo, el store queda a mano en la consola del navegador para poder
  // llevar la escena a cualquier estado sin tener que buscar el objeto con el mouse
  if (import.meta.env.DEV) (window as unknown as Record<string, unknown>).store = useStore

  const inspectAlbum = useInspectAlbum()
  const loadedAlbum = useLoadedAlbum()

  const caseOpen = useStore((s) => s.caseOpen)
  const flipped = useStore((s) => s.caseFlipped)

  const playing = useStore((s) => s.playing)
  const trackIndex = useStore((s) => s.trackIndex)
  const elapsed = useStore((s) => s.elapsed)

  const [fade, setFade] = useState(false)
  useEffect(() => {
    if (started) {
      const t = setTimeout(() => setFade(true), 60)
      return () => clearTimeout(t)
    }
  }, [started])

  // Atajos. Alcanzar la guantera con el mouse obliga a girar la cabeza del todo, y a veces
  // uno ya sabe lo que quiere: C abre el apoyabrazos con la colección, G la guantera,
  // V baja la visera, Escape suelta el disco.
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return
      const s = useStore.getState()
      if (!s.started) return
      switch (e.key.toLowerCase()) {
        /*
          Escape deshace UN paso, el de mas adentro, y nunca mas de uno. El orden es
          el de como te metiste: primero soltas el disco, despues cerras el
          apoyabrazos, despues te alejas de lo que estabas mirando de cerca —y eso
          ultimo cierra solo el compartimento, si lo habias abierto.
        */
        case 'escape':
          if (s.view === 'inspect') s.stopInspect()
          else if (s.consoleOpen) s.toggleConsole()
          else if (s.foco) s.mirar(null)
          else s.closeDrawer()
          break
        case 'm':
          s.toggleMute()
          break
        /*
          C hace las dos cosas de una: te inclina Y abre. No contradice lo del foco —el
          que llega por teclado ya sabe adonde va, y el movimiento de camara se ve
          igual porque la pose se interpola—. El que descubre la escena con el mouse
          pasa por los dos pasos; el que ya la conoce aprieta una tecla.
        */
        case 'c':
          if (s.consoleOpen) audio.thud()
          else audio.clickPlastic(0.5)
          s.toggleConsole()
          break
        /*
          G y V SE FUERON.

          Abrian la guantera y la visera, que no estan en la escena desde hace varias
          rondas (ver scene/Scene.tsx). Lo que hacian era mover la camara a una pose
          que mira un pedazo de tablero macizo donde no hay nada, y dejarla ahi hasta
          que apretaras Escape. Un atajo a ninguna parte.

          Lo encontre probando el paso de foco con un script: el clic sobre la puerta
          de la guantera no disparaba nada, y el rayo a ese pixel no encontraba
          ninguna puerta. No estaba rota: no existia.

          R queda, y es la que de verdad hace falta: acerca a la radio y vuelve.
        */
        case 'r':
          s.mirar(s.foco === 'radio' ? null : 'radio')
          break
        // la luz del apoyabrazos, siempre: con un disco en la mano tambien
        case 'l':
          audio.clickPlastic(0.8)
          s.toggleLuzConsola()
          break
        case ' ':
          e.preventDefault()
          s.togglePlay()
          break
        case 'arrowright':
          s.next()
          break
        case 'arrowleft':
          s.prev()
          break
        case 'arrowup':
          s.setVolume(s.volume + 0.06)
          break
        case 'arrowdown':
          s.setVolume(s.volume - 0.06)
          break
      }
    }
    window.addEventListener('keydown', k)
    return () => window.removeEventListener('keydown', k)
  }, [])

  /*
    LA RUEDA HACIA ABAJO TE ALEJA (pedido de Santi, despues del doc 09).

    Es el zoom out de lo que estes mirando de cerca: la radio o el apoyabrazos. A
    diferencia de Escape, que deshace un paso, la rueda sale DEL TODO de una vez: si
    estabas en el apoyabrazos abierto, lo cierra y te endereza, igual que un clic lo
    abre y te inclina de una. Un gesto, una cosa (ver ui/rueda.ts): la inercia del
    panel tactil no sigue sacandote de lo siguiente.

    Acercarse (rueda hacia arriba) lo hace cada objeto, porque depende de que estas
    señalando: la radio en HeadUnit, el apoyabrazos en Console.

    Con un disco en la mano la rueda hacia abajo lo guarda (InspectView), y ese gesto
    queda usado: no te aleja ademas de la consola.
  */
  useEffect(() => {
    const r = (e: WheelEvent) => {
      if (sentidoZoom(e) !== -1 || gestoUsado()) return
      const s = useStore.getState()
      if (!s.started || s.view !== 'cabin') return
      let algo = false
      if (s.consoleOpen) {
        s.toggleConsole()
        audio.thud()
        algo = true
      }
      if (useStore.getState().foco) {
        useStore.getState().mirar(null)
        algo = true
      }
      if (algo) usarGesto()
    }
    window.addEventListener('wheel', r, { passive: true })
    return () => window.removeEventListener('wheel', r)
  }, [])

  /*
    Ya no hay portada. Lo que habia acá era una pantalla con titulo, parrafo y un
    boton "Subir al auto", y se fue por el punto I1 del documento. El lugar lo ocupa
    `<Cargando />`, que vive fuera de este `if` porque tiene que poder taparlo todo
    mientras la escena se arma.
  */
  return (
    <div className={`hud ${fade ? 'in' : ''}`}>
      {/*
        QUE DISCO ESTA PUESTO, y nada mas. Un renglon chico arriba a la izquierda.

        Pedido de Santi: la experiencia es escuchar un disco en el auto, no mirar un
        reproductor. El tema, el tiempo y el numero de pista ya los dice el display
        del equipo, que es donde se miran en un auto de verdad; aca solo queda lo que
        el display no puede decir, que es el nombre del disco.
      */}
      {/*
        Doc 10, E3: un bloque del mismo sistema que la barra de abajo. Etiqueta en el
        tono medio, valor en el color pleno, fondo del mismo color oscurecido. Verde
        porque es el verde del display del equipo: el disco es lo que dice la radio.
      */}
      {/*
        DOC 12, E2: ARRIBA, LA TARJETA DEL DISCO Y AL LADO EL SONIDO. El mudo estaba solo
        en la esquina derecha, lejos de lo que suena; ahora va pegado a lo que silencia.
        Sin disco puesto queda el mudo solo, en el mismo lugar.
      */}
      <div className="arriba">
        {loadedAlbum && (
          <div className="now" data-on={playing}>
            <span className="ui-et">{playing ? 'Playing' : 'Paused'}</span>
            <span className="ui-val now-meta">
              {loadedAlbum.artist} — {loadedAlbum.title}
            </span>
          </div>
        )}
        <Mudo />
        <Luz />
      </div>

      {/* DOC 12, E3: en la esquina donde estaba el sonido, la firma. */}
      <Firma />

      {/* el reproductor de YouTube, invisible: ver ui/NowPlaying.tsx */}
      <NowPlaying />

      <CartelDelCursor />
      <CartelDePista />

      {/*
        El disco en la mano no tiene botones.

        Antes habia cuatro —Dar vuelta, Abrir, Poner en el equipo, Guardarlo— y cada
        uno rompia lo mismo: tenias un objeto en la mano y para hacer algo con el
        habia que soltar la vista y apuntarle a un boton. Ahora todo pasa sobre el
        objeto: arrastrar lo gira, doble clic lo abre, un clic en el disco lo
        saca, arrastrarlo hasta el equipo lo pone a sonar, y un clic afuera o la
        rueda hacia atras lo guarda.

        Queda la ficha del disco, que no es un control: es lo que leerias en el lomo.
      */}
      {view === 'inspect' && inspectAlbum && (
        <div className="tray">
          <div className="tray-title">
            <strong>{inspectAlbum.title}</strong>
            <span>
              {inspectAlbum.artist} · {inspectAlbum.year}
              {/* el sello de la edicion, que es parte del credito del arte */}
              {inspectAlbum.label ? ` · ${inspectAlbum.label}` : ''}
              {inspectAlbum.burned ? ' · CD-R' : ''}
            </span>
          </div>
        </div>
      )}

      {/*
        Doc 10, E1: los creditos y la lluvia en UNA barra, abajo a la izquierda. Antes
        eran dos cosas sueltas en dos esquinas, cada una con su estilo.
      */}
      <div className="barra">
        <Creditos />
        <BarraDeAmbiente />
        {/*
          DOC 12, E1: la leyenda de controles entra a la barra de abajo, como un bloque
          mas. Estaba suelta a media altura a la derecha, con su propio lugar y su
          propia logica; ahora se abre hacia arriba igual que los creditos.
        */}
        <Leyenda />
        {/* DOC 15, A: sugerir discos para el proximo batch (ver ui/Sugerir.tsx) */}
        <Sugerir />
      </div>
    </div>
  )
}

/**
 * El cartel que sigue al cursor.
 *
 * Es el punto E2 del documento, al estilo de basement.studio: una etiqueta chica al
 * lado del puntero, entre corchetes, que aparece solo sobre lo que se puede tocar.
 *
 * Por qué reemplaza al cartel fijo que estaba abajo del todo. El problema que tenía
 * no era el texto sino el LUGAR: estaba a cuarenta centímetros de donde uno está
 * mirando. Para leerlo había que soltar el objeto con la vista, bajar al borde de la
 * pantalla y volver, y eso es justo lo contrario de lo que el cartel viene a hacer.
 * Pegado al cursor se lee sin mover la vista, porque ya está donde uno mira.
 *
 * El retraso tampoco es decoración. Un cartel clavado al cursor se mueve EXACTO con
 * él y el ojo lo lee como parte del puntero, o sea como algo del sistema operativo.
 * Siguiéndolo con medio pelo de retraso se lee como un objeto aparte que viene
 * atrás, y eso es lo que hace que parezca de la escena.
 *
 * Va con posición absoluta escrita a mano en cada cuadro y no con estado de React:
 * son sesenta cambios por segundo, y hacer que React vuelva a dibujar sesenta veces
 * por segundo para mover un div es pagar carísimo por nada.
 */
/**
 * La barra de sonido ambiente. Punto G2 (y doc 10, E1: ahora comparte la barra de
 * abajo con los creditos, que no son un control de la escena sino su firma).
 *
 * Abajo del todo, y SOLO esto. Es la tentación obvia de una barra de abajo:
 * una vez que existe, le caben el volumen de la música, el play, el disco que suena,
 * la hora. Y cada cosa que se le agrega la convierte un poco más en un reproductor con
 * una escena de fondo, que es justo lo contrario de lo que esto es. La música se maneja
 * desde la radio porque la radio está en el auto; la lluvia no está en el auto, está
 * afuera, y por eso es lo único que vive en la interfaz.
 *
 * El estilo es el del cartel del cursor —mono, fondo oscuro translúcido, un borde de un
 * píxel— porque son las dos únicas cosas de la pantalla que no son el auto, y tienen
 * que leerse como la misma voz.
 *
 * Es un `input type="range"` de verdad y no un div con un `pointerdown`: así anda con
 * el teclado y con lector de pantalla sin escribir una línea, y el arrastre lo resuelve
 * el navegador, incluido todo lo que el punto E2 enseñó que hay que resolver cuando uno
 * se lo escribe a mano.
 */
function BarraDeAmbiente() {
  const rainVolume = useStore((s) => s.rainVolume)
  const setRainVolume = useStore((s) => s.setRainVolume)
  const mute = useStore((s) => s.mute)
  const pct = Math.round(rainVolume * 100)

  /*
    DOC 10, E1: EL SLIDER PARTIDO (ver docs/capturas/04-referencia-ui.png).

    Dos tramos y un tirador fino blanco entre los dos: a la izquierda la lluvia, en
    ambar de sodio, y a la derecha lo que queda, en gris. Cada tramo lleva su etiqueta
    y su porcentaje adentro, y los dos suman cien: no es un volumen abstracto, es
    cuanto de lo que se oye es lluvia.

    Abajo sigue habiendo un `input type="range"` de verdad, invisible y del tamaño de
    la barra entera: el teclado, el lector de pantalla y el arrastre los resuelve el
    navegador. Su pulgar mide lo mismo que el hueco del tirador (12 px), asi que el
    valor que da el navegador y el lugar donde se dibuja el tirador coinciden.
  */
  return (
    <div className="lluvia" data-mudo={mute} style={{ ['--v' as string]: rainVolume }}>
      <div className="lluvia-tramo lluvia-si">
        <span>
          <span className="ui-et">Rain</span> <span className="ui-val">{pct}%</span>
        </span>
      </div>
      <div className="lluvia-tirador" />
      <div className="lluvia-tramo lluvia-no">
        <span>
          <span className="ui-val">{100 - pct}%</span> <span className="ui-et">Quiet</span>
        </span>
      </div>
      <input
        className="lluvia-input"
        type="range"
        min={0}
        max={1}
        step={0.01}
        value={rainVolume}
        aria-label="Rain volume"
        aria-valuetext={`${pct}%`}
        onChange={(e) => setRainVolume(parseFloat(e.target.value))}
      />
    </div>
  )
}

/*
  DOC 10, E2: LA LEYENDA DE CONTROLES.

  Fija al costado derecho, discreta, y se puede ocultar (y queda oculta en la proxima
  visita). Cada gesto con dos iconos, el del mouse y el del panel tactil, dibujados
  aca en SVG de linea: un icono de fuente traeria una familia entera por ocho glifos.
*/
const LEYENDA_KEY = 'noche-leyenda-oculta'

const raton = (extra: ReactNode) => (
  <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
    <rect x="4.5" y="1.5" width="7" height="11.5" rx="3.5" />
    <path d="M8 1.5V6" />
    {extra}
  </svg>
)
const panel = (extra: ReactNode) => (
  <svg viewBox="0 0 18 16" width="18" height="16" aria-hidden="true">
    <rect x="1.5" y="2.5" width="15" height="11" rx="1.5" />
    {extra}
  </svg>
)
const botonIzq = <path d="M8 1.6A3.4 3.4 0 0 0 4.6 5V6H8Z" className="lleno" />

const GESTOS: { mouse: ReactNode; tactil: ReactNode; gesto: string; hace: string }[] = [
  {
    mouse: raton(
      <>
        {botonIzq}
        <path d="M2.6 6.2 1.2 7.6l1.4 1.4M13.4 6.2l1.4 1.4-1.4 1.4" />
      </>,
    ),
    tactil: panel(
      <>
        <circle cx="6.5" cy="8" r="1.3" className="lleno" />
        <path d="M8.8 8h4.4m-1.4-1.4L13.2 8l-1.4 1.4" />
      </>,
    ),
    gesto: 'Drag',
    hace: 'to rotate',
  },
  {
    mouse: raton(
      <>
        {botonIzq}
        <path d="M1.5 2.2l1.4 1.1M1 5h1.7" />
      </>,
    ),
    tactil: panel(
      <>
        <circle cx="9" cy="8" r="1.3" className="lleno" />
        <circle cx="9" cy="8" r="3.2" />
      </>,
    ),
    gesto: 'Double click',
    hace: 'to open',
  },
  {
    mouse: raton(botonIzq),
    tactil: panel(<circle cx="9" cy="8" r="1.3" className="lleno" />),
    gesto: 'Click',
    hace: 'to take',
  },
  {
    mouse: raton(
      <>
        <rect x="7.35" y="3" width="1.3" height="2.6" rx="0.65" className="lleno" />
        <path d="M6.4 8.6 8 10.2l1.6-1.6" />
      </>,
    ),
    tactil: panel(
      <>
        <circle cx="7" cy="5.6" r="1.1" className="lleno" />
        <circle cx="11" cy="5.6" r="1.1" className="lleno" />
        <path d="M7 7.6v3.4m-1.1-1.1L7 11l1.1-1.1M11 7.6v3.4m-1.1-1.1L11 11l1.1-1.1" />
      </>,
    ),
    gesto: 'Scroll down',
    hace: 'to go back',
  },
]

function Leyenda() {
  /*
    Arranca PLEGADA (pedido de Santi): al abrir la pagina se ve solo el bloque
    "CONTROLS SHOW", y la lista se despliega si la pedis. Si la dejaste abierta, la
    proxima visita la recuerda abierta.
  */
  const [oculta, setOculta] = useState(() => {
    try {
      return localStorage.getItem(LEYENDA_KEY) !== '0'
    } catch {
      return true
    }
  })
  const cambiar = () => {
    setOculta((v) => {
      try {
        localStorage.setItem(LEYENDA_KEY, v ? '0' : '1')
      } catch {
        /* sin almacenamiento: se oculta igual, solo que no se recuerda */
      }
      return !v
    })
  }
  return (
    <div className="leyenda" data-oculta={oculta}>
      {!oculta && (
        <ul className="leyenda-lista" aria-label="Controls">
          {GESTOS.map((g) => (
            <li key={g.gesto}>
              <span className="leyenda-iconos">
                {g.mouse}
                {g.tactil}
              </span>
              <span className="ui-val">{g.gesto}</span> <span className="ui-et">{g.hace}</span>
            </li>
          ))}
        </ul>
      )}
      <button className="ui-bloque leyenda-btn" onClick={cambiar} aria-expanded={!oculta} data-abierto={!oculta}>
        <span className="ui-et">Controls</span> <span className="ui-val">{oculta ? 'Show' : 'Hide'}</span>
      </button>
    </div>
  )
}

function CartelDelCursor() {
  const hover = useStore((s) => s.hover)
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const p = { x: window.innerWidth / 2, y: window.innerHeight / 2, tx: 0, ty: 0 }
    p.tx = p.x
    p.ty = p.y
    const mover = (e: PointerEvent) => {
      p.tx = e.clientX
      p.ty = e.clientY
    }
    window.addEventListener('pointermove', mover)
    let raf = 0
    const paso = () => {
      p.x += (p.tx - p.x) * 0.2
      p.y += (p.ty - p.y) * 0.2
      if (ref.current) ref.current.style.transform = `translate3d(${p.x}px, ${p.y}px, 0)`
      raf = requestAnimationFrame(paso)
    }
    raf = requestAnimationFrame(paso)
    return () => {
      window.removeEventListener('pointermove', mover)
      cancelAnimationFrame(raf)
    }
  }, [])

  // la primera línea es la acción, la segunda —si hay— qué objeto es
  const lineas = (hover ?? '').split('\n')
  return (
    <div ref={ref} className="cursor-label" data-show={!!hover}>
      <span className="cursor-label-act">{lineas[0]}</span>
      {lineas[1] && <span className="cursor-label-sub">{lineas[1]}</span>}
    </div>
  )
}

/**
 * El cartel de la pista (doc 10, D1). Mismo dibujo que el del cursor, pero anclado a
 * donde la escena dice que esta el objeto (ver ui/pistas.ts). Se lee y se mueve a mano
 * en cada cuadro, sin estado de React.
 */
function CartelDePista() {
  const ref = useRef<HTMLDivElement>(null)
  const texto = useRef<HTMLSpanElement>(null)
  useEffect(() => {
    let raf = 0
    const paso = () => {
      const d = ref.current
      if (d) {
        // centrado sobre el punto y por encima: la tapa asoma abajo, el cartel le apunta
        d.style.transform = `translate3d(${pista.x}px, ${Math.min(pista.y, innerHeight - 6)}px, 0) translate(-50%, calc(-100% - 12px))`
        d.style.opacity = String(pista.alfa)
        if (texto.current && texto.current.textContent !== pista.texto) {
          texto.current.textContent = pista.texto
        }
      }
      raf = requestAnimationFrame(paso)
    }
    raf = requestAnimationFrame(paso)
    return () => cancelAnimationFrame(raf)
  }, [])
  return (
    <div ref={ref} className="cursor-label pista-label" aria-hidden="true">
      <span ref={texto} className="cursor-label-act" />
    </div>
  )
}

/**
 * El botón de silencio.
 *
 * Está arriba a la derecha, que es donde uno lo busca, y está SIEMPRE: una escena con
 * lluvia constante necesita un mudo a mano, no escondido en un menú. Lo pidió Santi
 * con la frase que lo resume todo — "no puedo mutearlo yo en ningún lado".
 *
 * El ícono es la bocina, dibujada con dos triángulos y dos arcos en SVG en vez de
 * traer una fuente de íconos para un solo glifo. Tachada cuando está en silencio.
 */
function Mudo() {
  const mute = useStore((s) => s.mute)
  const toggleMute = useStore((s) => s.toggleMute)
  return (
    <button
      className="mudo"
      onClick={toggleMute}
      aria-label={mute ? 'Unmute' : 'Mute'}
      title={mute ? 'Unmute  (M)' : 'Mute  (M)'}
    >
      <svg viewBox="0 0 24 24" width="15" height="15" aria-hidden="true">
        <path d="M4 9v6h4l5 4V5L8 9H4z" fill="currentColor" />
        {mute ? (
          <path d="M16 9l5 6M21 9l-5 6" stroke="currentColor" strokeWidth="1.6" fill="none" />
        ) : (
          <>
            <path d="M16.5 8.5a5 5 0 010 7" stroke="currentColor" strokeWidth="1.5" fill="none" />
            <path d="M19 6a8.5 8.5 0 010 12" stroke="currentColor" strokeWidth="1.5" fill="none" />
          </>
        )}
      </svg>
    </button>
  )
}

/**
 * LA LUZ DEL APOYABRAZOS, AL LADO DEL SONIDO (pedido de Santi, despues del doc 15).
 *
 * "El boton de luz siempre tiene que andar, por mas que tenga un disco en la mano."
 * La tecla de verdad esta en la pared del apoyabrazos y solo se alcanza con el
 * apoyabrazos enfocado: con una caja o un disco en la mano la camara se aleja y la
 * tecla queda fuera de la pantalla. Este boton hace lo mismo que la tecla (y que la
 * L) desde cualquier lado, y la tecla en la escena bascula igual.
 */
function Luz() {
  const on = useStore((s) => s.luzConsola)
  const toggle = useStore((s) => s.toggleLuzConsola)
  /*
    "ESE BOTON NO LO VE NADIE" (Santi, despues de la ronda 28).

    Era una lamparita de 15 px al lado del sonido, gris sobre gris: no decia que era
    una luz ni que se podia prender. Ahora es un bloque con nombre, como los de la
    barra: LIGHT y el estado, OFF o ON, y la tecla que lo hace, L.

    Y LLAMA LA ATENCION JUSTO CUANDO SIRVE: con el apoyabrazos abierto y la luz
    apagada, que es cuando los lomos no se leen, late en ambar (desde el momento en
    que se abre, y hasta que se use: ver `luz-pista` en styles.css). La primera
    vez que la luz cambia (desde aca, la L o la tecla del apoyabrazos) deja de latir
    para toda la visita: ya sabes donde esta.
  */
  const mirandoDiscos = useStore((s) => s.consoleOpen && (s.foco === 'console' || s.view === 'inspect'))
  const [usada, setUsada] = useState(false)
  const inicial = useRef(on)
  // el precalentado de la carga prende y apaga la luz detras del logo: eso no es usarla
  const started = useStore((s) => s.started)
  useEffect(() => {
    if (!started) inicial.current = on
    else if (on !== inicial.current) setUsada(true)
  }, [on, started])
  return (
    <button
      className="ui-bloque luz-btn"
      data-on={on}
      data-pista={mirandoDiscos && !on && !usada}
      onClick={() => {
        audio.clickPlastic(0.8)
        toggle()
      }}
      aria-label={on ? 'Turn the light off' : 'Turn the light on'}
      aria-pressed={on}
      title={on ? 'Turn the light off  (L)' : 'Turn the light on  (L)'}
    >
      <svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true">
        <path
          d="M12 3.5a5.5 5.5 0 0 0-3.2 10c.7.5 1.2 1.3 1.2 2.1V17h4v-1.4c0-.8.5-1.6 1.2-2.1a5.5 5.5 0 0 0-3.2-10z"
          fill={on ? 'currentColor' : 'none'}
          stroke="currentColor"
          strokeWidth="1.6"
        />
        <path d="M10 19.5h4M10.7 21.5h2.6" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
      </svg>
      <span className="ui-et">Light</span>
      <span className="ui-val">{on ? 'On' : 'Off'}</span>
      <kbd className="luz-tecla">L</kbd>
    </button>
  )
}

/**
 * La firma: el logo de mthd_405 arriba a la derecha (doc 12, E3).
 *
 * DOC 13, B: sin recuadro, un 20 % mas grande (de 16 a 19 px) y dibujado como SVG en
 * la pagina, no como mascara: la mascara se rasterizaba a 16 px y al agrandarla se
 * veia el escalon. Ahora es el mismo trazado del archivo de la marca, vectorial a
 * cualquier tamaño y a cualquier densidad de pantalla. El color sigue siendo el de
 * los valores de la UI, y la misma regla de la barra: a media luz hasta que le pasas
 * el mouse.
 */
const LOGO = (() => {
  const vb = /viewBox="([^"]+)"/.exec(logoSvg)?.[1] ?? '0 0 185.48 185.48'
  const d = [...logoSvg.matchAll(/<path[^>]*\sd="([^"]+)"/g)].map((m) => m[1])
  return { vb, d }
})()

/*
  LA FIRMA: "by @s4nt1_405", que lleva al perfil de X de Santi, y al lado el logo de
  mthd_405, que lleva a la pagina de mthd. Abren en otra pestana, sin pasar quien los
  manda (noopener, noreferrer): la escena sigue sonando en esta.

  Si MTHD_URL quedara vacio, el logo se ve igual pero no es un link.
*/
const X_URL = 'https://x.com/s4nt1_405'
const MTHD_URL = 'https://mthd405.xyz'

function Firma() {
  const logo = (
    <svg className="firma-logo" viewBox={LOGO.vb} aria-hidden="true">
      {LOGO.d.map((d, i) => (
        <path key={i} d={d} />
      ))}
    </svg>
  )
  return (
    <div className="firma">
      <a className="firma-autor" href={X_URL} target="_blank" rel="noopener noreferrer">
        by <strong>@s4nt1_405</strong>
      </a>
      {MTHD_URL ? (
        <a className="firma-marca" href={MTHD_URL} target="_blank" rel="noopener noreferrer" aria-label="mthd_405" title="mthd_405">
          {logo}
        </a>
      ) : (
        <span className="firma-marca" role="img" aria-label="mthd_405" title="mthd_405">
          {logo}
        </span>
      )}
    </div>
  )
}

/**
 * Créditos.
 *
 * El interior del auto es un modelo de Gerhald bajo CC BY 4.0, y esa licencia PIDE
 * atribución: no es una cortesía, es la condición de uso. Va discreto abajo a la
 * izquierda para no competir con la escena, pero visible sin tener que buscarlo.
 */
function Creditos() {
  const [abierto, setAbierto] = useState(false)
  return (
    <div className="creditos">
      <button
        className="ui-bloque creditos-link"
        data-abierto={abierto}
        aria-expanded={abierto}
        onClick={() => setAbierto((v) => !v)}
      >
        Credits
      </button>
      {abierto && (
        <div className="creditos-panel">
          <p>
            <b>INSERT DISC</b>
            <br />
            An interactive scene. Buenos Aires, some Tuesday in the small hours.
          </p>
          <p>
            Car interior: <b>&ldquo;Car interior&rdquo;</b> by{' '}
            <a href="https://sketchfab.com/Gerhald" target="_blank" rel="noreferrer noopener">
              Gerhald
            </a>
            , bajo{' '}
            <a
              href="https://creativecommons.org/licenses/by/4.0/"
              target="_blank"
              rel="noreferrer noopener"
            >
              CC BY 4.0
            </a>
            . Rescaled, reoriented, split into zones and with the light baked for this
            scene.
          </p>
          <p>
            Everything else — the jewel case, the rain, the sound of the rain, the
            dashboard — is generated in code. The files that load are the car, five CC0
            PBR texture sets (ambientCG) and the album artwork below.
          </p>

          {/*
            LOS CREDITOS DE LOS DISCOS, UNO POR UNO.

            No es una formalidad ni una lista de enlaces: es la unica razon por la que
            este proyecto puede existir con musica y arte que no son suyos. La musica
            suena por el reproductor oficial de YouTube, que cuenta y paga la
            reproduccion igual que si pasara en youtube.com; el arte es de quien lo
            hizo y esta citado con la edicion exacta de la que salio.

            La linea del final tambien va en serio: es un proyecto personal, sin fines
            comerciales, y si alguien quiere que su obra no este aca, se saca.
          */}
          {HAY_DISCOS_REALES && (
            <>
              <p className="creditos-titulo">The records</p>
              <ul className="creditos-discos">
                {ALBUMS.map((a) => (
                  <li key={a.id}>
                    <b>{a.title}</b> — {a.artist}, {a.year}
                    {a.label ? ` · ${a.label}` : ''}
                  </li>
                ))}
              </ul>
              <p>
                Music played via YouTube&rsquo;s official embedded player.
                <br />
                Album artwork via{' '}
                <a href="https://coverartarchive.org" target="_blank" rel="noreferrer noopener">
                  Cover Art Archive
                </a>{' '}
                /{' '}
                <a href="https://musicbrainz.org" target="_blank" rel="noreferrer noopener">
                  MusicBrainz
                </a>
                , &copy; their respective owners.
              </p>
              <p>
                Album search inspired by{' '}
                <a href="https://www.my9albums.com/" target="_blank" rel="noreferrer noopener">
                  my9albums
                </a>{' '}
                by nays.
                <br />
                Data:{' '}
                <a href="https://musicbrainz.org" target="_blank" rel="noreferrer noopener">
                  MusicBrainz
                </a>{' '}
                · Covers:{' '}
                <a href="https://coverartarchive.org" target="_blank" rel="noreferrer noopener">
                  Cover Art Archive
                </a>
              </p>
              <p className="creditos-aviso">
                Non-commercial fan project. Artwork and music belong to their owners;
                contact for removal.
              </p>
            </>
          )}
        </div>
      )}
    </div>
  )
}
