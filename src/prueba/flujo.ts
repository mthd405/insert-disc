import * as THREE from 'three'
import { RANURA } from '../cd/HeadUnit'
import { INSPECT_ANCHOR } from '../scene/DriverCamera'
import { ALBUMS } from '../data/albums'
import { useStore } from '../state/store'
import { hayContorno, lucesPrendidas, quienTieneContorno } from '../scene/HoverMask'
import { contarDesdeAhora, pista, reiniciarPistas, senalPistas } from '../ui/pistas'
import { audio } from '../audio/AudioEngine'

/**
 * LA PRUEBA DEL FLUJO COMPLETO.
 *
 * Punto 1.0 de docs/07-sesion-larga.md: "hoy se rompe y no hay forma de saberlo sin
 * probarlo a mano". Esto es la forma de saberlo sin probarlo a mano.
 *
 * ---------------------------------------------------------------------------
 * POR QUE NO ES PLAYWRIGHT
 *
 * El documento pide instalarlo si no esta. No se pudo: el permiso de `npm install`
 * quedo denegado en este entorno (las dos veces, por PowerShell y por bash). Asi que
 * la prueba corre ADENTRO de la pagina, en el mismo Chromium de verdad, y lo que
 * cambia respecto de Playwright es UNA cosa: los eventos de puntero los fabrica la
 * pagina en vez del sistema operativo.
 *
 * Esa diferencia importa menos de lo que parece y hay que decir exactamente por que:
 * lo que se prueba igual es la cadena entera de react-three-fiber —el rayo, el
 * reparto de eventos, la captura de puntero, los manejadores— porque esa cadena
 * arranca en un evento del DOM y no le pregunta a nadie de donde vino. Lo que NO se
 * prueba es el camino del sistema operativo hasta el DOM, que es justamente la parte
 * que no tiene bugs nuestros.
 *
 * Hay un detalle que si hubo que resolver y vale anotarlo porque costo una ronda
 * entera descubrirlo: R3F calcula el puntero con `offsetX`/`offsetY` del evento, y un
 * `PointerEvent` sintetico los trae en CERO porque el navegador los deriva del
 * destino y no se pueden pasar al constructor. Un pointermove fabricado "a la buena
 * de Dios" deja el puntero en la esquina de la pantalla y la camara se va de paseo
 * sin que nadie entienda por que. Se definen a mano sobre la instancia.
 *
 * ---------------------------------------------------------------------------
 * COMO SE MIDE EL CUADRO MAS LENTO
 *
 * El panel del navegador estrangula `requestAnimationFrame` a uno o dos cuadros por
 * segundo cuando la ventana no esta adelante. Asi que el tiempo ENTRE cuadros no
 * mide nada: mide la pausa del panel.
 *
 * Lo que si mide es el TRABAJO de cada cuadro, y eso se toma con dos `useFrame`, uno
 * con prioridad muy negativa (corre antes que todo) y otro con prioridad muy alta
 * (corre despues del compositor). La diferencia es lo que la pagina tardo en ese
 * cuadro, y eso no lo toca el estrangulamiento. Es la misma medida que encontro el
 * tiron de 115 ms de la ronda 13.
 */

export const PRUEBA_FLUJO =
  typeof window !== 'undefined' && new URLSearchParams(location.search).get('prueba') === 'flujo'

/** cuantos discos recorre: `?discos=3` para iterar rapido, sin parametro los 19 */
export const CUANTOS_DISCOS = (() => {
  if (typeof window === 'undefined') return 0
  const v = parseInt(new URLSearchParams(location.search).get('discos') ?? '', 10)
  return Number.isFinite(v) && v > 0 ? v : ALBUMS.length
})()

/* ------------------------------------------------------------------ medidor */

export interface Medida {
  /** el cuadro con mas trabajo de CPU, en ms */
  cpu: number
  /** cuantos cuadros se dibujaron */
  cuadros: number
  /** cuantos de esos pasaron de 33 ms */
  lentos: number
}

class Metro {
  private t0 = 0
  /*
    EL CUADRO EN EL QUE LA PRUEBA TRABAJO NO SE CUENTA, y esto no es hacer trampa: es
    dejar de medirse a si misma.

    Apuntar a un objeto cuesta rayos, y un rayo contra esta escena —711 objetos— sale
    1,4 ms. El barrido de respaldo son 49 rayos, y `apuntar` puede repetirlo cuatro
    veces: casi 300 ms de trabajo de la PRUEBA, adentro de un cuadro, atribuidos a la
    escena. Eso explicaba, una por una, las puntas de 130 a 310 ms del reporte.

    Que la escena no tenia la culpa se vio midiendola quieta: 1486 cuadros seguidos,
    124 por segundo, el peor de 10,7 ms y ninguno por encima de 33.

    Asi que cualquier cuadro en el que la prueba lanzo un rayo queda marcado y no entra
    en la estadistica. Lo que se sigue midiendo es lo que importa: los cuadros en los
    que la escena esta animando sola despues de una accion.
  */
  sucio = false
  peor = 0
  cuadros = 0
  /*
    Cuantos cuadros pasaron de 33 ms, que es el criterio del documento. Importa
    separarlo del peor: un solo cuadro de 130 ms entre trescientos es un hipo del
    navegador —una recoleccion de basura, un reflow— y treinta cuadros de 40 ms
    seguidos son una animacion que va a los tirones. Los dos dan "el peor cuadro paso
    de 33" y hay que arreglar cosas distintas.
  */
  lentos = 0

  empieza() {
    this.t0 = performance.now()
  }

  termina() {
    if (!this.t0) return
    if (this.sucio) {
      this.sucio = false
      this.t0 = 0
      return
    }
    const d = performance.now() - this.t0
    if (d > this.peor) this.peor = d
    if (d > 33) this.lentos++
    this.cuadros++
    this.t0 = 0
  }

  reset() {
    this.peor = 0
    this.cuadros = 0
    this.lentos = 0
  }

  lee(): Medida {
    return { cpu: +this.peor.toFixed(2), cuadros: this.cuadros, lentos: this.lentos }
  }
}

export const metro = new Metro()

/* ------------------------------------------------------------------ errores */

const errores: string[] = []

function engancharErrores() {
  const original = console.error.bind(console)
  console.error = (...args: unknown[]) => {
    errores.push(args.map((a) => String(a)).join(' ').slice(0, 300))
    original(...args)
  }
  window.addEventListener('error', (e) => {
    errores.push('error: ' + e.message)
  })
  window.addEventListener('unhandledrejection', (e) => {
    errores.push('promesa: ' + String((e as PromiseRejectionEvent).reason).slice(0, 200))
  })
}

/* ------------------------------------------------------------------ blancos */

interface Contexto {
  canvas: HTMLCanvasElement
  camara: THREE.Camera
  escena: THREE.Scene
  gl: THREE.WebGLRenderer
}

let ctx: Contexto | null = null

export function registrarContexto(c: Contexto) {
  ctx = c
}

export interface Punto {
  x: number
  y: number
  dentro: boolean
}

/** de un punto del mundo a pixeles de CSS dentro del lienzo */
function aPantalla(p: THREE.Vector3): Punto {
  if (!ctx) throw new Error('sin contexto')
  const v = p.clone().project(ctx.camara)
  const r = ctx.canvas.getBoundingClientRect()
  return {
    x: ((v.x + 1) / 2) * r.width,
    y: ((1 - v.y) / 2) * r.height,
    dentro: v.x > -1 && v.x < 1 && v.y > -1 && v.y < 1 && v.z < 1,
  }
}

/** busca en la escena el primer objeto visible con esta marca */
function buscar(marca: string, id?: string): THREE.Object3D | null {
  if (!ctx) return null
  let hallado: THREE.Object3D | null = null
  ctx.escena.traverse((o) => {
    if (hallado) return
    if (o.userData?.prueba !== marca) return
    if (id !== undefined && o.userData?.pruebaId !== id) return
    // un objeto escondido no es un blanco
    if (!seVe(o)) return
    hallado = o
  })
  return hallado
}

/**
 * UN PUNTO DE LA PANTALLA DONDE ESTE OBJETO SE PUEDE CLICKEAR.
 *
 * La primera version devolvia el centro de la caja envolvente, y eso esta mal por un
 * motivo que aparecio en la primera corrida: la tapa del apoyabrazos tiene su centro
 * a 862 px en una ventana de 820, o sea FUERA de la pantalla, aunque se vea un buen
 * pedazo de tapa abajo a la derecha. Con el centro, la prueba decidia que la tapa "no
 * esta" y abandonaba el disco entero.
 *
 * Asi que se hace lo que haria una persona: mirar donde se ve el objeto y pinchar
 * ahi. Se proyectan las ocho esquinas de la caja, se recorta el rectangulo resultante
 * contra la ventana, y despues se COMPRUEBA con un rayo que el punto elegido de
 * verdad le pega al objeto — porque un rectangulo puede quedar sobre una pieza que
 * esta delante. Si el centro del rectangulo no sirve, se barre una grilla chica.
 */
export function blanco(marca: string, id?: string): Punto | null {
  const o = buscar(marca, id)
  if (!o) return null
  return puntoClickeable(o)
}

const rayo = new THREE.Raycaster()

/**
 * ¿El disco en la mano esta entero adentro del cuadro? (doc 08, B1)
 *
 * Se proyecta el centro y se le suma el radio del disco convertido a coordenadas
 * normalizadas a la distancia a la que esta. `exceso` es cuanto se pasa del 90 %
 * del cuadro (0 si no se pasa): el disco pide un 10 % de margen y se le toleran dos
 * puntos por el atraso con que sigue al puntero.
 */
