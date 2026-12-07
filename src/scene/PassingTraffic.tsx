import { useFrame } from '@react-three/fiber'
import { useEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import { NOCHE } from './City'
import { audio } from '../audio/AudioEngine'
import { luzDe, type Via } from './semaforo'
import { useCalidad } from '../state/calidad'

/** el mismo escalador de colores que usa la ciudad */
const esc = (c: readonly number[], k = 1) =>
  c.map((v) => v * k) as unknown as THREE.ColorRepresentation

/*
  LA LUZ QUE BARRE LA CABINA NO BAJA, y es a proposito.

  Los faros y las luces de posicion son objetos de la calle y bajan con el resto
  (NOCHE.fuentes). La luz puntual que viaja con el auto, en cambio, no esta
  alumbrando la calle: esta alumbrando el interior, y es el momento mas fuerte que
  tiene la escena —un auto pasa y por un segundo se ve todo el tablero—. Bajarla
  seria apagar la cabina, que es justo lo contrario de lo que se pidio.
*/

/**
 * Lo que se mueve alrededor: autos que pasan y gente con paraguas en la vereda.
 *
 * Los autos que vienen de contramano son los importantes. No por cómo se ven ellos,
 * sino porque al pasar barren el interior con los faros y por un segundo te iluminan
 * el tablero y las manos. Esa es la vida de la escena.
 *
 * ===========================================================================
 * LO QUE SE VE DE UN AUTO A VEINTE METROS, DE NOCHE, BAJO LA LLUVIA
 * ===========================================================================
 *
 * No la chapa: la LUZ. Todo lo de afuera pasa por el desenfoque de la lente, por la
 * bruma del parabrisas y por el grano, asi que modelar mejor la carroceria no
 * devuelve un solo pixel. Lo que sobrevive a esa cadena son las fuentes —faros,
 * traseras, freno, guino, el interior de un colectivo— y lo que esas fuentes dejan
 * sobre el asfalto mojado.
 *
 * Por eso el detalle de este archivo esta repartido al reves de como uno lo
 * escribiria mirando un auto de dia: la carroceria son tres cajas negras (lo justo
 * para que la silueta no sea un ladrillo) y el resto del codigo es luces, reflejos y
 * agua.
 */

/**
 * `?quieto=1` congela el trafico y le apaga los faros.
 *
 * Es una herramienta de medicion, no una opcion. Comparar dos capturas del interior
 * con los autos pasando no mide nada: el faro de un auto a tres metros es, por un
 * segundo, la luz mas fuerte que entra a la cabina, asi que dos cuadros tomados con
 * un segundo de diferencia pueden salir el doble de claros uno que otro sin que nadie
 * haya tocado una sola linea. Con esto, la unica variable es la que uno cambio.
 */
const QUIETO =
  typeof window !== 'undefined' && new URLSearchParams(location.search).has('quieto')

/** `?gente=0` saca las siluetas de la vereda. Ver la nota de `Pedestrian`. */
const GENTE = (() => {
  if (typeof window === 'undefined') return true
  const v = new URLSearchParams(location.search).get('gente')
  return v === null ? true : v !== '0'
})()

/* temporales del sonido de los autos, para no crear vectores por cuadro */
const aqui = new THREE.Vector3()
const vel = new THREE.Vector3()
const rel = new THREE.Vector3()
const inv = new THREE.Quaternion()

const Z_START = 38
const Z_END = -66
const SPAN = Z_START - Z_END

/*
  DONDE FRENA CADA UNO: la linea de detencion, medida sobre la trompa del auto.

  La avenida ocupa de z -35 a -21. Los que se alejan frenan antes de entrar, con la
  trompa en -19.8; los que vienen de frente frenan del otro lado, en -36.2. Antes
  habia un solo numero, -8, y era la COLA del auto la que quedaba ahi: el unico que
  frenaba lo hacia a trece metros de la esquina, en el medio de la cuadra.
*/
const FRENO_CALLE = { alejandose: -19.8, viniendo: -36.2 }

/** la avenida va de punta a punta del cuadro; sus extremos los tapan las esquinas */
const AV_INICIO = -64
const AV_FIN = 64
/** y sus autos frenan antes de pisar nuestra calle, que va de x -7.1 a 1.1 */
const FRENO_AVENIDA = { hacia_x_positivo: -8.2, hacia_x_negativo: 2.2 }

type Tipo = 'auto' | 'camioneta' | 'taxi' | 'colectivo'

/**
 * Las medidas, en metros de verdad.
 *
 * La separacion entre faros no es un numero de diseño: es lo que te dice, de lejos y
 * sin ver nada mas, QUE TAN GRANDE es lo que viene. Un auto tiene los faros a 1,20 m
 * entre centros; una camioneta a 1,45; un colectivo a 2,00. Con todos a la misma
 * distancia —que era lo que habia— cualquier par de luces en el horizonte parecia el
 * mismo vehiculo, y la calle entera se volvia una sola cosa repetida.
 */
interface Medidas {
  ancho: number
  alto: number
  largo: number
  /** separacion entre centros de faros */
  faros: number
  /** altura del centro del faro sobre el piso */
  faroY: number
  /** altura de las luces traseras */
  colaY: number
  /** el techo, como fraccion del alto y del largo: lo que dibuja la silueta */
  cabina: [number, number, number]
}

const MEDIDAS: Record<Tipo, Medidas> = {
  auto: { ancho: 1.72, alto: 1.42, largo: 4.35, faros: 1.22, faroY: 0.64, colaY: 0.86, cabina: [0.88, 0.46, 0.5] },
  taxi: { ancho: 1.78, alto: 1.46, largo: 4.6, faros: 1.26, faroY: 0.66, colaY: 0.9, cabina: [0.9, 0.48, 0.52] },
  camioneta: { ancho: 1.98, alto: 2.05, largo: 5.3, faros: 1.46, faroY: 0.82, colaY: 1.35, cabina: [0.94, 0.3, 0.42] },
  colectivo: { ancho: 2.55, alto: 3.05, largo: 11.5, faros: 2.0, faroY: 0.78, colaY: 1.6, cabina: [1, 0.06, 0.96] },
}

interface CarCfg {
  tipo: Tipo
  lane: number // posición X
  dir: 1 | -1 // 1 va hacia +Z (contramano, viene de frente), -1 se aleja
  speed: number
  offset: number
  color: string
  /** guiña para doblar: de que lado, o nada */
  guina?: -1 | 1
  /** por donde anda: la calle donde estamos estacionados o la avenida de adelante */
  via?: Via
}

/*
  ===========================================================================
  LOS AUTOS SE SIGUEN, NO SE ATRAVIESAN (doc 09, E)
  ===========================================================================

  Cada auto iba por su carril con su propia velocidad constante y nadie miraba a
  nadie, asi que en cada carril los rapidos alcanzaban a los lentos y les pasaban
  por ADENTRO: dos pares de traseras superpuestos, un par de faros saliendo de la
  cola de otro auto. Lo mismo con la camioneta que frenaba: los de atras la
  atravesaban.

  Ahora cada auto maneja: quiere ir a su velocidad, pero frena para no pegarse al de
  adelante y para no pasar el semaforo en rojo. Es el modelo de conductor
  inteligente (IDM), el de siempre en simulacion de transito: una aceleracion que
  sale de la diferencia entre la velocidad que quiere y la que tiene, menos un
  termino que crece cuando la distancia al de adelante se achica por debajo de la
  que le corresponde a esa velocidad. Son cinco numeros y da filas que frenan
  escalonadas y arrancan una detras de otra, que es exactamente lo que se ve de
  noche en una esquina.

  El carril es un anillo: el que sale por un extremo entra por el otro, y su
  "auto de adelante" se busca dando la vuelta.
*/
interface EstadoAuto {
  /** recorrido desde el comienzo del carril, en metros */
  s: number
  /** velocidad, en m/s */
  v: number
  largo: number
}
const CARRILES = new Map<string, EstadoAuto[]>()
if (import.meta.env.DEV && typeof window !== 'undefined') {
  ;(window as unknown as Record<string, unknown>).__carriles = CARRILES
}

const IDM = {
  /** aceleracion comoda */
  a: 1.6,
  /** frenada comoda */
  b: 2.4,
  /** distancia que deja parado */
  s0: 2.0,
  /** segundos de separacion */
  T: 1.3,
}

function aceleracionIDM(v: number, v0: number, hueco: number, dv: number) {
  const deseada = IDM.s0 + Math.max(0, v * IDM.T + (v * dv) / (2 * Math.sqrt(IDM.a * IDM.b)))
  const h = Math.max(0.1, hueco)
  return IDM.a * (1 - Math.pow(v / v0, 4) - (deseada / h) * (deseada / h))
}

/* ------------------------------------------------------------------ texturas */

/**
 * EL REGUERO SOBRE EL ASFALTO.
 *
 * Una textura y nada mas: un degradado que arranca fuerte donde esta la luz y se
 * deshilacha a lo largo. Va sobre un plano acostado en la calle, con mezcla aditiva.
 *
 * Por que no alcanza con el reflejo del asfalto que ya existe. El `MeshReflectorMaterial`
 * de la calle refleja la escena de verdad, pero a 256 px y con un desenfoque de 300:
 * un faro de diez centimetros, a veinte metros, termina siendo medio pixel borroneado
 * contra el resto. Lo que se ve en la calle mojada de la referencia no es el reflejo
 * fiel del faro, es un REGUERO largo, y un reguero no sale de un espejo de baja
 * resolucion: sale de que el agua tiene microondas y cada una devuelve la luz en una
 * direccion apenas distinta. Dibujarlo es mas barato y se parece mas.
 */
function texturaReguero() {
  const c = document.createElement('canvas')
  c.width = 32
  c.height = 256
  const g = c.getContext('2d')!
  const img = g.createImageData(c.width, c.height)
  for (let y = 0; y < c.height; y++) {
    // a lo largo: fuerte en el origen (arriba), cola larga
    const t = y / (c.height - 1)
    const largo = Math.pow(1 - t, 2.2)
    for (let x = 0; x < c.width; x++) {
      // a lo ancho: campana, con el borde roto para que no se lea a rectangulo
      const u = (x / (c.width - 1)) * 2 - 1
      const ancho = Math.exp(-u * u * 5.5)
      // la rotura: el agua no es un espejo parejo
      const ruido = 0.72 + 0.28 * Math.sin(y * 0.7 + x * 2.3) * Math.sin(y * 0.21)
      const v = Math.max(0, Math.min(255, largo * ancho * ruido * 255))
      const i = (y * c.width + x) * 4
      img.data[i] = img.data[i + 1] = img.data[i + 2] = 255
      img.data[i + 3] = v
    }
  }
  g.putImageData(img, 0, 0)
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  return t
}

/**
 * EL AGUA QUE LEVANTAN LAS RUEDAS.
 *
 * Una mancha blanda con grano. No es humo: el spray de una rueda sobre asfalto mojado
 * es una nube corta y baja que se deshace enseguida, y lo unico que la hace visible es
 * que esta ADENTRO del cono del faro. Por eso va aditiva y se apaga con la distancia:
 * lejos del auto no hay luz que la ilumine y no se tiene que ver nada.
 */
function texturaSpray() {
  const c = document.createElement('canvas')
  c.width = c.height = 64
  const g = c.getContext('2d')!
  const img = g.createImageData(64, 64)
  for (let y = 0; y < 64; y++) {
    for (let x = 0; x < 64; x++) {
      const dx = (x - 32) / 32
      const dy = (y - 36) / 28
      const d = Math.sqrt(dx * dx + dy * dy)
      const blando = Math.max(0, 1 - d)
      const grano =
        0.55 +
        0.45 *
          (Math.sin(x * 1.7 + y * 0.9) * 0.5 + 0.5) *
          (Math.sin(x * 0.4 - y * 2.1) * 0.5 + 0.5)
      const v = Math.max(0, Math.min(255, Math.pow(blando, 1.7) * grano * 255))
      const i = (y * 64 + x) * 4
      img.data[i] = img.data[i + 1] = img.data[i + 2] = 255
      img.data[i + 3] = v
    }
  }
  g.putImageData(img, 0, 0)
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  return t
}

/**
 * LAS VENTANILLAS ILUMINADAS DEL COLECTIVO.
 *
 * Es lo que hace que un colectivo sea un colectivo y no un camion: la tira de luz
 * fria a dos metros del piso, cortada por los parantes. De noche, a veinte metros y
 * desenfocada, esa tira es TODA la informacion.
 */
function texturaVentanillas() {
  const c = document.createElement('canvas')
  c.width = 256
  c.height = 32
  const g = c.getContext('2d')!
  g.fillStyle = '#000'
  g.fillRect(0, 0, 256, 32)
  for (let i = 0; i < 11; i++) {
    const x = 6 + i * 23
    // cada ventanilla con su brillo: el tubo no ilumina parejo y alguna esta empañada
    const b = 150 + Math.round(Math.sin(i * 2.1) * 55)
    g.fillStyle = `rgb(${Math.round(b * 0.86)}, ${Math.round(b * 0.95)}, ${b})`
    g.fillRect(x, 6, 17, 20)
  }
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  return t
}

/* ------------------------------------------------------------------- un auto */

function PassingCar({ cfg, headlight }: { cfg: CarCfg; headlight: boolean }) {
  const group = useRef<THREE.Group>(null)
  const light = useRef<THREE.PointLight>(null)
  const antes = useRef<THREE.Vector3 | null>(null)
  const clave = `${cfg.via ?? 'calle'}:${cfg.lane}:${cfg.offset}`
  const m = MEDIDAS[cfg.tipo]

  /** lo que se prende y se apaga, agarrado una vez */
  const stop = useRef<THREE.Mesh[]>([])
  const guina = useRef<THREE.Mesh[]>([])
  const reguero = useRef<THREE.Mesh>(null)
  const regueroRojo = useRef<THREE.Mesh>(null)
  const spray = useRef<THREE.Group>(null)

  const facing = cfg.dir === 1 ? 1 : -1
  const via: Via = cfg.via ?? 'calle'
  const enAvenida = via === 'avenida'

  /*
    La geometria del carril en "recorrido": de 0 al largo del anillo, en el sentido
    en que anda el auto. `aZ` lo devuelve a la coordenada del grupo (z de la calle,
    o x de la avenida, porque la avenida es el mismo auto adentro de un grupo
    girado noventa grados).
  */
  const carril = useMemo(() => {
    const ini = enAvenida ? AV_INICIO : Z_END
    const fin = enAvenida ? AV_FIN : Z_START
    const largo = fin - ini
    const aZ = (r: number) => (cfg.dir === 1 ? ini + r : fin - r)
    const frenoZ = enAvenida
      ? cfg.dir === 1
        ? FRENO_AVENIDA.hacia_x_positivo
        : FRENO_AVENIDA.hacia_x_negativo
      : cfg.dir === 1
        ? FRENO_CALLE.viniendo
        : FRENO_CALLE.alejandose
    // la linea, en recorrido de la trompa
    const freno = cfg.dir === 1 ? frenoZ - ini : fin - frenoZ
    return { largo, aZ, freno, clave: `${via}:${cfg.lane}:${cfg.dir}` }
  }, [cfg.dir, cfg.lane, enAvenida, via])

  /*
    El estado del auto, anotado en su carril para que el de atras lo vea.

    Se anota en un efecto y no al crearlo: en desarrollo React monta todo dos veces,
    y anotado en el `useMemo` cada auto quedaba DOS veces en su carril —una copia
    huerfana, quieta en el mismo lugar—, asi que todos tenian un auto superpuesto
    adelante y frenaban en seco para siempre.
  */
  const yo = useMemo<EstadoAuto>(
    () => ({ s: cfg.offset * carril.largo, v: cfg.speed * carril.largo, largo: m.largo }),
    [carril, cfg.offset, cfg.speed, m.largo],
  )
  useEffect(() => {
    const lista = CARRILES.get(carril.clave) ?? []
    if (!lista.includes(yo)) lista.push(yo)
    CARRILES.set(carril.clave, lista)
    return () => {
      const l = CARRILES.get(carril.clave)
      if (l) CARRILES.set(carril.clave, l.filter((x) => x !== yo))
    }
  }, [carril.clave, yo])

  const freno = useRef(false)
  /** las luces del auto con su color de base, para apagarlas en los extremos */
  const luces = useRef<{ mat: THREE.MeshBasicMaterial; base: THREE.Color }[]>([])
  const fadeAnterior = useRef(-1)
  const fase = useMemo(() => cfg.offset * 17.3, [cfg.offset])
  useEffect(() => {
    const lista: { mat: THREE.MeshBasicMaterial; base: THREE.Color }[] = []
    group.current?.traverse((o) => {
      const mat = (o as THREE.Mesh).material as THREE.MeshBasicMaterial | undefined
      if (!(o as THREE.Mesh).isMesh || !mat || mat.type !== 'MeshBasicMaterial') return
      // los regueros ya se apagan solos por distancia
      if (mat.blending === THREE.AdditiveBlending) return
      lista.push({ mat, base: mat.color.clone() })
    })
    luces.current = lista
    fadeAnterior.current = -1
  }, [])

  useFrame((state, delta) => {
    const g = group.current
    if (!g) return
    if (QUIETO) {
      if (light.current) light.current.intensity = 0
      g.position.z = Z_START
      return
    }
    const tt = state.clock.elapsedTime
    const dt = Math.min(delta, 0.1)
    const v0 = cfg.speed * carril.largo

    // el de adelante: el mas cercano dando la vuelta al anillo
    let hueco = Infinity
    let vAdelante = 0
    for (const otro of CARRILES.get(carril.clave) ?? []) {
      if (otro === yo) continue
      const d = (((otro.s - yo.s) % carril.largo) + carril.largo) % carril.largo
      const h = d - otro.largo / 2 - yo.largo / 2
      if (h < hueco) {
        hueco = h
        vAdelante = otro.v
      }
    }
    let acc = Number.isFinite(hueco)
      ? aceleracionIDM(yo.v, v0, hueco, yo.v - vAdelante)
      : aceleracionIDM(yo.v, v0, 1e6, 0)

    /*
      El semaforo es un auto parado en la linea, para el que todavia no la paso. Con
      el amarillo frena solo el que llega a frenar comodo; el que ya esta encima
      sigue, que es lo que hace cualquiera y lo que el despeje del ciclo espera.
    */
    const luz = luzDe(via, tt)
    const trompa = yo.s + yo.largo / 2
    const aLaLinea = carril.freno - trompa
    if (luz !== 'verde' && aLaLinea > -0.3) {
      const llega = aLaLinea > (yo.v * yo.v) / (2 * IDM.b)
      if (luz === 'rojo' || llega) {
        acc = Math.min(acc, aceleracionIDM(yo.v, v0, aLaLinea + IDM.s0 * 0.85, yo.v))
      }
    }
    acc = Math.max(acc, -9)
    yo.v = Math.max(0, yo.v + acc * dt)
    yo.s += yo.v * dt
    if (yo.s >= carril.largo) yo.s -= carril.largo

    const z = carril.aZ(yo.s)
    g.position.z = z

    /*
      Las luces de freno se prenden al frenar y quedan prendidas mientras espera, y
      se apagan cuando arranca. Con un margen entre prender y apagar: sin el, un auto
      que regula la distancia a medio frenar las hacia titilar.
    */
    if (acc < -0.7 || yo.v < 0.3) freno.current = true
    else if (acc > -0.2 && yo.v > 0.6) freno.current = false
    const frenando = freno.current
    const rodando = THREE.MathUtils.clamp(yo.v / 2, 0, 1)

    /*
      El rebote de la suspension, LENTO. Estaba a 90 y 73 radianes por segundo:
      catorce rebotes por segundo, que a sesenta cuadros no se ve como un rebote
      sino como faros que tiemblan —el parpadeo del informe—. Un auto andando sobre
      pavimento roto cabecea una o dos veces por segundo, y apenas.
    */
    g.position.y = Math.sin(tt * 7.3 + fase) * 0.006 * rodando
    g.rotation.x = Math.sin(tt * 5.1 + fase) * 0.003 * rodando

    /*
      Y NO APARECEN NI DESAPARECEN DE GOLPE. El anillo tiene dos extremos y en uno
      de ellos el auto salta de punta a punta. El de la calle que viene de frente
      aparecia en -66 —en el fondo, a la vista, por el hueco entre los edificios
      del fondo— con los faros ya prendidos. Ahora las luces se encienden de a poco
      en los primeros metros y se apagan en los ultimos.
    */
    /*
      Solo el color: el grupo NUNCA se esconde. Los de contramano llevan una luz
      puntual adentro, y para three una luz que se esconde cambia la cantidad de luces
      de la escena, y con eso el programa de CADA material iluminado. La primera
      version escondia el auto al llegar al extremo y la prueba completa lo encontro:
      quince programas recompilados y un cuadro de 1,1 segundos.
    */
    const fade = Math.max(0, Math.min(1, yo.s / 16, (carril.largo - yo.s) / 16))
    if (Math.abs(fade - fadeAnterior.current) > 0.004) {
      fadeAnterior.current = fade
      for (const l of luces.current) l.mat.color.copy(l.base).multiplyScalar(fade)
    }

    /*
      DOC 12, G: EL SONIDO SIGUE AL AUTO. Cada cuadro, donde esta y a que velocidad va
      respecto de la camara; el motor de audio decide cuando arrancar la grabacion
      para que el golpe de agua caiga justo cuando pasa (ver `autoCerca`). Tambien los
      de la avenida, que cruzan de un lado al otro del parabrisas, lejos y bajito.
    */
    g.getWorldPosition(aqui)
    if (dt > 0 && antes.current && aqui.distanceToSquared(state.camera.position) < 60 * 60) {
      vel.copy(aqui).sub(antes.current).divideScalar(dt)
      rel.copy(aqui)
      state.camera.worldToLocal(rel)
      vel.applyQuaternion(inv.copy(state.camera.quaternion).invert())
      audio.autoCerca(clave, rel.x, rel.z, vel.x, vel.z, cfg.tipo === 'colectivo' || cfg.tipo === 'camioneta')
    }
    ;(antes.current ??= new THREE.Vector3()).copy(aqui)

    if (enAvenida) {
      for (const s of stop.current) s.visible = frenando
      return
    }

    const dist = Math.abs(z)
    const cerca = THREE.MathUtils.clamp(1 - dist / 22, 0, 1)

    if (light.current) {
      /*
        De 110 a 26. Un faro con 26 m de alcance apuntando a la cabina es, de lejos,
        la luz más fuerte que le llega: a tres metros daba 12 W/m², seis veces el
        presupuesto entero del interior. Con el albedo viejo no se notaba porque el
        tablero no devolvía nada; con el albedo real, cada auto que pasa lavaba la
        cabina entera. El barrido sigue estando, que es lo que vale: ahora pasa por
        encima del tablero en vez de encenderlo.
      */
      light.current.intensity = cerca * cerca * 26
    }

    // luces de freno: tres veces el brillo de la trasera, y el tercer stop
    for (const s of stop.current) s.visible = frenando
    /*
      El guiño: 1,4 Hz, que es el ritmo de un relé de verdad. Y SOLO llegando a la
      esquina, que es donde se pone: antes guiñaba la cuadra entera, ida y vuelta,
      un faro de giro titilando sin razon por todo el cuadro.
    */
    if (guina.current.length) {
      const cerca = aLaLinea < 28 && aLaLinea > -6
      const on = cerca && Math.sin(tt * 8.8) > 0
      for (const s of guina.current) s.visible = on
    }

    /*
      El reguero y el spray se APAGAN de lejos, y no por costo: de lejos no existen.
      El reguero es el faro devuelto por el agua que tenes delante, asi que a
      cincuenta metros lo que se ve es el faro y nada mas; y el spray solo se ve
      cuando hay un faro iluminandolo de cerca.
    */
    /*
      Y TAMPOCO EXISTEN PEGADOS A LA CAMARA.

      El reguero es la luz del faro devuelta por el agua que tenes DELANTE: para que
      se forme hace falta una tirada de asfalto entre la luz y vos. Con el auto al
      lado no hay tirada, y lo que se veia era una mancha blanca del tamano de media
      pantalla justo cuando pasa. Asi que ademas de apagarse de lejos se apaga de
      cerca, y queda mas fuerte a media distancia, que es donde de verdad se ve.
    */
    const ganas = cerca * cerca * Math.min(1, dist / 6)
    if (reguero.current) {
      const mat = reguero.current.material as THREE.MeshBasicMaterial
      mat.opacity = 0.62 * ganas
      reguero.current.visible = mat.opacity > 0.01
    }
    if (regueroRojo.current) {
      const mat = regueroRojo.current.material as THREE.MeshBasicMaterial
      mat.opacity = 0.5 * ganas * (frenando ? 1.7 : 1)
      regueroRojo.current.visible = mat.opacity > 0.01
    }
    if (spray.current) {
      spray.current.visible = ganas > 0.02 && rodando > 0
      if (spray.current.visible) {
        for (let i = 0; i < spray.current.children.length; i++) {
          const s = spray.current.children[i] as THREE.Sprite
          const mat = s.material as THREE.SpriteMaterial
          // respira: el agua que levanta una rueda no es una nube quieta
          const f = 0.7 + 0.3 * Math.sin(tt * 11 + i * 2.1)
          mat.opacity = 0.3 * ganas * f * Math.min(1, cfg.speed / 0.05)
          s.scale.set(m.ancho * 0.75 * f, m.ancho * 0.5 * f, 1)
        }
      }
    }
  })

  const esColectivo = cfg.tipo === 'colectivo'
  /** medio ancho util para colgar cosas de los costados */
  const lado = m.ancho / 2

  return (
    <group ref={group} position={[cfg.lane, 0, 0]}>
      {/*
        LA SILUETA, en tres cajas y no en una.

        Un vehiculo contra las luces de atras es un recorte negro, y un recorte negro
        de una sola caja se lee a ladrillo. Con el capo mas bajo que la cabina ya hay
        un perfil: dos escalones alcanzan para que el ojo diga "auto". El colectivo
        va al reves —una sola caja alta y larga— porque es lo que es.
      */}
      <mesh position={[0, m.alto * 0.3, 0]}>
        <boxGeometry args={[m.ancho, m.alto * 0.6, m.largo]} />
        <meshStandardMaterial color={cfg.color} roughness={0.32} metalness={0.6} />
      </mesh>
      <mesh position={[0, m.alto * (0.6 + m.cabina[1] / 2), m.largo * 0.04 * (esColectivo ? 0 : 1)]}>
        <boxGeometry
          args={[m.ancho * m.cabina[0], m.alto * m.cabina[1] * 2, m.largo * m.cabina[2]]}
        />
        <meshStandardMaterial color="#060608" roughness={0.2} metalness={0.5} />
      </mesh>

      {/* el colectivo: la tira de ventanillas encendidas, que es lo que lo nombra */}
      {esColectivo &&
        [-1, 1].map((s) => (
          <mesh
            key={`v${s}`}
            position={[s * (lado + 0.01), m.alto * 0.68, 0]}
            rotation={[0, s * Math.PI * 0.5, 0]}
          >
            <planeGeometry args={[m.largo * 0.92, m.alto * 0.22]} />
            <meshBasicMaterial
              map={VENTANILLAS}
              /*
                Tenue y frio. Un tubo fluorescente visto desde afuera, a traves de un
                vidrio empañado y bajo la lluvia, no es un cartel: es una tira apenas
                mas clara que la noche. Con el doble de brillo se leia a vidriera.
              */
              color={esc([0.85, 0.95, 1.2], NOCHE.fuentes)}
              transparent
              toneMapped={false}
            />
          </mesh>
        ))}

      {/* el taxi: el cartel del techo, lo unico amarillo de la calle */}
      {cfg.tipo === 'taxi' && (
        <mesh position={[0, m.alto * (0.6 + m.cabina[1] * 2) + 0.06, m.largo * 0.1]}>
          <boxGeometry args={[0.46, 0.12, 0.17]} />
          <meshBasicMaterial color={esc([5.2, 3.6, 0.5], NOCHE.fuentes)} toneMapped={false} />
        </mesh>
      )}

      {/* faros, siempre en el frente según hacia dónde va, con la separacion del tipo */}
      {[-1, 1].map((s) => (
        <mesh
          key={`h${s}`}
          position={[(s * m.faros) / 2, m.faroY, (facing * m.largo) / 2 + facing * 0.01]}
        >
          <sphereGeometry args={[0.085, 10, 8]} />
          <meshBasicMaterial color={esc([9.0, 8.2, 6.6], NOCHE.fuentes)} toneMapped={false} />
        </mesh>
      ))}

      {/* luces traseras */}
      {[-1, 1].map((s) => (
        <mesh
          key={`t${s}`}
          position={[(s * m.faros) / 2, m.colaY, (-facing * m.largo) / 2 - facing * 0.01]}
        >
          <boxGeometry args={[0.18, 0.1, 0.03]} />
          <meshBasicMaterial color={esc([6.0, 0.35, 0.18], NOCHE.fuentes)} toneMapped={false} />
        </mesh>
      ))}

      {/* luces de freno: las mismas posiciones, mucho mas fuertes, y el tercer stop */}
      {[-1, 1].map((s) => (
        <mesh
          key={`f${s}`}
          ref={(o) => {
            if (o) stop.current[s > 0 ? 1 : 0] = o
          }}
          visible={false}
          position={[(s * m.faros) / 2, m.colaY, (-facing * m.largo) / 2 - facing * 0.02]}
        >
          <boxGeometry args={[0.2, 0.12, 0.03]} />
          <meshBasicMaterial color={esc([22, 1.0, 0.4], NOCHE.fuentes)} toneMapped={false} />
        </mesh>
      ))}
      <mesh
        ref={(o) => {
          if (o) stop.current[2] = o
        }}
        visible={false}
        position={[0, m.alto * (0.6 + m.cabina[1] * 1.6), (-facing * m.largo) / 2 - facing * 0.02]}
      >
        <boxGeometry args={[0.3, 0.05, 0.02]} />
        <meshBasicMaterial color={esc([18, 0.8, 0.3], NOCHE.fuentes)} toneMapped={false} />
      </mesh>

      {/* el guiño, adelante y atras del mismo lado */}
      {cfg.guina !== undefined &&
        [1, -1].map((f, i) => (
          <mesh
            key={`g${f}`}
            ref={(o) => {
              if (o) guina.current[i] = o
            }}
            visible={false}
            position={[
              (cfg.guina! * (m.faros + 0.28)) / 2,
              f === 1 ? m.faroY : m.colaY,
              ((f * facing * m.largo) / 2) * 0.99,
            ]}
          >
            <boxGeometry args={[0.1, 0.1, 0.04]} />
            <meshBasicMaterial color={esc([12, 4.4, 0.3], NOCHE.fuentes)} toneMapped={false} />
          </mesh>
        ))}

      {/*
        EL REGUERO SOBRE EL ASFALTO, estirado hacia la camara.

        Va acostado en la calle, saliendo de los faros hacia adelante. Es un plano y
        no una luz: una luz de verdad sobre el asfalto daria un charco redondo, que es
        lo que da una superficie mate, y el asfalto mojado no es mate — devuelve la
        luz ESTIRADA en la direccion en que lo mirás. De ahi que el largo sea seis
        veces el ancho.
      */}
      <mesh
        ref={reguero}
        position={[0, 0.015, facing * (m.largo / 2 + 3.6)]}
        rotation={[-Math.PI / 2, 0, 0]}
      >
        <planeGeometry args={[m.faros + 0.9, 8]} />
        <meshBasicMaterial
          map={REGUERO}
          color={esc([1.5, 1.32, 1.0], NOCHE.fuentes)}
          transparent
          opacity={0}
          depthWrite={false}
          blending={THREE.AdditiveBlending}
          toneMapped={false}
        />
      </mesh>
      <mesh
        ref={regueroRojo}
        position={[0, 0.015, -facing * (m.largo / 2 + 2.6)]}
        rotation={[-Math.PI / 2, Math.PI, 0]}
      >
        <planeGeometry args={[m.faros + 0.5, 5.5]} />
        <meshBasicMaterial
          map={REGUERO}
          color={esc([1.6, 0.18, 0.1], NOCHE.fuentes)}
          transparent
          opacity={0}
          depthWrite={false}
          blending={THREE.AdditiveBlending}
          toneMapped={false}
        />
      </mesh>

      {/* el agua de las ruedas, dos manchas bajas detras de cada eje */}
      <group ref={spray} visible={false}>
        {[-1, 1].map((s) => (
          <sprite
            key={`s${s}`}
            position={[s * lado * 0.92, 0.3, (-facing * m.largo) / 2 + facing * 0.5]}
          >
            <spriteMaterial
              map={SPRAY}
              color={esc([1.1, 1.08, 1.0], NOCHE.fuentes)}
              transparent
              opacity={0}
              depthWrite={false}
              blending={THREE.AdditiveBlending}
              toneMapped={false}
            />
          </sprite>
        ))}
      </group>

      {headlight && (
        <pointLight
          ref={light}
          position={[0, m.faroY, (facing * m.largo) / 2 + facing * 0.6]}
          color="#ffe9c0"
          intensity={0}
          distance={26}
          decay={2}
        />
      )}
    </group>
  )
}

/* las texturas se arman UNA vez por pagina: son las mismas para los ocho vehiculos */
const REGUERO = /* @__PURE__ */ texturaReguero()
const SPRAY = /* @__PURE__ */ texturaSpray()
const VENTANILLAS = /* @__PURE__ */ texturaVentanillas()

/** Una persona con paraguas. De noche y con lluvia es una silueta y poco más. */
function Pedestrian({
  x,
  dir,
  speed,
  offset,
  umbrella,
}: {
  x: number
  dir: 1 | -1
  speed: number
  offset: number
  umbrella: string
}) {
  const group = useRef<THREE.Group>(null)

  useFrame((state) => {
    if (!group.current) return
    const t = state.clock.elapsedTime * speed + offset
    const p = ((t % 1) + 1) % 1
    group.current.position.z = dir === -1 ? 30 - p * 76 : -46 + p * 76
    // el balanceo de caminar: subibaja corto y rotación mínima
    const step = state.clock.elapsedTime * 5.5 + offset * 20
    group.current.position.y = Math.abs(Math.sin(step)) * 0.035
    group.current.rotation.z = Math.sin(step) * 0.025
  })

  return (
    <group ref={group} position={[x, 0, 0]} rotation={[0, dir === 1 ? 0 : Math.PI, 0]}>
      {/* cuerpo */}
      <mesh position={[0, 0.95, 0]}>
        <capsuleGeometry args={[0.17, 0.72, 4, 10]} />
        <meshStandardMaterial color="#08080b" roughness={0.95} />
      </mesh>
      {/* cabeza */}
      <mesh position={[0, 1.58, 0]}>
        <sphereGeometry args={[0.105, 14, 12]} />
        <meshStandardMaterial color="#0a0a0d" roughness={0.9} />
      </mesh>
      {/* piernas */}
      {[-1, 1].map((s) => (
        <mesh key={s} position={[s * 0.08, 0.3, 0]}>
          <capsuleGeometry args={[0.065, 0.42, 4, 8]} />
          <meshStandardMaterial color="#070709" roughness={0.95} />
        </mesh>
      ))}
      {/* paraguas: lo único que agarra color en toda la silueta */}
      <group position={[0.1, 1.75, 0]} rotation={[0.06, 0, -0.12]}>
        <mesh>
          <sphereGeometry args={[0.42, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2.4]} />
          <meshStandardMaterial color={umbrella} roughness={0.42} metalness={0.05} side={THREE.DoubleSide} />
        </mesh>
        <mesh position={[0, -0.26, 0]}>
          <cylinderGeometry args={[0.012, 0.012, 0.52, 6]} />
          <meshStandardMaterial color="#111" roughness={0.8} />
        </mesh>
      </group>
    </group>
  )
}

export function PassingTraffic() {
  /*
    En el nivel minimo de calidad (state/calidad.ts) la avenida se queda sin autos:
    son seis lejanos, desenfocados, y unas noventa llamadas de dibujo, que en una
    netbook es procesador que hace falta. Se pueden sacar y volver a poner sin que se
    recompile nada porque no llevan luces de verdad. Los de nuestra calle si (los de
    contramano), y esos no se tocan.
  */
  const conAvenida = useCalidad((s) => s.nivel > 0)
  /*
    OCHO VEHICULOS EN LA CALLE, Y NINGUNO IGUAL A OTRO.

    Velocidades distintas a proposito: con todas parecidas la calle late, porque los
    autos se cruzan siempre en el mismo lugar. Ahora que cada uno sigue al de
    adelante, el rapido que alcanza al lento se queda detras y la fila se arma sola,
    y en rojo esperan todos en la esquina: el par de luces rojas quietas en el cuadro
    ya no lo pone un auto elegido, lo pone el semaforo.
  */
  const cars = useMemo<CarCfg[]>(
    () => [
      // carril que se aleja: de estos se ven las traseras
      { tipo: 'auto', lane: -2.4, dir: -1, speed: 0.055, offset: 0.0, color: '#141822' },
      { tipo: 'taxi', lane: -2.4, dir: -1, speed: 0.042, offset: 0.46, color: '#0d0d10', guina: 1 },
      { tipo: 'auto', lane: -2.4, dir: -1, speed: 0.07, offset: 0.76, color: '#0f1a16' },
      { tipo: 'camioneta', lane: -2.4, dir: -1, speed: 0.036, offset: 0.28, color: '#1a1512' },
      // contramano: estos vienen de frente y barren el interior
      { tipo: 'auto', lane: -5.5, dir: 1, speed: 0.05, offset: 0.2, color: '#191a1f' },
      { tipo: 'colectivo', lane: -5.5, dir: 1, speed: 0.031, offset: 0.62, color: '#15161b' },
      { tipo: 'auto', lane: -5.5, dir: 1, speed: 0.063, offset: 0.9, color: '#101418' },
      { tipo: 'taxi', lane: -5.5, dir: 1, speed: 0.045, offset: 0.37, color: '#0d0d10' },
    ],
    [],
  )

  /*
    LA AVENIDA, QUE ESTABA VACIA (doc 09, E, segunda parte).

    Es lo que se ve por el parabrisas: una franja a veinticinco metros, justo en la
    ranura entre el tablero y el techo. Y estaba quieta. Ahora cruza el transito de
    la avenida cuando a nuestra calle le toca el rojo, de izquierda a derecha por la
    mano de aca y al reves por la de alla: faros y traseras que pasan de costado,
    desenfocados y repetidos en las gotas, que es la imagen de las tres referencias.

    Seis autos y ninguna luz de verdad: estan demasiado lejos para alumbrar la
    cabina, asi que no le suman un termino a cada material. Lo que suman son unas
    noventa llamadas de dibujo chicas, medidas abajo en el informe.
  */
  const avenida = useMemo<CarCfg[]>(
    () => [
      // mano de aca: van hacia la derecha (+x)
      { tipo: 'auto', lane: -3.4, dir: 1, speed: 0.075, offset: 0.1, color: '#121418', via: 'avenida' },
      { tipo: 'taxi', lane: -3.4, dir: 1, speed: 0.07, offset: 0.36, color: '#0d0d10', via: 'avenida' },
      { tipo: 'camioneta', lane: -3.4, dir: 1, speed: 0.06, offset: 0.78, color: '#161310', via: 'avenida' },
      // mano de alla: hacia la izquierda (-x)
      { tipo: 'auto', lane: 3.4, dir: -1, speed: 0.08, offset: 0.2, color: '#14161c', via: 'avenida' },
      { tipo: 'colectivo', lane: 3.4, dir: -1, speed: 0.055, offset: 0.62, color: '#15161b', via: 'avenida' },
      { tipo: 'auto', lane: 3.4, dir: -1, speed: 0.072, offset: 0.88, color: '#101418', via: 'avenida' },
    ],
    [],
  )

  /*
    LA GENTE CAMINA ENFRENTE, NO AL LADO. Punto 2 de la fase 3, decidido midiendo.

    Estaban en la vereda de este lado, a dos metros y medio de la puerta del
    acompañante. Desde el unico ojo que tiene la escena —el del conductor, con los
    topes de mirada que el proyecto permite— eso es casi exactamente ningun lado:
    proyectando sus recorridos enteros contra la camara, cuadro por cuadro y
    descontando lo que tapa el auto (el parabrisas no tapa: es transparente, y
    contarlo como opaco fue el primer error de esta medicion), aparecen en 20 de
    2.295 posiciones. Un uno por ciento del camino, por una rendija arriba a la
    derecha.

    Enfrente, a diecisiete metros, aparecen en 45 —mas del doble— y aparecen DONDE
    el documento las queria: "siluetas con paraguas que cruzan, recortadas contra
    las vidrieras". Las vidrieras estan ahi, de ese lado de la calle. Y a diecisiete
    metros el desenfoque de la lente las deshace, que es la otra condicion: lo que
    tiene que leerse es la silueta y el paraguas, no una cara.

    Cuatro y no cinco: la que quedaba suelta caminaba por el carril de los autos.
  */
  const people = useMemo(
    () => [
      { x: -8.6, dir: 1 as const, speed: 0.035, offset: 0.1, umbrella: '#1b1b24' },
      { x: -9.3, dir: -1 as const, speed: 0.028, offset: 0.55, umbrella: '#3a1420' },
      { x: -8.9, dir: -1 as const, speed: 0.041, offset: 0.82, umbrella: '#14222e' },
      { x: -10.0, dir: 1 as const, speed: 0.024, offset: 0.33, umbrella: '#2a2410' },
    ],
    [],
  )

  return (
    <group name="trafico">
      {cars.map((c, i) => (
        /*
          Solo dos gastan una luz de verdad, y son los de contramano: son los unicos
          cuyo faro entra por el parabrisas. Una luz puntual mas no es un objeto mas,
          es un termino mas en CADA material de la escena.
        */
        <PassingCar key={i} cfg={c} headlight={c.dir === 1 && i < 6} />
      ))}
      {/* el grupo girado noventa grados: el z de cada auto pasa a ser la x de la avenida */}
      <group position={[0, 0, -28]} rotation={[0, Math.PI / 2, 0]}>
        {conAvenida && avenida.map((c, i) => (
          <PassingCar key={i} cfg={c} headlight={false} />
        ))}
      </group>
      {GENTE && people.map((p, i) => <Pedestrian key={i} {...p} />)}
    </group>
  )
}
