import { useFrame, useThree } from '@react-three/fiber'
import { useMemo, useRef } from 'react'
import * as THREE from 'three'

/**
 * Máscara de lluvia: dónde hay vidrio, de verdad.
 *
 * El problema que resuelve: antes la lluvia se decidía por PROFUNDIDAD — todo lo que
 * estuviera a más de 1.15 m de los ojos recibía gotas. Suena razonable hasta que te
 * acordás de que el tablero no termina a 1.15 m: la capota del instrumental y el
 * fondo del tablero se van más lejos que eso, así que se mojaban. Y al revés, un auto
 * que pasa cerca por la ventanilla podía quedar del lado seco.
 *
 * La distancia nunca fue la pregunta correcta. La pregunta es "entre este píxel y yo,
 * ¿hay un vidrio?", y eso solo lo sabe el vidrio.
 *
 * Cómo funciona: los vidrios viven en una capa aparte y se renderizan solos, con un
 * material que escribe dos cosas en un render target de media resolución:
 *
 *   R = 1 donde hay vidrio
 *   G = a qué distancia está ese vidrio, en metros
 *
 * Con eso el pase de lluvia hace la comparación completa: hay gotas solo si hay vidrio
 * Y ADEMÁS lo que se ve en ese píxel está más lejos que el vidrio. Esa segunda parte
 * es la que impide que llueva sobre el espejo retrovisor o el pilar A, que están
 * delante del parabrisas.
 *
 * Y además de dónde hay vidrio, entrega DÓNDE SOBRE EL VIDRIO: en los canales B y A
 * va la coordenada de superficie en metros. Eso es lo que permite que las gotas estén
 * pegadas al parabrisas en vez de a la pantalla.
 *
 * La diferencia salta a la vista en cuanto se mueve la cámara. Calculadas en espacio
 * de pantalla, las gotas se deslizan con la mirada y el cerebro las lee al instante
 * como suciedad en el lente —porque es lo único que se comporta así—. Pegadas al
 * vidrio se quedan donde están, y al girar la cabeza las ves pasar por delante de lo
 * que hay detrás, que es lo que de verdad pasa.
 *
 * Es barato: son cuatro o cinco planos, no la escena entera.
 */

/** los vidrios viven acá y en ningún otro lado */
export const GLASS_LAYER = 2

const maskVert = /* glsl */ `
varying float vDist;
varying vec2 vSurf;
varying float vVertical;
void main() {
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  vDist = -mv.z;               // distancia a la cámara, en metros
  /*
    Coordenada SOBRE EL VIDRIO, en metros. Viene ya en metros desde la UV: cada
    plano de vidrio trae sus UV escaladas a su tamano real (ver planoDeVidrio en
    Glass.tsx). Antes el tamano era un uniform, y eso no podia funcionar: el pase
    usa UN material para todos los vidrios, asi que el parabrisas y las ventanillas
    compartian medidas aunque midan cosas distintas.
  */
  vSurf = uv;

  /*
    Cuan VERTICAL es este vidrio, sacado de su propia normal en el mundo.

    Hace falta porque el agua no se comporta igual en los dos: en un parabrisas
    inclinado la gota se queda pegada y solo de a ratos arranca a bajar; en una
    ventanilla vertical escurre enseguida, en hilos largos que el viento cruza en
    diagonal. Un vidrio vertical tiene la normal horizontal (n.y = 0) y uno acostado
    la tiene apuntando al cielo, asi que 1 - abs(n.y) lo dice solo, sin tener que
    marcar cada malla a mano.
  */
  vec3 nw = normalize(mat3(modelMatrix) * normal);
  vVertical = 1.0 - abs(nw.y);
  gl_Position = projectionMatrix * mv;
}
`

const maskFrag = /* glsl */ `
varying float vDist;
varying vec2 vSurf;
varying float vVertical;
void main() {
  /*
    R lleva dos cosas a la vez: que hay vidrio, y cuan vertical es. Por eso va de
    0.5 a 1.0 y nunca vale poco: cualquier valor por encima de 0.25 es vidrio, y lo
    que sobra de 0.5 es la verticalidad. Los otros tres canales ya estaban ocupados
    (distancia y coordenada de superficie) y agregar un render target entero para
    un solo numero no se justificaba.
  */
  gl_FragColor = vec4(0.5 + 0.5 * vVertical, vDist, vSurf.x, vSurf.y);
}
`

