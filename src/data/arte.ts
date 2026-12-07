import * as THREE from 'three'
import { ALBUMS } from './albums'
import { useCalidad } from '../state/calidad'

/*
  EN LA CALIDAD MINIMA (state/calidad.ts) EL ARTE SE ACHICA A 512 PX al
  llegar. Son 76 imagenes de hasta 1024 px con sus mipmaps: unos 250 MB de memoria de
  video, que en una placa integrada es memoria del sistema. A 512 ocupan la cuarta
  parte, y en la minima la pantalla se dibuja a menos de la resolucion nativa:
  la diferencia no se ve.
*/
const LADO_BAJO = 512
function achicar(img: HTMLImageElement): HTMLImageElement | HTMLCanvasElement {
  if (useCalidad.getState().nivel > 0) return img
  const lado = Math.max(img.naturalWidth, img.naturalHeight)
  if (lado <= LADO_BAJO) return img
  const k = LADO_BAJO / lado
  const c = document.createElement('canvas')
  c.width = Math.max(1, Math.round(img.naturalWidth * k))
  c.height = Math.max(1, Math.round(img.naturalHeight * k))
  const ctx = c.getContext('2d')
  if (!ctx) return img
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(img, 0, 0, c.width, c.height)
  return c
}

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

/*
  DOC 12, H: EL ARTE SE BAJA DESPUES DE ENTRAR, EN SEGUNDO PLANO.

  Lo de arriba era cierto cuando el arte eran ocho megas y la descarga no competia con
  nada. Medido en el build con la red a 20 Mbps, las 74 imagenes (11 MB) bajaban al
  mismo tiempo que el auto y las texturas de la cabina, se repartian el ancho de banda
  con ellos y la escena tardaba 21 s en estar lista. El documento lo pide al reves:
  primero lo que se ve al entrar, y lo que se usa despues, en segundo plano.

  Asi que `textura()` devuelve la textura en el acto —el material la tiene desde el
  principio y el programa de shader es el mismo con o sin imagen, por eso el
  precalentado no la necesita— pero la descarga recien arranca con `bajarArte()`, que
  se llama cuando la escena ya esta lista. Y la SUBIDA a la placa, que era el tiron de
  404 ms al abrir el apoyabrazos por primera vez, la hace `subirUnaDeFondo()` de a una
  imagen por cuadro (ver SubirArteDeFondo en scene/Scene.tsx).
*/
const cargador = new THREE.ImageLoader()
const cache = new Map<string, THREE.Texture>()
const sinBajar: [string, THREE.Texture][] = []
const porSubir: THREE.Texture[] = []
let bajando = false

/*
  De a seis por vez. Con las 74 pedidas juntas, en local llegaban todas en el mismo
  instante y sus 74 decodificaciones y avisos caian en un cuadro de 164 ms, justo al
  entrar. En fila, cada una llega sola.
*/
const EN_VUELO = 6
let enVuelo = 0
const enFila: [string, THREE.Texture][] = []

function bajar(url: string, t: THREE.Texture) {
  if (enVuelo >= EN_VUELO) {
    enFila.push([url, t])
    return
  }
  enVuelo++
  const avisar = () => {
    for (const f of t.userData.esperan as (() => void)[]) f()
    t.userData.esperan = []
  }
  const siguiente = () => {
    enVuelo--
    const otra = enFila.shift()
    if (otra) bajar(otra[0], otra[1])
  }
  cargador.load(
    url,
    (img) => {
      /*
        `decode()` obliga a que la imagen quede descomprimida ANTES de seguir: sin
        esto, la descompresion del JPEG cae en el cuadro en que se sube.
      */
      const lista = () => {
        t.image = achicar(img)
        t.needsUpdate = true
        porSubir.push(t)
        avisar()
        siguiente()
      }
      if (typeof img.decode === 'function') img.decode().then(lista, lista)
      else lista()
    },
    undefined,
    () => {
      avisar()
      siguiente()
    },
  )
}

/** Arranca la descarga de todo el arte pedido (y de lo que se pida despues). */
export function bajarArte() {
  if (bajando) return
  bajando = true
  for (const [url, t] of sinBajar.splice(0)) bajar(url, t)
}

/**
 * Sube a la placa UNA imagen ya bajada. Devuelve si quedan. Una por cuadro: cada
 * subida es una imagen de hasta 1024 con sus mipmaps, unos milisegundos.
 */
export function subirUnaDeFondo(gl: THREE.WebGLRenderer) {
  const t = porSubir.shift()
  if (t) gl.initTexture(t)
  return porSubir.length > 0
}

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
    if (guardada.image) alCargar?.()
    else if (alCargar) (guardada.userData.esperan as (() => void)[]).push(alCargar)
    return guardada
  }

  const t = new THREE.Texture()
  t.userData.esperan = alCargar ? [alCargar] : []
  if (bajando) bajar(url, t)
  else sinBajar.push([url, t])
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
export function precargarArte(): Promise<void> {
  if (precarga) return precarga
  const pendientes: Promise<unknown>[] = []
  for (const a of ALBUMS) {
    if (!a.arte) continue
    // sin la bandeja: la caja la dibuja de acrilico y nunca uso esa imagen (eran 19
    // descargas y 19 texturas de mas)
    for (const url of [a.arte.front, a.arte.back, a.arte.spine, a.arte.disc]) {
      if (!url) continue
      pendientes.push(new Promise((listo) => textura(url, () => listo(null))))
    }
  }
  precarga = Promise.all(pendientes).then(() => undefined)
  return precarga
}
