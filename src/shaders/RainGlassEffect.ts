import { BlendFunction, Effect, EffectAttribute } from 'postprocessing'
import * as THREE from 'three'

/**
 * Lluvia sobre el parabrisas.
 *
 * Una gota no es una mancha: es una LENTE. Y una lente convergente mirando algo que
 * está lejos no lo desenfoca, lo da vuelta. Por eso en una foto de un parabrisas
 * mojado cada gota tiene adentro una miniatura invertida de la calle, y por eso un
 * farol detrás de una gota aparece como un punto nítido y brillante en vez de como
 * una mancha difusa. Esa inversión es la diferencia entre "vidrio sucio" y "vidrio
 * con agua", y es lo único que el ojo necesita para creerlo.
 *
 * Cómo se consigue: dentro de la gota la superficie es un casquete esférico, así que
 * la normal se inclina en proporción a la distancia al centro. Al refractar, el rayo
 * se desvía HACIA el centro; cuando esa desviación supera el radio de la gota, la
 * imagen que se ve adentro queda invertida. Alcanza con muestrear la imagen ya
 * renderizada en `uv - q * fuerza`, con q la posición normalizada dentro de la gota.
 *
 * El resto de lo que vende la toma:
 *
 * - Entre gota y gota el vidrio NO está limpio: hay una película de agua que difumina.
 *   Esa bruma es la que convierte la calle en manchones de luz, que es exactamente
 *   como se ve en las referencias: afuera no hay nada legible, hay bokeh.
 * - Las gotas son muchas y casi todas chiquitas. La distribución importa: con un
 *   tamaño medio parejo se lee a textura de videojuego. Van seis capas con grillas
 *   de escalas primas entre sí y cada una rotada, para que no se vea la cuadrícula.
 * - Cada gota tiene un punto especular. Es lo que las hace existir cuando lo que
 *   tienen detrás está oscuro.
 *
 * La máscara NO sale de la distancia. Sale de renderizar los vidrios solos en un
 * render target aparte (`scene/RainMask.tsx`), que entrega dónde hay vidrio y a qué
 * distancia está. Antes se usaba la profundidad —todo lo que estuviera a más de
 * 1.15 m se mojaba— y el tablero terminaba mojado, porque la capota del instrumental
 * y el fondo del tablero se van más lejos que eso. La distancia nunca fue la pregunta
 * correcta: la pregunta es si entre este píxel y yo hay un vidrio.
 *
 * IMPORTANTE: este pase va DESPUÉS del bloom. Las gotas tienen que refractar las luces
 * ya florecidas; al revés, cada gota se ve como mugre en vez de multiplicar los faroles.
 */

