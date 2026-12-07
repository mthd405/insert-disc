import { useGLTF } from '@react-three/drei'
import { useMemo } from 'react'
import * as THREE from 'three'
import { clonarPBR, materialPBR, usePBR } from '../shaders/pbr'
import { cueroDelVolante, Emblema } from './Volante'

/**
 * El interior del auto, ya no es proxy.
 *
 * Sale de `blender/car_interior.py`: el modelo de Gerhald (CC BY 4.0, ver CREDITS.md)
 * escalado a 145 cm de cabina, reorientado al espacio de la escena y partido en zonas.
 * Son 21.378 triangulos repartidos en siete zonas mas el volante y la consola.
 *
 * Las zonas no son piezas de diseno: el modelo viene como una sola malla y se separa
 * en 4.660 islas de geometria sueltas, que despues se agrupan por DONDE ESTAN en la
 * cabina. Eso alcanza para darle un material a cada una, que es lo unico que hace
 * falta, y deja siete draw calls en vez de cuatro mil seiscientos.
 */

const MODEL = '/models/interior.glb'
useGLTF.preload(MODEL)

/** El asiento del conductor no se dibuja: estas sentado en el. */
const HIDDEN = new Set(['zona_asientos'])

/**
 * Cuanto pesa la luz horneada.
 *
 * Es PI, y no un numero elegido a ojo. Sale de que los dos lados usan convenciones
 * distintas y hay que traducir una vez.
 *
 * Blender hornea DIFFUSE sin pasada de color y guarda B, el valor tal que el color
 * final es albedo por B. Como el color final de una superficie difusa es
 * albedo / pi por la irradiancia E, lo que queda guardado es B = E / pi.
 *
 * three hace otra cosa: suma el texel del lightmap a la IRRADIANCIA y despues aplica
 * su propio albedo / pi. O sea que espera E, no E / pi. La traduccion entre los dos
 * es multiplicar por pi, y no hay nada mas.
 *
 * Que antes estuviera en 0.55 es la prueba de que nunca se habia hecho esa cuenta:
 * el valor se habia ido buscando a ojo contra un albedo del interior treinta veces
 * mas bajo del que corresponde. Ahora los dos lados hablan en watts.
 *
 * Lo unico que queda afuera de la cuenta es el techo de 1.0 del PNG: una irradiancia
 * mayor que pi se recorta al guardarse. Pasa solo en el borde de las aberturas.
 *
 * ---------------------------------------------------------------------------
 * POR QUE AHORA ES 14 Y NO PI
 *
 * Pi sigue siendo la conversion correcta entre lo que guarda Blender y lo que espera
 * three, y la cuenta de arriba no cambia. Lo que cambio es que esa conversion resuelve
 * la RADIOMETRIA y no el resto de la cadena, y el resto de la cadena tiene dos cosas
 * que no son equivalentes entre los dos lados:
 *
 *   1. El horneado guarda en un PNG de 8 bits con techo en 1.0, asi que toda
 *      irradiancia mayor que pi se recorta. En una escena que vive en la punta de
 *      abajo del rango, eso no se nota arriba: se nota en que el archivo usa una
 *      fraccion chiquita de su rango util y el ruido de cuantizacion pesa.
 *   2. El cubo de entorno de la cabina y las tres luces de area vivas aportan ademas,
 *      y lo hacen con otra distribucion.
 *
 * O sea que pi es el numero correcto para una cadena ideal y esta no lo es. El valor
 * de produccion sale de MEDIR contra `docs/capturas/R0-cycles-cabina.png`.
 *
 * ESTUVO EN 14 Y BAJO A 9, y la correccion enseña algo. El 14 se eligio midiendo
 * contra un lightmap ROTO: las UV del horneado se empaquetaban con una isla por CARA,
 * asi que cada triangulo recibia un valor plano y distinto del de al lado. Eso no solo
 * dibujaba la malla —"se ven triangulos por todos lados"— sino que ademas ensuciaba de
 * brillo, y para que la escena se leyera a traves de ese ruido hacia falta subir el
 * mapa mas de lo que correspondia.
 *
 * Con el horneado arreglado (ver `lightmap_uv` en blender/car_interior.py), medido de
 * nuevo zona por zona: a 9 la puerta queda a -0,10 pasos de R0, la consola a +0,57 y
 * el volante a +0,73. A 14 se van a +0,67, +1,56 y +1,78. El numero mas bajo no es
 * solo mas lindo: es el que acierta.
 *
 * Se puede pisar con `?lm=2` para probar sin recompilar.
 */
