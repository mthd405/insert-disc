import { useTexture } from '@react-three/drei'
import { useMemo } from 'react'
import * as THREE from 'three'

/**
 * Materiales PBR de verdad, mapeados en metros.
 *
 * Reemplaza a los procedurales de `surfaces.ts` para el interior del auto. El motivo
 * está en docs/04-correcciones.md y es el diagnóstico correcto: un grano dibujado con
 * ruido más un color plano se lee a videojuego de 2005, por buena que sea la luz. Un
 * material real no es "ruido con color". Son tres cosas que el ruido no da:
 *
 *   1. un albedo con manchas que no se repiten,
 *   2. una rugosidad que cambia POR DÓNDE SE TOCA la pieza, no al azar,
 *   3. un relieve con una escala física, la misma en todas las piezas.
 *
 * Los sets son CC0 de ambientCG (ver CREDITS.md y scripts/bajar_texturas.py).
 *
 * ---------------------------------------------------------------------------
 * POR QUÉ PROYECCIÓN TRIPLANAR Y NO LAS UV DEL MODELO
 *
 * Las UV que trae este modelo son de un Sketchfab de 2009, hechas para una textura
 * pintada a mano. Estiran distinto en cada una de las 4.660 islas de geometría: el
 * mismo grano sale fino en el tablero, grueso en la puerta y chorreado en el túnel.
 * Un grano que cambia de tamaño de una pieza a la de al lado es de las cosas que más
 * delatan un render, y no hay número de repeticiones que lo arregle, porque el
 * problema no es la escala sino que no hay UNA escala.
 *
 * La triplanar resuelve eso proyectando la textura desde los tres ejes del mundo y
 * mezclando según hacia dónde mira cada punto. La coordenada es la posición en
 * metros, así que el poro mide medio milímetro en toda la cabina, y encima es lo
 * mismo que hace el render de Cycles (blender/cycles_cabina.py), así que los dos
 * lados de la comparación miran la misma textura a la misma escala.
 *
 * Cuesta tres muestras por mapa en vez de una. A cambio no hay que tocar las UV del
 * modelo, que es trabajo manual sobre 4.660 islas.
 */

export type Juego = 'cuero' | 'plastico' | 'tela' | 'alfombra'

const RUTAS: Record<string, string> = {
  cuero_color: '/textures/cuero/color.jpg',
  cuero_normal: '/textures/cuero/normal.jpg',
  cuero_rough: '/textures/cuero/rough.jpg',
  plastico_color: '/textures/plastico/color.jpg',
  plastico_normal: '/textures/plastico/normal.jpg',
  plastico_rough: '/textures/plastico/rough.jpg',
  tela_color: '/textures/tela/color.jpg',
  tela_normal: '/textures/tela/normal.jpg',
  tela_rough: '/textures/tela/rough.jpg',
  alfombra_color: '/textures/alfombra/color.jpg',
  alfombra_normal: '/textures/alfombra/normal.jpg',
  alfombra_rough: '/textures/alfombra/rough.jpg',
  desgaste_rough: '/textures/desgaste/rough.jpg',
}

/**
 * El albedo medio REAL de cada mapa de color, en lineal, medido sobre el archivo.
 *
 * Hace falta porque el albedo de llegada no se elige en abstracto: se elige en
 * reflectancia. El plástico negro de un tablero refleja entre el 4 y el 6 % de la luz
 * que le llega — es gris muy oscuro, no negro. Pintarlo de negro absoluto, que es lo
 * que estaba, es exactamente lo que hace que un interior no se entienda: una
 * superficie que no devuelve nada solo existe donde le pega una luz rasante.
 *
 * Con la medición de cada textura, el tinte sale de una división y no de probar
 * valores hasta que "se vea bien".
 */
const MEDIDO: Record<Juego, [number, number, number]> = {
  cuero: [0.0103, 0.0091, 0.0096],
  plastico: [0.0256, 0.0246, 0.0226],
  tela: [0.359, 0.3449, 0.3792],
  alfombra: [0.0354, 0.0441, 0.0662],
}

/**
 * El rango real que ocupa cada mapa de rugosidad, medido sobre el archivo.
 *
 * Los mapas de ambientCG vienen con poquísimo recorrido —el del cuero va de 0,35 a
 * 0,40— porque describen UNA superficie fotografiada, no un rango de uso. Multiplicar
 * por ese mapa, que es lo único que sabe hacer three, deja la rugosidad plana. Hay
 * que normalizar el rango de entrada y después estirarlo al que le toca a cada pieza:
 * eso es lo que pide el punto A2 del documento.
 */
const RUG_SRC: Record<string, [number, number]> = {
  cuero: [0.349, 0.404],
  plastico: [0.38, 0.573],
  tela: [0.757, 0.957],
  alfombra: [0.855, 0.898],
  desgaste: [0.38, 0.557],
}

export interface SetsPBR {
  tex: Record<string, THREE.Texture>
}

/** Carga los sets. Suspende, así que el loader los espera junto con todo lo demás. */
export function usePBR(): SetsPBR {
  const tex = useTexture(RUTAS) as unknown as Record<string, THREE.Texture>
  return useMemo(() => {
    for (const [clave, t] of Object.entries(tex)) {
      t.wrapS = t.wrapT = THREE.RepeatWrapping
      // La repetición se hace en el shader, en metros. Dejarla en 1 acá es importante:
      // si además la hiciera la Texture, se multiplicarían las dos.
      t.repeat.set(1, 1)
      t.anisotropy = 8
      t.colorSpace = clave.endsWith('_color') ? THREE.SRGBColorSpace : THREE.NoColorSpace
      t.needsUpdate = true
    }
    return { tex }
  }, [tex])
}

