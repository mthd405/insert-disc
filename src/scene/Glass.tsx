import { useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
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

const VENTANILLA = { x: 0.7, y: 0.845, z: 0.08, largo: 0.78, alto: 0.19 }

/** `?vidrio=1` pinta los vidrios de fucsia opaco, para verificar que calcen. */
const DEBUG_VIDRIO =
  typeof window !== 'undefined' && new URLSearchParams(location.search).has('vidrio')

/**
 * Un plano de vidrio con las UV YA EN METROS.
 *
 * El pase de mascara usa un solo material para todos los vidrios, asi que no puede
 * recibir el tamano de cada uno como uniform. La solucion es que el tamano viaje
 * adentro de la malla: se escalan las UV por el ancho y el alto reales y del otro
 * lado la coordenada de superficie sale en metros sin hacer nada.
 *
 * Y se centran en cero. Que la coordenada arranque en el medio del vidrio y no en
 * una esquina importa para los hilos que bajan: si arrancara en una esquina, al
 * cambiar el tamano del vidrio se correrian todos.
 */
function useVidrio(w: number, h: number) {
  return useMemo(() => {
    const g = new THREE.PlaneGeometry(w, h)
    const uv = g.attributes.uv
    for (let i = 0; i < uv.count; i++) {
      uv.setXY(i, (uv.getX(i) - 0.5) * w, (uv.getY(i) - 0.5) * h)
    }
    uv.needsUpdate = true
    return g
  }, [w, h])
}

function GlassMaterial({ opacity = 0.05, debug = '#ff00aa' }: { opacity?: number; debug?: string }) {
  // en depuracion cada vidrio lleva SU color: pintados todos del mismo no se puede
  // contestar la pregunta que importa, que es si se leen como tres o como uno
  if (DEBUG_VIDRIO) return <meshBasicMaterial color={debug} side={THREE.DoubleSide} />
  return (
    <meshStandardMaterial
      color="#070a10"
      transparent
      opacity={opacity}
      roughness={0.07}
      metalness={0.92}
      depthWrite={false}
      side={THREE.DoubleSide}
    />
  )
}

/**
 * Los limpiaparabrisas.
 *
 * El ciclo tiene que ser EL MISMO que el del pase de lluvia, porque si la escobilla
 * pasa en un momento y el agua se limpia en otro, el ojo lo descubre al instante: lo
 * que vende el gesto no es la escobilla, es que el agua desaparezca justo debajo de
 * ella. Período y duración viven en `CICLO` y los lee también `Effects.tsx`.
 *
 * Entre pasada y pasada no quedan quietos: vibran apenas con el motor al ralentí.
 */
/*
  `?ciclo=2.5` acorta el periodo. Es para poder VER la escobilla sin esperar: con el
  periodo real de 9 segundos y una pasada de 0.75, la escobilla esta en movimiento el
  8 % del tiempo, asi que verificar que barre para donde tiene que barrer es cuestion
  de suerte. El resto de la cadena lo lee de aca, asi que el agua sigue sincronizada.
*/
const PERIODO =
  typeof window !== 'undefined' && new URLSearchParams(location.search).has('ciclo')
    ? parseFloat(new URLSearchParams(location.search).get('ciclo')!)
    : 9
export const CICLO = { periodo: PERIODO, pasada: 0.75, remojado: Math.min(5, PERIODO * 0.55) }

function Wipers() {
  const izq = useRef<THREE.Group>(null)
  const der = useRef<THREE.Group>(null)

  useFrame((state) => {
    const t = state.clock.elapsedTime
    const tc = t % CICLO.periodo
    let barrido = 0
    if (tc < CICLO.pasada) {
      // la ida: limpia
      barrido = tc / CICLO.pasada
    } else if (tc < CICLO.pasada * 2) {
      // la vuelta: la escobilla regresa a su descanso
      barrido = 1 - (tc - CICLO.pasada) / CICLO.pasada
    }
    // easing: una escobilla arranca y frena, no se mueve a velocidad constante
    const e = barrido * barrido * (3 - 2 * barrido)
    const tiembla = Math.sin(t * 12.1) * 0.0015
    // El barrido baja de 1.25 rad a 0.62: el parabrisas nuevo mide 21 cm de alto,
    // no 42, asi que una escobilla que gira 70 grados se sale del vidrio por arriba
    // y por abajo en vez de barrerlo.
    /*
      EL SIGNO. Era negativo y ese era el "los parabrisas se van para abajo" del
      informe: no se hundia el vidrio, se hundian las escobillas.

      En reposo la pala se apoya horizontal sobre el borde de abajo del parabrisas,
      que es su lugar. Un giro NEGATIVO en Z lleva el +X hacia el -Y, o sea que la
      pala bajaba: con 0.62 rad y 42 cm de largo, la punta se iba 24 cm por debajo de
      su pivote. El parabrisas mide 30 cm de alto, asi que la escobilla desaparecia
      entera adentro del tablero en vez de barrer el vidrio.

      Una escobilla sube desde su descanso. El signo va positivo.
    */
    if (izq.current) izq.current.rotation.z = e * 0.62 + tiembla
    if (der.current) der.current.rotation.z = e * 0.6 + tiembla
  })

  return (
    /*
      Al pie del parabrisas NUEVO. El grupo se apoya en el borde de abajo del vidrio,
      calculado desde su centro: bajar media altura a lo largo del plano inclinado.
    */
    <group
      position={[
        0,
        WINDSHIELD.pos[1] - (WINDSHIELD.height / 2) * Math.cos(WINDSHIELD.tilt),
        WINDSHIELD.pos[2] - (WINDSHIELD.height / 2) * Math.sin(WINDSHIELD.tilt),
      ]}
      rotation={[WINDSHIELD.tilt, 0, 0]}
    >
      {([
        [-0.5, izq],
        [0.06, der],
      ] as const).map(([x, ref], i) => (
        <group key={i} ref={ref} position={[x, 0.02, 0.012]}>
          {/* el brazo nace en el pivote: por eso la pala va corrida media longitud */}
          <mesh position={[0.21, 0, 0]}>
            <boxGeometry args={[0.42, 0.008, 0.005]} />
            <meshStandardMaterial color="#070708" roughness={0.9} />
          </mesh>
          <mesh position={[0.08, 0, -0.004]}>
            <boxGeometry args={[0.16, 0.005, 0.005]} />
            <meshStandardMaterial color="#0a0a0c" roughness={0.7} metalness={0.3} />
          </mesh>
        </group>
      ))}
    </group>
  )
}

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
    () => ({ mapa: serigrafia(w, h, banda, trama), geo: new THREE.PlaneGeometry(w, h) }),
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
function Serigrafia({ w, h, banda = 0.02, trama = 0.026 }: {
  w: number; h: number; banda?: number; trama?: number
}) {
  const { mapa, geo } = useSerigrafia(w, h, banda, trama)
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
  const geoParabrisas = useVidrio(WINDSHIELD.width, WINDSHIELD.height)
  const geoVentanilla = useVidrio(VENTANILLA.largo, VENTANILLA.alto)
  return (
    <group>
      {/* parabrisas */}
      <group position={WINDSHIELD.pos} rotation={[WINDSHIELD.tilt, 0, 0]}>
        <mesh ref={markAsGlass} geometry={geoParabrisas} renderOrder={10}>
          <GlassMaterial />
        </mesh>
        <Serigrafia w={WINDSHIELD.width} h={WINDSHIELD.height} />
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
          <mesh ref={markAsGlass} geometry={geoVentanilla} renderOrder={10}>
            <GlassMaterial opacity={0.065} debug={s < 0 ? '#00d5ff' : '#ffd400'} />
          </mesh>
          <Serigrafia w={VENTANILLA.largo} h={VENTANILLA.alto} banda={0.012} trama={0.016} />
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
      <Wipers />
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

