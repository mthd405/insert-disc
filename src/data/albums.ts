/**
 * Los discos de la escena.
 *
 * Hay dos juegos y conviven a proposito:
 *
 *   LOS DE VERDAD, que se leen de `public/albums/albums.json` al arrancar. Cada uno
 *   trae su arte escaneado del Cover Art Archive y sus temas, que suenan por el
 *   reproductor embebido oficial de YouTube. Ver `docs/06-discos-y-musica.md` y las
 *   herramientas de `scripts/discos-*`.
 *
 *   LOS INVENTADOS, que son los que estuvieron todo este tiempo. Quedan como red: si
 *   el archivo no esta, o no se puede leer, o esta vacio, la escena arranca igual con
 *   ellos. Nunca hay una fila vacia.
 *
 * AGREGAR UN DISCO NO TOCA CODIGO. Se corre el pipeline de `scripts/` con su entrada
 * nueva, y aparece. Eso es lo que pide el documento y es la unica forma de que la
 * coleccion siga creciendo sin que cada disco sea una tarea de programacion.
 *
 * Los 19 discos viven en el compartimento de la consola central, parados en fila.
 * Son 19 y no un número redondo porque es lo que entra: el hueco mide 198 mm y cada
 * caja tiene 10 mm de lomo.
 */

export type AlbumSource = 'console' | 'glovebox' | 'visor'

export interface Track {
  title: string
  /** duración en segundos, para la pantalla del stereo antes de que cargue el audio */
  duration: number
  src?: string
  /** el video de YouTube que suena para este tema, si el disco es de verdad */
  videoId?: string
}

/** las imagenes escaneadas de la edicion, ya recortadas para su lugar en la caja */
export interface ArteAlbum {
  front?: string
  back?: string
  /** la franja del lomo, cuando la edicion la trae escaneada */
  spine?: string
  disc?: string
  tray?: string
}

export interface Album {
  id: string
  title: string
  artist: string
  year: number
  where: AlbumSource
  /** CD-R grabado en casa, escrito con fibrón, en vez de disco original */
  burned?: boolean
  /** colores para generar la tapa procedural: [fondo, tinta, acento] */
  palette: [string, string, string]
  /** cuánto gastó el lomo de papel, 0 a 1 */
  wear: number
  tracks: Track[]

  // --- lo que solo tienen los discos de verdad ---
  /** el nombre de carpeta en public/albums */
  slug?: string
  /** el sello de la edicion que se uso */
  label?: string | null
  /** la edicion en MusicBrainz de donde salio el arte */
  mbid?: string
  arte?: ArteAlbum
  artSource?: string
  youtube?: { playlistId: string; channel: string | null }
}

const t = (title: string, duration: number): Track => ({ title, duration })

