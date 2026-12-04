/**
 * Encuentra, para cada disco, la playlist OFICIAL del album entero y sus temas.
 *
 *     node scripts/discos-youtube.mjs [slug ...]
 *
 * Escribe `scripts/discos-youtube.json`. No baja ni un segundo de audio: lo unico que
 * guarda son identificadores de video, que despues reproduce el reproductor embebido
 * oficial de YouTube. Es la unica forma de usar esta musica que respeta a quien la
 * hizo y las condiciones de YouTube.
 *
 * ---------------------------------------------------------------------------
 * QUE ES UNA PLAYLIST "OFICIAL" Y COMO SE RECONOCE
 *
 * YouTube genera solo, a partir de lo que entrega el sello, una playlist por album en
 * el canal "Topic" del artista. Son las que tienen el id que empieza con `OLAK5uy_`,
 * y son el album entero, en orden, sin cortes ni mezclas de fans. Ese prefijo es el
 * filtro: una playlist `PL...` la armo una persona cualquiera y puede tener el orden
 * cambiado, temas de otras ediciones o subidas piratas.
 *
 * No hace falta clave de API para encontrarlas: la pagina de resultados de YouTube ya
 * las trae adentro de su JSON, y la pagina de la playlist trae los temas con titulo y
 * duracion. Es leer lo que el navegador lee.
 *
 * ---------------------------------------------------------------------------
 * LO QUE ESTE PASO NO PUEDE HACER
 *
 * Verificar que un video se pueda INSERTAR. Hay videos con la insercion desactivada
 * por el dueño, y desde afuera no se nota: la pagina existe, el video existe, y
 * recien cuando lo pones adentro de un reproductor te contesta error 101 o 150. Eso
 * se prueba en el navegador, con el reproductor de verdad, y esta en
 * `scripts/discos-embebible.md`.
 */
import fs from 'node:fs'
import path from 'node:path'
import process from 'node:process'
import { DISCOS } from './discos-buscar.mjs'

const AQUI = path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1'))
const SALIDA = path.join(AQUI, 'discos-youtube.json')
const CACHE = process.env.DISCOS_CACHE || path.join(AQUI, '.cache')

const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'

const dormir = (ms) => new Promise((r) => setTimeout(r, ms))

async function html(url) {
  fs.mkdirSync(CACHE, { recursive: true })
  const ruta = path.join(CACHE, 'yt_' + url.replace(/[^a-z0-9]+/gi, '_').slice(0, 140) + '.html')
  if (fs.existsSync(ruta)) return fs.readFileSync(ruta, 'utf8')
  await dormir(900)
  const r = await fetch(url, { headers: { 'User-Agent': UA, 'Accept-Language': 'en-US,en;q=0.9' } })
  if (!r.ok) throw new Error(`${r.status} en ${url}`)
  const t = await r.text()
  fs.writeFileSync(ruta, t)
  return t
}

function datosIniciales(t) {
  const m = t.match(/var ytInitialData = (\{.*?\});<\/script>/s)
  if (!m) throw new Error('sin ytInitialData')
  return JSON.parse(m[1])
}

/** normaliza para comparar titulos: sin tildes, sin puntuacion, en minuscula */
export function normalizar(s) {
  return (s || '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
}

/** los ids de playlist de album que aparecen en una busqueda */
async function buscarPlaylists(consulta) {
  const t = await html(
    'https://www.youtube.com/results?search_query=' + encodeURIComponent(consulta),
  )
  return [...new Set(t.match(/OLAK5uy_[A-Za-z0-9_-]{20,}/g) || [])]
}

function recorrer(o, visita) {
  if (!o || typeof o !== 'object') return
  visita(o)
  for (const k in o) recorrer(o[k], visita)
}

/** el contenido de una playlist: titulo, canal y temas en orden */
async function leerPlaylist(id) {
  const t = await html('https://www.youtube.com/playlist?list=' + id)
  const j = datosIniciales(t)

  const lockups = []
  recorrer(j, (o) => {
    if (o.lockupViewModel) lockups.push(o.lockupViewModel)
  })

  const tracks = []
  for (const lk of lockups) {
    const videoId = lk.contentId
    if (!videoId || typeof videoId !== 'string' || videoId.length !== 11) continue
    let titulo = ''
    let duracion = ''
    recorrer(lk.metadata, (o) => {
      if (!titulo && o.title && typeof o.title.content === 'string') titulo = o.title.content
    })
    recorrer(lk.contentImage, (o) => {
      if (!duracion && o.thumbnailBadgeViewModel && /^\d+:\d\d/.test(o.thumbnailBadgeViewModel.text || ''))
        duracion = o.thumbnailBadgeViewModel.text
    })
    if (!titulo) continue
    tracks.push({ videoId, title: titulo, duration: duracion })
  }

  /*
    EL CANAL SALE DEL PRIMER TEMA, no del encabezado.

    La pagina nueva de playlists no trae `ownerText`, ni `pageHeaderViewModel`, ni
    `<link itemprop="name">`: lo probe con los cinco patrones que se suelen usar y no
    hay ninguno. Lo que si trae cada tema es su propia fila de metadatos, y el segundo
    texto de esa fila —despues del titulo— es el canal que lo subio.

    Y es el dato correcto, no un sustituto: lo que importa saber no es quien armo la
    playlist sino de que canal salen los VIDEOS, que es lo que decide si esto es
    oficial. Para Nevermind dice "Nirvana"; para un album que solo esta en el canal
    generado por el sello va a decir "<Artista> - Topic". Las dos cosas son oficiales
    y las dos van a los creditos tal cual.
  */
  let canal = null
  if (lockups.length) {
    const textos = []
    recorrer(lockups[0].metadata, (o) => {
      if (typeof o.content === 'string') textos.push(o.content)
    })
    canal = textos[1] || null
  }

  let titulo = null
  const mt = t.match(/<meta property="og:title" content="([^"]+)"/)
  if (mt) titulo = mt[1]

  return { id, titulo, canal, tracks }
}

