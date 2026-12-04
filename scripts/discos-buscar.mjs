/**
 * Busca, para cada disco, la EDICION cuyo escaneo este mas completo.
 *
 *     node scripts/discos-buscar.mjs
 *
 * Escribe `scripts/discos-ediciones.json` con, por cada album, el mbid elegido, el
 * sello, y que imagenes trae esa edicion. No baja ninguna imagen: eso es el paso
 * siguiente (`discos-bajar.mjs`). Separarlo importa porque buscar es lento —hay que
 * respetar un pedido por segundo a MusicBrainz— y bajar se puede repetir.
 *
 * ---------------------------------------------------------------------------
 * POR QUE HAY QUE MIRAR EDICION POR EDICION
 *
 * El Cover Art Archive no guarda "el arte del disco": guarda ESCANEOS DE UNA EDICION.
 * Un album famoso tiene cuarenta ediciones —el CD japones del 86, la remasterizada
 * del 2011, el vinilo, la caja de aniversario— y cada una tiene lo que alguien se
 * tomo el trabajo de escanear. Una tiene la tapa sola; otra tiene tapa, contratapa,
 * el disco y la bandeja. Son las mismas imagenes de la misma obra, pero solo una
 * edicion las tiene juntas.
 *
 * Y tienen que salir de LA MISMA edicion: mezclar la tapa de una con la contratapa de
 * otra da una caja que no existe, con dos diseños distintos pegados. Eso se nota.
 *
 * Asi que: se piden las ediciones a MusicBrainz, se le pregunta al archivo que tiene
 * cada una, y se puntea. La prioridad que pide el documento es Front + Back + Medium
 * + Tray; se puntua en ese orden y gana la mas completa. Si ninguna tiene todo, se
 * toma la mejor y se anota que falto.
 *
 * ---------------------------------------------------------------------------
 * LAS REGLAS DE MUSICBRAINZ
 *
 * Piden un User-Agent que identifique a quien llama y como maximo un pedido por
 * segundo. Las dos cosas se cumplen aca. El archivo de caratulas no pide lo mismo
 * —es archive.org— pero igual se va despacio.
 *
 * Todo lo que se baja queda en una cache en disco, asi que correr esto dos veces no
 * vuelve a molestar a nadie.
 */
import fs from 'node:fs'
import path from 'node:path'
import process from 'node:process'

const AQUI = path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1'))
const SALIDA = path.join(AQUI, 'discos-ediciones.json')
const CACHE = process.env.DISCOS_CACHE || path.join(AQUI, '.cache')

const UA = 'noche-de-lluvia-1994/1.0 ( proyecto personal sin fines comerciales )'

/**
 * Los diecinueve, con el slug que pide el documento.
 *
 * `busca` existe para los casos en que el titulo de la tapa no es el titulo con el
 * que esta cargado el disco en MusicBrainz: ahi va el que encuentra la edicion.
 */