export interface OpcionesPBR {
  juego: Juego
  /** reflectancia de llegada, en lineal: 0,04 a 0,06 para un negro de auto */
  albedo: [number, number, number]
  /** repeticiones por metro */
  escala: number
  /** rugosidad de llegada: [lo más pulido, lo más mate] */
  rugosidad: [number, number]
  relieve: number
  /** cuánto pesa el mapa de uso sobre la rugosidad: 0 pieza de museo, 1 veinte años */
  desgaste?: number
  /**
   * Hasta qué ángulo rasante la pieza se vuelve mate. Es el coseno del ángulo entre
   * la normal y la cámara: 0.32 son unos diecinueve grados del horizonte.
   *
   * Viene APAGADO (0) y se enciende pieza por pieza, a propósito: el brillo rasante
   * no siempre sobra. En el aro del volante es el filo que lo dibuja y en el espejo
   * es la pieza entera. Donde sí sobra es en el panel de puerta, que tiene una tira
   * de geometría de un polígono de ancho vista casi de canto.
   */
  rasante?: number
  /** polvo sobre las caras que miran para arriba (doc 11, punto 5): 0 nada, 1 un año sin pasarle un trapo */
  polvo?: number
  /** rayones finos en el plástico, de uñas, llaves y anillos */
  marcas?: number
  envMapIntensity?: number
  side?: THREE.Side
  nombre?: string
}

/**
 * Todos los materiales del interior, para poder darles el mapa de entorno de la
 * cabina en cuanto esté armado.
 *
 * Hace falta un registro porque el entorno no existe cuando se crean los materiales:
 * se captura con una cámara de cubo después de que la escena esté montada (ver
 * `EnvironmentProbe` en Lighting.tsx). Y tiene que ser un `envMap` propio y no
 * `scene.environment`, que es global: lo que entra por MI parabrisas no tiene por qué
 * reflejarse en el edificio de enfrente.
 */
export const MATERIALES_PBR: THREE.MeshStandardMaterial[] = []

/**
 * Clonar un material de estos. HAY QUE USAR ESTO Y NO `.clone()`.
 *
 * `Material.copy` de three copia una lista fija de propiedades, y `onBeforeCompile` y
 * `customProgramCacheKey` no están en esa lista. O sea que un clon sale SIN el parche:
 * se compila el MeshStandardMaterial de fábrica y las texturas se muestrean por las UV
 * del modelo en vez de por posición de mundo. Y como cada zona se clona para colgarle
 * su propio lightmap, eso significaba que casi todo el interior estaba usando las UV
 * malas mientras el original, que no se dibuja en ningún lado, tenía el parche puesto.
 *
 * Se ve exactamente como se esperaría: el grano estirado y de distinto tamaño en cada
 * pieza, que es el problema que la triplanar venía a resolver.
 */
export function clonarPBR(m: THREE.MeshStandardMaterial) {
  const c = m.clone()
  c.onBeforeCompile = m.onBeforeCompile
  c.customProgramCacheKey = m.customProgramCacheKey
  MATERIALES_PBR.push(c)
  darEntorno(c)
  return c
}

/**
 * El ultimo entorno de cabina que se capturo, para los materiales que lleguen TARDE.
 *
 * El reparto era de una sola vez: la sonda termina en el cuadro 25 y le pone el
 * entorno a todos los materiales que existan en ese momento. Un material creado
 * despues —porque `useMaterials` se volvio a evaluar, o porque una textura termino de
 * cargar y cambio las dependencias del memo— se quedaba sin entorno para siempre, y
 * no avisa: simplemente sale oscuro.
 *
 * Y oscuro de verdad. Medido con la cabina sin entorno, contra la misma toma con el
 * entorno puesto:
 *
 *     tablero   0.01699 -> 0.00199   -3.1 pasos
 *     consola   0.05500 -> 0.00888   -2.6 pasos
 *
 * O sea que el entorno de cabina NO es un toque de reflejo: es de donde sale casi
 * toda la luz del interior. Perderlo en silencio es perder la escena.
 */
let entornoCabina: THREE.Texture | null = null

function darEntorno(m: THREE.MeshStandardMaterial) {
  if (!entornoCabina || m.envMap === entornoCabina) return
  m.envMap = entornoCabina
  // el mapa de entorno cambia los defines del programa, así que hay que recompilar
  m.needsUpdate = true
}

export function ponerEntornoCabina(env: THREE.Texture) {
  entornoCabina = env
  for (const m of MATERIALES_PBR) darEntorno(m)
}

/**
 * Anotar un material que NO es de `materialPBR` para que tambien reciba el entorno de
 * cabina. Lo usan los vidrios.
 *
 * Se lo doy en cuanto exista y, si ya existe, en el acto: el orden entre la sonda y el
 * montaje del material no esta garantizado y esa carrera ya costo tres pasos de luz
 * una vez (ver el comentario de `entornoCabina`).
 */