const LIGHTMAP_INTENSITY =
  typeof window !== 'undefined' && new URLSearchParams(location.search).has('lm')
    ? parseFloat(new URLSearchParams(location.search).get('lm')!)
    : 9

/*
  El TECHO va a doble cara. Los demas, no.

  Esto es lo que hacia que el auto pareciera descapotable, y no habia gotas de mas ni
  techo de menos: el techo esta, pero con buena parte de sus normales mirando hacia
  AFUERA, como corresponde a un modelo pensado para verse por fuera. Desde el asiento
  uno mira la cara de atras de esa chapa, y la cara de atras no se dibuja: el
  descarte de caras traseras la saca, y por el agujero se ve la ciudad.

  Por que SOLO el techo: puesto en todo el interior aparecen caras que el descarte
  estaba sacando con razon —la cara interna de la chapa de la puerta, el respaldo del
  asiento— y se plantan entre vos y la ventanilla como paneles negros. El descarte de
  caras traseras no es un error que haya que apagar; es lo que mantiene el interior
  limpio. El techo es la excepcion porque ahi la normal esta al reves.
*/
const DOBLE = THREE.DoubleSide

/**
 * Un material por zona, todos sobre los mismos sets PBR.
 *
 * Lo que cambia entre ellos no es el color: es CÓMO RESPONDEN A LA LUZ, que es lo
 * que pide el punto A3 del documento. Los albedos están todos en la misma franja
 * —entre 3 y 7,5 % de reflectancia, que es lo que mide de verdad el negro de un
 * auto— y lo que separa el cuero del plástico y de la tela es la rugosidad, cuánto
 * entorno devuelven y el tamaño del poro.
 *
 * Los números de albedo van en LINEAL, que es donde la física tiene sentido. Un
 * plástico negro de tablero refleja entre el 4 y el 6 %; eso en sRGB es más o menos
 * #3d3d3f, un gris de pantalla que parece clarísimo y en la escena es casi negro.
 * Escribirlo como "#050507", que es lo que estaba, es pedirle a la superficie que no
 * devuelva nada: entonces solo se ve donde le pega una luz rasante, y eso es un
 * dibujo con contorno, no un objeto.
 */
