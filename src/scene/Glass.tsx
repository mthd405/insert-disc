import { useCallback, useMemo } from 'react'
import * as THREE from 'three'
import { pedirEntornoCabina } from '../shaders/pbr'
import { markAsGlass } from './RainMask'

/**
 * Los vidrios y la chapa que se ve desde adentro.
 *
 * Las cotas salen de medir el modelo del Jaguar, no de inventarlas: el borde
 * delantero del techo cae en Z -0.337 a 85 cm del piso, y el tope del tablero en
 * Y 0.632. Entre esos dos puntos hay 30 cm de vidrio con 45 grados de inclinacion,
 * que es lo que corresponde a un deportivo de los 90 y no se parece en nada al
 * parabrisas casi vertical que tenia el proxy.
 *
 * Clave para el efecto de lluvia: los vidrios NO escriben profundidad y van marcados
 * con `markAsGlass`, que los manda a una capa propia. Esa capa es la que le dice al
 * pase de lluvia donde hay vidrio (ver RainMask.tsx). Como la mascara ademas compara
 * profundidades, el vidrio puede ser mas grande que la abertura sin que llueva sobre
 * el pilar A o el espejo: lo que esta delante del vidrio queda seco solo.
 */

/*
  Las cotas salen de medir el modelo, no de estimarlas: `scripts/medir_aberturas.py`
  recorre interior.glb y devuelve el borde delantero del techo y el tope del tablero,
  que son los dos rieles de la abertura.

    riel de arriba (cabezal del techo):  z -0.290, y +0.800
    riel de abajo  (tope del tablero):   z -0.418, y +0.632

  De ahi salen el centro, el largo y la inclinacion. El valor viejo tenia 0.42 de
  alto —el doble de la abertura real, 0.211— y por eso el borde de arriba se metia
  dentro del techo: de ahi las gotas sobre la chapa. Y 1.5 de ancho en una cabina de
  1.45, asi que tambien se pasaba por los costados.
*/
const WINDSHIELD = {
  /*
    Un poco mas grande que la abertura, a proposito y sin riesgo: la mascara compara
    profundidades, asi que todo lo que este DELANTE del vidrio —el pilar A, el
    cabezal, el espejo— queda seco solo. Lo que no se puede es quedarse corto, porque
    entonces hay un pedazo de calle que se ve sin agua y el vidrio deja de existir.
  */
  /*
    De 1.55 a 1.46. Seguia siendo mas ancho que la cabina (1.45), asi que sus bordes
    laterales quedaban por fuera del auto y el vidrio no terminaba en ningun lado: se
    iba del cuadro. Un vidrio que no termina es un vidrio que no existe.
  */
  width: 1.46,
  height: 0.30,
  pos: [0, 0.748, -0.330] as [number, number, number],
  tilt: 0.651, // 37.3 grados respecto de la vertical
}

/*
  DOC 09, C: LA VENTANILLA DEL CONDUCTOR ESTABA MOJADA A MEDIAS.

  El plano iba de y 0.75 a 0.94 y de z -0.31 a 0.47, y la abertura de verdad —medida
  tirando rayos desde el ojo del conductor contra el modelo— va del alfeizar, que baja
  en diagonal de 0.73 adelante a 0.63 en el medio, hasta 0.88 arriba. Todo el tercio
  de abajo de la ventanilla no tenia vidrio, y sin vidrio no hay gotas: se veia la
  calle limpia debajo de una franja mojada.

  No alcanzaba con bajarlo. El tapizado de la puerta esta entre x 0.69 y 0.80, o sea
  DETRAS del plano viejo (en 0.70): con el vidrio bajado, la mascara —que moja lo que
  esta mas lejos que el vidrio— mojaba la puerta. Es exactamente el bug que habia
  hecho subir el plano la otra vez. La solucion es ponerlo donde esta un vidrio de
  verdad, AFUERA, en la piel de la puerta: en x 0.80 todo el marco (puerta, pilar,
  riel del techo) queda delante y seco solo, y el plano puede ser tan grande como la
  abertura mas un margen, sin cortar nada.
*/
const VENTANILLA = { x: 0.8, y: 0.775, z: 0.325, largo: 1.55, alto: 0.35 }

