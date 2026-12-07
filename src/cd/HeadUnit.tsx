import { useGLTF } from '@react-three/drei'
import { createPortal, useFrame, useThree } from '@react-three/fiber'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import * as THREE from 'three'
import { albumById, type Album } from '../data/albums'
import { useStore } from '../state/store'
import { marcarSenalado } from '../scene/HoverMask'
import { estaPrecalentando } from '../scene/Precalentar'
import { Disco } from './Disco'
import { gestoUsado, sentidoZoom, usarGesto } from '../ui/rueda'

/**
 * El equipo de CD. Un frente DIN de 178 x 50 mm metido en el hueco del tablero:
 * el equipo que se le puso después a un auto del 94, que es lo que pasaba siempre.
 *
 * El display se dibuja en un canvas y se sube como textura. Da el aliasing y el espaciado
 * de un LCD de verdad, y evita depender de una fuente externa.
 */

/*
  DONDE VA EL EQUIPO. Medido, no estimado.

  El modelo trae SU radio dibujada en el tablero —la que Santi marcó en celeste en
  docs/capturas/03-radio-a-reemplazar.png— y el equipo tiene que encastrar ahí. El
  problema es que esa radio no es un objeto con nombre: es un puñado de las 4.660
  islas de geometría sueltas del modelo, y todas las islas de la zona central están
  pegadas entre sí, así que ningún criterio de distancia las separa.

  El camino que sí funciona va al revés: parte de la IMAGEN. `blender/medir_radio.py`
  tira rayos por el rectángulo de píxeles donde se ve la radio en el render de Cycles
  —cuya cámara está definida exactamente, es la misma que la de la escena— y pregunta
  qué geometría hay detrás. Lo que devolvió:

      X  -0.0093 ..  0.1922     ancho  0.2015
      Y   0.4404 ..  0.4946     alto   0.0542
      Z  -0.4354 .. -0.4278     una cara plana en -0.4316

  Contra eso, el equipo estaba en (0.15, 0.502, -0.341): 6 cm corrido a la derecha,
  3,5 cm alto y —lo importante— NUEVE CENTÍMETROS por delante de la cara del tablero.
  O sea que no estaba mal puesto: estaba flotando en el aire delante del tablero. Eso
  explica por qué se veía corrido desde cualquier ángulo.

  El frente va 2 mm por delante de la cara del tablero, como un equipo de verdad
  atornillado en el hueco, y un poco MÁS GRANDE que el hueco original (20,6 x 5,8
  contra 20,15 x 5,42) para que tape por completo la radio dibujada en el modelo, que
  no se puede ocultar por separado. Es lo que hace un frente aftermarket: se come el
  borde del hueco.
*/
const UNIT_X = 0.0915
const UNIT_Y = 0.4675
/*
  ===========================================================================
  "NO VEO EL ESTEREO". Estaba ENTERRADO en el tablero, por un signo.
  ===========================================================================

  La cuenta, despacio, porque es la que estaba al reves. El eje -Z va hacia adelante,
  o sea que estar DELANTE de la cara del tablero —del lado del conductor— es tener la
  z MAYOR, menos negativa.

    cara del tablero                       -0.4316
    el bisel sale del origen del grupo     +0.0128 y tiene 3 mm de espesor,
                                           asi que su cara va en origen + 0.0143
    queremos esa cara 2 mm adelante        -0.4316 + 0.002 = -0.4296
    entonces el origen va en               -0.4296 - 0.0143 = -0.4439

  Lo que habia era `-0.4316 - 0.0143 - 0.002`, que da -0.4479: los 2 mm restados en
  vez de sumados. Con eso la cara del bisel quedaba en -0.4336, o sea 2 mm DETRAS de
  la chapa del tablero, y el tablero —que si se dibuja— lo tapaba entero. El equipo
  estaba ahi todo el tiempo: veintiuna mallas, visibles, bien iluminadas, cuatro
  milimetros adentro del tablero.

  Se encontro preguntandole al rayo que hay bajo el centro del cuadro en la pose de la
  radio: primero `tablero` a 1,032 m y recien despues las piezas del equipo a 1,034.
  Mirando la pantalla no se podia ver, porque lo que se ve cuando algo esta tapado es
  exactamente lo mismo que se ve cuando no existe.
*/
/*
  + 4,5 mm (doc 08, C4): la radio vieja dibujada en el tablero del modelo sobresale
  hasta -0.4262 (su perilla) y atravesaba el frente nuevo. La cara de la nariz queda
  en -0.4251. Medido en el navegador sobre los vertices del interior.
*/
const UNIT_Z = -0.4316 + 0.002 - 0.0143 + 0.0045
const W = 0.206
const H = 0.058

/*
  LA RADIO MODELADA (doc 08, C). La geometria sale de `blender/radio_modelo.py`, que
  escribe `public/models/radio.glb` con cada pieza separada y SU PIVOTE como posicion
  del nodo: los botones en el centro de su cara trasera, la perilla en su eje, las
  cortinas de la ranura en su bisagra. Aca no hay medidas de botones: se leen del glb.
  El modelo manda.

  Antes el frente se dibujaba con cajas redondeadas pensadas para 17,8 cm y estiradas
  a 20,6 con `scale={[K, K, 1]}`. Eso se fue: todo esta en metros de verdad.

  LO UNICO QUE SE REPITE es la ranura, porque es el destino del disco y lo usan la
  mano (InspectView) y la prueba ANTES de que el glb cargue. Estos dos numeros tienen
  que ser SX / SY de radio_modelo.py.
*/
const RADIO_GLB = '/models/radio.glb'
const SLOT_X = -0.01
const SLOT_Y = 0.0195
/** la cara de la nariz, en z local: -0.4251 en el mundo (ver UNIT_Z) */
const FRENTE = 0.0143
useGLTF.preload(RADIO_GLB)

function fmt(s: number) {
  const m = Math.floor(s / 60)
  const r = Math.floor(s % 60)
  return `${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`
}

