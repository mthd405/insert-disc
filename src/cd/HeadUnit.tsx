import { RoundedBox } from '@react-three/drei'
import { useFrame } from '@react-three/fiber'
import { useEffect, useMemo, useRef, useState } from 'react'
import * as THREE from 'three'
import { albumById, type Album } from '../data/albums'
import { useStore } from '../state/store'
import { marcarSenalado } from '../scene/HoverMask'
import { RadioModelada, useRadioDisponible } from './RadioModelo'
import { Disco } from './Disco'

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
const UNIT_Z = -0.4316 + 0.002 - 0.0143
const W = 0.206
const H = 0.058

/*
  Todo lo que va ADENTRO del frente (display, botones, ranura, perilla) está escrito
  en medidas pensadas para un frente de 17,8 cm. Al agrandarlo a 20,6 para que tape el
  hueco del modelo, esas piezas quedaban todas corridas hacia el centro y con el
  frente sobrándoles por los costados.

  Se escala el grupo entero en X e Y, y en Z no: el relieve de los botones y la
  profundidad de la ranura miden lo que miden, no cambian porque el frente sea más
  ancho. Escalar X e Y por igual además mantiene redondas la perilla y las teclas.
*/
const K = W / 0.178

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

function Button({
  position,
  size = [0.014, 0.009],
  label,
  onClick,
  hint,
  active,
  activo = true,
  prueba,
}: {
  position: [number, number, number]
  size?: [number, number]
  label?: string
  onClick: () => void
  hint: string
  /** el boton esta en estado "encendido" (play sonando) */
  active?: boolean
  /** el boton RESPONDE. Falso mientras no estes mirando el equipo */
  activo?: boolean
  /** nombre del boton para la prueba del flujo. Ver prueba/flujo.ts */
  prueba?: string
}) {
  const [hovered, setHovered] = useState(false)
  const setHover = useStore((s) => s.setHover)

  return (
    <group position={position} userData={prueba ? { prueba: 'boton', pruebaId: prueba } : undefined}>
      {/*
        SIN MANEJADORES NO ES UN BLANCO.

        Mientras el equipo no esta enfocado, el boton se dibuja igual pero se queda sin
        `onClick` ni `onPointerOver`, y entonces para el sistema de eventos deja de
        existir: el rayo lo atraviesa y pega en la zona grande que esta por delante,
        que es la que te acerca. No alcanzaba con ignorar el clic adentro del
        manejador, porque un manejador que no hace nada igual CORTA el rayo, y el clic
        se perdia en vez de traerte.
      */}
      <RoundedBox
        args={[size[0], size[1], 0.005]}
        radius={0.0015}
        smoothness={2}
        onClick={
          activo
            ? (e) => {
                e.stopPropagation()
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
                // el contorno sigue el perimetro del boton. Ver scene/HoverMask.tsx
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
          color={hovered ? '#34343e' : '#1a1a20'}
          roughness={0.52}
          metalness={0.1}
          emissive={active ? '#2a6a48' : '#000000'}
          emissiveIntensity={active ? 0.25 : 0}
        />
      </RoundedBox>
      {label && (
        <mesh position={[0, 0, 0.0028]}>
          <planeGeometry args={[size[0] * 0.6, size[1] * 0.45]} />
          <meshBasicMaterial color={hovered ? '#6fbe92' : '#35493e'} transparent opacity={0.8} />
        </mesh>
      )}
    </group>
  )
}

/**
 * La boca de la ranura, EN COORDENADAS DE MUNDO.
 *
 * Se exporta desde acá y no se escribe a mano del otro lado porque es un punto que
 * depende de dónde esté el equipo: la ranura está a (-0.028, -0.015) del centro del
 * frente. Teniéndola escrita en dos lados, mover el equipo dejaba el blanco del
 * arrastre donde estaba antes, y el disco no entraba en ningún lado.
 */
export const RANURA = new THREE.Vector3(
  UNIT_X - 0.028 * K,
  UNIT_Y - 0.015 * K,
  UNIT_Z + 0.0146,
)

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
/*
  Cuanto asoma el disco al expulsar, en la misma escala que `fuera` (0 adentro, 1
  afuera del todo). Da 38 mm de disco afuera, que es lo que saca un equipo de verdad:
  lo suficiente para agarrarlo con dos dedos y no tanto como para que el disco se
  coma la botonera del frente. La primera version sacaba la mitad del disco —60 mm—
  y tapaba el equipo entero.
*/
const EXPULSADO = 0.356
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
const AGARRADO = 0.44
const SALIDA_MANO = 170
const SALIDA = 520
const PLANO_FRENTE = new THREE.Plane(new THREE.Vector3(0, 0, 1), -(UNIT_Z + Z_RANURA))
const PLANOS = [PLANO_FRENTE]

function DiscoRanura({
  album,
  fuera,
  onAgarrar,
  onHover,
}: {
  album: Album | null
  fuera: number
  onAgarrar: () => void
  onHover: (h: string | null) => void
}) {
  const g = useRef<THREE.Group>(null)
  const t = useRef(0)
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
    }
    // el mismo suavizado del resto de la escena: llega decidido y se asienta
    t.current += (fuera - t.current) * (1 - Math.pow(0.004, dt))
    if (g.current) {
      // de 7 cm adentro a 6,5 cm afuera, medido desde la boca de la ranura
      g.current.position.z = Z_RANURA - 0.07 + t.current * 0.135
      g.current.visible = t.current > 0.002
    }
  })
  if (!album) return null
  return (
    /*
      Acostado (un cuarto de vuelta sobre X) y sin el estiramiento del grupo: el equipo
      va con `scale={[K, K, 1]}` y el disco tiene que medir lo que mide.
    */
    <group
      ref={g}
      position={[-0.028, -0.015 + 0.0008, Z_RANURA]}
      rotation={[Math.PI / 2, 0, 0]}
      scale={[1 / K, 1, 1]}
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
              onHover('Take the disc')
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
  useFrame(() => {
    if (knob.current) knob.current.rotation.z = -volume * Math.PI * 1.4 + Math.PI * 0.7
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

  useEffect(() => {
    const antes = previo.current
    previo.current = enRanura

    // no cambio el disco: solo cambio si esta adentro o asomando
    if (enRanura === antes) {
      setSlot({ id: enRanura, fuera: enRanura ? (loadedId ? 0 : EXPULSADO) : 0 })
      return
    }

    // se lo llevaron: sale un poco mas y la ranura queda vacia
    if (!enRanura) {
      setSlot({ id: antes, fuera: AGARRADO })
      const t = setTimeout(() => setSlot({ id: null, fuera: 0 }), SALIDA_MANO)
      return () => clearTimeout(t)
    }

    // entra uno y no habia ninguno: arranca asomando y se mete
    if (!antes) {
      setSlot({ id: enRanura, fuera: 1 })
      const t = setTimeout(() => setSlot({ id: enRanura, fuera: 0 }), 60)
      return () => clearTimeout(t)
    }

    // cambio en caliente: primero sale el que estaba, despues entra el nuevo
    setSlot({ id: antes, fuera: AGARRADO })
    const t1 = setTimeout(() => setSlot({ id: enRanura, fuera: 1 }), SALIDA)
    const t2 = setTimeout(() => setSlot({ id: enRanura, fuera: 0 }), SALIDA + 60)
    return () => {
      clearTimeout(t1)
      clearTimeout(t2)
    }
  }, [enRanura, loadedId])

  /*
    EL ENCHUFE PARA LA RADIO MODELADA (punto D3 de docs/05-correcciones.md).

    Mientras `public/models/radio.glb` no exista, esto devuelve false y abajo se
    dibuja la radio procedural de siempre, sin que nadie se entere. Cuando el archivo
    aparezca, se monta sola y la procedural deja de dibujarse: no hay que tocar nada
    mas. El contrato de nombres de pieza y de materiales esta escrito en
    `src/cd/RadioModelo.tsx` y en el texto LEEME de `blender/radio_base.blend`.

    Mientras la sonda no contesto devuelve null, y ahi no se dibuja NINGUNA de las
    dos: si se dibujara la procedural y un instante despues se la cambiara por la
    modelada, habria un parpadeo en cada carga. Son unos milisegundos sobre una
    escena que tarda segundos en armarse.
  */
  const hayModelo = useRadioDisponible()
  if (hayModelo === null) return null

  if (hayModelo) {
    return (
      <group position={[UNIT_X, UNIT_Y, UNIT_Z]}>
        {/* la misma zona que la radio dibujada a mano: primero mirarla */}
        {!enfocada && !conDisco && (
          <mesh
            position={[0, 0, 0.02]}
            visible={false}
            // invisible A PROPOSITO: ver el filtro de eventos en App.tsx
            userData={{ clicInvisible: true }}
            onClick={(e) => {
              e.stopPropagation()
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
        <RadioModelada
          lcd={lcd}
          encendido={power}
          sonando={playing}
          volumen={volume}
          onPower={togglePower}
          onPlay={togglePlay}
          onNext={next}
          onPrev={prev}
          onEject={eject}
          onVolumen={setVolume}
          onHover={setHover}
          activo={enfocada}
        />
      </group>
    )
  }

  return (
    <group position={[UNIT_X, UNIT_Y, UNIT_Z]} scale={[K, K, 1]}>
      {/* carcasa */}
      <RoundedBox args={[W / K, H / K, 0.016]} radius={0.003} smoothness={3} position={[0, 0, 0.004]}>
        <meshStandardMaterial color="#0c0c10" roughness={0.45} metalness={0.3} />
      </RoundedBox>

      {/* el bisel plateado del frente, muy de equipo aftermarket */}
      <RoundedBox
        args={[W / K - 0.004, H / K - 0.004, 0.003]}
        radius={0.002}
        smoothness={3}
        position={[0, 0, 0.0128]}
      >
        {/*
          El bisel sube de 0.34 a 0.26 de rugosidad y aclara un poco. Es lo unico del
          equipo que puede DEVOLVER la calle: con el acabado de antes se comia el
          reflejo y el frente entero quedaba del mismo negro que el tablero, o sea sin
          contorno. Un bisel plateado de equipo aftermarket es justamente la pieza que
          se ve primero cuando entra una luz por el parabrisas.
        */}
        <meshStandardMaterial color="#3a3a42" roughness={0.26} metalness={0.8} />
      </RoundedBox>

      {/* display */}
      <mesh position={[-0.028, 0.009, 0.0146]}>
        <planeGeometry args={[0.1, 0.021]} />
        {/*
          El display va con toneMapped activo y opacidad baja. Con toneMapped={false}
          el LCD se saltea el ACES y queda en verde puro saturado, que a 30 cm del
          tablero mancha media consola. Un LCD de equipo viejo es tenue: se lee porque
          todo lo demas esta oscuro, no porque brille.
        */}
        <meshBasicMaterial map={lcd} transparent opacity={0.34} />
      </mesh>
      {/*
        El vidrio del display, con RESCOLDO.

        Esto es la otra mitad de "no veo el estereo". Sacarlo de adentro del tablero lo
        pone donde corresponde, pero con el equipo apagado seguia siendo una caja negra
        sobre un tablero negro: el display no dibuja nada, el frente es plastico oscuro
        y lo unico que se ve son cuatro leds de dos milimetros.

        Un equipo de auto de verdad nunca esta del todo apagado a oscuras: el vidrio del
        display tiene un verde tenue aunque no tenga la llave puesta. Es el mismo
        criterio que ya usa el interruptor del compartimento —"apagado tambien tiene un
        rescoldo: un interruptor de auto se ilumina apenas para que lo encuentres a
        oscuras"— y aca hace el mismo trabajo: decir DONDE ESTA la radio antes de que
        la prendas.

        Encendido sube, pero poco: el display tiene que leerse porque todo lo demas
        esta oscuro, no porque brille.
      */}
      <mesh position={[-0.028, 0.009, 0.0152]}>
        <planeGeometry args={[0.104, 0.024]} />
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
        LA ZONA. El blanco unico de cuando no estas mirando el equipo.

        Es un plano invisible delante de todo el frente —z 0.020, por delante incluso
        de la cara de la perilla, que termina en 0.0185— que se monta solo mientras el
        equipo no esta enfocado. Invisible pero clickeable: en three un objeto con
        `visible={false}` sigue recibiendo rayos, porque el raycaster mira las capas y
        no la visibilidad. Eso en otras rondas fue un problema; aca es justo lo que se
        necesita.
      */}
      {!enfocada && !conDisco && (
        <mesh
          position={[0, 0, 0.02]}
          visible={false}
          // invisible A PROPOSITO: ver el filtro de eventos en App.tsx
          userData={{ clicInvisible: true }}
          onClick={(e) => {
            e.stopPropagation()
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
          <planeGeometry args={[W / K + 0.006, H / K + 0.006]} />
        </mesh>
      )}

      {/* ranura del CD */}
      <group
        // blanco de la prueba del flujo. Ver prueba/flujo.ts
        userData={{ prueba: 'ranura' }}
        onClick={
          enfocada || conDisco
            ? (e) => {
                e.stopPropagation()
                if (inspectId) load(inspectId)
              }
            : undefined
        }
        onPointerOver={
          enfocada || conDisco
            ? (e) => {
                e.stopPropagation()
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
        <mesh position={[-0.028, -0.015, 0.0146]}>
          <planeGeometry args={[0.112, 0.004]} />
          <meshStandardMaterial color="#030304" roughness={1} />
        </mesh>
        {/* el fieltro de la ranura */}
        <mesh position={[-0.028, -0.015, 0.0143]}>
          <planeGeometry args={[0.112, 0.0055]} />
          <meshStandardMaterial color="#17171a" roughness={1} />
        </mesh>
      </group>

      {/* el disco entrando o asomando, recortado por el frente. Ver `DiscoRanura` */}
      <DiscoRanura
        album={albumById(slot.id) ?? null}
        fuera={slot.fuera}
        onHover={setHover}
        onAgarrar={() => {
          // vuelve a su caja: eso es todo lo que hay que decir, el resto sale de ahi
          setHover(null)
          marcarSenalado(null)
          sacarDeRanura()
        }}
      />

      {/* perilla de volumen */}
      <group
        position={[0.062, 0.006, 0.014]}
        // blanco de la prueba del flujo. Ver prueba/flujo.ts
        userData={{ prueba: 'perilla' }}
        onWheel={
          enfocada
            ? (e) => {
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
        <mesh rotation={[Math.PI / 2, 0, 0]}>
          <cylinderGeometry args={[0.012, 0.0125, 0.009, 24]} />
          <meshStandardMaterial color="#17171d" roughness={0.38} metalness={0.45} />
        </mesh>
        <group ref={knob} position={[0, 0, 0.005]}>
          <mesh position={[0, 0.008, 0]}>
            <boxGeometry args={[0.0018, 0.007, 0.001]} />
            <meshBasicMaterial color={power ? '#45a877' : '#222'} />
          </mesh>
        </group>
      </group>

      {/* botones de transporte */}
      <Button
        position={[0.0255, -0.0145, 0.0146]}
        label="prev"
        prueba="prev"
        hint="Previous track"
        onClick={prev}
        activo={enfocada}
      />
      <Button
        position={[0.0445, -0.0145, 0.0146]}
        label="play"
        prueba="play"
        hint={playing ? 'Pause' : 'Play'}
        onClick={togglePlay}
        active={playing}
        activo={enfocada}
      />
      <Button
        position={[0.0635, -0.0145, 0.0146]}
        label="next"
        prueba="next"
        hint="Next track"
        onClick={next}
        activo={enfocada}
      />
      <Button
        position={[0.0445, 0.019, 0.0146]}
        size={[0.012, 0.007]}
        hint="Eject"
        onClick={eject}
        activo={enfocada}
        prueba="eject"
      />

      {/*
        La fila de abajo. Donde en un equipo de verdad van los presets de radio, acá
        van los cuatro controles que pide el punto H3: el volumen de la música y el
        de la lluvia, cada uno con su menos y su más.

        LA LLUVIA YA NO ESTA ACA (punto G3). Tenia sus dos botones al lado de los de
        la musica, y era la decision equivocada por una razon de categoria: la radio
        es un objeto del auto, y un objeto del auto no manda sobre la lluvia que cae
        afuera. Mientras los cuatro botones estaban juntos, el equipo parecia controlar
        el clima.

        El ambiente se controla desde la barra de abajo de la pantalla, que es
        interfaz y no mundo. La radio se queda con lo suyo: el volumen de la musica.
      */}
      {([
        ['vol -', 'Music volume down', () => setVolume(volume - 0.08)],
        ['vol +', 'Music volume up', () => setVolume(volume + 0.08)],
      ] as const).map(([label, hint, onClick], i) => (
        <Button
          key={label}
          position={[-0.072 + i * 0.019, -0.0215, 0.0146]}
          size={[0.015, 0.0065]}
          label={label}
          hint={hint}
          onClick={onClick}
          activo={enfocada}
        />
      ))}
    </group>
  )
}