/*
  ===========================================================================
  DOC 12, B: LOS VIDRIOS CORTAN EN EL PARANTE A
  ===========================================================================

  Los dos vidrios eran rectangulos, y un rectangulo no termina donde termina la
  abertura. El borde izquierdo del parabrisas era una recta vertical que pasaba POR
  DETRAS del parante y seguia: desde el asiento asomaba a la izquierda del parante,
  adentro de la ventanilla, con su tinte y sus gotas. Eso era el corte en el medio del
  vidrio lateral, y el cambio de tono que Santi marco en D0. La ventanilla, al reves,
  terminaba antes de llegar al parante y dejaba una cuna sin vidrio.

  Ahora cada vidrio es un poligono cuyo borde del lado del parante es la LINEA DEL
  CENTRO DEL PARANTE, proyectada desde el ojo del conductor sobre el plano de ese
  vidrio. Asi los dos bordes caen detras de la misma linea: el parabrisas va del
  parante hacia la derecha, la ventanilla del parante hacia la izquierda, y ninguno
  asoma del otro lado. El parante tiene 4 a 5 cm de ancho en pantalla, asi que hay
  margen para los milimetros que la cabeza se mueve con el mouse y la respiracion.

  Los puntos del parante salen de tirar rayos desde la pose de cabina contra el
  modelo (cara izquierda y cara derecha a varias alturas; el centro es el promedio).
  El lado del acompanante es el mismo parante espejado en x.
*/
const OJO = new THREE.Vector3(-0.363, 0.785, 0.787)
const PARANTE: [number, number, number][] = [
  // de arriba (donde se junta con el cabezal del techo) hacia abajo (el tablero)
  [-0.599, 0.8195, -0.1355],
  [-0.633, 0.7935, -0.2545],
  [-0.6595, 0.76, -0.336],
  [-0.6885, 0.721, -0.4255],
  [-0.7315, 0.6745, -0.5375],
  [-0.7555, 0.642, -0.5895],
]

/** la linea del parante de un lado (s = -1 conductor, +1 acompanante), en el mundo */
const lineaParante = (s: number) => PARANTE.map(([x, y, z]) => new THREE.Vector3(s < 0 ? x : -x, y, z))

/** el punto donde la recta ojo-P corta un plano (punto del plano, normal) */
function proyectar(p: THREE.Vector3, en: THREE.Vector3, n: THREE.Vector3) {
  const d = p.clone().sub(OJO)
  const t = en.clone().sub(OJO).dot(n) / d.dot(n)
  return OJO.clone().add(d.multiplyScalar(t))
}

/*
  Una polilinea (u, v) ordenada por v, estirada o recortada para que vaya exactamente
  de v = -h/2 a v = +h/2: los extremos se prolongan por el ultimo tramo, que es lo
  que haria el parante si siguiera.
*/
function aLoAlto(pts: THREE.Vector2[], h: number) {
  const o = [...pts].sort((a, b) => a.y - b.y)
  const en = (a: THREE.Vector2, b: THREE.Vector2, v: number) =>
    new THREE.Vector2(a.x + ((b.x - a.x) * (v - a.y)) / (b.y - a.y), v)
  const abajo = en(o[0], o[1], -h / 2)
  const arriba = en(o[o.length - 2], o[o.length - 1], h / 2)
  return [abajo, ...o.filter((p) => p.y > -h / 2 && p.y < h / 2), arriba]
}

/**
 * Un vidrio con forma: lados de arriba y abajo rectos y, de cada lado, o un borde
 * recto en la coordenada u que se le pase o la linea del parante. UV en metros: ShapeGeometry pone de UV las
 * mismas coordenadas de la forma, y la forma esta en metros centrada en el vidrio.
 */
function geometriaDeVidrio(izq: THREE.Vector2[] | number, der: THREE.Vector2[] | number, h: number) {
  const lado = (b: THREE.Vector2[] | number) =>
    typeof b === 'number' ? [new THREE.Vector2(b, -h / 2), new THREE.Vector2(b, h / 2)] : aLoAlto(b, h)
  const L = lado(izq)
  const R = lado(der)
  // contorno: subiendo por la derecha y bajando por la izquierda
  const forma = new THREE.Shape([...R, ...[...L].reverse()])
  return new THREE.ShapeGeometry(forma)
}