const fragmentShader = /* glsl */ `
uniform float uTime;
uniform float uNear;
uniform float uFar;
uniform float uIntensity;
uniform float uBlur;
uniform vec2  uAspect;
uniform vec2  uTexel;
uniform sampler2D uMask;
uniform float uScatter;
uniform vec2  uGlassSize;
uniform vec3  uWipe;   // x: periodo, y: duracion de la pasada, z: cuanto tarda en volver a mojarse

float hash11(float p){
  p = fract(p * 0.1031);
  p *= p + 33.33;
  p *= p + p;
  return fract(p);
}

vec2 hash22(vec2 p){
  vec3 p3 = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.xx + p3.yz) * p3.zy);
}

vec3 hash32(vec2 p){
  vec3 p3 = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
  p3 += dot(p3, p3.yxz + 33.33);
  return fract((p3.xxy + p3.yzz) * p3.zyx);
}

float linearDepth(float d){
  float z = d * 2.0 - 1.0;
  return (2.0 * uNear * uFar) / (uFar + uNear - z * (uFar - uNear));
}

mat2 rot(float a){
  float c = cos(a), s = sin(a);
  return mat2(c, -s, s, c);
}

/*
  Una capa de gotas quietas.

  Grilla con jitter: una gota por celda, con el radio siempre por debajo de media
  celda para no tener que mirar las vecinas. La irregularidad no sale de la celda
  sino de superponer varias capas con escalas y rotaciones que no son múltiplos
  entre sí. Es mucho más barato que un Voronoi y a esta densidad no se distingue.

  Devuelve: xy = desplazamiento de refracción, z = máscara, w = especular.
*/
vec4 dropLayer(vec2 p, float cells, float seed, float rMin, float rMax, float fill, float ang){
  vec2 q = rot(ang) * p;
  vec2 gp = q * cells;
  vec2 cell = floor(gp);
  vec2 f = fract(gp);

  vec3 h = hash32(cell + seed);
  // no todas las celdas tienen gota: si están todas, se ve la grilla
  if (h.x > fill) return vec4(0.0);

  vec2 centre = vec2(0.5) + (hash22(cell + seed * 1.7) - 0.5) * 0.74;
  // la mayoría chicas y unas pocas gordas: elevar al cubo sesga la distribución
  float r = mix(rMin, rMax, h.y * h.y * h.y);

  vec2 d = f - centre;
  float dist = length(d);
  if (dist > r) return vec4(0.0);

  // posición normalizada adentro de la gota
  vec2 n = d / r;
  float nz = sqrt(max(0.0, 1.0 - dot(n, n)));

  // el borde no es un corte: hay un menisco de un par de píxeles
  float mask = smoothstep(r, r * 0.86, dist);

  /*
    La refracción. El signo es NEGATIVO a propósito: desvía hacia el centro, y con
    suficiente fuerza la miniatura de adentro queda invertida, que es lo que pasa
    de verdad. El desplazamiento se divide por cells para volver a espacio UV.
  */
  // de 3.5 a 4.4: cuanto mas grande el desplazamiento frente al radio, mas invertida
  // queda la miniatura de adentro, que es lo que hace que la gota se lea como LENTE
  // y no como un agujero borroso
  float power = r * 4.4;
  vec2 off = -(rot(-ang) * n) * power / cells;

  // reflejo especular del casquete. Luz desde arriba a la izquierda, como el farol.
  /*
    Dos lobulos, no uno.

    El punto duro (exponente 46) es el reflejo de la fuente: un alfiler de luz que es
    lo que hace que una gota se lea como una gota y no como una mancha. Pero una gota
    real tambien devuelve, mucho mas debil y mucho mas ancho, todo el cielo que tiene
    encima — y eso es lo que la mantiene visible cuando no hay ningun farol en la
    direccion justa. Con un solo lobulo duro, las gotas que no apuntan a una luz
    desaparecen, y el vidrio queda a manchones.
  */
  vec3 L = normalize(vec3(-0.45, 0.62, 0.64));
  float ndl = max(0.0, dot(normalize(vec3(n * 0.8, nz)), L));
  float spec = pow(ndl, 46.0) + pow(ndl, 7.0) * 0.16;

  return vec4(off, mask, spec);
}


/*
  Los impactos.

  Es lo que hace que la lluvia este PASANDO y no solo este. Un parabrisas lleno de
  gotas quietas se lee a vidrio sucio; lo que dice "llueve ahora" es que cada tanto
  caiga una gota nueva y estalle.

  Un impacto de verdad dura un cuarto de segundo y tiene tres momentos: la corona que
  se abre, las gotitas que salen disparadas, y lo que queda asentado. Aca eso es un
  anillo que crece y se desvanece, mas un punado de satelites alrededor.

  No hay estado entre cuadros, asi que el tiempo del impacto se saca de la celda: cada
  celda tiene su propio desfase y su propio periodo, y el reloj hace el resto. Como
  los periodos no son multiplos entre si, los impactos nunca caen todos juntos.
*/
vec4 splashLayer(vec2 p, float cells, float t, float seed){
  vec2 gp = p * cells;
  vec2 cell = floor(gp);
  vec2 f = fract(gp);
  vec3 h = hash32(cell + seed);

  // Solo una celda de cada siete llega a recibir impactos. Sin esta reja, con la
  // grilla fina que hace falta para que la corona tenga tamano de corona, caian
  // treinta gotas a la vez y el parabrisas se leia a agua hirviendo.
  if (h.z > 0.14) return vec4(0.0);

  // cada celda recibe un impacto cada tantos segundos, con su desfase
  float periodo = 9.0 + h.x * 26.0;
  float fase = fract((t + h.y * periodo) / periodo);
  // el impacto ocupa solo el principio del ciclo: el resto del tiempo no pasa nada
  float vida = 0.013;
  if (fase > vida) return vec4(0.0);
  float e = fase / vida;                       // 0 recien caida, 1 terminando

  vec2 centre = vec2(0.5) + (hash22(cell + seed * 3.1) - 0.5) * 0.7;
  vec2 d = f - centre;
  float dist = length(d);

  // la corona: un anillo que se abre y se apaga. Los radios van en unidades de
  // celda, asi que con 70 celdas por metro (celda de 14 mm) la corona termina
  // midiendo unos 7 mm de diametro, que es lo que mide de verdad.
  float radio = 0.04 + e * 0.22;
  float grosor = 0.045 * (1.0 - e * 0.55);
  float anillo = smoothstep(grosor, 0.0, abs(dist - radio)) * (1.0 - e) * (1.0 - e);

  vec4 out4 = vec4(0.0);
  if (anillo > 0.001) {
    vec2 n = normalize(d + 1e-5);
    // la corona desvia hacia afuera, como una lente anular
    out4.xy = n * anillo * 0.9 / cells;
    out4.z = anillo * 0.85;
    out4.w = anillo * 0.5;
  }

  // los satelites: cuatro gotitas que salen disparadas y caen
  for (int i = 0; i < 4; i++) {
    float fi = float(i);
    float a = (hash11(fi + h.z * 17.0) + fi * 0.25) * 6.2831;
    float alcance = (0.10 + hash11(fi * 3.7 + h.x * 9.0) * 0.18) * e;
    vec2 sp = centre + vec2(cos(a), sin(a)) * alcance;
    float sr = 0.022 * (1.0 - e * 0.6);
    float sd = length(f - sp);
    if (sd < sr) {
      float m = smoothstep(sr, sr * 0.6, sd) * (1.0 - e);
      if (m > out4.z) {
        vec2 n = (f - sp) / sr;
        out4.xy = -n * sr * 1.2 / cells;
        out4.z = m;
        out4.w = m * 0.7;
      }
    }
  }
  return out4;
}

/*
  Las gotas que corren.

  Una que se juntó con otras y ya pesa demasiado baja dejando un reguero de gotitas
  y, sobre todo, un surco LIMPIO: por donde pasó, el vidrio queda sin la película de
  agua y ahí se ve nítido. Ese contraste entre el surco limpio y la bruma de al lado
  es la mitad del efecto.
*/
vec4 runLayer(vec2 p, float cols, float t, float seed, float alto){
  // p viene en METROS sobre el vidrio; cols son columnas por metro
  float col = floor(p.x * cols);
  vec3 h = hash32(vec2(col, seed));
  if (h.x > 0.42) return vec4(0.0);

  float speed = (0.05 + h.y * 0.12) / alto;
  // zigzag: el agua no baja derecho, sigue la suciedad del vidrio
  float wig = sin(p.y * 90.0 + h.z * 6.28) * 0.0015 + sin(p.y * 30.0 + h.y * 6.28) * 0.0028;
  float cx = (col + 0.5) / cols + wig;
  float dx = p.x - cx;

  /*
    HACIA ABAJO.

    Estaba al reves y es fisica rota: en un auto parado el agua baja. El error era
    sutil de ver en el codigo: p.y sale de la UV del plano, que crece hacia ARRIBA,
    asi que un head que crece con el tiempo sube. El 1.0 menos lo da vuelta.

    El reguero de gotitas (estela, mas abajo) se dibuja con dy > 0, o sea POR
    ENCIMA de la cabeza, que es lo correcto justamente para una gota que baja: lo que
    queda atras queda arriba.
  */
  float head = (1.0 - fract(h.z + t * speed)) * alto;
  float dy = p.y - head;

  float r = 0.0022 + h.y * 0.0032;
  vec4 out4 = vec4(0.0);

  // la cabeza
  float dh = length(vec2(dx, dy * 0.75));
  if (dh < r) {
    vec2 n = vec2(dx, dy * 0.75) / r;
    float nz = sqrt(max(0.0, 1.0 - dot(n, n)));
    out4.xy = -n * r * 1.9;
    out4.z = smoothstep(r, r * 0.85, dh);
    vec3 L = normalize(vec3(-0.45, 0.62, 0.64));
    out4.w = pow(max(0.0, dot(normalize(vec3(n * 0.8, nz)), L)), 46.0);
  }

  // el reguero de gotitas que quedó arriba, dentro de la estela reciente
  float estela = alto * 0.34;
  if (dy > 0.0 && dy < estela) {
    float paso = 150.0;
    float bead = fract(dy * paso + h.y * 10.0);
    float br = r * (0.3 + 0.34 * hash11(floor(dy * paso) + col)) * (1.0 - dy / estela);
    float db = length(vec2(dx, (bead - 0.5) / paso));
    if (db < br && br > 0.0008) {
      vec2 n = vec2(dx, (bead - 0.5) / 36.0) / br;
      float m = smoothstep(br, br * 0.8, db);
      if (m > out4.z) {
        out4.xy = -n * br * 1.9;
        out4.z = m;
        out4.w = pow(max(0.0, n.y * 0.5 + 0.5), 20.0) * 0.5;
      }
    }
  }
  return out4;
}

/* se queda con la gota de arriba, no las promedia: dos gotas no se transparentan */
vec4 topmost(vec4 a, vec4 b){
  return b.z > a.z ? b : a;
}

float hash12(vec2 p){
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

/*
  Bruma del agua sobre el vidrio.

  Antes esto era una cruz de nueve tomas, y funcionaba bien para la bruma corta. Pero
  la dispersion usa la misma funcion con un radio de diecinueve pixeles, y ahi nueve
  tomas quedan tan separadas que cada luz deja OCHO FANTASMAS en cruz en vez de un
  halo. A simple vista eso se lee como arrastre de movimiento, aunque no haya ningun
  motion blur en la cadena: es puro error de muestreo.

  La solucion es la misma que ya habia usado para el halo: catorce tomas en espiral
  de angulo aureo, con el arranque rotado un angulo distinto en cada pixel. Rotar el
  patron convierte el error en ruido, y el ruido a esta escala es invisible — ademas
  de ser lo que hace el grano dos pasos mas adelante.
*/
vec3 haze(vec2 uv, float radius){
  vec3 c = vec3(0.0);
  float jitter = hash12(uv * 311.7) * 6.2831;
  for (int i = 0; i < 14; i++) {
    float fi = float(i);
    float ang = jitter + fi * 2.39996;
    // raiz cuadrada: reparte las tomas por AREA y no por radio, que si no se
    // amontonan todas cerca del centro y el borde del desenfoque queda sucio
    float rad = sqrt((fi + 0.5) / 14.0) * radius;
    c += texture2D(inputBuffer, uv + vec2(cos(ang), sin(ang)) * rad * uTexel).rgb;
  }
  return c / 14.0;
}

void mainImage(const in vec4 inputColor, const in vec2 uv, const in float depth, out vec4 outputColor){
  /*
    Dos condiciones, no una. Hay gotas si:
      1. en este píxel hay vidrio, y
      2. lo que se ve está MÁS LEJOS que ese vidrio.

    La segunda es la que impide que llueva sobre el espejo retrovisor y el pilar A,
    que están delante del parabrisas y por lo tanto de este lado del agua.
  */
  vec4 m = texture2D(uMask, uv);
  float sceneDist = linearDepth(depth);
  float beyond = smoothstep(0.03, 0.30, sceneDist - m.g);
  /*
    R lleva dos cosas: presencia de vidrio y verticalidad, codificadas como
    0.5 + 0.5*vertical. Por eso la presencia se lee con un umbral y no con el valor.
  */
  float hayVidrio = step(0.25, m.r);
  float vert = clamp((m.r - 0.5) * 2.0, 0.0, 1.0);
  float outside = hayVidrio * beyond;

  if (outside < 0.004 || uIntensity < 0.01) {
    outputColor = inputColor;
    return;
  }

  float t = uTime;
  /*
    LAS GOTAS VIVEN SOBRE EL VIDRIO, NO SOBRE LA PANTALLA.

    m.zw trae la coordenada de superficie en metros, escrita por el pase de
    mascara. Ese es el cambio que hace que el efecto se sostenga cuando la camara
    se mueve: calculadas en espacio de pantalla, las gotas se deslizan con la
    mirada, y el cerebro las lee al instante como suciedad en el lente, porque es
    lo unico en el mundo que se comporta asi. Pegadas al vidrio se quedan quietas
    y al girar la cabeza las ves pasar por delante de lo que hay detras.

    Trabajar en metros ademas da tamanos reales: con 150 celdas por metro cada
    celda mide 6.7 mm y las gotas quedan entre medio milimetro y un milimetro y
    medio, que es lo que mide una gota en un parabrisas.
  */
  vec2 p = m.zw;
  float alto = max(0.08, uGlassSize.y);

  /*
    Seis capas. Las escalas no son múltiplos entre sí y cada una va rotada un ángulo
    distinto: así las seis cuadrículas nunca coinciden y el ojo no encuentra el patrón.
    Las finas llevan mucho relleno (el vidrio está cubierto de gotitas) y las gruesas
    muy poco (una gota gorda cada tanto).
  */
  /*
    El escalonado de capas, rehecho.

    El anterior iba de 210 a 15 celdas por metro, y los dos extremos estaban mal por
    razones opuestas. Las finas daban gotas de medio milimetro: con el parabrisas
    ocupando unos 160 px de alto en pantalla, medio milimetro es un tercio de pixel,
    o sea que no eran gotas, eran ruido. Y las gruesas, a 15 celdas por metro, daban
    radios de hasta dos centimetros: eso no es una gota, es un charco.

    Ahora el rango va de 88 a 31, que en milimetros es de 0.8 a 9 de radio. Parece
    grande para una gota y lo es: una gota de verdad en un parabrisas mide entre uno
    y tres milimetros. Pero el parabrisas de este auto ocupa unos 160 px de alto en
    pantalla, asi que un milimetro es tres cuartos de pixel: a escala real las gotas
    son invisibles. En la foto de referencia la camara esta apoyada en el tablero y
    las gotas ocupan cinco o seis pixeles cada una. Esto las lleva a eso. El
    extremo fino sigue por debajo de un pixel, a proposito: esa capa no esta para
    verse gota por gota sino para que el vidrio nunca quede liso. Las del medio son
    las que se leen, y son las que mas relleno llevan, porque es lo que pide la
    referencia: muchas, chicas y nitidas.
  */
  /*
    RONDA 9: MENOS CAPAS Y MENOS RELLENO. Esto es el "las gotas se ven feas" del
    informe, y el diagnostico no era el tamano sino la COBERTURA.

    Las dos capas finas iban con 0.96 y 0.94 de relleno, o sea que practicamente
    todas sus celdas tenian gota. Con 88 celdas por metro eso es una alfombra de
    gotas de menos de un pixel cubriendo el vidrio entero, y topmost se queda con
    la de arriba: las gotas grandes, que son las unicas que se leen como gotas,
    quedaban picoteadas por encima por la alfombra. El resultado es exactamente lo
    que decia el informe, ruido.

    Ahora la capa fina existe —hace falta, un vidrio mojado nunca esta liso— pero con
    la mitad de relleno, y las que se leen son las medianas y las gordas, con el
    relleno repartido para que haya muchas medianas y pocas gordas.

    retencion es el punto C2: cuanta agua se QUEDA pegada. Un parabrisas inclinado
    37 grados sostiene la gota (la componente del peso contra el vidrio es grande);
    una ventanilla vertical no la sostiene y el agua escurre enseguida. Asi que el
    mismo campo de gotas lleva casi el doble de relleno en el parabrisas que en la
    ventanilla, y la diferencia se ve sola al girar la cabeza.
  */
  float retencion = mix(1.0, 0.5, vert);

  vec4 d = vec4(0.0);
  d = topmost(d, dropLayer(p, 110.0,  3.3, 0.05, 0.13, 0.42 * retencion, 0.9));
  d = topmost(d, dropLayer(p,  62.0,  7.1, 0.07, 0.17, 0.50 * retencion, 0.35));
  d = topmost(d, dropLayer(p,  46.0, 11.3, 0.10, 0.26, 0.55 * retencion, 0.0));
  d = topmost(d, dropLayer(p,  38.0, 27.9, 0.11, 0.28, 0.40 * retencion, 0.7));
  d = topmost(d, dropLayer(p,  30.0, 43.1, 0.12, 0.30, 0.22 * retencion, 1.9));

  /*
    El agua que corre, distinta en cada vidrio.

    En el parabrisas, inclinado 37 grados, la gota pesa poco contra el vidrio: se
    queda pegada y cada tanto una arranca. Dos columnas por cada diez centimetros
    alcanzan.

    En las ventanillas, verticales, pasa otra cosa: el agua no se sostiene, escurre
    enseguida. Son muchos mas hilos, mas rapidos, y el viento los cruza en diagonal
    en vez de dejarlos caer derecho. Eso ultimo se consigue inclinando la coordenada
    antes de calcular las columnas: un corte oblicuo de la misma grilla.
  */
  float sesgo = 0.38 * vert;                      // cuanto los cruza el viento
  vec2 pv = vec2(p.x + p.y * sesgo, p.y);
  float columnas = mix(6.0, 28.0, vert);
  float apuro = mix(0.7, 2.8, vert);              // la vertical escurre mas rapido

  vec4 hilo = topmost(runLayer(pv, columnas,        t * apuro, 3.0,  alto),
                      runLayer(pv, columnas * 1.55, t * apuro, 71.0, alto));
  // y en la ventanilla, un tercer juego de hilos todavia mas finos y seguidos
  if (vert > 0.5) {
    hilo = topmost(hilo, runLayer(pv, columnas * 2.3, t * apuro * 1.3, 211.0, alto));
  }
  // el parabrisas casi no escurre: la gota se queda y cada tanto una arranca
  hilo.zw *= mix(0.35, 1.0, vert);
  d = topmost(d, hilo);

  /*
    Los impactos, al reves que los hilos: casi todos en el parabrisas.

    La lluvia cae con una componente vertical grande y el auto esta quieto, asi que
    el parabrisas —inclinado 37 grados— la recibe casi de frente y cada gota ESTALLA.
    Una ventanilla vertical recibe las mismas gotas de canto: ahi casi no hay impacto,
    hay agua que llega de costado y se va para abajo.
  */
  float golpes = mix(1.0, 0.2, vert);
  vec4 sp = topmost(splashLayer(p, 70.0, t, 5.0), splashLayer(p, 115.0, t, 131.0));
  sp.zw *= golpes;
  d = topmost(d, sp);

  /*
    El limpiaparabrisas.

    No hay estado entre cuadros, asi que no se puede "borrar" el agua y esperar: hay
    que calcular, para cada pixel, CUANTO HACE que la escobilla paso por ahi. Como la
    escobilla barre un arco, el angulo del pixel respecto del pivote dice en que
    momento del barrido le toca. Con eso y el reloj sale el tiempo transcurrido, y de
    ahi cuanta agua volvio a juntarse.

    Lo bueno de resolverlo asi es que el vidrio no queda limpio de golpe y sucio de
    golpe: queda un frente de limpieza que recorre el parabrisas y detras suyo las
    gotas van volviendo, primero las finas y despues las gordas, que es exactamente
    lo que hace el agua.
  */
  float agua = 1.0;
  if (uWipe.x > 0.0) {
    // el pivote tambien va en coordenadas del vidrio: la escobilla barre el
    // parabrisas, no la pantalla
    vec2 pivote = vec2(uGlassSize.x * 0.46, -uGlassSize.y * 1.3);
    float ang = atan(p.y - pivote.y, p.x - pivote.x);
    float frac = clamp((ang - 0.55) / (2.45 - 0.55), 0.0, 1.0);
    float tc = mod(t, uWipe.x);
    float desde = tc - frac * uWipe.y;
    if (desde < 0.0) desde += uWipe.x;
    agua = smoothstep(0.0, uWipe.z, desde);
  }

  float mask = d.z * uIntensity * agua;

  // La película de agua entre las gotas. Es lo que convierte la calle en manchones
  // de luz: en las referencias afuera no se lee nada, son luces desenfocadas.
  vec3 wet = haze(uv, 4.6 * uBlur);
  // adentro de la gota la imagen va NITIDA: es una lente, no un vidrio esmerilado.
  // Ademas se ahorran nueve muestras por pixel sobre toda la pantalla.
  vec3 lens = texture2D(inputBuffer, uv + d.xy * uIntensity).rgb;

  vec3 col = mix(wet, lens, mask);

  /*
    Dispersión hacia adelante. Esto es lo que hace que el parabrisas DOMINE.

    Una pelicula de agua sobre un vidrio no es neutra: dispersa. Cada farol que esta
    del otro lado no llega como un punto, llega repartido sobre una zona mucho mas
    grande que el farol, y el vidrio entero se vuelve una superficie luminosa. Por eso
    en la foto de referencia el parabrisas es lo mas brillante del cuadro aunque la
    calle de atras este oscura: lo que brilla no es la calle, es el agua.

    Se hace sumando (no promediando) una version muy desenfocada de lo que hay detras.
    Promediar solo emborrona; sumar es lo que agrega luz donde no habia.
  */
  vec3 disperso = haze(uv, 19.0 * uBlur);
  /*
    La dispersion se sesga hacia el calido. El agua dispersa mas las longitudes de
    onda largas cuando el camino optico es largo, que es por que el sol se pone rojo
    y por que la niebla de noche bajo luz de sodio se ve ambar y no gris. Sin este
    sesgo el parabrisas se pone brillante pero lechoso, y queda a niebla de
    videojuego en vez de a vidrio mojado bajo un farol naranja.
  */
  disperso *= vec3(1.18, 0.92, 0.72);
  // con el vidrio recien limpio dispersa menos: hay menos agua que disperse
  col += disperso * uScatter * (0.45 + agua * 0.55);

  /*
    El brillo de la gota NO es libre: lo toma de lo que tiene detrás.

    Con un especular de valor fijo, las gotas sobre una pared oscura se encienden
    igual que las que tienen un farol atrás y todo el parabrisas se lee como nieve.
    Una gota sobre fondo negro es negra. Por eso el especular se escala con la
    luminancia de lo que hay detrás, y queda apenas un piso mínimo para que el
    borde del menisco siga existiendo.
  */
  float behind = dot(wet, vec3(0.2126, 0.7152, 0.0722));
  col *= 1.0 + mask * 0.4;
  // El piso sube de 0.035 a 0.055 y el peso del fondo de 1.5 a 2.3. En la
  // referencia cada gota tiene SU punto de luz, y eso pasa porque atras hay un
  // cartel encendido: donde el fondo da, la gota tiene que encenderse fuerte.
  col += d.w * mask * (0.055 + behind * 2.3) * vec3(1.0, 0.97, 0.92);

  /*
    El menisco: solo el filo claro.

    Es lo que hace que una gota sobre fondo negro siga siendo visible. La tensión
    superficial levanta el borde de la gota y ese reborde capta luz rasante, así que
    toda gota tiene un filo más claro que su entorno.

    Antes esto además oscurecía el interior del anillo (col *= 1 - rim*0.42) y estaba
    mal: sobre fondo oscuro, que es casi toda esta escena, un borde negro no se lee
    como agua, se lee como mugre pegada al vidrio.
  */
  float rim = d.z * (1.0 - d.z) * 4.0 * uIntensity;
  col += rim * 0.105 * vec3(0.82, 0.9, 1.0);

  // el agua tira a frío y come un poco de saturación
  col = mix(col, col * vec3(0.93, 0.97, 1.06), 0.3);

  outputColor = vec4(mix(inputColor.rgb, col, outside), inputColor.a);
}
`

