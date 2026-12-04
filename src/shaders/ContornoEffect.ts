import { BlendFunction, Effect } from 'postprocessing'
import * as THREE from 'three'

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
uniform vec2  uTexel;     // tamano de un pixel en UV
uniform float uFuerza;    // el fundido de entrada y salida, de 0 a 1
uniform float uAspecto;   // ancho / alto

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
  vec2 d = uTexel * 1.3;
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
    El rayado, en coordenadas de pantalla.

    La x se multiplica por el aspecto para que las lineas salgan a 45 grados de
    verdad: sin eso, en una pantalla apaisada quedan tumbadas. El paso es 0,006 del
    ancho, o sea unas doce lineas por cada diez centimetros de pantalla.

    El ancho de la linea se escribe en fraccion del paso y no en pixeles para que el
    rayado no se cierre en una mancha gris cuando la pantalla es chica.
  */
  float paso = 0.006;
  float t = fract((uv.x * uAspecto + uv.y) / paso);
  float borde_linea = min(t, 1.0 - t);
  float lineas = smoothstep(0.17, 0.05, borde_linea);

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
      ]),
    })
  }

  set mask(t: THREE.Texture | null) {
    this.uniforms.get('uMask')!.value = t
  }

  set fuerza(v: number) {
    this.uniforms.get('uFuerza')!.value = v
  }

  /** el tamaño del render target de la máscara, que es un cuarto del de pantalla */
  setMaskSize(w: number, h: number) {
    ;(this.uniforms.get('uTexel')!.value as THREE.Vector2).set(1 / Math.max(1, w), 1 / Math.max(1, h))
    this.uniforms.get('uAspecto')!.value = w / Math.max(1, h)
  }
}
