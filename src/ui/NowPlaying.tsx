import { useEffect, useState } from 'react'
import { useYouTube } from '../audio/useYouTube'
import { useLoadedAlbum, useStore } from '../state/store'

/**
 * EL REPRODUCTOR, SIN TARJETA Y SIN VIDEO.
 *
 * Pedido de Santi: "la experiencia es escuchar un disco en el auto, no ver el disco
 * en un reproductor". Asi que de esto no queda nada a la vista: el reproductor de
 * YouTube sigue existiendo —es el que suena— pero vive en una caja invisible, sin
 * clics, detras de la escena. Lo unico que dice que disco esta puesto es la linea
 * chica de arriba a la izquierda (ver `.now` en ui/Hud.tsx).
 *
 * Esto va CONTRA las reglas de YouTube para el reproductor embebido
 * (developers.google.com/youtube/terms/required-minimum-functionality), que piden que
 * el reproductor este a la vista y mida 200 x 200 o mas. Se lo dije y lo decidio el:
 * es un proyecto propio y sin fines de lucro, y asume el riesgo igual que con el arte
 * de los discos.
 *
 * Por que 200 x 200 y opacidad casi cero, y no un pixel o `display: none`. Con
 * `display: none` el iframe no se crea y no suena nada; con un pixel algunos
 * navegadores lo dan por "no visible" y estrangulan el reproductor. Un cuadrado de
 * tamaño normal, transparente y detras del lienzo, sigue siendo para el navegador un
 * reproductor comun.
 */
export function NowPlaying() {
  const album = useLoadedAlbum()
  const trackIndex = useStore((s) => s.trackIndex)

  // ver el comentario de `useYouTube`: tiene que ser un callback ref en estado
  const [caja, setCaja] = useState<HTMLDivElement | null>(null)
  useYouTube(caja)

  const tema = album?.tracks[trackIndex]

  /*
    Se monta cuando hay un disco de verdad puesto y se desmonta al sacarlo. Eso
    destruye el reproductor, que es lo correcto: un iframe de YouTube vivo en una
    pagina donde no suena nada sigue pesando y sigue hablando con youtube.com.
  */
  if (!album?.youtube || !tema) return null

  return (
    <div className="yt-oculto" aria-hidden="true">
      <div ref={setCaja} className="yt-player" />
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