export function useRainMask() {
  const size = useThree((s) => s.size)

  const { rt, mat } = useMemo(() => {
    const rt = new THREE.WebGLRenderTarget(2, 2, {
      // hace falta coma flotante: en G va una distancia en metros, no un color
      type: THREE.HalfFloatType,
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      depthBuffer: true,
      generateMipmaps: false,
    })
    const mat = new THREE.ShaderMaterial({
      vertexShader: maskVert,
      fragmentShader: maskFrag,
      uniforms: {},
      side: THREE.DoubleSide,
      // el vidrio no escribe profundidad en la escena, pero acá sí: es lo único que hay
      depthWrite: true,
      depthTest: true,
      fog: false,
    })
    return { rt, mat }
  }, [])

  useMemo(() => {
    // media resolución: la máscara es suave, no necesita cada píxel
    rt.setSize(Math.max(2, Math.floor(size.width / 2)), Math.max(2, Math.floor(size.height / 2)))
  }, [rt, size.width, size.height])

  /*
    Prioridad negativa para que corra ANTES que el EffectComposer, que se adueña del
    loop de render con prioridad positiva. Si corriera después, el pase de lluvia
    leería la máscara del frame anterior y las gotas irían un frame atrasadas.
  */
  /*
    LAS LUCES TAMBIEN VIVEN EN LA CAPA DEL VIDRIO (optimizacion, pedido de Santi:
    "que se pueda usar en cualquier computadora").

    three.js elige las luces de cada render por las capas de la camara. Este pase mira
    solo la capa del vidrio, asi que veia CERO luces, y el render siguiente, el de la
    escena, las nueve de siempre: el estado de luces cambiaba dos veces por cuadro, y
    con cada cambio three revisa el programa de CADA material (getParameters,
    getProgram). Era el 17 % del procesador. Con las luces tambien en esta capa los
    dos renders ven las mismas y la revision no pasa: el procesador por cuadro bajo de
    6,5 a 5,3 ms. A la mascara no le cambia nada: su material no usa luces.

    Las luces se montan y desmontan (las del apoyabrazos, la guantera, el trafico), asi
    que se repasan una vez por segundo y no una sola vez al arrancar.
  */
  const repaso = useRef(0)
  useFrame(({ gl, scene, camera }) => {
    if (repaso.current-- <= 0) {
      repaso.current = 60
      scene.traverse((o) => {
        if ((o as THREE.Light).isLight && !o.layers.isEnabled(GLASS_LAYER)) o.layers.enable(GLASS_LAYER)
      })
    }
    const prevRT = gl.getRenderTarget()
    const prevOverride = scene.overrideMaterial
    const prevLayers = camera.layers.mask
    const prevBg = scene.background
    const prevClear = new THREE.Color()
    gl.getClearColor(prevClear)
    const prevAlpha = gl.getClearAlpha()

    scene.overrideMaterial = mat
    scene.background = null
    camera.layers.set(GLASS_LAYER)

    gl.setRenderTarget(rt)
    gl.setClearColor(0x000000, 1)
    gl.clear(true, true, true)
    gl.render(scene, camera)

    gl.setRenderTarget(prevRT)
    gl.setClearColor(prevClear, prevAlpha)
    scene.overrideMaterial = prevOverride
    scene.background = prevBg
    camera.layers.mask = prevLayers
  }, -1)

  return rt.texture
}

/**
 * Marca una malla como vidrio: la saca de la capa por defecto y la pone en la del
 * vidrio. La cámara principal tiene las dos habilitadas, así que se sigue viendo
 * normalmente; el pase de máscara es el único que mira esta capa sola.
 */
export function markAsGlass(obj: THREE.Object3D | null) {
  if (!obj) return
  obj.traverse((o) => o.layers.set(GLASS_LAYER))
}