export function pedirEntornoCabina(m: THREE.MeshStandardMaterial) {
  if (!MATERIALES_PBR.includes(m)) MATERIALES_PBR.push(m)
  darEntorno(m)
}

/*
  Donde van las manos (doc 11, punto 5): centro en el mundo y radio, en metros.
  Medidos con rayos desde la camara de manejo sobre la captura.
*/
const USO: [number, number, number, number][] = [
  // el pomo de la palanca
  [-0.035, 0.425, -0.33, 0.05],
  // el aro del volante, a las nueve y a las tres
  [-0.54, 0.6, -0.29, 0.075],
  [-0.22, 0.6, -0.29, 0.075],
]
const USO_UNIFORME = { uUso: { value: USO.map(([x, y, z, r]) => new THREE.Vector4(x, y, z, r)) } }

/* -------------------------------------------------------------------- GLSL */

const COMUN = /* glsl */ `
varying vec3 vTriPos;
varying vec3 vTriNrm;
`

const VERT = /* glsl */ `
vTriPos = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz;
vTriNrm = normalize( mat3( modelMatrix ) * objectNormal );
`

const FRAG_HEAD = /* glsl */ `
uniform float uEscala;
uniform vec2 uRug;
uniform vec2 uRugSrc;
uniform float uRelieve;
uniform float uDesgaste;
uniform sampler2D tDesgaste;
uniform vec2 uDesgSrc;
uniform float uRasante;
uniform float uPolvo;
uniform float uMarcas;
uniform vec4 uUso[${USO.length}];

// Los pesos de la mezcla. El exponente alto es lo que mantiene las caras planas
// limpias: con 1.0 un plano horizontal mezclaria las tres proyecciones y el grano
// saldria lavado. Con 6.0 solo las esquinas ven mas de una.
vec3 triPesos( vec3 n ) {
  vec3 w = pow( abs( n ), vec3( 6.0 ) );
  return w / max( 0.0001, w.x + w.y + w.z );
}

vec4 triMuestra( sampler2D t, vec3 p, vec3 w, float s ) {
  return texture2D( t, p.zy * s ) * w.x
       + texture2D( t, p.xz * s ) * w.y
       + texture2D( t, p.xy * s ) * w.z;
}

// Mezcla "whiteout" de Ben Golus. Mezclar tres mapas de normales promediandolos
// aplana el relieve justo en las esquinas, que es donde mas se nota; esto en cambio
// suma las pendientes y deja el eje de cada proyeccion mirando a donde tiene que
// mirar, asi que el relieve sobrevive a la mezcla.
vec3 triNormal( sampler2D t, vec3 p, vec3 n, vec3 w, float s, float k ) {
  vec3 nx = texture2D( t, p.zy * s ).xyz * 2.0 - 1.0;
  vec3 ny = texture2D( t, p.xz * s ).xyz * 2.0 - 1.0;
  vec3 nz = texture2D( t, p.xy * s ).xyz * 2.0 - 1.0;
  nx.xy *= k;
  ny.xy *= k;
  nz.xy *= k;
  nx = vec3( nx.xy + n.zy, abs( nx.z ) * n.x );
  ny = vec3( ny.xy + n.xz, abs( ny.z ) * n.y );
  nz = vec3( nz.xy + n.xy, abs( nz.z ) * n.z );
  return normalize( nx.zyx * w.x + ny.xzy * w.y + nz.xyz * w.z );
}

float normaliza( float v, vec2 r ) {
  return clamp( ( v - r.x ) / max( 0.001, r.y - r.x ), 0.0, 1.0 );
}
`

/* los pesos se calculan una vez, al principio de main() */
const FRAG_INICIO = /* glsl */ `
vec3 triN = normalize( vTriNrm ) * ( gl_FrontFacing ? 1.0 : -1.0 );
vec3 triW = triPesos( triN );
`

