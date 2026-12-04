import { useEffect, useState } from 'react'
import { useYouTube } from '../audio/useYouTube'
import { useLoadedAlbum, useStore } from '../state/store'

/**
 * La tarjeta de lo que esta sonando, con el reproductor de YouTube adentro.
 *
 * ===========================================================================
 * POR QUE EL REPRODUCTOR SE VE, EN UNA ESCENA QUE ES UN AUTO DE NOCHE
 * ===========================================================================
 *
 * Porque es la condicion. YouTube permite usar su reproductor embebido en cualquier
 * pagina, gratis y sin clave, y a cambio pide cosas concretas
 * (developers.google.com/youtube/terms/required-minimum-functionality):
 *
 *   - que mida por lo menos 200 x 200 pixeles,
 *   - que este A LA VISTA y no tapado por nada,
 *   - que no se lo modifique mas alla de lo que la API permite,
 *   - y que el que mira pueda llegar al video original.
 *
 * Esconderlo detras del tablero, ponerlo de un pixel o taparlo con el 3D serian
 * formas de usar la musica sin cumplir lo unico que se pide a cambio. Asi que la
 * tarjeta existe, se ve, y lleva el credito del tema, del artista, del album y del
 * canal, con el link al video.
 *
 * Y la escena no se rompe por eso: la tarjeta aparece SOLO cuando hay un disco
 * puesto, que es justo cuando uno quiere ver que esta sonando. Con el equipo vacio no
 * hay nada en pantalla.
 *
 * El boton de achicar llega hasta 200 x 200 y no mas: no esconde: achica. Es la misma
 * diferencia que hay entre bajar el volumen y cortar el cable.
 */

/** el minimo que exige YouTube, en pixeles */
const MINIMO = 200
/** y el tamaño comodo, cuando la tarjeta esta abierta */
const COMODO = 260

function reloj(s: number) {
  const m = Math.floor(s / 60)
  const r = Math.floor(s % 60)
  return `${m}:${String(r).padStart(2, '0')}`
}

export function NowPlaying() {
  const album = useLoadedAlbum()
  const trackIndex = useStore((s) => s.trackIndex)
  const elapsed = useStore((s) => s.elapsed)
  const leyendo = useStore((s) => s.leyendo)
  const [chica, setChica] = useState(false)

  // ver el comentario de `useYouTube`: tiene que ser un callback ref en estado
  const [caja, setCaja] = useState<HTMLDivElement | null>(null)
  const { estado, caido, saltados } = useYouTube(caja)

  const tema = album?.tracks[trackIndex]

  /*
    La tarjeta se monta cuando hay un disco de verdad puesto y se desmonta al
    sacarlo. Eso destruye el reproductor, que es lo correcto: un iframe de YouTube
    vivo en una pagina donde no suena nada sigue pesando y sigue hablando con
    youtube.com.
  */
  if (!album?.youtube || !tema) return null

  const url = `https://www.youtube.com/watch?v=${tema.videoId}`
  const lado = chica ? MINIMO : COMODO

  return (
    <div className="yt" data-chica={chica}>
      <div className="yt-barra">
        <span className="yt-titulo">Now playing</span>
        <button
          className="yt-min"
          onClick={() => setChica((v) => !v)}
          title={chica ? 'Bigger' : 'Smaller'}
        >
          {chica ? '+' : '−'}
        </button>
      </div>

      {/*
        El reproductor. Nada se dibuja encima de esta caja: ni un degrade, ni un
        borde que se monte, ni el cartel del cursor (que vive en otro z-index mas
        abajo). Es la regla que mas facil se rompe sin querer.
      */}
      <div className="yt-marco" style={{ width: lado, height: lado }}>
        <div ref={setCaja} className="yt-player" />
      </div>

      {!chica && (
        <div className="yt-info">
          <div className="yt-tema">
            {trackIndex + 1}. {tema.title}
          </div>
          <div className="yt-meta">
            {album.artist} · {album.title} · {album.year}
            {album.label ? ` · ${album.label}` : ''}
          </div>
          <div className="yt-meta">
            {leyendo ? 'reading…' : reloj(elapsed)}
            {' · '}
            <a href={url} target="_blank" rel="noreferrer noopener">
              via YouTube
            </a>
            {album.youtube.channel ? ` · ${album.youtube.channel}` : ''}
          </div>
          {caido && <div className="yt-aviso">NO DISC DATA — no se pudo cargar el reproductor</div>}
          {estado === 'error' && !caido && (
            <div className="yt-aviso">este disco no se puede reproducir embebido</div>
          )}
          {saltados.length > 0 && (
            <div className="yt-aviso">
              {saltados.length} tema{saltados.length > 1 ? 's' : ''} sin permiso de inserción
            </div>
          )}
        </div>
      )}
    </div>
  )
}

/**
 * Pide el script de la API apenas arranca la pagina.
 *
 * No crea ningun reproductor: solo deja el script bajado y listo. Asi, cuando pongas
 * el primer disco, el reproductor se arma en el acto en vez de esperar la descarga
 * justo en el momento en que el equipo dice READING —que es un segundo y ocho
 * decimas y no da para mas—.
 */
export function usePrecargaYouTube() {
  useEffect(() => {
    import('../audio/youtube').then((m) => m.cargarAPI().catch(() => {}))
  }, [])
}
