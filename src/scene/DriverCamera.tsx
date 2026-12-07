import { useFrame, useThree } from '@react-three/fiber'
import { useMemo, useRef } from 'react'
import * as THREE from 'three'
import { GLASS_LAYER } from './RainMask'
import { useStore } from '../state/store'

/**
 * La cámara está clavada en el asiento del conductor. No hay vuelo libre.
 *
 * El mouse mueve la cabeza dentro de topes: muy sutil cerca del centro y con más recorrido
 * en los extremos, así se entiende que es una escena 3D sin que puedas mirar a cualquier lado.
 * El mapeo no lineal (pow 1.6) es lo que hace que el movimiento chico se sienta chico.
 *
 * Al abrir la guantera o la visera la cámara no se teletransporta: interpola hacia una pose
 * nueva, como si girases el cuerpo. Es lo que hace que no se sienta a menú.
 */

interface Pose {
  pos: THREE.Vector3
  look: THREE.Vector3
  /**
   * Cuánto puede girar la cabeza, en radianes y como MAGNITUDES POSITIVAS:
   * yaw = [izquierda, derecha], pitch = [abajo, arriba].
   * El signo lo pone el mapeo, no la tabla: guardar los topes con signo era lo que
   * hacía que el paneo saliera invertido.
   */
  yaw: [number, number]
  pitch: [number, number]
  /**
   * Vertical, que es lo que usa three. Para pasar de milimetraje de cámara full frame:
   * fov = 2 * atan(24 / (2 * mm)). Un 35 mm da 37.8°, un 28 mm da 46.4°.
   */
  fov: number
}

const d = (deg: number) => (deg * Math.PI) / 180
/** fov vertical equivalente a un objetivo de `mm` en full frame (sensor de 24 mm de alto) */
const lens = (mm: number) => (2 * Math.atan(24 / (2 * mm)) * 180) / Math.PI

/**
 * UN SOLO OBJETIVO PARA TODA LA ESCENA. Punto 1.2.2 de docs/07-sesion-larga.md:
 * "Posición, rotación y foco se mueven juntos. El FOV no cambia entre estados."
 *
 * Tiene razón y el motivo es de cámara, no de código: cambiar el campo de visión es
 * ZOOM, y el zoom no existe en la cabeza de nadie. Uno se acerca a las cosas
 * moviéndose. Mientras cada pose tenía su objetivo —35 en la cabina, 42 en la
 * consola, 60 en el equipo— cada transición era a la vez un movimiento y un zoom, y
 * eso se lee como truco de cámara aunque no se sepa nombrar.
 *
 * Se queda el 35 mm de la cabina, que es la toma que Santi viene mirando, y las demás
 * poses se RECOLOCAN para que encuadren lo mismo que antes. La cuenta es directa: a
 * campo f, un objeto a distancia D ocupa lo mismo que a campo f0 y distancia
 *
 *     D0 = D * tan(f/2) / tan(f0/2)
 *
 * o sea que la cámara se acerca a su objetivo por la MISMA línea de visión, y el
 * encuadre no cambia: cambia de dónde sale. Los factores, de los objetivos viejos al
 * 35 mm: consola y visera 0,833, guantera 0,700, equipo 0,583, inspección 0,921.
 */
const FOV = lens(35)

/*
  EN EL CELULAR, MAS CAMPO (pedido de Santi: "en mobile me quedan como por delante de
  la cara todas las cosas").

  El 35 mm es un campo VERTICAL: el horizontal sale del aspecto de la pantalla. En una
  compu 16:10 son 57 grados de lado a lado; en un celular parado (0,46) son 18, y el
  volante solo ya llena el cuadro. No es que la camara este mas cerca: es que la
  pantalla corta los costados.

  Por debajo de `ASPECTO_REF` el campo se abre para devolver parte de lo que la
  pantalla angosta se come. No todo (`ABRE` < 1): devolver los 57 grados en un
  celular parado pediria un vertical de 100 y todo se estiraria hacia arriba y abajo.
  Con 0,7 un celular parado ve ~36 grados de ancho y ~70 de alto (antes 18 y 38). En la compu, y en
  cualquier ventana mas ancha que `ASPECTO_REF`, no cambia nada.

  Sigue habiendo un solo objetivo para todas las poses (ver arriba): lo que lo abre es
  la pantalla, no el estado.
*/
const ASPECTO_REF = 1.3
const ABRE = 0.7
function fovPara(base: number, aspecto: number) {
  if (!(aspecto > 0) || aspecto >= ASPECTO_REF) return base
  const t = Math.tan(d(base) / 2) * Math.pow(ASPECTO_REF / aspecto, ABRE)
  return (2 * Math.atan(t) * 180) / Math.PI
}

