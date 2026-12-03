/**
 * Los 8 discos de la escena.
 *
 * Todo esto es PLACEHOLDER hasta que lleguen los discos reales.
 * Para reemplazar uno:
 *   1. poner la tapa en  public/covers/<id>-front.jpg   (cuadrada, 1000x1000 o más)
 *   2. la contratapa en  public/covers/<id>-back.jpg    (opcional)
 *   3. el audio en       public/audio/<id>/<n>.mp3
 *   4. borrar `palette` — solo se usa para generar la tapa falsa
 *
 * `where` define de dónde se saca el disco: la guantera o el porta-CD de tela de la visera.
 */

export type AlbumSource = 'glovebox' | 'visor'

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
    where: 'glovebox',
    palette: ['#1b2440', '#e8e2d0', '#d94f2b'],
    wear: 0.7,
    tracks: [t('Avenida', 243), t('Noche cerrada', 198), t('Garúa', 276), t('Último tren', 221)],
  },
  {
    id: 'a02',
    title: 'Km 0',
    artist: 'Vera Mandel',
    year: 1997,
    where: 'glovebox',
    palette: ['#3a1c1c', '#f2ead9', '#e0a63c'],
    wear: 0.4,
    tracks: [t('Km 0', 205), t('Costanera', 254), t('Lo que quedó', 187), t('Rotonda', 299)],
  },
  {
    id: 'a03',
    title: 'Interiores',
    artist: 'Delta',
    year: 1999,
    where: 'glovebox',
    palette: ['#10231f', '#dfe8e2', '#4fb3a0'],
    wear: 0.55,
    tracks: [t('Patio', 231), t('Cables', 176), t('Interiores', 312), t('Tapera', 208)],
  },
  {
    id: 'a04',
    title: 'Mixtape — Invierno',
    artist: 'Grabado en casa',
    year: 2001,
    where: 'glovebox',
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
    where: 'visor',
    palette: ['#241433', '#efe6f5', '#a05fd1'],
    wear: 0.35,
    tracks: [t('Barras', 198), t('Estática', 244), t('Cierre', 285), t('Himno', 176)],
  },
  {
    id: 'a06',
    title: 'Baldosa Floja',
    artist: 'El Once',
    year: 2000,
    where: 'visor',
    palette: ['#2b2b24', '#e9e4d2', '#b8452f'],
    wear: 0.62,
    tracks: [t('Vereda', 223), t('Baldosa floja', 241), t('Zanjón', 196), t('Boedo', 288)],
  },
  {
    id: 'a07',
    title: 'Aire Acondicionado',
    artist: 'Marisa Fuentes',
    year: 2003,
    where: 'visor',
    palette: ['#0f2130', '#e4f0f7', '#56a8d8'],
    wear: 0.28,
    tracks: [t('Verano del 98', 261), t('Pileta', 207), t('Ventilador', 234), t('Siesta', 299)],
  },
  {
    id: 'a08',
    title: 'Mixtape — Para el auto',
    artist: 'Grabado en casa',
    year: 2004,
    where: 'visor',
    burned: true,
    palette: ['#1f6b4a', '#141414', '#9fd66b'],
    wear: 0.85,
    tracks: [t('Pista 1', 232), t('Pista 2', 198), t('Pista 3', 276), t('Pista 4', 215)],
  },
]

export const albumById = (id: string | null): Album | null =>
  id ? (ALBUMS.find((a) => a.id === id) ?? null) : null

export const albumsIn = (where: AlbumSource): Album[] => ALBUMS.filter((a) => a.where === where)
