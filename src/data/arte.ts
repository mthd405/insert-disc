import * as THREE from 'three'
import { ALBUMS } from './albums'

/**
 * El arte escaneado de los discos de verdad, como texturas.
 *
 * ---------------------------------------------------------------------------
 * SE CARGA TODO ANTES DE ENTRAR, Y ESO ES UNA DECISION
 *
 * Lo barato seria cargar la tapa de un disco cuando lo agarras. Y seria un error, por
 * lo mismo que ya aparecio tres veces en este proyecto: lo que molesta no es esperar,
 * es que algo se trabe JUSTO cuando lo tocas. Un disco que tarda doscientos
 * milisegundos en mostrar su tapa en el momento en que lo levantas se siente roto,
 * aunque la espera total sea menor.
 *
 * Los diecinueve discos juntos son unos ocho megas, y entran detras del logo de carga
 * —que ya espera por un modelo de varios megas y por ciento treinta shaders—. Ahi no
 * molesta a nadie.
 *
 * ---------------------------------------------------------------------------
 * POR QUE PASAN POR EL GESTOR DE CARGA DE THREE
 *
 * `TextureLoader` avisa al `DefaultLoadingManager`, que es de donde la pantalla de
 * carga saca su progreso. Cargandolas con `fetch` o con `new Image()` se cargarian
 * igual, pero la barra no las contaria: llegaria al final y despues la escena
 * seguiria trabajando en silencio, que es exactamente la peor forma de mostrar
 * progreso y lo que `ui/Cargando.tsx` viene evitando desde hace rondas.
 */

const cargador = new THREE.TextureLoader()
const cache = new Map<string, THREE.Texture>()

/**
 * La textura de una imagen del arte, o null si ese disco no la tiene.
 *
 * Devuelve la MISMA textura para la misma ruta: un disco aparece en la fila, en la
 * mano y —cuando lo pones— adentro del equipo, y no tiene sentido tener tres copias
 * de la misma tapa en la memoria de la placa.
 */
export function textura(url?: string | null): THREE.Texture | null {
  if (!url) return null
  const guardada = cache.get(url)
  if (guardada) return guardada

  const t = cargador.load(url)
  /*
    El arte es COLOR, asi que va en espacio sRGB. Sin esto las tapas salen lavadas y
    con los colores corridos hacia el claro, que es el error clasico de mezclar
    texturas de color con mapas de datos (rugosidad, normales) en la misma carga.
  */
  t.colorSpace = THREE.SRGBColorSpace
  /*
    Anisotropia alta porque estas imagenes SE MIRAN DE CANTO: los lomos de la fila
    estan casi de perfil respecto de la camara, y es ahi donde una textura sin
    filtrado anisotropico se convierte en un borron. Es el caso opuesto al de los
    lightmaps, donde se midio que no servia de nada (ronda 12) porque son datos de
    baja frecuencia vistos de frente.
  */
  t.anisotropy = 8
  t.generateMipmaps = true
  t.minFilter = THREE.LinearMipmapLinearFilter
  cache.set(url, t)
  return t
}

let precargado = false

/** Pide todas las imagenes de todos los discos. Se llama una vez, al armar la escena. */
export function precargarArte() {
  if (precargado) return
  precargado = true
  for (const a of ALBUMS) {
    if (!a.arte) continue
    textura(a.arte.front)
    textura(a.arte.back)
    textura(a.arte.spine)
    textura(a.arte.disc)
    textura(a.arte.tray)
  }
}