function discoEnCuadro() {
  const o = buscar('disco-mano')
  const nada = { ok: false, exceso: 1, ndc: new THREE.Vector2(9, 9), detalle: 'no hay disco en la mano' }
  if (!o || !ctx) return nada
  const cam = ctx.camara as THREE.PerspectiveCamera
  const w = o.getWorldPosition(new THREE.Vector3())
  const l = w.clone().applyMatrix4(cam.matrixWorldInverse)
  if (l.z > -0.01) return { ...nada, detalle: `detras de la camara (z ${l.z.toFixed(3)})` }
  const n = w.clone().project(cam)
  const tanY = Math.tan(THREE.MathUtils.degToRad(cam.fov) / 2)
  const rY = (0.06 * o.scale.x) / (-l.z * tanY)
  const rX = rY / cam.aspect
  const ex = Math.max(0, Math.abs(n.x) + rX - 0.8, Math.abs(n.y) + rY - 0.8)
  return {
    ok: ex <= 0.02,
    exceso: ex,
    ndc: new THREE.Vector2(n.x, n.y),
    detalle: `centro ${n.x.toFixed(2)},${n.y.toFixed(2)} radio ${rX.toFixed(2)}x${rY.toFixed(2)}`,
  }
}

/**
 * SE VE DE VERDAD: el objeto Y TODOS SUS PADRES.
 *
 * El raycaster de three NO mira `visible`. Entra igual en los hijos de un grupo
 * escondido y devuelve impactos sobre cosas que nadie ve; react-three-fiber los
 * descarta despues, por eso los clics de la escena funcionan igual.
 *
 * La prueba miraba solo `visible` del objeto golpeado, no el de sus padres, y ahi se
 * le colo el disco: cuando lo ponés en el equipo, el grupo del disco en la mano queda
 * en `visible = false` pero el anillo adentro sigue en `true`. A 19 cm del ojo, ese
 * anillo fantasma tapaba el equipo entero y la prueba informaba "el boton no esta en
 * pantalla" cuatro veces por disco. La escena estaba bien; la que veia mal era la
 * prueba, que es la peor clase de fallo porque manda a arreglar lo que no esta roto.
 */
function seVe(o: THREE.Object3D | null) {
  let v = o
  while (v) {
    if (!v.visible) return false
    v = v.parent
  }
  return true
}

function leDaA(o: THREE.Object3D, x: number, y: number) {
  if (!ctx) return false
  // este cuadro ya no sirve para medir: ver el comentario de `sucio` en Metro
  metro.sucio = true
  const r = ctx.canvas.getBoundingClientRect()
  rayo.setFromCamera(
    new THREE.Vector2((x / r.width) * 2 - 1, -(y / r.height) * 2 + 1),
    ctx.camara as THREE.PerspectiveCamera,
  )
  const golpes = rayo.intersectObjects(ctx.escena.children, true)
  for (const g of golpes) {
    if (!seVe(g.object)) continue
    let v: THREE.Object3D | null = g.object
    /*
      Con el apoyabrazos cerrado, las cajas que asoman por encima del borde SON el
      apoyabrazos: un clic sobre ellas lo abre igual que sobre la tapa (ver
      `abrirEnLugarDeAgarrar` en Console.tsx). Para la prueba cuentan como tapa.
    */
    const tapaCerrada = o.userData?.prueba === 'tapa' && !S().consoleOpen
    while (v) {
      if (v === o) return true
      if (tapaCerrada && v.userData?.prueba === 'disco') return true
      v = v.parent
    }
    // lo primero que se toca no es el objeto: hay algo delante
    return false
  }
  return false
}

/**
 * ¿Le pega el clic de VERDAD? Igual que R3F: solo contra los objetos con eventos.
 *
 * `leDaA` es mas estricta que la escena —su rayo se frena en cualquier pieza, la
 * rodilla o el borde de la consola—, y eso esta bien para elegir un punto limpio. Pero
 * R3F no se frena en lo que no tiene eventos: el clic pasa. Cuando `apuntar` se acerca
 * de a poco a un objeto que se le escapa, lo que importa es si el clic le llega, y
 * eso lo decide este criterio, el mismo de la escena.
 */
function leLlegaElClic(o: THREE.Object3D, x: number, y: number) {
  if (!ctx) return false
  const raiz = (ctx.escena as unknown as { __r3f?: { root?: { getState: () => { internal: { interaction: THREE.Object3D[] } } } } }).__r3f?.root
  if (!raiz) return leDaA(o, x, y)
  metro.sucio = true
  const r = ctx.canvas.getBoundingClientRect()
  rayo.setFromCamera(
    new THREE.Vector2((x / r.width) * 2 - 1, -(y / r.height) * 2 + 1),
    ctx.camara as THREE.PerspectiveCamera,
  )
  const golpes: THREE.Intersection[] = []
  for (const io of raiz.getState().internal.interaction) golpes.push(...rayo.intersectObject(io, true))
  golpes.sort((a, b) => a.distance - b.distance)
  const tapaCerrada = o.userData?.prueba === 'tapa' && !S().consoleOpen
  for (const g of golpes) {
    if (!seVe(g.object)) continue
    for (let v: THREE.Object3D | null = g.object; v; v = v.parent) {
      if (v === o) return true
      if (tapaCerrada && v.userData?.prueba === 'disco') return true
    }
    return false
  }
  return false
}

function puntoClickeable(o: THREE.Object3D): Punto | null {
  if (!ctx) return null
  const caja = new THREE.Box3().setFromObject(o)
  if (caja.isEmpty()) return null
  const r = ctx.canvas.getBoundingClientRect()
  let x0 = Infinity,
    y0 = Infinity,
    x1 = -Infinity,
    y1 = -Infinity
  const v = new THREE.Vector3()
  for (let i = 0; i < 8; i++) {
    v.set(
      i & 1 ? caja.max.x : caja.min.x,
      i & 2 ? caja.max.y : caja.min.y,
      i & 4 ? caja.max.z : caja.min.z,
    )
    const p = aPantalla(v)
    x0 = Math.min(x0, p.x)
    y0 = Math.min(y0, p.y)
    x1 = Math.max(x1, p.x)
    y1 = Math.max(y1, p.y)
  }
  // recortado contra la ventana, con un margen para no pinchar justo en el borde
  const m = 4
  x0 = Math.max(m, x0)
  y0 = Math.max(m, y0)
  x1 = Math.min(r.width - m, x1)
  y1 = Math.min(r.height - m, y1)
  if (x1 <= x0 || y1 <= y0) return null

  const cx = (x0 + x1) / 2
  const cy = (y0 + y1) / 2
  if (leDaA(o, cx, cy)) return { x: cx, y: cy, dentro: true }
  /*
    El centro no sirve: barrido de 7x7 adentro del rectangulo.

    Se probo bajarlo a 5x5 para que costara menos y un lomo de la fila dejo de
    encontrarse: son tiras de pocos pixeles de ancho vistas casi de canto, y con la
    grilla mas gruesa el barrido les pasa por al lado. El costo ya no importa desde
    que los cuadros con rayos no entran en la estadistica.
  */
  for (let j = 1; j <= 7; j++) {
    for (let i = 1; i <= 7; i++) {
      const x = x0 + ((x1 - x0) * i) / 8
      const y = y0 + ((y1 - y0) * j) / 8
      if (leDaA(o, x, y)) return { x, y, dentro: true }
    }
  }
  return null
}

/** el disco que esta adentro de la caja en la mano */
function discoEnCaja(): Punto | null {
  if (!ctx) return null
  let hallado: THREE.Object3D | null = null
  ctx.escena.traverse((o) => {
    if (hallado || !o.userData?.disco) return
    if (!seVe(o)) return
    // el de la vista de inspeccion esta cerca del ancla, no en la fila
    const c = new THREE.Box3().setFromObject(o).getCenter(new THREE.Vector3())
    if (c.distanceTo(INSPECT_ANCHOR) < 0.25) hallado = o
  })
  if (!hallado) return null
  return puntoClickeable(hallado)
}

/* ------------------------------------------------------------------ eventos */

/**
 * Un evento de puntero que R3F entiende.
 *
 * `offsetX`/`offsetY` NO se pueden pasar al constructor —el navegador los deriva del
 * destino— y R3F los usa para calcular el puntero normalizado. En un evento sintetico
 * valen cero, o sea la esquina de arriba a la izquierda. Se definen sobre la
 * instancia, que es configurable.
 */
function evento(tipo: string, x: number, y: number, extra: PointerEventInit = {}) {
  if (!ctx) throw new Error('sin contexto')
  const r = ctx.canvas.getBoundingClientRect()
  const e = new PointerEvent(tipo, {
    clientX: r.left + x,
    clientY: r.top + y,
    bubbles: true,
    cancelable: true,
    composed: true,
    pointerId: 1,
    isPrimary: true,
    pointerType: 'mouse',
    button: 0,
    ...extra,
  })
  Object.defineProperty(e, 'offsetX', { value: x, configurable: true })
  Object.defineProperty(e, 'offsetY', { value: y, configurable: true })
  return e
}

function soltar(tipo: string, x: number, y: number, extra: PointerEventInit = {}) {
  if (!ctx) throw new Error('sin contexto')
  ctx.canvas.dispatchEvent(evento(tipo, x, y, extra))
}

/** donde quedo el cursor de la prueba; lo usa `apuntar` para volver atras */
let ultimoPuntero: { x: number; y: number } | null = null

export async function mover(x: number, y: number) {
  ultimoPuntero = { x, y }
  soltar('pointermove', x, y, { buttons: 0 })
  await cuadro()
}

