/**
 * ROTAR EL BATCH DE DISCOS. Doc 15, D.
 *
 *     node scripts/discos-rotar.mjs <lista> [--prueba] [--archivar]
 *
 * Santi mira el ranking de sugerencias (Supabase > Table Editor > ranking), elige a
 * mano los proximos diecinueve y los pone en un archivo. Este script hace con esa
 * lista lo mismo de siempre (docs/06-discos-y-musica.md), en el mismo orden:
 *
 *   1. discos-buscar.mjs    la edicion con el escaneo mas completo de cada disco
 *   2. discos-bajar.mjs     sus escaneos, crudos
 *   3. discos-preparar.py   cada imagen recortada para su lugar en la caja
 *   4. discos-youtube.mjs   la playlist oficial del album y sus temas
 *   5. discos-armar.mjs     public/albums/albums.json, que es lo que lee la escena
 *
 * Los pasos ya estaban; lo nuevo es de donde sale la lista. Antes era una tabla
 * escrita a mano en discos-buscar.mjs (que queda como el batch 1); ahora es
 * `scripts/discos-lista.json`, que escribe este script y que, si existe, manda.
 *
 * ---------------------------------------------------------------------------
 * LA LISTA
 *
 * Cualquiera de estas tres, un disco por linea o por entrada:
 *
 *   - El ranking exportado como CSV desde Supabase (Table Editor > ranking > Export),
 *     con las filas que no van borradas. Trae el mbid del release group, asi que no
 *     hay que adivinar nada.
 *   - Un JSON: [{ "title": "...", "artist": "...", "year": 1990, "rg": "<mbid>" }, ...]
 *     (rg y year opcionales; tambien acepta las columnas del ranking: titulo,
 *     artista, anio, mbid).
 *   - Texto: "Artista - Titulo" por linea (o con raya, "Artista — Titulo"). Las
 *     lineas que empiezan con # no cuentan.
 *
 * Un disco con mbid se busca por su release group: sus ediciones son exactamente las
 * de ese disco. Uno sin mbid se busca por titulo y artista, como el batch 1, y si el
 * titulo de la tapa no es el de MusicBrainz o el de YouTube se le agregan a mano en
 * discos-lista.json los mismos `busca`, `buscaYT` y `tituloYT` que tiene el batch 1.
 *
 * ---------------------------------------------------------------------------
 * LO QUE QUEDA AFUERA
 *
 * Como pide docs/06: un disco que no tiene graficas en el Cover Art Archive, o no
 * tiene el album en un canal oficial de YouTube que se pueda embeber, no se reemplaza
 * con otra fuente ni se le inventa el arte. Queda afuera, discos-armar.mjs lo lista
 * al final como DISCOS PENDIENTES, y va a docs/LOG.md con el motivo. No se usa la
 * YouTube Data API ni ninguna clave: los ids salen de las paginas de YouTube.
 *
 * Que cada tema se pueda insertar (errores 101 y 150) se ve recien en el reproductor
 * de verdad: el de la escena salta solo al siguiente tema si uno falla, pero conviene
 * probar cada disco una vez en el navegador antes de publicar.
 *
 * ---------------------------------------------------------------------------
 * LAS OPCIONES
 *
 *   --prueba    lee la lista, la resuelve contra MusicBrainz y muestra como quedaria,
 *               sin escribir nada ni bajar nada.
 *   --archivar  mueve las carpetas de public/albums de los discos que salen del
 *               batch a albums-anteriores/ (fuera de public: no se publican, y
 *               volver a un disco es moverla de vuelta).
 */
import fs from 'node:fs'
import path from 'node:path'
import process from 'node:process'
import { spawnSync } from 'node:child_process'

const AQUI = path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1'))
const RAIZ = path.resolve(AQUI, '..')
const LISTA = path.join(AQUI, 'discos-lista.json')
const ALBUMS = path.join(RAIZ, 'public', 'albums')
const ANTERIORES = path.join(RAIZ, 'albums-anteriores')
const UA = 'noche-de-lluvia-1994/1.0 ( proyecto personal sin fines comerciales )'
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
/** los lugares de la consola: queda llena, sin discos ficticios (docs/06) */
const LUGARES = 19