/** el parabrisas, recortado en los dos parantes. Coordenadas del grupo del parabrisas */
function formaParabrisas() {
  const centro = new THREE.Vector3(...WINDSHIELD.pos)
  const t = WINDSHIELD.tilt
  const ejeV = new THREE.Vector3(0, Math.cos(t), Math.sin(t))
  const normal = new THREE.Vector3(0, -Math.sin(t), Math.cos(t))
  const borde = (s: number) =>
    lineaParante(s).map((p) => {
      const q = proyectar(p, centro, normal).sub(centro)
      return new THREE.Vector2(q.x, q.dot(ejeV))
    })
  return geometriaDeVidrio(borde(-1), borde(1), WINDSHIELD.height)
}

/** una ventanilla (s = -1 conductor), recortada adelante en el parante */
function formaVentanilla(s: number) {
  const centro = new THREE.Vector3(s * VENTANILLA.x, VENTANILLA.y, VENTANILLA.z)
  const normal = new THREE.Vector3(1, 0, 0)
  // con rotacion y = s * 90 grados, el eje u local es +z del mundo del lado del
  // conductor y -z del lado del acompanante
  const frente = lineaParante(s).map((p) => {
    const q = proyectar(p, centro, normal).sub(centro)
    return new THREE.Vector2(s < 0 ? q.z : -q.z, q.y)
  })
  const atras = s < 0 ? VENTANILLA.largo / 2 : -VENTANILLA.largo / 2
  return s < 0
    ? geometriaDeVidrio(frente, atras, VENTANILLA.alto)
    : geometriaDeVidrio(atras, frente, VENTANILLA.alto)
}

/**
 * La serigrafia necesita UV de 0 a 1: se le copia la geometria con forma y se le
 * pasan las UV de metros a fraccion de su caja. La banda de los lados queda en los
 * extremos de la caja, que son los del parante prolongado: detras del parante.
 */
function uvDeSerigrafia(g: THREE.BufferGeometry) {
  const c = g.clone()
  c.computeBoundingBox()
  const { min, max } = c.boundingBox!
  const w = max.x - min.x
  const h = max.y - min.y
  const uv = c.attributes.uv
  for (let i = 0; i < uv.count; i++) uv.setXY(i, (uv.getX(i) - min.x) / w, (uv.getY(i) - min.y) / h)
  uv.needsUpdate = true
  return { geo: c, w, h }
}

/** `?vidrio=1` pinta los vidrios de fucsia opaco, para verificar que calcen. */
const DEBUG_VIDRIO =
  typeof window !== 'undefined' && new URLSearchParams(location.search).has('vidrio')


/**
 * EL PARABRISAS REFLEJA LA CABINA, NO LA CALLE.
 *
 * Estaba reflejando la calle, y no por un descuido: `scene.environment` es el cubo de
 * la CIUDAD, y three se lo da por defecto a todo material que no traiga el suyo. Para
 * la chapa de afuera eso esta bien. Para el vidrio, visto siempre desde ADENTRO, esta
 * al reves: lo que uno ve reflejado en su propio parabrisas de noche es el tablero, el
 * volante y su propia cara, no la vidriera de enfrente.
 *
 * Y no es un detalle de catalogo: ese reflejo es la razon por la que uno SIEMPRE sabe
 * que esta adentro de un auto. La calle se ve a traves del vidrio; la cabina, encima
 * del vidrio. Las dos capas juntas son lo que dice que hay un vidrio.
 *
 * El cubo de la cabina ya existe —lo captura la misma sonda, para los materiales del
 * interior— asi que esto no agrega ni una toma: cambia de que cubo se lee.
 */