export async function clic(x: number, y: number) {
  await mover(x, y)
  soltar('pointerdown', x, y, { buttons: 1 })
  soltar('pointerup', x, y, { buttons: 0 })
  // R3F dispara onClick desde el evento `click` del DOM, no del par down/up
  ctx!.canvas.dispatchEvent(
    new MouseEvent('click', {
      clientX: ctx!.canvas.getBoundingClientRect().left + x,
      clientY: ctx!.canvas.getBoundingClientRect().top + y,
      bubbles: true,
      cancelable: true,
      composed: true,
      button: 0,
    }),
  )
  await cuadro()
}

/** la rueda del mouse sobre un punto: es como se gira la perilla */
export async function rueda(x: number, y: number, deltaY: number) {
  if (!ctx) throw new Error('sin contexto')
  const r = ctx.canvas.getBoundingClientRect()
  const e = new WheelEvent('wheel', {
    clientX: r.left + x,
    clientY: r.top + y,
    deltaY,
    bubbles: true,
    cancelable: true,
    composed: true,
  })
  Object.defineProperty(e, 'offsetX', { value: x, configurable: true })
  Object.defineProperty(e, 'offsetY', { value: y, configurable: true })
  ctx.canvas.dispatchEvent(e)
  await cuadro()
}

export async function dobleClic(x: number, y: number) {
  await clic(x, y)
  await clic(x, y)
  ctx!.canvas.dispatchEvent(
    new MouseEvent('dblclick', {
      clientX: ctx!.canvas.getBoundingClientRect().left + x,
      clientY: ctx!.canvas.getBoundingClientRect().top + y,
      bubbles: true,
      cancelable: true,
      composed: true,
      button: 0,
      detail: 2,
    }),
  )
  await cuadro()
}

/* ------------------------------------------------------------------ esperas */

/** un cuadro de verdad */
/*
  Un cuadro DIBUJADO, no un refresco (ronda 23). Desde que la escena dibuja uno de cada
  dos refrescos en pantallas rapidas (ver `Ritmo` en App.tsx), un requestAnimationFrame
  puede pasar sin que la escena se mueva, y la prueba creia que la camara ya habia
  llegado o que el punto al que apuntaba ya no se movia. Ahora espera a que aparezca un
  dibujo nuevo en `__dibujos`, que lo anota el mismo Ritmo en cada cuadro.
*/
export function cuadro() {
  const w = window as unknown as { __dibujos?: number[] }
  const antes = w.__dibujos?.length ?? -1
  const ultimo = w.__dibujos?.[antes - 1]
  return new Promise<void>((r) => {
    let vueltas = 0
    const mirar = () => {
      const d = w.__dibujos
      // sin registro (o pestaña quieta) no se cuelga: a los 8 refrescos sigue igual
      if (!d || d[d.length - 1] !== ultimo || ++vueltas > 8) r()
      else requestAnimationFrame(mirar)
    }
    requestAnimationFrame(mirar)
  })
}

export function dormir(ms: number) {
  return new Promise<void>((r) => setTimeout(r, ms))
}

/**
 * Espera a que se cumpla algo, con tope.
 *
 * El tope va en MILISEGUNDOS y no en cuadros a proposito: casi todo lo que esta
 * prueba espera lo decide un manejador de eventos o un temporizador, y esos corren a
 * velocidad normal aunque el panel dibuje a un cuadro por segundo. Esperar por
 * cuadros haria que la prueba entera tardara horas sin medir nada mejor.
 */
export async function hasta(que: () => boolean, ms = 4000, paso = 16) {
  const fin = performance.now() + ms
  while (performance.now() < fin) {
    if (que()) return true
    await dormir(paso)
  }
  return que()
}

/**
 * Apunta, pero con paciencia: reintenta mientras algo lo tape.
 *
 * Despues de poner el disco, la caja se va con un fundido de aproximadamente un
 * segundo y mientras tanto sigue estorbando el rayo, porque un objeto que se esta
 * desvaneciendo todavia es un objeto. Una persona esperaria a que se vaya; la prueba
 * tambien.
 */
async function apuntarConPaciencia(marca: string, id?: string, ms = 2500) {
  const fin = performance.now() + ms
  for (;;) {
    const p = await apuntar(marca, id)
    if (p) return p
    if (performance.now() > fin) return null
    await cuadro()
  }
}

/**
 * APUNTAR DESDE LA CABINA, donde la cabeza sigue al mouse.
 *
 * Mover el puntero hasta donde se ve el equipo gira la cabeza, y el equipo se va a
 * otro lado: desde el medio de la pantalla el equipo esta en el borde derecho, y
 * llevar el puntero ahi te hace mirar por la ventanilla del acompañante. Una persona
 * corrige sin pensarlo; la prueba corrige a medias cada vez (amortiguado), y en dos
 * o tres vueltas el puntero y el objeto coinciden.
 */
async function apuntarSiguiendo(marca: string, id?: string): Promise<{ x: number; y: number } | null> {
  const o = buscar(marca, id)
  if (!o || !ctx) return null
  const c = document.querySelector('canvas')!.getBoundingClientRect()
  const donde = () => {
    const v = o.getWorldPosition(new THREE.Vector3()).project(ctx!.camara)
    return { x: ((v.x + 1) / 2) * c.width, y: ((1 - v.y) / 2) * c.height }
  }
  let p = { x: c.width / 2, y: c.height / 2 }
  for (let i = 0; i < 10; i++) {
    await mover(p.x, p.y)
    await camaraQuieta()
    const q = donde()
    if (Math.hypot(q.x - p.x, q.y - p.y) < 6) return q
    p = { x: p.x + 0.5 * (q.x - p.x), y: p.y + 0.5 * (q.y - p.y) }
  }
  return null
}

/**
 * Lo mismo que `apuntar`, para el disco que esta adentro de la caja en la mano.
 *
 * No alcanzaba con proyectarlo una vez: el doble clic mueve el puntero y el puntero
 * mueve la mirada, asi que el segundo clic del doble cae en otro lado. En el recorrido
 * normal casi siempre salia bien de casualidad —el puntero ya estaba cerca del disco
 * desde el paso anterior—, pero en el cambio de disco en caliente el puntero venia de
 * la ranura, a media pantalla de distancia, y el salto era tan grande que el doble
 * clic terminaba en el aire.
 */
async function apuntarDisco(vueltas = 4): Promise<Punto | null> {
  let p = await esperarDiscoEnCaja(2500)
  for (let i = 0; i < vueltas && p; i++) {
    await mover(p.x, p.y)
    await camaraQuieta()
    const q = discoEnCaja()
    if (!q) break
    if (Math.hypot(q.x - p.x, q.y - p.y) < 3) return q
    p = q
  }
  return p
}

/** espera hasta que el blanco este en pantalla, y lo devuelve */
async function esperarBlanco(marca: string, id: string | undefined, ms = 3000): Promise<Punto | null> {
  const fin = performance.now() + ms
  for (;;) {
    const p = blanco(marca, id)
    if (p) return p
    if (performance.now() > fin) return null
    await dormir(16)
  }
}

/** lo mismo para el disco que esta adentro de la caja en la mano */
async function esperarDiscoEnCaja(ms = 2500): Promise<Punto | null> {
  const fin = performance.now() + ms
  for (;;) {
    const p = discoEnCaja()
    if (p) return p
    if (performance.now() > fin) return null
    await dormir(16)
  }
}

/**
 * ESPERA A QUE LA CAMARA SE QUEDE QUIETA.
 *
 * Esto no es una comodidad, es la diferencia entre una prueba y un generador de
 * fallos al azar. La primera corrida fallo cinco pasos de trece y los cinco por lo
 * mismo: se calculaba donde estaba un objeto en pantalla MIENTRAS la camara todavia
 * estaba viajando hacia la pose nueva. El doble clic caia en el aire, el disco de la
 * fila no se encontraba, el arrastre soltaba el disco lejos de la ranura.
 *
 * Una persona no hace eso: espera a que la cabeza termine de girar y recien ahi
 * estira la mano. La prueba tiene que hacer lo mismo, y ademas asi MIDE algo util —
 * cuanto tarda de verdad cada transicion — en vez de pelearse con ella.
 */
/*
  EL UMBRAL, y por que dejo de alcanzar la igualdad exacta.

  Mientras la camara se movia con suavizado exponencial, el final era abrupto: unos
  cuadros con cambios y despues la matriz identica. Con el resorte critico hay una
  COLA: la pose sigue acomodandose por decimas de milimetro durante un segundo y medio
  despues de haber llegado a donde se ve que llego. Pidiendo igualdad exacta, la espera
  se comia el tope de cuadros y devolvia "no se asento" justo cuando la camara ya
  estaba, en la practica, quieta.

  Asi que se mide el MOVIMIENTO y se compara con algo que se pueda ver: un cuarto de
  milimetro de camara y dos diezmilesimas de cuaternion, que a medio metro son menos
  de un pixel.
*/
const QUIETA_POS = 0.00025
const QUIETA_ROT = 0.0002

async function camaraQuieta(cuadrosMax = 240) {
  if (!ctx) return false
  const c = ctx.camara
  const p0 = c.position.clone()
  const q0 = c.quaternion.clone()
  let quietos = 0
  for (let i = 0; i < cuadrosMax; i++) {
    await cuadro()
    const dp = c.position.distanceTo(p0)
    const dq =
      Math.abs(c.quaternion.x - q0.x) +
      Math.abs(c.quaternion.y - q0.y) +
      Math.abs(c.quaternion.z - q0.z) +
      Math.abs(c.quaternion.w - q0.w)
    p0.copy(c.position)
    q0.copy(c.quaternion)
    quietos = dp < QUIETA_POS && dq < QUIETA_ROT ? quietos + 1 : 0
    if (quietos >= 2) return true
  }
  return false
}