/**
 * Cuanto pesa el reflejo del entorno en TODO el interior, de una sola vez.
 *
 * Los siete numeros de `envMapIntensity` de aca abajo son relativos entre si y estan
 * bien: dicen que el tablero refleja mas que la alfombra y que el espejo mas que los
 * dos. Esto es el nivel general, para poder moverlo sin tocar siete numeros y romper
 * un balance que si funciona.
 *
 * QUEDA EN 1 PORQUE LA MEDICION DIJO QUE SI, en contra de lo que parecia.
 *
 * El razonamiento era: ahora que el horneado trae las luces de area, su difusa esta
 * contada dos veces y el entorno habia crecido ronda a ronda para tapar el agujero que
 * dejaba el horneado viejo; o sea que los dos tendrian que bajar. Se probo bajar el
 * entorno a 0,7 y las areas vivas a un cuarto, y comparado contra R0 zona por zona el
 * ajuste EMPEORO: el error cuadratico medio pasa de 1,38 a 1,67 pasos, y la curva de
 * arriba del tablero —que en R0 es la superficie mas clara del interior— se cae dos
 * pasos y medio. Subir el lightmap para compensar no lo arregla: levanta todo lo demas
 * antes de que el tablero llegue.
 *
 * La lectura es que la cadena pierde energia en lugares que la teoria no cuenta: el
 * horneado recorta en 1.0 sobre 8 bits y el cubo de la cabina es de 256. Lo que las
 * luces vivas devuelven no es solo brillo, es tambien lo que esas dos cosas se comen.
 * Asi que la doble contabilidad existe y se acepta a sabiendas, con el numero medido.
 *
 * Se puede pisar con `?envcab=0.7` para volver a probarlo sin recompilar.
 *
 * ---------------------------------------------------------------------------
 * DE 1 A 1,15: LA COMPENSACION DE HABER APAGADO LA CALLE, QUE RESULTO SER CHICA
 *
 * El cubo de la cabina se captura de la ciudad (ver `EnvironmentProbe` en
 * Lighting.tsx), asi que al bajar la calle —que es lo que se pidio— era de esperar
 * que el interior se cayera con ella. Medido, en luminancia lineal, con la calle ya
 * baja y sin compensar nada:
 *
 *     zona        antes      calle baja    diferencia
 *     tablero     0.00605    0.00513       -0.24 pasos
 *     puerta      0.00290    0.00240       -0.27
 *     consola     0.02819    0.02661       -0.08
 *     volante     0.00859    0.00676       -0.35
 *
 * O sea: casi nada. La cabina NO la ilumina la calle, la ilumina el horneado, y el
 * cubo de entorno aporta sobre todo las franjas de las aberturas, que se generan
 * aparte y no cambiaron. Interpolando entre envcab 1 y 2,15 hasta volver al valor de
 * antes, las zonas piden 1.12, 1.14, 1.06 y 1.44 (el volante pide mas porque recibe
 * la dispersion del parabrisas, que SI es luz de afuera y tiene que bajar). 1,15.
 *
 * ---------------------------------------------------------------------------
 * COMO CASI ME COMO UN 2,15
 *
 * La primera vuelta de esta misma medicion dijo que la cabina caia a la DECIMA parte
 * y que hacia falta multiplicar por ocho. Era mentira, y la mentira vale escribirla
 * porque es facil de repetir: el panel del navegador estrangula `requestAnimationFrame`
 * a un cuadro por segundo cuando la pestania no esta a la vista, y la sonda de
 * entorno captura el cubo en el cuadro 25. A un cuadro por segundo, eso son
 * VEINTISEIS SEGUNDOS. Yo esperaba cinco y capturaba la escena todavia sin entorno.
 *
 * No se notaba porque una escena sin entorno no se ve rota: se ve oscura, que es
 * exactamente lo que yo estaba tratando de medir.
 *
 * La captura ahora espera a que exista `window.__scene`, que la sonda asigna JUSTO
 * despues de capturar el cubo. Es la unica senal confiable: el reloj no sirve cuando
 * no sabes a que velocidad corre el reloj del otro lado.
 */
const PESO_ENTORNO =
  typeof window !== 'undefined' && new URLSearchParams(location.search).has('envcab')
    ? parseFloat(new URLSearchParams(location.search).get('envcab')!)
    : 1.15

/**
 * Cuanto de canto tiene que verse una cara del panel de puerta para ponerse mate.
 * Se puede tocar con `?rasante=` para comparar sin recompilar. Ver la nota del
 * termino rasante en `shaders/pbr.ts`.
 */
const RASANTE =
  typeof window !== 'undefined' && new URLSearchParams(location.search).has('rasante')
    ? parseFloat(new URLSearchParams(location.search).get('rasante')!)
    : 0.32

/** `?polvo=0&marcas=0` apaga el desgaste del doc 11 para comparar */
const num = (clave: string, porDefecto: number) => {
  if (typeof window === 'undefined') return porDefecto
  const v = parseFloat(new URLSearchParams(location.search).get(clave) ?? '')
  return Number.isFinite(v) ? v : porDefecto
}

