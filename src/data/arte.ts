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
export function textura(url?: string | null, alCargar?: () => void): THREE.Texture | null {
  if (!url) return null
  const guardada = cache.get(url)
  if (guardada) {
    alCargar?.()
    return guardada
  }

  const t = cargador.load(url, (tex) => {
    /*
      `decode()` obliga a que la imagen quede descomprimida ANTES de seguir. Es la
      mitad del costo que el precalentado esta tratando de adelantar: sin esto, la
      descompresion del JPEG cae en el primer cuadro en que la tapa se ve.
    */
    const img = tex.image as HTMLImageElement
    if (img && typeof img.decode === 'function') img.decode().then(() => alCargar?.(), () => alCargar?.())
    else alCargar?.()
  })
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

let precarga: Promise<void> | null = null

/**
 * Pide todas las imagenes de todos los discos y avisa cuando estan.
 *
 * El aviso importa, y lo dijo la medicion: la PRIMERA vez que se abre el apoyabrazos
 * habia un cuadro de 115 ms, y las veces siguientes 6,7. Un pico que pasa una sola
 * vez y justo cuando tocas algo es, exactamente, el tiron que Santi reporta. El
 * contador de programas de shader no se movia (110 -> 110), asi que no era compilar:
 * era SUBIR TEXTURAS, que es lo que el precalentado existe para adelantar.
 *
 * Por que se le escapaban: el precalentado arranca cuando termina de bajar el modelo
 * del auto, y las imagenes de los discos venian bajando en paralelo. Las que todavia
 * no habian llegado no estaban en la escena cuando `compile()` la recorrio, asi que
 * no habia nada que subir — y terminaban subiendose en el primer cuadro en que se
 * ven, que es justo el peor momento.
 *
 * Con la promesa, el precalentado las espera. Lo que se paga son unos segundos mas de
 * logo, que es donde el documento quiere que se pague.
 */
/**
 * SUBIR LAS TEXTURAS A LA PLACA, que no es lo mismo que haberlas descargado.
 *
 * `precargarArte` deja las imagenes bajadas y descomprimidas en memoria del navegador.
 * La subida a la memoria de la placa es otra cosa, y pasa sola la primera vez que la
 * textura se dibuja. Medido con la prueba del flujo: abrir el apoyabrazos por primera
 * vez costaba un cuadro de 404 ms con 25 texturas subidas de golpe, y las veces
 * siguientes 15 ms.
 *
 * `initTexture` es la via directa de three para esto: sube la textura ahora y no
 * cuando toque. Dura lo que dura —es el mismo trabajo— pero pasa detras del logo de
 * carga, que es donde el documento quiere que se pague.
 */
export function subirArte(gl: THREE.WebGLRenderer) {
  for (const t of cache.values()) {
    try {
      gl.initTexture(t)
    } catch {
      // una textura sin imagen todavia: la subira el primer cuadro que la use
    }
  }
  return cache.size
}

export function precargarArte(): Promise<void> {
  if (precarga) return precarga
  const pendientes: Promise<unknown>[] = []
  for (const a of ALBUMS) {
    if (!a.arte) continue
    for (const url of [a.arte.front, a.arte.back, a.arte.spine, a.arte.disc, a.arte.tray]) {
      if (!url) continue
      pendientes.push(new Promise((listo) => textura(url, () => listo(null))))
    }
  }
  precarga = Promise.all(pendientes).then(() => undefined)
  return precarga
}