/*
  DOC 11, PUNTO 5: LA HISTORIA DEL AUTO, SUTIL.

  En la referencia nada esta limpio ni es de un solo color. Aca se agregan tres
  cosas que cuentan veinte años de uso sin que ninguna se lea como efecto:

  - POLVO en las caras que miran para arriba: el tablero de arriba, la repisa de la
    consola. Gris apenas mas claro que el plastico y mate, a manchones grandes (sale
    del mismo mapa de desgaste, a otra escala). De noche se nota donde mas importa:
    apaga un poco la franja especular del tablero donde hay polvo y la deja entera
    donde no.
  - BRILLO DE USO donde van las manos: el pomo de la palanca y el aro del volante a
    las nueve y a las tres. Esferas en el mundo (medidas con rayos desde la camara),
    adentro de las cuales la pieza esta pulida: mas lisa y un poco mas oscura.
  - MARCAS en el plastico: rayitas de tres centimetros, finas, en una de cada dos
    celdas de seis, cada una con su angulo. Apenas mas claras y mas lisas que el
    plastico. El ancho se ata al pixel (fwidth) para que no titilen.
*/
const FRAG_MAP = /* glsl */ `
diffuseColor *= triMuestra( map, vTriPos, triW, uEscala );
float polvo = 0.0;
if ( uPolvo > 0.0 ) {
  float manchas = normaliza( triMuestra( tDesgaste, vTriPos * 1.7 + 3.1, triW, uEscala * 0.09 ).g, uDesgSrc );
  polvo = uPolvo * smoothstep( 0.55, 0.92, triN.y ) * smoothstep( 0.2, 0.8, manchas );
  diffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.105, 0.1, 0.092 ), polvo * 0.32 );
}
float uso = 0.0;
for ( int i = 0; i < ${USO.length}; i++ ) {
  uso = max( uso, 1.0 - smoothstep( uUso[i].w * 0.35, uUso[i].w, distance( vTriPos, uUso[i].xyz ) ) );
}
diffuseColor.rgb *= 1.0 - 0.18 * uso;
float raya = 0.0;
if ( uMarcas > 0.0 ) {
  vec2 q = ( abs( triN.y ) > 0.7 ? vTriPos.xz : ( abs( triN.x ) > 0.7 ? vTriPos.zy : vTriPos.xy ) ) * 16.0;
  vec2 c = floor( q );
  vec2 f = fract( q );
  float h = fract( sin( dot( c, vec2( 41.3, 289.1 ) ) ) * 15731.7 );
  if ( h > 0.5 ) {
    float ang = h * 31.4;
    vec2 d = vec2( cos( ang ), sin( ang ) );
    vec2 p = f - 0.5 - ( vec2( fract( h * 7.1 ), fract( h * 3.3 ) ) - 0.5 ) * 0.4;
    float a = dot( p, vec2( -d.y, d.x ) );
    float largo = 1.0 - smoothstep( 0.12, 0.3, abs( dot( p, d ) ) );
    float ancho = fwidth( a ) + 0.004;
    raya = ( 1.0 - smoothstep( 0.0, ancho, abs( a ) ) ) * largo * uMarcas * fract( h * 13.7 );
  }
  diffuseColor.rgb += raya * 0.02;
}
`

const FRAG_ROUGH = /* glsl */ `
float rs = normaliza( triMuestra( roughnessMap, vTriPos, triW, uEscala ).g, uRugSrc );
float roughnessFactor = mix( uRug.x, uRug.y, rs );
if ( uDesgaste > 0.0 ) {
  // El mapa de uso va a una escala MUCHO mas grande que el grano: el desgaste son
  // manchones de diez centimetros, no textura. Es lo que hace que el aro del volante
  // brille donde se agarra y no en el resto, que es el punto A2 del documento.
  float dg = normaliza( triMuestra( tDesgaste, vTriPos, triW, uEscala * 0.09 ).g, uDesgSrc );
  roughnessFactor *= mix( 1.0 - uDesgaste * 0.75, 1.0 + uDesgaste * 0.3, dg );
}
/*
  DE CANTO, TODO SE PONE MATE. Y no es un truco: es lo que le falta al modelo.

  La raya celeste que cruza el panel de puerta —la que Santi ve por el rabillo del
  ojo y llama artifact— es la vidriera de enfrente reflejada en una tira de
  geometria de un poligono de ancho, puesta casi de canto a la camara. Pasa por
  arriba del rollo del tablero y sigue de largo, que es lo que la delata: no es un
  brillo sobre una pieza, es una hoja.

  Lo que la deja entrar es que el mapa de entorno de three NO TIENE OCLUSION DE
  HORIZONTE: a incidencia rasante devuelve lo que hay del otro lado de la superficie
  como si estuviera del lado de aca. Una superficie de verdad no hace eso — el
  relieve microscopico se tapa a si mismo y a noventa grados ya no refleja casi
  nada— pero GGX a secas no lo sabe y la IBL menos.

  Asi que la rugosidad sube cuando la cara se ve de canto: dentro de unos doce
  grados del horizonte la pieza va a su valor mas mate, y para cuando se ve de
  frente ya quedo en el suyo. Lo que mata es la hoja; la franja especular del
  tablero, que se ve a cuarenta grados, no se entera.
*/
if ( uRasante > 0.0 ) {
  vec3 haciaCamara = normalize( cameraPosition - vTriPos );
  float nv = abs( dot( triN, haciaCamara ) );
  roughnessFactor = mix( max( uRug.y, 0.85 ), roughnessFactor, smoothstep( 0.0, uRasante, nv ) );
}
roughnessFactor = mix( roughnessFactor, 0.92, polvo * 0.55 );
roughnessFactor *= 1.0 - 0.5 * uso;
roughnessFactor *= 1.0 - 0.35 * raya;
roughnessFactor = clamp( roughnessFactor, 0.015, 1.0 );

`

/*
  ACA ESTUVO EL ANTIALIAS ESPECULAR DEL INTERIOR, Y SE FUE PORQUE NO HACIA NADA.

  La idea era buena y el diagnostico era malo. Las aletas de las rejillas del tablero
  y el canto de arriba del tablero salen en la captura como LINEAS PUNTEADAS —tramos
  encendidos y tramos negros a lo largo de un borde que deberia ser continuo— y eso
  parece parpadeo especular de geometria fina, que es justo lo que el GSAA arregla en
  los biseles de la caja de CD.

  Medido: la energia de alta frecuencia en esas zonas se movio entre -0,1 % y +3,2 %,
  o sea nada, y del lado malo. Y mirando las dos capturas pegadas una encima de la
  otra, las rejillas quedan identicas.

  Por que no servia: el problema no es el BRILLO de la aleta, es su COBERTURA. El
  pixel no esta decidiendo mal cuanta luz refleja; esta decidiendo si la aleta esta o
  no esta. Ensanchar el lobulo especular no agrega informacion que nunca se muestreo.

  Lo que si lo arregla es muestrear mas, y esta en DPR de src/App.tsx.
*/