/**
 * APUNTAR A UN OBJETO, QUE ES UN PROBLEMA DE PUNTO FIJO.
 *
 * Mover el mouse hacia una cosa GIRA LA CABEZA, y al girar la cabeza la cosa se mueve
 * en la pantalla. Asi que no alcanza con proyectar una vez: hay que mover, dejar que
 * la camara llegue, volver a proyectar, y repetir hasta que el pixel deje de moverse.
 * Es exactamente lo que hace una persona y por eso no se nota.
 *
 * Esto ademas destapo algo de la escena que no sabiamos: la tapa del apoyabrazos, con
 * la camara en la pose de manejo y el mouse en el centro, cae ENTERA por debajo del
 * borde de abajo (su rectangulo va de y=869 a y=1138 en una ventana de 820). O sea
 * que en reposo el apoyabrazos no se ve: hay que mirar para abajo para encontrarlo.
 * La mirada da 21 grados de cabeceo y con tres alcanza, asi que se puede; pero la
 * prueba tiene que mirar primero, igual que uno.
 */
async function apuntar(marca: string, id?: string, vueltas = 4): Promise<Punto | null> {
  let p = blanco(marca, id)
  // si no se ve desde donde estamos, primero mirar hacia donde deberia estar
  if (!p) {
    const o = buscar(marca, id)
    if (!o) return null
    const c = new THREE.Box3().setFromObject(o).getCenter(new THREE.Vector3())
    const q = aPantalla(c)
    const r = ctx!.canvas.getBoundingClientRect()
    await mover(
      Math.min(r.width - 6, Math.max(6, q.x)),
      Math.min(r.height - 6, Math.max(6, q.y)),
    )
    await camaraQuieta()
    p = blanco(marca, id)
  }
  const o = buscar(marca, id)
  // donde estaba el cursor la ultima vez que el objeto SE VEIA
  let desde = ultimoPuntero ? { ...ultimoPuntero } : null
  for (let i = 0; i < vueltas && p; i++) {
    await mover(p.x, p.y)
    await camaraQuieta()
    /*
      Si el objeto sigue BAJO EL CURSOR, ahi se hace clic, aunque su "mejor punto" se
      haya corrido. Antes se pedia que el punto dejara de moverse, y con la tapa eso
      no pasa nunca: el punto de abajo a la derecha hace mirar para abajo a la
      derecha, la tapa sube al centro, el punto del centro devuelve la mirada, y asi.
      La prueba terminaba haciendo clic en el ultimo punto de la oscilacion, a veces
      en el borde y a veces en el aire (ronda 19). Una persona no persigue el centro:
      si el cursor ya esta encima, hace clic.
    */
    if (o && leDaA(o, p.x, p.y)) return p
    const q = blanco(marca, id)
    if (!q) {
      /*
        Al ir hacia el objeto, la cabeza giro y el objeto SALIO DE CUADRO. Pasa con la
        tapa: se ve mirando abajo a la derecha, pero aparece en el centro de la
        pantalla, y llevar el cursor al centro levanta la mirada y la esconde. Antes se
        devolvia el punto viejo y el clic caia en el aire.

        Lo que hace una persona: volver a donde se veia y acercarse de a poco, hasta
        que el cursor quede encima. Eso es esto, en seis pasos.
      */
      if (o && desde) {
        /*
          Y no en linea recta: subir el cursor sube la mirada y la tapa baja, asi que
          ningun punto de la recta la tiene debajo (medido, ronda 19). Una persona deja
          el cursor abajo, mirando para abajo, y lo corre de costado; despues lo sube
          un poco. Una grilla chica alrededor de donde se veia, de abajo hacia arriba.
        */
        const r = ctx!.canvas.getBoundingClientRect()
        for (const fy of [0, 0.06, 0.12, 0.2]) {
          for (const fx of [0.08, 0.16, 0.24, 0.34, 0.46]) {
            const x = Math.min(r.width - 6, Math.max(6, desde.x + Math.sign(p.x - desde.x) * fx * r.width))
            const y = Math.min(r.height - 6, Math.max(6, desde.y + Math.sign(p.y - desde.y) * fy * r.height))
            await mover(x, y)
            await camaraQuieta()
            if (leLlegaElClic(o, x, y)) return { x, y, dentro: true }
          }
        }
      }
      break
    }
    if (Math.hypot(q.x - p.x, q.y - p.y) < 3) return q
    desde = { ...p }
    p = q
  }
  return p
}

/**
 * LLEVAR EL DISCO A LA RANURA Y SOLTARLO.
 *
 * Con el disco en la mano la camara se va a la pose del equipo, y mientras viaja la
 * ranura se mueve en la pantalla. Encima, cada `pointermove` del arrastre tambien
 * mueve la mirada. O sea que la ranura es un blanco que se corre mientras uno se
 * acerca: hay que PERSEGUIRLA, reproyectando en cada paso, y comprobar que se llego
 * antes de soltar.
 *
 * El criterio de "llegue" es el mismo que usa la escena para decidir si el disco
 * entra (`cercaDeLaRanura` en InspectView): la distancia entre el puntero y la
 * ranura en coordenadas normalizadas, con la Y pesada por 0,75. Se devuelve para que
 * el reporte pueda decir de cuanto fallo, que es la diferencia entre "no entro" y
 * "no entro por 0,02".
 */
async function llevarALaRanura(desde: Punto) {
  if (!ctx) return { ok: false, dist: 9 }
  const r = ctx.canvas.getBoundingClientRect()
  const aNdc = (p: Punto) => ({ x: (p.x / r.width) * 2 - 1, y: -(p.y / r.height) * 2 + 1 })
  const ranura = () => {
    const v = RANURA.clone().project(ctx!.camara)
    return { x: v.x, y: v.y }
  }
  const dist = (p: Punto) => {
    const a = aNdc(p)
    const b = ranura()
    return Math.hypot(a.x - b.x, (a.y - b.y) * 0.75)
  }

  soltar('pointerdown', desde.x, desde.y, { buttons: 1 })
  await cuadro()

  let p = desde
  for (let i = 0; i < 14; i++) {
    const v = RANURA.clone().project(ctx.camara)
    const meta = { x: ((v.x + 1) / 2) * r.width, y: ((1 - v.y) / 2) * r.height, dentro: true }
    // un tercio del camino por paso: es un arrastre, no un salto
    p = { x: p.x + (meta.x - p.x) * 0.45, y: p.y + (meta.y - p.y) * 0.45, dentro: true }
    soltar('pointermove', p.x, p.y, { buttons: 1 })
    await cuadro()
    await dormir(30)
    if (dist(p) < 0.05) break
  }
  const d = dist(p)
  soltar('pointerup', p.x, p.y, { buttons: 0 })
  window.dispatchEvent(evento('pointerup', p.x, p.y, { buttons: 0 }))
  return { ok: d < 0.17, dist: +d.toFixed(3) }
}

/** por que no se encontro un blanco: para que el reporte diga algo util */
function porQueNo(marca: string, id?: string) {
  if (!ctx) return 'sin contexto'
  const o = buscar(marca, id)
  if (!o) return 'no esta en la escena (o algun padre esta invisible)'
  const caja = new THREE.Box3().setFromObject(o)
  if (caja.isEmpty()) return 'sin geometria'
  const c = caja.getCenter(new THREE.Vector3())
  const p = aPantalla(c)
  const r = ctx.canvas.getBoundingClientRect()
  const fuera = p.x < 0 || p.y < 0 || p.x > r.width || p.y > r.height
  if (fuera) return `fuera de pantalla (${p.x.toFixed(0)},${p.y.toFixed(0)} en ${r.width}x${r.height})`
  // esta en pantalla: ver que hay delante
  metro.sucio = true
  rayo.setFromCamera(
    new THREE.Vector2((p.x / r.width) * 2 - 1, -(p.y / r.height) * 2 + 1),
    ctx.camara as THREE.PerspectiveCamera,
  )
  const g = rayo.intersectObjects(ctx.escena.children, true).filter((h) => seVe(h.object))[0]
  if (!g) return 'el rayo no pega en nada'
  // queda a mano para poder identificarlo desde la consola despues de la corrida
  ;(window as unknown as Record<string, unknown>).__estorbo = g.object
  const malla = g.object as THREE.Mesh
  const mat = Array.isArray(malla.material) ? malla.material[0] : malla.material
  const linaje: string[] = []
  let n: THREE.Object3D | null = g.object
  while (n && linaje.length < 5) {
    linaje.push(n.name || (n.userData?.prueba ? `[${n.userData.prueba}]` : n.type))
    n = n.parent
  }
  const pm = g.object.getWorldPosition(new THREE.Vector3())
  return `tapado por ${mat?.name || g.object.type} (${linaje.join(' < ')}) geo=${(g.object as THREE.Mesh).geometry?.type} en ${pm.toArray().map((n2) => n2.toFixed(2)).join(',')} a ${g.distance.toFixed(2)} m`
}

/* ------------------------------------------------------------------ reporte */

export interface Paso {
  disco: string
  paso: string
  ok: boolean
  detalle?: string
  cpu: number
  /** cuantos cuadros del paso pasaron de 33 ms, y cuantos hubo */
  lentos: number
  cuadros: number
  /** programas de shader compilados durante el paso */
  prog: number
  /** texturas que se subieron a la placa durante el paso */
  tex: number
}

export interface Reporte {
  pasos: Paso[]
  fallos: Paso[]
  errores: string[]
  peorCuadro: number
  discos: number
  segundos: number
}

let reporte: Reporte | null = null
let corriendo = false

