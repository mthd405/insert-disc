import { useEffect, useRef, useState, type FormEvent } from 'react'
import { createPortal } from 'react-dom'

/**
 * SUGERIR UN DISCO. Doc 15, A.
 *
 * La seleccion de 19 discos rota: la gente sugiere que quiere escuchar en el auto y
 * Santi elige a mano el proximo batch. Esto es el boton de la barra de abajo y el
 * panel que abre: un buscador (api/buscar, sobre MusicBrainz y el Cover Art Archive,
 * como my9albums), de uno a tres lugares, un usuario de X opcional y SEND (api/sugerir,
 * que guarda en Supabase).
 *
 * La escena sigue viva atras, apenas oscurecida: el fondo es un negro translucido y
 * nada mas (sin desenfoque, que obliga a la GPU a redibujar la escena entera dos
 * veces). Mientras el panel esta abierto el teclado y la rueda son del panel: los
 * atajos de la escena (espacio, flechas, C, R, M, Escape) y la rueda que te aleja no
 * se enteran.
 */

export interface Disco {
  mbid: string
  titulo: string
  artista: string
  anio: number | null
  tapa: string | null
  secundario?: boolean
}

const MAX = 3
/** lo que se espera despues de una tecla antes de preguntar */
const PRIMERA = 120
const ID_KEY = 'nodisc-navegador'

/** Un id al azar por navegador, para el limite de un envio cada 24 h. No identifica a nadie. */
function idDelNavegador() {
  try {
    let id = localStorage.getItem(ID_KEY)
    if (!id) {
      id = crypto.randomUUID()
      localStorage.setItem(ID_KEY, id)
    }
    return id
  } catch {
    return crypto.randomUUID()
  }
}

const ERRORES: Record<string, string> = {
  limite: 'You already sent a suggestion today. Come back tomorrow.',
  musicbrainz: 'MusicBrainz isn’t answering right now. Try again in a minute.',
  mbid: 'One of those albums couldn’t be found on MusicBrainz.',
  usuario: 'That doesn’t look like an X username.',
  'no-configurado': 'Suggestions are closed for now.',
}

/** Las busquedas ya hechas en esta visita: volver a escribir lo mismo no pregunta de nuevo. */
const yaBuscado = new Map<string, Disco[]>()

export function Sugerir() {
  const [abierto, setAbierto] = useState(false)
  const [enviado, setEnviado] = useState<{ left: number; bottom: number } | null>(null)
  const boton = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    if (!enviado) return
    const t = setTimeout(() => setEnviado(null), 4200)
    return () => clearTimeout(t)
  }, [enviado])

  return (
    <>
      <button
        ref={boton}
        className="ui-bloque sugerir-btn"
        data-abierto={abierto}
        aria-haspopup="dialog"
        aria-expanded={abierto}
        onClick={() => setAbierto(true)}
      >
        <span className="ui-et">Suggest</span> <span className="ui-val">a disc</span>
      </button>
      {/*
        Fuera de la barra (portal al body): la barra esta a media opacidad cuando no se
        la usa, y eso se hereda; el panel y la confirmacion van enteros.
      */}
      {abierto &&
        createPortal(
        <Panel
          cerrar={() => setAbierto(false)}
          listo={() => {
            setAbierto(false)
            // la confirmacion aparece en la barra, al lado del boton: un bloque mas
            const r = boton.current?.getBoundingClientRect()
            setEnviado({ left: r ? r.right + 6 : 18, bottom: r ? innerHeight - r.bottom : 16 })
          }}
        />,
          document.body,
        )}
      {enviado &&
        createPortal(
          <div className="sugerir-ok" role="status" style={enviado}>
            <span className="ui-et">Sent</span> <span className="ui-val">Thanks. Santi reads every one.</span>
          </div>,
          document.body,
        )}
    </>
  )
}