async function main() {
  const soloEstos = process.argv.slice(2).filter((a) => !a.startsWith('--'))
  const previo = fs.existsSync(SALIDA) ? JSON.parse(fs.readFileSync(SALIDA, 'utf8')) : {}
  const salida = { ...previo }

  for (const disco of DISCOS) {
    if (soloEstos.length && !soloEstos.includes(disco.slug)) continue
    process.stderr.write(`\n== ${disco.slug}\n`)

    const consultas = disco.buscaYT || [
      `${disco.artist} ${disco.title} full album`,
      `${disco.artist} ${disco.title} album`,
      `${disco.artist} - Topic ${disco.title}`,
      `${disco.title} ${disco.artist} ${disco.year}`,
    ]
    const vistos = new Set()
    let mejor = null

    for (const q of consultas) {
      let ids = []
      try {
        ids = await buscarPlaylists(q)
      } catch (e) {
        process.stderr.write(`  busqueda "${q}": ${e.message}\n`)
        continue
      }
      for (const id of ids) {
        if (vistos.has(id)) continue
        vistos.add(id)
        let pl
        try {
          pl = await leerPlaylist(id)
        } catch (e) {
          process.stderr.write(`  ${id}: ${e.message}\n`)
          continue
        }
        /*
          QUE EL TITULO SE PAREZCA NO ALCANZA, Y ESTE ES EL CASO QUE LO PROBO.

          Con "parecido" definido como que uno contenga al otro, la busqueda de
          "The Dark Side of the Moon" eligio **The Dark Side of the Moon Redux**: el
          disco que Roger Waters volvio a grabar entero, solo, en 2023. Mismo titulo
          mas una palabra, misma cantidad de temas, casi los mismos nombres de temas.
          Desde los datos es indistinguible del original; lo unico que lo delata es
          que el canal dice "Roger Waters" y no "Pink Floyd".

          Asi que se puntea, y las dos cosas que puntean son las dos que fallaron:
          titulo IGUAL (no parecido) y canal que nombre al artista. Cualquiera de las
          dos reglas sola habria dejado pasar este disco.
        */
        /*
          `tituloYT` existe porque el titulo de la tapa y el titulo con el que el
          sello cargo el album en YouTube no siempre son el mismo texto: "Tercer
          Arco" esta como "3er Arco", y el vivo de John Mayer le mete el nombre del
          artista en el medio del titulo. No es un caso raro ni se arregla
          aflojando la comparacion —aflojarla es lo que dejo entrar el Dark Side
          Redux—: es un dato del disco, y va escrito como dato.
        */
        const a = normalizar(disco.tituloYT || disco.title)
        const b = normalizar(pl.titulo)
        const exacto = a === b
        const contiene = b.includes(a) || a.includes(b)
        const art = normalizar(disco.artist)
        const can = normalizar(pl.canal)
        const delArtista = !!can && (can.includes(art) || art.includes(can))
        const puntaje = (exacto ? 4 : contiene ? 1 : 0) + (delArtista ? 3 : 0)
        process.stderr.write(
          `  ${id} "${pl.titulo}" (${pl.canal}) ${pl.tracks.length} temas -> ${puntaje}\n`,
        )
        if (!contiene || pl.tracks.length === 0) continue
        if (
          !mejor ||
          puntaje > mejor.puntaje ||
          (puntaje === mejor.puntaje && pl.tracks.length > mejor.tracks.length)
        )
          mejor = { ...pl, puntaje }
      }
      /*
        Solo se corta si lo que se encontro es bueno de verdad: titulo igual Y canal
        del artista. Si el unico candidato es flojo —titulo parecido, canal
        desconocido— se sigue buscando con las otras consultas, que es como aparece el
        original de Dark Side despues de haber encontrado primero el Redux.
      */
      if (mejor && mejor.puntaje >= 7) break
    }

    if (!mejor) {
      salida[disco.slug] = { slug: disco.slug, error: 'sin playlist oficial' }
      process.stderr.write('  SIN PLAYLIST\n')
    } else {
      salida[disco.slug] = {
        slug: disco.slug,
        playlistId: mejor.id,
        playlistTitle: mejor.titulo,
        channel: mejor.canal,
        tracks: mejor.tracks.map((t, i) => ({ n: i + 1, ...t })),
      }
      process.stderr.write(`  elegida ${mejor.id} (${mejor.tracks.length} temas, ${mejor.canal})\n`)
    }
    fs.writeFileSync(SALIDA, JSON.stringify(salida, null, 2))
  }

  process.stderr.write(`\nescrito ${SALIDA}\n`)
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