/*
  Se cuentan los PROGRAMAS y las TEXTURAS de cada paso, y no es un adorno.

  Un cuadro de un segundo y medio puede ser dos cosas muy distintas: compilar shaders
  o subir texturas a la placa. Las dos se arreglan precalentando, pero precalentando
  COSAS DISTINTAS, y sin el contador uno elige por corazonada. En la ronda 13 el tiron
  de 115 ms al abrir el apoyabrazos parecia compilacion y los contadores dijeron
  110 -> 110 programas y 138 -> 140 texturas: era subir el arte de los discos. Se
  arreglo en diez minutos porque el numero dijo donde mirar.
*/
let progAntes = 0
let texAntes = 0

function contadores() {
  const info = ctx?.gl.info
  return {
    prog: info?.programs?.length ?? 0,
    tex: info?.memory.textures ?? 0,
  }
}

function anotar(pasos: Paso[], disco: string, paso: string, ok: boolean, detalle?: string) {
  const m = metro.lee()
  const c = contadores()
  pasos.push({
    disco,
    paso,
    ok,
    detalle,
    cpu: m.cpu,
    lentos: m.lentos,
    cuadros: m.cuadros,
    prog: c.prog - progAntes,
    tex: c.tex - texAntes,
  })
  progAntes = c.prog
  texAntes = c.tex
  metro.reset()
}

const S = () => useStore.getState()

/* ------------------------------------------------------- el recorrido de uno */

async function unDisco(pasos: Paso[], id: string, titulo: string) {
  const anota = (p: string, ok: boolean, d?: string) => anotar(pasos, titulo, p, ok, d)

  // --- 1. inclinarse sobre el apoyabrazos
  S().mirar(null)
  if (S().consoleOpen) S().toggleConsole()
  await cuadro()
  metro.reset()

  await camaraQuieta()
  const t = await apuntar('tapa')
  if (!t) {
    anota('ver la tapa', false, 'la tapa no esta en pantalla')
    return
  }
  // --- 2. un clic: te inclina y la abre (ronda 19, decision de Santi)
  const hoverAntes = S().hover
  await clic(t.x, t.y)
  const okTapa = await hasta(() => S().foco === 'console' && S().consoleOpen, 2500)
  anota(
    'un clic en la tapa: foco y abre',
    okTapa,
    okTapa ? undefined : `clic en ${Math.round(t.x)},${Math.round(t.y)} hoverAntes=${hoverAntes} foco=${S().foco} open=${S().consoleOpen}`,
  )
  if (!S().consoleOpen) return

  // --- 3. sacar el disco de la fila
  await camaraQuieta()
  await esperarBlanco('disco', id, 3000)
  const d = await apuntar('disco', id)
  if (!d) {
    anota('ver el disco en la fila', false, 'no aparece o queda fuera de pantalla')
    return
  }
  /*
    HASTA TRES INTENTOS, Y SE ANOTA CUANTOS HICIERON FALTA.
 
    La fila de lomos esta apretada y cada caja se LEVANTA un poco cuando el cursor la
    toca, asi que entre el momento en que se apunta y el momento en que se hace clic
    el blanco se movio: en la corrida de los 19 discos, uno —Amor Amarillo— devolvio
    el de al lado, Oktubre. Una persona en ese caso suelta, mira y vuelve a hacer
    clic, y la prueba hace lo mismo.
 
    Lo que NO se hace es dar el paso por bueno sin mirar: se anota en que intento
    salio. Si algun dia esto empieza a necesitar dos o tres intentos seguido, el
    reporte lo va a decir y va a ser un problema de la fila, no de la prueba.
  */
  let intentos = 0
  let elegido = ''
  for (let i = 1; i <= 3; i++) {
    intentos = i
    const p = i === 1 ? d : await apuntar('disco', id)
    if (!p) break
    await clic(p.x, p.y)
    await hasta(() => S().view === 'inspect' && !!S().inspectId, 2000)
    elegido = S().inspectId ?? ''
    if (elegido === id) break
    if (elegido) S().stopInspect()
    // la fila no deja agarrar enseguida de guardar una caja (GRACIA_FILA_MS, Console.tsx)
    await dormir(elegido ? 1000 : 200)
  }
  anota(
    'clic en el disco: a la mano',
    elegido === id,
    elegido === id
      ? intentos > 1
        ? `al intento ${intentos}`
        : undefined
      : `salio ${elegido || 'ninguno'}`,
  )
  if (S().inspectId !== id) return

  // --- 4. abrir la caja
  await camaraQuieta()
  await esperarBlanco('caja', undefined, 2000)
  const caja = (await apuntar('caja')) ?? aPantalla(INSPECT_ANCHOR)
  await dobleClic(caja.x, caja.y)
  anota('doble clic: abre la caja', await hasta(() => S().caseOpen, 2500))

  // --- 5. agarrar el disco: UN clic (doc 09, A3)
  await camaraQuieta()
  const dd = await apuntarDisco()
  if (!dd) {
    anota('ver el disco en la caja', false, 'no se encuentra')
    return
  }
  await mover(dd.x, dd.y)
  await cuadro()
  anota('cartel: Click to take the disc', S().hover === 'Click to take the disc', S().hover ?? 'sin cartel')
  await clic(dd.x, dd.y)
  anota('un clic en el disco: a la mano', await hasta(() => S().discoEnMano, 2000))

  // --- 6. llevarlo a la ranura y soltarlo
  if (!S().discoEnMano) {
    anota('llevar el disco', false, 'nunca quedo en la mano')
    return
  }
  await camaraQuieta()
  const tiro = await llevarALaRanura(dd)
  anota(
    'soltar en la ranura: entra',
    await hasta(() => S().loadedId === id, 2500),
    `${S().loadedId ?? 'vacio'} (a ${tiro.dist} de la ranura, entra con <0.17)`,
  )
  if (S().loadedId !== id) return

  // --- 7. READING y que suene
  anota('READING', S().leyendo, S().leyendo ? undefined : 'no paso por leyendo')
  anota('arranca solo', await hasta(() => !S().leyendo && S().playing, 6000))
  // doc 10, D3: la camara no vuelve sola a la vista de manejo
  anota('se queda mirando la radio', S().foco === 'radio', `foco=${S().foco}`)

  // --- 8. siguiente y anterior. Los botones solo responden con el equipo enfocado
  S().mirar('radio')
  await camaraQuieta()
  const i0 = S().trackIndex
  let b = await apuntarConPaciencia('boton', 'next')
  if (b) {
    await clic(b.x, b.y)
    anota('siguiente tema', await hasta(() => S().trackIndex !== i0, 1500), `${i0} -> ${S().trackIndex}`)
  } else anota('siguiente tema', false, 'no se pudo apuntar: ' + porQueNo('boton', 'next') + ` foco=${S().foco}`)

  b = await apuntarConPaciencia('boton', 'prev')
  if (b) {
    // el equipo vuelve al principio del tema si pasaron mas de 3 s: se fuerza a 0
    S().setElapsed(0)
    const i1 = S().trackIndex
    await clic(b.x, b.y)
    anota('tema anterior', await hasta(() => S().trackIndex !== i1, 1500), `${i1} -> ${S().trackIndex}`)
  } else anota('tema anterior', false, 'no se pudo apuntar: ' + porQueNo('boton', 'prev'))

  /*
    --- 9. volumen con la perilla

    Se gira con la RUEDA, que es lo que dice el cartelito del equipo ("scroll for
    volume"). La prueba usa el gesto que la escena ofrece, no el que a uno le
    gustaria que ofreciera: si manana la perilla tambien se arrastra, se agrega otro
    paso, pero una prueba que falla porque probo un gesto que nadie implemento no
    esta midiendo la escena, esta midiendo mi expectativa.
  */
  const vol0 = S().volume
  const per = await apuntarConPaciencia('perilla')
  if (per) {
    await mover(per.x, per.y)
    for (let i = 0; i < 3; i++) await rueda(per.x, per.y, -120)
    anota(
      'subir el volumen',
      await hasta(() => S().volume > vol0 + 0.01, 1500),
      `${vol0.toFixed(2)} -> ${S().volume.toFixed(2)}`,
    )
    const vol1 = S().volume
    for (let i = 0; i < 3; i++) await rueda(per.x, per.y, 120)
    anota(
      'bajar el volumen',
      await hasta(() => S().volume < vol1 - 0.01, 1500),
      `${vol1.toFixed(2)} -> ${S().volume.toFixed(2)}`,
    )
  } else {
    anota('volumen con la perilla', false, 'no se pudo apuntar: ' + porQueNo('perilla'))
  }

  /*
    --- 10. expulsar (doc 09, A5): el disco sale a medias y SE QUEDA asomando. No
    vuelve solo a ningun lado; el display dice NO DISC.
  */
  const e = await apuntarConPaciencia('boton', 'eject')
  if (e) {
    await clic(e.x, e.y)
    anota('expulsar', await hasta(() => S().loadedId === null, 2000), S().loadedId ?? 'vacio')
  } else {
    anota('expulsar', false, 'no se pudo apuntar: ' + porQueNo('boton', 'eject'))
    return
  }
  await dormir(1500)
  anota(
    'queda asomado en la ranura',
    S().enRanura === id && !!buscar('disco-ranura', id),
    `enRanura=${S().enRanura} visible=${!!buscar('disco-ranura', id)}`,
  )
  anota('display: NO DISC', S().power && !S().loadedId && !S().leyendo, `power=${S().power}`)

  // --- 11. un clic en el disco asomado: vuelve a su caja, la caja a la consola (A6)
  const asoma = await apuntarConPaciencia('disco-ranura', id)
  if (!asoma) {
    anota('sacar el disco asomado', false, 'no se pudo apuntar: ' + porQueNo('disco-ranura', id))
    return
  }
  await mover(asoma.x, asoma.y)
  await cuadro()
  anota('cartel: Click to take it out', S().hover === 'Click to take it out', S().hover ?? 'sin cartel')
  await clic(asoma.x, asoma.y)
  anota(
    'clic en el disco asomado: vuelve a su caja',
    await hasta(() => S().enRanura === null && S().view === 'cabin' && S().inspectId === null, 2000),
    `enRanura=${S().enRanura} view=${S().view}`,
  )
  await hasta(() => !buscar('disco-ranura', id), 1500)
  anota('la ranura queda vacia', !buscar('disco-ranura', id) && !S().loadedId)
}