const FRAG_NORMAL = /* glsl */ `
normal = normalize( ( viewMatrix * vec4(
  triNormal( normalMap, vTriPos, triN, triW, uEscala, uRelieve ), 0.0 ) ).xyz );
`

/*
  ===========================================================================
  DRAMA (doc 09, D): MENOS RELLENO, MAS CONTRASTE
  ===========================================================================

  "Hoy el auto se ve muy iluminado y plasticoso". Las dos causas son de la luz y no
  del color:

  1. EL RELLENO SALE DEL ENTORNO. Ver el comentario de `entornoCabina`: sacarlo baja
     la cabina tres pasos. Y la difusa de un mapa de entorno es, por definicion, una
     luz que viene de TODOS lados: aclara parejo la cara de abajo del tablero, el
     costado de la consola y el fondo del hueco. Es exactamente la luz que delata un
     render. Aca se separa de su mitad especular —que es la que dibuja las curvas y se
     queda— y se baja sola (`uIblDifusa`).

  2. EL HORNEADO ES CHATO. Cycles reparte rebotes con generosidad y el lightmap a 9 lo
     multiplica todo por igual: el rincon recibe la misma proporcion que el tablero.
     Una curva sobre el lightmap (`uLmCurva`, por debajo de `uLmPivote`) hunde lo que
     recibe poca luz y deja como esta lo que recibe mucha. SOLO HUNDE: la primera
     version tambien subia lo que estaba arriba del pivote, y el tunel de la consola
     —que ya era lo mas claro del cuadro— salia color crema. Y tiene piso
     (`uLmPiso`): hundir sin limite deja la cara de la radio en negro, y dramatico no
     es negro.

  3. EL REFLEJO ES PAREJO. Un solo mapa de entorno para toda la cabina quiere decir
     que la cara de la radio, metida debajo del alero del tablero, refleja la misma
     ventanilla azul que el tablero de arriba. Eso era la franja azul que lavaba el
     frente del tablero. El lightmap SABE donde llega luz y donde no, asi que se usa
     como oclusion del reflejo: donde el horneado es oscuro, el reflejo baja a
     `uEspPiso`.

  4. PERO LOS BORDES SE QUEDAN. Con el reflejo apagado en la sombra, las rejillas y
     los cantos de la radio desaparecian. La luz de recorte de la foto de referencia
     es justamente eso: el reflejo en los angulos rasantes, donde la superficie se da
     vuelta. `uBorde` le devuelve el reflejo entero a lo que se ve de canto (fresnel
     de la normal con relieve) y se lo saca a lo que se ve de frente.

  Medido sobre el tunel de la consola, lo que pesa cada parte con los valores de
  antes: horneado 55 %, reflejo 40 %, difusa del entorno menos de 1 %. O sea que lo
  "plasticoso" era sobre todo reflejo, no relleno.

  Son uniforms COMPARTIDOS por todos los materiales del interior: un solo objeto, y
  en desarrollo queda en `window.__drama` para ajustarlo mirando la imagen.
*/
export const DRAMA = {
  uIblDifusa: { value: 0.5 },
  uLmCurva: { value: 1.5 },
  uLmPivote: { value: 0.15 },
  uEspPiso: { value: 0.3 },
  uLmPiso: { value: 0.3 },
  uBorde: { value: 1.0 },
  /*
    EL HUECO DE LOS PIES (doc 10, A1). Las dos "manchas claras y blandas abajo" de la
    captura C1 eran dos repisas chicas mirando para arriba a la altura de las
    rodillas: el borde de arriba del panel de la puerta (x -0,57) y el costado del
    tunel debajo del tablero (x -0,20), las dos a 45 cm del ojo y fuera de foco.
    Medido: la de la derecha es casi toda luz del entorno (75 -> 33 sin el), la de la
    izquierda horneado mas entorno. El entorno es una sola foto sacada en el medio de
    la cabina, asi que a todo lo que mira para arriba le da la luz del techo y del
    parabrisas, aunque este metido debajo del tablero. Ahi abajo no llega: adentro de
    esta caja el entorno se apaga y el horneado baja. La caja es simetrica respecto
    del eje del tunel, que no es x 0 sino -0,045 (las repisas estan en -0,20 y en
    +0,11): el hueco del acompañante tiene la misma repisa, y la consola y la palanca,
    que si reciben luz, quedan afuera.
  */
  uPozoCentro: { value: -0.045 },
  uPozoMin: { value: new THREE.Vector3(0.1, -0.1, 0.12) },
  uPozoMax: { value: new THREE.Vector3(0.8, 0.52, 0.66) },
  uPozo: { value: 1.0 },
  /*
    LA CALLE QUE ENTRA (doc 10, B3). Comparado contra R0-cycles-cabina.png, lo que
    faltaba no era cantidad de luz sino DONDE llega: en Cycles el techo tiene forma, el
    pilar y los cantos del tablero agarran un filo, y el tablero de la derecha se tine de
    rojo con el cartel. Aca esos lugares quedaban en negro, porque el horneado se aplasto
    con la curva de drama y el entorno es una sola foto sacada en el medio de la cabina.

    Es una luz analitica, sin texturas ni muestras: la calle como una fuente ancha
    delante del parabrisas, ambar a la izquierda (sodio) y roja a la derecha (el cartel),
    que cae con la distancia al vidrio. Tres usos:
      uRebote  la difusa sobre lo que mira al parabrisas
      uTecho   el techo apenas tocado: la luz que sube del asfalto mojado
      uCanto   el filo de lo que se ve de canto y mira hacia afuera
  */
  uRebote: { value: 1.2 },
  uTecho: { value: 2.0 },
  uCanto: { value: 1.2 },
}
if (import.meta.env.DEV && typeof window !== 'undefined') {
  ;(window as unknown as Record<string, unknown>).__drama = DRAMA
}