export const DISCOS = [
  { slug: 'the-dark-side-of-the-moon', title: 'The Dark Side of the Moon', artist: 'Pink Floyd', year: 1973 },
  { slug: 'in-rainbows', title: 'In Rainbows', artist: 'Radiohead', year: 2007 },
  { slug: 'oktubre', title: 'Oktubre', artist: 'Patricio Rey y sus Redonditos de Ricota', year: 1986 },
  { slug: 'clics-modernos', title: 'Clics Modernos', artist: 'Charly García', year: 1983 },
  { slug: 'cancion-animal', title: 'Canción Animal', artist: 'Soda Stereo', year: 1990 },
  { slug: 'amor-amarillo', title: 'Amor Amarillo', artist: 'Gustavo Cerati', year: 1993 },
  { slug: 'ten', title: 'Ten', artist: 'Pearl Jam', year: 1991 },
  { slug: 'currents', title: 'Currents', artist: 'Tame Impala', year: 2015 },
  { slug: 'off-the-wall', title: 'Off the Wall', artist: 'Michael Jackson', year: 1979 },
  { slug: 'sticky-fingers', title: 'Sticky Fingers', artist: 'The Rolling Stones', year: 1971 },
  { slug: 'dire-straits', title: 'Dire Straits', artist: 'Dire Straits', year: 1978 },
  { slug: 'led-zeppelin-iv', title: 'Led Zeppelin IV', artist: 'Led Zeppelin', year: 1971, busca: 'Led Zeppelin IV' },
  { slug: 'rumours', title: 'Rumours', artist: 'Fleetwood Mac', year: 1977 },
  { slug: 'nevermind', title: 'Nevermind', artist: 'Nirvana', year: 1991 },
  {
    slug: 'where-the-light-is',
    title: 'Where the Light Is: Live in Los Angeles',
    artist: 'John Mayer',
    year: 2008,
    busca: 'Where the Light Is',
    /*
      El titulo completo no lo encuentra: las busquedas armadas con
      "<artista> <titulo> full album" devuelven playlists de otros discos suyos, y la
      del show no aparece hasta que se pregunta por el titulo largo con el artista
      atras. Es el unico disco de la lista donde el orden de las palabras cambia el
      resultado, y es por el subtitulo.
    */
    buscaYT: ['Where the Light Is Live in Los Angeles John Mayer', 'John Mayer Where the Light Is full album'],
    // en YouTube el show se llama "Where the Light Is: John Mayer Live In Los
    // Angeles": las mismas palabras en otro orden, asi que ninguna contiene a la otra
    tituloYT: 'Where the Light Is',
  },
  { slug: 'paranoid', title: 'Paranoid', artist: 'Black Sabbath', year: 1970 },
  {
    slug: 'tercer-arco',
    title: 'Tercer Arco',
    artist: 'Los Piojos',
    year: 1996,
    // "Los Piojos Tercer Arco full album" no devuelve nada; sin "full album", si
    buscaYT: ['Los Piojos Tercer Arco', 'Tercer Arco Los Piojos album'],
    // en la tapa dice "Tercer Arco" y en YouTube esta cargado como "3er Arco"
    tituloYT: '3er Arco',
  },
  {
    slug: 'comfort-y-musica-para-volar',
    title: 'Comfort y Música Para Volar',
    artist: 'Soda Stereo',
    year: 1996,
    busca: 'Comfort y Música Para Volar',
  },
  { slug: 'favourite-worst-nightmare', title: "Favourite Worst Nightmare", artist: 'Arctic Monkeys', year: 2007 },
]

/** cuanto vale cada tipo de escaneo a la hora de elegir edicion */
const VALOR = { Front: 8, Back: 5, Medium: 3, Tray: 2, Booklet: 1 }

const dormir = (ms) => new Promise((r) => setTimeout(r, ms))

function cacheRuta(clave) {
  const limpia = clave.replace(/[^a-z0-9]+/gi, '_').slice(0, 150)
  return path.join(CACHE, limpia + '.json')
}

/**
 * Trae una URL respetando el ritmo y guardando lo que vuelve.
 *
 * `faltante` distingue dos cosas que no son lo mismo: un 404 del archivo de
 * caratulas quiere decir "esta edicion no tiene escaneos", que es un dato y se
 * cachea; un error de red quiere decir "no se pudo preguntar", que no se cachea
 * porque la proxima vez puede andar.
 */
async function traer(url, { espera = 1100 } = {}) {
  fs.mkdirSync(CACHE, { recursive: true })
  const ruta = cacheRuta(url)
  if (fs.existsSync(ruta)) return JSON.parse(fs.readFileSync(ruta, 'utf8'))

  /*
    REINTENTOS CON ESPERA CRECIENTE, y hacen falta de verdad.

    MusicBrainz contesta 503 cuando lo apuras, y no es un error del pedido: es "ahora
    no, volve en un rato". La primera corrida perdio cuatro discos de diecinueve asi
    —Amor Amarillo, Led Zeppelin IV, Rumours, Paranoid— y desde el log parecian
    discos sin edicion, que es una conclusion completamente equivocada sacada de un
    problema de ritmo.

    Un 503 no se cachea nunca: lo que se cachea es lo que el servidor sabe, y "estoy
    ocupado" no es lo que sabe.
  */
  let ultimo = null
  for (let intento = 0; intento < 5; intento++) {
    await dormir(espera * (1 + intento * 2))
    let r
    try {
      r = await fetch(url, { headers: { 'User-Agent': UA, Accept: 'application/json' } })
    } catch (e) {
      ultimo = e.message
      continue
    }
    if (r.status === 404) {
      const dato = { faltante: true }
      fs.writeFileSync(ruta, JSON.stringify(dato))
      return dato
    }
    if (r.status === 503 || r.status === 429) {
      ultimo = `${r.status}`
      continue
    }
    if (!r.ok) throw new Error(`${r.status} en ${url}`)
    const dato = await r.json()
    fs.writeFileSync(ruta, JSON.stringify(dato))
    return dato
  }
  throw new Error(`${ultimo} tras 5 intentos en ${url}`)
}