/* --------------------------------------------------------- casos de error */

async function casosDeError(pasos: Paso[]) {
  const anota = (p: string, ok: boolean, d?: string) => anotar(pasos, 'casos de error', p, ok, d)
  const id = ALBUMS[0].id

  const alEstadoDeArrastre = async (): Promise<Punto | null> => {
    S().mirar(null)
    if (!S().consoleOpen) S().toggleConsole()
    S().inspect(id)
    await cuadro()
    S().toggleCase()
    await dormir(120)
    await camaraQuieta()
    const dd = await apuntarDisco()
    if (!dd) return null
    await clic(dd.x, dd.y)
    await hasta(() => S().discoEnMano, 1500)
    return dd
  }

  // a. soltar el clic FUERA de la ventana
  let dd = await alEstadoDeArrastre()
  if (dd && S().discoEnMano) {
    soltar('pointerdown', dd.x, dd.y, { buttons: 1 })
    await cuadro()
    soltar('pointermove', dd.x + 40, dd.y - 30, { buttons: 1 })
    await cuadro()
    // el puntero sale de la ventana y se suelta afuera: solo llega el blur
    window.dispatchEvent(new Event('blur'))
    /*
      Ronda 19 (doc 08, B4): el disco no se cae ni desaparece. Vuelve a la mano —sigue
      en la mano y en cuadro— y no entra, porque nadie lo solto sobre la ranura.
    */
    await dormir(700)
    anota(
      'soltar el clic fuera de la ventana: vuelve a la mano',
      S().discoEnMano && S().loadedId === null && discoEnCuadro().ok,
      `discoEnMano=${S().discoEnMano} loadedId=${S().loadedId} ${discoEnCuadro().detalle}`,
    )
  } else anota('soltar el clic fuera de la ventana', false, 'no se pudo llegar al arrastre')

  // b. cambiar de pestana a mitad del arrastre
  S().stopInspect()
  await dormir(100)
  dd = await alEstadoDeArrastre()
  if (dd && S().discoEnMano) {
    soltar('pointerdown', dd.x, dd.y, { buttons: 1 })
    await cuadro()
    const r = aPantalla(RANURA)
    soltar('pointermove', r.x, r.y, { buttons: 1 })
    await cuadro()
    // la pagina se esconde JUSTO encima de la ranura: no tiene que entrar
    Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true })
    document.dispatchEvent(new Event('visibilitychange'))
    await dormir(900)
    // sigue en la mano y NO entro: esconder la pagina no es soltar
    const ok = S().discoEnMano && S().loadedId === null
    Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true })
    document.dispatchEvent(new Event('visibilitychange'))
    anota('cambiar de pestana a mitad del arrastre', ok, `loadedId=${S().loadedId}`)
  } else anota('cambiar de pestana a mitad del arrastre', false, 'no se pudo llegar al arrastre')

  // b2. el disco en la mano no sale nunca del cuadro, y soltarlo lejos lo devuelve
  S().stopInspect()
  await dormir(100)
  dd = await alEstadoDeArrastre()
  if (dd && S().discoEnMano) {
    /*
      Mientras la camara viaja a la radio, y despues llevando el puntero a las cuatro
      esquinas y a los bordes: la esfera del disco tiene que quedar adentro del cuadro
      (doc 08, B1, con un 10 % de margen; se tolera un 2 % por el atraso).
    */
    let peor = 0
    let detalle = ''
    for (let i = 0; i < 60; i++) {
      await cuadro()
      const e = discoEnCuadro()
      if (e.exceso > peor) {
        peor = e.exceso
        detalle = 'viajando: ' + e.detalle
      }
    }
    const r = ctx!.canvas.getBoundingClientRect()
    const puntos = [
      [2, 2], [r.width - 2, 2], [r.width - 2, r.height - 2], [2, r.height - 2],
      [r.width / 2, 2], [r.width - 2, r.height / 2], [r.width / 2, r.height - 2], [2, r.height / 2],
    ]
    for (const [x, y] of puntos) {
      soltar('pointermove', x, y, { buttons: 0 })
      for (let i = 0; i < 25; i++) {
        await cuadro()
        const e = discoEnCuadro()
        if (e.exceso > peor) {
          peor = e.exceso
          detalle = `puntero en ${x | 0},${y | 0}: ` + e.detalle
        }
      }
    }
    anota('el disco en la mano nunca sale del cuadro', peor <= 0.02, `exceso ${peor.toFixed(3)} ${detalle}`)

    // soltar lejos de la ranura: vuelve a la mano, quieto abajo a la derecha
    soltar('pointerdown', 40, 40, { buttons: 1 })
    soltar('pointerup', 40, 40, { buttons: 0 })
    await dormir(900)
    const m = discoEnCuadro()
    anota(
      'soltar lejos de la ranura: vuelve a la mano',
      S().discoEnMano && S().loadedId === null && m.ok && m.ndc.x > 0.2 && m.ndc.y < -0.15,
      `discoEnMano=${S().discoEnMano} ndc=${m.ndc.x.toFixed(2)},${m.ndc.y.toFixed(2)}`,
    )

    // guardarlo: la rueda hacia atras lo devuelve a su caja
    await rueda(40, 40, 120)
    anota(
      'rueda hacia atras: el disco vuelve a su caja',
      await hasta(() => !S().discoEnMano && S().view === 'cabin', 1500),
      `discoEnMano=${S().discoEnMano} view=${S().view}`,
    )
  } else anota('el disco en la mano nunca sale del cuadro', false, 'no se pudo llegar al arrastre')

  /*
    b3. doc 09, A3: UN clic saca el disco. Un doble clic sobre el disco tambien lo
    saca (el primer clic) y NO cierra la caja detras; y girar la caja arrastrando y
    soltar encima del disco no lo saca: eso es un arrastre, no un clic.
  */
  S().stopInspect()
  await dormir(100)
  S().mirar(null)
  if (!S().consoleOpen) S().toggleConsole()
  S().inspect(id)
  await cuadro()
  S().toggleCase()
  await dormir(120)
  await camaraQuieta()
  let p = await apuntarDisco()
  if (p) {
    soltar('pointerdown', p.x - 60, p.y, { buttons: 1 })
    for (let i = 1; i <= 6; i++) {
      soltar('pointermove', p.x - 60 + i * 10, p.y, { buttons: 1 })
      await cuadro()
    }
    soltar('pointerup', p.x, p.y, { buttons: 0 })
    ctx!.canvas.dispatchEvent(
      new MouseEvent('click', {
        clientX: ctx!.canvas.getBoundingClientRect().left + p.x,
        clientY: ctx!.canvas.getBoundingClientRect().top + p.y,
        bubbles: true,
        cancelable: true,
        composed: true,
        button: 0,
      }),
    )
    await dormir(300)
    anota('girar la caja y soltar sobre el disco: no lo saca', !S().discoEnMano && S().caseOpen, `discoEnMano=${S().discoEnMano}`)
  } else anota('girar la caja y soltar sobre el disco', false, 'no se encuentra el disco')
  // el arrastre giro la caja: se la vuelve a poner derecha, como al agarrarla
  {
    const w = window as unknown as Record<string, { yaw: number; pitch: number }>
    if (w.__rotInspect) Object.assign(w.__rotInspect, { yaw: -0.5, pitch: 0.22 })
    if (w.__velInspect) Object.assign(w.__velInspect, { yaw: 0, pitch: 0 })
  }
  await dormir(300)
  await camaraQuieta()
  p = await apuntarDisco()
  if (p) {
    await dobleClic(p.x, p.y)
    await dormir(300)
    anota(
      'doble clic en el disco: a la mano, la caja sigue abierta',
      S().discoEnMano && S().caseOpen,
      `discoEnMano=${S().discoEnMano} caseOpen=${S().caseOpen}`,
    )
  } else anota('doble clic en el disco', false, 'no se encuentra el disco')

  // c. clics rapidos seguidos sobre la tapa
  S().stopInspect()
  S().mirar(null)
  if (S().consoleOpen) S().toggleConsole()
  const t = await apuntar('tapa')
  if (t) {
    for (let i = 0; i < 8; i++) await clic(t.x, t.y)
    await dormir(400)
    const s = S()
    /*
      Lo que se prueba es que NO SE ROMPA, no en que estado termino.
 
      Ocho clics seguidos sobre una tapa que se abre y se cierra pueden terminar
      razonablemente abierta o cerrada —depende de cual de los ocho cayo mientras la
      tapa estaba a mitad de camino y el blanco se habia corrido—, y las dos son
      respuestas correctas. Lo que no puede pasar es quedar con un disco pegado a la
      mano, o mirando una caja que nadie agarro, o con la escena a medio camino entre
      dos estados.
    */
    anota(
      'ocho clics rapidos en la tapa',
      !s.discoEnMano && (s.inspectId ? s.view === 'inspect' : s.view === 'cabin'),
      `foco=${s.foco} abierta=${s.consoleOpen} inspect=${s.inspectId}`,
    )
  } else anota('ocho clics rapidos en la tapa', false, 'la tapa no esta en pantalla')

  // d. doble clic en mitad de una transicion
  S().mirar(null)
  if (S().consoleOpen) S().toggleConsole()
  const t2 = await apuntar('tapa')
  if (t2) {
    await clic(t2.x, t2.y) // arranca la transicion a la consola
    await cuadro()
    await dobleClic(t2.x, t2.y) // y encima, un doble clic
    await dormir(600)
    const s = S()
    anota(
      'doble clic durante la transicion',
      !s.discoEnMano && (s.view === 'cabin' || !!s.inspectId),
      `foco=${s.foco} abierta=${s.consoleOpen} view=${s.view}`,
    )
  } else anota('doble clic durante la transicion', false, 'la tapa no esta en pantalla')

  // e. el mouse rapido por la ranura, los botones y la tapa (doc 08, A4)
  S().stopInspect()
  S().setDiscoEnMano(false)
  if (S().consoleOpen) S().toggleConsole()
  /*
    Lo que se mira: que nunca haya MAS DE UN objeto prendido a la vez —el que se va se
    apaga, no se queda prendido junto al nuevo— y que al irse a un lugar vacio el
    contorno y el cartel se vayan solos. La alineacion del contorno con el objeto no
    se puede ver desde aca; se midio aparte (LOG, ronda 19).
  */
  let vistos = 0
  let dobles = 0
  for (const pose of ['radio', null] as const) {
    S().mirar(pose)
    await camaraQuieta()
    const blancos: [string, string?][] =
      pose === 'radio'
        ? [['ranura'], ['boton', 'play'], ['boton', 'next'], ['perilla'], ['boton', 'prev'], ['boton', 'eject']]
        : [['tapa']]
    for (let vuelta = 0; vuelta < 4; vuelta++) {
      for (const [m, id] of blancos) {
        const p = blanco(m, id)
        if (!p) continue
        vistos++
        await mover(p.x, p.y)
        await cuadro()
        if (lucesPrendidas() > 1) dobles++
      }
    }
  }
  const c = document.querySelector('canvas')!.getBoundingClientRect()
  await mover(c.left + 4, c.top + 4)
  await hasta(() => !hayContorno() && !S().hover, 2500)
  anota(
    'mouse rapido por ranura, botones y tapa',
    vistos > 8 && dobles === 0 && !hayContorno() && !S().hover,
    `vistos=${vistos} dobles=${dobles} contorno=${hayContorno()} (${quienTieneContorno()}) cartel=${S().hover}`,
  )

  /*
    f. doc 09, B: el interruptor de la luz, encastrado en el lateral del hueco. Con el
    apoyabrazos enfocado: cartel, contorno, y un clic que prende y otro que apaga.
  */
  S().mirar('console')
  if (!S().consoleOpen) S().toggleConsole()
  await camaraQuieta()
  const sw = await apuntarConPaciencia('interruptor')
  if (sw) {
    const antes = S().luzConsola
    await mover(sw.x, sw.y)
    await cuadro()
    anota(
      'interruptor: cartel y contorno',
      /Turn the light/.test(S().hover ?? '') && (await hasta(() => hayContorno(), 1000)),
      `cartel=${S().hover} contorno=${hayContorno()}`,
    )
    await clic(sw.x, sw.y)
    anota('interruptor: un clic cambia la luz', await hasta(() => S().luzConsola !== antes, 1000), `luz=${S().luzConsola}`)
    await clic(sw.x, sw.y)
    anota('interruptor: otro clic la vuelve', await hasta(() => S().luzConsola === antes, 1000), `luz=${S().luzConsola}`)
  } else anota('interruptor', false, 'no se pudo apuntar: ' + porQueNo('interruptor'))

  /*
    g. LA RUEDA COMO ZOOM (pedido despues del doc 09): arriba te acerca a lo que
    señalas, abajo te aleja del todo. Un gesto hace una sola cosa: la rafaga de un
    panel tactil se simula con seis eventos seguidos, y entre gesto y gesto se deja
    la pausa que los separa (ver ui/rueda.ts).
  */
  const rafaga = async (p: { x: number; y: number }, dy: number, n = 1) => {
    for (let i = 0; i < n; i++) await rueda(p.x, p.y, dy)
    await dormir(320)
  }
  S().stopInspect()
  if (S().consoleOpen) S().toggleConsole()
  S().mirar(null)
  await camaraQuieta()
  const sobreEquipo = await apuntarSiguiendo('boton', 'play')
  await dormir(320)
  if (sobreEquipo) {
    await rafaga(sobreEquipo, -120, 6)
    anota('rueda arriba sobre el equipo: te acerca', await hasta(() => S().foco === 'radio', 1000), `foco=${S().foco}`)
    await camaraQuieta()
    const per = await apuntarConPaciencia('perilla')
    if (per) {
      const v0 = S().volume
      await rafaga(per, 120, 3)
      anota(
        'rueda sobre la perilla: volumen, no zoom',
        S().foco === 'radio' && S().volume < v0 - 0.01,
        `foco=${S().foco} volumen ${v0.toFixed(2)} -> ${S().volume.toFixed(2)}`,
      )
    } else anota('rueda sobre la perilla: volumen, no zoom', false, 'no se pudo apuntar: ' + porQueNo('perilla'))
    const boton = await apuntarConPaciencia('boton', 'next')
    if (boton) {
      await rafaga(boton, 120, 6)
      anota('rueda abajo: se aleja de la radio', await hasta(() => S().foco === null, 1000), `foco=${S().foco}`)
    } else anota('rueda abajo: se aleja de la radio', false, 'no se pudo apuntar: ' + porQueNo('boton', 'next'))
  } else anota('rueda arriba sobre el equipo: te acerca', false, 'el puntero no alcanzo al equipo')

  /*
    Doc 10, D3: con la radio enfocada, un clic afuera te aleja, y un clic sobre el
    frente del equipo que no le pega a ningun boton NO. Se busca un punto donde no haya
    nada que responda (sin cartel): el techo, arriba a la izquierda.
  */
  S().mirar('radio')
  await camaraQuieta()
  {
    const c = document.querySelector('canvas')!.getBoundingClientRect()
    let afuera: { x: number; y: number } | null = null
    for (const [fx, fy] of [[0.08, 0.08], [0.5, 0.05], [0.15, 0.5], [0.9, 0.08]]) {
      const q = { x: c.width * fx, y: c.height * fy }
      await mover(q.x, q.y)
      await cuadro()
      await cuadro()
      if (!S().hover) {
        afuera = q
        break
      }
    }
    if (afuera) {
      await clic(afuera.x, afuera.y)
      anota('clic afuera: se aleja de la radio', await hasta(() => S().foco === null, 1000), `foco=${S().foco}`)
    } else anota('clic afuera: se aleja de la radio', false, 'no hubo un punto sin nada que responda')
  }

  await camaraQuieta()
  const tapaR = await apuntarConPaciencia('tapa')
  if (tapaR) {
    await rafaga(tapaR, -120, 6)
    anota(
      'rueda arriba sobre la tapa: te inclina y la abre',
      await hasta(() => S().foco === 'console' && S().consoleOpen, 1000),
      `foco=${S().foco} abierta=${S().consoleOpen}`,
    )
    await camaraQuieta()
    const c = document.querySelector('canvas')!.getBoundingClientRect()
    await rafaga({ x: c.width / 2, y: c.height / 2 }, 120, 6)
    anota(
      'rueda abajo: cierra el apoyabrazos y se aleja, de una',
      await hasta(() => S().foco === null && !S().consoleOpen, 1000),
      `foco=${S().foco} abierta=${S().consoleOpen}`,
    )
  } else anota('rueda arriba sobre la tapa: te inclina y la abre', false, 'no se pudo apuntar: ' + porQueNo('tapa'))

  // limpieza
  S().stopInspect()
  S().setDiscoEnMano(false)
  if (S().consoleOpen) S().toggleConsole()
  S().mirar(null)
}

