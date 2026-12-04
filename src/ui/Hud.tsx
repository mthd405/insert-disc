import { useEffect, useState } from 'react'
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
  const hover = useStore((s) => s.hover)
  const view = useStore((s) => s.view)

  // en desarrollo, el store queda a mano en la consola del navegador para poder
  // llevar la escena a cualquier estado sin tener que buscar el objeto con el mouse
  if (import.meta.env.DEV) (window as unknown as Record<string, unknown>).store = useStore

  const inspectAlbum = useInspectAlbum()
  const loadedAlbum = useLoadedAlbum()

  const caseOpen = useStore((s) => s.caseOpen)
  const flipped = useStore((s) => s.caseFlipped)
  const toggleCase = useStore((s) => s.toggleCase)
  const flipCase = useStore((s) => s.flipCase)
  const stopInspect = useStore((s) => s.stopInspect)
  const load = useStore((s) => s.load)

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
          <p className="gate-kicker">Buenos Aires · algún martes de 1998</p>
          <h1 className="gate-title">
            Está lloviendo
            <br />y no tenés apuro
          </h1>
          <p className="gate-copy">
            Estacionaste contra el cordón. El motor sigue al ralentí. Hay discos en la guantera
            y en la visera, y el equipo está esperando.
          </p>
          <button className="gate-btn" onClick={start}>
            Subir al auto
          </button>
          <p className="gate-foot">Con sonido. Usá auriculares si podés.</p>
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

      {/* el cartelito de lo que estás por tocar */}
      <div className="hint" data-show={!!hover}>
        {hover}
      </div>

      {/* controles del disco en la mano */}
      {view === 'inspect' && inspectAlbum && (
        <div className="tray">
          <div className="tray-title">
            <strong>{inspectAlbum.title}</strong>
            <span>
              {inspectAlbum.artist} · {inspectAlbum.year}
              {inspectAlbum.burned ? ' · CD-R' : ''}
            </span>
          </div>
          <div className="tray-btns">
            <button onClick={flipCase}>{flipped ? 'Ver la tapa' : 'Dar vuelta'}</button>
            <button onClick={toggleCase}>{caseOpen ? 'Cerrar' : 'Abrir'}</button>
            <button className="primary" onClick={() => load(inspectAlbum.id)}>
              Poner en el equipo
            </button>
            <button onClick={stopInspect}>Guardarlo</button>
          </div>
        </div>
      )}

      {view === 'cabin' && (
        <div className="tip">
          mové el mouse para mirar · <b>C</b> discos · <b>espacio</b> play
        </div>
      )}

      <Creditos />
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
        créditos
      </button>
      {abierto && (
        <div className="creditos-panel">
          <p>
            <b>Noche de lluvia — 1994</b>
            <br />
            Escena interactiva. Buenos Aires, algún martes a la madrugada.
          </p>
          <p>
            Interior del auto: <b>&ldquo;Car interior&rdquo;</b> de{' '}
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
            . Reescalado, reorientado, separado por zonas y con la luz horneada para
            esta escena.
          </p>
          <p>
            Todo lo demás —cajas de CD, tapas, lomos, lluvia, sonido— está generado por
            código. No se descarga una sola textura ni un solo sample.
          </p>
        </div>
      )}
    </div>
  )
}