function useMaterials() {
  const sets = usePBR()
  return useMemo(() => {
    /** tablero, consola y lo que no es puerta: plástico soft-touch, casi liso */
    const plastico = materialPBR(sets, {
      nombre: 'tablero',
      juego: 'plastico',
      albedo: [0.052, 0.05, 0.05],
      // 5 repeticiones por metro: la textura cubre 20 cm, que es el tamaño al que el
      // poro de un soft-touch se insinúa sin leerse como piel de naranja
      escala: 5,
      // El recorrido de rugosidad es lo que dibuja la franja especular larga que
      // cruza la curva del tablero. Un valor fijo da una franja de ancho constante,
      // que se lee a plástico de juego; con recorrido, la franja se abre y se cierra
      // siguiendo el uso de la pieza.
      rugosidad: [0.36, 0.66],
      relieve: 0.35,
      desgaste: 0.35,
      polvo: num('polvo', 0.75),
      marcas: num('marcas', 1),
      envMapIntensity: 1.6,
    })

    /**
     * El panel de puerta. Más mate y con el grano más grande que el tablero: es
     * vinilo sobre cartón, no soft-touch. Y le sigue haciendo falta rugosidad alta
     * por el canto donde se junta con el tablero: ahí hay una tira de geometría de
     * un polígono de ancho, casi de canto a la cámara, que con rugosidad baja
     * devuelve la vidriera de enfrente como una raya celeste entrecortada.
     */
    const puerta = materialPBR(sets, {
      nombre: 'puerta',
      juego: 'plastico',
      albedo: [0.045, 0.043, 0.044],
      escala: 4,
      rugosidad: [0.46, 0.8],
      relieve: 0.4,
      desgaste: 0.5,
      polvo: num('polvo', 0.75) * 0.5,
      marcas: num('marcas', 1) * 1.3,
      envMapIntensity: 0.9,
      // es LA pieza del canto de un poligono de ancho, asi que se le da mas que al resto
      rasante: RASANTE,
    })

    /** el techo: fieltro de fibra fina, lo más claro de la cabina y lo más mate */
    const tela = materialPBR(sets, {
      nombre: 'techo',
      juego: 'tela',
      albedo: [0.075, 0.073, 0.078],
      escala: 9,
      rugosidad: [0.74, 0.96],
      relieve: 0.6,
      envMapIntensity: 0.55,
      side: DOBLE,
    })

    /** el piso: pelo denso, lo más oscuro, no devuelve nada */
    const alfombra = materialPBR(sets, {
      nombre: 'alfombra',
      juego: 'alfombra',
      albedo: [0.03, 0.029, 0.031],
      escala: 10,
      rugosidad: [0.82, 0.98],
      relieve: 0.7,
      envMapIntensity: 0.35,
    })

    /**
     * El aro del volante. Es lo que está MÁS CERCA de los ojos y lo que uno conoce
     * de memoria al tacto, así que es donde más cuenta el acierto y donde más se
     * nota la exageración. Poro fino, rugosidad baja, y el desgaste casi al máximo:
     * las manos pulen el aro por donde se agarra y lo dejan mate por detrás. Esa
     * diferencia es lo único que separa un volante de un toroide negro.
     */
    // doc 13, A: con el cuero de las uniones (ver Volante.tsx)
    const volante = cueroDelVolante(materialPBR(sets, {
      nombre: 'volante',
      juego: 'cuero',
      albedo: [0.036, 0.034, 0.034],
      escala: 11,
      rugosidad: [0.22, 0.52],
      relieve: 0.4,
      desgaste: 0.85,
      envMapIntensity: 2.0,
    }))

    /** la tapa del apoyabrazos, donde va el codo: cuero, poro un poco más grande */
    const cuero = materialPBR(sets, {
      nombre: 'cuero',
      juego: 'cuero',
      albedo: [0.044, 0.041, 0.04],
      escala: 7,
      rugosidad: [0.3, 0.62],
      relieve: 0.45,
      desgaste: 0.6,
      envMapIntensity: 1.2,
    })

    /**
     * El retrovisor.
     *
     * Es la única superficie de la cabina que no es plástico negro, y hace más de lo
     * que parece: cuelga en el medio del parabrisas, contra la zona más brillante
     * del cuadro, así que es lo primero que el ojo encuentra. En la referencia el
     * espejo tiene la calle adentro y eso solo ya cuenta que hay un mundo detrás.
     */
    const espejo = new THREE.MeshStandardMaterial({
      color: '#6a7078',
      roughness: 0.09,
      metalness: 1,
      envMapIntensity: 1.1,
    })
    espejo.onBeforeCompile = parcheEspejo
    espejo.customProgramCacheKey = () => 'espejo-retrovisor'

    const todos = { plastico, tela, alfombra, volante, puerta, cuero, espejo }
    for (const m of Object.values(todos)) m.envMapIntensity *= PESO_ENTORNO
    return todos
  }, [sets])
}