/* ------------------------------------------------- cambiar de disco sonando */

async function cambiarSonando(pasos: Paso[]) {
  const anota = (p: string, ok: boolean, d?: string) => anotar(pasos, 'cambio en caliente', p, ok, d)
  const a = ALBUMS[0].id
  const b = ALBUMS[1].id
  S().load(a)
  await hasta(() => !S().leyendo && S().playing, 6000)
  if (S().loadedId !== a) {
    anota('poner el primero', false, S().loadedId ?? 'vacio')
    return
  }
  anota('poner el primero', true)
  // y ahora el segundo, SIN expulsar
  S().inspect(b)
  await cuadro()
  S().toggleCase()
  await dormir(120)
  await camaraQuieta()
  const dd = await apuntarDisco()
  if (!dd) {
    anota('agarrar el segundo', false, 'no se encuentra el disco')
    return
  }
  await clic(dd.x, dd.y)
  anota('agarrar el segundo', await hasta(() => S().discoEnMano, 1500))
  await camaraQuieta()
  const tiro = await llevarALaRanura(dd)
  anota(
    'cambiar de disco sin expulsar',
    await hasta(() => S().loadedId === b, 3000),
    `${S().loadedId ?? 'vacio'} (a ${tiro.dist})`,
  )
  anota('y arranca', await hasta(() => !S().leyendo && S().playing, 6000))

  /*
    Doc 09, A7: con un disco expulsado y asomando, se puede elegir y poner otro. El
    que asomaba vuelve a su caja solo.
  */
  S().eject()
  await hasta(() => S().loadedId === null, 1500)
  S().inspect(a)
  await cuadro()
  S().toggleCase()
  await dormir(120)
  await camaraQuieta()
  const d2 = await apuntarDisco()
  if (!d2) {
    anota('poner otro con uno asomando', false, 'no se encuentra el disco')
    S().eject()
    return
  }
  await clic(d2.x, d2.y)
  await hasta(() => S().discoEnMano, 1500)
  await camaraQuieta()
  await llevarALaRanura(d2)
  anota(
    'poner otro con uno asomando: entra y el otro vuelve a su caja',
    await hasta(() => S().loadedId === a && S().enRanura === a, 3000),
    `loadedId=${S().loadedId} enRanura=${S().enRanura}`,
  )
  S().eject()
  await dormir(200)
  S().sacarDeRanura()
}

