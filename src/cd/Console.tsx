import { useFrame } from '@react-three/fiber'
import { useMemo, useRef, useState } from 'react'
import * as THREE from 'three'
import { audio } from '../audio/AudioEngine'
import { albumsIn, type Album } from '../data/albums'
import { useConsoleParts } from '../scene/Interior'
import { useStore } from '../state/store'
import { marcarSenalado } from '../scene/HoverMask'
import { JewelCase } from './JewelCase'

/**
 * El compartimento de CDs de la consola central.
 *
 * Es donde vive la colección entera: diecinueve cajas paradas en fila, hundidas, con
 * el lomo hacia arriba. Esa orientación no es un capricho — el lomo de una caja de CD
 * es la cara de 10 x 125 mm, así que para leerlo desde arriba la caja tiene que estar
 * parada sobre su canto largo: 125 mm en horizontal y 142 mm en vertical, de los
 * cuales solo asoman 18. Es exactamente como quedaban los CDs en un auto de verdad:
 * veías la franja de los lomos y elegías leyendo.
 *
 * El hueco y la tapa salen de Blender (`blender/car_interior.py`), en la posición que
 * el cliente dejó marcada en su escena. La tapa tiene el origen sobre la bisagra, que
 * es lo único que permite abrirla con una sola rotación.
 */

/*
  Las mismas cotas que `CONSOLE` en blender/car_interior.py. Si se mueve una hay que
  mover la otra: el hueco y la tapa vienen del glb, pero los discos, el interruptor y
  la luz se dibujan acá y se ubican con estos números.
*/
const K = {
  cx: -0.022,
  top: 0.378,
  z0: 0.128,
  z1: 0.326,
}

/** cuánto asoma cada caja por encima de la boca del hueco */
const ASOMA = 0.018
const CASE_H = 0.142 // la caja parada: su ancho de 142 mm queda vertical
const PITCH = 0.0104

/**
 * Cuánto sube una caja al pasarle el cursor por encima. El documento pide entre 15 y
 * 20 mm: menos no se percibe, más y parece que salta.
 */
const HOVER_LIFT = 0.018

/**
 * El desorden de cada caja.
 *
 * Entraban las diecinueve perfectamente alineadas, y eso es lo que delataba que era
 * una fila generada y no una pila guardada. Una caja de CD tiene medio milimetro de
 * juego a cada lado, el fondo del hueco no es plano y nadie las acomoda con escuadra:
 * siempre hay una que quedo apoyada sobre la de al lado, otra un poco mas hundida,
 * otra girada un grado.
 *
 * Los desfases son FIJOS por disco, no aleatorios por cuadro: se derivan del id del
 * album, asi que la caja de "Agua Pesada" esta siempre torcida igual. Si cambiaran
 * cada vez que se abre la tapa, la pila se leeria viva y ahi si se notaria el truco.
 *
 * Los rangos salen del informe: 1 a 3 mm de altura, 1 a 2 de lado, entre medio grado
 * y dos de inclinacion.
 */
function desorden(id: string) {
  // tres numeros distintos y estables sacados del id
  let a = 0
  let b = 0
  let c = 0
  for (let i = 0; i < id.length; i++) {
    const n = id.charCodeAt(i)
    a = (a * 31 + n) % 1009
    b = (b * 17 + n * 7) % 1013
    c = (c * 13 + n * 11) % 1021
  }
  const u = (v: number, m: number) => (v / m) * 2 - 1 // -1 a 1
  return {
    alto: 0.001 + Math.abs(u(a, 1009)) * 0.002,
    lado: u(b, 1013) * 0.0015,
    gira: u(c, 1021) * 0.035, // hasta 2 grados
  }
}

/**
 * Cuánto abre la tapa, en radianes.
 *
 * 143 grados, no 90. Con la bisagra atrás, a 90 grados la tapa queda parada justo
 * entre el conductor y los discos: tapa media pantalla. Hay que pasarse de la
 * vertical para que se pliegue hacia atrás y se apoye sobre la consola trasera, que
 * es como queda un apoyabrazos de verdad cuando lo abrís.
 */
