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
 * Los diecinueve del primer batch, con el slug que pide el documento.
 *
 * `busca` existe para los casos en que el titulo de la tapa no es el titulo con el
 * que esta cargado el disco en MusicBrainz: ahi va el que encuentra la edicion.
 *
 * Doc 15, D: cuando el batch rota, la lista nueva la escribe `discos-rotar.mjs` en
 * `scripts/discos-lista.json`, y si ese archivo existe manda el. Esta tabla queda como
 * el batch 1, con sus notas.
 */
const PRIMER_BATCH = [
  { slug: 'the-dark-side-of-the-moon', title: 'The Dark Side of the Moon', artist: 'Pink Floyd', year: 1973 },
  { slug: 'in-rainbows', title: 'In Rainbows', artist: 'Radiohead', year: 2007 },
  { slug: 'oktubre', title: 'Oktubre', artist: 'Patricio Rey y sus Redonditos de Ricota', year: 1986 },
  { slug: 'clics-modernos', title: 'Clics Modernos', artist: 'Charly García', year: 1983 },
  {
    slug: 'jessico',
    title: 'Jessico',
    artist: 'Babasónicos',
    year: 2001,
    // por titulo y artista gana Jessico Megamix (los remixes de 2002): el disco va por su release group
    rg: 'b5353410-b2d1-362a-b64e-c2deb99770e5',
  },
  { slug: 'amor-amarillo', title: 'Amor Amarillo', artist: 'Gustavo Cerati', year: 1993 },
  { slug: 'ten', title: 'Ten', artist: 'Pearl Jam', year: 1991 },
  { slug: 'currents', title: 'Currents', artist: 'Tame Impala', year: 2015 },
  { slug: 'off-the-wall', title: 'Off the Wall', artist: 'Michael Jackson', year: 1979 },
  { slug: 'sticky-fingers', title: 'Sticky Fingers', artist: 'The Rolling Stones', year: 1971 },
  { slug: 'dire-straits', title: 'Dire Straits', artist: 'Dire Straits', year: 1978 },
  { slug: 'led-zeppelin-iv', title: 'Led Zeppelin IV', artist: 'Led Zeppelin', year: 1971, busca: 'Led Zeppelin IV' },
  { slug: 'rumours', title: 'Rumours', artist: 'Fleetwood Mac', year: 1977 },
  // por su release group: con el titulo solo tambien salen el single y los en vivo
  { slug: 'demon-days', title: 'Demon Days', artist: 'Gorillaz', year: 2005, rg: 'f959a46a-a136-3134-9412-6572b23fad95' },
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
    // en la tapa dice "Tercer Arco"; en YouTube y en MusicBrainz esta cargado como
    // "3er arco", asi que las dos busquedas necesitan el nombre de catalogo
    tituloYT: '3er Arco',
    busca: '3er arco',
  },
  {
    slug: 'comfort-y-musica-para-volar',
    title: 'Comfort y Música Para Volar',
    artist: 'Soda Stereo',
    year: 1996,
    busca: 'Comfort y Música Para Volar',
  },
  {
    slug: 'axis-bold-as-love',
    title: 'Axis: Bold as Love',
    artist: 'The Jimi Hendrix Experience',
    year: 1967,
    rg: 'd0b1e21e-cef6-4575-8d92-1afea1894ca3',
  },
]

export const LISTA = path.join(AQUI, 'discos-lista.json')
export const DISCOS = fs.existsSync(LISTA) ? JSON.parse(fs.readFileSync(LISTA, 'utf8')) : PRIMER_BATCH

/** cuanto vale cada tipo de escaneo a la hora de elegir edicion */
const VALOR = { Front: 8, Back: 5, Medium: 3, Tray: 2, Booklet: 1 }