/* --------------------------------------------------------------- el programa */

/*
  CON `?auto=1` LA PRUEBA NO MIDE NADA, y por eso se niega a correr.

  `auto` saltea el precalentado entero (ver scene/Precalentar.tsx, que lo dice con
  todas las letras: "el precio es que con esta bandera las transiciones tienen el
  tiron que el bloque F vino a sacar"). Una prueba que mide cuadros lentos sobre una
  escena sin precalentar esta midiendo el tiron que el proyecto YA resolvio, y lo
  peor es que lo esconde: los tirones que SI quedan se pierden entre los otros.

  Costo real de equivocarse: una ronda entera persiguiendo un cuadro de 900 ms al
  entrar a mirar un disco. Con el precalentado hecho son 25.

  Esperar a que `started` se prenda es lo mismo que espera un jugador: el logo se
  levanta cuando el precalentado termino.
*/
async function esperarLaEscena() {
  if (new URLSearchParams(location.search).has('auto')) {
    throw new Error(
      'la prueba no corre con ?auto=1: esa bandera saltea el precalentado y los ' +
        'cuadros lentos que mida son los del arranque, no los de la escena',
    )
  }
  const limite = performance.now() + 60000
  while (!S().started && performance.now() < limite) await dormir(200)
  if (!S().started) throw new Error('la escena no termino de cargar en 60 s')
  // la carga ya no se va sola: espera el clic en "enjoy the rain.", que es el primer
  // paso de la prueba (ver `entrada`)
}

/*
  LA ENTRADA: LAS TRES FRASES, LA PUERTA Y LA LLUVIA.

  La pantalla de carga dice que hacer ("grab a cd. press play. enjoy the rain.") y la
  ultima frase es la puerta: hasta el clic no se entra y NADA suena (el navegador no
  deja sonar sin un gesto, y la lluvia no tiene que arrancar sola). Se mide:

    - que esten las tres frases, en orden y visibles;
    - que antes del clic no exista siquiera el audio;
    - que la ultima quede como invitacion cuando termina la carga;
    - que el clic entre a la escena (la carga se va);
    - que la lluvia arranque, y desde el silencio: con el fundido a medio camino al
      principio y entera a los 2 s.

  El contexto de audio solo corre si la pagina ya tuvo un gesto de verdad. Corriendo la
  prueba por CDP con `userGesture` lo tiene; si no, el paso lo dice en el detalle.
*/
async function entrada(pasos: Paso[]) {
  const anota = (p: string, ok: boolean, d?: string) => anotar(pasos, 'entrada', p, ok, d)
  const frases = () =>
    [...document.querySelectorAll<HTMLElement>('.cargando .frase')].map((e) => ({
      t: (e.textContent ?? '').trim(),
      o: Number(getComputedStyle(e).opacity),
    }))
  const todas = () => {
    const f = frases()
    return f.length === 3 && f.every((x) => x.o > 0.95)
  }
  await hasta(todas, 10000, 100)
  const f = frases()
  anota(
    'las tres frases, en orden',
    f.map((x) => x.t).join(' ') === 'grab a cd. press play. enjoy the rain.' && todas(),
    f.map((x) => `"${x.t}" ${x.o.toFixed(2)}`).join(' · ') || 'no estan',
  )

  const antes = audio.estadoLluvia()
  anota('nada suena antes del clic', antes.contexto === 'sin-contexto' && !antes.sonando, JSON.stringify(antes))

  const enEspera = await hasta(() => !!document.querySelector('.cargando[data-fase="espera"]'), 10000, 50)
  const puerta = document.querySelector<HTMLButtonElement>('.cargando .frase-puerta')
  anota(
    'enjoy the rain. queda como puerta',
    enEspera && !!puerta && !puerta.disabled && getComputedStyle(puerta).cursor === 'pointer',
    puerta ? `fase=${document.querySelector('.cargando')?.getAttribute('data-fase')} cursor=${getComputedStyle(puerta).cursor}` : 'no hay boton',
  )
  if (!puerta) return

  const r = puerta.getBoundingClientRect()
  const ev = { bubbles: true, cancelable: true, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2, button: 0 }
  puerta.dispatchEvent(new PointerEvent('pointerdown', { ...ev, pointerType: 'mouse', isPrimary: true }))
  puerta.dispatchEvent(new PointerEvent('pointerup', { ...ev, pointerType: 'mouse', isPrimary: true }))
  puerta.click()
  anota(
    'el clic entra a la escena',
    (await hasta(() => !document.querySelector('.cargando'), 3500, 50)) && S().adentro,
    document.querySelector('.cargando') ? 'la carga sigue ahi' : undefined,
  )

  const arranco = await hasta(() => audio.estadoLluvia().sonando, 6000, 20)
  const alArrancar = audio.estadoLluvia()
  await dormir(2300)
  const despues = audio.estadoLluvia()
  anota(
    'la lluvia arranca, desde el silencio, en 2 s',
    arranco && alArrancar.contexto === 'running' && alArrancar.entrada < 0.6 && despues.entrada > 0.99,
    `al arrancar ${JSON.stringify(alArrancar)} · a los 2,3 s ${JSON.stringify(despues)}`,
  )
  // un respiro despues del precalentado: deja que el ultimo lote termine de asentarse
  await dormir(600)
}

/*
  LAS PISTAS APARECEN (doc 13, C).

  Va PRIMERO, antes de que la prueba toque nada: cualquier clic o rueda simulada cuenta
  como un gesto y reinicia el contador de inactividad. Sin tocar nada, a los 6 s tiene
  que salir el cartel del apoyabrazos; con la consola abierta y la luz apagada, el LED
  de la tecla tiene que respirar. Las dos estuvieron rotas sin que nada lo dijera
  (ver LOG, ronda 25): por eso se miden.
*/
async function pistas(pasos: Paso[]) {
  const anota = (p: string, ok: boolean, d?: string) => anotar(pasos, 'pistas', p, ok, d)
  S().mirar(null)
  if (S().consoleOpen) S().toggleConsole()
  reiniciarPistas()
  contarDesdeAhora()
  // lo que el metro junto antes es el precalentado y la carga, no la escena
  await cuadro()
  metro.reset()
  const c = contadores()
  progAntes = c.prog
  texAntes = c.tex
  const t0 = performance.now()
  const okA = await hasta(() => pista.alfa > 0.5 && /armrest/i.test(pista.texto), 9000, 50)
  anota(
    'sin tocar nada, sale "Open the armrest"',
    okA,
    okA ? `a los ${((performance.now() - t0) / 1000).toFixed(1)} s` : `alfa=${pista.alfa} hover=${S().hover} view=${S().view}`,
  )
  S().mirar('console')
  if (!S().consoleOpen) S().toggleConsole()
  const t1 = performance.now()
  const okT = await hasta(() => senalPistas.tecla > 0.3, 6000, 50)
  anota(
    'con la consola abierta, respira la tecla de la luz',
    okT,
    okT ? `a los ${((performance.now() - t1) / 1000).toFixed(1)} s` : `led=${senalPistas.tecla} luz=${S().luzConsola}`,
  )
  S().toggleConsole()
  S().mirar(null)
  reiniciarPistas()
  await dormir(400)
}

export async function correr(): Promise<Reporte> {
  if (corriendo) throw new Error('ya esta corriendo')
  await esperarLaEscena()
  corriendo = true
  errores.length = 0
  const c0 = contadores()
  progAntes = c0.prog
  texAntes = c0.tex
  const t0 = performance.now()
  const pasos: Paso[] = []

  try {
    await entrada(pasos)
    await pistas(pasos)
    const lista = ALBUMS.slice(0, CUANTOS_DISCOS)
    for (const a of lista) {
      await unDisco(pasos, a.id, `${a.artist} — ${a.title}`)
      // entre disco y disco, la escena vuelve a cero
      S().stopInspect()
      S().eject()
      S().setDiscoEnMano(false)
      if (S().consoleOpen) S().toggleConsole()
      S().mirar(null)
      await dormir(150)
    }
    await cambiarSonando(pasos)
    await casosDeError(pasos)
  } catch (e) {
    pasos.push({
      disco: '(la prueba)',
      paso: 'excepcion',
      ok: false,
      detalle: String(e).slice(0, 300),
      cpu: 0,
      lentos: 0,
      cuadros: 0,
      prog: 0,
      tex: 0,
    })
  }

  corriendo = false
  reporte = {
    pasos,
    fallos: pasos.filter((p) => !p.ok),
    errores: [...errores],
    peorCuadro: pasos.reduce((m, p) => Math.max(m, p.cpu), 0),
    discos: Math.min(CUANTOS_DISCOS, ALBUMS.length),
    segundos: +((performance.now() - t0) / 1000).toFixed(1),
  }
  return reporte
}

export function ultimoReporte() {
  return reporte
}

/* ------------------------------------------------------------------ enganche */

export function instalarPrueba() {
  if (!PRUEBA_FLUJO || typeof window === 'undefined') return
  engancharErrores()
  const w = window as unknown as Record<string, unknown>
  w.__prueba = {
    correr,
    reporte: ultimoReporte,
    blanco,
    metro,
    discos: CUANTOS_DISCOS,
    listo: () => !!ctx,
  }
}
