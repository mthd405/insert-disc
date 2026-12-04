/**
 * Los discos de la escena.
 *
 * Todo esto es PLACEHOLDER hasta que lleguen los discos reales.
 * Para reemplazar uno:
 *   1. poner la tapa en  public/covers/<id>-front.jpg   (cuadrada, 1000x1000 o más)
 *   2. la contratapa en  public/covers/<id>-back.jpg    (opcional)
 *   3. el audio en       public/audio/<id>/<n>.mp3
 *   4. borrar `palette` — solo se usa para generar la tapa falsa
 *
 * `where` define de dónde se saca el disco. La colección ordenada vive en el
 * compartimento de la consola central, parada en fila; en la guantera quedan unos
 * pocos sueltos, tirados como en un auto de verdad.
 */

export type AlbumSource = 'console' | 'glovebox' | 'visor'

export interface Track {
  title: string
  /** duración en segundos, para la pantalla del stereo antes de que cargue el audio */
  duration: number
  src?: string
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
}

const t = (title: string, duration: number): Track => ({ title, duration })

export const ALBUMS: Album[] = [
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
  {
    id: 'g01',
    title: 'Sin Tapa',
    artist: 'Desconocido',
    year: 1996,
    where: 'glovebox',
    burned: true,
    palette: ['#2b2b2b', '#dcdcdc', '#8c8c8c'],
    wear: 0.95,
    tracks: [t('Pista 1', 217), t('Pista 2', 243), t('Pista 3', 196)],
  },
  {
    id: 'g02',
    title: 'Simples 92-95',
    artist: 'Varios',
    year: 1995,
    where: 'glovebox',
    palette: ['#391b12', '#f0e2d2', '#cf6b35'],
    wear: 0.8,
    tracks: [t('Lado A', 234), t('Lado B', 251), t('Bonus', 188)],
  },
  {
    id: 'g03',
    title: 'Mixtape — Sin nombre',
    artist: 'Grabado en casa',
    year: 2001,
    where: 'glovebox',
    burned: true,
    palette: ['#143d2a', '#101010', '#7fd69b'],
    wear: 1.0,
    tracks: [t('Pista 1', 265), t('Pista 2', 207), t('Pista 3', 232)],
  },
]

export const albumById = (id: string | null): Album | null =>
  id ? (ALBUMS.find((a) => a.id === id) ?? null) : null

export const albumsIn = (where: AlbumSource): Album[] => ALBUMS.filter((a) => a.where === where)
