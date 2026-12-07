/**
 * EL BUSCADOR DE DISCOS PARA SUGERIR. Doc 15, B.
 *
 *   GET /api/buscar?q=ok computer
 *   -> { resultados: [{ mbid, titulo, artista, anio, tapa, secundario }] }
 *
 * Busca release groups de tipo Album en MusicBrainz y se fija cuales tienen tapa en el
 * Cover Art Archive: las mismas fuentes que los 19 discos de la escena. Los que tienen
 * tapa van primero.
 *
 * Pasa por aca y no directo desde el navegador por tres cosas que pide MusicBrainz:
 *   1. un User-Agent propio que diga quien pregunta (un navegador no puede ponerlo);
 *   2. no mas de un pedido por segundo: cada instancia de la funcion hace cola;
 *   3. no repetir preguntas: cache en memoria de la instancia y, sobre todo, en la CDN
 *      de Vercel (s-maxage), que contesta la misma busqueda sin despertar la funcion.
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
 * Con 1,2 s de tope y no 3: el archivo a veces tarda, y la lista entera esperaba al
 * mas lento. Si no contesta a tiempo es `null`, "no se sabe": la tapa se pide igual
 * (si no existe, el panel pone el cuadrado vacio) y el disco va despues de los que
 * seguro tienen.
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
 * el del artista ("ok computer" no trae cualquier disco con "computer"), la ultima
 * tambien como prefijo para que sirva mientras se escribe ("radioh"), y la frase
 * entera suma puntos: "ok computer" pone primero a OK Computer.
 *
 * `deEstudio` deja afuera los compilados, los en vivo, los remixes, los demos y las
 * entrevistas. Hace falta porque MusicBrainz puntua igual a Kid A que a cuarenta
 * bootlegs de Radiohead, y con "radiohead" los discos de verdad quedaban abajo de
 * todo o ni entraban en los 25. Un boost a "sin tipo secundario" no le hace efecto,
 * asi que se pregunta primero por los de estudio y, si son pocos (un disco en vivo,
 * un compilado), otra vez sin filtro.
 */
const NO_ESTUDIO = ['compilation', 'live', 'remix', 'demo', 'interview', '"dj-mix"', '"mixtape/street"']
  .map((t) => `-secondarytype:${t}`)
  .join(' ')

function pregunta(q: string, deEstudio: boolean) {
  const palabras = q.split(' ').filter(Boolean).slice(0, 8)
  const partes = palabras.map((p, i) => {
    const w = escapar(p)
    const prefijo = i === palabras.length - 1 && p.length >= 3 ? ` releasegroup:${w}* artist:${w}*` : ''
    return `+(releasegroup:${w} artist:${w}${prefijo})`
  })
  const frase = escapar(q).replace(/\\"/g, '')
  return `+primarytype:album ${partes.join(' ')} releasegroup:"${frase}"^3 artist:"${frase}"^4${deEstudio ? ` ${NO_ESTUDIO}` : ''}`
}

async function preguntar(url: string) {
  for (let intento = 0; ; intento++) {
    await turno()
    const r = await conTiempo(url, { headers: { 'User-Agent': UA, Accept: 'application/json' } }, 8000)
    // 503 es MusicBrainz ocupado o pidiendo que se espere: hasta dos veces mas, de a un turno
    if (r.status === 503 && intento < 2) continue
    return r
  }
}

async function pedirGrupos(q: string, deEstudio: boolean, limite: number) {
  const r = await preguntar(`${MB}/release-group?query=${encodeURIComponent(pregunta(q, deEstudio))}&limit=${limite}&fmt=json`)
  if (!r.ok) throw new Error(`musicbrainz ${r.status}`)
  return ((await r.json()) as { 'release-groups'?: ReleaseGroup[] })['release-groups'] ?? []
}

/** cuanto tardo cada parte, para la cabecera Server-Timing (se ve en la pestaña Red) */
interface Tiempos {
  mb: number
  caa: number
}

async function buscar(q: string, tiempos: Tiempos): Promise<Resultado[]> {
  let t0 = performance.now()
  const grupos1 = await pedirGrupos(q, true, 20)
  // pocos de estudio: lo buscado es un en vivo o un compilado; se suman los demas
  const grupos = grupos1.length >= 5 ? grupos1 : [...grupos1, ...(await pedirGrupos(q, false, 20)).filter((g) => !grupos1.some((x) => x.id === g.id))]
  tiempos.mb = performance.now() - t0
  t0 = performance.now()
  const tapas = await Promise.all(grupos.map((g) => tieneTapa(g.id)))
  tiempos.caa = performance.now() - t0
  const res: Resultado[] = grupos.map((g, i) => ({
    mbid: g.id,
    titulo: g.title,
    artista: (g['artist-credit'] ?? []).map((a) => a.name + (a.joinphrase ?? '')).join('').trim(),
    anio: g['first-release-date'] ? Number(g['first-release-date'].slice(0, 4)) || null : null,
    tapa: tapas[i] !== false ? `${CAA}/${g.id}/front-250` : null,
    secundario: (g['secondary-types'] ?? []).length > 0,
  }))
  // primero con tapa; despues lo que mas se parece a lo que se escribio; despues el orden
  // de MusicBrainz
  // con tapa segura, con tapa que no se llego a confirmar, sin tapa
  const conTapa = (i: number) => (tapas[i] === true ? 0 : tapas[i] === null ? 1 : 2)
  return res
    .map((x, i) => ({ x, i, p: parecido(q, x), t: conTapa(i) }))
    .sort((a, b) => a.t - b.t || b.p - a.p || a.i - b.i)
    .map((o) => o.x)
}

const normal = (s: string) =>
  s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()

/**
 * Cuanto se parece un disco a lo buscado. MusicBrainz puntua alto un titulo corto que
 * contiene la palabra ("Homage to Radiohead"), asi que "radiohead" traeria homenajes
 * antes que Kid A: aca el artista o el titulo exactos, o "artista titulo", ganan; los
 * compilados, en vivo y demas pierden un poco.
 */
function parecido(q: string, d: Resultado) {
  const b = normal(q)
  const t = normal(d.titulo)
  const a = normal(d.artista)
  let p = 0
  if (b === `${a} ${t}` || b === `${t} ${a}`) p += 5
  if (b === a || b === t) p += 4
  else if (a.startsWith(b) || t.startsWith(b)) p += 1
  if (d.secundario) p -= 2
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
