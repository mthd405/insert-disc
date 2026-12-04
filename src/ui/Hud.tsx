import { useEffect, useRef, useState } from 'react'
import { useInspectAlbum, useLoadedAlbum, useStore } from '../state/store'
import { audio } from '../audio/AudioEngine'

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
  const start = useStore((s) => s.start)
  const view = useStore((s) => s.view)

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
        case 'escape':
          if (s.view === 'inspect') s.stopInspect()
          else if (s.consoleOpen) s.toggleConsole()
          else s.closeDrawer()
          break
        case 'c':
          if (s.consoleOpen) audio.thud()
          else audio.clickPlastic(0.5)
          s.toggleConsole()
          break
        case 'g':
          s.toggleDrawer('glovebox')
          break
        case 'v':
          s.toggleDrawer('visor')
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

  if (!started) {
    return (
      <div className="gate">
        <div className="gate-inner">
          <p className="gate-kicker">Buenos Aires · some Tuesday in 1998</p>
          <h1 className="gate-title">
            It is raining
            <br />and you are in no hurry
          </h1>
          <p className="gate-copy">
            You parked against the kerb. The engine is still idling. There are discs in the
            glovebox and in the visor, and the stereo is waiting.
          </p>
          <button className="gate-btn" onClick={start}>
            Get in the car
          </button>
          <p className="gate-foot">With sound. Use headphones if you can.</p>
        </div>
      </div>
    )
  }

  return (
    <div className={`hud ${fade ? 'in' : ''}`}>
      {/* lo que suena, arriba a la izquierda */}
      {loadedAlbum && (
        <div className="now">
          <span className="now-dot" data-on={playing} />
          <div>
            <div className="now-track">{loadedAlbum.tracks[trackIndex].title}</div>
            <div className="now-meta">
              {loadedAlbum.artist} · {loadedAlbum.title} · {fmt(elapsed)}
            </div>
          </div>
        </div>
      )}

      <CartelDelCursor />

      {/*
        El disco en la mano no tiene botones.

        Antes habia cuatro —Dar vuelta, Abrir, Poner en el equipo, Guardarlo— y cada
        uno rompia lo mismo: tenias un objeto en la mano y para hacer algo con el
        habia que soltar la vista y apuntarle a un boton. Ahora todo pasa sobre el
        objeto: arrastrar lo gira, doble clic lo abre, doble clic en el disco lo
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
              {inspectAlbum.burned ? ' · CD-R' : ''}
            </span>
          </div>
        </div>
      )}

      {view === 'cabin' && (
        <div className="tip">
          move the mouse to look around · <b>C</b> discs · <b>space</b> play
        </div>
      )}

      <Creditos />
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
      <span className="cursor-label-act">[{lineas[0]}]</span>
      {lineas[1] && <span className="cursor-label-sub">{lineas[1]}</span>}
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
      <button className="creditos-link" onClick={() => setAbierto((v) => !v)}>
        credits
      </button>
      {abierto && (
        <div className="creditos-panel">
          <p>
            <b>Noche de lluvia — 1994</b>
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
            Everything else — jewel cases, covers, spines, rain, sound — is generated in
            code. The only files that load are the car and five CC0 PBR texture sets
            (ambientCG).
          </p>
        </div>
      )}
    </div>
  )
}
