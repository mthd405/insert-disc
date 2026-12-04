import { BlendFunction, Effect } from 'postprocessing'
import * as THREE from 'three'

/**
 * Halation y revelado de película.
 *
 * Dos cosas que hace una emulsión de verdad y ningún render hace solo.
 *
 * HALATION. En una película en color, la luz fuerte atraviesa la emulsión, rebota en
 * el dorso del soporte y vuelve a exponerla desde atrás. Como la capa roja es la más
 * profunda, lo que vuelve es rojo: por eso alrededor de cada luz intensa aparece un
 * halo rojizo que se derrama. En la Cinestill 800T es extremo, porque es una película
 * de cine a la que le sacaron la capa antihalo. Es exactamente lo que se ve en la
 * referencia: el cartel rojo no termina en su borde, sangra sobre el parabrisas y
 * tiñe media toma.
 *
 * REVELADO. Negros que no son negro: en película el negro absoluto no existe, siempre
 * hay un piso de densidad, y de noche con tungsteno ese piso tira a verde. Rojos
 * saturados, que es lo que hace la 800T con los neones. Y grano, que no es ruido
 * encima sino la estructura de la propia imagen.
 *
 * Va DESPUÉS del tone mapping, sobre valores ya comprimidos, porque es un proceso de
 * copia: le pasa a la imagen, no a la escena.
 */

const fragmentShader = /* glsl */ `
uniform float uHalation;
uniform float uRadius;
uniform float uGrain;
uniform float uLift;
uniform float uTime;
uniform vec2  uAspect;
uniform vec2  uGrainScale;

float hash12(vec2 p){
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

void mainImage(const in vec4 inputColor, const in vec2 uv, out vec4 outputColor){
  vec3 col = inputColor.rgb;

  /*
    Aca vivia una mascara de enfoque y se fue.

    La idea era buena en el papel —un negativo escaneado se enfoca siempre— pero el
    metodo tiene un costo que en esta imagen no se podia pagar: comparar el pixel
    con sus vecinos y exagerar la diferencia deja, de cada lado de un borde, una
    franja mas clara y otra mas oscura. En una foto con medios tonos eso se disimula.
    En una escena que es casi toda negro con unos pocos cantos encendidos, cada canto
    queda con una linea oscura pegada al lado, y el conjunto se lee a dibujo con
    contorno. Es exactamente la "doble linea" del volante.

    La nitidez de verdad no sale de un filtro de bordes. Sale de que la superficie
    tenga especular —un canto se lee porque devuelve luz, no porque alguien le
    dibujo una linea— y de que lo que esta fuera de foco lo este de verdad, para que
    por contraste lo enfocado se lea nitido. Las dos cosas estan arriba en la cadena,
    no aca.
  */

  /*
    El halo. Se muestrea en espiral alrededor del pixel y se queda solo con lo que
    es CÁLIDO Y BRILLANTE: un rojo oscuro no produce halación, hace falta que la luz
    sea fuerte. De ahi el producto entre "cuanto mas rojo que verde y azul" y el
    brillo. Los radios crecen hacia afuera para que el halo caiga como cae de verdad,
    denso cerca de la fuente y difuso lejos.
  */
  vec3 halo = vec3(0.0);
  float wsum = 0.0;
  /*
    La espiral se arranca en un angulo distinto en cada pixel. Sin eso, 24 muestras
    alrededor de una luz chica dejan 24 puntos y el halo se ve como una flor de
    lunares en vez de un halo.

    Y el radio es CHICO a proposito. La tentacion es agrandarlo para que el halo se
    derrame mas, pero 24 muestras repartidas en un radio grande quedan lejos unas de
    otras y el patron vuelve a verse. El derrame ancho ya lo hizo el bloom, que corre
    antes en la cadena: acá solo hay que tenir de rojo lo que el bloom ya esparcio.
  */
  float jitter = hash12(uv * 311.7) * 6.2831;
  for (int i = 0; i < 16; i++) {
    float fi = float(i);
    float ang = jitter + fi * 2.39996;        // angulo aureo: espiral sin patron
    float rad = sqrt((fi + 0.5) / 16.0) * uRadius;
    vec2 off = vec2(cos(ang), sin(ang)) * rad;
    off.x /= uAspect.x;
    vec3 sm = texture2D(inputBuffer, uv + off).rgb;
    float warm = max(0.0, sm.r - max(sm.g, sm.b) * 0.80);
    float bright = max(0.0, max(sm.r, max(sm.g, sm.b)) - 0.45);
    float w = 1.0 / (1.0 + rad * 44.0);
    halo += vec3(warm * bright) * w;
    wsum += w;
  }
  halo /= max(wsum, 0.0001);

  // el halo es rojo con una pizca de naranja, nunca blanco
  col += halo * uHalation * vec3(1.0, 0.30, 0.17);

  /*
    Revelado: las sombras van al AZUL, no al verde.

    Estaba en verde-cian (+0.0085 en G, que era el canal que mas subia) y eso pintaba
    de verde oliva el tablero entero. El error es de los mismos que ya aparecieron dos
    veces en este proyecto: un ajuste escrito pensando en una imagen con medios tonos,
    aplicado a una que es casi toda sombra. "Las sombras al verde" sobre una foto
    normal tinta un rincon; sobre esta escena tinta el 90 % del cuadro.

    Y el azul no es solo mas discreto, es el correcto: en las dos referencias de mood
    las sombras tiran a cian-azul contra las luces calidas, que es lo que hace una
    pelicula de tungsteno balanceada para luz de dia. Verde no aparece en ninguna.

    El umbral tambien baja de 0.30 a 0.16: con 0.30 "sombra" era practicamente toda
    la imagen.
  */
  float lum = dot(col, vec3(0.2126, 0.7152, 0.0722));
  float sombra = 1.0 - smoothstep(0.0, 0.16, lum);
  col += vec3(-0.0035, 0.0005, 0.0065) * sombra;

  /*
    El piso de negros es un REMAPEO, no un recorte.

    La primera version hacia max(col, piso) y eso aplasta: todo lo que estaba por
    debajo del piso queda exactamente igual, del mismo color, y el detalle de esa
    zona desaparece. En una escena que es casi toda sombra eso borro el volante
    entero. La pelicula no recorta, comprime: el negro sube a un minimo y el resto
    se reacomoda manteniendo las proporciones.
  */
  // el piso tambien se corrige: era el verde el canal mas alto
  vec3 piso = vec3(0.0115, 0.0135, 0.019) * uLift;
  col = piso + col * (1.0 - piso);

  // un toque de contraste despues del piso, para que no quede lechoso
  col = (col - 0.5) * 1.06 + 0.5;

  // los rojos se abren, el resto queda
  float rojo = smoothstep(0.04, 0.34, col.r - (col.g + col.b) * 0.5);
  col.r += rojo * 0.1;
  col.b -= rojo * 0.018;

  /*
    Grano. Se mueve cada cuadro y pesa mas en las sombras, como en la pelicula: en
    las luces la emulsion esta saturada y el grano se disimula. Un grano parejo en
    toda la imagen se lee a ruido de video.
  */
  float g = hash12(uv * uGrainScale + fract(uTime) * 713.0) - 0.5;
  // El peso hacia las sombras baja de 0.75 a 0.45. En pelicula el grano se ve mas
  // en las sombras, si, pero sobre una superficie oscura y lisa —el apoyabrazos, la
  // tapa de la consola— un grano muy cargado deja de leerse como emulsion y pasa a
  // leerse como ruido de sensor.
  col += g * uGrain * (0.3 + sombra * 0.45);

  outputColor = vec4(col, inputColor.a);
}
`