/*
  DOC 10, B2: EL RETROVISOR NO SE LEIA.

  Era una sola pieza de metal gris pulido, carcasa y vidrio juntos, reflejando el cubo
  de entorno. Y el cubo, hacia ATRAS del auto, no tiene nada: la ciudad esta armada
  para el parabrisas. Asi que el espejo devolvia negro y, contra el cartel del kiosco
  que tiene detras, quedaba como una silueta oscura sin forma —la mitad de lo que hacia
  que esa zona se leyera como "un colectivo"—.

  Un retrovisor de noche son dos cosas, y se separan aca por la orientacion de la cara:

  LA CARCASA es plastico negro, y lo que la dibuja es el filo: el canto de arriba y los
  costados agarran la luz de la calle que entra por el parabrisas, que es calida (sodio,
  neon). Eso es un rim por Fresnel, con mas peso arriba que abajo porque la luz viene
  de arriba y de adelante.

  EL VIDRIO, la cara que mira al conductor, con su bisel negro de cinco milimetros,
  muestra lo que hay atras: el marco oscuro de la luneta y, adentro, la calle de atras
  desenfocada —el resplandor de sodio abajo, un farol alto, un neon rojo y los faros de
  un auto estacionado—. Sale de una funcion y no de una textura: son cuatro manchas
  suaves, y la placa las calcula en 152 triangulos. La imagen se corre con la cabeza
  (paralaje con la direccion de vista), que es lo que hace que un espejo sea un espejo y
  no un cartel pegado.

  Las medidas salen de la caja de la malla: x -0,139 a 0,092, y 0,734 a 0,806, y la cara
  del vidrio mira al ojo del conductor, (-0,28, 0,01, 0,96).
*/
function parcheEspejo(shader: { vertexShader: string; fragmentShader: string }) {
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', '#include <common>\nvarying vec3 vEspPos;\nvarying vec3 vEspNor;')
    .replace('#include <begin_vertex>', '#include <begin_vertex>\nvEspPos = position;\nvEspNor = normal;')
  shader.fragmentShader = shader.fragmentShader
    .replace(
      '#include <common>',
      `#include <common>
varying vec3 vEspPos;
varying vec3 vEspNor;
float espMancha(vec2 q, vec2 c, float r){ return exp(-dot(q - c, q - c) / (r * r)); }
float espCaja(vec2 q, vec2 m, float r, float suave){
  vec2 d = abs(q) - m + r;
  float s = length(max(d, 0.0)) + min(max(d.x, d.y), 0.0) - r;
  return 1.0 - smoothstep(-suave, suave, s);
}`,
    )
    .replace(
      'vec4 diffuseColor = vec4( diffuse, opacity );',
      `vec4 diffuseColor = vec4( diffuse, opacity );
  vec3 espN = normalize( vEspNor );
  float espCara = smoothstep( 0.84, 0.93, dot( espN, normalize( vec3( -0.28, 0.01, 0.96 ) ) ) );
  // coordenadas sobre la cara, de -1 a 1
  vec2 espST = vec2( ( vEspPos.x + 0.0235 ) / 0.1155, ( vEspPos.y - 0.77 ) / 0.036 );
  // el bisel: el vidrio no llega al borde de la carcasa
  float esVidrio = espCara * espCaja( espST * vec2( 1.0, 2.0 ), vec2( 0.9, 1.5 ), 0.35, 0.04 );
  diffuseColor.rgb = mix( vec3( 0.018, 0.018, 0.02 ), diffuseColor.rgb, esVidrio );`,
    )
    .replace(
      '#include <metalnessmap_fragment>',
      '#include <metalnessmap_fragment>\n  metalnessFactor = mix( 0.0, metalnessFactor, esVidrio );',
    )
    .replace(
      '#include <roughnessmap_fragment>',
      '#include <roughnessmap_fragment>\n  roughnessFactor = mix( 0.42, roughnessFactor, esVidrio );',
    )
    .replace(
      '#include <emissivemap_fragment>',
      `#include <emissivemap_fragment>
  {
    vec3 V = normalize( vViewPosition );
    float frente = clamp( dot( normal, V ), 0.0, 1.0 );
    // el filo de la carcasa: Fresnel, mas arriba que abajo
    vec3 nMundo = normalize( ( vec4( normal, 0.0 ) * viewMatrix ).xyz );
    float arriba = 0.35 + 0.65 * smoothstep( -0.3, 0.6, nMundo.y );
    float filo = pow( 1.0 - frente, 3.0 ) * arriba * ( 1.0 - esVidrio );
    totalEmissiveRadiance += filo * vec3( 1.0, 0.46, 0.16 ) * 0.7;

    // la calle de atras, con paralaje: se corre con la direccion de la mirada
    vec3 vMundo = normalize( ( vec4( V, 0.0 ) * viewMatrix ).xyz );
    vec2 q = espST * vec2( 1.0, 0.32 ) + vMundo.xy * vec2( 1.6, 1.2 ) + vec2( 0.45, -0.01 );
    float luneta = espCaja( q, vec2( 0.86, 0.26 ), 0.12, 0.06 );
    vec3 calle = mix( vec3( 0.004, 0.005, 0.009 ), vec3( 0.04, 0.022, 0.012 ), smoothstep( 0.2, -0.26, q.y ) );
    calle += vec3( 1.0, 0.5, 0.16 ) * 0.55 * espMancha( q, vec2( -0.42, 0.13 ), 0.09 );
    calle += vec3( 1.0, 0.08, 0.06 ) * 0.32 * espMancha( q, vec2( 0.46, 0.02 ), 0.1 );
    calle += vec3( 1.0, 0.86, 0.66 ) * 0.42 * ( espMancha( q, vec2( -0.08, -0.1 ), 0.045 ) + espMancha( q, vec2( 0.12, -0.1 ), 0.045 ) );
    vec3 cabina = vec3( 0.003, 0.0028, 0.0028 );
    totalEmissiveRadiance += esVidrio * mix( cabina, calle, luneta );
  }`,
    )
}