function GlassMaterial({ opacity = 0.05, debug = '#ff00aa' }: { opacity?: number; debug?: string }) {
  const pedir = useCallback((m: THREE.MeshPhysicalMaterial | null) => {
    if (m) pedirEntornoCabina(m)
  }, [])
  // en depuracion cada vidrio lleva SU color: pintados todos del mismo no se puede
  // contestar la pregunta que importa, que es si se leen como tres o como uno
  if (DEBUG_VIDRIO) return <meshBasicMaterial color={debug} side={THREE.DoubleSide} />
  /*
    ===========================================================================
    EL VIDRIO ES UN DIELECTRICO, NO UN METAL
    ===========================================================================

    Estaba con `metalness: 0.92`, y eso no es un numero mal elegido: es la categoria
    equivocada de material. En un modelo PBR, "metal" quiere decir que el reflejo se
    tine con el color del material y que NO hay componente difusa ni transmision. Un
    parabrisas no hace nada de eso: es un dielectrico, refleja BLANCO —lo que refleja
    es la luz tal cual, no tenida— y lo que lo define no es cuanto refleja sino COMO
    cambia ese reflejo con el angulo.

    Eso ultimo es lo que un metal no puede imitar y es justo lo que hace que un vidrio
    se lea a vidrio: el FRESNEL. De frente, un vidrio refleja un 4 % y se ve a traves;
    de canto, se vuelve un espejo. Por eso en un auto el parabrisas es transparente
    adelante tuyo y el mismo vidrio, hacia los pilares, devuelve la calle entera. Con
    metalness alto esa curva desaparece: el vidrio refleja mas o menos lo mismo en todo
    el ancho, y queda como una lamina de plastico oscuro uniforme. Es lo que se veia.

    Puesto en dielectrico:

      metalness 0        el reflejo deja de tenirse de azul oscuro y vuelve a ser blanco
      ior 1.52           el del vidrio de verdad. Con metalness 0, three lo usa para
                         calcular el 4 % de frente y la subida hacia los bordes
      roughness 0.035    un parabrisas esta pulido; lo que lo ensucia es el AGUA, que
                         la pone el pase de lluvia, no el material
      specularIntensity  1, que es lo normal de un dielectrico sin recubrimiento

    La opacidad baja se queda: es el tinte del vidrio, no su reflejo. Las dos cosas son
    independientes y antes estaban mezcladas en el mismo numero.
  */
  return (
    <meshPhysicalMaterial
      color="#070a10"
      transparent
      opacity={opacity}
      roughness={0.035}
      metalness={0}
      ior={1.52}
      specularIntensity={1}
      /*
        El reflejo del entorno es lo unico que dibuja la forma del vidrio: sin el, un
        plano transparente no tiene de donde sacar ni un canto. 1.15 y no 1 porque el
        cubo de la cabina esta por debajo de la calle real en rango.
      */
      envMapIntensity={1.15}
      depthWrite={false}
      side={THREE.DoubleSide}
      ref={pedir}
    />
  )
}

/*
  LAS ESCOBILLAS SE FUERON (punto B4 de docs/05-correcciones.md).

  Y mirandolo de nuevo, nunca tendrian que haber estado: el auto esta ESTACIONADO
  contra el cordon, con el motor apagado, y uno esta sentado adentro escuchando musica.
  Un limpiaparabrisas barriendo solo no es un detalle de mas, es una contradiccion con
  la escena entera. Tapaban ademas el unico pedazo de calle que se ve, que es poco.

  Lo que se fue con ellas es el pase de agua del shader. Ese pase existia por las
  escobillas y no al reves: borraba el agua siguiendo el arco de la pala para que el
  vidrio se limpiara justo debajo. Sin pala no hay nada que explique por que el agua
  desaparece, asi que quedarselo seria peor que sacarlo. El agua ahora se queda, que es
  lo que hace el agua sobre un parabrisas de un auto apagado.

  El shader conserva el codigo del barrido detras de `if (uWipe.x > 0.0)`, apagado
  desde `Effects.tsx` con un periodo de cero. No es codigo muerto por olvido: cuesta
  nada, documenta como se resolvia un barrido sin estado entre cuadros, y si algun dia
  el auto arranca vuelve con una linea.
*/
const PERIODO = 0
export const CICLO = { periodo: PERIODO, pasada: 0, remojado: 0 }

/**
 * La serigrafía del perímetro.
 *
 * Es la banda negra impresa que lleva todo parabrisas pegado: una franja sólida en el
 * borde y después una trama de puntos que se va abriendo hacia adentro. Está para
 * proteger el adhesivo del sol, pero acá hace otra cosa, que es la que pide el punto
 * C1 del documento: DELIMITA EL VIDRIO.
 *
 * Sin ella los tres vidrios se leen como uno solo, y no porque estén mal puestos
 * —están cada uno en su abertura, con el pilar A entre medio— sino porque de noche el
 * pilar es negro y el vidrio también, así que no hay nada que marque dónde termina
 * uno y empieza el otro. La serigrafía sí lo marca, porque es negro OPACO contra la
 * calle encendida: un marco oscuro alrededor de cada abertura.
 *
 * La trama de puntos no es decoración. Un borde que pasa de opaco a transparente de
 * golpe se lee a recorte; con los puntos abriéndose, el ojo lee una transición
 * impresa, que es lo que es.
 */