const ABIERTA = 2.5

export function Console() {
  const albums = albumsIn('console')
  const open = useStore((s) => s.consoleOpen)
  // con un disco en la mano no responde nada mas que la ranura (punto G7)
  const discoEnMano = useStore((s) => s.discoEnMano)
  const inspectId = useStore((s) => s.inspectId)

  const lid = useRef<THREE.Group>(null)
  const openRef = useRef(0)
  const { tapa, material } = useConsoleParts()

  useFrame((_, dt) => {
    if (!lid.current) return
    /*
      La tapa tiene peso. Se abre con un amortiguado que arranca decidido y frena
      sobre el final, como una tapa con bisagra de verdad; cerrar es más rápido que
      abrir, porque la gravedad ayuda. Una interpolación lineal se lee a animación
      de menú al instante.
    */
    const target = open ? 1 : 0
    const k = 1 - Math.pow(open ? 0.006 : 0.0015, dt)
    openRef.current += (target - openRef.current) * k
    lid.current.rotation.x = openRef.current * ABIERTA
  })

  return (
    <group>
      {/* la tapa, pivotando sobre su bisagra trasera */}
      <group position={[K.cx, K.top, K.z1 + 0.007]}>
        <group ref={lid}>
          <group position={[-K.cx, -K.top, -(K.z1 + 0.007)]}>
            <mesh
              geometry={tapa?.geometry}
              material={material}
              onClick={(e) => {
                e.stopPropagation()
                if (useStore.getState().discoEnMano) return
                const abierta = useStore.getState().consoleOpen
                useStore.getState().toggleConsole()
                // al cerrar suena el golpe; al abrir, el chasquido del pestillo
                if (abierta) audio.thud()
                else audio.clickPlastic(0.5)
              }}
              onPointerOver={(e) => {
                e.stopPropagation()
                if (useStore.getState().discoEnMano) return
                useStore.getState().setHover(open ? 'Close the armrest' : 'Open the armrest')
                // el contorno sigue el perimetro de ESTA tapa. Ver scene/HoverMask.tsx
                marcarSenalado(e.eventObject)
              }}
              onPointerOut={() => {
                useStore.getState().setHover(null)
                marcarSenalado(null)
              }}
            />
          </group>
        </group>
      </group>

      {/* la fila de discos: solo existe con la tapa abierta */}
      {/*
        La fila SIEMPRE esta montada, y lo que cambia es si se ve.

        Antes solo existia con la tapa abierta, y eso costaba caro de una forma que no
        se ve mirando: montar diecinueve cajas de CD son unos cuatrocientos objetos de
        three que React tiene que crear y enganchar al arbol, mas sus materiales.
        Medido, eso es un cuadro de trescientos milisegundos CADA VEZ que abris el
        apoyabrazos, incluso con las texturas ya cacheadas. Era lo ultimo que quedaba
        del tiron del bloque F.

        Montadas y apagadas no cuestan nada: three descarta un objeto invisible antes
        de llegar a dibujarlo, asi que no suma ni una llamada de dibujo. Lo que si
        hace es mover todo ese trabajo a la CARGA, que es donde el documento lo quiere
        y donde el loader lo tapa.
      */}
      <group visible={open && !discoEnMano}>
        {albums.map((a, i) => (
          <Slot
            key={a.id}
            album={a}
            z={K.z0 + 0.007 + i * PITCH}
            hidden={inspectId === a.id}
          />
        ))}
      </group>

      <ConsoleLight on={open} />
      <Interruptor visible={open} />
    </group>
  )
}

