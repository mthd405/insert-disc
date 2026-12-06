import { BlendFunction, Effect } from 'postprocessing'
import * as THREE from 'three'
import { dibujarMascara, hayContorno } from '../scene/HoverMask'

/**
 * El contorno de lo que estás señalando.
 *
 * Punto E3 del documento. La referencia es cómo lo resuelve basement
 * (`src/components/routing-element/frag.glsl` de su sitio), y el documento pide
 * REIMPLEMENTARLO, no copiarlo. Lo que se toma de ahí es la idea, que es buena y vale
 * decir por qué:
 *
 * Un hover tiene que avisar sin tapar. Lo habitual —pintar el objeto de otro color,
 * subirle el brillo— compite con la escena: en una cabina a oscuras, aclarar una tapa
 * la saca del cuadro. Lo que hace basement es lo contrario: no toca el objeto, le pone
 * ENCIMA una marca que se lee como marca. Un filo finito en el borde y un rayado
 * diagonal flojo adentro. El rayado es la parte inteligente: va en coordenadas de
 * PANTALLA, así que no sigue la superficie, no tiene perspectiva y no se puede
 * confundir con textura del objeto. Se lee como una capa de interfaz apoyada sobre la
 * imagen, que es exactamente lo que es.
 *
 * Lo que cambia acá, porque el documento lo pide y porque corresponde:
 *
 *   - El contorno sigue el PERÍMETRO del objeto, no un rectángulo. Sale de la máscara
 *     de `scene/HoverMask.tsx`, que dibuja la silueta de lo señalado.
 *   - Los colores son los de la escena. Blanco puro sobre una cabina de noche bajo un
 *     farol de sodio es un agujero: se lee a elemento de otro programa. El filo va de
 *     un blanco cálido muy tenue, el mismo lado del espectro que todo lo que ilumina
 *     adentro del auto.
 *
 * Los números son los de la referencia porque están bien elegidos y no hay razón para
 * mover lo que funciona: borde de 1,3 px al 20 % y rayado al 15 %, con el paso de las
 * diagonales en 0,006 del ancho de pantalla.
 */

const fragmentShader = /* glsl */ `
uniform sampler2D uMask;
uniform vec2  uTexel;     // tamano de un texel de la mascara, en UV
uniform float uFuerza;    // el fundido de entrada y salida, de 0 a 1
uniform float uAspecto;   // ancho / alto
uniform float uDpr;       // pixeles de dibujo por pixel de CSS

/*
  El borde sale del GRADIENTE de la mascara, no de su contorno.

  Comparar el valor de un pixel con el de sus vecinos a 1,3 px da una franja encendida
  justo donde la mascara pasa de 0 a 1, o sea sobre el perimetro, y de ancho constante
  en PIXELES sin importar el tamano del objeto en pantalla. Un contorno sacado de la
  geometria tendria que engordar y adelgazar con la distancia; este no.

  Las cuatro muestras en cruz alcanzan: la mascara es una silueta solida, no tiene
  detalle fino que una diagonal pueda encontrar y la cruz no.
*/
float borde(vec2 uv, float centro){
  /*
    El 1,3 esta en PIXELES DE CSS, no de buffer, asi que se multiplica por el dpr.

    Sin eso el filo adelgaza cuando sube la resolucion: a dpr 2 un contorno de "1,3
    px" mide 0,65 px de los que uno ve, y un trazo de medio pixel no se lee mas
    nitido, se lee mas debil y titila al moverse. El grosor aparente de una marca de
    interfaz tiene que ser el mismo en cualquier pantalla.
  */
  vec2 d = uTexel * 1.3 * uDpr;
  float s = 0.0;
  s = max(s, abs(centro - texture2D(uMask, uv + vec2( d.x, 0.0)).r));
  s = max(s, abs(centro - texture2D(uMask, uv + vec2(-d.x, 0.0)).r));
  s = max(s, abs(centro - texture2D(uMask, uv + vec2(0.0,  d.y)).r));
  s = max(s, abs(centro - texture2D(uMask, uv + vec2(0.0, -d.y)).r));
  return s;
}

void mainImage(const in vec4 inputColor, const in vec2 uv, out vec4 outputColor){
  if (uFuerza < 0.002) {
    outputColor = inputColor;
    return;
  }

  float m = texture2D(uMask, uv).r;
  float filo = borde(uv, m);

  /*
    EL RAYADO, Y ES ACA DONDE ESTABA EL ESCALONADO.

    La x se multiplica por el aspecto para que las lineas salgan a 45 grados de
    verdad: sin eso, en una pantalla apaisada quedan tumbadas. Eso no cambia.

    Lo que estaba mal era el antialias. El ancho de la linea se escribia en fraccion
    del paso —0,17 a 0,05— y el paso medía unos nueve pixeles de buffer, asi que la
    transicion del smoothstep caia dentro de UN pixel: el borde de cada diagonal se
    resolvia a ojo de rasterizador y salia escalonado. Y como son cientos de lineas
    juntas, el escalon no se ve como un canto sino como un moire: el rayado deja de
    leerse a lineas y pasa a leerse a trama gris de baja resolucion. Eso es lo que
    Santi ve mal, y no mejora subiendo la resolucion, porque el problema escala con
    ella.

    La solucion es la de siempre para un patron procedural: medir CUANTO AVANZA el
    patron en un pixel —eso es fwidth— y suavizar exactamente esa distancia. Asi la
    linea tiene el mismo canto a cualquier dpr y en cualquier pantalla, y no hay
    frecuencia que se pueda meter entre dos pixeles.

    De paso el paso se abre de 0,006 a 0,0105 del ancho (de 8,6 a 15 px de CSS). A
    nueve pixeles las lineas estaban tan juntas que se tocaban, que es la otra mitad
    de por que se leian como trama y no como rayado.
  */
  float paso = 0.0105;
  float u = (uv.x * uAspecto + uv.y) / paso;
  // 0 en el centro de la linea, 0.5 en el medio del hueco
  float t = abs(fract(u) - 0.5);
  float w = fwidth(u) * 0.6;
  // 1,6 px de CSS de ancho sobre un paso de 15: 0,053 de media anchura
  float lineas = 1.0 - smoothstep(0.053 - w, 0.053 + w, t);

  // el blanco calido de la cabina, no blanco puro
  vec3 tinte = vec3(1.0, 0.93, 0.84);

  float alfa = (filo * 0.20 + m * lineas * 0.15) * uFuerza;
  outputColor = vec4(mix(inputColor.rgb, tinte, clamp(alfa, 0.0, 1.0)), inputColor.a);
}
`