export interface FilmOptions {
  halation?: number
  radius?: number
  grain?: number
  lift?: number
}

export class FilmEffect extends Effect {
  constructor({ halation = 1, radius = 0.035, grain = 0.03, lift = 1 }: FilmOptions = {}) {
    super('FilmEffect', fragmentShader, {
      blendFunction: BlendFunction.NORMAL,
      uniforms: new Map<string, THREE.Uniform>([
        ['uHalation', new THREE.Uniform(halation)],
        ['uRadius', new THREE.Uniform(radius)],
        ['uGrain', new THREE.Uniform(grain)],
        ['uLift', new THREE.Uniform(lift)],
        ['uTime', new THREE.Uniform(0)],
        ['uAspect', new THREE.Uniform(new THREE.Vector2(1.78, 1))],
        ['uGrainScale', new THREE.Uniform(new THREE.Vector2(1280, 720))],
      ]),
    })
  }

  update(_r: THREE.WebGLRenderer, _b: THREE.WebGLRenderTarget, dt: number) {
    this.uniforms.get('uTime')!.value += dt
  }

  setSize(w: number, h: number) {
    const a = this.uniforms.get('uAspect')!.value as THREE.Vector2
    a.set(Math.max(1, w / h), 1)
    // el grano se ata a la resolucion real: si no, cambia de tamano con la ventana
    const gs = this.uniforms.get('uGrainScale')!.value as THREE.Vector2
    gs.set(w * 0.8, h * 0.8)
  }

  set halation(v: number) {
    this.uniforms.get('uHalation')!.value = v
  }
}
