import { useFrame, useThree } from '@react-three/fiber'
import { useMemo } from 'react'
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
uniform vec2 uSize;
void main() {
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  vDist = -mv.z;               // distancia a la cámara, en metros
  // Coordenada SOBRE EL VIDRIO, en metros. Es lo que permite que las gotas estén
  // pegadas al parabrisas y no a la pantalla: ver el comentario de abajo.
  vSurf = uv * uSize;
  gl_Position = projectionMatrix * mv;
}
`

const maskFrag = /* glsl */ `
varying float vDist;
varying vec2 vSurf;
void main() {
  gl_FragColor = vec4(1.0, vDist, vSurf.x, vSurf.y);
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
      uniforms: {
        // tamaño del parabrisas en metros, para pasar de UV a superficie real
        // el tamano REAL del parabrisas, en metros. Si no coincide con el plano,
        // las gotas salen de otro tamano del que deberian y el limpiaparabrisas
        // barre en el lugar equivocado.
        uSize: { value: new THREE.Vector2(1.41, 0.215) },
      },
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
  useFrame(({ gl, scene, camera }) => {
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
