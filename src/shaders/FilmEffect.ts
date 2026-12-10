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
uniform float uTono;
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
  /*
    Ocho muestras y no dieciseis (ronda 23): el halo es un tinte ancho y suave, con el
    angulo sacudido por pixel; la mitad de las muestras deja un granulado que el grano
    de pelicula de abajo tapa, y el pase cuesta la mitad (1,3 ms a 7,8 Mpx).
  */
  for (int i = 0; i < 8; i++) {
    float fi = float(i);
    float ang = jitter + fi * 2.39996;        // angulo aureo: espiral sin patron
    float rad = sqrt((fi + 0.5) / 8.0) * uRadius;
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
  /*
    Doc 11, punto 6: "sombras LEVEMENTE frias". Medido sobre la captura, las sombras
    salian en (11, 10, 20) de media: el azul al doble que el rojo, mas que leve. El
    cuadro de Jav ni siquiera las tiene frias (19, 8, 7). Se baja el tinte a dos
    tercios: siguen tirando al azul contra el sodio, sin pintar la cabina.
  */
  col += vec3(-0.0024, 0.0004, 0.0043) * sombra;

  /*
    EL CONTRASTE VA PRIMERO, Y ESE ORDEN NO ES UN DETALLE: ERA EL BUG.

    Estaba al reves —piso y despues contraste— y asi el piso no llegaba nunca a la
    pantalla. Las cuentas, sobre un pixel que sale negro del mapeo de tono:

        tinte de sombra   (-0.0035, 0.0005, 0.0065)
        piso              ( 0.0080, 0.0140, 0.0254)
        contraste x1.06   (-0.0213,-0.0152,-0.0032)   <- los tres NEGATIVOS

    Una ganancia del 6 % alrededor del 0.5 le resta 0.03 a todo lo que esta abajo, y
    el piso media 0.02. O sea que el piso se iba entero y ademas por debajo de cero:
    el 41 % del cuadro salia en RGB 0, con la puerta del conductor —un cuarto de la
    imagen, y lo que Santi ve por el rabillo del ojo— como un agujero sin nada.

    Puesto en este orden el piso es la ultima palabra sobre el negro, que es como
    funciona la pelicula: la densidad base esta FISICAMENTE debajo de la imagen y el
    contraste del copiado no la puede bajar.
  */
  /*
    RONDA 23: EL CONTRASTE VA EN ESPACIO PERCEPTUAL, NO EN LINEAL.

    Estaba como "(col - 0.5) * 1.06 + 0.5" sobre el buffer LINEAL. En lineal, 0,5 no
    es el gris medio (es casi blanco en pantalla), asi que el pivote quedaba arriba de
    toda la imagen y el contraste era, en la practica, una resta de 0,03 a cada pixel
    oscuro: todo lo que salia por debajo de ~47/255 en pantalla iba a negro. Eso es
    casi todo el interior. Medido sobre la misma toma, el pase de pelicula solo bajaba
    el brillo medio del interior de 23 a 13 y se comia el tablero, las puertas y la
    consola. Santi lo vio al prender y apagar pases: "con todos los pases todo se
    vuelve muy oscuro".

    Ahora el contraste se aplica sobre la raiz 2,2 (aproximadamente lo que ve el ojo)
    y se vuelve a lineal: el mismo 1,06, pero alrededor del gris medio de verdad. Las
    sombras bajan un poco en vez de desaparecer.
  */
  vec3 perc = pow(max(col, 0.0), vec3(1.0 / 2.2));
  perc = (perc - 0.5) * 1.06 + 0.5;
  /*
    LAS LUCES AL CALIDO: la otra mitad del viraje en dos tonos.

    De la caja de Monkey Island (thecurseofmonkeyisland.com), que de noche separa
    sombras frias y luces apenas calidas, y eso es lo que hace que todo se lea como
    UNA foto. Aca las sombras ya iban al azul (arriba); faltaban las luces. Se aplica
    en espacio perceptual y solo de los medios tonos altos para arriba: en lineal o
    desde abajo teniria la cabina entera, que es casi toda sombra (el mismo error que
    ya paso dos veces con el verde). Con ?tono=0 se apaga para comparar.
  */
  float lumPerc = dot(perc, vec3(0.2126, 0.7152, 0.0722));
  perc *= mix(vec3(1.0), vec3(1.0 + 0.05 * uTono, 1.0, 1.0 - 0.07 * uTono), smoothstep(0.3, 0.85, lumPerc));
  col = pow(max(perc, 0.0), vec3(2.2));

  /*
    Y aca se recortan los negativos, que es la otra mitad del mismo bug.

    El remapeo del piso es "piso + col * (1 - piso)": con "col" negativo RESTA, asi
    que un pixel que viene en -0.034 sale en -0.022 y la pantalla lo muestra en cero
    igual. Reordenar las dos lineas sin esto no cambiaba nada —medido: el 36 % del
    cuadro seguia en RGB <= 1—.

    Negativo no es un color, es un residuo de dos restas seguidas (el tinte frio de
    las sombras y la ganancia del contraste). En pelicula no existe: la densidad base
    es el minimo fisico y por debajo no hay nada que representar.
  */
  col = max(col, 0.0);

  /*
    El piso de negros es un REMAPEO, no un recorte.

    La primera version hacia max(col, piso) y eso aplasta: todo lo que estaba por
    debajo del piso queda exactamente igual, del mismo color, y el detalle de esa
    zona desaparece. La pelicula no recorta, comprime: el negro sube a un minimo y el
    resto se reacomoda manteniendo las proporciones.
  */
  /*
    EL PISO ESTA EN LUZ LINEAL, NO EN VALORES DE PANTALLA. Ese es el otro error que
    aparecio al destapar el primero, y es el que explica por que nadie lo noto.

    Este pase corre DENTRO del compositor, o sea sobre un buffer lineal; la curva sRGB
    se aplica despues, al presentar. Un 0.0115 lineal no sale en pantalla como 0.0115:
    sale como 0.078, que es RGB 20 sobre 255. Siete veces mas alto de lo que el numero
    aparenta.

    Medido: con el piso destapado y en 0.0115, el pixel mas oscuro del cuadro —la
    esquina, donde la vineta pega mas fuerte— marcaba 13,16,22, y la cabina entera
    quedaba lechosa, con la media del cuadro saltando de 25 a 41. De noche a nublado.

    Asi que el piso se divide por diez y se expresa en lo que de verdad es: la
    densidad base en LUZ. Estos tres numeros dan, ya pasados por sRGB, un negro de
    4,4,6 — azulado, con el grano encima, y lo bastante arriba de cero como para que
    la puerta del conductor y el techo dejen de ser un agujero sin dibujo.
  */
  // doc 11, 6: "negros levantados apenas". Un 40 % mas: el negro pasa de 4,4,6 a 5,6,7
  vec3 piso = vec3(0.0016, 0.0018, 0.0024) * uLift;
  col = piso + col * (1.0 - piso);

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

  /*
    Y el grano tampoco puede atravesar el piso.

    Su amplitud (+-0.0034 en luz) es mayor que el piso mismo (0.0011 a 0.0019), asi
    que en las zonas oscuras la mitad de los granos caia por debajo de cero: medido,
    el 20 % del cuadro volvia a RGB 0, repartido parejo por toda la imagen. Un grano
    recortado contra el cero no es grano, es sal y pimienta — pierde la mitad de su
    recorrido y deja pixeles muertos.

    La mitad del piso como minimo deja el negro mas oscuro posible en RGB 2,2,3 y no
    le toca nada al grano hacia arriba, que es donde se ve.
  */
  col = max(col, piso * 0.5);

  outputColor = vec4(col, inputColor.a);
}
`

export interface FilmOptions {
  halation?: number
  radius?: number
  grain?: number
  lift?: number
  /** cuanto van al calido las luces; 0 lo apaga */
  tono?: number
}

export class FilmEffect extends Effect {
  constructor({ halation = 1, radius = 0.035, grain = 0.03, lift = 1, tono = 1 }: FilmOptions = {}) {
    super('FilmEffect', fragmentShader, {
      blendFunction: BlendFunction.NORMAL,
      uniforms: new Map<string, THREE.Uniform>([
        ['uHalation', new THREE.Uniform(halation)],
        ['uRadius', new THREE.Uniform(radius)],
        ['uGrain', new THREE.Uniform(grain)],
        ['uLift', new THREE.Uniform(lift)],
        ['uTono', new THREE.Uniform(tono)],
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
    /*
      El grano se ata a la resolucion real: si no, cambia de tamano con la ventana. Y va
      a UN PIXEL (doc 10, A2): estaba en 0,8, o sea granos de un pixel y cuarto, que el
      muestreo partia en bloques de dos y se leian como ruido de sensor sobre las
      superficies lisas. La emulsion es mas fina que el pixel; lo mas fino que se
      puede dibujar es uno.
    */
    const gs = this.uniforms.get('uGrainScale')!.value as THREE.Vector2
    gs.set(w, h)
  }

  set halation(v: number) {
    this.uniforms.get('uHalation')!.value = v
  }
}
