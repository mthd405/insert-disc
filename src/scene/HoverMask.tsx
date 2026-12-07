import { useThree } from '@react-three/fiber'
import { useMemo } from 'react'
import * as THREE from 'three'

/**
 * La silueta de lo que estás señalando.
 *
 * Es la mitad de abajo del punto E3 del documento: el contorno del hover tiene que
 * seguir el PERÍMETRO del objeto —el del apoyabrazos, por ejemplo— y no un rectángulo
 * que lo encierre. Un rectángulo alrededor de una tapa curva dice "acá hay algo
 * clickeable"; el contorno de la tapa dice "esta tapa". Es la diferencia entre señalar
 * una región de la pantalla y señalar una cosa.
 *
 * Y la única forma de tener el perímetro de un objeto cualquiera, sin pedirle a nadie
 * que dibuje un contorno a mano por pieza, es dibujar ESE objeto solo y mirar dónde
 * quedó. Eso es esto: un render target chico donde se dibuja en blanco lo señalado y
 * negro todo lo demás. El pase de contorno después lee esa máscara, saca el borde de
 * la diferencia con los vecinos y raya el interior.
 *
 * Se dibuja dentro del pase de contorno (ver `dibujarMascara` y la nota de la ronda
 * 19 mas abajo), con la camara del mismo cuadro que la imagen final.
 *
 * CUÁNTO CUESTA: un render de UN objeto, sin texturas. Cuando no hay nada señalado ni
 * siquiera eso: se limpia el target y se sale.
 */

/*
  ===========================================================================
  RONDA 19 (doc 08, bloque A): LA MASCARA SIGUE AL OBJETO, SIN ESTELA
  ===========================================================================

  Antes la mascara se dibujaba en un useFrame de prioridad -1, o sea ANTES de que
  DriverCamera (prioridad 0) moviera la camara y antes de que InspectView y HeadUnit
  movieran sus objetos. Salia con la camara y las posiciones del cuadro anterior:
  durante cualquier movimiento quedaba corrida un cuadro, y eso se veia como estela o
  como un contorno en otro lugar. Y el fundido era UNO solo para todo: al cambiar
  rapido de objeto la fuerza venia de uno y la mascara era del otro.

  Ahora:
    1. La mascara se dibuja dentro del `update` del pase de contorno, que corre
       durante el render del compositor: despues de todos los useFrame, con la camara
       y las matrices del MISMO cuadro que la imagen final.
    2. Cada objeto señalado tiene su fuerza. El que se va se sigue dibujando en su
       posicion ACTUAL mientras se apaga; nunca hay una mascara congelada.
    3. La mascara guarda la fuerza en su valor (blanco = 1, gris = medio apagado), y
       se combinan con MAX: el viejo se apaga y el nuevo se prende, cada uno a su paso.
*/

interface Luz {
  obj: THREE.Object3D
  fuerza: number
  objetivo: number
  /** el objeto tenia su propio onPointerOut cuando se lo marco (ver `sinSalida`) */
  conSalida: boolean
}

/*
  DOC 12: EL CONTORNO QUE SE QUEDABA PRENDIDO.

  Varios objetos solo escuchan al puntero mientras estan activos: los botones, la
  ranura y la perilla del equipo, solo con el equipo enfocado. Si la camara se va
  mientras el puntero esta encima, React les saca los manejadores y el onPointerOut
  que apagaba el contorno ya no existe: el ultimo boton quedaba marcado para siempre.
  Aparecio al correr la camara 10 cm hacia adelante (doc 12, A): desde la pose nueva la
  prueba del flujo termina sobre un boton y no sobre la tapa.

  La regla va aca y no en cada boton: un objeto que tenia su onPointerOut cuando se lo
  marco y lo perdio, se apaga solo. Los que se marcan en nombre de otro (la tapa desde
  un disco, el disco asomado desde la ranura) no tienen manejador propio y no entran.
*/
type ConR3f = THREE.Object3D & { __r3f?: { handlers?: Record<string, unknown> } }
const tieneSalida = (o: THREE.Object3D) => !!(o as ConR3f).__r3f?.handlers?.onPointerOut

const luces: Luz[] = []

