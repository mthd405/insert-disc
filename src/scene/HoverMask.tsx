import { useFrame, useThree } from '@react-three/fiber'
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
 * El mecanismo es el mismo que el de `RainMask.tsx` —capa aparte, material de
 * reemplazo, un render extra chiquito— porque ya está probado y no hay motivo para
 * inventar otro.
 *
 * CUÁNTO CUESTA: un render de UN objeto a un cuarto de resolución. Cuando no hay nada
 * señalado ni siquiera eso: se limpia el target y se sale.
 */

/** la capa donde vive, por un rato, lo que estás señalando */
export const CAPA_SENALADO = 3

let senalado: THREE.Object3D | null = null

/**
 * Marca un objeto como señalado, o limpia.
 *
 * Trabaja sobre CAPAS y no sobre una lista: así el pase de máscara no tiene que saber
 * nada del objeto —le alcanza con pedirle a la cámara que mire esa capa— y el objeto
 * se sigue dibujando normalmente en la escena, porque tiene las dos.
 */
export function marcarSenalado(obj: THREE.Object3D | null) {
  if (senalado === obj) return
  if (senalado) senalado.traverse((o) => o.layers.disable(CAPA_SENALADO))
  senalado = obj
  if (senalado) senalado.traverse((o) => o.layers.enable(CAPA_SENALADO))
}

/** ¿hay algo señalado? lo usa el pase para saber si tiene que aparecer o irse */
export function haySenalado() {
  return senalado !== null
}

/*
  A mano desde la consola, en desarrollo, y por una razón que costó rato entender.

  `senalado` es una variable de MÓDULO. Si uno la toca desde la consola con un
  `import('/src/scene/HoverMask.tsx')`, lo que recibe no es necesariamente el módulo que
  está usando la aplicación: en cuanto hubo una recarga en caliente, Vite sirve el
  módulo con otra URL (`?t=…`) y conviven dos copias, cada una con SU variable. Uno
  marca un objeto en una copia y el pase lee la otra, que sigue vacía. Desde afuera eso
  se ve igual que un efecto que no anda.

  Colgándolo del window desde adentro, la consola toca siempre la copia viva.
*/
if (import.meta.env.DEV && typeof window !== 'undefined') {
  const w = window as unknown as Record<string, unknown>
  w.__marcarSenalado = marcarSenalado
  w.__haySenalado = haySenalado
}

const vertSilueta = /* glsl */ `
void main(){
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`

const fragSilueta = /* glsl */ `
void main(){
  gl_FragColor = vec4(1.0);
}
`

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
        GRADIENTE de esa mascara, de modo que un escalon duro da un contorno duro —y
        encima, al estar la mascara a menor resolucion que la pantalla, el escalon
        venia agrandado—. Eso es el "se ve el escalonado".

        Con cuatro muestras por pixel el borde deja de ser 0 o 1 y pasa a ser COBERTURA:
        un pixel que la silueta cruza por la mitad vale 0,5. El gradiente de eso es
        suave, y el contorno sale con el canto limpio sin tener que desenfocarlo —que
        era la otra salida y es peor, porque un contorno desenfocado se lee a sombra.
      */
      samples: 4,
    })
    const mat = new THREE.ShaderMaterial({
      vertexShader: vertSilueta,
      fragmentShader: fragSilueta,
      side: THREE.DoubleSide,
      depthWrite: true,
      depthTest: true,
      fog: false,
    })
    return { rt, mat }
  }, [])

  /*
    RESOLUCION COMPLETA, Y COMPLETA ES LA DEL BUFFER, NO LA DE CSS.

    Esto estuvo mal dos veces, y la segunda es mas interesante que la primera.

    La primera: el target estaba a un cuarto, con el argumento de que la mascara no se
    ve y de ella solo sale un borde de un pixel. El argumento es falso y se nota, porque
    el borde se saca del GRADIENTE de la mascara: su ancho y su nitidez son los de la
    mascara, no los de la pantalla.

    La segunda: se subio a `size`, que en R3F son PIXELES DE CSS. El compositor dibuja
    a `size * dpr`. Mientras el dpr efectivo era 1,25 la diferencia se disimulaba; en
    cuanto el presupuesto de pixeles lo llevo a 2, la mascara quedo con LA MITAD de la
    resolucion lineal del cuadro —un cuarto de los pixeles— y el escalonado volvio,
    peor que antes. Arreglar el dpr de la escena empeoro el contorno, que es el tipo de
    cosa que solo se encuentra mirando.

    Cuesta un render de UN objeto, sin texturas, con un shader de dos lineas. Es de lo
    mas barato que hace esta escena, y cuando no hay nada señalado ni siquiera se hace.
  */
  useMemo(() => {
    rt.setSize(
      Math.max(2, Math.floor(size.width * dpr)),
      Math.max(2, Math.floor(size.height * dpr)),
    )
  }, [rt, size.width, size.height, dpr])

  /*
    El render target a mano en desarrollo. No es para ver la mascara: es para poder
    LEERLA. Con la silueta exacta de un objeto en pixeles se puede medir su brillo sin
    confundirlo con lo que tiene detras, que es justo el problema del punto F1 —el
    acrilico es transparente, asi que un farol de la calle se cuela a traves de el y
    parece brillo del CD.
  */
  useMemo(() => {
    if (import.meta.env.DEV && typeof window !== 'undefined') {
      ;(window as unknown as Record<string, unknown>).__mascaraRT = rt
    }
  }, [rt])

  // prioridad negativa: antes del compositor, igual que la máscara de lluvia
  useFrame(({ gl, scene, camera }) => {
    const prevRT = gl.getRenderTarget()
    const prevOverride = scene.overrideMaterial
    const prevLayers = camera.layers.mask
    const prevBg = scene.background
    const prevClear = new THREE.Color()
    gl.getClearColor(prevClear)
    const prevAlpha = gl.getClearAlpha()

    gl.setRenderTarget(rt)
    gl.setClearColor(0x000000, 1)
    gl.clear(true, true, true)

    /*
      Si no hay nada señalado se limpia y se sale. Dibujar la escena entera con la
      cámara mirando una capa vacía costaría igual el recorrido del árbol, y el
      recorrido de este árbol no es gratis: son más de cuatro mil islas.
    */
    if (senalado) {
      scene.overrideMaterial = mat
      scene.background = null
      camera.layers.set(CAPA_SENALADO)
      gl.render(scene, camera)
      scene.overrideMaterial = prevOverride
      scene.background = prevBg
      camera.layers.mask = prevLayers
    }

    gl.setRenderTarget(prevRT)
    gl.setClearColor(prevClear, prevAlpha)
  }, -1)

  return rt.texture
}