export interface RainGlassOptions {
  intensity?: number
  blur?: number
  /** cuanta luz dispersa la pelicula de agua hacia el observador */
  scatter?: number
}

export class RainGlassEffect extends Effect {
  constructor({ intensity = 1, blur = 1, scatter = 0.55 }: RainGlassOptions = {}) {
    super('RainGlassEffect', fragmentShader, {
      blendFunction: BlendFunction.NORMAL,
      attributes: EffectAttribute.DEPTH,
      uniforms: new Map<string, THREE.Uniform>([
        ['uTime', new THREE.Uniform(0)],
        ['uNear', new THREE.Uniform(0.05)],
        ['uFar', new THREE.Uniform(200)],
        ['uIntensity', new THREE.Uniform(intensity)],
        ['uBlur', new THREE.Uniform(blur)],
        ['uAspect', new THREE.Uniform(new THREE.Vector2(1, 1))],
        ['uTexel', new THREE.Uniform(new THREE.Vector2(1 / 1280, 1 / 720))],
        ['uMask', new THREE.Uniform(null)],
        ['uScatter', new THREE.Uniform(scatter)],
        ['uGlassSize', new THREE.Uniform(new THREE.Vector2(1.41, 0.215))],
        ['uWipe', new THREE.Uniform(new THREE.Vector3(0, 0, 0))],
      ]),
    })
  }