/** Marca un objeto como señalado, o limpia. El anterior se apaga solo. */
export function marcarSenalado(obj: THREE.Object3D | null) {
  for (const l of luces) l.objetivo = l.obj === obj ? 1 : 0
  if (obj && !luces.some((l) => l.obj === obj)) luces.push({ obj, fuerza: 0, objetivo: 1, conSalida: tieneSalida(obj) })
}

/*
  LATIDOS (doc 10, D1 y D2): el contorno de un objeto que nadie esta señalando sube y
  baja UNA vez, suave, para decir "esto se toca". Van aparte de `luces` porque no son
  hover: marcarSenalado apaga todo lo que no es el objeto señalado, y un latido no
  tiene que cortarse porque el puntero pase por otra cosa. En la mascara se combinan
  con MAX, igual que las luces: si el objeto ademas esta señalado, gana el mas fuerte.
*/
interface Latido {
  obj: THREE.Object3D
  t: number
  dur: number
  pico: number
}
const latidos: Latido[] = []

/** El contorno de `obj` late una vez: sube hasta `pico` y vuelve a cero en `dur` s. */
export function latir(obj: THREE.Object3D | null, dur = 1.8, pico = 0.75) {
  if (!obj || latidos.some((l) => l.obj === obj)) return
  latidos.push({ obj, t: 0, dur, pico })
}

/** ¿hay algo señalado (o apagándose)? */
export function haySenalado() {
  return luces.some((l) => l.objetivo > 0)
}

/** cuantos objetos quieren estar prendidos: nunca tendria que pasar de uno */
export function lucesPrendidas() {
  return luces.filter((l) => l.objetivo > 0).length
}

/** lo que se ve: algo prendido o algo que todavia no termino de apagarse */
export function hayContorno() {
  return luces.length > 0 || latidos.length > 0
}

/** para el detalle de la prueba del flujo: que objetos tienen contorno ahora */
export function quienTieneContorno() {
  const nombre = (o: THREE.Object3D) => o.name || o.parent?.name || o.type
  return [...luces.map((l) => nombre(l.obj)), ...latidos.map((l) => 'latido:' + nombre(l.obj))].join(',')
}

/*
  A mano desde la consola, en desarrollo, y por una razón que costó rato entender.

  El estado es de MÓDULO. Si uno lo toca desde la consola con un
  `import('/src/scene/HoverMask.tsx')`, lo que recibe no es necesariamente el módulo que
  está usando la aplicación: en cuanto hubo una recarga en caliente, Vite sirve el
  módulo con otra URL (`?t=…`) y conviven dos copias. Colgándolo del window desde
  adentro, la consola toca siempre la copia viva.
*/
if (import.meta.env.DEV && typeof window !== 'undefined') {
  const w = window as unknown as Record<string, unknown>
  w.__marcarSenalado = marcarSenalado
  w.__haySenalado = haySenalado
  w.__luces = luces
}

const vertSilueta = /* glsl */ `
void main(){
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`

const fragSilueta = /* glsl */ `
uniform float uFuerza;
void main(){
  gl_FragColor = vec4(uFuerza);
}
`

/** ¿se dibuja de verdad? un objeto con un ancestro oculto no tiene silueta */
function seVe(o: THREE.Object3D) {
  for (let p: THREE.Object3D | null = o; p; p = p.parent) if (!p.visible) return false
  return true
}

const guardados: [THREE.Mesh, THREE.Material | THREE.Material[]][] = []

/**
 * Avanza los fundidos y dibuja la mascara. La llama el pase de contorno desde su
 * `update`, o sea en el mismo cuadro y con la misma camara que la imagen final.
 */