export class ContornoEffect extends Effect {
  constructor() {
    super('ContornoEffect', fragmentShader, {
      blendFunction: BlendFunction.NORMAL,
      uniforms: new Map<string, THREE.Uniform>([
        ['uMask', new THREE.Uniform(null)],
        ['uTexel', new THREE.Uniform(new THREE.Vector2(1 / 320, 1 / 180))],
        ['uFuerza', new THREE.Uniform(0)],
        ['uAspecto', new THREE.Uniform(16 / 9)],
        ['uDpr', new THREE.Uniform(1)],
      ]),
    })
  }

  /** la camara de la escena, la misma con la que el compositor dibuja el cuadro */
  camara: THREE.Camera | null = null
  /** el target y el material de la mascara, de `useHoverMask` */
  mascara: { rt: THREE.WebGLRenderTarget; mat: THREE.ShaderMaterial } | null = null
  /** para capturas: deja los fundidos quietos */
  congelar = false

  /*
    Corre durante el render del compositor, despues de todos los useFrame: la camara
    ya se movio, InspectView y HeadUnit ya pusieron sus objetos. Dibujar la mascara
    ACA es lo que hace que el contorno nunca se separe del objeto. Ver HoverMask.tsx.
  */
  update(renderer: THREE.WebGLRenderer, _input: THREE.WebGLRenderTarget, dt?: number) {
    if (!this.camara || !this.mascara) return
    dibujarMascara(renderer, this.camara, this.mascara.rt, this.mascara.mat, dt ?? 1 / 60, this.congelar)
    // la fuerza va en la mascara; el uniform solo dice si hay algo que mirar
    this.uniforms.get('uFuerza')!.value = hayContorno() ? 1 : 0
  }

  set mask(t: THREE.Texture | null) {
    this.uniforms.get('uMask')!.value = t
  }

  set fuerza(v: number) {
    this.uniforms.get('uFuerza')!.value = v
  }

  /**
   * El tamaño del render target de la máscara, EN PÍXELES DE DIBUJO.
   *
   * No en píxeles de CSS, que es como venía: la máscara se compara contra el buffer
   * del compositor, que va a `dpr` veces la medida de CSS. Con el número de CSS, a
   * dpr 2 la máscara tenía la mitad de la resolución del cuadro —un cuarto de los
   * píxeles— y el contorno salía de un gradiente muestreado a esa grilla gruesa. Por
   * eso el contorno se veía pixelado mientras el resto de la escena no.
   */
  setMaskSize(w: number, h: number, dpr = 1) {
    ;(this.uniforms.get('uTexel')!.value as THREE.Vector2).set(1 / Math.max(1, w), 1 / Math.max(1, h))
    this.uniforms.get('uAspecto')!.value = w / Math.max(1, h)
    this.uniforms.get('uDpr')!.value = dpr
  }
}