/*
  DOC 12, A: LA CAMARA MAS ADELANTE.

  Cuantos metros se corre el ojo hacia el volante respecto de la pose de cabina de
  antes (z 0.887). Lo que se mueve con la cabeza se mueve con el: la pose de cabina, la
  de inspeccion y el lugar donde flota la caja en la mano, que esta a un brazo del ojo.
  Las poses de gesto (consola, guantera, visera, radio) encuadran cosas que estan
  quietas en el auto, asi que siguen donde estan: lo que cambia es el camino, que sale
  del ojo nuevo. `?adelante=cm` para probar otra distancia.

  Probadas 6, 10 y 14 cm (capturas en docs/capturas/A-camara-6-10-14.jpg). Queda 10:
  el aro del volante pasa justo por debajo de los relojes y la cabina se siente
  alrededor, no adelante. A 14 el aro ya tapa la mitad de abajo de los relojes y la
  rejilla izquierda; a 6 casi no se distingue de antes.
*/
const ADELANTE =
  typeof window !== 'undefined' && new URLSearchParams(location.search).has('adelante')
    ? parseFloat(new URLSearchParams(location.search).get('adelante')!) / 100
    : 0.1

// Ojos del conductor sentado: 1.12 m sobre el piso del auto, 36 cm a la izquierda del eje.
const POSES: Record<string, Pose> = {
  cabin: {
    /*
      Esta pose NO es una eleccion de diseno mia: es la camara que fijo el cliente en
      CAR_MODEL_SANTI.blend, traida al espacio de la escena por la misma cadena de
      transformacion que el auto (ver blender/car_interior.py). El ojo queda a 78 cm
      del piso, no a 1.12 m: este auto es un deportivo con el techo a 95 cm y el
      asiento muy reclinado.
    */
    /*
      7 cm hacia adelante respecto de la camara original (z 0.9569 -> 0.887). Es poco
      a proposito: lo justo para que el volante y el tablero ganen presencia sin que
      la toma deje de ser la que fijaste.
    */
    pos: new THREE.Vector3(-0.3657, 0.782, 0.887 - ADELANTE),
    look: new THREE.Vector3(-0.3657, 0.2684, -1.9987 - ADELANTE),
    // El recorrido no es simétrico: hacia la derecha hay más porque ahí están el stereo
    // y la guantera, y uno gira la cabeza para mirarlos.
    yaw: [d(30), d(50)],
    pitch: [d(21), d(13)],
    // 35 mm: es el que ve parecido a un ojo humano sin deformar lo que tenés cerca.
    // Antes estaba en 52° (un 24 mm) y por eso el tablero se comía el cuadro. Ahora es
    // ademas el objetivo de TODA la escena: ver `FOV` arriba.
    fov: FOV,
  },
  /*
    La consola. El compartimento esta 40 cm por debajo del ojo y a menos de un metro:
    desde la pose de cabina cae 24 grados abajo del eje, o sea fuera del cuadro. Uno
    no mira el apoyabrazos con el rabillo del ojo, baja la cabeza; esto es ese gesto.
  */
  console: {
    /*
      Mas cerca: de 64 cm al compartimento a 47. Antes se sentia que mirabas los
      discos desde atras, con el brazo estirado, y no es asi como uno busca un disco:
      uno se inclina sobre el apoyabrazos.
    */
    /* +14 cm en Z, los mismos que se corrio la consola */
    /*
      Recolocada para el objetivo unico: antes 42 mm desde (-0.23, 0.655, 0.565), a
      47,8 cm del compartimento. Al 35 mm la misma caja ocupa lo mismo desde 39,8 cm,
      sobre la misma linea de vision. O sea que uno se inclina un poco mas, que es lo
      que uno hace de verdad cuando busca un disco.
    */
    pos: new THREE.Vector3(-0.1975, 0.6083, 0.5092),
    look: new THREE.Vector3(-0.035, 0.375, 0.23),
    yaw: [d(11), d(11)],
    pitch: [d(8), d(8)],
    fov: FOV,
  },
  // Para la guantera uno se inclina hacia el asiento del acompañante. Es el único momento
  // en que la cámara deja el eje del conductor, y se nota como gesto, no como teletransporte.
  glovebox: {
    // antes 50 mm desde (-0.2, 1.03, 0.0); al 35 mm, misma linea, 61 cm en vez de 87
    pos: new THREE.Vector3(-0.023, 0.895, -0.138),
    look: new THREE.Vector3(0.39, 0.58, -0.46),
    yaw: [d(13), d(13)],
    pitch: [d(9), d(9)],
    fov: FOV,
  },
  visor: {
    // antes 42 mm desde (-0.36, 1.08, 0.1); al 35 mm, misma linea, 47,5 cm en vez de 57
    pos: new THREE.Vector3(-0.355, 1.11, 0.01),
    look: new THREE.Vector3(-0.33, 1.26, -0.44),
    yaw: [d(13), d(14)],
    pitch: [d(8), d(8)],
    fov: FOV,
  },
  /*
    EL EQUIPO. Punto H1 del documento.

    Se entra en esta pose sola, en dos momentos: cuando llevás un disco en la mano
    —ahí la cámara se acerca a la radio, que es adónde vas— y mientras el equipo lee
    el disco. Cuando termina de leer, la pose se suelta y la cámara vuelve sola a
    manejar.

    No es un plano de la radio: es seguir con la vista lo que estás haciendo. Por eso
    la cámara baja y se corre al centro, pero no tanto como para que el equipo ocupe
    la pantalla — un gesto de acercarse, no un zoom.

    El objetivo es el frente del equipo, medido: (0.0915, 0.4675, -0.4316).
  */
  radio: {
    /*
      PUNTO F2: el frente del equipo tiene que ocupar como un tercio del cuadro y el
      display tiene que LEERSE. Antes ocupaba el 21 %, que alcanza para saber donde
      esta la radio y no para leer nada.

      La cuenta, que es la que fija los dos numeros: el frente mide 20,6 cm de ancho y
      la camara esta a 1,03 m de el. La fraccion de pantalla que ocupa es
      (0.206 / 1.03) dividido por 2*tan(campo horizontal / 2). Con un 60 mm sobre
      sensor de 24, el campo vertical son 22,6 grados y el horizontal depende del
      aspecto: 31 % en una pantalla 16:10, 28 % en una 16:9. Eso es "como un tercio".

      Y es LENTE y no acercarse mas, aunque el comentario viejo dijera "un gesto de
      acercarse, no un zoom". Para llegar a un tercio moviendo la camara habria que
      ponerla a 73 cm del tablero, o sea en z = 0.23, y el volante esta en el medio: la
      cabeza atravesaria el aro. Entre un teleobjetivo y atravesar el volante, el
      teleobjetivo. Igual la camara se corre un poco: el gesto sigue estando.
    */
    /*
      Y EL TELEOBJETIVO SE FUE, que era el caso mas fuerte en contra del objetivo unico.

      El comentario de arriba decia: para llegar a un tercio moviendo la camara habria
      que ponerla a 73 cm del tablero, y el volante esta en el medio. La cuenta estaba
      bien y la conclusion no: con el 35 mm la camara va a 60 cm del frente del equipo,
      en (-0.125, 0.597, 0.112), que son 24 cm a la derecha del ojo, 18 abajo y 39
      adelante. Eso no es atravesar el volante: es inclinarse hacia la consola, que es
      exactamente lo que uno hace para leer la pantallita de un equipo.

      La pose llega al mismo encuadre que el 60 mm porque esta sobre la misma linea de
      vision a la distancia que la cuenta pide (0,583 de 1,027 m). Lo que cambia es que
      ahora el acercamiento es un movimiento y no un zoom.
    */
    pos: new THREE.Vector3(-0.1252, 0.5973, 0.1118),
    look: new THREE.Vector3(0.0915, 0.4675, -0.4316),
    yaw: [d(6), d(6)],
    pitch: [d(5), d(5)],
    fov: FOV,
  },
  inspect: {
    // antes 38 mm desde z 0.9569; al 35 mm, misma linea, 36,8 cm en vez de 40
    pos: new THREE.Vector3(-0.3657, 0.7766, 0.9258 - ADELANTE),
    look: new THREE.Vector3(-0.3657, 0.7136, 0.5629 - ADELANTE),
    yaw: [d(4), d(4)],
    pitch: [d(3), d(3)],
    fov: FOV,
  },
}