/** El LCD: verde azulado, dot matrix, con el título corriendo si no entra. */
function useLcdTexture() {
  const canvas = useMemo(() => {
    const c = document.createElement('canvas')
    c.width = 512
    c.height = 144
    return c
  }, [])

  const texture = useMemo(() => {
    const t = new THREE.CanvasTexture(canvas)
    t.colorSpace = THREE.SRGBColorSpace
    t.anisotropy = 4
    return t
  }, [canvas])

  const loadedId = useStore((s) => s.loadedId)
  const power = useStore((s) => s.power)
  const playing = useStore((s) => s.playing)
  const trackIndex = useStore((s) => s.trackIndex)
  const elapsed = useStore((s) => s.elapsed)
  const volume = useStore((s) => s.volume)
  const leyendo = useStore((s) => s.leyendo)
  const aviso = useStore((s) => s.aviso)
  const avisoHasta = useStore((s) => s.avisoHasta)

  const frame = useRef(0)

  useFrame((state) => {
    frame.current++
    if (frame.current % 3 !== 0) return

    const ctx = canvas.getContext('2d')!
    const W = canvas.width
    const Hh = canvas.height
    const album = albumById(loadedId)

    ctx.fillStyle = '#04120c'
    ctx.fillRect(0, 0, W, Hh)

    if (!power) {
      texture.needsUpdate = true
      return
    }

    const ON = '#6effb0'
    const DIM = 'rgba(110,255,176,0.22)'

    if (leyendo) {
      /*
        READING, con los puntos que avanzan.

        Lo que esta pasando de verdad: el motor acelera el disco y el laser lee el
        indice. En un equipo de los 90 eso tarda uno o dos segundos y la pantalla lo
        dice. La animacion de los puntos no es decoracion — es la diferencia entre
        "esta haciendo algo" y "se colgo".
      */
      const puntos = '.'.repeat(1 + (Math.floor(state.clock.elapsedTime * 3) % 3))
      ctx.fillStyle = ON
      ctx.font = 'bold 48px "Courier New", monospace'
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillText('READING' + puntos, W / 2, Hh / 2)
    } else if (!album) {
      ctx.fillStyle = ON
      ctx.font = 'bold 54px "Courier New", monospace'
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillText('NO DISC', W / 2, Hh / 2)
    } else if (aviso && performance.now() < avisoHasta) {
      /*
        EL AVISO TAPA LA PANTALLA ENTERA, no una linea. Punto 1.1.6.

        Un equipo de verdad hace exactamente esto cuando algo sale mal: deja de
        mostrar el tema y pone el error, parpadeando. Meterlo como una linea mas,
        entre el numero de pista y el volumen, seria pedirle al que mira que lo
        encuentre; y si no se encuentra, es lo mismo que no estar.
      */
      const prende = Math.floor(state.clock.elapsedTime * 3) % 2 === 0
      ctx.fillStyle = prende ? ON : DIM
      ctx.font = 'bold 34px "Courier New", monospace'
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillText(aviso, W / 2, Hh / 2)
    } else {
      const track = album.tracks[trackIndex]

      // fila de arriba: pista y tiempo
      ctx.fillStyle = ON
      ctx.font = 'bold 40px "Courier New", monospace'
      ctx.textAlign = 'left'
      ctx.textBaseline = 'top'
      // "TRACK 01" y no "TR 01": lo pide el documento en H2 y ademas entra
      ctx.fillText(`TRACK ${String(trackIndex + 1).padStart(2, '0')}`, 16, 12)
      ctx.textAlign = 'right'
      ctx.fillText(fmt(elapsed), W - 16, 12)

      // el título, corriendo si no entra
      ctx.font = '30px "Courier New", monospace'
      ctx.textAlign = 'left'
      const title = track.title.toUpperCase()
      const tw = ctx.measureText(title).width
      const area = W - 32
      let x = 16
      if (tw > area) {
        const t = state.clock.elapsedTime * 38
        x = 16 - (t % (tw + 70))
      }
      ctx.save()
      ctx.beginPath()
      ctx.rect(16, 56, area, 36)
      ctx.clip()
      ctx.fillStyle = ON
      ctx.fillText(title, x, 58)
      if (tw > area) ctx.fillText(title, x + tw + 70, 58)
      ctx.restore()

      // indicadores de abajo
      ctx.font = 'bold 22px "Courier New", monospace'
      ctx.fillStyle = playing ? ON : DIM
      ctx.fillText('▶', 16, 108)
      ctx.fillStyle = ON
      ctx.fillText('CD', 50, 108)
      ctx.fillStyle = DIM
      ctx.fillText('RPT', 100, 108)
      ctx.fillStyle = album.burned ? ON : DIM
      ctx.fillText('CD-R', 160, 108)

      // barra de volumen
      for (let i = 0; i < 14; i++) {
        ctx.fillStyle = i / 14 < volume ? ON : DIM
        ctx.fillRect(W - 16 - (14 - i) * 14, 110, 9, 18)
      }
    }

    // las líneas de la matriz del LCD, que es lo que lo hace leer como pantalla vieja
    ctx.fillStyle = 'rgba(0,0,0,0.30)'
    for (let y = 0; y < Hh; y += 3) ctx.fillRect(0, y, W, 1)

    texture.needsUpdate = true
  })

  return texture
}

/** cuanto se hunde una tecla al apretarla, y cuanto tarda en volver */
const HUNDIDO = 0.0014
const PULSO = 0.16

/**
 * Una tecla del frente, con la geometria y el icono del glb.
 *
 * El grupo va en el PIVOTE de la pieza (el centro de su cara trasera), asi que
 * hundirla es correrla sobre -Z, hacia adentro de su pozo.
 */