const FICTICIOS: Album[] = [
  {
    id: 'a01',
    title: 'Luz de Sodio',
    artist: 'Los Pasajeros',
    year: 1995,
    where: 'console',
    palette: ['#1b2440', '#e8e2d0', '#d94f2b'],
    wear: 0.7,
    tracks: [t('Avenida', 243), t('Noche cerrada', 198), t('Garúa', 276), t('Último tren', 221)],
  },
  {
    id: 'a02',
    title: 'Km 0',
    artist: 'Vera Mandel',
    year: 1997,
    where: 'console',
    palette: ['#3a1c1c', '#f2ead9', '#e0a63c'],
    wear: 0.4,
    tracks: [t('Km 0', 205), t('Costanera', 254), t('Lo que quedó', 187), t('Rotonda', 299)],
  },
  {
    id: 'a03',
    title: 'Interiores',
    artist: 'Delta',
    year: 1999,
    where: 'console',
    palette: ['#10231f', '#dfe8e2', '#4fb3a0'],
    wear: 0.55,
    tracks: [t('Patio', 231), t('Cables', 176), t('Interiores', 312), t('Tapera', 208)],
  },
  {
    id: 'a04',
    title: 'Mixtape — Invierno',
    artist: 'Grabado en casa',
    year: 2001,
    where: 'console',
    burned: true,
    palette: ['#c8651f', '#1a1a1a', '#f0b429'],
    wear: 0.9,
    tracks: [t('Lado A 1', 214), t('Lado A 2', 243), t('Lado A 3', 189), t('Lado A 4', 267)],
  },
  {
    id: 'a05',
    title: 'Señal de Ajuste',
    artist: 'Canal Nueve',
    year: 1996,
    where: 'console',
    palette: ['#241433', '#efe6f5', '#a05fd1'],
    wear: 0.35,
    tracks: [t('Barras', 198), t('Estática', 244), t('Cierre', 285), t('Himno', 176)],
  },
  {
    id: 'a06',
    title: 'Baldosa Floja',
    artist: 'El Once',
    year: 2000,
    where: 'console',
    palette: ['#2b2b24', '#e9e4d2', '#b8452f'],
    wear: 0.62,
    tracks: [t('Vereda', 223), t('Baldosa floja', 241), t('Zanjón', 196), t('Boedo', 288)],
  },
  {
    id: 'a07',
    title: 'Aire Acondicionado',
    artist: 'Marisa Fuentes',
    year: 2003,
    where: 'console',
    palette: ['#0f2130', '#e4f0f7', '#56a8d8'],
    wear: 0.28,
    tracks: [t('Verano del 98', 261), t('Pileta', 207), t('Ventilador', 234), t('Siesta', 299)],
  },
  {
    id: 'a08',
    title: 'Mixtape — Para el auto',
    artist: 'Grabado en casa',
    year: 2004,
    where: 'console',
    burned: true,
    palette: ['#1f6b4a', '#141414', '#9fd66b'],
    wear: 0.85,
    tracks: [t('Pista 1', 232), t('Pista 2', 198), t('Pista 3', 276), t('Pista 4', 215)],
  },
  {
    id: 'a09',
    title: 'Paredón',
    artist: 'Los Pasajeros',
    year: 1999,
    where: 'console',
    palette: ['#2a2118', '#efe6cf', '#c2452f'],
    wear: 0.52,
    tracks: [t('Paredón', 228), t('Ruido blanco', 193), t('La vuelta', 265), t('Cal', 241)],
  },
  {
    id: 'a10',
    title: 'Interiores',
    artist: 'Delta',
    year: 1996,
    where: 'console',
    palette: ['#10232b', '#dfe8ea', '#5fb0bf'],
    wear: 0.33,
    tracks: [t('Patio', 247), t('Interiores', 212), t('Cocina', 188), t('Pasillo', 274)],
  },
  {
    id: 'a11',
    title: 'Zona Sur',
    artist: 'Cuarteto Mal',
    year: 1994,
    where: 'console',
    palette: ['#3b1230', '#f0e3ee', '#e05b9a'],
    wear: 0.66,
    tracks: [t('Zona sur', 219), t('Lanús', 256), t('Puente', 203), t('De vuelta', 288)],
  },
  {
    id: 'a12',
    title: 'Agua Pesada',
    artist: 'Vera Mandel',
    year: 2001,
    where: 'console',
    palette: ['#12202a', '#e6edf2', '#7fa6d8'],
    wear: 0.21,
    tracks: [t('Agua pesada', 294), t('Dique', 231), t('Sin señal', 177), t('Marea', 262)],
  },
  {
    id: 'a13',
    title: 'Ruta 2',
    artist: 'Los Pasajeros',
    year: 2002,
    where: 'console',
    palette: ['#241a0f', '#f4ead6', '#e8a33d'],
    wear: 0.44,
    tracks: [t('Peaje', 205), t('Ruta 2', 283), t('Médanos', 239), t('Llegando', 198)],
  },
  {
    id: 'a14',
    title: 'Mixtape — Lluvia',
    artist: 'Grabado en casa',
    year: 2003,
    where: 'console',
    burned: true,
    palette: ['#1a3d52', '#121212', '#6fc4e8'],
    wear: 0.9,
    tracks: [t('Pista 1', 244), t('Pista 2', 211), t('Pista 3', 267), t('Pista 4', 189)],
  },
  {
    id: 'a15',
    title: 'Temporada',
    artist: 'Rita Ocampo',
    year: 1998,
    where: 'console',
    palette: ['#2c1b2e', '#ece0ef', '#b47fd8'],
    wear: 0.37,
    tracks: [t('Temporada', 232), t('Hotel', 258), t('Enero', 196), t('Se va', 279)],
  },
  {
    id: 'a16',
    title: 'Fábrica',
    artist: 'Delta',
    year: 2000,
    where: 'console',
    palette: ['#1d1d1f', '#e4e4e6', '#9aa0a6'],
    wear: 0.59,
    tracks: [t('Turno noche', 271), t('Fábrica', 225), t('Sirena', 184), t('Salida', 248)],
  },
  {
    id: 'a17',
    title: 'Primera Junta',
    artist: 'Cuarteto Mal',
    year: 1997,
    where: 'console',
    palette: ['#33230f', '#f2e8d4', '#d98b2b'],
    wear: 0.71,
    tracks: [t('Primera Junta', 214), t('Subte A', 243), t('Caballito', 199), t('Tarde', 266)],
  },
  {
    id: 'a18',
    title: 'Tormenta Eléctrica',
    artist: 'Rita Ocampo',
    year: 2004,
    where: 'console',
    palette: ['#0f1a2e', '#e8ecf5', '#6d8df0'],
    wear: 0.18,
    tracks: [t('Relámpago', 238), t('Tormenta', 287), t('Después', 205), t('Seco', 221)],
  },
  {
    id: 'a19',
    title: 'Último Verano',
    artist: 'Los Pasajeros',
    year: 2005,
    where: 'console',
    palette: ['#2e2414', '#f5edd9', '#e6c04a'],
    wear: 0.26,
    tracks: [t('Último verano', 256), t('Balneario', 212), t('Fogón', 243), t('Marzo', 198)],
  },
]