const FRAG_HEAD_DRAMA = /* glsl */ `
uniform float uIblDifusa;
uniform float uLmCurva;
uniform float uLmPivote;
uniform float uEspPiso;
uniform float uLmPiso;
uniform float uBorde;
uniform vec3 uPozoMin;
uniform vec3 uPozoMax;
uniform float uPozo;
uniform float uPozoCentro;
uniform float uRebote;
uniform float uTecho;
uniform float uCanto;
`

const FRAG_LUCES = /* glsl */ `
// el hueco de los pies, con cinco centimetros de transicion en cada borde
vec3 pozoP = vec3( abs( vTriPos.x - uPozoCentro ), vTriPos.yz );
vec3 pozoD = smoothstep( uPozoMin, uPozoMin + 0.05, pozoP )
           * ( 1.0 - smoothstep( uPozoMax - 0.05, uPozoMax, pozoP ) );
float pozo = pozoD.x * pozoD.y * pozoD.z * uPozo;
// la calle que entra por el parabrisas: ver uRebote en DRAMA
vec3 calleN = inverseTransformDirection( normal, viewMatrix );
vec3 calleTinte = mix( vec3( 1.0, 0.5, 0.17 ), vec3( 1.0, 0.13, 0.1 ), smoothstep( -0.35, 0.55, vTriPos.x ) );
float calleCerca = exp( -max( 0.0, vTriPos.z + 0.3 ) / 0.55 ) * ( 1.0 - pozo );
float calleMira = saturate( dot( calleN, vec3( 0.0, 0.34, -0.94 ) ) );
float calleTecho = saturate( -calleN.y ) * smoothstep( 0.8, 0.92, vTriPos.y ) * exp( -max( 0.0, vTriPos.z + 0.3 ) / 0.9 );
float lmLum = 1.0;
#ifdef USE_LIGHTMAP
  vec4 lightMapTexel = texture2D( lightMap, vLightMapUv );
  lmLum = max( 1e-4, dot( lightMapTexel.rgb, vec3( 0.2126, 0.7152, 0.0722 ) ) );
#endif
#if defined( RE_IndirectDiffuse )
  #ifdef USE_LIGHTMAP
    vec3 lightMapIrradiance = lightMapTexel.rgb
      * clamp( pow( lmLum / uLmPivote, uLmCurva - 1.0 ), uLmPiso, 1.0 ) * lightMapIntensity;
    irradiance += lightMapIrradiance * ( 1.0 - 0.75 * pozo );
  #endif
  irradiance += calleTinte * ( calleMira * calleCerca * uRebote + calleTecho * uTecho );
  #if defined( USE_ENVMAP ) && defined( ENVMAP_TYPE_PMREM )
    iblIrradiance += getIBLIrradiance( geometryNormal ) * uIblDifusa * ( 1.0 - pozo );
  #endif
#endif
#if defined( USE_ENVMAP ) && defined( RE_IndirectSpecular )
  vec3 iblRadiance = getIBLRadiance( geometryViewDir, geometryNormal, material.roughness );
  float rasante = pow( 1.0 - saturate( dot( normal, geometryViewDir ) ), 3.0 ) * uBorde;
  float luzLocal = smoothstep( 0.0, uLmPivote * 2.5, lmLum );
  radiance += iblRadiance * mix( uEspPiso, 1.0, saturate( max( luzLocal, rasante ) ) ) * ( 1.0 - 0.85 * pozo );
#endif
// el filo: lo que se ve de canto y mira hacia la calle agarra su color
float calleRas = pow( 1.0 - saturate( dot( normal, geometryViewDir ) ), 4.0 );
radiance += calleTinte * calleRas * saturate( calleMira + 0.5 * saturate( calleN.y ) ) * calleCerca * uCanto;
`

/**
 * Arma el material. Es un MeshStandardMaterial de three con el muestreo cambiado:
 * así sigue recibiendo lightMap, envMap, niebla y todo lo demás sin reimplementar
 * nada, que es lo que pasaría con un ShaderMaterial a mano.
 */