function serigrafia(w: number, h: number, anchoBanda: number, anchoTrama: number) {
  const K = 700
  const W = Math.max(8, Math.round(w * K))
  const H = Math.max(8, Math.round(h * K))
  const c = document.createElement('canvas')
  c.width = W
  c.height = H
  const ctx = c.getContext('2d')!
  // negro = transparente en el alphaMap; blanco = opaco
  ctx.fillStyle = '#000'
  ctx.fillRect(0, 0, W, H)

  const banda = Math.round(anchoBanda * K)
  const trama = Math.round(anchoTrama * K)

  ctx.fillStyle = '#fff'
  ctx.fillRect(0, 0, W, banda)
  ctx.fillRect(0, H - banda, W, banda)
  ctx.fillRect(0, 0, banda, H)
  ctx.fillRect(W - banda, 0, banda, H)

  /*
    Celdas de 6 mm, no de 3.

    Un punto de serigrafía de verdad mide dos o tres milímetros. A 6 mm esto está
    exagerado al doble, y es a propósito, por la misma razón por la que las gotas de
    la ronda pasada se agrandaron: el vidrio lateral ocupa unos 250 píxeles en
    pantalla, así que un punto de 3 mm cae en UN píxel. Una trama de un píxel no se
    ve como una trama: se ve como ruido, y al mover la cabeza hace muaré, que es lo
    peor que puede pasarle a un borde que está justamente para delimitar. A 6 mm cada
    punto tiene dos o tres píxeles y se lee como lo que es.
  */
  const paso = Math.round(0.006 * K)
  const puntos = (x0: number, y0: number, x1: number, y1: number, eje: 'x' | 'y') => {
    for (let y = y0; y < y1; y += paso) {
      for (let x = x0; x < x1; x += paso) {
        const d = eje === 'y'
          ? Math.min(Math.abs(y - y0), Math.abs(y - y1)) / trama
          : Math.min(Math.abs(x - x0), Math.abs(x - x1)) / trama
        // el radio cae con el cuadrado: así la trama se abre rápido y no se lee a
        // degradé gris, que es como se ve una serigrafía mal hecha
        const r = (paso / 2) * Math.max(0, 1 - d) ** 2
        if (r < 0.25) continue
        ctx.beginPath()
        ctx.arc(x + paso / 2, y + paso / 2, r, 0, Math.PI * 2)
        ctx.fill()
      }
    }
  }
  puntos(0, banda, W, banda + trama, 'y')
  puntos(0, H - banda - trama, W, H - banda, 'y')
  puntos(banda, 0, banda + trama, H, 'x')
  puntos(W - banda - trama, 0, W - banda, H, 'x')

  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.NoColorSpace
  t.anisotropy = 8
  return t
}

function useSerigrafia(w: number, h: number, banda: number, trama: number) {
  return useMemo(
    () => ({ mapa: serigrafia(w, h, banda, trama) }),
    [w, h, banda, trama],
  )
}

/**
 * El marco serigrafiado de un vidrio, 4 mm por delante, del lado de adentro.
 *
 * La banda va proporcionada al vidrio y no fija: 2 cm de negro pleno sobre un
 * parabrisas de 30 cm de alto es una franja; los mismos 2 cm sobre una ventanilla de
 * 19 cm se comen un quinto del vidrio y la ventanilla deja de ser una ventanilla.
 */
function Serigrafia({ banda = 0.02, trama = 0.026, forma }: {
  banda?: number; trama?: number; forma: THREE.BufferGeometry
}) {
  const { geo, w, h } = useMemo(() => uvDeSerigrafia(forma), [forma])
  const { mapa } = useSerigrafia(w, h, banda, trama)
  if (DEBUG_VIDRIO) return null
  return (
    <mesh geometry={geo} position={[0, 0, 0.004]} renderOrder={11}>
      <meshStandardMaterial
        color="#030304"
        alphaMap={mapa}
        transparent
        depthWrite={false}
        // no es negro mate de pintura: es tinta cerámica horneada sobre vidrio, que
        // tiene su propio brillo bajo y devuelve la franja de la calle como una línea
        roughness={0.42}
        metalness={0}
        envMapIntensity={1.1}
        side={THREE.DoubleSide}
      />
    </mesh>
  )
}