const MATERIAL_BY_ZONE: Record<
  string,
  'plastico' | 'tela' | 'alfombra' | 'volante' | 'puerta' | 'cuero' | 'espejo'
> = {
  zona_techo: 'tela',
  zona_espejo: 'espejo',
  zona_piso: 'alfombra',
  zona_puertas: 'puerta',
  zona_tablero: 'plastico',
  zona_consola: 'plastico',
  zona_resto: 'plastico',
  weel_default_0: 'volante',
  consola_hueco: 'plastico',
  consola_tapa: 'cuero',
}

/**
 * En que juego de UV esta el lightmap de ESTA malla.
 *
 * Casi siempre en el segundo (canal 1): la malla trae del modelo sus UV de material y
 * el horneado le agrega otro juego sin solapes. Pero las piezas que NO vienen del
 * modelo —el hueco de CDs y la tapa, que las construye `build_console()` en Blender—
 * nacen sin ninguna UV, asi que cuando el horneado agrega la suya queda como la
 * PRIMERA. En el glb se ve claro: las zonas tienen TEXCOORD_0 y TEXCOORD_1, y esas dos
 * solo TEXCOORD_0.
 *
 * Leerlas igual que a las demas no da negro ni un error: da un lightmap muestreado con
 * las coordenadas equivocadas, que es peor, porque parece que funciona. La tapa del
 * apoyabrazos venia asi y por eso se veia plana cuando es la superficie mas grande del
 * cuadro con el compartimento abierto.
 *
 * Se decide mirando la geometria y no con una lista de nombres: si manana una pieza
 * nueva nace de un lado o del otro, esto acierta solo.
 */
