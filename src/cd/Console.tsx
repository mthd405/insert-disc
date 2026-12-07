import { useFrame, useThree } from '@react-three/fiber'
import { forwardRef, useMemo, useRef, useState } from 'react'
import * as THREE from 'three'
import { audio } from '../audio/AudioEngine'
import { albumsIn, type Album } from '../data/albums'
import { useConsoleParts } from '../scene/Interior'
import { useStore } from '../state/store'
import { latir, marcarSenalado } from '../scene/HoverMask'
import {
  aprendido,
  contarDesdeAhora,
  pista,
  reiniciarPistas,
  segundosQuieto,
  senalPistas,
} from '../ui/pistas'
import { JewelCase } from './JewelCase'
import { gestoUsado, sentidoZoom, usarGesto } from '../ui/rueda'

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

/*
  ESPERA_TAPA: cuanto tarda la tapa en levantarse cuando el mismo clic tambien te
  inclina sobre el apoyabrazos. La camara llega con un resorte critico de 0,45 s
  (SUAVIZADO en DriverCamera); a las cuatro decimas ya recorrio casi todo el camino,
  asi que la tapa arranca cuando el apoyabrazos ya esta en cuadro y cerrado. Es lo que
  hace que un solo clic no se sienta como "abrirla de una".

  Variable de modulo y no estado: la escriben la tapa y las cajas que asoman por
  encima del borde, y la lee el cuadro de la tapa. Nadie tiene que redibujarse.
*/
const ESPERA_TAPA = 0.4
let esperaTapa = 0

/*
  La tapa, a mano para las cajas que asoman por encima del borde: con el apoyabrazos
  cerrado, señalar una caja es señalar la tapa, y el contorno tiene que ser el de la
  tapa. Antes el cartel decia "Open the armrest" y no se marcaba nada.
*/
let tapaMesh: THREE.Object3D | null = null

/*
  Cuanto esta abierta la tapa DE VERDAD, de 0 a 1, cuadro a cuadro. La fila se ve y
  se puede agarrar segun esto y no segun el estado: con ESPERA_TAPA el estado dice
  "abierta" 0,4 s antes de que la tapa se mueva, y en ese rato las cajas asomaban
  atravesando la tapa cerrada y ya recibian clics (ronda 19).
*/
let aperturaTapa = 0

/** el raycast de una caja que no se puede golpear (tapa cerrada), y el original */
const SIN_RAYO = () => {}
const raycastOriginal = new WeakMap<THREE.Mesh, THREE.Mesh['raycast']>()

