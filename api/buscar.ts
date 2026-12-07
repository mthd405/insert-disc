/**
 * EL BUSCADOR DE DISCOS PARA SUGERIR. Doc 15, B.
 *
 *   GET /api/buscar?q=ok computer
 *   -> { resultados: [{ mbid, titulo, artista, anio, tapa, secundario }] }
 *
 * Busca release groups de tipo Album en MusicBrainz y se fija cuales tienen tapa en el
 * Cover Art Archive: las mismas fuentes que los 19 discos de la escena.
 *
 * Pasa por aca y no directo desde el navegador por tres cosas que pide MusicBrainz:
 *   1. un User-Agent propio que diga quien pregunta (un navegador no puede ponerlo);
 *   2. no mas de un pedido por segundo: cada instancia de la funcion hace cola;
 *   3. no repetir preguntas: cache en memoria de la instancia y, sobre todo, en la CDN
 *      de Vercel (s-maxage), que contesta la misma busqueda sin despertar la funcion.
 *
 * Que se parezca a my9albums (pedido de Santi, 2026-12-07): que encuentre aunque no se
 * escriba igual el artista o el disco, y que lo conocido salga primero. Con "meteora"
 * salian cinco discos de una banda llamada Meteora antes que el de Linkin Park, y
 * "ok computr", "pink floid" o "kase o" no traian nada. Ahora:
 *   - cada palabra se busca tambien con uno o dos errores (fuzzy de Lucene);
 *   - "kase o" prueba tambien "kase.o" (asi esta guardado Kase.O);
 *   - si con todas las palabras no aparece nada, se busca con cualquiera de ellas;
 *   - el orden lo decide `puntaje`: cuanto del titulo y del artista cubre lo escrito,
 *     y cuantas ediciones tiene el disco. MusicBrainz no sabe que disco es famoso,
 *     pero un disco famoso tiene decenas de ediciones (Meteora de Linkin Park, 34; el
 *     Meteora con sonidos de Mario 64, una).
 *
 * Sin dependencias: fetch y nada mas.
 */

const UA = 'NODISC/1.0 ( https://insert-disc.app )'
const MB = 'https://musicbrainz.org/ws/2'
const CAA = 'https://coverartarchive.org/release-group'

/* ---------------------------------------------- un pedido por segundo a MusicBrainz */
let proximoTurno = 0
async function turno() {
  const ahora = Date.now()
  const espera = Math.max(0, proximoTurno - ahora)
  proximoTurno = Math.max(ahora, proximoTurno) + 1100
  if (espera > 0) await new Promise((r) => setTimeout(r, espera))
}

/* ------------------------------------------------------------------ la cache */
const cache = new Map<string, { t: number; datos: Resultado[] }>()
const VIDA = 6 * 60 * 60 * 1000

export interface Resultado {
  mbid: string
  titulo: string
  artista: string
  anio: number | null
  tapa: string | null
  /** compilado, en vivo, etc.: van despues de los de estudio */
  secundario: boolean
}

interface ReleaseGroup {
  id: string
  title: string
  score?: number
  /** cuantas ediciones (releases) tiene: la medida de que tan conocido es */
  count?: number
  'first-release-date'?: string
  'secondary-types'?: string[]
  'artist-credit'?: { name: string; joinphrase?: string }[]
}