/**
 * Dónde flota el CD cuando lo tenés en la mano: sobre el eje de la pose de inspección,
 * a 26 cm de los ojos. Más cerca se sale del cuadro, más lejos deja de leerse la letra chica.
 */
/*
  A 40 cm de los ojos, no a 26.

  26 cm es la distancia a la que uno sostiene algo que esta leyendo con dificultad,
  no a la que mira un objeto: a esa distancia la caja no entra entera en el cuadro y
  ademas el ojo no enfoca comodo. 40 cm es el brazo medio doblado, que es como uno
  mira de verdad algo que acaba de agarrar.
*/
export const INSPECT_ANCHOR = new THREE.Vector3(-0.3657, 0.7136, 0.5629 - ADELANTE)
/** inclinación para que la caja quede perpendicular a la mirada en esa pose */
export const INSPECT_TILT = -0.172

/**
 * El mapeo del mouse a angulo, con los extremos BLANDOS.
 *
 * Era `|x|^1.6`, que sube suave desde el centro —eso estaba bien y se queda— pero
 * llega al tope con pendiente 1,6: el ultimo tramo del recorrido del mouse sigue
 * girando la cabeza a toda velocidad y de golpe no gira mas. Eso es un tope seco, y
 * el punto 1.2.3 pide que no los haya.
 *
 * Multiplicarlo por un smoothstep del propio |x| hace que la pendiente llegue a cero
 * justo en el borde: la cabeza se frena sola antes de llegar al limite, como se frena
 * una cabeza de verdad, y el limite deja de ser una pared.
 */
