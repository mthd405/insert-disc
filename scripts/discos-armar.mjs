/**
 * Junta los tres pasos en el archivo que lee la escena.
 *
 *     node scripts/discos-armar.mjs
 *
 * Lee `discos-ediciones.json` (que edicion), `discos-youtube.json` (que temas) y
 * `discos-preparados.json` (que imagenes quedaron listas) y escribe
 * `public/albums/albums.json`.
 *
 * ---------------------------------------------------------------------------
 * UN DISCO ENTRA SOLO SI TIENE LAS DOS COSAS
 *
 * El documento lo pide asi: "si un disco no esta en alguna de las dos fuentes,
 * dejalo afuera y anotalo". Y es lo correcto aunque no lo pidiera: un disco con tapa
 * y sin musica es una caja que al ponerla no suena, y un disco con musica y sin tapa
 * es un lomo en blanco en una fila donde los discos se eligen leyendo. Las dos
 * mitades fallan de la misma forma, que es la peor: parecen funcionar hasta que las
 * usas.
 *
 * Los que quedan afuera salen listados por consola para que vayan al LOG.
 *
 * ---------------------------------------------------------------------------
 * LOS TITULOS DE LOS TEMAS HAY QUE LIMPIARLOS
 *
 * YouTube no guarda "el nombre del tema": guarda el titulo del video, que es otra
 * cosa. "Soda Stereo - De Musica Ligera (Official Video)" tiene adelante el nombre
 * del artista —que en el display de la radio ya esta, arriba— y atras una etiqueta
 * que no es parte de la obra.
 *
 * Pero limpiar de mas es peor que no limpiar. "(En) El Septimo Dia" empieza con
 * parentesis y "1990 (Mil Nueve Noventa)" tiene uno que es parte del nombre. Asi que
 * no se sacan los parentesis: se sacan los parentesis FINALES cuyo contenido esta en
 * una lista de ruido conocido. Es mas aburrido y no rompe nada.
 */
import fs from 'node:fs'
import path from 'node:path'
import { DISCOS } from './discos-buscar.mjs'

const AQUI = path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1'))
const RAIZ = path.resolve(AQUI, '..')
const SALIDA = path.join(RAIZ, 'public', 'albums', 'albums.json')

const leer = (f) => {
  const p = path.join(AQUI, f)
  return fs.existsSync(p) ? JSON.parse(fs.readFileSync(p, 'utf8')) : {}
}

/** lo que se saca del final de un titulo de video, si esta entre parentesis o corchetes */
const RUIDO =
  /\s*[([](?:official\s*)?(?:music\s*)?(?:video|audio|visualizer|lyric\s*video|lyrics|hd|hq|full\s*album|remaster(?:ed)?(?:\s*\d{4})?|\d{4}\s*remaster(?:ed)?|remasterizado(?:\s*\d{4})?|remasterizada(?:\s*\d{4})?|audio\s*oficial|video\s*oficial|official)[)\]]\s*$/i

export function limpiarTitulo(crudo, artista) {
  let t = (crudo || '').trim()
  // "Artista - Tema": se saca el prefijo solo si es EXACTAMENTE el artista
  const i = t.indexOf(' - ')
  if (i > 0) {
    const cabeza = t.slice(0, i).trim().toLowerCase()
    if (cabeza === (artista || '').toLowerCase()) t = t.slice(i + 3).trim()
  }
  // puede haber mas de una etiqueta pegada: "(Audio) (Remastered)"
  let antes
  do {
    antes = t
    t = t.replace(RUIDO, '').trim()
  } while (t !== antes)
  return t || crudo
}

/** "4:39" o "1:02:11" a segundos */
export function segundos(d) {
  if (!d) return 0
  const p = String(d).split(':').map((n) => parseInt(n, 10) || 0)
  return p.reduce((a, b) => a * 60 + b, 0)
}

function main() {
  const ediciones = leer('discos-ediciones.json')
  const youtube = leer('discos-youtube.json')
  const preparados = leer('discos-preparados.json')

  const salida = []
  const afuera = []

  for (const disco of DISCOS) {
    const ed = ediciones[disco.slug]
    const yt = youtube[disco.slug]
    const pr = preparados[disco.slug]

    const razones = []
    if (!ed || ed.error) razones.push('sin arte: ' + (ed?.error || 'no se busco'))
    if (!yt || yt.error) razones.push('sin musica: ' + (yt?.error || 'no se busco'))
    if (!pr || !pr.art || !pr.art.front) razones.push('sin tapa preparada')
    if (razones.length) {
      afuera.push({ slug: disco.slug, title: disco.title, artist: disco.artist, razones })
      continue
    }

    salida.push({
      slug: disco.slug,
      title: disco.title,
      artist: disco.artist,
      year: disco.year,
      label: ed.label || null,
      mbid: ed.mbid,
      art: pr.art,
      /*
        La paleta sale de la TAPA DE VERDAD (ver `paleta_de` en discos-preparar.py).
        Se usa solo donde falta un escaneo: si la edicion no trae el lomo, el lomo lo
        dibuja el generador de siempre, y con estos colores queda como parte del
        mismo disco en vez de como un intruso en la fila.
      */
      palette: pr.palette || null,
      artSource: `Cover Art Archive (coverartarchive.org), release ${ed.mbid}`,
      youtube: { playlistId: yt.playlistId, channel: yt.channel || null },
      tracks: yt.tracks.map((t) => ({
        n: t.n,
        title: limpiarTitulo(t.title, disco.artist),
        videoId: t.videoId,
        duration: t.duration,
        seconds: segundos(t.duration),
      })),
    })
  }

  fs.mkdirSync(path.dirname(SALIDA), { recursive: true })
  fs.writeFileSync(SALIDA, JSON.stringify(salida, null, 2))

  console.log(`${salida.length} discos en public/albums/albums.json`)
  for (const d of salida) console.log(`  ${d.slug.padEnd(30)} ${String(d.tracks.length).padStart(2)} temas`)
  if (afuera.length) {
    console.log('\nDISCOS PENDIENTES (quedaron afuera):')
    for (const d of afuera) console.log(`  ${d.title} — ${d.artist}: ${d.razones.join(' / ')}`)
  }
}

const esElPrograma =
  process.argv[1] &&
  path.resolve(process.argv[1]) ===
    path.resolve(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1'))
if (esElPrograma) main()