function canalDelLightmap(geometria: THREE.BufferGeometry) {
  return geometria.attributes.uv1 ? 1 : 0
}

/*
  DOC 10, A3: LA LINEA VIOLETA QUE CRUZABA LA PUERTA.

  No era luz ni un reflejo: era UN triangulo del modelo. En zona_puertas, junto al
  tirador de la puerta del conductor, hay una cara que une dos vertices del tirador con
  un tercero que no usa ninguna otra cara, quince centimetros mas arriba y mas atras.
  Queda a cuarenta centimetros del ojo y casi de canto, asi que en pantalla es una
  astilla fina que cruza el panel en diagonal, desenfocada por la profundidad de campo,
  con el color de lo que tenga atras. Con el rayo contra la escena aparecia siempre la
  misma cara, la 3635, en todo el largo de la linea.

  Se la anula al cargar —sus tres indices pasan a ser el mismo vertice, un triangulo
  sin area que la placa descarta— en vez de tocar el glb: es una cara rota, no forma.
  Se la busca por la POSICION del vertice suelto y no por el numero de cara, para que
  una reexportacion que renumere no la deje viva ni anule otra.
*/
const ASTILLAS: Record<string, [number, number, number][]> = {
  zona_puertas: [[-0.496, 0.749, 0.566]],
}

function sinAstillas(nombre: string, g: THREE.BufferGeometry) {
  const sueltos = ASTILLAS[nombre]
  if (!sueltos || !g.index || g.userData.sinAstillas) return
  g.userData.sinAstillas = true
  const idx = g.index
  const pos = g.attributes.position
  const usos = new Map<number, number>()
  for (let i = 0; i < idx.count; i++) usos.set(idx.getX(i), (usos.get(idx.getX(i)) ?? 0) + 1)
  for (let f = 0; f < idx.count; f += 3) {
    for (let j = 0; j < 3; j++) {
      const k = idx.getX(f + j)
      if (usos.get(k) !== 1) continue
      const cerca = sueltos.some(
        (s) => Math.hypot(pos.getX(k) - s[0], pos.getY(k) - s[1], pos.getZ(k) - s[2]) < 0.003,
      )
      if (!cerca) continue
      const a = idx.getX(f)
      idx.setX(f + 1, a)
      idx.setX(f + 2, a)
      idx.needsUpdate = true
      break
    }
  }
}