const ease = (x: number) => {
  const a = Math.min(1, Math.abs(x))
  const suave = a * a * (3 - 2 * a) // smoothstep: derivada cero en 0 y en 1
  return Math.sign(x) * Math.pow(a, 1.6) * (0.35 + 0.65 * (1 - Math.pow(1 - suave, 2)))
}

/**
 * AMORTIGUACION CRITICA, que es lo que pide el punto 1.2.1: "resorte sin rebote,
 * interrumpible: si cambiás de idea a mitad de camino, sale desde donde está".
 *
 * Lo que habia era suavizado exponencial (`lerp` hacia el objetivo con un factor por
 * cuadro). No rebota y es interrumpible, asi que de lejos cumple. Lo que le falta es
 * la VELOCIDAD: en un suavizado exponencial la velocidad es proporcional al error, de
 * modo que en el instante en que el objetivo cambia, la velocidad cambia de golpe. Si
 * uno va camino a la consola y a mitad de camino decide ir al equipo, la camara da un
 * codazo: frena y arranca en otra direccion en el mismo cuadro.
 *
 * Un resorte criticamente amortiguado lleva la velocidad como estado, asi que el
 * cambio de idea sale CURVO: la camara sigue con lo que traia y dobla. Es la
 * diferencia entre cambiar de opinion y arrepentirse.
 *
 * La formula es la de Unity (`SmoothDamp`), que es la solucion analitica del resorte
 * critico evaluada por cuadro: no rebota nunca, no depende del framerate y no se pasa
 * del objetivo aunque el paso de tiempo sea grande.
 */
function amortiguar(
  actual: THREE.Vector3,
  objetivo: THREE.Vector3,
  velocidad: THREE.Vector3,
  suavizado: number,
  dt: number,
  tmpA: THREE.Vector3,
  tmpB: THREE.Vector3,
) {
  const omega = 2 / Math.max(0.0001, suavizado)
  const x = omega * dt
  const exp = 1 / (1 + x + 0.48 * x * x + 0.235 * x * x * x)
  // cambio = actual - objetivo
  tmpA.copy(actual).sub(objetivo)
  // temp = (velocidad + omega * cambio) * dt
  tmpB.copy(velocidad).addScaledVector(tmpA, omega).multiplyScalar(dt)
  // sin `clone()`: esto corre dos veces por cuadro y una basura por cuadro es,
  // tarde o temprano, un cuadro lento con forma de recoleccion
  velocidad.addScaledVector(tmpB, -omega).multiplyScalar(exp)
  actual.copy(objetivo).add(tmpA.add(tmpB).multiplyScalar(exp))
}

/**
 * Cuanto tarda una transicion. El documento pide de 0,8 a 1,2 s.
 *
 * `SmoothDamp` llega a menos del 1 % del error en algo mas del doble del suavizado,
 * asi que 0,45 s deja la pose asentada en torno al segundo.
 */