function Button({
  pieza,
  icono,
  onClick,
  hint,
  active,
  activo = true,
  prueba,
  encendido,
}: {
  pieza: THREE.Mesh
  icono?: THREE.Mesh
  onClick: () => void
  hint: string
  /** el boton esta en estado "encendido" (play sonando) */
  active?: boolean
  /** el boton RESPONDE. Falso mientras no estes mirando el equipo */
  activo?: boolean
  /** nombre del boton para la prueba del flujo. Ver prueba/flujo.ts */
  prueba?: string
  /** el equipo esta prendido: los iconos se iluminan, como en un equipo de verdad */
  encendido: boolean
}) {
  const [hovered, setHovered] = useState(false)
  const setHover = useStore((s) => s.setHover)
  const g = useRef<THREE.Group>(null)
  const apretado = useRef(-9)
  // si deja de estar activo con el puntero encima, el onPointerOut ya no va a llegar
  useEffect(() => {
    if (!activo) setHovered(false)
  }, [activo])
  useFrame((state) => {
    if (!g.current) return
    /*
      Un pulso, no un estado: baja rapido y vuelve con un poco de resorte. Un boton
      que se queda hundido se lee a boton trabado.
    */
    const e = (state.clock.elapsedTime - apretado.current) / PULSO
    const d = e < 0 || e > 1 ? 0 : e < 0.3 ? e / 0.3 : 1 - (e - 0.3) / 0.7
    g.current.position.z = pieza.position.z - HUNDIDO * d
  })
  return (
    <group
      ref={g}
      position={[pieza.position.x, pieza.position.y, pieza.position.z]}
      userData={prueba ? { prueba: 'boton', pruebaId: prueba } : undefined}
    >
      {/*
        SIN MANEJADORES NO ES UN BLANCO.

        Mientras el equipo no esta enfocado, el boton se dibuja igual pero se queda sin
        `onClick` ni `onPointerOver`, y entonces para el sistema de eventos deja de
        existir: el rayo lo atraviesa y pega en la zona grande que esta por delante,
        que es la que te acerca. No alcanzaba con ignorar el clic adentro del
        manejador, porque un manejador que no hace nada igual CORTA el rayo, y el clic
        se perdia en vez de traerte.
      */}
      <mesh
        geometry={pieza.geometry}
        onClick={
          activo
            ? (e) => {
                e.stopPropagation()
                apretado.current = lastClock
                onClick()
              }
            : undefined
        }
        onPointerOver={
          activo
            ? (e) => {
                e.stopPropagation()
                setHovered(true)
                setHover(hint)
                marcarSenalado(e.eventObject)
              }
            : undefined
        }
        onPointerOut={
          activo
            ? () => {
                setHovered(false)
                setHover(null)
                marcarSenalado(null)
              }
            : undefined
        }
      >
        <meshStandardMaterial
          color={hovered ? '#3a3a44' : '#26262d'}
          roughness={0.5}
          metalness={0.1}
          emissive={active ? '#2a6a48' : '#000000'}
          emissiveIntensity={active ? 0.25 : 0}
        />
      </mesh>
      {icono && (
        /*
          El icono impreso. Con el equipo prendido se ilumina en el verde del display,
          como las teclas retroiluminadas de los 90; apagado es serigrafia gris.
        */
        <mesh geometry={icono.geometry} raycast={() => {}}>
          <meshBasicMaterial
            color={hovered ? '#8fe0b0' : encendido ? '#4f9a72' : '#3a3d3b'}
            toneMapped={hovered || encendido ? false : true}
          />
        </mesh>
      )}
    </group>
  )
}

/** el reloj de la escena, para los pulsos: lo actualiza HeadUnit cada cuadro */
let lastClock = 0

/**
 * La boca de la ranura, EN COORDENADAS DE MUNDO.
 *
 * Se exporta desde acá y no se escribe a mano del otro lado porque es un punto que
 * depende de dónde esté el equipo: la ranura está a (-0.028, -0.015) del centro del
 * frente. Teniéndola escrita en dos lados, mover el equipo dejaba el blanco del
 * arrastre donde estaba antes, y el disco no entraba en ningún lado.
 */
export const RANURA = new THREE.Vector3(UNIT_X + SLOT_X, UNIT_Y + SLOT_Y, UNIT_Z + 0.0146)

/**
 * EL DISCO QUE ENTRA Y SALE POR LA RANURA. Punto 1.1 de docs/07-sesion-larga.md:
 * "se desliza adentro y desaparece detrás del frente de la radio (recortado por la
 * ranura, no se esfuma ni se encoge)".
 *
 * Lo que habia era un rectangulo gris que aparecia un segundo y se apagaba. Esto es el
 * disco de verdad, con su etiqueta, entrando.
 *
 * ---------------------------------------------------------------------------
 * COMO ENTRA UN CD EN UN EQUIPO DE RANURA, que es lo que fija toda la geometria
 *
 * El disco entra ACOSTADO. La ranura es una rendija horizontal de cuatro milimetros
 * en un frente vertical, y lo que pasa por ahi es el CANTO del disco: el disco queda
 * en un plano horizontal y se desliza hacia adentro del tablero. Por eso, mientras
 * entra, se ve la mitad de adelante asomando y la de atras ya no: el frente del equipo
 * tapa lo que ya paso.
 *
 * Dicho asi parece obvio y no lo es: la primera version lo puso parado, paralelo al
 * frente, y asi no hay "medio adentro" posible —un disco paralelo al frente esta
 * entero de un lado o entero del otro— y el recorte no puede contar nada.
 *
 * ---------------------------------------------------------------------------
 * POR QUE RECORTE Y NO OCLUSION
 *
 * Lo natural seria dejar que el frente lo tape. No se puede: un CD mide doce
 * centimetros y el frente del equipo cinco y medio de alto, asi que no hay nada
 * detras que pueda taparlo. El plano de recorte hace exactamente lo que haria la
 * chapa del equipo si existiera.
 */