/** la fila aparece apenas la tapa empieza a abrirse, no de golpe al final */
function Slot({ album, z, hidden }: { album: Album; z: number; hidden: boolean }) {
  const g = useRef<THREE.Group>(null)
  const [over, setOver] = useState(false)
  const lift = useRef(0)
  const d = useMemo(() => desorden(album.id), [album.id])

  const inspect = useStore((s) => s.inspect)
  const setHover = useStore((s) => s.setHover)
  const abierta = useStore((s) => s.consoleOpen)

  /*
    ===========================================================================
    CON LA TAPA CERRADA, UN DISCO NO SE AGARRA: SE ABRE LA TAPA. Punto E1.
    ===========================================================================

    El sintoma era "a veces agarras un disco sin haber abierto el apoyabrazos", y la
    causa es una trampa de three que vale escribir: **una malla invisible SIGUE SIENDO
    CLICKEABLE**. `Raycaster` mira las capas del objeto y llama a su `raycast`, pero no
    mira `visible` en ningun momento. O sea que `visible={open}` apaga el dibujo y no
    apaga el clic.

    Y los discos ASOMAN por encima del borde del hueco —para eso esta `ASOMA`, para que
    se vean los lomos— asi que parte de su geometria queda por delante de la tapa
    cerrada y el rayo les pega a ellos primero.

    No alcanza con ignorar el clic: el documento pide que el primer clic SIEMPRE abra
    la tapa. Asi que con la tapa cerrada, un clic sobre un disco hace lo mismo que un
    clic sobre la tapa, y el cartel dice lo mismo. Desde afuera no hay dos objetos
    distintos: hay un apoyabrazos cerrado.
  */
  const abrirEnLugarDeAgarrar = () => {
    useStore.getState().toggleConsole()
    audio.clickPlastic(0.5)
  }

  useFrame((_, dt) => {
    if (!g.current) return
    // easing suave: sube decidido y se asienta, no rebota
    const k = 1 - Math.pow(0.004, dt)
    lift.current += ((over && !hidden && abierta ? 1 : 0) - lift.current) * k
    g.current.position.y = baseY() + d.alto + lift.current * HOVER_LIFT
    g.current.visible = !hidden
  })

  return (
    <group
      ref={g}
      position={[K.cx + d.lado, baseY() + d.alto, z]}
      /*
        Girada 90 grados sobre Z: el ancho de 142 mm de la caja pasa a ser su altura
        y el lomo, que vive en el canto, queda mirando al techo. Mas el desfase de
        esta caja en particular, que la saca de la fila perfecta.
      */
      rotation={[d.gira * 0.6, d.gira, Math.PI / 2 + d.gira * 0.4]}
      onPointerOver={(e) => {
        e.stopPropagation()
        if (!abierta) {
          setHover('Open the armrest')
          return
        }
        setOver(true)
        // Dos lineas: la de arriba es la ACCION y la de abajo que disco es. El documento
        // pide "Pick up a CD"; sin el nombre, la fila de lomos deja de servir para elegir.
        setHover(`Pick up a CD
${album.artist} — ${album.title}`)
        // el golpecito de la caja al despegarse de las vecinas
        audio.clickPlastic(0.35)
      }}
      onPointerOut={() => {
        setOver(false)
        setHover(null)
      }}
      onClick={(e) => {
        e.stopPropagation()
        if (!abierta) {
          abrirEnLugarDeAgarrar()
          return
        }
        audio.slide()
        inspect(album.id)
      }}
    >
      <JewelCase album={album} quality="low" />
    </group>
  )
}

function baseY() {
  return K.top + ASOMA - CASE_H / 2
}

/**
 * El interruptor de la luz del compartimento.
 *
 * Es un botoncito en el borde de adelante del hueco, del tamano de una una. Existe
 * porque la luz tiene que ser una decision y no un automatismo: con la luz apagada
 * los lomos se leen solo con lo que entra de la calle, que es como se veian de
 * verdad, y prenderla es un gesto que uno elige. Eso ademas le da a la escena algo
 * que hacer con las manos, que es de lo que se trata.
 *
 * Se ilumina a si mismo apenas cuando esta prendido, que es lo que hace cualquier
 * interruptor de auto para que lo encuentres a oscuras.
 */