// lo que Lucene trata como sintaxis se escapa: el texto de la persona es texto
const escapar = (s: string) => s.replace(/([+\-&|!(){}[\]^"~*?:\\/])/g, '\\$1')

async function conTiempo(url: string, init: RequestInit, ms: number) {
  const c = new AbortController()
  const t = setTimeout(() => c.abort(), ms)
  try {
    return await fetch(url, { ...init, signal: c.signal })
  } finally {
    clearTimeout(t)
  }
}

/**
 * Si el release group tiene tapa: el CAA contesta 307 hacia la imagen, o 404.
 *
 * Con 1,2 s de tope: el archivo a veces tarda, y la lista entera esperaba al mas
 * lento. Si no contesta a tiempo es `null`, "no se sabe": la tapa se pide igual (si no
 * existe, el panel pone el cuadrado vacio) y el disco no pierde lugar por eso. Antes
 * los de tapa confirmada iban primero y punto, y un CAA lento mandaba al Meteora de
 * verdad abajo del de Mario 64.
 */
async function tieneTapa(mbid: string): Promise<boolean | null> {
  try {
    const r = await conTiempo(`${CAA}/${mbid}/front-250`, { method: 'HEAD', redirect: 'manual', headers: { 'User-Agent': UA } }, 1200)
    return r.status >= 300 && r.status < 400 ? true : r.ok
  } catch {
    return null
  }
}

/**
 * La pregunta a MusicBrainz. Cada palabra tiene que estar en el nombre del disco o en
 * el del artista ("ok computer" no trae cualquier disco con "computer"), tal cual o con
 * un error (dos si es larga: "metora", "computr", "floid"); la ultima tambien como
 * prefijo, para que sirva mientras se escribe ("radioh"). Las de una o dos letras no se
 * exigen (no tienen error posible y MusicBrainz guarda "Kase.O" como una sola palabra):
 * suman, y la anterior vale tambien pegada a ella con un punto. La frase entera suma.
 *
 * `flojo` no exige ninguna: es la ultima vuelta, cuando con todas aparecio poco o nada
 * (se escribio de mas: "linkin park meteora album").
 *
 * `deEstudio` deja afuera los compilados, los en vivo, los remixes, los demos y las
 * entrevistas. Hace falta porque MusicBrainz puntua igual a Kid A que a cuarenta
 * bootlegs de Radiohead, y con "radiohead" los discos de verdad ni entraban. Un boost
 * a "sin tipo secundario" no le hace efecto, asi que se pregunta primero por los de
 * estudio y, si son pocos (un disco en vivo, un compilado), otra vez sin filtro.
 */
const NO_ESTUDIO = ['compilation', 'live', 'remix', 'demo', 'interview', '"dj-mix"', '"mixtape/street"']
  .map((t) => `-secondarytype:${t}`)
  .join(' ')

function pregunta(q: string, deEstudio: boolean, flojo: boolean) {
  const palabras = q.split(' ').filter(Boolean).slice(0, 8)
  const todasCortas = palabras.every((p) => p.length <= 2)
  const partes = palabras.map((p, i) => {
    const w = escapar(p)
    const alt = [`releasegroup:${w}`, `artist:${w}`]
    const error = p.length >= 7 ? 2 : p.length >= 4 ? 1 : 0
    if (error) alt.push(`releasegroup:${w}~${error}`, `artist:${w}~${error}`)
    if (i === palabras.length - 1 && p.length >= 2) alt.push(`releasegroup:${w}*`, `artist:${w}*`)
    // la que sigue es cortita: "kase" tambien vale como "kase.o"
    const sigue = palabras[i + 1]
    if (sigue && sigue.length <= 2 && p.length > 2) {
      const junto = escapar(`${p}.${sigue}`)
      alt.push(`artist:${junto}^3`, `releasegroup:${junto}^3`)
    }
    const exigida = !flojo && (p.length > 2 || todasCortas)
    return `${exigida ? '+' : ''}(${alt.join(' ')})`
  })
  const frase = escapar(q).replace(/\\"/g, '')
  return `+primarytype:album ${partes.join(' ')} releasegroup:"${frase}"^3 artist:"${frase}"^3${deEstudio ? ` ${NO_ESTUDIO}` : ''}`
}

async function preguntar(url: string) {
  for (let intento = 0; ; intento++) {
    await turno()
    const r = await conTiempo(url, { headers: { 'User-Agent': UA, Accept: 'application/json' } }, 8000)
    // 503 es MusicBrainz ocupado o pidiendo que se espere: hasta tres veces mas, cada vez
    // esperando un poco mas que el turno
    if (r.status === 503 && intento < 3) {
      await new Promise((ok) => setTimeout(ok, 400 * (intento + 1)))
      continue
    }
    return r
  }
}

async function pedirGrupos(q: string, deEstudio: boolean, flojo = false) {
  const r = await preguntar(`${MB}/release-group?query=${encodeURIComponent(pregunta(q, deEstudio, flojo))}&limit=100&fmt=json`)
  if (!r.ok) throw new Error(`musicbrainz ${r.status}`)
  return ((await r.json()) as { 'release-groups'?: ReleaseGroup[] })['release-groups'] ?? []
}

/** cuanto tardo cada parte, para la cabecera Server-Timing (se ve en la pestaña Red) */
interface Tiempos {
  mb: number
  caa: number
}

/** cuantos se devuelven, y a cuantos se les pregunta por la tapa */
const DEVUELVE = 24

async function buscar(q: string, tiempos: Tiempos): Promise<Resultado[]> {
  let t0 = performance.now()
  let grupos = await pedirGrupos(q, true)
  // las vueltas de mas suman lo que traen; si MusicBrainz no contesta, alcanza con lo que ya hay
  const sumar = async (deEstudio: boolean, flojo: boolean) => {
    try {
      const mas = await pedirGrupos(q, deEstudio, flojo)
      grupos = [...grupos, ...mas.filter((g) => !grupos.some((x) => x.id === g.id))]
    } catch (e) {
      if (!grupos.length) throw e
    }
  }
  // casi nada con todas las palabras (se escribio de mas: "linkin park meteora album"):
  // con cualquiera y de cualquier tipo, que trae tambien a los que tienen todas.
  // Pocos pero no tan pocos: lo buscado es un en vivo o un compilado; se suman los demas.
  // Una sola vuelta de mas: cada una es un segundo de espera por MusicBrainz.
  if (grupos.length < 5) await sumar(false, true)
  else if (grupos.length < 10) await sumar(false, false)
  tiempos.mb = performance.now() - t0

  const consulta = palabrasDe(q)
  const ordenados = grupos
    .map((g, i) => {
      const r: Resultado = {
        mbid: g.id,
        titulo: g.title,
        artista: (g['artist-credit'] ?? []).map((a) => a.name + (a.joinphrase ?? '')).join('').trim(),
        anio: g['first-release-date'] ? Number(g['first-release-date'].slice(0, 4)) || null : null,
        tapa: `${CAA}/${g.id}/front-250`,
        secundario: (g['secondary-types'] ?? []).length > 0,
      }
      return { r, i, p: puntaje(consulta, r, g.count ?? 1) }
    })
    .sort((a, b) => b.p - a.p || a.i - b.i)
    .slice(0, DEVUELVE + 8)

  t0 = performance.now()
  const tapas = await Promise.all(ordenados.map((o) => tieneTapa(o.r.mbid)))
  tiempos.caa = performance.now() - t0
  // sin tapa seguro: baja (en el panel seria un cuadrado vacio) y no se le pide la imagen
  return ordenados
    .map((o, k) => ({ ...o, p: o.p - (tapas[k] === false ? 6 : 0), r: tapas[k] === false ? { ...o.r, tapa: null } : o.r }))
    .sort((a, b) => b.p - a.p || a.i - b.i)
    .slice(0, DEVUELVE)
    .map((o) => o.r)
}

/* --------------------------------------------------------------- el orden */

const normal = (s: string) =>
  s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()

// palabras que no cuentan para saber si el titulo quedo cubierto ("the dark side of the moon")
const VACIAS = new Set(['the', 'a', 'an', 'of', 'and', 'el', 'la', 'los', 'las', 'de', 'del', 'y', 'le', 'les', 'des', 'et', 'der', 'die', 'das', 'und'])

const palabrasDe = (s: string) => normal(s).split(' ').filter(Boolean)

/** distancia de edicion, cortando apenas pasa de `tope` */
function distancia(a: string, b: string, tope: number) {
  if (Math.abs(a.length - b.length) > tope) return tope + 1
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j)
  for (let i = 1; i <= a.length; i++) {
    const fila = [i]
    let menor = i
    for (let j = 1; j <= b.length; j++) {
      fila[j] = Math.min(prev[j] + 1, fila[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1))
      menor = Math.min(menor, fila[j])
    }
    if (menor > tope) return tope + 1
    prev = fila
  }
  return prev[b.length]
}

/** cuanto se parece una palabra escrita a una del disco: 1 igual, menos con errores */
function parecida(q: string, w: string, ultima: boolean) {
  if (q === w) return 1
  if (w.startsWith(q) && (ultima || q.length >= 3)) return 0.85
  const tope = q.length >= 7 ? 2 : q.length >= 4 ? 1 : 0
  if (tope) {
    const d = distancia(q, w, tope)
    if (d <= tope) return d === 1 ? 0.75 : 0.6
    // a medio escribir y con un error: "metor" -> "meteora"
    if (ultima && w.length > q.length && distancia(q, w.slice(0, q.length), 1) <= 1) return 0.6
  }
  return 0
}

/** que parte de `palabras` del disco quedo tocada por lo escrito (sin las vacias) */
function cubierto(palabras: string[], consulta: string[]) {
  const llenas = palabras.filter((w) => !VACIAS.has(w))
  const cuenta = llenas.length ? llenas : palabras
  if (!cuenta.length) return 0
  return cuenta.filter((w) => consulta.some((q, i) => parecida(q, w, i === consulta.length - 1) > 0)).length / cuenta.length
}

/**
 * El puntaje de un disco para lo escrito. Tres partes:
 *   - cuanto de lo escrito esta en el disco (cada palabra, con errores, vale menos);
 *   - cuanto del titulo y del artista cubre lo escrito: "meteora" cubre todo el titulo
 *     de Meteora y casi nada de "Linkin Park – Meteora Album but with SM64 Soundfont";
 *   - que tan conocido es: el logaritmo de las ediciones (1 -> 1, 34 -> 5, 400 -> 8,6).
 * Los compilados, en vivo y demas pierden 3.
 */
function puntaje(consulta: string[], d: Resultado, ediciones: number) {
  if (!consulta.length) return 0
  const t = palabrasDe(d.titulo)
  const a = palabrasDe(d.artista)
  const todas = [...t, ...a]
  // "kaseo" o "kase o" contra "Kase.O": tambien el artista y el titulo sin espacios
  const pegados = [t.join(''), a.join('')]
  const juntaConsulta = consulta.join('')
  let suma = 0
  consulta.forEach((q, i) => {
    const ultima = i === consulta.length - 1
    let mejor = 0
    for (const w of todas) mejor = Math.max(mejor, parecida(q, w, ultima))
    if (q.length <= 2 && pegados.some((p) => p.includes(juntaConsulta))) mejor = Math.max(mejor, 0.9)
    suma += mejor
  })
  const lleno = suma / consulta.length
  const ct = cubierto(t, consulta)
  const ca = cubierto(a, consulta)
  let p = lleno * 10
  p += ct === 1 ? 3 : ct * 2
  p += ca === 1 ? 2 : ca
  p += Math.log2(Math.max(1, ediciones) + 1)
  if (d.secundario) p -= 3
  return p
}

const json = (cuerpo: unknown, status = 200, cachear = false, timing = '') =>
  new Response(JSON.stringify(cuerpo), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': cachear ? 'public, s-maxage=86400, stale-while-revalidate=604800' : 'no-store',
      ...(timing ? { 'Server-Timing': timing } : {}),
    },
  })

export async function GET(req: Request) {
  const q = (new URL(req.url).searchParams.get('q') ?? '').replace(/\s+/g, ' ').trim().slice(0, 100)
  if (q.length < 2) return json({ resultados: [] }, 200, true)
  const clave = q.toLowerCase()
  const guardada = cache.get(clave)
  if (guardada && Date.now() - guardada.t < VIDA) return json({ resultados: guardada.datos }, 200, true)
  try {
    const tiempos: Tiempos = { mb: 0, caa: 0 }
    const datos = await buscar(q, tiempos)
    cache.set(clave, { t: Date.now(), datos })
    if (cache.size > 500) cache.delete(cache.keys().next().value as string)
    return json({ resultados: datos }, 200, true, `mb;dur=${tiempos.mb.toFixed(0)}, caa;dur=${tiempos.caa.toFixed(0)}`)
  } catch (e) {
    console.error('buscar', q, e)
    return json({ error: 'musicbrainz' }, 502)
  }
}