export function dibujarMascara(
  gl: THREE.WebGLRenderer,
  camera: THREE.Camera,
  rt: THREE.WebGLRenderTarget,
  mat: THREE.ShaderMaterial,
  dt: number,
  congelado: boolean,
) {
  // los fundidos: sube rapido y baja un poco mas lento, cada uno por su cuenta
  if (!congelado) {
    for (const l of luces) {
      if (l.objetivo > 0 && l.conSalida && !tieneSalida(l.obj)) l.objetivo = 0
      const k = 1 - Math.pow(l.objetivo > l.fuerza ? 0.0005 : 0.004, Math.min(dt, 0.1))
      l.fuerza += (l.objetivo - l.fuerza) * k
    }
    for (let i = luces.length - 1; i >= 0; i--) {
      const l = luces[i]
      // apagado del todo, o desmontado de la escena: se va de la lista
      if ((l.objetivo === 0 && l.fuerza < 0.004) || !l.obj.parent) luces.splice(i, 1)
    }
    for (let i = latidos.length - 1; i >= 0; i--) {
      const l = latidos[i]
      l.t += Math.min(dt, 0.1)
      if (l.t >= l.dur || !l.obj.parent) latidos.splice(i, 1)
    }
  }

  const prevRT = gl.getRenderTarget()
  const prevClear = new THREE.Color()
  gl.getClearColor(prevClear)
  const prevAlpha = gl.getClearAlpha()
  const prevAutoClear = gl.autoClear

  gl.setRenderTarget(rt)
  gl.setClearColor(0x000000, 1)
  gl.clear(true, true, true)
  gl.autoClear = false

  // los latidos se dibujan como luces mas: una campana de seno, sube y baja
  const dibujar: { obj: THREE.Object3D; fuerza: number }[] = luces.slice()
  for (const l of latidos) {
    const x = Math.min(1, l.t / l.dur)
    dibujar.push({ obj: l.obj, fuerza: l.pico * Math.pow(Math.sin(Math.PI * x), 2) })
  }
  if (dibujar.length) {
    camera.updateMatrixWorld()
    for (const l of dibujar) {
      if (l.fuerza < 0.004 || !seVe(l.obj)) continue
      /*
        Se dibuja EL OBJETO, no la escena con una capa: renderer.render acepta
        cualquier Object3D y recorre solo ese subarbol. Mas barato que recorrer las
        cuatro mil islas de la escena una vez por objeto, y sin capas que mantener.
        Como no es una Scene, overrideMaterial no aplica: el material se cambia a mano.
      */
      l.obj.traverse((o) => {
        const m = o as THREE.Mesh
        if (m.isMesh) {
          guardados.push([m, m.material])
          m.material = mat
        }
      })
      mat.uniforms.uFuerza.value = l.fuerza
      mat.uniformsNeedUpdate = true
      gl.clearDepth()
      gl.render(l.obj, camera)
      for (const [m, orig] of guardados) m.material = orig
      guardados.length = 0
    }
  }

  gl.autoClear = prevAutoClear
  gl.setRenderTarget(prevRT)
  gl.setClearColor(prevClear, prevAlpha)
}

export function useHoverMask() {
  const size = useThree((s) => s.size)
  const dpr = useThree((s) => s.viewport.dpr)

  const { rt, mat } = useMemo(() => {
    const rt = new THREE.WebGLRenderTarget(2, 2, {
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      depthBuffer: true,
      generateMipmaps: false,
      /*
        MULTIMUESTREO, y es lo que saca el escalonado.

        La silueta sale de dibujar un objeto en blanco sobre negro, asi que su borde es
        un salto de 0 a 1: un escalon de un pixel, duro. El pase saca el contorno del
        GRADIENTE de esa mascara, de modo que un escalon duro da un contorno duro.
        Con cuatro muestras por pixel el borde pasa a ser COBERTURA y el gradiente es
        suave, sin tener que desenfocarlo.
      */
      samples: 4,
    })
    const mat = new THREE.ShaderMaterial({
      vertexShader: vertSilueta,
      fragmentShader: fragSilueta,
      uniforms: { uFuerza: { value: 1 } },
      side: THREE.DoubleSide,
      depthWrite: true,
      depthTest: true,
      fog: false,
      // el viejo apagandose y el nuevo prendiendose: gana el mas fuerte, sin sumarse
      blending: THREE.CustomBlending,
      blendEquation: THREE.MaxEquation,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneFactor,
    })
    return { rt, mat }
  }, [])

  /*
    RESOLUCION COMPLETA, Y COMPLETA ES LA DEL BUFFER (size * dpr), NO LA DE CSS: el
    borde se saca del gradiente de la mascara, asi que su nitidez es la de la mascara.
  */
  useMemo(() => {
    rt.setSize(
      Math.max(2, Math.floor(size.width * dpr)),
      Math.max(2, Math.floor(size.height * dpr)),
    )
  }, [rt, size.width, size.height, dpr])

  // a mano en desarrollo, para poder LEER la silueta (ver punto F1)
  useMemo(() => {
    if (import.meta.env.DEV && typeof window !== 'undefined') {
      ;(window as unknown as Record<string, unknown>).__mascaraRT = rt
    }
  }, [rt])

  return { rt, mat }
}