const dormir = (ms) => new Promise((r) => setTimeout(r, ms))

/** "Canción Animal" -> "cancion-animal", como los slugs del batch 1 */
export function slug(s) {
  return s
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/&/g, ' y ')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60)
}

/* ------------------------------------------------------------- leer la lista */

/** un CSV simple con comillas, como el que exporta Supabase */
function csv(texto) {
  const filas = []
  let fila = [], campo = '', comillas = false
  for (let i = 0; i < texto.length; i++) {
    const c = texto[i]
    if (comillas) {
      if (c === '"' && texto[i + 1] === '"') (campo += '"'), i++
      else if (c === '"') comillas = false
      else campo += c
    } else if (c === '"') comillas = true
    else if (c === ',') fila.push(campo), (campo = '')
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && texto[i + 1] === '\n') i++
      fila.push(campo), filas.push(fila), (fila = []), (campo = '')
    } else campo += c
  }
  if (campo || fila.length) fila.push(campo), filas.push(fila)
  const [cabeza, ...resto] = filas.filter((f) => f.some((x) => x.trim()))
  return resto.map((f) => Object.fromEntries(cabeza.map((k, i) => [k.trim(), f[i]])))
}

/** cualquier forma de entrada -> [{ title, artist, year, rg }] */
export function leerLista(texto, nombre = '') {
  const t = texto.replace(/^﻿/, '').trim()
  let crudos
  if (t.startsWith('[')) crudos = JSON.parse(t)
  else if (/\.csv$/i.test(nombre) || /^[^\n]*\b(titulo|title)\b[^\n]*,/i.test(t)) crudos = csv(t)
  else
    crudos = t
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter((l) => l && !l.startsWith('#'))
      .map((l) => {
        const m = /^(.+?)\s+[-–—]\s+(.+?)(?:\s+\((\d{4})\))?$/.exec(l)
        if (!m) throw new Error(`no entiendo la linea "${l}": va "Artista - Titulo"`)
        return { artist: m[1], title: m[2], year: m[3] }
      })
  return crudos.map((x) => {
    const rg = x.rg ?? x.mbid ?? ''
    return {
      title: (x.title ?? x.titulo ?? '').trim(),
      artist: (x.artist ?? x.artista ?? '').trim(),
      year: Number(x.year ?? x.anio) || null,
      rg: UUID.test(rg) ? rg.toLowerCase() : null,
    }
  })
}

/* -------------------------------------------- resolver contra MusicBrainz */

let ultimo = 0
async function mb(url) {
  for (let intento = 0; intento < 6; intento++) {
    const espera = ultimo + 1100 * (1 + intento * 2) - Date.now()
    if (espera > 0) await dormir(espera)
    ultimo = Date.now()
    const r = await fetch(url, { headers: { 'User-Agent': UA, Accept: 'application/json' } })
    if (r.status === 503 || r.status === 429) continue
    if (r.status === 404) return null
    if (!r.ok) throw new Error(`MusicBrainz ${r.status}`)
    return r.json()
  }
  throw new Error('MusicBrainz ocupado; probar de nuevo en un rato')
}

/**
 * Con mbid, el titulo, el artista y el año salen de MusicBrainz (son los nombres con
 * los que estan cargadas las ediciones). Sin mbid se busca el release group de tipo
 * Album que mejor coincide, solo para avisar si no hay ninguno.
 */
async function resolver(d) {
  if (d.rg) {
    const g = await mb(`https://musicbrainz.org/ws/2/release-group/${d.rg}?inc=artist-credits&fmt=json`)
    if (!g) return { ...d, aviso: 'ese mbid no es un release group de MusicBrainz' }
    return {
      ...d,
      title: g.title,
      artist: (g['artist-credit'] ?? []).map((a) => a.name + (a.joinphrase ?? '')).join('').trim(),
      year: Number(g['first-release-date']?.slice(0, 4)) || d.year,
    }
  }
  const q = `releasegroup:"${d.title.replace(/"/g, '')}" AND artist:"${d.artist.replace(/"/g, '')}" AND primarytype:album`
  const j = await mb(`https://musicbrainz.org/ws/2/release-group?query=${encodeURIComponent(q)}&limit=1&fmt=json`)
  const g = j?.['release-groups']?.[0]
  if (!g || g.score < 90) return { ...d, aviso: 'MusicBrainz no lo encuentra con ese titulo y ese artista' }
  return { ...d, rg: g.id, year: d.year ?? (Number(g['first-release-date']?.slice(0, 4)) || null) }
}