  update(_renderer: THREE.WebGLRenderer, _inputBuffer: THREE.WebGLRenderTarget, deltaTime: number) {
    const t = this.uniforms.get('uTime')!
    t.value += deltaTime
  }

  setSize(width: number, height: number) {
    const a = this.uniforms.get('uAspect')!.value as THREE.Vector2
    a.set(Math.max(1, width / height), 1)
    const texel = this.uniforms.get('uTexel')!.value as THREE.Vector2
    texel.set(1 / Math.max(1, width), 1 / Math.max(1, height))
  }

  syncCamera(camera: THREE.PerspectiveCamera) {
    this.uniforms.get('uNear')!.value = camera.near
    this.uniforms.get('uFar')!.value = camera.far
  }

  set intensity(v: number) {
    this.uniforms.get('uIntensity')!.value = v
  }
  set blurAmount(v: number) {
    this.uniforms.get('uBlur')!.value = v
  }

  set scatter(v: number) {
    this.uniforms.get('uScatter')!.value = v
  }

  /** periodo del ciclo, duracion de la pasada y cuanto tarda en volver a mojarse */
  setWipe(periodo: number, pasada: number, remojado: number) {
    const w = this.uniforms.get('uWipe')!.value as THREE.Vector3
    w.set(periodo, pasada, remojado)
  }

  /** el angulo de la escobilla ahora, para que la geometria acompane al shader */
  wiperAngle(t: number, periodo: number, pasada: number) {
    const tc = t % periodo
    if (tc > pasada) return null
    return 0.55 + (tc / pasada) * (2.45 - 0.55)
  }

  /** el render target donde se dibujaron los vidrios solos */
  set mask(t: THREE.Texture | null) {
    this.uniforms.get('uMask')!.value = t
  }
}