/*
  ===========================================================================
  `ALBUMS` ES UN `let` Y ESO ES A PROPOSITO
  ===========================================================================

  Los discos de verdad llegan por red, y la escena entera —la fila del apoyabrazos,
  el display de la radio, los creditos— ya los pide como un arreglo sincronico. Las
  dos formas de resolver eso eran meter el arreglo en un contexto de React y tocar los
  quince lugares que lo usan, o reemplazar el arreglo antes de que se dibuje nada.

  La segunda es mejor acá por un motivo que no es la pereza: `cargarAlbumsReales` corre
  en `main.tsx` ANTES del primer render, asi que no existe un momento en que algo haya
  leido la lista vieja. Un contexto de React daria exactamente el mismo resultado con
  mas piezas, y ademas haria que un dato que no cambia nunca durante la sesion parezca
  que cambia.

  Los modulos de ES exportan enlaces vivos, no copias: quien hace `import { ALBUMS }`
  ve el arreglo nuevo. Lo unico que hay que cuidar es no leerlo en el cuerpo de un
  modulo, porque eso si corre antes. Pasaba en `Precalentar.tsx` y esta arreglado ahi.
*/
export let ALBUMS: Album[] = FICTICIOS

/** ¿la fila es de discos de verdad? Lo miran los creditos y la tarjeta del reproductor. */
export let HAY_DISCOS_REALES = false

interface AlbumJSON {
  slug: string
  title: string
  artist: string
  year: number
  label: string | null
  mbid: string
  art: Record<string, string>
  palette: [string, string, string] | null
  artSource: string
  youtube: { playlistId: string; channel: string | null }
  tracks: { n: number; title: string; videoId: string; duration: string; seconds: number }[]
}

const PALETA_NEUTRA: [string, string, string] = ['#17171c', '#e8e4dc', '#9aa0a8']

/**
 * Lee los discos de verdad. Se llama una vez, antes del primer render.
 *
 * Si algo falla —no hay archivo, no hay red, el JSON esta roto, la lista vino
 * vacia— devuelve false y la escena sigue con los inventados. Es a proposito que no
 * tire: que un proyecto no abra porque no pudo leer un archivo de datos opcional es
 * peor que mostrar discos de mentira.
 */
export async function cargarAlbumsReales(): Promise<boolean> {
  try {
    const r = await fetch('/albums/albums.json', { cache: 'no-cache' })
    if (!r.ok) return false
    const crudo = (await r.json()) as AlbumJSON[]
    if (!Array.isArray(crudo) || crudo.length === 0) return false

    ALBUMS = crudo.map((a) => ({
      id: a.slug,
      slug: a.slug,
      title: a.title,
      artist: a.artist,
      year: a.year,
      label: a.label,
      mbid: a.mbid,
      where: 'console' as const,
      palette: a.palette ?? PALETA_NEUTRA,
      /*
        El desgaste del lomo sale del slug y no de un sorteo: tiene que ser el MISMO
        en cada carga, porque si no el mismo disco se ve distinto cada vez que entras
        y la coleccion deja de sentirse tuya. Es la cuenta mas barata que da un numero
        estable a partir de un texto.
      */
      wear: ((a.slug.split('').reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7) % 70) / 100),
      arte: {
        front: a.art.front && `/albums/${a.slug}/${a.art.front}`,
        back: a.art.back && `/albums/${a.slug}/${a.art.back}`,
        spine: a.art.spine && `/albums/${a.slug}/${a.art.spine}`,
        disc: a.art.disc && `/albums/${a.slug}/${a.art.disc}`,
        tray: a.art.tray && `/albums/${a.slug}/${a.art.tray}`,
      },
      artSource: a.artSource,
      youtube: a.youtube,
      tracks: a.tracks.map((t) => ({
        title: t.title,
        duration: t.seconds,
        videoId: t.videoId,
      })),
    }))
    HAY_DISCOS_REALES = true
    /*
      La lista viva a mano desde la consola, solo en desarrollo.

      Hace falta por la misma razon que `__marcarSenalado` en scene/HoverMask.tsx:
      un `import('/src/data/albums.ts')` desde la consola NO devuelve el modulo que
      esta usando la aplicacion en cuanto hubo una recarga en caliente —Vite sirve el
      modulo con otra URL y conviven dos copias, cada una con SU arreglo—. Uno
      pregunta por los discos a una copia que nunca cargo nada y le contesta que no
      hay discos de verdad. Desde afuera se ve igual que si la carga hubiera fallado.
    */
    if (import.meta.env.DEV && typeof window !== 'undefined') {
      ;(window as unknown as Record<string, unknown>).__albums = ALBUMS
    }
    return true
  } catch {
    return false
  }
}

export const albumById = (id: string | null): Album | null =>
  id ? (ALBUMS.find((a) => a.id === id) ?? null) : null

export const albumsIn = (where: AlbumSource): Album[] => ALBUMS.filter((a) => a.where === where)