const Z_RANURA = 0.0146
/** el plano de las cortinas de fieltro, un milimetro y medio adentro del frente */
const Z_CORTINAS = FRENTE - 0.0015
/** lo escribe DiscoRanura cada cuadro y lo leen las cortinas: 1 abiertas, 0 cerradas */
let cortinasAbiertas = 0
/*
  Cuanto asoma el disco al expulsar, en la misma escala que `fuera` (0 adentro, 1
  afuera del todo). Da 50 mm de disco afuera: lo suficiente para agarrarlo con dos
  dedos y para que desde la pose de radio, que lo ve casi de canto, se lea una
  medialuna y no una rayita (con 38 mm no se encontraba). No mas: la primera version
  sacaba la mitad del disco —60 mm— y tapaba el equipo entero; con 50 la medialuna
  llega al borde de arriba del display y no toca el texto ni la botonera.
*/
const EXPULSADO = 0.445
/*
  CUANDO EL DISCO SE VA DE LA RANURA, que pasa dos veces: cuando lo agarras y cuando
  lo echa el que entra detras.

  En los dos casos el disco sale y despues deja de estar. Lo que hay que elegir es
  CUANTO sale antes de desaparecer, y la respuesta no es "del todo": un disco entero
  flotando a doce centimetros del tablero, aunque sea medio segundo, se ve como un
  error. Sale un poco mas de lo que ya asomaba y se va enseguida; eso se lee como una
  mano que lo levanta, que es lo que acaba de pasar.

  Agarrado es mas corto que echado a proposito: tu mano es mas rapida que el motor.
*/
const AGARRADO = 0.53
const SALIDA_MANO = 170
const SALIDA = 520
const PLANO_FRENTE = new THREE.Plane(new THREE.Vector3(0, 0, 1), -(UNIT_Z + Z_RANURA))
const PLANOS = [PLANO_FRENTE]

/*
  EL DISCO QUE SALE VUELVE A SU CAJA, Y SE VE (Santi: "cuando cambio un disco por otro
  se va de la pantalla y aparece el disco de Pink Floyd; estaria bien que vuelva a la
  guantera, siendo el mismo disco y al mismo lugar").

  Al cambiar de disco, el que estaba sonando asomaba medio segundo y desaparecia. En el
  store ya volvia a su caja, pero no se veia: un disco que se esfuma no se lee como
  guardado. Ahora sale de la ranura y VUELA hasta su lugar en el apoyabrazos, el mismo
  disco y a la misma caja, que no lo muestra hasta que llega (`volviendo` en el store).

  Vive en la raiz de la escena (portal), no dentro del equipo: va del tablero a la
  consola y no tiene que heredar la pose de la radio ni su plano de recorte. Va con
  prueba de profundidad (`clip` vacio, ver Disco.tsx): con el apoyabrazos cerrado entra
  en la tapa y la tapa lo tapa, como pasaria de verdad.
*/
const VUELO_S = 0.85

function DiscoDeVuelta({
  album,
  desde,
  onLlego,
}: {
  album: Album
  /** la pose del disco en la ranura en el momento en que sale */
  desde: THREE.Matrix4
  onLlego: () => void
}) {
  const scene = useThree((s) => s.scene)
  const g = useRef<THREE.Group>(null)
  const t = useRef(0)
  const v = useMemo(() => {
    const p0 = new THREE.Vector3()
    const q0 = new THREE.Quaternion()
    const s0 = new THREE.Vector3()
    desde.decompose(p0, q0, s0)
    return {
      p0,
      q0,
      s0,
      p1: new THREE.Vector3(),
      q1: new THREE.Quaternion(),
      s1: s0.clone(),
      medio: new THREE.Vector3(),
      caja: null as THREE.Object3D | null,
    }
  }, [desde])
  const llego = useRef(false)

  useFrame((_, dt) => {
    const d = g.current
    if (!d || llego.current) return
    // su caja en la fila del apoyabrazos (el blanco de la prueba del flujo la marca)
    if (!v.caja) {
      scene.traverse((o) => {
        if (!v.caja && o.userData.prueba === 'disco' && o.userData.pruebaId === album.id) v.caja = o
      })
    }
    t.current = Math.min(1, t.current + Math.min(dt, 0.05) / VUELO_S)
    const s = t.current
    const e = s * s * (3 - 2 * s)
    if (v.caja) {
      v.caja.updateWorldMatrix(true, false)
      v.caja.getWorldPosition(v.p1)
      v.caja.getWorldQuaternion(v.q1)
      v.caja.getWorldScale(v.s1)
    } else {
      // sin caja a la vista (no deberia pasar): baja hacia la consola y se va
      v.p1.copy(v.p0).add(new THREE.Vector3(0, -0.25, 0.25))
      v.q1.copy(v.q0)
    }
    // un arco: primero sale hacia la cabina y sube un poco, despues baja a su lugar
    v.medio.lerpVectors(v.p0, v.p1, 0.5)
    v.medio.y = Math.max(v.p0.y, v.p1.y) + 0.06
    const a = 1 - e
    d.position.set(
      a * a * v.p0.x + 2 * a * e * v.medio.x + e * e * v.p1.x,
      a * a * v.p0.y + 2 * a * e * v.medio.y + e * e * v.p1.y,
      a * a * v.p0.z + 2 * a * e * v.medio.z + e * e * v.p1.z,
    )
    d.quaternion.slerpQuaternions(v.q0, v.q1, e)
    d.scale.lerpVectors(v.s0, v.s1, e)
    if (s >= 1) {
      llego.current = true
      d.visible = false
      onLlego()
    }
  })

  return createPortal(
    // nace donde estaba el de la ranura: sin esto, el primer cuadro se dibujaba en el origen
    <group ref={g} position={v.p0} quaternion={v.q0} scale={v.s0}>
      <Disco album={album} visible clip={SIN_RECORTE} />
    </group>,
    scene,
  )
}
/** vacio a proposito: sin planos, pero con prueba de profundidad (ver Disco.tsx) */
const SIN_RECORTE: THREE.Plane[] = []

