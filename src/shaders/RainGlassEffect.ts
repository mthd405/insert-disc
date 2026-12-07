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
uniform float uMugre;  // cuanta mugre tiene el vidrio por dentro
uniform sampler2D uTile; // el azulejo de gotas horneado: RG normal, B espesor
uniform vec2  uMaskSize; // texeles de la mascara de vidrios, para leerla sin filtrar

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
  // doc 12, C2: el punto nitido manda; el lobulo ancho rellenaba la gota de blanco
  float spec = pow(ndl, 46.0) + pow(ndl, 7.0) * 0.04;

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

  /*
    Una celda de cada cuatro, y antes era una de cada siete.

    "Me gustaria que se note mas que esta lloviendo." El parabrisas estaba BIEN
    MOJADO y eso no es lo mismo que estar lloviendo: un vidrio lleno de gotas
    quietas se lee a vidrio sucio, o a auto recien lavado. Lo unico que dice
    "llueve AHORA" es que caigan gotas nuevas y estallen.

    La cuenta de cuantas se ven a la vez: sobre un parabrisas de 1,2 x 0,5 m con 70
    celdas por metro hay unas 2900 celdas; con la reja vieja quedaban 410
    habilitadas, y cada una estaba encendida 1,3 % del tiempo, o sea CINCO impactos
    simultaneos en todo el parabrisas. Cinco gotitas de siete milimetros repartidas
    en medio metro cuadrado no se ven. Ahora son unas veinte, que es lo que se ve
    sin que el vidrio pase a hervir.
  */
  if (h.z > 0.26) return vec4(0.0);

  // cada celda recibe un impacto cada tantos segundos, con su desfase. El periodo
  // tambien se acorta: la lluvia arrecia.
  float periodo = 4.5 + h.x * 12.0;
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
  /*
    DOC 10, C1: A TIRONES Y DESPACIO.

    Bajaban de corrido a 5-17 cm por segundo (y casi el triple en las ventanillas):
    eso es una manguera, no lluvia sobre un auto parado. En un vidrio quieto la gota que
    se suelta no baja pareja: se queda, junta agua de las de abajo, da un tiron de un
    centimetro y se vuelve a frenar contra la siguiente. Y no esta siempre: una columna
    tiene una gota bajando un rato y despues nada, hasta que otra pesa lo suficiente.

    Asi que el avance es una escalera suavizada: cada tanto un tiron de 1 a 3 cm que
    dura medio intervalo, y quieto el resto. El promedio queda entre 4 y 27 mm por
    segundo. Y el ciclo es mas largo que el vidrio: entre que una llega abajo y aparece
    la siguiente pasa un rato sin nada en esa columna.
  */
  float tirones = 0.35 + h.y * 0.5;                 // por segundo
  float paso = 0.012 + h.x * 0.045;                 // metros por tiron
  float s = t * tirones + h.z * 37.0;
  float avance = (floor(s) + smoothstep(0.5, 1.0, fract(s))) * paso;
  float yRec = mod(avance + h.z * alto, alto * 1.7);
  float head = alto - yRec;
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

  /*
    El reguero de gotitas que quedó arriba, dentro de la estela reciente.

    DOC 12, C4: "NADA DE RAYITAS UNIFORMES". Era una gotita en cada escalon de 6,7 mm,
    todas en la misma vertical y del mismo tamaño salvo el achique: de lejos, una raya
    punteada perfecta. Y su normal estaba mal (dividia por 36 en vez de por el paso),
    asi que el especular salia casi constante y cada gotita brillaba blanca entera.
    Ahora la mitad de los escalones no tiene gotita, las que hay se corren de costado
    y de alto dentro de su escalon y van de muy chicas a medianas; la normal es la de
    la gotita y el brillo el mismo de las demas gotas. El movimiento no cambia: el
    reguero sigue a la cabeza igual que antes.
  */
  float estela = alto * 0.34;
  if (dy > 0.0 && dy < estela) {
    float paso = 150.0;
    float escalon = floor(dy * paso + h.y * 10.0);
    vec3 hb = hash32(vec2(escalon, col + seed * 0.37));
    if (hb.x < 0.5) {
      float bead = fract(dy * paso + h.y * 10.0);
      vec2 db2 = vec2(dx - (hb.z - 0.5) * r * 0.9, (bead - (0.35 + 0.3 * hb.y)) / paso * 1.15);
      float br = r * (0.18 + 0.5 * hb.y * hb.y) * (1.0 - dy / estela);
      float db = length(db2);
      if (db < br && br > 0.0007) {
        vec2 n = db2 / br;
        float m = smoothstep(br, br * 0.8, db);
        if (m > out4.z) {
          float nz = sqrt(max(0.0, 1.0 - dot(n, n)));
          vec3 L = normalize(vec3(-0.45, 0.62, 0.64));
          out4.xy = -n * br * 1.9;
          out4.z = m;
          out4.w = pow(max(0.0, dot(normalize(vec3(n * 0.8, nz)), L)), 46.0);
        }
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

/*
  LA MUGRE DEL VIDRIO, QUE ES POR DENTRO.

  Lo que falta para que el parabrisas se lea como un parabrisas y no como una lamina
  de agua perfecta: por fuera hay lluvia y por DENTRO hay veinte anios de dedos, humo
  y trapo. De dia no se ve. De noche, con un farol de sodio del otro lado, es lo
  primero que se ve, porque la mugre no tapa: DISPERSA. Cada mancha convierte la luz
  que la atraviesa en un velo.

  Por eso no se dibuja como una capa gris encima —eso seria niebla— sino sumando mas
  de la imagen YA desenfocada que el efecto calcula igual para la dispersion del agua.
  Sale gratis en muestras: donde hay mugre, el fondo se derrama mas. Y se apaga sola
  donde no hay nada brillante detras, que es exactamente lo que hace un vidrio sucio.

  Esta pegada al vidrio (va en p, la coordenada de superficie en metros) asi que NO se
  mueve con la cabeza. Es la misma razon por la que las gotas tambien van ahi: algo
  que se desliza con la mirada el cerebro lo lee al instante como suciedad en el
  lente de una camara, que es lo unico en el mundo que se comporta asi.
*/
float ruidoVal(vec2 x){
  vec2 i = floor(x), f = fract(x);
  f = f * f * (3.0 - 2.0 * f);
  float a = hash12(i);
  float b = hash12(i + vec2(1.0, 0.0));
  float c = hash12(i + vec2(0.0, 1.0));
  float e = hash12(i + vec2(1.0, 1.0));
  return mix(mix(a, b, f.x), mix(c, e, f.x), f.y);
}

float mugre(vec2 p, vec2 tam, float vert){
  /*
    ARCOS DE TRAPO, NO MANCHONES. Dos versiones anteriores salieron mal por el mismo
    motivo y vale anotarlo: las dos eran ruido, y el ruido —una octava, dos, sumadas o
    multiplicadas— da MANCHAS REDONDAS. Medido sobre el mapa, la segunda version
    cubria el 30 % del vidrio con blobs saturados: eso no es un vidrio sucio, es un
    camuflaje. La mugre de un parabrisas por dentro no tiene esa forma.

    La tiene porque alguien le paso un trapo. Y un trapo deja ARCOS: bandas
    concentricas alrededor del hombro del que limpio, que es un punto bastante abajo y
    a la derecha del vidrio. Esas bandas son lo unico que se ve de noche cuando un
    farol pega del otro lado, y es lo que el ojo reconoce al instante.

    Asi que el mapa es un seno del radio —una banda cada cinco centimetros—, con la
    fase corrida por un ruido lento para que no sea un dibujo de compas, apagado a
    pedazos porque el trapo no apreta parejo, y con una pelicula fina de polvo encima
    que le saca lo prolijo.
  */
  vec2 centro = mix(vec2(tam.x * 0.36, -tam.y * 2.4), vec2(-tam.x * 0.45, tam.y * 0.4), vert);
  float rad = length(p - centro);
  float arcos = sin(rad * 118.0 + ruidoVal(p * 3.2) * 9.0) * 0.5 + 0.5;
  // el trapo aprieta de a ratos: la mitad de los arcos no queda marcada
  float fuerza = smoothstep(0.25, 0.85, ruidoVal(p * 4.6));
  float polvo = ruidoVal(p * 58.0);
  float m = arcos * fuerza * 0.82 + polvo * 0.18;
  // el trapo tampoco llega a los bordes ni a las esquinas, asi que ahi se acumula
  vec2 q = abs(p / max(tam, vec2(1e-3)) - 0.5) * 2.0;
  float borde = smoothstep(0.45, 1.1, max(q.x, q.y));
  /*
    Y el rango se cierra a mano. La mugre es, por definicion, lo que NO se nota: tiene
    que sumar entre un cuarto y la mitad de lo que ya dispersa el agua, nunca el doble.
  */
  return clamp(m * (0.26 + borde * 0.30), 0.0, 1.0);
}

/*
  EL AZULEJO DE GOTAS. Bloque C1 de docs/05-correcciones.md.

  Una textura horneada en Blender (blender/gotas_tile.py): 20 x 20 cm de vidrio con
  2.432 gotas de verdad, casquetes achatados que se rozan y algunas que se juntaron.
  R y G son la normal de la superficie del agua, B el espesor. Se repite sobre el
  vidrio en METROS, igual que antes las capas procedurales, asi que se queda pegado
  al vidrio cuando la camara se mueve.

  Lo que no hace falta escribir aca y antes si: el tamaño de cada gota, la mezcla de
  grandes y chicas, la forma de mani de las que se juntaron. Todo eso ya esta en la
  textura. Y los mipmaps hacen solos lo que la grilla no podia: las gotas de menos de
  un pixel se promedian en una pelicula de agua apenas rugosa, en vez de titilar.

  DOS LECTURAS CRUZADAS, para que no se vea que se repite. Veinte centimetros sobre
  un parabrisas de metro veinte son seis copias de lo mismo una al lado de la otra, y
  el ojo encuentra enseguida a la misma gota gorda seis veces. Una segunda lectura,
  girada y corrida, se mezcla con la primera por zonas de un palmo: no hay dos zonas
  iguales y no hay costura, porque lo que se cruza son dos vidrios mojados enteros.
*/
const float TILE_M = 0.2;

vec4 leerAzulejo(vec2 q, float umbral){
  vec3 s = texture2D(uTile, q / TILE_M).rgb;
  vec2 n = s.rg * 2.0 - 1.0;
  float esp = s.b;
  /*
    EL BORDE, A LA ALTURA DE LA PANTALLA Y NO DE LA TEXTURA.

    La textura tiene diez texeles por milimetro y la pantalla uno: se lee casi siempre
    por un mipmap tres o cuatro niveles abajo, donde el espesor de una gota chica ya
    se promedio con el vidrio seco de alrededor. Con un umbral bajo, ese promedio
    quedaba entero en la zona de "borde", y el menisco —un filo claro que se suma— se
    comia la gota entera: el parabrisas salia sembrado de discos grises, como sal.

    Con el umbral arriba, lo que el promedio dejo flaco cae por debajo y se vuelve
    pelicula, que es lo que una gota de medio milimetro es a un metro y medio, y la
    gota que de verdad se ve tiene interior lleno y filo de un pixel.
  */
  /*
    Y el filo se resuelve con la derivada en pantalla, no con un rango fijo de
    espesor: un rango fijo es ancho en pixeles cuando la gota es chica en pantalla, y
    ahi otra vez el menisco tapa la gota. Con fwidth el borde mide un pixel siempre.
  */
  /*
    DOC 10, A2: LOS CUADRADITOS HUECOS DEL LADO DEL ACOMPAÑANTE.

    En la ventanilla derecha el vidrio queda lejos y de canto: un pixel cubre un
    milimetro o mas de vidrio y la gota tipica mide dos. Ahi la textura se lee por un
    mipmap donde cada gota es una mancha de dos por dos texeles, y fwidth del espesor
    sobre esa mancha da un salto del tamaño de la mancha entera: el filo de "un pixel"
    pasaba a ocupar toda la gota, la mascara nunca llegaba a uno y lo unico que quedaba
    era el menisco, un anillo de un pixel con la forma del bilineal. Cuadrado y hueco.
    Sembrado parejo sobre todo el vidrio, se leia como ruido de sensor.

    Se mide cuanto vidrio cubre un pixel (mmPx). Cuando es mucho, las gotas que no dan
    tres pixeles dejan de dibujarse como gotas —el umbral sube y solo pasan las gordas,
    que si tienen interior— y lo que se va queda en la pelicula de agua, que es lo que
    una gota de un milimetro es vista de canto a metro y medio. Y el filo deja de salir
    de fwidth: se fija en un rango de espesor, asi la gota que queda es un punto lleno.
  */
  float mmPx = max(length(dFdx(q)), length(dFdy(q))) * 1000.0;
  float lejos = smoothstep(0.3, 0.7, mmPx);
  umbral = mix(umbral, max(umbral, 0.14), lejos);
  float fw = mix(max(fwidth(esp), 0.002), 0.06, lejos);
  float mask = smoothstep(umbral - fw, umbral + fw, esp);
  float nz = sqrt(max(0.0, 1.0 - dot(n, n)));
  /*
    La refraccion, negativa como antes: hacia el centro, y con fuerza suficiente para
    que la miniatura de adentro quede invertida. 6,5 mm por unidad de pendiente es lo
    que daba la capa procedural para la gota tipica de 1,2 mm (4,4 veces la distancia
    al centro); el azulejo no sabe el radio de cada gota, sabe su pendiente, y para
    una esfera las dos cosas van juntas.
  */
  // DOC 12, C1: de 6,5 a 8,5 mm. Las gotas gordas del azulejo nuevo tienen el techo
  // chato (pendiente chica en el medio) y con 6,5 la miniatura de adentro casi no se
  // separaba del fondo: la gota no se leia.
  vec2 off = -n * 0.0085;
  vec3 L = normalize(vec3(-0.45, 0.62, 0.64));
  float ndl = max(0.0, dot(normalize(vec3(n * 0.8, nz)), L));
  float spec = pow(ndl, 46.0) + pow(ndl, 7.0) * 0.04;
  return vec4(off, mask, spec);
}

vec4 azulejoDeGotas(vec2 p, float retencion, float vert){
  /*
    Las dos lecturas NO se promedian. Promediar dos mascaras da medias mascaras, y
    una media mascara es justo donde el menisco brilla mas: en las zonas de cruce
    cada gota salia rellena de gris. Lo que cambia por zonas es el UMBRAL de espesor
    de cada una: donde manda una, la otra sube el umbral y sus gotas se achican hasta
    desaparecer, las chicas primero. Cada gota sigue teniendo su filo de un pixel; lo
    que se cruza es cuales estan.
  */
  float w = smoothstep(0.3, 0.7, ruidoVal(p * 4.0));
  /*
    Y cada lectura se hace solo donde aporta. Fuera de las zonas de cruce una de las
    dos tiene el umbral en 0,6 y no deja pasar ninguna gota: leerla es pagar una
    textura anisotropica de 2048 para multiplicarla por cero. El ruido es de un palmo,
    asi que pixeles vecinos toman la misma rama y la bifurcacion no cuesta.

    El umbral del lado que se apaga llega a 1,05, por encima del espesor de la gota
    mas gorda (0,88): en el punto donde se deja de leer ya no quedaba ninguna gota de
    esa lectura, asi que nada desaparece de golpe. Y por eso tampoco importa que
    fwidth adentro de una rama no este definido en el borde de la rama: ahi la
    lectura no deja pasar nada.
  */
  vec4 g = vec4(0.0);
  if (w < 0.98) g = leerAzulejo(p, mix(0.05, 1.05, w));
  if (w > 0.02) g = topmost(g, leerAzulejo(rot(1.13) * p * 0.93 + vec2(0.071, 0.137), mix(1.05, 0.05, w)));
  /*
    retencion: el parabrisas, inclinado 37 grados, sostiene la gota; la ventanilla
    vertical no. En la ventanilla el agua queda a parches que el viento barrio, que es
    como se ve de verdad un vidrio lateral bajo la lluvia.
  */
  /*
    Doc 09, C: los parches iban de 0 a 1, o sea que la mitad de la ventanilla quedaba
    SIN gotas, a manchas de cinco centimetros. Leido de lejos era un vidrio seco con
    islas mojadas. Ahora el parche mas barrido conserva el 55 % del agua: la variacion
    sigue, pero el vidrio esta mojado parejo en toda su superficie.
  */
  float parches = mix(1.0, mix(0.55, 1.0, smoothstep(0.38, 0.62, ruidoVal(p * 22.0 + 3.1))), vert);
  g.z *= parches * mix(1.0, retencion * 2.0, vert);
  return g;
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
  /*
    LA COSTURA DEL PARABRISAS ERA ESTO.

    La raya de un pixel que cruzaba la pantalla de lado a lado arriba del cuadro.
    Durante dos rondas se la busco en la geometria y despues en el lightmap, y no
    estaba en ninguno: con el posproceso apagado desaparece, y con SOLO este pase
    prendido aparece entera.

    La mascara de vidrios es de media resolucion —un texel son cuatro pixeles del
    lienzo— y se lee con filtro lineal. En el borde de arriba del parabrisas, que
    queda escondido detras del techo, ese filtro mezcla un texel de vidrio (a 1,1 m)
    con uno vacio (a 0 m) y entrega un vidrio inventado a medio metro: MAS CERCA que
    el techo. Con eso las dos condiciones de abajo se cumplen, y durante una fila
    llueve sobre el techo, con su bruma y su dispersion. De ahi una raya clara,
    recta y de punta a punta: la forma de un borde de textura, no de un objeto.

    La presencia y la distancia se leen entonces del texel entero, sin mezclar: un
    vidrio esta o no esta, y a una distancia o a otra, pero no a la mitad. Las
    coordenadas de superficie (zw) siguen saliendo de la lectura filtrada, porque
    esas si son continuas y de ellas cuelgan las gotas.

    No se ve escalonado en ningun borde visible: todos los bordes del vidrio estan
    tapados por algo que esta DELANTE (el marco, el pilar, el tablero), y ahi el corte
    lo decide la profundidad de la escena, que va a resolucion completa.
  */
  vec4 mN = texture2D(uMask, (floor(uv * uMaskSize) + 0.5) / uMaskSize);
  m.rg = mN.rg;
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
    EL ESCALONADO DE CAPAS, CON LA REGLA PUESTA.

    Esto es el bloque C de docs/05-correcciones.md, y lo primero fue dejar de discutir
    de memoria: se midio. Con el canvas a 1920x1080 de verdad (ver el flag ?medir=1 de
    src/App.tsx, que es lo que lo hace posible), se detectan las gotas del parabrisas
    por contraste local y se cuentan sus diametros en pixeles. El estado anterior daba:

        mediana 2,52 px   p90 5,64 px   maximo 35,3 px
        <2px 26%   2-4px 55%   4-6px 10%   6-8px 2,4%   8-12px 2,7%   >12px 3,9%

    O sea que el reclamo "las gotas siguen muy grandes" no era sobre la mayoria —esa
    ya estaba en rango— sino sobre LA COLA: un seis y pico por ciento de 8 px para
    arriba, con manchas de treinta y cinco. Y esas son las que el ojo ve.

    De donde salian: las capas gruesas iban a 46, 38 y 30 celdas por metro con radios
    de hasta 0.26, 0.28 y 0.30 de celda, o sea 5,6, 7,4 y 10 MILIMETROS de radio. Una
    gota de dos centimetros de ancho en un parabrisas no es una gota, es un charco. El
    comentario viejo lo admitia y lo justificaba con que "a escala real son
    invisibles", y eso era cierto cuando el parabrisas ocupaba 160 px de alto. A
    1920x1080 ya no lo es, y ahi se cae el argumento entero.

    LA ESCALA, QUE AHORA ES UN NUMERO Y NO UNA OPINION. La camara tiene 37,8 grados de
    campo vertical, asi que a 1080 px su distancia focal son 1577 px. El centro del
    parabrisas esta a 1,338 m del ojo. Entonces sobre el vidrio hay 1577 / 1,338 =
    1179 px por metro, o sea **1,18 px por milimetro**. Con eso, el criterio del
    documento se traduce solo:

        2 px de diametro  =  0,85 mm de radio
        6 px de diametro  =  2,5 mm de radio
       12 px de diametro  =  5,1 mm de radio  (el tope, para la gota fusionada)

    Y eso coincide con los tamanos de verdad que pide el documento (la mayoria entre
    0,3 y 1 mm de radio, pocas hasta 2), que caen en la mitad de abajo del criterio.

    Las cinco capas de abajo estan escritas desde ahi: el radio en milimetros primero y
    el numero en unidades de celda despues, que es radio_en_metros * celdas. Las
    escalas no son multiplos entre si y cada una va rotada distinto, asi que las
    grillas nunca coinciden y el ojo no encuentra el patron.

    Y la DENSIDAD sube, porque tenia que subir: achicar el radio tres veces divide el
    area cubierta por nueve, y un parabrisas con nueve veces menos agua se lee seco.
    Las cuentas quedan en unas 25.000 gotas por metro cuadrado, que sobre el azulejo de
    20x20 cm del que habla el documento son unas mil.

    retencion es el punto C2 de la ronda anterior: un parabrisas inclinado 37 grados
    sostiene la gota y una ventanilla vertical no, asi que el mismo campo lleva el
    doble de relleno en uno que en la otra, y la diferencia se ve sola al girar la
    cabeza.
  */
  float retencion = mix(1.0, 0.5, vert);

  /*
    La primera version de este escalonado se fue para el otro lado y la medicion lo
    dijo: mediana 1,95 px y el 57 % por debajo de dos pixeles. Gotas de menos de un
    pixel no son gotas, son grano, y el criterio pide que la MAYORIA caiga entre dos y
    seis. Asi que no hay ninguna capa por debajo de los dos pixeles: la textura de
    "vidrio nunca liso" ya la pone la pelicula de agua (haze), que es lo que de verdad
    hace eso en un vidrio mojado.
  */
  vec4 d = vec4(0.0);
#ifdef GOTAS_PROCEDURALES
  //                      celdas  semilla   rMin    rMax   relleno          angulo
  // 0,81 a 1,38 mm de radio -> 1,9 a 3,3 px. Son la mayoria por lejos.
  d = topmost(d, dropLayer(p, 170.0,  3.3, 0.137, 0.235, 0.42 * retencion, 0.9));
  // 0,96 a 1,68 mm -> 2,3 a 4,0 px.
  d = topmost(d, dropLayer(p, 110.0,  7.1, 0.105, 0.185, 0.40 * retencion, 0.35));
  // 1,17 a 2,21 mm -> 2,8 a 5,2 px.
  d = topmost(d, dropLayer(p,  70.0, 11.3, 0.082, 0.155, 0.30 * retencion, 0.0));
  // 1,41 a 2,84 mm -> 3,3 a 6,7 px. Las gordas normales.
  d = topmost(d, dropLayer(p,  44.0, 27.9, 0.062, 0.125, 0.14 * retencion, 0.7));
  // 2,50 a 4,77 mm -> 5,9 a 11,3 px. La que se formo juntando otras, una cada tanto.
  // El relleno bajisimo es el punto: tiene que ser rara, no habitual. Y el tope de
  // 11,3 px es a proposito: el documento permite "algunas hasta 12".
  d = topmost(d, dropLayer(p,  22.0, 43.1, 0.055, 0.105, 0.045 * retencion, 1.9));
#else
  // Las gotas quietas salen del azulejo horneado. Ver azulejoDeGotas mas arriba.
  // Con ?gotas=proc vuelven las capas de antes, para comparar.
  d = azulejoDeGotas(p, retencion, vert);
#endif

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
  /*
    Mas columnas en el parabrisas: de 6 por metro a 11.

    Seis columnas por metro sobre un parabrisas de 1,2 m son siete hilos en todo el
    vidrio, y encima atenuados al 35 % mas abajo: el agua practicamente no corria.
    El hilo que baja es, despues del impacto, lo segundo que cuenta que la lluvia
    esta pasando, porque es lo UNICO que se mueve en una escena donde el auto esta
    parado.
  */
  float columnas = mix(11.0, 28.0, vert);
  // la vertical escurre mas rapido, pero no el cuadruple: con el auto parado tambien
  // ahi la gota se frena y arranca (doc 10, C1; antes 0,7 y 2,8)
  float apuro = mix(0.8, 1.5, vert);

  vec4 hilo = topmost(runLayer(pv, columnas,        t * apuro, 3.0,  alto),
                      runLayer(pv, columnas * 1.55, t * apuro, 71.0, alto));
  // y en la ventanilla, un tercer juego de hilos todavia mas finos y seguidos
  if (vert > 0.5) {
    hilo = topmost(hilo, runLayer(pv, columnas * 2.3, t * apuro * 1.3, 211.0, alto));
  }
  // El parabrisas escurre menos que la ventanilla —esta inclinado 37 grados y la
  // gota pesa poco contra el vidrio— pero no tan poco: sube de 0,35 a 0,62. En 0,35
  // el hilo se insinuaba y se perdia contra la bruma de al lado.
  hilo.zw *= mix(0.62, 1.0, vert);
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
  /*
    SOLO EN EL PARABRISAS. Doc 09, C: "la ventanilla izquierda tiene gotas en una
    mitad y la otra mitad lisa, como si estuviera limpia". Era esto: el barrido se
    calculaba en TODOS los vidrios, con el pivote puesto en las coordenadas de cada
    uno, asi que sobre la ventanilla del conductor la escobilla tambien pasaba —un
    arco que recorria el vidrio de un lado al otro— y detras suyo el agua volvia de a
    poco. Una ventanilla no tiene limpiaparabrisas. El parabrisas tiene verticalidad
    0,39 (37 grados) y las ventanillas 1, asi que el corte en 0,7 los separa sin dudas.
  */
  if (uWipe.x > 0.0 && vert < 0.7) {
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

  /*
    SALIDA DE MEDICION. Con MEDIR_GOTAS definido, la pantalla muestra la mascara de
    agua y nada mas: blanco donde hay gota, negro donde no.

    No es un modo de ver bonito, es la unica forma de MEDIR lo que pide el punto C3 del
    documento. Midiendo sobre la imagen terminada, un detector de contraste local no
    distingue una gota de un farol desenfocado al otro lado del vidrio, y los faroles
    son manchas de treinta pixeles: la primera medicion dio maximos de 34 px que no
    eran gotas, eran la calle. Sobre la mascara sola no hay nada mas que gotas, asi que
    cada mancha es una gota y su area es su area.

    Va como DEFINE y no como uniform a proposito: postprocessing fusiona los shaders
    de todos los efectos en uno solo y renombra las uniforms al hacerlo, y una uniform
    agregada a mano no llego nunca al programa fusionado (probado: el valor cambiaba en
    el objeto y la pantalla no se enteraba). Los defines son la via de primera clase de
    la libreria para esto y ademas no cuestan nada en tiempo de ejecucion: la rama no
    existe en el shader compilado.

    Se enciende con ?gotas=1 y vale solo para medir.
  */
  #ifdef MEDIR_GOTAS
    outputColor = vec4(vec3(mask), 1.0);
    return;
  #endif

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
    Y la mugre de adentro, que dispersa sin que haga falta que llueva.

    Va con un tinte apenas mas frio y mas plano que el del agua: el agua dispersa
    hacia el calido porque el camino optico es largo, y una pelicula de polvo y grasa
    no hace eso, difunde casi parejo. Si usa el mismo tinte, las dos capas se vuelven
    una sola y se pierde la unica senial que dice que hay DOS superficies.

    No se multiplica por agua: la escobilla limpia el agua de afuera, no los dedos de
    adentro. Que el surco limpio del limpiaparabrisas siga teniendo mugre es
    justamente lo que cuenta que la mugre esta del otro lado del vidrio.
  */
  /*
    DONDE NO HAY LUZ DETRAS, NI SE CALCULA.

    La mugre se ve porque dispersa lo que la atraviesa: sin nada brillante del otro
    lado no aporta un solo valor, y en esta escena eso es la mayor parte del vidrio
    —la calle de noche es casi toda negra—. Asi que el mapa se evalua solo donde el
    fondo ya desenfocado da algo. No es una aproximacion: es la misma cuenta,
    salteando los pixeles cuyo resultado seria cero.

    Y el uniforme en cero lo apaga del todo, que es distinto de multiplicar por cero:
    multiplicando igual se pagan las tres octavas de ruido. Sirve para medirlo (es la
    unica forma de aislar su costo) y para una maquina flaca, con ?mugre=0.

    Medido a dpr 2, 2880x1640, cuartil inferior de las muestras de GPU:
    con mugre 34,0 y 36,6 ms; sin mugre 31,2. O sea unos 3 ms sobre 34, un 9 %,
    antes de este salteo.
  */
  float brilloDetras = dot(disperso, vec3(0.3333));
  float sucio = (uMugre > 0.0 && brilloDetras > 0.004) ? mugre(p, uGlassSize, vert) : 0.0;
  /*
    SALIDA DE MEDICION, igual que la de las gotas: con MEDIR_MUGRE la pantalla muestra
    el mapa de mugre y nada mas. Se enciende con ?mugre=ver.

    No es un capricho: la mugre es por definicion lo que NO se nota, asi que mirando
    la imagen terminada es imposible saber si el mapa tiene la escala y la forma que
    uno cree. La primera version se veia bien en la escena y el mapa eran manchones
    de treinta centimetros saturados en blanco, que es una nube, no un vidrio sucio.
  */
  #ifdef MEDIR_MUGRE
    // el mapa ENTERO, salteando el filtro de brillo: la pregunta aca es que forma
    // tiene la mugre, no cuanta se llega a ver en esta toma
    outputColor = vec4(vec3(mugre(p, uGlassSize, vert) * 3.0), 1.0);
    return;
  #endif
  /*
    Y lo mismo con el valor en negativo, que es el mismo mapa pero SIN recargar: la
    define hay que elegirla al arrancar y el mapa hay que mirarlo justo al lado de la
    imagen terminada, porque la pregunta siempre es "cuanto de esto se ve". Con
    "window.__lluvia.mugre = -1" desde la consola se va y se vuelve.
  */
  if (uMugre < 0.0) {
    outputColor = vec4(vec3(sucio * 3.0), 1.0);
    return;
  }
  sucio *= uMugre;
  col += disperso * sucio * vec3(0.86, 0.9, 1.0) * 0.55;

  /*
    El brillo de la gota NO es libre: lo toma de lo que tiene detrás.

    Con un especular de valor fijo, las gotas sobre una pared oscura se encienden
    igual que las que tienen un farol atrás y todo el parabrisas se lee como nieve.
    Una gota sobre fondo negro es negra. Por eso el especular se escala con la
    luminancia de lo que hay detrás, y queda apenas un piso mínimo para que el
    borde del menisco siga existiendo.
  */
  float behind = dot(wet, vec3(0.2126, 0.7152, 0.0722));
  /*
    DOC 12, C1: LA GOTA ES CASI TRANSPARENTE.

    Aca se aclaraba todo el interior de la gota un 40 %, mas un relleno de cielo y un
    filo claro: sobre la fachada iluminada de la ventanilla eso daba rayitas blancas
    opacas. Una gota no tiene relleno: lo que se ve adentro es el fondo, refractado y
    dado vuelta (eso ya lo hace lens), y lo que la dibuja son tres cosas chicas: el
    filo oscuro, el punto de brillo y la luz que junta abajo.
  */
  // C3: abajo de la gota, apenas mas claro: la luz que la gota concentra. La parte
  // de abajo de la gota es la que tiene la normal hacia abajo, o sea desplazamiento
  // hacia arriba en la textura (d.y > 0)
  float bajo = smoothstep(0.2, 0.95, d.y / max(length(d.xy), 1e-5)) * step(1e-5, length(d.xy));
  col += lens * mask * bajo * 0.32;
  // El piso sube de 0.035 a 0.055 y el peso del fondo de 1.5 a 2.3. En la
  // referencia cada gota tiene SU punto de luz, y eso pasa porque atras hay un
  // cartel encendido: donde el fondo da, la gota tiene que encenderse fuerte.
  // DOC 12, C2: con el azulejo nuevo las gotas gordas tienen el techo mas chato y el
  // punto de brillo es mas chico; sube para que siga siendo el punto que las dibuja.
  col += d.w * mask * (0.14 + behind * 3.6) * vec3(1.0, 0.97, 0.92);
  /*
    DOC 10, C2: "QUE CUBRAN LA TOTALIDAD DE CADA VIDRIO, SIN ZONAS LISAS".

    La mascara ya cubria todo (con ?gotas=1 se ve el vidrio entero sembrado); lo que
    quedaba liso era la IMAGEN: delante de la calle negra cada gota refractaba negro,
    su especular tenia un piso de 0,055 y su filo uno del 40 %, y el parabrisas sobre la
    calle oscura salia como vidrio seco. Una gota de verdad, de noche y contra nada,
    igual se ve: es una lente chiquita que junta el resplandor naranja de las nubes y
    lo devuelve como un punto apagado. Eso es este termino —el cielo de NightSky, que
    es ese naranja sucio— sumado solo adentro de la gota, mas un piso de especular y de
    filo un poco mas alto. Sobre un cartel encendido no cambia nada: ahi manda behind.
  */
  col += mask * vec3(0.022, 0.0158, 0.0115) * 0.3 * (1.0 - smoothstep(0.02, 0.2, behind));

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
  /*
    El filo tambien toma algo de lo que tiene detras, aunque menos que el especular.

    Con el azulejo hay el doble de gotas que con las capas de antes, y un filo de
    brillo fijo sobre cada una dejaba el vidrio de abajo —detras del cual no hay
    nada encendido— salpicado parejo de anillos grises. En la referencia de nitidez
    las gotas sobre lo oscuro casi no se ven y las que tienen un cartel detras se
    encienden. Queda un piso del 40 % para que la gota sobre negro siga existiendo,
    que era el motivo del filo.
  */
  /*
    DOC 12, C2: EL FILO ES MAS OSCURO, NO MAS CLARO. En el contorno la superficie del
    agua esta casi de canto y desvia la luz que la atraviesa hacia afuera del ojo: el
    borde de una gota se ve como una linea fina mas oscura que lo que tiene atras. Es
    lo que la separa del fondo cuando el fondo es claro, que es justo donde antes se
    perdia. Un pixel de ancho, como el resto del borde.
  */
  // Medido contra 01-referencia-nitidez: a 0,55 las gotas chicas, que son casi todo
  // filo, salian como puntitos negros. A 0,22 el filo separa la gota del fondo claro
  // y sobre el fondo oscuro casi no se nota, que es lo que hace la referencia.
  col *= 1.0 - rim * 0.34;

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
  /** cuanta mugre tiene el vidrio POR DENTRO: dispersa aunque no llueva */
  mugre?: number
}

export class RainGlassEffect extends Effect {
  constructor({ intensity = 1, blur = 1, scatter = 0.55, mugre = 1 }: RainGlassOptions = {}) {
    super('RainGlassEffect', fragmentShader, {
      blendFunction: BlendFunction.NORMAL,
      attributes: EffectAttribute.DEPTH,
      defines: (() => {
        if (typeof window === 'undefined') return undefined
        const q = new URLSearchParams(location.search)
        const d = new Map<string, string>()
        if (q.get('gotas') === 'proc') d.set('GOTAS_PROCEDURALES', '1')
        else if (q.has('gotas')) d.set('MEDIR_GOTAS', '1')
        if (q.get('mugre') === 'ver') d.set('MEDIR_MUGRE', '1')
        return d.size ? d : undefined
      })(),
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
        ['uMugre', new THREE.Uniform(mugre)],
        ['uTile', new THREE.Uniform(null)],
        ['uMaskSize', new THREE.Uniform(new THREE.Vector2(2, 2))],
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
    // el tamaño de la mascara cambia con la ventana: se copia cada cuadro, es gratis
    const m = this.uniforms.get('uMask')!.value as THREE.Texture | null
    const img = m?.image as { width?: number; height?: number } | undefined
    if (img?.width && img?.height) {
      ;(this.uniforms.get('uMaskSize')!.value as THREE.Vector2).set(img.width, img.height)
    }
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

  set mugre(v: number) {
    this.uniforms.get('uMugre')!.value = v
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

  /** el azulejo de gotas horneado. Ver blender/gotas_tile.py */
  set tile(t: THREE.Texture | null) {
    this.uniforms.get('uTile')!.value = t
  }

  /** el render target donde se dibujaron los vidrios solos */
  set mask(t: THREE.Texture | null) {
    this.uniforms.get('uMask')!.value = t
  }
}