export function materialPBR(sets: SetsPBR, o: OpcionesPBR) {
  const t = sets.tex
  const medido = MEDIDO[o.juego]
  const mat = new THREE.MeshStandardMaterial({
    name: o.nombre ?? o.juego,
    map: t[o.juego + '_color'],
    normalMap: t[o.juego + '_normal'],
    roughnessMap: t[o.juego + '_rough'],
    metalness: 0,
    roughness: 1,
    side: o.side ?? THREE.FrontSide,
    envMapIntensity: o.envMapIntensity ?? 1,
  })
  // El tinte es una división, no un gusto: albedo que quiero sobre albedo que tiene
  // la textura. Se escribe en lineal directo para que no lo toque la conversión sRGB.
  mat.color.setRGB(
    o.albedo[0] / medido[0],
    o.albedo[1] / medido[1],
    o.albedo[2] / medido[2],
    THREE.LinearSRGBColorSpace,
  )

  const uniforms = {
    uEscala: { value: o.escala },
    uRug: { value: new THREE.Vector2(o.rugosidad[0], o.rugosidad[1]) },
    uRugSrc: { value: new THREE.Vector2(...RUG_SRC[o.juego]) },
    uRelieve: { value: o.relieve },
    uDesgaste: { value: o.desgaste ?? 0 },
    tDesgaste: { value: t.desgaste_rough },
    uDesgSrc: { value: new THREE.Vector2(...RUG_SRC.desgaste) },
    uRasante: { value: o.rasante ?? 0 },
    uPolvo: { value: o.polvo ?? 0 },
    uMarcas: { value: o.marcas ?? 0 },
  }
  // queda a mano para poder tocarlo desde la consola del navegador sin recompilar
  ;(mat as unknown as Record<string, unknown>).uniforms = uniforms

  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms, DRAMA, USO_UNIFORME)
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\n' + COMUN)
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n' + VERT)
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\n' + COMUN + FRAG_HEAD + FRAG_HEAD_DRAMA)
      .replace(
        '#include <clipping_planes_fragment>',
        '#include <clipping_planes_fragment>\n' + FRAG_INICIO,
      )
      .replace('#include <map_fragment>', FRAG_MAP)
      .replace('#include <roughnessmap_fragment>', FRAG_ROUGH)
      .replace('#include <normal_fragment_maps>', FRAG_NORMAL)
      .replace('#include <lights_fragment_maps>', FRAG_LUCES)
  }
  // Sin esto, three reusa el programa compilado de otro material que tenga las mismas
  // opciones y el parche no se aplica: la clave de caché no mira onBeforeCompile.
  mat.customProgramCacheKey = () => 'pbr-triplanar'
  MATERIALES_PBR.push(mat)
  darEntorno(mat)
  return mat
}

/**
 * Antialias especular por varianza de la normal.
 *
 * Esto es el punto E3 del documento: los CDs parpadean al mover la cámara. No es un
 * problema de muestreo de la imagen —subir el antialias del cuadro no lo arregla— es
 * un problema de muestreo de la NORMAL.
 *
 * Qué pasa. Un bisel de 0,35 mm en el borde de una caja de CD ocupa menos de un píxel
 * en pantalla, pero gira la normal treinta o cuarenta grados. Con rugosidad baja, el
 * lóbulo especular es angosto: la luz se refleja hacia la cámara solo en una franja
 * finísima de orientaciones. Entonces, de un cuadro al siguiente, ese píxel pasa de
 * "la normal cae dentro del lóbulo" a "no cae" con cualquier movimiento mínimo de la
 * cabeza, y el resultado es un destello que prende y apaga. Es la misma razón por la
 * que un techo de chapa a lo lejos titila cuando uno maneja.
 *
 * El arreglo, que es el estándar (Kaplanyan / Tokuyoshi): si en un píxel la normal
 * varía mucho, ese píxel no representa UNA orientación sino un abanico de
 * orientaciones, así que el material ahí es efectivamente más rugoso de lo que dice
 * el material. Se mide cuánto varía la normal entre píxeles vecinos con las derivadas
 * de pantalla y esa varianza se suma a la rugosidad al cuadrado.
 *
 * Lo bueno es que se apaga solo donde no hace falta: en una superficie plana las
 * derivadas valen cero y la rugosidad queda tal cual. Solo actúa en los bordes, que
 * es exactamente donde está el problema.
 */
const GSAA = /* glsl */ `
#include <roughnessmap_fragment>
{
  /*
    Se usa vNormal y no la variable normal: en el shader de three, roughnessmap_fragment va
    ANTES que normal_fragment_begin, asi que a esta altura esa variable todavia no
    existe. vNormal es la normal interpolada del vertice, que es justo la que
    cuenta la curvatura de la geometria — y el bisel de la caja es geometria, no
    mapa de normales.
  */
  vec3 dnx = dFdx( vNormal );
  vec3 dny = dFdy( vNormal );
  // varianza de la normal en el pixel, acotada para que un borde muy filoso no
  // convierta el material en papel secante
  float varianza = min( 0.5 * ( dot( dnx, dnx ) + dot( dny, dny ) ), 0.16 );
  roughnessFactor = sqrt( roughnessFactor * roughnessFactor + varianza );
}
`

export function antiAliasEspecular<T extends THREE.Material>(mat: T): T {
  const previo = mat.onBeforeCompile
  mat.onBeforeCompile = (shader, renderer) => {
    previo?.call(mat, shader, renderer)
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <roughnessmap_fragment>',
      GSAA,
    )
  }
  const clavePrevia = mat.customProgramCacheKey
  mat.customProgramCacheKey = () => (clavePrevia ? clavePrevia.call(mat) : '') + '|gsaa'
  return mat
}