function DiscoRanura({
  album,
  fuera,
  onAgarrar,
  onHover,
  grupo,
}: {
  album: Album | null
  fuera: number
  /** el grupo del disco, para que la ranura pueda señalarlo cuando asoma */
  grupo?: React.MutableRefObject<THREE.Group | null>
  onAgarrar: () => void
  onHover: (h: string | null) => void
}) {
  const g = useRef<THREE.Group>(null)
  const t = useRef(0)
  const vel = useRef(0)
  const ultimo = useRef<string | null>(null)
  useFrame((_, dt) => {
    /*
      Un disco NUEVO arranca asomando, no desde adentro: viene de la mano, que lo dejo
      justo en la boca (ronda 19). Antes `t` seguia en lo que habia quedado —0 si la
      ranura estaba vacia—, y el disco salia de adentro para volver a entrar.
    */
    if (album && album.id !== ultimo.current) {
      ultimo.current = album.id
      if (fuera >= 1) t.current = 1
      vel.current = 0
    }
    /*
      EL TIRON DEL MECANISMO (doc 08, D1).

      Un lector de ranura no se traga el disco a velocidad pareja: lo empujas vos los
      primeros centimetros, despacio, y en cuanto los rodillos lo muerden lo chupan de
      golpe. Esa discontinuidad —empujar, y de repente que tiren— es lo que dice
      "mecanismo". Entrando, entonces, dos tramos: la mano hasta 0.62 a velocidad de
      mano, y desde ahi un resorte rapido y apenas subamortiguado (el disco se pasa un
      pelo adentro, donde no se ve, y el frente del equipo tapa el resto). Saliendo
      lo empuja el motor: un resorte firme, sin sobrepaso.
    */
    {
      const entrando = fuera < t.current - 0.001
      let resto = Math.min(dt, 0.1)
      while (resto > 0) {
        const h = Math.min(resto, 1 / 120)
        let a: number
        if (entrando && t.current > 0.62) {
          // la mano: hacia adentro a ~0,9 de recorrido por segundo, sin apuro
          a = (-0.9 - vel.current) * 30
        } else {
          const k = entrando ? 520 : 140
          const zeta = entrando ? 0.55 : 0.95
          a = k * (fuera - t.current) - 2 * zeta * Math.sqrt(k) * vel.current
        }
        vel.current += a * h
        t.current += vel.current * h
        resto -= h
      }
      // el sobrepaso hacia adentro tiene tope: es el fondo del lector
      if (t.current < -0.03) {
        t.current = -0.03
        vel.current = Math.max(0, vel.current)
      }
    }
    if (grupo) grupo.current = g.current
    if (g.current) {
      // de 7 cm adentro a 6,5 cm afuera, medido desde la boca de la ranura
      g.current.position.z = Z_RANURA - 0.07 + t.current * 0.135
      // durante el precalentado se dibuja igual: ver `estaPrecalentando`
      g.current.visible = t.current > 0.002 || estaPrecalentando()
    }
    /*
      Las cortinas de fieltro se abren mientras el disco las ATRAVIESA: cuando su
      centro esta a menos de un radio (6 cm) del plano de las cortinas. Adentro del
      todo o afuera del todo, se cierran.
    */
    const centro = Z_RANURA - 0.07 + t.current * 0.135
    cortinasAbiertas = album && t.current > 0.002 && Math.abs(centro - Z_CORTINAS) < 0.061 ? 1 : 0
  })
  if (!album) return null
  return (
    /*
      Acostado, centrado en la abertura de la ranura, CON LA ETIQUETA ARRIBA, como se
      pone un disco en un equipo de auto. Con +PI/2 quedaba al reves: desde la pose de
      radio la camara lo ve casi de canto (unos 11 grados) y lo que veia era la cara
      espejada, que refleja el interior oscuro: el disco expulsado no se veia. Con la
      etiqueta arriba se lee una medialuna con el arte del disco encima del display.
    */
    <group
      ref={g}
      position={[SLOT_X, SLOT_Y, Z_RANURA]}
      rotation={[-Math.PI / 2, 0, 0]}
      // blanco de la prueba del flujo: el disco que asoma. Ver prueba/flujo.ts
      userData={{ prueba: 'disco-ranura', pruebaId: album.id }}
      /*
        Punto 1.1.4: "Expulsar: el disco sale a medias por la ranura. Clic en el disco:
        lo agarrás". Solo responde cuando de verdad asoma — un disco que ya entro no
        es un blanco, y dejarlo clickeable seria poner un boton invisible sobre el
        tablero.
      */
      onClick={
        fuera > 0.3
          ? (e) => {
              e.stopPropagation()
              onAgarrar()
            }
          : undefined
      }
      onPointerOver={
        fuera > 0.3
          ? (e) => {
              e.stopPropagation()
              onHover('Click to take it out')
              marcarSenalado(e.eventObject)
            }
          : undefined
      }
      onPointerOut={
        fuera > 0.3
          ? () => {
              onHover(null)
              marcarSenalado(null)
            }
          : undefined
      }
    >
      <Disco album={album} visible clip={PLANOS} />
    </group>
  )
}