const SUAVIZADO = 0.45

export function DriverCamera() {
  const camera = useThree((s) => s.camera) as THREE.PerspectiveCamera
  const view = useStore((s) => s.view)
  const openDrawer = useStore((s) => s.openDrawer)
  const started = useStore((s) => s.started)

  const foco = useStore((s) => s.foco)
  const consoleOpen = useStore((s) => s.consoleOpen)
  const discoEnMano = useStore((s) => s.discoEnMano)
  const leyendo = useStore((s) => s.leyendo)
  /*
    El orden importa. Llevar un disco y que el equipo lo esté leyendo ganan por encima
    de todo lo demás: en los dos casos la atención está en la radio, y si alguna otra
    pose se impusiera, la cámara se iría justo en el momento en que estás mirando
    entrar el disco.
  */
  /*
    El foco entra tercero: despues del disco en la mano y de la inspeccion, antes de
    todo lo demas. Las tres claves que puede tomar —radio, glovebox, visor— son
    nombres de poses de esta misma tabla, asi que no hace falta traducir nada.

    Y va ANTES de `openDrawer`, que es lo que movia la camara hasta ahora: ahora la
    camara se mueve porque estas mirando algo, no porque algo se abrio. Es la misma
    diferencia que pedia el pedido.
  */
  const poseKey =
    discoEnMano || leyendo
      ? 'radio'
      : view === 'inspect'
        ? 'inspect'
        : foco
          ? foco
          : consoleOpen
            ? 'console'
            : (openDrawer ?? 'cabin')

  // estado interpolado, con su velocidad: es lo que hace al resorte critico
  const vel3 = useRef({
    pos: new THREE.Vector3(),
    look: new THREE.Vector3(),
    a: new THREE.Vector3(),
    b: new THREE.Vector3(),
  })
  const cur = useRef({
    pos: POSES.cabin.pos.clone(),
    look: POSES.cabin.look.clone(),
    yaw: 0,
    pitch: 0,
    fov: POSES.cabin.fov,
  })

  /*
    La camara a mano desde la consola, solo en desarrollo.

    Sin esto no se puede PROBAR un clic: para hacerle clic a algo desde un script hay
    que saber en que pixel cayo, y para eso hace falta proyectar su punto del mundo
    con la camara. A ojo no sirve —la pose se interpola, asi que el pixel cambia
    mientras la camara se acomoda— y R3F no deja la camara colgada de ningun lado
    publico: el canvas no tiene `__r3f` en esta version.

    Es el mismo criterio que `__store`, `__scene` y `__mascaraRT`: lo que haga falta
    para que una prueba se pueda repetir y no sea "lo probe a ojo".
  */
  useMemo(() => {
    if (import.meta.env.DEV && typeof window !== 'undefined') {
      ;(window as unknown as Record<string, unknown>).__camara = camera
    }
  }, [camera])

  // Los vidrios viven en su propia capa para que el pase de máscara pueda
  // renderizarlos solos. La cámara principal tiene que ver las dos o el parabrisas
  // desaparece de la escena.
  useMemo(() => camera.layers.enable(GLASS_LAYER), [camera])

  const tmp = useMemo(
    () => ({
      // Matrix4.lookAt usa la convención de cámara (-Z hacia el objetivo).
      // Object3D.lookAt NO: apunta el +Z y dejaría la cámara mirando a los asientos.
      m: new THREE.Matrix4(),
      up: new THREE.Vector3(0, 1, 0),
      q: new THREE.Quaternion(),
      off: new THREE.Quaternion(),
      euler: new THREE.Euler(0, 0, 0, 'YXZ'),
    }),
    [],
  )

  const ultimoRayo = useRef({ q: new THREE.Quaternion(), p: new THREE.Vector3() })

  useFrame((state, delta) => {
    const target = POSES[poseKey]
    const c = cur.current
    const v3 = vel3.current
    // el cabeceo y el giro del mouse siguen con suavizado simple: ahi no hay cambios
    // de objetivo bruscos, el objetivo es el mouse y el mouse ya se mueve suave
    const kSlow = 1 - Math.pow(0.02, delta)

    // la pose, con resorte critico. Ver `amortiguar`.
    amortiguar(c.pos, target.pos, v3.pos, SUAVIZADO, delta, v3.a, v3.b)
    amortiguar(c.look, target.look, v3.look, SUAVIZADO, delta, v3.a, v3.b)
    // directo, sin interpolar: todas las poses comparten objetivo, asi que solo cambia
    // si cambia la pantalla (girar el celular), y ahi tiene que acompañar al instante
    c.fov = fovPara(target.fov, camera.aspect)

    // el mouse manda, pero recortado a los topes de esta pose
    const px = started ? ease(THREE.MathUtils.clamp(state.pointer.x, -1, 1)) : 0
    const py = started ? ease(THREE.MathUtils.clamp(state.pointer.y, -1, 1)) : 0

    /*
      Los signos. La cámara mira hacia su propio -Z, así que un giro +Y la lleva hacia el
      -X: mirar a la DERECHA es yaw NEGATIVO. Por eso el mouse a la derecha tiene que
      restar. Esto estaba al revés y era lo que hacía sentir el paneo invertido.
      En el cabeceo no hay vuelta: pointer.y vale +1 arriba y un giro +X levanta la vista.
    */
    const yawT = px >= 0 ? -px * target.yaw[1] : -px * target.yaw[0]
    const pitchT = py >= 0 ? py * target.pitch[1] : py * target.pitch[0]

    c.yaw += (yawT - c.yaw) * kSlow
    c.pitch += (pitchT - c.pitch) * kSlow

    // respiración: no es decorativa, es lo que evita que la toma parezca un render fijo
    const t = state.clock.elapsedTime
    const breathY = Math.sin(t * 0.62) * 0.0045 + Math.sin(t * 1.31) * 0.0016
    const breathX = Math.sin(t * 0.47 + 1.3) * 0.0035
    const breathRoll = Math.sin(t * 0.39 + 0.6) * 0.0035

    camera.position.set(c.pos.x + breathX, c.pos.y + breathY, c.pos.z)

    tmp.m.lookAt(camera.position, c.look, tmp.up)
    tmp.q.setFromRotationMatrix(tmp.m)

    // un poco de inclinación de cabeza acompañando el giro, como hace una persona
    tmp.euler.set(c.pitch, c.yaw, c.yaw * 0.06 + breathRoll)
    tmp.off.setFromEuler(tmp.euler)
    tmp.q.multiply(tmp.off)
    camera.quaternion.copy(tmp.q)

    if (Math.abs(camera.fov - c.fov) > 0.001) {
      camera.fov = c.fov
      camera.updateProjectionMatrix()
    }

    /*
      LO QUE QUEDA BAJO EL CURSOR CUANDO SE MUEVE LA CAMARA Y NO EL MOUSE (doc 08, A).

      R3F solo hace el raycast cuando llega un evento del puntero. Si la camara se
      mueve sola —el resorte que te lleva al apoyabrazos, el mouse quieto en un borde
      con la cabeza todavia girando— el objeto se va de abajo del cursor y el cartel y
      el contorno se quedan pegados a algo que ya no estas señalando. Con el mouse
      quieto, eso era el "se buguea".

      `events.update` repite el ultimo movimiento del puntero contra la camara de
      ahora. Se llama solo cuando la vista cambio de verdad (mas que la respiracion) y
      nunca con un boton apretado: en mitad de un arrastre, repetir un movimiento viejo
      moveria el disco.
    */
    /*
      Y no mientras la camara VIAJA entre poses: bajando al apoyabrazos con el mouse
      quieto, cada caja de la fila pasaba bajo el cursor, se levantaba y sonaba su
      golpecito, una matraca. En el viaje el contorno igual sigue al objeto (se dibuja
      donde esta, ver HoverMask); el rayo se repite en cuanto la camara se asienta.
    */
    const viajando = v3.pos.lengthSq() > 0.05 * 0.05 || v3.look.lengthSq() > 0.08 * 0.08
    const ult = ultimoRayo.current
    const giro = 1 - Math.abs(camera.quaternion.dot(ult.q))
    if (!viajando && (giro > 2e-6 || camera.position.distanceToSquared(ult.p) > 0.004 * 0.004)) {
      const ev = (state.internal.lastEvent as { current: PointerEvent | null }).current
      if (ev && !ev.buttons && !useStore.getState().discoEnMano) {
        camera.updateMatrixWorld()
        state.events.update?.()
      }
      ult.q.copy(camera.quaternion)
      ult.p.copy(camera.position)
    }
  })

  return null
}