/** las ediciones candidatas, de la mas parecida a la menos */
async function ediciones(disco) {
  const titulo = (disco.busca || disco.title).replace(/"/g, '')
  const q = `release:"${titulo}" AND artist:"${disco.artist}"`
  const url = `https://musicbrainz.org/ws/2/release/?query=${encodeURIComponent(q)}&fmt=json&limit=50`
  const j = await traer(url)
  return (j.releases || []).filter((r) => r.score >= 80)
}

function puntuar(imagenes) {
  const tipos = new Set()
  for (const im of imagenes) for (const t of im.types || []) tipos.add(t)
  let p = 0
  for (const [t, v] of Object.entries(VALOR)) if (tipos.has(t)) p += v
  return { puntaje: p, tipos: [...tipos] }
}

async function main() {
  const soloEstos = process.argv.slice(2)
  const previo = fs.existsSync(SALIDA) ? JSON.parse(fs.readFileSync(SALIDA, 'utf8')) : {}
  const salida = { ...previo }

  for (const disco of DISCOS) {
    if (soloEstos.length && !soloEstos.includes(disco.slug)) continue
    process.stderr.write(`\n== ${disco.slug}\n`)
    let cands
    try {
      cands = await ediciones(disco)
    } catch (e) {
      process.stderr.write(`  busqueda fallo: ${e.message}\n`)
      salida[disco.slug] = { ...disco, error: 'busqueda: ' + e.message }
      continue
    }
    process.stderr.write(`  ${cands.length} ediciones candidatas\n`)

    let mejor = null
    /*
      Se miran como mucho treinta. Las de mas abajo son reediciones raras y, sobre
      todo, cada una cuesta un pedido: treinta por diecinueve discos ya son casi
      seiscientos. Con el puntaje maximo (tapa, contratapa, disco y bandeja) se corta
      antes, que es lo que pasa casi siempre.
    */
    for (const c of cands.slice(0, 30)) {
      let caa
      try {
        caa = await traer(`https://coverartarchive.org/release/${c.id}`, { espera: 420 })
      } catch (e) {
        process.stderr.write(`  ${c.id}: ${e.message}\n`)
        continue
      }
      if (caa.faltante || !caa.images?.length) continue
      const { puntaje, tipos } = puntuar(caa.images)
      if (!mejor || puntaje > mejor.puntaje) {
        mejor = { puntaje, tipos, id: c.id, release: c, images: caa.images }
        process.stderr.write(`  ${c.id} -> ${puntaje} [${tipos.join(', ')}]\n`)
      }
      if (puntaje >= VALOR.Front + VALOR.Back + VALOR.Medium + VALOR.Tray) break
    }

    if (!mejor) {
      salida[disco.slug] = { ...disco, error: 'ninguna edicion tiene escaneos' }
      process.stderr.write('  SIN ARTE\n')
      continue
    }

    const sello =
      mejor.release['label-info']?.map((l) => l.label?.name).filter(Boolean)[0] || null
    salida[disco.slug] = {
      ...disco,
      mbid: mejor.id,
      label: sello,
      releaseTitle: mejor.release.title,
      date: mejor.release.date || null,
      country: mejor.release.country || null,
      puntaje: mejor.puntaje,
      tipos: mejor.tipos,
      images: mejor.images.map((i) => ({
        types: i.types,
        front: i.front,
        back: i.back,
        id: i.id,
        image: i.image,
        thumbnails: i.thumbnails,
      })),
    }
    fs.writeFileSync(SALIDA, JSON.stringify(salida, null, 2))
  }

  fs.writeFileSync(SALIDA, JSON.stringify(salida, null, 2))
  process.stderr.write(`\nescrito ${SALIDA}\n`)
}

/*
  Solo corre si lo llamaron a el.

  `discos-youtube.mjs` importa la tabla DISCOS de aca, y sin esta guarda importarla
  disparaba la busqueda entera de ediciones: dos procesos escribiendo el mismo
  archivo al mismo tiempo y seiscientos pedidos que nadie pidio. Un modulo que hace
  trabajo al importarse no es un modulo, es un programa disfrazado.
*/
const esElPrograma =
  process.argv[1] && path.resolve(process.argv[1]) === path.resolve(
    new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1'),
  )

if (esElPrograma) {
  main().catch((e) => {
    console.error(e)
    process.exit(1)
  })
}