export function HeadUnit() {
  const lcd = useLcdTexture()

  const power = useStore((s) => s.power)
  const playing = useStore((s) => s.playing)
  const loadedId = useStore((s) => s.loadedId)
  const inspectId = useStore((s) => s.inspectId)
  const volume = useStore((s) => s.volume)
  const togglePower = useStore((s) => s.togglePower)
  const togglePlay = useStore((s) => s.togglePlay)
  const next = useStore((s) => s.next)
  const prev = useStore((s) => s.prev)
  const eject = useStore((s) => s.eject)
  const load = useStore((s) => s.load)
  const enRanura = useStore((s) => s.enRanura)
  const sacarDeRanura = useStore((s) => s.sacarDeRanura)
  const setVolume = useStore((s) => s.setVolume)
  const setHover = useStore((s) => s.setHover)

  const leyendo = useStore((s) => s.leyendo)
  const terminarLectura = useStore((s) => s.terminarLectura)

  /*
    ===========================================================================
    PRIMERO MIRARLO, DESPUES TOCARLO
    ===========================================================================

    Ver el comentario de `Foco` en state/store.ts. Desde la pose de cabina el frente
    del equipo mide unos cien pixeles de ancho y un boton mide CUATRO: apuntarle es
    loteria, y encima cada boton tiene su propio cartelito, asi que pasar el mouse por
    el tablero disparaba una ametralladora de hints. Desde la pose del equipo el mismo
    boton mide treinta.

    Asi que el equipo tiene dos estados:

      sin foco   un solo blanco, todo el frente, y lo unico que hace es traerte.
      con foco   los botones, la perilla y la ranura, cada uno por su cuenta.

    LA EXCEPCION ES LA RANURA. Si venis con un disco en la mano, la camara ya esta en
    esta pose (la pone `discoEnMano`) y lo unico que queres es soltarlo: pedir un clic
    de mas para "enfocar" algo que ya estas mirando de cerca seria un tramite.
  */
  const foco = useStore((s) => s.foco)
  const mirar = useStore((s) => s.mirar)
  const enfocada = foco === 'radio'
  const conDisco = !!inspectId

  /*
    LA ESPERA DE LECTURA. Punto H1 del documento.

    Un segundo y ocho décimas. No es un número elegido al azar: es lo que tarda un
    lector de CD de los 90 en acelerar el disco a 500 rpm y leer el índice. Lo que
    importa no es el número exacto sino que HAYA espera, porque es lo que separa
    poner un disco de apretar un botón.

    Se limpia el temporizador al desmontar y al cambiar de disco: si alguien mete un
    disco y expulsa antes de que termine, el viejo temporizador no tiene que llegar a
    ponerlo a sonar.
  */
  useEffect(() => {
    if (!leyendo) return
    const t = setTimeout(() => terminarLectura(), 1800)
    return () => clearTimeout(t)
  }, [leyendo, loadedId, terminarLectura])

  const knob = useRef<THREE.Group>(null)
  const cortinaSup = useRef<THREE.Mesh>(null)
  const cortinaInf = useRef<THREE.Mesh>(null)
  const abiertas = useRef(0)
  useFrame((state, dt) => {
    lastClock = state.clock.elapsedTime
    if (knob.current) knob.current.rotation.z = -volume * Math.PI * 1.4 + Math.PI * 0.7
    /*
      Las cortinas: abren rapido (las empuja el disco) y cierran mas despacio, por su
      propio peso. Giran sobre su bisagra hacia ADENTRO del equipo.
    */
    const quiero = cortinasAbiertas
    const k = 1 - Math.pow(quiero > abiertas.current ? 0.0001 : 0.02, dt)
    abiertas.current += (quiero - abiertas.current) * k
    const ang = abiertas.current * 1.25
    if (cortinaSup.current) cortinaSup.current.rotation.x = ang
    if (cortinaInf.current) cortinaInf.current.rotation.x = -ang
  })

  /*
    LO QUE SE VE EN LA RANURA: que disco y cuanto asoma (0 adentro, 1 afuera del todo).

    Que disco no es `loadedId`. Al expulsar, `loadedId` queda en null —el equipo no
    tiene disco— y el disco TIENE que seguir ahi, asomando: el que manda es
    `enRanura`, que vive en el store porque de el sale tambien que caja esta vacia.

    Y no siempre es `enRanura` tampoco. Cuando cambias de disco con uno adentro
    (punto 1.1.5), durante medio segundo lo que se ve es EL ANTERIOR, saliendo. Por
    eso esto es una pequeña secuencia y no una cuenta.
  */
  const [slot, setSlot] = useState<{ id: string | null; fuera: number }>({ id: null, fuera: 0 })
  const previo = useRef<string | null>(null)
  /** el disco que vuela de vuelta a su caja (ver `DiscoDeVuelta`) */
  const [vuelta, setVuelta] = useState<{ id: string; desde: THREE.Matrix4; n: number } | null>(null)
  /*
    Saca la foto de donde esta el disco de la ranura y lo manda a su caja. Solo con la
    escena andando: el precalentado de la carga mete y saca un disco detras del logo,
    y eso no tiene que volar a ningun lado.
  */
  const mandarDeVuelta = useCallback((id: string) => {
    const g = discoAsomado.current
    if (!g || !useStore.getState().started || estaPrecalentando()) {
      if (useStore.getState().volviendo === id) useStore.setState({ volviendo: null })
      return
    }
    g.updateWorldMatrix(true, false)
    setVuelta({ id, desde: g.matrixWorld.clone(), n: performance.now() })
  }, [])

  useEffect(() => {
    const antes = previo.current
    previo.current = enRanura

    // no cambio el disco: solo cambio si esta adentro o asomando
    if (enRanura === antes) {
      setSlot({ id: enRanura, fuera: enRanura ? (loadedId ? 0 : EXPULSADO) : 0 })
      return
    }

    // el que estaba va a volver a su caja: desde ya, la caja lo espera vacia
    if (antes && useStore.getState().started && !estaPrecalentando()) useStore.setState({ volviendo: antes })

    // se lo llevaron: sale un poco mas y vuelve volando a su caja
    /*
      Si el temporizador se cancela antes de que el disco salga (otro cambio encima),
      el vuelo no arranca: la caja no puede quedarse esperando para siempre.
    */
    let salio = false
    const soltar = () => {
      if (!salio && antes && useStore.getState().volviendo === antes) useStore.setState({ volviendo: null })
    }

    if (!enRanura) {
      setSlot({ id: antes, fuera: AGARRADO })
      const t = setTimeout(() => {
        salio = true
        if (antes) mandarDeVuelta(antes)
        setSlot({ id: null, fuera: 0 })
      }, SALIDA_MANO)
      return () => {
        clearTimeout(t)
        soltar()
      }
    }

    // entra uno y no habia ninguno: arranca asomando y se mete
    if (!antes) {
      setSlot({ id: enRanura, fuera: 1 })
      const t = setTimeout(() => setSlot({ id: enRanura, fuera: 0 }), 60)
      return () => clearTimeout(t)
    }

    // cambio en caliente: primero sale el que estaba —y vuelve a su caja—, despues entra el nuevo
    setSlot({ id: antes, fuera: AGARRADO })
    const t1 = setTimeout(() => {
      salio = true
      mandarDeVuelta(antes)
      setSlot({ id: enRanura, fuera: 1 })
    }, SALIDA)
    const t2 = setTimeout(() => setSlot({ id: enRanura, fuera: 0 }), SALIDA + 60)
    return () => {
      clearTimeout(t1)
      clearTimeout(t2)
      soltar()
    }
  }, [enRanura, loadedId])

  /** hay un disco expulsado, asomando por la ranura, esperando que lo saques */
  const asomando = !!slot.id && slot.fuera > 0.3 && slot.id === enRanura && !loadedId
  const discoAsomado = useRef<THREE.Group>(null)
  const sacarAsomado = useCallback(() => {
    setHover(null)
    marcarSenalado(null)
    sacarDeRanura()
  }, [setHover, sacarDeRanura])

  const { nodes } = useGLTF(RADIO_GLB) as unknown as { nodes: Record<string, THREE.Mesh> }
  const pieza = (n: string) => nodes[n]
  /*
    La luz horneada del frente (ver `hornear` en radio_modelo.py): viaja colgada del
    color base del material `body`, que es la unica forma de que el exportador escriba
    sus UV. Se la saca de ahi y va como lightMap, igual que el interior.
  */
  const matCuerpo = useMemo(() => {
    /*
      Gris carbon y no negro: el #0c0c10 de la radio procedural, con la luz de esta
      noche, desde la pose de radio no dibujaba NADA del frente —ni el labio, ni los
      pozos, ni la perilla—, solo el LCD flotando. Plastico negro de equipo es un gris
      muy oscuro que devuelve la calle; el negro de verdad queda para la cavidad.
    */
    const m = new THREE.MeshStandardMaterial({ color: '#202026', roughness: 0.42, metalness: 0.3 })
    // del material de la PROPIA malla, no por nombre: en Blender el del horneado nace
    // como `body.001` porque `body` ya existe, y por nombre no se lo encontraba
    const horneada = (nodes.radio_body.material as THREE.MeshStandardMaterial | undefined)?.map
    if (horneada) {
      horneada.channel = nodes.radio_body.geometry.attributes.uv1 ? 1 : 0
      horneada.colorSpace = THREE.SRGBColorSpace
      horneada.flipY = false
      m.lightMap = horneada
      m.lightMapIntensity = 3
    }
    return m
  }, [nodes])

  const display = pieza('radio_display')
  const tamDisplay = useMemo(() => {
    display.geometry.computeBoundingBox()
    return display.geometry.boundingBox!.getSize(new THREE.Vector3())
  }, [display])

  return (
    <group position={[UNIT_X, UNIT_Y, UNIT_Z]}>
      {/* el frente: marco + nariz, con los pozos y el paso de la ranura */}
      <mesh geometry={pieza('radio_body').geometry} material={matCuerpo} />

      {/*
        Lo plateado: el labio de la ranura, el marco del display y el collar de la
        perilla. Es lo unico del equipo que puede DEVOLVER la calle: con un acabado mate
        el frente entero quedaria del mismo negro que el tablero, o sea sin contorno.
      */}
      <mesh geometry={pieza('radio_bisel').geometry}>
        <meshStandardMaterial color="#8a8a94" roughness={0.28} metalness={0.8} />
      </mesh>

      {/* la cavidad de la ranura: 3,5 cm hacia adentro, negra */}
      <mesh geometry={pieza('radio_slot').geometry} raycast={() => {}}>
        <meshBasicMaterial color="#010102" />
      </mesh>

      {/* las cortinas de fieltro, cada una en su bisagra */}
      {(['radio_cortina_sup', 'radio_cortina_inf'] as const).map((n) => (
        <mesh
          key={n}
          ref={n === 'radio_cortina_sup' ? cortinaSup : cortinaInf}
          geometry={pieza(n).geometry}
          position={pieza(n).position}
          raycast={() => {}}
        >
          <meshStandardMaterial color="#121214" roughness={1} />
        </mesh>
      ))}

      {/* display, en el fondo de su ventana */}
      {/*
        Un plano propio y no la geometria del glb: las UV de glTF vienen con la V dada
        vuelta y la textura del LCD es un canvas, asi que el texto salia cabeza abajo.
        Del glb se toma el lugar y el tamano.
      */}
      <mesh position={display.position}>
        <planeGeometry args={[tamDisplay.x, tamDisplay.y]} />
        {/*
          El display va con toneMapped activo y opacidad baja. Con toneMapped={false}
          el LCD se saltea el ACES y queda en verde puro saturado, que a 30 cm del
          tablero mancha media consola. Un LCD de equipo viejo es tenue: se lee porque
          todo lo demas esta oscuro, no porque brille.
        */}
        <meshBasicMaterial map={lcd} transparent opacity={0.34} />
      </mesh>
      {/*
        El vidrio del display, con RESCOLDO: un equipo de auto de verdad nunca esta del
        todo apagado a oscuras, el vidrio tiene un verde tenue aunque no tenga la llave
        puesta. Dice DONDE ESTA la radio antes de que la prendas. Encendido sube, pero
        poco.
      */}
      <mesh
        geometry={display.geometry}
        position={[display.position.x, display.position.y, display.position.z + 0.0005]}
        raycast={() => {}}
      >
        <meshPhysicalMaterial
          color="#0a1410"
          emissive="#2f6b4e"
          emissiveIntensity={power ? 0.5 : 0.16}
          transparent
          opacity={0.25}
          roughness={0.12}
          metalness={0.2}
        />
      </mesh>

      {/*
        LA ZONA. El blanco unico de cuando no estas mirando el equipo: un plano
        invisible delante de todo el frente, que se monta solo mientras el equipo no
        esta enfocado. Invisible A PROPOSITO: ver el filtro de eventos en App.tsx.
      */}
      {!enfocada && !conDisco && (
        <mesh
          position={[0, 0, 0.02]}
          visible={false}
          userData={{ clicInvisible: true }}
          onClick={(e) => {
            e.stopPropagation()
            mirar('radio')
          }}
          // la rueda hacia arriba sobre el equipo te acerca, como el clic. Ver ui/rueda.ts
          onWheel={(e) => {
            if (sentidoZoom(e.nativeEvent) !== 1 || gestoUsado()) return
            usarGesto()
            mirar('radio')
          }}
          onPointerOver={(e) => {
            e.stopPropagation()
            setHover('Lean in to the stereo')
            marcarSenalado(e.eventObject)
          }}
          onPointerOut={() => {
            setHover(null)
            marcarSenalado(null)
          }}
        >
          <planeGeometry args={[W + 0.006, H + 0.006]} />
        </mesh>
      )}
      {/*
        EL FRENTE SE TRAGA LOS CLICS (doc 10, D3). Con el equipo enfocado, un clic que
        no le pega a nada que responda te aleja (App.tsx). Pero el frente esta lleno de
        cosas chicas, y errarle por dos milimetros a un boton no es "hacer clic afuera".
        Este plano va DETRAS de los botones —el rayo les pega a ellos primero— y
        absorbe el resto del frente sin hacer nada.
      */}
      {enfocada && (
        <mesh position={[0, 0, -0.003]} visible={false} userData={{ clicInvisible: true }} onClick={(e) => e.stopPropagation()}>
          <planeGeometry args={[W + 0.03, H + 0.03]} />
        </mesh>
      )}

      {/*
        RANURA DEL CD. El blanco es un plano invisible un poco mas grande que la
        abertura (13,1 x 0,8 cm): la abertura de verdad mide 2,2 mm y apuntarle con el
        mouse seria punteria de pixel. Lo que se SEÑALA (el contorno) es el labio.
      */}
      <group
        userData={{ prueba: 'ranura' }}
        /*
          Doc 09, A5 y A6: con un disco expulsado asomando, la ranura ES el disco. El
          blanco invisible de la ranura esta delante de la parte de atras del disco, y
          sin esto un clic sobre el disco que asoma caia en la ranura y no hacia nada
          (lo encontro la prueba: el cartel decia "CD slot" con el disco ahi).
        */
        onClick={
          enfocada || conDisco
            ? (e) => {
                e.stopPropagation()
                if (inspectId) load(inspectId)
                else if (asomando) sacarAsomado()
              }
            : undefined
        }
        onPointerOver={
          enfocada || conDisco
            ? (e) => {
                e.stopPropagation()
                if (!inspectId && asomando) {
                  setHover('Click to take it out')
                  marcarSenalado(discoAsomado.current ?? e.eventObject)
                  return
                }
                setHover(inspectId ? 'Drop it in' : loadedId ? 'There is a disc in' : 'CD slot')
                marcarSenalado(e.eventObject)
              }
            : undefined
        }
        onPointerOut={
          enfocada || conDisco
            ? () => {
                setHover(null)
                marcarSenalado(null)
              }
            : undefined
        }
      >
        <mesh position={[SLOT_X, SLOT_Y, FRENTE + 0.0012]} visible={false} userData={{ clicInvisible: true }}>
          <planeGeometry args={[0.131, 0.008]} />
        </mesh>
      </group>

      {/* el que salio, volando a su caja del apoyabrazos. Ver `DiscoDeVuelta` */}
      {vuelta && albumById(vuelta.id) && (
        <DiscoDeVuelta
          key={vuelta.n}
          album={albumById(vuelta.id)!}
          desde={vuelta.desde}
          onLlego={() => {
            setVuelta((v) => (v && v.n === vuelta.n ? null : v))
            if (useStore.getState().volviendo === vuelta.id) useStore.setState({ volviendo: null })
          }}
        />
      )}

      {/* el disco entrando o asomando, recortado por el frente. Ver `DiscoRanura` */}
      <DiscoRanura
        album={albumById(slot.id) ?? null}
        fuera={slot.fuera}
        onHover={setHover}
        grupo={discoAsomado}
        onAgarrar={sacarAsomado}
      />

      {/* perilla de volumen, en su eje */}
      <group
        position={pieza('radio_knob_vol').position}
        userData={{ prueba: 'perilla' }}
        onWheel={
          enfocada
            ? (e) => {
                // la rueda sobre la perilla es volumen, nunca zoom: gasta el gesto
                usarGesto()
                setVolume(volume - Math.sign(e.deltaY) * 0.06)
              }
            : undefined
        }
        onClick={
          enfocada
            ? (e) => {
                e.stopPropagation()
                togglePower()
              }
            : undefined
        }
        onPointerOver={
          enfocada
            ? (e) => {
                e.stopPropagation()
                setHover(power ? 'Turn it off\nscroll for volume' : 'Turn it on')
                marcarSenalado(e.eventObject)
              }
            : undefined
        }
        onPointerOut={
          enfocada
            ? () => {
                setHover(null)
                marcarSenalado(null)
              }
            : undefined
        }
      >
        <mesh geometry={pieza('radio_knob_vol').geometry}>
          <meshStandardMaterial color="#2a2a32" roughness={0.36} metalness={0.5} />
        </mesh>
        {/* la marca de la perilla, que es lo que gira con el volumen */}
        <group ref={knob} position={[0, 0, 0.0047]}>
          <mesh position={[0, 0.0078, 0]}>
            <boxGeometry args={[0.0018, 0.0060, 0.0006]} />
            <meshBasicMaterial color={power ? '#45a877' : '#222'} />
          </mesh>
        </group>
      </group>

      {/*
        LAS TECLAS. Fila de abajo: volumen de la musica, anterior, play y siguiente;
        el eject chico al lado de la ranura, como en los equipos de la epoca.

        LA LLUVIA NO ESTA ACA (punto G3): la radio es un objeto del auto, y un objeto
        del auto no manda sobre la lluvia que cae afuera. El ambiente se controla desde
        la barra de abajo de la pantalla, que es interfaz y no mundo.
      */}
      {(
        [
          ['vol_menos', 'Music volume down', () => setVolume(volume - 0.08), undefined, false],
          ['vol_mas', 'Music volume up', () => setVolume(volume + 0.08), undefined, false],
          ['prev', 'Previous track', prev, 'prev', false],
          ['play', playing ? 'Pause' : 'Play', togglePlay, 'play', playing],
          ['next', 'Next track', next, 'next', false],
          ['eject', 'Eject', eject, 'eject', false],
        ] as const
      ).map(([n, hint, onClick, prueba, active]) => (
        <Button
          key={n}
          pieza={pieza('radio_btn_' + n)}
          icono={pieza('radio_icono_' + n)}
          hint={hint}
          onClick={onClick}
          active={active}
          activo={enfocada}
          prueba={prueba}
          encendido={power}
        />
      ))}
    </group>
  )
}