export function Glass() {
  const geoParabrisas = useMemo(formaParabrisas, [])
  const geoVentanillas = useMemo<Record<number, THREE.BufferGeometry>>(
    () => ({ [-1]: formaVentanilla(-1), [1]: formaVentanilla(1) }),
    [],
  )
  return (
    <group>
      {/* parabrisas */}
      <group position={WINDSHIELD.pos} rotation={[WINDSHIELD.tilt, 0, 0]}>
        <mesh ref={markAsGlass} geometry={geoParabrisas} renderOrder={10}>
          <GlassMaterial />
        </mesh>
        <Serigrafia forma={geoParabrisas} />
      </group>

      {/*
        Ventanillas laterales.

        Estaban de 0.61 a 0.91 de alto, o sea que medio vidrio caia POR DEBAJO del
        alfeizar, encima del panel de la puerta: por eso aparecian gotas sobre el
        tapizado. Ahora arrancan en el alfeizar.
      */}
      {[-1, 1].map((s) => (
        <group
          key={s}
          position={[s * VENTANILLA.x, VENTANILLA.y, VENTANILLA.z]}
          rotation={[0, s * Math.PI * 0.5, 0]}
        >
          <mesh ref={markAsGlass} geometry={geoVentanillas[s]} renderOrder={10}>
            <GlassMaterial opacity={0.065} debug={s < 0 ? '#00d5ff' : '#ffd400'} />
          </mesh>
          <Serigrafia banda={0.012} trama={0.016} forma={geoVentanillas[s]} />
        </group>
      ))}

      {/*
        El capo. Desde el asiento se ve apenas una franja por debajo del parabrisas:
        si ocupa mas, deja de ser un auto y pasa a ser un mostrador. Oscuro y rugoso,
        porque el agua sobre pintura vieja no es un espejo: devuelve el naranja de los
        faroles en manchones, no en reflejos.
      */}
      <mesh position={[0, 0.5, -1.5]} rotation={[-Math.PI / 2 + 0.05, 0, 0]}>
        <planeGeometry args={[1.7, 1.1]} />
        <meshStandardMaterial color="#060708" roughness={0.36} metalness={0.6} />
      </mesh>

      <ChapaDelTecho />
    </group>
  )
}

/**
 * La chapa del techo.
 *
 * Va POR ENCIMA del tapizado del modelo, no en su lugar. El tapizado existe y se ve;
 * lo que pasa es que entre su borde y el cabezal del parabrisas queda una ranura por
 * donde se cuelan las luces de la calle, y eso es lo que hacia que el auto se leyera
 * a descapotable. Poniendo una chapa a 1,02 m —por encima del punto mas alto del
 * tapizado, que esta en 0,952— no se tapa nada que se viera antes: solo se cierra lo
 * que se filtraba.
 *
 * Negra y mate. El techo de una cabina de noche es la zona mas oscura del cuadro: no
 * le llega luz de ningun lado, y cualquier brillo ahi arriba delata el truco.
 */
function ChapaDelTecho() {
  return (
    <group>
      {/*
        Una chapa INCLINADA, de la nuca al cabezal.

        La primera version era horizontal y no tapaba nada, y el motivo vale la pena
        anotarlo porque es facil volver a caer: la camara mira 10 grados hacia abajo,
        asi que el borde de arriba del cuadro esta apenas 9 grados por encima del
        horizonte. Una chapa horizontal a 24 cm sobre los ojos empieza a tapar recien
        a 8.6 grados, o sea que ocupaba una tira de medio grado en el borde del cuadro
        y por debajo de ella se colaba toda la calle.

        Lo que tapa de verdad es el BORDE DELANTERO, y para que tape hay que bajarlo:
        con el borde a 86 cm y a 1,30 m de los ojos, la linea ojo-borde cae en 3,4
        grados, y todo lo que sube mas que eso se corta ahi. Que es exactamente lo que
        hace el techo de un auto.

        Va de 0,86 adelante a 0,99 atras, siempre por encima del tapizado del modelo
        (que llega a 0,95), asi que no tapa nada que antes se viera.
      */}
      <mesh position={[0, 0.925, 0.48]} rotation={[Math.PI / 2 - 0.079, 0, 0]}>
        <planeGeometry args={[1.9, 1.65]} />
        {DEBUG_VIDRIO ? (
          <meshBasicMaterial color="#00ff55" side={THREE.DoubleSide} />
        ) : (
          <meshStandardMaterial color="#040406" roughness={0.98} side={THREE.DoubleSide} />
        )}
      </mesh>
    </group>
  )
}