export function Interior() {
  const { nodes } = useGLTF(MODEL) as unknown as { nodes: Record<string, THREE.Mesh> }
  const mats = useMaterials()

  /**
   * Cada zona lleva SU lightmap.
   *
   * La luz fija de la calle —el farol de sodio arriba a la izquierda, el cartel rojo
   * a la derecha, el rebote frío del asfalto— está horneada en Cycles sobre un segundo
   * juego de UV sin solapes. Eso da algo que ninguna luz en tiempo real puede dar sin
   * pagar carísimo: rebotes. La luz que entra por el parabrisas y pega en el tablero
   * vuelve y aclara apenas el techo, y los rincones quedan oscuros porque de verdad
   * les llega menos luz, no porque alguien los pintó más oscuros.
   *
   * La textura viaja adentro del glb colgada del color base, que es la única forma de
   * que el exportador escriba el segundo juego de UV. Acá se la saca de ahí y se la
   * reconecta donde corresponde: canal 1, como lightMap.
   */
  const piezas = useMemo(
    () =>
      Object.entries(nodes)
        .filter(
          ([name, n]) =>
            n.isMesh &&
            // en modo depuracion se dibuja todo, incluido lo que normalmente se oculta
            (ZONA_DEBUG === name || !HIDDEN.has(name)) &&
            name !== 'consola_tapa',
        )
        .map(([name, n]) => {
          sinAstillas(name, n.geometry)
          const base = mats[MATERIAL_BY_ZONE[name] ?? 'plastico']
          const horneada = (n.material as THREE.MeshStandardMaterial | undefined)?.map
          // el espejo no lleva luz horneada: lo que devuelve es reflejo, no difusa
          if (!horneada || name === 'zona_espejo') {
            return { name, geometry: n.geometry, material: base }
          }
          horneada.channel = canalDelLightmap(n.geometry)
          horneada.colorSpace = THREE.SRGBColorSpace
          horneada.flipY = false
          // clonarPBR y no base.clone(): ver el comentario en shaders/pbr.ts, three
          // no copia onBeforeCompile y el clon sale sin el parche triplanar
          const m = clonarPBR(base)
          m.lightMap = horneada
          m.lightMapIntensity = LIGHTMAP_INTENSITY
          return { name, geometry: n.geometry, material: m }
        }),
    [nodes, mats],
  )

  /*
    Depuracion: `?zona=zona_techo` pinta esa zona de fucsia plano y el resto de gris
    oscuro. Sirve para contestar donde esta cada cosa en el encuadre, que mirando la
    escena terminada no se puede: a esta oscuridad las zonas se confunden entre si.
  */
  const resaltar = ZONA_DEBUG
  return (
    <group>
      {piezas.map((p) => (
        <mesh
          key={p.name}
          geometry={p.geometry}
          material={resaltar ? (p.name === resaltar ? DEBUG_ON : DEBUG_OFF) : p.material}
        />
      ))}
      <Emblema />
    </group>
  )
}

const ZONA_DEBUG =
  typeof window !== 'undefined' ? new URLSearchParams(location.search).get('zona') : null
const DEBUG_ON = new THREE.MeshBasicMaterial({ color: '#ff00aa' })
const DEBUG_OFF = new THREE.MeshBasicMaterial({ color: '#1a1a20' })

/** la tapa del apoyabrazos se exporta aparte: la anima la consola */
export function useConsoleParts() {
  const { nodes } = useGLTF(MODEL) as unknown as { nodes: Record<string, THREE.Mesh> }
  const mats = useMaterials()
  /*
    LA TAPA TAMBIEN LLEVA SU LUZ HORNEADA.

    Era la unica pieza del interior que no la tenia, y se notaba justo donde mas
    molesta: con el apoyabrazos abierto, la tapa levantada queda a treinta centimetros
    del ojo y ocupa un tercio del cuadro. Sin lightmap era un plano negro mate —ni
    sombra, ni gradiente, ni el canto donde le pega la luz del compartimento— o sea la
    unica superficie de la escena que no contaba de donde venia la luz.

    No faltaba el horneado: `consola_tapa` se hornea desde siempre y viaja adentro del
    glb como cualquier otra zona. Lo que faltaba era conectarselo, porque la tapa se
    exporta aparte —la anima la consola— y quedo fuera del bucle que arma las zonas.
  */
  const material = useMemo(() => {
    const base = mats.cuero
    const horneada = (nodes.consola_tapa?.material as THREE.MeshStandardMaterial | undefined)
      ?.map
    if (!horneada) return base
    horneada.channel = canalDelLightmap(nodes.consola_tapa.geometry)
    horneada.colorSpace = THREE.SRGBColorSpace
    horneada.flipY = false
    const m = clonarPBR(base)
    m.lightMap = horneada
    m.lightMapIntensity = LIGHTMAP_INTENSITY
    return m
  }, [nodes, mats])
  return { tapa: nodes.consola_tapa, material }
}