export function Console() {
  const albums = albumsIn('console')
  const open = useStore((s) => s.consoleOpen)
  // con un disco en la mano no responde nada mas que la ranura (punto G7)
  const discoEnMano = useStore((s) => s.discoEnMano)
  const inspectId = useStore((s) => s.inspectId)

  const lid = useRef<THREE.Group>(null)
  const fila = useRef<THREE.Group>(null)
  const openRef = useRef(0)
  const vel = useRef(0)
  const { tapa, material } = useConsoleParts()

  useFrame((_, dt) => {
    if (!lid.current) return
    /*
      ===========================================================================
      LA TAPA ES UN RESORTE CON FRENO, NO UNA INTERPOLACION
      ===========================================================================

      Antes era un acercamiento exponencial al objetivo: `x += (destino - x) * k`. Eso
      se lee mal y vale decir por que, porque es el error mas comun en animacion de
      interfaz. Un exponencial tiene su velocidad MAXIMA en el primer cuadro y de ahi
      solo frena, asintotico, sin llegar nunca. O sea: arranca de golpe —como si la
      tapa ya viniera lanzada— y despues se arrastra. Ninguna de las dos mitades es lo
      que hace una tapa.

      Una tapa con bisagra hace lo contrario en la primera mitad: parte de cero, la
      mano la ACELERA, y recien despues decide como termina. Eso es un resorte con
      amortiguacion, que son dos lineas de integracion y tiene la forma correcta
      gratis.

      Y las dos direcciones no son iguales, porque no lo son en el mundo:

      ABRIR va subamortiguado (zeta 0.62). La tapa sube, pasa un poco de largo y se
      asienta contra su tope. Ese pasarse apenas y volver es lo que hace que se lea
      como una pieza con masa y no como un valor animandose.

      CERRAR NO ES UN RESORTE: ES UNA CAIDA. Y esto lo corrigio la medicion, porque
      primero lo escribi como un resorte sobreamortiguado y al muestrear el angulo salio
      2,50 - 1,49 - 0,64 - 0,42 - 0,21 - 0,11, o sea FRENANDO sobre el final. Un resorte
      sobreamortiguado se arrastra hacia su destino exactamente igual que el exponencial
      que acabo de sacar: cambia la formula y no cambia el defecto.

      Una tapa que se cierra hace lo contrario: la gravedad la acelera todo el camino y
      se detiene de golpe contra el marco. Asi que la bajada va con aceleracion
      constante, sin resorte y sin freno, y el tope hace el resto. El golpe ya lo pone
      el audio; lo que faltaba era que la imagen llegara acelerando.

      Los dos extremos son TOPES de verdad: al llegar se recorta el valor y se mata la
      velocidad. Sin eso, el subamortiguado abriria mas que abierto, la tapa
      atravesaria su propia bisagra, y la caida seguiria de largo.
    */
    /*
      Los numeros salen de simular esta misma integracion fuera del navegador, porque
      aca el panel estrangula el loop de render a un cuadro por segundo y cualquier
      medicion de tiempo desde adentro mide la politica de ahorro del navegador. Como
      la animacion es una integracion pura, simularla da la curva exacta.

      Barrido de rigidez y amortiguacion, mirando cuanto tarda en llegar y a que
      velocidad LLEGA (que es lo que decide si se apoya o si golpea):

          rigidez  zeta   llega     velocidad al llegar
             150   0.62   216 ms          0.0255     golpea, y abre demasiado rapido
              85   0.70   350 ms          0.0054     <- esta
              85   0.90   650 ms          0.0009     se arrastra sobre el final
              60   1.00  1033 ms          0.0004     asintotico, el defecto de antes
    */
    const destino = 1
    const rigidez = 85
    const zeta = 0.7
    const amortiguacion = 2 * zeta * Math.sqrt(rigidez)
    /*
      La caida, en unidades de "tapa abierta" por segundo al cuadrado. 14 es lo que
      hace que el recorrido entero dure algo menos de cuatro decimas, que es lo que
      tarda una tapa de apoyabrazos en caer de verdad.
    */
    const GRAVEDAD = 14

    /*
      El paso se parte en trozos de 1/120 s como maximo. Un resorte integrado con el
      paso de un cuadro largo —una pestana que vuelve del fondo, una maquina que se
      traba— se vuelve inestable y la tapa sale disparada. Partirlo cuesta nada y
      elimina la clase entera de problema.
    */
    // ver ESPERA_TAPA: la tapa se queda cerrada hasta que la camara llega
    if (!open) esperaTapa = 0
    else if (esperaTapa > 0) esperaTapa = Math.max(0, esperaTapa - dt)
    const subiendo = open && esperaTapa === 0

    let resto = Math.min(dt, 0.1)
    while (resto > 0) {
      const h = Math.min(resto, 1 / 120)
      const a = subiendo
        ? rigidez * (destino - openRef.current) - amortiguacion * vel.current
        : -GRAVEDAD
      vel.current += a * h
      openRef.current += vel.current * h
      resto -= h
    }

    // los topes, que son el marco y la bisagra
    if (openRef.current > 1) {
      openRef.current = 1
      if (vel.current > 0) vel.current = 0
    } else if (openRef.current < 0) {
      openRef.current = 0
      /*
        Contra el marco rebota apenas (doc 08, D1). Una tapa acolchada no queda clavada
        en el primer contacto: sube un par de milimetros y vuelve a caer. Restitucion
        0.12 y solo si llego con velocidad; el segundo golpe ya no rebota.
      */
      if (vel.current < -1.5) vel.current = -vel.current * 0.12
      else if (vel.current < 0) vel.current = 0
    }

    lid.current.rotation.x = openRef.current * ABIERTA
    aperturaTapa = openRef.current
    if (fila.current) fila.current.visible = openRef.current > 0.04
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
              ref={(m) => {
                tapaMesh = m
              }}
              // blanco de la prueba del flujo. Ver prueba/flujo.ts
              userData={{ prueba: 'tapa' }}
              /*
                UN CLIC: TE INCLINAS Y SE ABRE. Ver `Foco` en state/store.ts.

                Hubo una ronda con dos clics —el primero te inclinaba, el segundo
                levantaba la tapa— porque abrirla de una "es como un poco raro": la
                camara bajaba y lo primero que veias era el apoyabrazos ya abierto.
                Santi eligio despues volver a un clic (ronda 19), que es lo que pide
                el documento 07 (1.3.1). Lo raro se arregla en el tiempo y no en la
                cantidad de clics: la tapa espera a que la camara llegue antes de
                levantarse (ver ESPERA_TAPA), asi que igual la ves cerrada de cerca
                un instante y despues se abre.
              */
              onClick={(e) => {
                e.stopPropagation()
                if (useStore.getState().discoEnMano) return
                if (useStore.getState().foco !== 'console') {
                  useStore.getState().mirar('console')
                  // ya abierta y lejos: solo te acerca, no cierra lo que no ves
                  if (useStore.getState().consoleOpen) return
                  esperaTapa = ESPERA_TAPA
                }
                const abierta = useStore.getState().consoleOpen
                useStore.getState().toggleConsole()
                // al cerrar suena el golpe; al abrir, el chasquido del pestillo
                if (abierta) audio.thud()
                else audio.clickPlastic(0.5)
              }}
              /*
                La rueda hacia arriba sobre la tapa es el zoom in: te inclina y la abre,
                lo mismo que el clic. Ya abierta y de cerca no hace nada (cerrar es la
                rueda hacia abajo, en ui/Hud.tsx). Ver ui/rueda.ts.
              */
              onWheel={(e) => {
                if (sentidoZoom(e.nativeEvent) !== 1 || gestoUsado()) return
                const s = useStore.getState()
                if (s.discoEnMano || (s.foco === 'console' && s.consoleOpen)) return
                usarGesto()
                if (s.foco !== 'console') {
                  s.mirar('console')
                  if (useStore.getState().consoleOpen) return
                  esperaTapa = ESPERA_TAPA
                }
                useStore.getState().toggleConsole()
                audio.clickPlastic(0.5)
              }}
              onPointerOver={(e) => {
                e.stopPropagation()
                if (useStore.getState().discoEnMano) return
                useStore
                  .getState()
                  .setHover(
                    open && useStore.getState().foco === 'console'
                      ? 'Close the armrest'
                      : open
                        ? 'Lean over the armrest'
                        : 'Open the armrest',
                  )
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
      {/* visible segun cuanto se abrio la tapa de verdad: ver `aperturaTapa` */}
      <group ref={fila} visible={false}>
        {albums.map((a, i) => (
          <Slot
            key={a.id}
            album={a}
            z={K.z0 + 0.007 + i * PITCH}
            /*
              Con el disco en la mano, la caja VACIA vuelve a su lugar en la fila (doc
              08, B3): el disco te acompaña a la radio y la caja se queda en la
              consola, abierta de un lado, esperando. Antes desaparecia.
            */
            hidden={inspectId === a.id && !discoEnMano}
            vacia={inspectId === a.id && discoEnMano}
          />
        ))}
      </group>

      <ConsoleLight on={open} />
      <Interruptor />
      <PistaDelApoyabrazos />
    </group>
  )
}

/** la fila aparece apenas la tapa empieza a abrirse, no de golpe al final */
function Slot({
  album,
  z,
  hidden,
  vacia,
}: {
  album: Album
  z: number
  hidden: boolean
  vacia: boolean
}) {
  const g = useRef<THREE.Group>(null)
  const [over, setOver] = useState(false)
  const lift = useRef(0)
  const d = useMemo(() => desorden(album.id), [album.id])

  const inspect = useStore((s) => s.inspect)
  const setHover = useStore((s) => s.setHover)
  const abierta = useStore((s) => s.consoleOpen)
  const enRanura = useStore((s) => s.enRanura)
  // su disco vuela de vuelta desde la radio: la caja lo muestra cuando llega
  const volviendo = useStore((s) => s.volviendo === album.id)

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
    // hace exactamente lo mismo que la tapa: te inclina y la abre, en un clic
    if (useStore.getState().foco !== 'console') {
      useStore.getState().mirar('console')
      esperaTapa = ESPERA_TAPA
    }
    useStore.getState().toggleConsole()
    audio.clickPlastic(0.5)
  }

  /*
    RONDA 19: CON LA TAPA CERRADA, LAS CAJAS NO RECIBEN EL RAYO.

    Lo de arriba resolvia el clic —un clic en una caja oculta abria la tapa— pero
    dejaba ZONAS FANTASMA: las cajas estan ocultas y asoman por encima del borde, asi
    que habia lugares donde no se veia ninguna caja y el cartel decia igual "Open the
    armrest", porque el rayo le pegaba a una caja invisible. Ahora, mientras la tapa
    esta cerrada (o la caja esta en tu mano), sus mallas no se pueden golpear: el rayo
    sigue de largo y le pega a la tapa, que es lo que se ve.
  */
  const golpeableAntes = useRef<boolean | null>(null)
  const aplicarGolpeable = (golpeable: boolean) => {
    if (golpeableAntes.current === golpeable) return
    golpeableAntes.current = golpeable
    g.current?.traverse((o) => {
      const m = o as THREE.Mesh
      if (!m.isMesh) return
      if (golpeable) {
        const orig = raycastOriginal.get(m)
        if (orig) m.raycast = orig
      } else if (m.raycast !== SIN_RAYO) {
        // en un WeakMap y no en userData: R3F reemplaza userData al reaplicar props
        raycastOriginal.set(m, m.raycast)
        m.raycast = SIN_RAYO
      }
    })
  }

  useFrame((_, dt) => {
    if (!g.current) return
    // easing suave: sube decidido y se asienta, no rebota
    const k = 1 - Math.pow(0.004, dt)
    lift.current += ((over && !hidden && abierta ? 1 : 0) - lift.current) * k
    g.current.position.y = baseY() + d.alto + lift.current * HOVER_LIFT
    g.current.visible = !hidden
    // se puede agarrar cuando la tapa ya dejo libre la fila, no antes
    // con un disco en la mano la fila no responde: solo la ranura (punto G7)
    aplicarGolpeable(abierta && !hidden && !useStore.getState().discoEnMano && aperturaTapa > 0.6)
  })

  return (
    <group
      ref={g}
      position={[K.cx + d.lado, baseY() + d.alto, z]}
      // blanco de la prueba del flujo, uno por disco. Ver prueba/flujo.ts
      userData={{ prueba: 'disco', pruebaId: album.id }}
      /*
        Girada 90 grados sobre Z: el ancho de 142 mm de la caja pasa a ser su altura
        y el lomo, que vive en el canto, queda mirando al techo. Mas el desfase de
        esta caja en particular, que la saca de la fila perfecta.

        Lo que la inclina HACIA LAS VECINAS (los dos primeros giros) es casi nada, y no
        por descuido (pedido de Santi: "salen como chocandose"). Las cajas miden 10 mm
        y van cada 10,4: entre una y otra hay 0,4 mm. Con dos grados de inclinacion, el
        borde de una caja de 142 mm se corre 2 a 4 mm y se mete en la de al lado; medido,
        16 de los 18 pares se cruzaban. Con estos topes cada caja se corre como mucho
        0,16 mm y ningun par se toca. El desorden lo siguen dando la altura, el corrimiento
        de lado y el giro sobre su propio plano (el tercero), que no las acerca.
      */
      rotation={[d.gira * 0.03, d.gira * 0.04, Math.PI / 2 + d.gira * 0.4]}
      onPointerOver={(e) => {
        e.stopPropagation()
        if (!abierta) {
          setHover('Open the armrest')
          marcarSenalado(tapaMesh)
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
        if (!abierta) marcarSenalado(null)
      }}
      onClick={(e) => {
        e.stopPropagation()
        if (!abierta) {
          abrirEnLugarDeAgarrar()
          return
        }
        // recien guardaste una caja: este clic es el segundo de "dejarla", no uno nuevo
        if (performance.now() - useStore.getState().guardadaEn < GRACIA_FILA_MS) return
        audio.slide()
        inspect(album.id)
      }}
    >
      {/*
        La caja de la fila tambien se dibuja vacia cuando su disco esta en el equipo.
        Desde el lomo no se nota —una caja vacia y una llena son iguales de canto— pero
        el acrilico es transparente y al inclinarse la fila el disco se adivina. Ademas
        son tres mallas menos por caja mientras el disco no esta.
      */}
      <JewelCase album={album} quality="low" showDisc={album.id !== enRanura && !vacia && !volviendo} />
    </group>
  )
}

/*
  DEJAR UNA CAJA NO AGARRA OTRA (pedido de Santi, despues de la ronda 28).

  "Lo quiero dejar y queda agarrado otro." Con una caja en la mano, un clic afuera la
  guarda y la camara vuelve al apoyabrazos. Si llega otro clic enseguida -un doble
  clic, o el segundo de alguien que no vio reaccionar al primero- la fila ya esta
  pasando por debajo del cursor y ese clic agarraba la caja que cayera ahi. Medido con
  el mouse de verdad: un segundo clic a los 200 y a los 500 ms del primero sacaba
  Tercer Arco y Favourite Worst Nightmare.

  Por eso la fila no deja agarrar durante casi un segundo despues de guardar. Elegir
  un disco nuevo a proposito lleva mas que eso: hay que ver la fila y apuntar.
*/
const GRACIA_FILA_MS = 900

/*
  ===========================================================================
  DOC 10, D1: LA PISTA DEL APOYABRAZOS
  ===========================================================================

  Los discos estan adentro del apoyabrazos y nada lo dice. Si pasan unos segundos sin
  que la persona haga nada (un clic, la rueda, una tecla: mover el mouse no cuenta),
  el contorno rayado de la tapa late UNA vez, suave, y al lado aparece el mismo cartel
  del cursor diciendo "Open the armrest". Se repite cada tanto hasta la primera vez
  que se abre, y desde ahi nunca mas: ya lo sabe.

  Lo aprendido va en `aprendido` (ui/pistas.ts), que no se guarda: en una visita
  nueva la pista vuelve, que es lo que corresponde para alguien que entra por primera
  vez. Y solo cuenta una apertura con la escena arrancada: ver doc 13, C, en pistas.ts.
*/
const PRIMERA = 6 // s quieto antes de la primera pista
const CADA = 16 // s entre una pista y la siguiente
const DURA = 3.2 // s que se ve el cartel
/*
  El borde delantero de la tapa, no su centro: desde la pose de cabina el apoyabrazos
  queda abajo a la derecha y solo asoma ese borde; el centro cae fuera del cuadro. El
  cartel va ARRIBA de este punto (ver .pista-label), apuntandole.
*/
const centroTapa = new THREE.Vector3(K.cx + 0.02, K.top + 0.018, K.z0)
const proy = new THREE.Vector3()

function PistaDelApoyabrazos() {
  const camera = useThree((s) => s.camera)
  const gl = useThree((s) => s.gl)
  // cuando arranco la pista en curso (s de reloj propio), o -1 si no hay
  const t = useRef(0)
  const inicio = useRef(-1)
  const ultima = useRef(-Infinity)
  const arranco = useRef(false)

  useFrame((_, dt) => {
    t.current += Math.min(dt, 0.1)
    const s = useStore.getState()
    // al entrar a la escena, de cero: lo que paso antes fue el precalentado, no la persona
    if (s.started && !arranco.current) {
      reiniciarPistas()
      contarDesdeAhora()
    }
    arranco.current = s.started
    if (s.started && s.consoleOpen) aprendido.apoyabrazos = true
    const puede =
      !aprendido.apoyabrazos && s.started && s.view === 'cabin' && !s.discoEnMano && s.foco !== 'console' && !s.hover

    // la pista en curso: se apaga sola, o de golpe si deja de corresponder
    if (inicio.current >= 0) {
      const x = t.current - inicio.current
      if (!puede || x > DURA) {
        inicio.current = -1
        pista.alfa = 0
        return
      }
      // la tapa en pantalla, en pixeles CSS de la ventana
      proy.copy(centroTapa).project(camera)
      const r = gl.domElement.getBoundingClientRect()
      pista.x = r.left + (proy.x * 0.5 + 0.5) * r.width
      pista.y = r.top + (-proy.y * 0.5 + 0.5) * r.height
      pista.alfa = Math.min(1, x / 0.3) * (1 - THREE.MathUtils.smoothstep(x, DURA - 0.6, DURA))
      return
    }

    if (!puede) return
    const quieto = segundosQuieto()
    if (quieto < PRIMERA || t.current - ultima.current < CADA) return
    proy.copy(centroTapa).project(camera)
    /*
      Solo si la tapa esta en el cuadro o APENAS abajo. Doc 13, C: con la camara 10 cm
      mas adelante (doc 12, A), en una pantalla 16:9 el borde de la tapa cae en
      y = -1,06 a -1,09, a un dedo debajo del cuadro, y esta condicion pedia -0,97: la
      pista no salia nunca. Ahora, si esta apenas abajo, el cartel se apoya en el
      borde de abajo (el Hud ya lo topa ahi) y lleva una flecha: mira para abajo.
    */
    if (proy.z > 1 || Math.abs(proy.x) > 0.9 || proy.y < -1.35 || proy.y > 0.9) return
    inicio.current = t.current
    ultima.current = t.current
    pista.texto = proy.y < -0.95 ? 'Open the armrest ↓' : 'Open the armrest'
    latir(tapaMesh, 1.8, 0.75)
  })

  return null
}

function baseY() {
  return K.top + ASOMA - CASE_H / 2
}

/**
 * El interruptor de la luz del compartimento.
 *
 * Existe porque la luz tiene que ser una decision y no un automatismo: con la luz
 * apagada los lomos se leen solo con lo que entra de la calle, que es como se veian
 * de verdad, y prenderla es un gesto que uno elige.
 *
 * DOC 09, B: ESTABA FLOTANDO. Era una cajita a 2,8 cm del borde del hueco, sobre el
 * vacio entre el hueco y la consola del auto. Ahora va donde la pondria una fabrica:
 * ENCASTRADA en la pared lateral del hueco, del lado del conductor, cerca del borde de
 * arriba y hacia atras, que es donde cae la mano izquierda apoyada en el apoyabrazos.
 *
 * Es una tecla basculante de los 90: un marco negro rebajado en el plastico, la tecla
 * adentro que se hunde de un lado o del otro, y un LED ambar del tamano de una cabeza
 * de alfiler que dice si esta prendida. El LED apagado conserva un rescoldo, que es
 * lo que hace cualquier tecla de auto para que la encuentres a oscuras.
 */
/** la cara de afuera de la pared del hueco, del lado del conductor */
const PARED_X = K.cx - 0.075 - 0.009
const TECLA = { w: 0.019, h: 0.0105 }
const BASCULA = 0.16

/*
  DOC 10, D2: con el apoyabrazos abierto y la luz apagada, el LED respira y el contorno
  de la tecla late una vez, para que se encuentre a oscuras. La primera vez que se usa
  la tecla, se acaba: ya sabe donde esta. Va en `aprendido`, como la del apoyabrazos.
*/

function Interruptor() {
  const encendida = useStore((s) => s.luzConsola)
  const toggle = useStore((s) => s.toggleLuzConsola)
  const setHover = useStore((s) => s.setHover)
  const foco = useStore((s) => s.foco)
  const view = useStore((s) => s.view)
  const consoleOpen = useStore((s) => s.consoleOpen)
  const tecla = useRef<THREE.Mesh>(null)
  const led = useRef<THREE.MeshBasicMaterial>(null)
  const ang = useRef(encendida ? BASCULA : -BASCULA)
  const angVel = useRef(0)
  /*
    Responde con el apoyabrazos enfocado, como todo lo chico (ver `Foco` en el store):
    desde la pose de cabina la tecla mide cuatro pixeles.

    Y TAMBIEN CON ALGO EN LA MANO (pedido de Santi, despues del doc 15): "el boton de
    luz siempre tiene que andar, por mas que tenga un disco en la mano". Antes se
    apagaba mientras mirabas una caja o llevabas un disco, y justo ahi es cuando uno
    quiere luz para leer. El plano de fondo de la vista de la caja deja pasar el clic
    que cae sobre la tecla (ver InspectView). Y la L la prende y apaga desde donde sea.
  */
  const activo = consoleOpen && (foco === 'console' || view === 'inspect')
  const grupo = useRef<THREE.Group>(null)
  // el reloj de la respiracion, y cuanto lleva abierta la tapa en esta apertura
  const resp = useRef(0)
  const abiertaHace = useRef(0)
  const latio = useRef(false)

  useFrame((_, dt) => {
    /*
      La tecla bascula con un resorte firme y corto: un clic de tecla de auto es
      seco, pasa un pelo y se clava. Sin esto el cambio de lado era de un cuadro.
    */
    const quiero = encendida ? BASCULA : -BASCULA
    let resto = Math.min(dt, 0.1)
    while (resto > 0) {
      const h = Math.min(resto, 1 / 240)
      const a = 1400 * (quiero - ang.current) - 2 * 0.45 * Math.sqrt(1400) * angVel.current
      angVel.current += a * h
      ang.current += angVel.current * h
      resto -= h
    }
    if (tecla.current) tecla.current.rotation.y = ang.current
    // D2: ¿hay que mostrar donde esta?
    const s = useStore.getState()
    const avisa = !aprendido.tecla && s.started && !encendida && activo && s.consoleOpen && aperturaTapa > 0.9
    if (avisa) {
      resp.current += Math.min(dt, 0.1)
      abiertaHace.current += Math.min(dt, 0.1)
      // una vez por apertura, cuando la tapa ya se asento y la camara llego
      if (!latio.current && abiertaHace.current > 0.8) {
        latio.current = true
        latir(grupo.current, 1.8, 0.7)
      }
    } else {
      resp.current = 0
      abiertaHace.current = 0
      if (!s.consoleOpen) latio.current = false
    }
    if (led.current) {
      // el LED llega en un instante pero no de golpe: es un LED detras de un difusor
      const k = 1 - Math.pow(0.0005, dt)
      // apagada y sin usar, respira: de rescoldo a medio brillo en 2,6 s
      const o = encendida
        ? 1
        : avisa
          ? 0.1 + 0.45 * (0.5 - 0.5 * Math.cos((2 * Math.PI * resp.current) / 2.6))
          : 0.1
      led.current.opacity += (o - led.current.opacity) * k
      // para la prueba automatica (doc 13, C4): cuanto se esta mostrando la pista
      senalPistas.tecla = avisa ? led.current.opacity : 0
    }
  })

  return (
    <group
      ref={grupo}
      /*
        Sobre la cara exterior de la pared, 2,2 cm por debajo del borde y 4 cm antes
        de la bisagra. Girado para que su frente (+Z local) mire al conductor (-X).
      */
      position={[PARED_X - 0.0004, K.top - 0.024, K.z1 - 0.045]}
      rotation={[0, -Math.PI / 2, 0]}
      userData={{ prueba: 'interruptor', interruptor: true }}
      onClick={
        activo
          ? (e) => {
              e.stopPropagation()
              audio.clickPlastic(0.8)
              aprendido.tecla = true
              toggle()
              setHover(useStore.getState().luzConsola ? 'Turn the light off' : 'Turn the light on')
            }
          : undefined
      }
      onPointerOver={
        activo
          ? (e) => {
              e.stopPropagation()
              setHover(encendida ? 'Turn the light off' : 'Turn the light on')
              marcarSenalado(e.eventObject)
            }
          : undefined
      }
      onPointerOut={
        activo
          ? () => {
              setHover(null)
              marcarSenalado(null)
            }
          : undefined
      }
    >
      {/* el marco: un bisel negro apenas saliente, mas grande que la tecla */}
      <mesh position={[0, 0, 0.0007]}>
        <boxGeometry args={[TECLA.w + 0.0055, TECLA.h + 0.0055, 0.0014]} />
        <meshStandardMaterial color="#0b0b0d" roughness={0.5} metalness={0.15} />
      </mesh>
      {/* el hueco del marco, donde se hunde la tecla */}
      <mesh position={[0, 0, 0.00145]}>
        <planeGeometry args={[TECLA.w + 0.0008, TECLA.h + 0.0008]} />
        <meshBasicMaterial color="#010102" />
      </mesh>
      {/*
        La tecla, que bascula sobre su eje vertical: se hunde de un lado o del otro. El
        simbolo y el LED van PEGADOS a ella, como hijos, y basculan con ella.
      */}
      <mesh ref={tecla} position={[0, 0, 0.0016]}>
        <boxGeometry args={[TECLA.w, TECLA.h, 0.0026]} />
        <meshStandardMaterial color="#17171b" roughness={0.42} metalness={0.05} />
        {/* una lamparita grabada, apenas mas clara que la tecla */}
        <mesh position={[-0.004, 0.0006, 0.00135]}>
          <circleGeometry args={[0.0017, 16]} />
          <meshBasicMaterial color="#3a3a40" />
        </mesh>
        <mesh position={[-0.004, -0.0018, 0.00135]}>
          <planeGeometry args={[0.0014, 0.0012]} />
          <meshBasicMaterial color="#3a3a40" />
        </mesh>
        {/* el LED */}
        <mesh position={[0.0055, 0, 0.0014]}>
          <circleGeometry args={[0.0009, 12]} />
          <meshBasicMaterial ref={led} color="#ffae3c" transparent opacity={encendida ? 1 : 0.1} toneMapped={false} />
        </mesh>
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
  const filo = useRef<THREE.Group>(null)
  const encendida = useStore((s) => s.luzConsola)
  const brillo = useRef(0)
  useFrame((_, dt) => {
    // una lamparita de 12 V no es un LED: tarda un instante en llegar
    const k = 1 - Math.pow(0.004, dt)
    /*
      DOC 12, D: LA LUZ LA PRENDE Y LA APAGA SOLO LA TECLA.

      Antes la intensidad era "tapa abierta Y tecla", asi que cerrar el apoyabrazos
      la apagaba y al abrir volvia sola. Ahora la lamparita sigue a la tecla y nada
      mas; lo que hace la tapa es TAPARLA. Abierta, alumbra el compartimento; cerrada,
      queda prendida adentro y lo unico que sale es el filo de luz que se escapa por la
      junta de la tapa (y un resto que lame el plastico de alrededor).

      La misma pointLight hace las dos cosas, moviendose: con la tapa cerrada baja a
      la junta delantera con una fraccion de la intensidad. Agregar otra luz para el
      filo cambiaria la cantidad de luces de la escena, y eso obliga a three a
      recompilar el shader de todos los materiales: un tiron largo al cerrar.
    */
    brillo.current += ((encendida ? 1 : 0) - brillo.current) * k
    const a = THREE.MathUtils.smoothstep(aperturaTapa, 0, 0.3)
    if (light.current) {
      light.current.intensity = brillo.current * THREE.MathUtils.lerp(0.005, 0.1, a)
      light.current.distance = THREE.MathUtils.lerp(0.14, 0.42, a)
      light.current.position.set(
        K.cx,
        THREE.MathUtils.lerp(K.top + 0.006, K.top + 0.05, a),
        THREE.MathUtils.lerp(TAPA.z0 - 0.012, (K.z0 + K.z1) / 2, a),
      )
    }
    if (filo.current) {
      // por la junta sale mas cuando la tapa esta apenas entreabierta; abierta del
      // todo ya no hay junta
      const junta = brillo.current * (1 - a) * (1 + 2.5 * Math.min(aperturaTapa, 0.08) / 0.08)
      filo.current.visible = junta > 0.01
      for (const m of filo.current.children as THREE.Mesh[]) {
        const mat = m.material as THREE.MeshBasicMaterial
        mat.opacity = junta * (m.userData.peso as number)
      }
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
      <FiloDeLaTapa ref={filo} />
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

/*
  La junta de la tapa del apoyabrazos, medida sobre el modelo (bounding box de la
  malla de la tapa). La bisagra esta atras (z1), del lado del asiento.
*/
const TAPA = { x0: -0.112, x1: 0.068, y: 0.378, z0: 0.121, z1: 0.333 }

/**
 * El filo de luz que se escapa por la junta con la tapa cerrada y la luz prendida.
 *
 * Dos cintas por lado, pegadas por fuera a los cantos de la tapa: una de un milimetro,
 * la linea nitida de la junta, y otra de cuatro, mas tenue, que es la luz que lame el
 * canto hacia arriba. Aditivas, asi solo suman donde estan. Adelante y a los costados;
 * atras la bisagra sella.
 */
const FiloDeLaTapa = forwardRef<THREE.Group>(function FiloDeLaTapa(_, ref) {
  const piezas = useMemo(() => {
    const { x0, x1, y, z0, z1 } = TAPA
    const fuera = 0.0007
    const lados: { pos: [number, number, number]; rotY: number; largo: number }[] = [
      { pos: [(x0 + x1) / 2, 0, z0 - fuera], rotY: 0, largo: x1 - x0 },
      { pos: [x0 - fuera, 0, (z0 + z1) / 2], rotY: Math.PI / 2, largo: z1 - z0 - 0.01 },
      { pos: [x1 + fuera, 0, (z0 + z1) / 2], rotY: -Math.PI / 2, largo: z1 - z0 - 0.01 },
    ]
    const cintas: { alto: number; peso: number }[] = [
      { alto: 0.001, peso: 1 },
      { alto: 0.004, peso: 0.22 },
    ]
    return lados.flatMap((l, i) =>
      cintas.map((c, j) => ({
        key: `${i}-${j}`,
        pos: [l.pos[0], y + c.alto / 2 - 0.0002, l.pos[2]] as [number, number, number],
        rotY: l.rotY,
        largo: l.largo,
        alto: c.alto,
        peso: c.peso,
      })),
    )
  }, [])
  return (
    <group ref={ref} visible={false}>
      {piezas.map((p) => (
        <mesh key={p.key} position={p.pos} rotation={[0, p.rotY, 0]} userData={{ peso: p.peso }} raycast={() => {}}>
          <planeGeometry args={[p.largo, p.alto]} />
          <meshBasicMaterial
            color={new THREE.Color('#ffc890').multiplyScalar(2.2)}
            transparent
            opacity={0}
            blending={THREE.AdditiveBlending}
            depthWrite={false}
            side={THREE.DoubleSide}
            toneMapped={false}
          />
        </mesh>
      ))}
    </group>
  )
})