/*
  ===========================================================================
  LA RESOLUCION PUNTUA, Y TUVO QUE PUNTUAR
  ===========================================================================

  La primera version elegia la edicion mas COMPLETA y nada mas. El resultado fue una
  fila donde siete de diecinueve discos tenian la tapa a 600 pixeles o menos —Dark
  Side a 498, Currents a 450— y esos pixeles se ven: la tapa se mira a veinte
  centimetros de la cara cuando agarras el disco, ocupando mil pixeles de pantalla.
  Una tapa de 500 px ahi esta al doble de su tamaño.

  El problema de fondo es que "completo" y "bien escaneado" no van juntos. Las
  ediciones viejas que alguien se tomo el trabajo de escanear enteras suelen ser
  escaneos viejos y chicos; las nuevas tienen una tapa enorme y nada mas.

  Como se mide el tamaño sin bajar la imagen: un pedido HEAD y el Content-Length. No
  da pixeles, da bytes, y alcanza de sobra para distinguir 500 px de 3000: son
  cuarenta kilobytes contra cuatro megas.
*/
/*
  Y PESA MAS QUE LO COMPLETO, no menos. Los numeros de la primera vuelta lo dijeron:

    the-dark-side-of-the-moon   juego completo, tapa de 0,6 MB
    oktubre                     juego completo, tapa de 0,1 MB
    cancion-animal              juego completo, tapa de 0,2 MB

  Con el peso valiendo hasta 7 contra 19 de los tipos, una edicion COMPLETA Y CHICA
  le ganaba siempre a una con tapa y contratapa enormes. Y el canje esta al reves de
  como se ve la escena: lo que uno mira de un disco es la TAPA, de cerca, ocupando
  mil pixeles. El sello del disco se ve a traves del acrilico, girado y con un reflejo
  encima; la bandeja esta tapada por el disco. Si falta alguno de esos, el generador
  pone uno con los colores de la tapa de verdad y casi no se nota. Una tapa de 500 px
  se nota siempre.
*/
const VALOR_PESO = [
  [2000000, 14],
  [700000, 10],
  [250000, 5],
  [80000, 2],
]

/** una edicion en CD vale mas que una en otro formato */
const VALOR_CD = 4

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
  // si se sabe el release group (los del batch rotado lo traen de la sugerencia), las
  // ediciones son exactamente las de ese disco, sin depender de como se escribe
  const q = disco.rg ? `rgid:${disco.rg}` : `release:"${titulo}" AND artist:"${disco.artist}"`
  const url = `https://musicbrainz.org/ws/2/release/?query=${encodeURIComponent(q)}&fmt=json&limit=50`
  const j = await traer(url)
  return (j.releases || []).filter((r) => disco.rg || r.score >= 80)
}

function puntuar(imagenes) {
  const tipos = new Set()
  for (const im of imagenes) for (const t of im.types || []) tipos.add(t)
  let p = 0
  for (const [t, v] of Object.entries(VALOR)) if (tipos.has(t)) p += v
  return { puntaje: p, tipos: [...tipos] }
}

/** cuantos bytes pesa una imagen, sin bajarla */
async function pesar(url) {
  const ruta = cacheRuta('peso_' + url)
  if (fs.existsSync(ruta)) return JSON.parse(fs.readFileSync(ruta, 'utf8')).bytes
  try {
    await dormir(250)
    const r = await fetch(url, { method: 'HEAD', headers: { 'User-Agent': UA }, redirect: 'follow' })
    const n = parseInt(r.headers.get('content-length') || '0', 10) || 0
    fs.writeFileSync(ruta, JSON.stringify({ bytes: n }))
    return n
  } catch {
    return 0
  }
}

/**
 * Si la edicion es en CD.
 *
 * Importa mas de lo que parece: la busqueda de Nevermind eligio una edicion en
 * **slotMusic** —esas tarjetas de memoria con musica que existieron dos años— porque
 * tenia el juego de escaneos completo. La tapa que trae es la de la tarjeta, con su
 * blister azul y su logo, no la del disco. Arte equivocado presentado con total
 * seguridad, que es la peor clase de error que puede tener un dato.
 */
function esCD(release) {
  const medios = release.media || []
  return medios.some((m) => /^CD/i.test(m.format || ''))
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
      const { puntaje: pTipos, tipos } = puntuar(caa.images)
      // sin tapa no hay edicion que valga: es lo unico que no se puede suplir
      if (!tipos.includes('Front')) continue

      const tapa =
        caa.images.find((i) => i.front) ||
        caa.images.find((i) => (i.types || []).includes('Front'))
      const bytes = await pesar(tapa.image)
      const pPeso = VALOR_PESO.find(([min]) => bytes >= min)?.[1] ?? 0
      const pCD = esCD(c) ? VALOR_CD : 0
      const puntaje = pTipos + pPeso + pCD

      if (!mejor || puntaje > mejor.puntaje) {
        mejor = { puntaje, tipos, id: c.id, release: c, images: caa.images, bytes }
        process.stderr.write(
          `  ${c.id} -> ${puntaje} (tipos ${pTipos} + peso ${pPeso} + cd ${pCD}) ${(bytes / 1e6).toFixed(1)} MB [${tipos.join(', ')}]\n`,
        )
      }
      const TOPE =
        VALOR.Front + VALOR.Back + VALOR.Medium + VALOR.Tray + VALOR_PESO[0][1] + VALOR_CD
      if (puntaje >= TOPE) break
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
      bytesTapa: mejor.bytes,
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