function Interruptor({ visible }: { visible: boolean }) {
  const encendida = useStore((s) => s.luzConsola)
  const toggle = useStore((s) => s.toggleLuzConsola)
  const setHover = useStore((s) => s.setHover)
  if (!visible) return null
  /*
    Va en el borde de ACA, el que te queda cerca (z1), no en el del fondo. La primera
    version estaba en el borde lejano y quedaba tapada por la fila de cajas: el
    compartimento se mira desde arriba y hacia adelante, asi que todo lo que este
    detras de los discos no existe.
  */
  return (
    <group position={[K.cx - 0.112, K.top + 0.006, K.z1 - 0.03]} rotation={[-0.2, 0, 0]}>
      {/* el embellecedor, para que se lea como un interruptor y no como una mancha */}
      <mesh>
        <boxGeometry args={[0.034, 0.006, 0.02]} />
        <meshStandardMaterial color="#09090b" roughness={0.6} metalness={0.2} />
      </mesh>
      <mesh
        position={[0, 0.0042, 0]}
        onClick={(e) => {
          e.stopPropagation()
          audio.clickPlastic(0.7)
          toggle()
        }}
        onPointerOver={(e) => {
          e.stopPropagation()
          setHover(encendida ? 'Turn the light off' : 'Turn the light on')
        }}
        onPointerOut={() => setHover(null)}
      >
        <boxGeometry args={[0.022, 0.004, 0.012]} />
        <meshStandardMaterial
          color={encendida ? '#3a2514' : '#141418'}
          emissive={encendida ? '#ffb04c' : '#ff7a1c'}
          // apagado tambien tiene un rescoldo: un interruptor de auto se ilumina
          // apenas para que lo encuentres a oscuras
          emissiveIntensity={encendida ? 1.6 : 0.26}
          roughness={0.45}
        />
      </mesh>
    </group>
  )
}

/**
 * La lucecita de adentro del compartimento.
 *
 * Como la de la guantera: cálida, chiquita y de alcance corto. No está para iluminar
 * la cabina sino para que se puedan leer los lomos, que es lo único que hay que ver
 * ahí abajo.
 */
function ConsoleLight({ on }: { on: boolean }) {
  const light = useRef<THREE.PointLight>(null)
  const calle = useRef<THREE.PointLight>(null)
  const encendida = useStore((s) => s.luzConsola)
  useFrame((_, dt) => {
    // una lamparita de 12 V no es un LED: tarda un instante en llegar
    const k = 1 - Math.pow(0.004, dt)
    if (light.current) {
      const quiero = on && encendida ? 0.1 : 0
      light.current.intensity += (quiero - light.current.intensity) * k
    }
    if (calle.current) {
      calle.current.intensity += ((on ? 0.03 : 0) - calle.current.intensity) * k
    }
  })
  return (
    <group>
      {/* la lamparita del compartimento, la que prende el interruptor */}
      <pointLight
        ref={light}
        position={[K.cx, K.top + 0.05, (K.z0 + K.z1) / 2]}
        color="#ffd2a0"
        intensity={0}
        distance={0.42}
        decay={2}
      />
      {/*
        Lo que entra de la calle, que esta siempre.

        Con la lamparita apagada el hueco quedaba en negro absoluto y eso no es lo
        que pasa de verdad: con la tapa abierta, el apoyabrazos recibe lo que se cuela
        por el parabrisas. Es poquisimo —se ven los cantos de las cajas y el color de
        algun lomo, no alcanza para leer un titulo—, y esa es justamente la diferencia
        que hace que valga la pena prender la luz.
      */}
      <pointLight
        ref={calle}
        position={[K.cx - 0.06, K.top + 0.22, (K.z0 + K.z1) / 2 - 0.2]}
        color="#b9cde8"
        intensity={0}
        distance={0.8}
        decay={2}
      />
    </group>
  )
}