/**
 * Le pone TECHO al brillo de una superficie.
 *
 * Es el punto F1 del documento, literal: "el punto más brillante del CD no puede
 * superar el de la luz de calle más brillante que haya en pantalla".
 *
 * POR QUÉ UN TOPE Y NO UN AJUSTE DE RUGOSIDAD Y DE LUCES
 *
 * Porque se intentó y no funciona, y el motivo es estructural. El brillo que molesta
 * aparece en UN ángulo entre todos los posibles: es un lóbulo especular angosto, así
 * que barrer el disco 360 grados de a diez no garantiza encontrarlo, y dos corridas
 * del mismo ajuste daban 25 y 287 píxeles saturados según dónde hubiera quedado la
 * rotación de antes. Medido así, cualquier número que uno elija está elegido contra el
 * ruido. Y aunque uno acertara, el ajuste quedaría atado a las luces de hoy: la ronda
 * que viene mueve una potencia y el reflejo vuelve.
 *
 * Un tope no se ajusta: se cumple. Pase lo que pase con las luces, con el entorno y
 * con el ángulo, esta superficie no puede pasar de acá. Es la diferencia entre esperar
 * que no sature y que no pueda.
 *
 * CÓMO. Se recorta la LUMINANCIA y no cada canal por separado. Recortar por canal le
 * cambia el color al reflejo —el canal que se pasa se achata y los otros no, así que
 * un brillo cálido se vuelve rosa— que es el defecto clásico del recorte en RGB. Al
 * escalar los tres por el mismo factor, el reflejo se apaga sin cambiar de color.
 *
 * EL NÚMERO. Va en unidades LINEALES de escena, antes del mapeo de tono, y salió de
 * medir: con el disco girando 360 grados en los dos ejes y contando píxeles recortados
 * sobre la superficie del CD, 2.0 dejaba decenas, 0.8 dejaba tres y 0.6 no deja
 * ninguno. No es "el valor físicamente correcto": es el más alto que cumple el
 * criterio, que es lo que uno quiere de un techo — que apenas moleste y nunca falle.
 *
 * Se puede pisar con `?tope=0.05` para ver de un vistazo si está mordiendo.
 */
const TOPE_POR_DEFECTO =
  typeof window !== 'undefined' && new URLSearchParams(location.search).has('tope')
    ? parseFloat(new URLSearchParams(location.search).get('tope')!)
    : 0.6

export function toparBrillo<T extends THREE.Material>(mat: T, tope = TOPE_POR_DEFECTO): T {
  const previo = mat.onBeforeCompile
  mat.onBeforeCompile = (shader, renderer) => {
    previo?.call(mat, shader, renderer)
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <opaque_fragment>',
      `
      {
        float lum = dot(outgoingLight, vec3(0.2126, 0.7152, 0.0722));
        float tope = ${tope.toFixed(4)};
        if (lum > tope) outgoingLight *= tope / lum;
      }
      #include <opaque_fragment>
      `,
    )
  }
  const clavePrevia = mat.customProgramCacheKey
  mat.customProgramCacheKey = () =>
    (clavePrevia ? clavePrevia.call(mat) : '') + '|tope' + tope.toFixed(3)
  return mat
}

/**
 * EL REFLEJO DE UN PLÁSTICO TRANSPARENTE NO SE VA CON LA TRANSPARENCIA.
 *
 * Encontrado al rehacer el set de estudio mirando la caja de Monkey Island. Con
 * `transparent` y `opacity`, three escribe el color con su alfa y la mezcla multiplica
 * TODO por ese alfa: el cuerpo del plástico, que está bien, y el reflejo de la
 * superficie, que no. La tapa de la caja va a 0.17, así que devolvía el 17 % de lo que
 * le llegaba, y por eso se veía plana: de frente no reflejaba nada.
 *
 * En un acrílico de verdad el reflejo lo hace la superficie y está entero, sea el
 * plástico transparente o no. Lo que deja pasar la transparencia es lo de ATRÁS.
 *
 * Se arregla con alfa premultiplicado: el cuerpo se escribe multiplicado por el alfa,
 * el reflejo se suma entero (base más laca, con el mismo techo de brillo de F1), y la
 * mezcla deja pasar lo de atrás según el alfa.
 */
export function reflejoPleno<T extends THREE.MeshPhysicalMaterial>(mat: T, tope = TOPE_POR_DEFECTO): T {
  mat.premultipliedAlpha = true
  const previo = mat.onBeforeCompile
  mat.onBeforeCompile = (shader, renderer) => {
    previo?.call(mat, shader, renderer)
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <opaque_fragment>',
        `
      vec3 brilloPleno = totalSpecular;
      #ifdef USE_CLEARCOAT
        brilloPleno = brilloPleno * ( 1.0 - material.clearcoat * Fcc ) + ( clearcoatSpecularDirect + clearcoatSpecularIndirect ) * material.clearcoat;
      #endif
      {
        float lumP = dot( brilloPleno, vec3( 0.2126, 0.7152, 0.0722 ) );
        if ( lumP > ${tope.toFixed(4)} ) brilloPleno *= ${tope.toFixed(4)} / lumP;
      }
      #include <opaque_fragment>
      `,
      )
      .replace(
        '#include <premultiplied_alpha_fragment>',
        `#include <premultiplied_alpha_fragment>
      #ifdef PREMULTIPLIED_ALPHA
        gl_FragColor.rgb += brilloPleno * ( 1.0 - gl_FragColor.a );
      #endif
      `,
      )
  }
  const clavePrevia = mat.customProgramCacheKey
  mat.customProgramCacheKey = () => (clavePrevia ? clavePrevia.call(mat) : '') + '|pleno'
  return mat
}