/* ------------------------------------------------------------------ correr */

function paso(nombre, comando, args) {
  console.log(`\n=== ${nombre}: ${comando} ${args.join(' ')}`)
  const r = spawnSync(comando, args, { cwd: RAIZ, stdio: 'inherit', shell: process.platform === 'win32' })
  if (r.status !== 0) throw new Error(`${nombre} termino con ${r.status}; se puede volver a correr, todo queda en cache`)
}

async function main() {
  const args = process.argv.slice(2)
  const archivo = args.find((a) => !a.startsWith('--'))
  const prueba = args.includes('--prueba')
  const archivar = args.includes('--archivar')
  if (!archivo) {
    console.log('uso: node scripts/discos-rotar.mjs <lista.csv|lista.json|lista.txt> [--prueba] [--archivar]')
    process.exit(1)
  }

  const lista = leerLista(fs.readFileSync(archivo, 'utf8'), archivo)
  if (!lista.length) throw new Error('la lista esta vacia')
  if (lista.length > LUGARES) throw new Error(`son ${lista.length}: la consola tiene lugar para ${LUGARES}`)
  if (lista.length < LUGARES) console.log(`ojo: son ${lista.length}, la consola tiene ${LUGARES} lugares y quedarian vacios`)

  const discos = []
  for (const d of lista) {
    // si MusicBrainz no contesta, el disco sigue igual: discos-buscar lo busca despues
    // por titulo y artista, con sus propios reintentos
    const r = await resolver(d).catch((e) => ({ ...d, aviso: e.message }))
    const s = slug(r.title)
    if (discos.some((x) => x.slug === s)) throw new Error(`dos discos darian el mismo slug "${s}"`)
    discos.push({ slug: s, title: r.title, artist: r.artist, year: r.year, ...(r.rg ? { rg: r.rg } : {}) })
    console.log(`${r.aviso ? '!!' : 'ok'} ${s.padEnd(32)} ${r.artist} — ${r.title}${r.year ? ` (${r.year})` : ''}${r.aviso ? `  <- ${r.aviso}` : ''}`)
  }

  if (prueba) {
    console.log('\n--prueba: no se escribio ni se bajo nada')
    return
  }

  fs.writeFileSync(LISTA, JSON.stringify(discos, null, 2) + '\n')
  console.log(`\nescrito ${path.relative(RAIZ, LISTA)}`)

  const slugs = discos.map((d) => d.slug)
  paso('1. ediciones', 'node', ['scripts/discos-buscar.mjs', ...slugs])
  paso('2. escaneos', 'node', ['scripts/discos-bajar.mjs', ...slugs])
  paso('3. preparar', 'python', ['scripts/discos-preparar.py', ...slugs])
  paso('4. youtube', 'node', ['scripts/discos-youtube.mjs', ...slugs])
  paso('5. albums.json', 'node', ['scripts/discos-armar.mjs'])

  if (archivar) {
    const salen = fs
      .readdirSync(ALBUMS, { withFileTypes: true })
      .filter((e) => e.isDirectory() && !slugs.includes(e.name))
      .map((e) => e.name)
    fs.mkdirSync(ANTERIORES, { recursive: true })
    for (const s of salen) fs.renameSync(path.join(ALBUMS, s), path.join(ANTERIORES, s))
    if (salen.length) console.log(`\narchivados en albums-anteriores/: ${salen.join(', ')}`)
  }

  console.log(`
Listo. Falta, a mano:
  - los DISCOS PENDIENTES de arriba (si hay) van a docs/LOG.md con su motivo;
  - probar cada disco en el navegador (que los temas se puedan insertar);
  - en los creditos, la mencion a quien sugirio cada disco, si se quiere
    (usuarios_x en el ranking).`)
}

const esElPrograma =
  process.argv[1] &&
  path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1'))

if (esElPrograma) {
  main().catch((e) => {
    console.error('\n' + e.message)
    process.exit(1)
  })
}