function Panel({ cerrar, listo }: { cerrar: () => void; listo: () => void }) {
  const [q, setQ] = useState('')
  const [resultados, setResultados] = useState<Disco[]>([])
  const [buscando, setBuscando] = useState(false)
  const [errorBusqueda, setErrorBusqueda] = useState(false)
  const [elegidos, setElegidos] = useState<Disco[]>([])
  const [usuario, setUsuario] = useState('')
  const [mandando, setMandando] = useState(false)
  const [error, setError] = useState('')
  const buscador = useRef<HTMLInputElement>(null)
  const alCerrar = useRef(cerrar)
  alCerrar.current = cerrar

  /*
    El teclado y la rueda, del panel. Se escucha en la fase de captura de window, que
    es lo primero que corre: asi Escape cierra el panel (y no suelta el disco ni cierra
    el apoyabrazos), y ni las teclas ni la rueda llegan a los atajos de la escena. Lo
    que el navegador hace por su cuenta —escribir en el campo, desplazar la lista,
    mandar el formulario con Enter— no se toca.
  */
  useEffect(() => {
    const tecla = (e: KeyboardEvent) => {
      e.stopPropagation()
      if (e.key === 'Escape') alCerrar.current()
    }
    const rueda = (e: WheelEvent) => e.stopPropagation()
    window.addEventListener('keydown', tecla, true)
    window.addEventListener('wheel', rueda, true)
    buscador.current?.focus()
    return () => {
      window.removeEventListener('keydown', tecla, true)
      window.removeEventListener('wheel', rueda, true)
    }
  }, [])

  /*
    BUSCAR MIENTRAS SE ESCRIBE, DE VERDAD (pedido de Santi, despues del doc 15).

    La primera version esperaba 300 ms quieta despues de la ultima tecla: escribiendo
    a velocidad normal ("spinetta", una letra cada 140 ms) no salia nada hasta que
    uno paraba, y en insert-disc.app la lista recien llegaba al segundo y medio. Se
    sentia como tener que apretar Enter.

    Ahora: UNA busqueda en camino a la vez. Sale apenas se escribe (120 ms, lo justo
    para juntar dos teclas seguidas); cuando contesta, la lista se actualiza, y si
    mientras tanto se siguio escribiendo sale enseguida la del texto de ese momento.
    Asi "fi", "fito pa" y "fito paez giros" van mostrando discos mientras los dedos
    siguen, y la lista anterior queda en pantalla hasta que llega la siguiente.

    Se probo antes soltar una cada 600 ms sin esperar respuesta, y era peor: la
    funcion le pregunta a MusicBrainz de a una por segundo, las intermedias hacian
    cola y la del texto final llegaba ultima, a los cinco segundos.
  */
  const textoActual = useRef('')
  const enCamino = useRef<AbortController | null>(null)
  const lanzarRef = useRef<() => void>(() => {})

  useEffect(() => () => enCamino.current?.abort(), [])

  lanzarRef.current = () => {
    const texto = textoActual.current
    if (texto.length < 2 || enCamino.current) return
    const guardada = yaBuscado.get(texto.toLowerCase())
    if (guardada) {
      setResultados(guardada)
      setErrorBusqueda(false)
      setBuscando(false)
      return
    }
    setBuscando(true)
    const c = new AbortController()
    enCamino.current = c
    void (async () => {
      let lista: Disco[] | null = null
      try {
        const r = await fetch(`/api/buscar?q=${encodeURIComponent(texto)}`, { signal: c.signal })
        const j = (await r.json()) as { resultados?: Disco[] }
        if (r.ok && j.resultados) lista = j.resultados
      } catch {
        if (c.signal.aborted) return
      }
      enCamino.current = null
      if (lista) yaBuscado.set(texto.toLowerCase(), lista)
      const sigue = textoActual.current !== texto && textoActual.current.length >= 2
      if (textoActual.current.length < 2) return
      if (lista) {
        setResultados(lista)
        setErrorBusqueda(false)
      } else if (!sigue) {
        setErrorBusqueda(true)
        setResultados([])
      }
      // se siguio escribiendo: la del texto de ahora, ya
      if (sigue) lanzarRef.current()
      else setBuscando(false)
    })()
  }

  useEffect(() => {
    const texto = q.replace(/\s+/g, ' ').trim()
    textoActual.current = texto
    if (texto.length < 2) {
      setResultados([])
      setErrorBusqueda(false)
      setBuscando(false)
      return
    }
    // ya se esta buscando, aunque el pedido salga en un momento: sin esto, en esos
    // 120 ms el panel decia "No albums found"
    if (!yaBuscado.has(texto.toLowerCase())) setBuscando(true)
    const t = setTimeout(() => lanzarRef.current(), PRIMERA)
    return () => clearTimeout(t)
  }, [q])

  const elegido = (d: Disco) => elegidos.some((e) => e.mbid === d.mbid)
  const elegir = (d: Disco) => {
    setError('')
    if (elegido(d)) setElegidos((v) => v.filter((e) => e.mbid !== d.mbid))
    else if (elegidos.length < MAX) setElegidos((v) => [...v, d])
  }
  const sacar = (d: Disco) => setElegidos((v) => v.filter((e) => e.mbid !== d.mbid))

  const mandar = async (e: FormEvent) => {
    e.preventDefault()
    if (!elegidos.length || mandando) return
    setMandando(true)
    setError('')
    try {
      const r = await fetch('/api/sugerir', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mbids: elegidos.map((d) => d.mbid),
          usuario: usuario.trim(),
          navegador: idDelNavegador(),
        }),
      })
      const j = (await r.json().catch(() => ({}))) as { ok?: boolean; error?: string }
      if (r.ok && j.ok) return listo()
      setError(ERRORES[j.error ?? ''] ?? 'Something went wrong. Try again in a minute.')
    } catch {
      setError('No connection. Try again in a minute.')
    } finally {
      setMandando(false)
    }
  }

  const texto = q.trim()
  const usuarioMal = usuario.trim() !== '' && !/^@?[A-Za-z0-9_]{1,15}$/.test(usuario.trim())

  return (
    <div className="sugerir-fondo" onPointerDown={(e) => e.target === e.currentTarget && cerrar()}>
      <form className="sugerir" role="dialog" aria-modal="true" aria-labelledby="sugerir-titulo" onSubmit={mandar}>
        <header className="sugerir-cabeza">
          <h2 id="sugerir-titulo">
            <span className="ui-et">Next batch</span>
            <span className="ui-val">Which discs should be in the car?</span>
          </h2>
          <button type="button" className="sugerir-x" onClick={cerrar} aria-label="Close">
            <svg viewBox="0 0 12 12" width="12" height="12" aria-hidden="true">
              <path d="M2 2l8 8M10 2l-8 8" />
            </svg>
          </button>
        </header>

        {/* LOS TRES LUGARES */}
        <ol className="sugerir-lugares" aria-label="Your picks">
          {Array.from({ length: MAX }, (_, i) => {
            const d = elegidos[i]
            return (
              <li key={d?.mbid ?? `vacio-${i}`} className="sugerir-lugar" data-vacio={!d}>
                {d ? (
                  <>
                    <Tapa d={d} />
                    <span className="sugerir-lugar-texto">
                      <span className="ui-val">{d.titulo}</span>
                      <span className="ui-et">
                        {d.artista}
                        {d.anio ? ` · ${d.anio}` : ''}
                      </span>
                    </span>
                    <button type="button" className="sugerir-sacar" onClick={() => sacar(d)} aria-label={`Remove ${d.titulo}`}>
                      <svg viewBox="0 0 12 12" width="10" height="10" aria-hidden="true">
                        <path d="M2 2l8 8M10 2l-8 8" />
                      </svg>
                    </button>
                  </>
                ) : (
                  <>
                    <span className="sugerir-tapa sugerir-tapa-vacia" aria-hidden="true">
                      {String(i + 1).padStart(2, '0')}
                    </span>
                    <span className="sugerir-lugar-texto">
                      <span className="ui-et">{i === elegidos.length ? 'Pick from the search' : 'Empty'}</span>
                      <span>&nbsp;</span>
                    </span>
                  </>
                )}
              </li>
            )
          })}
        </ol>

        {/* EL BUSCADOR */}
        <label className="sugerir-campo">
          <span className="ui-et">Search</span>
          <input
            ref={buscador}
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Album or artist"
            spellCheck={false}
            autoComplete="off"
            maxLength={100}
            aria-controls="sugerir-resultados"
          />
          {buscando && <span className="sugerir-buscando" aria-label="Searching" />}
        </label>

        <div id="sugerir-resultados" className="sugerir-resultados" aria-live="polite">
          {errorBusqueda ? (
            <p className="sugerir-aviso">{ERRORES.musicbrainz}</p>
          ) : texto.length < 2 ? (
            <p className="sugerir-aviso ui-et">Type an album or an artist. Pick up to three.</p>
          ) : !buscando && resultados.length === 0 ? (
            <p className="sugerir-aviso ui-et">No albums found for “{texto}”.</p>
          ) : (
            <ul>
              {resultados.map((d) => {
                const si = elegido(d)
                const lleno = !si && elegidos.length >= MAX
                return (
                  <li key={d.mbid}>
                    <button type="button" className="sugerir-fila" data-elegido={si} disabled={lleno} onClick={() => elegir(d)}>
                      <Tapa d={d} />
                      <span className="sugerir-fila-texto">
                        <span className="ui-val">{d.titulo}</span>
                        <span className="ui-et">
                          {d.artista}
                          {d.anio ? ` · ${d.anio}` : ''}
                        </span>
                      </span>
                      <span className="sugerir-fila-accion">{si ? 'Added' : lleno ? 'Full' : 'Add'}</span>
                    </button>
                  </li>
                )
              })}
            </ul>
          )}
        </div>

        {/* EL PIE: QUIEN SUGIERE (OPCIONAL) Y SEND */}
        <footer className="sugerir-pie">
          <label className="sugerir-campo sugerir-usuario" data-mal={usuarioMal}>
            <span className="ui-et">X</span>
            <input
              type="text"
              value={usuario}
              onChange={(e) => setUsuario(e.target.value)}
              placeholder="@username (optional)"
              spellCheck={false}
              autoComplete="off"
              maxLength={16}
              aria-label="Your X username (optional)"
            />
          </label>
          <button type="submit" className="ui-bloque sugerir-send" disabled={!elegidos.length || mandando || usuarioMal}>
            {mandando ? 'Sending…' : 'Send'}
          </button>
        </footer>
        {(error || usuarioMal) && (
          <p className="sugerir-error" role="alert">
            {error || ERRORES.usuario}
          </p>
        )}
      </form>
    </div>
  )
}

/** La tapa, o un cuadrado vacio del mismo tamaño si el Cover Art Archive no tiene. */
function Tapa({ d }: { d: Disco }) {
  const [rota, setRota] = useState(false)
  return d.tapa && !rota ? (
    <img className="sugerir-tapa" src={d.tapa} alt="" loading="lazy" decoding="async" onError={() => setRota(true)} />
  ) : (
    <span className="sugerir-tapa sugerir-tapa-no" aria-hidden="true" />
  )
}
