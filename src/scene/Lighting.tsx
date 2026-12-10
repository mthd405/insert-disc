import { useFrame, useThree } from '@react-three/fiber'
import { useMemo, useRef } from 'react'
import * as THREE from 'three'
import { RectAreaLightUniformsLib } from 'three/examples/jsm/lights/RectAreaLightUniformsLib.js'
import { ponerEntornoCabina } from '../shaders/pbr'
import { CENTRO_CABINA, panelesCabina } from './entornoCabina'
import { useStore } from '../state/store'
import { NIEBLA } from './faroles'

/*
  Las luces de area necesitan dos tablas precomputadas (las LTC) que no vienen
  cargadas por defecto. Sin esto la luz existe pero no ilumina nada.
*/
RectAreaLightUniformsLib.init()

/**
 * Luz.
 *
 * De noche y bajo la lluvia casi no hay luz propia: todo lo que ilumina la cabina viene
 * de afuera y es prestado. Un farol de sodio naranja arriba a la izquierda, el cartel rojo
 * del hotel a la derecha, el rebote del asfalto mojado, y el display del stereo.
 * Nada de luces "de relleno": lo que no está iluminado tiene que quedar negro.
 */

/**
 * Los dos entornos de la escena, armados UNA VEZ al cargar.
 *
 * Por que viven acá y no donde se usan: hasta ahora el entorno de inspección lo
 * montaba el propio InspectView al entrar, y generar un mapa de entorno no es
 * gratis —hay que renderizar seis caras y después filtrarlas para cada nivel de
 * rugosidad—. Eso caía justo en el cuadro en que la cámara empezaba a moverse, y
 * era la mitad del tirón al cambiar de pose.
 *
 * Armarlos los dos al cargar y después solo intercambiar el puntero cuesta cero.
 */
export const ENTORNOS: {
  ciudad: THREE.Texture | null
  estudio: THREE.Texture | null
  /**
   * El entorno QUE VE EL INTERIOR. Es la ciudad de verdad más las franjas de luz de
   * las aberturas (ver `entornoCabina.ts`). Va aparte y no en `scene.environment`
   * porque ese es global: lo que entra por mi parabrisas no tiene por qué reflejarse
   * en el edificio de enfrente.
   */
  cabina: THREE.Texture | null
} = { ciudad: null, estudio: null, cabina: null }

/** la intensidad que le corresponde a cada uno */
/*
  El entorno de inspeccion va BAJO y lo compensan los materiales de la caja.

  El entorno es global: lo ve toda la escena. Puesto en 1.0, el set de producto
  —pensado para un objeto a 40 cm— tambien iluminaba el tablero, y la cabina entera
  se ponia azulada mientras mirabas un disco. En 0.5 el auto casi no se entera, y la
  caja recupera lo suyo porque su propio envMapIntensity sube: eso multiplica solo
  para ella.
*/
export const ENTORNO_FUERZA = { ciudad: 1.5, estudio: 0.32 }

/**
 * El entorno para mirar un disco en la mano.
 *
 * La ciudad de noche es casi negra, y un plástico brillante reflejando negro no se
 * ve como plástico: se ve como cartón pintado, porque no tiene nada que devolver.
 * Así que para esa pose se arma un set a mano, como haría un fotógrafo de producto,
 * con cada fuente puesta donde está algo del auto que de verdad alumbra.
 *
 * DICIEMBRE: REHECHO MIRANDO LA CAJA DE MONKEY ISLAND (thecurseofmonkeyisland.com).
 *
 * El set viejo eran tres paneles de bordes duros, grabados en un cubo de 8 bits: todo
 * lo que pasaba de 1 se recortaba, así que el plafón (2.4) y la franja del bisel (3.2)
 * llegaban iguales, y ninguno estaba DETRÁS de quien mira. De frente la caja no
 * reflejaba nada, y se veía plana. Lo que hace que la de Monkey Island se vea de foto
 * de producto es lo contrario: un set en HDR, con paneles de bordes suaves alrededor de
 * la cámara, para que la tapa se lleve un brillo apenas la inclinás, y fuentes chicas
 * detrás del objeto, que dibujan el contorno.
 *
 * Ahora:
 *   - plafón: arriba y un poco hacia atrás, cálido, el brillo grande de la tapa
 *   - ventanillas del conductor: dos paños fríos con el parante en el medio, justo
 *     donde apunta el reflejo de la caja en la mano; al inclinarla se ve pasar la
 *     ventana, y es lo que la ata al auto. En el vidrio de atrás, el farol de la
 *     vereda como un punto duro
 *   - la franja dura del bisel, la de siempre, ahora con su potencia real
 *   - el parabrisas, adelante, grande y frío
 *   - DOS CONTRALUCES finitos detrás de la caja: el farol de sodio a la izquierda y el
 *     cartel rojo del hotel a la derecha. Son los que prenden los cantos de color
 *     cuando la girás, como las luces de la caja de Monkey Island (caseRim), pero sin
 *     agregar ninguna luz a la escena: una luz más la paga cada píxel del cuadro,
 *     esto se paga una vez al cargar
 *   - el rebote de la pierna, abajo y adelante, muy tenue
 *   - y un fondo que no es negro: piso apenas cálido, techo apenas frío
 *
 * LAS POTENCIAS SON ALTAS Y LOS PAÑOS CHICOS, A PROPÓSITO. De frente un acrílico
 * refleja el 4 % de lo que tiene adelante: con paños de potencia 1 el reflejo no
 * existe. El brillo del reflejo depende de la potencia; lo que el paño le suma a la luz
 * difusa de la tapa, de la potencia por el tamaño. Paños chicos y fuertes dan reflejos
 * que se ven sin lavar el papel, que es lo que hace un fotógrafo con sus tiras de luz
 * (la caja de Monkey Island usa paños de hasta 30).
 *
 * Se filtra con PMREM desde el arranque (ver la nota de la sonda: un cubo crudo con una
 * franja finita se muestrea en escalones).
 */
function bordeSuave() {
  /* un paño de softbox: pleno en el medio y cayendo hacia el borde, no un rectángulo */
  const n = 64
  const d = new Uint8Array(n * n * 4)
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const u = Math.abs(((i + 0.5) / n) * 2 - 1)
      const v = Math.abs(((j + 0.5) / n) * 2 - 1)
      const s = (x: number) => {
        const t = Math.min(1, Math.max(0, (x - 0.6) / 0.4))
        return 1 - t * t * (3 - 2 * t)
      }
      const k = (j * n + i) * 4
      d[k] = d[k + 1] = d[k + 2] = Math.round(s(u) * s(v) * 255)
      d[k + 3] = 255
    }
  const t = new THREE.DataTexture(d, n, n, THREE.RGBAFormat)
  t.colorSpace = THREE.NoColorSpace
  t.magFilter = t.minFilter = THREE.LinearFilter
  t.needsUpdate = true
  return t
}

function armarEstudio(gl: THREE.WebGLRenderer) {
  const sc = new THREE.Scene()
  const desechar: { dispose(): void }[] = []
  const suave = bordeSuave()
  const plano = new THREE.PlaneGeometry(1, 1)
  desechar.push(suave, plano)

  /** un paño mirando al centro, en la dirección `dir`, a diez metros */
  const pano = (color: string, potencia: number, ancho: number, alto: number, dir: [number, number, number], duro = false) => {
    const m = new THREE.MeshBasicMaterial({
      color: new THREE.Color(color).multiplyScalar(potencia),
      map: duro ? null : suave,
      side: THREE.DoubleSide,
      toneMapped: false,
    })
    desechar.push(m)
    const p = new THREE.Mesh(plano, m)
    p.position.set(...dir).normalize().multiplyScalar(10)
    p.scale.set(ancho, alto, 1)
    p.lookAt(0, 0, 0)
    sc.add(p)
  }

  // el fondo: un degradé casi negro, para que ningún ángulo devuelva un agujero
  const cielo = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    vertexShader: 'varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader:
      'varying vec3 vP; void main(){ float y = normalize(vP).y; gl_FragColor = vec4(mix(vec3(0.03, 0.02, 0.014), vec3(0.03, 0.036, 0.05), smoothstep(-0.4, 0.9, y)), 1.0); }',
  })
  const esfera = new THREE.SphereGeometry(30, 48, 24)
  desechar.push(cielo, esfera)
  sc.add(new THREE.Mesh(esfera, cielo))

  // plafón: arriba y hacia atrás, el brillo ancho de la tapa
  pano('#ffcf96', 12, 2.4, 1.3, [-0.2, 0.8, 0.55])
  /*
    Las dos ventanillas del conductor, con el parante B en el medio.

    Medido con la caja en la mano: la pose la tiene girada treinta grados hacia la
    izquierda, así que su reflejo no va hacia atrás sino abajo a la izquierda, entre
    (−0.87, −0.15, 0.47) arriba de la tapa y (−0.78, −0.41, 0.47) abajo, y el mouse lo
    mueve unos diez grados. Ahí está, de verdad, la ventanilla del conductor vista
    desde la altura del pecho. Los paños bajan hasta −0.2 para que, quieta, la caja
    agarre la ventana en su tercio de arriba; al inclinarla el brillo sube o baja, y
    el parante pasa como una barra oscura entre los dos vidrios.
  */
  pano('#9fb4d0', 3.2, 4.4, 4.6, [-0.95, 0.04, 0.3])
  pano('#9fb4d0', 2.7, 4.0, 4.4, [-0.68, 0.04, 0.74])
  // y en el de atrás, el farol de la vereda: un punto duro que corre al moverla
  pano('#ffd7a0', 26, 0.35, 0.35, [-0.72, -0.08, 0.66], true)
  // la franja dura del farol de la esquina: la que dibuja el bisel de 0,35 mm
  pano('#fff2e0', 14, 0.25, 6.4, [-0.97, 0.38, -0.14], true)
  // el parabrisas, adelante: grande y frío
  pano('#7fa6d8', 0.85, 11, 6, [0, 0.12, -1])
  // los contraluces: sodio a la izquierda, el cartel del hotel a la derecha
  pano('#ffb066', 12, 0.4, 5.5, [-0.72, 0.1, -0.7])
  pano('#ff5a48', 10, 0.4, 4.2, [0.8, 0.22, -0.55])
  // la ventanilla del acompañante, tibia del mismo cartel
  pano('#ffb4a0', 0.35, 3.2, 2.2, [0.85, 0.3, 0.42])
  // el rebote de la pierna, abajo y adelante
  pano('#ffd2a8', 0.22, 9, 4, [0.05, -0.7, 0.7])

  const pmrem = new THREE.PMREMGenerator(gl)
  const rt = pmrem.fromScene(sc, 0, 0.1, 40, { size: 256 })
  pmrem.dispose()
  for (const d of desechar) d.dispose()
  return rt.texture
}

/**
 * Sonda de entorno: captura la ciudad una vez y la usa como reflejo para todos los
 * materiales. Es lo que hace que el tablero y la caja del CD devuelvan los neones de
 * verdad en vez de un gris plano. Se captura una sola vez porque la ciudad no cambia
 * lo suficiente como para pagar seis renders por frame.
 */
function EnvironmentProbe() {
  const gl = useThree((s) => s.gl)
  const scene = useThree((s) => s.scene)
  const frames = useRef(0)
  const done = useRef(false)

  const { rt, cam, rtCabina, camCabina, paneles } = useMemo(() => {
    // 512 y no 256: con el interior a rugosidad baja, el reflejo del cartel se ve
    // con forma, y a 256 esa forma llegaba como una mancha.
    const rt = new THREE.WebGLCubeRenderTarget(512, {
      generateMipmaps: true,
      minFilter: THREE.LinearMipmapLinearFilter,
    })
    const cam = new THREE.CubeCamera(0.2, 120, rt)
    cam.position.set(0, 1.1, -0.2)

    /*
      El segundo cubo: el mismo mundo pero con las franjas de las aberturas puestas.
      Se captura desde el centro de la cabina y a la altura de los ojos, que es desde
      donde se ven los reflejos que importan.

      `near` arranca en 0.02 y no en 0.2: los paneles están a dos metros, pero el
      tablero y el volante están a treinta centímetros, y si el cubo los recorta el
      interior se refleja a sí mismo con agujeros.
    */
    const rtCabina = new THREE.WebGLCubeRenderTarget(256, {
      generateMipmaps: true,
      minFilter: THREE.LinearMipmapLinearFilter,
    })
    const camCabina = new THREE.CubeCamera(0.02, 60, rtCabina)
    camCabina.position.copy(CENTRO_CABINA)
    return { rt, cam, rtCabina, camCabina, paneles: panelesCabina() }
  }, [])

  useFrame(() => {
    if (done.current) return
    frames.current++
    // esperamos unos frames a que todo esté construido y las texturas subidas
    if (frames.current < 25) return
    const prev = scene.environment
    scene.environment = null
    /*
      EL TRAFICO NO ENTRA EN LA SONDA (doc 09, E).

      La sonda se saca UNA vez, en el cuadro 25, y lo que este en la calle en ese
      momento queda en los reflejos para siempre. Los autos se mueven: el que pasaba
      por la sonda dejaba sus faros y sus traseras congelados sobre el tablero, un par
      de luces que no correspondian a nada que se viera afuera. Lo que se mueve se
      saca de la foto y el reflejo queda con lo que no se mueve, que es lo que la sonda
      puede representar sin mentir.
    */
    /*
      Se esconden las MALLAS, no el grupo: los faros de los autos son luces puntuales,
      y esconder una luz cambia la cuenta de luces de la escena y obliga a recompilar
      todos los materiales. Las luces se quedan donde estan pero en cero: en el cuadro
      25 el colectivo de contramano pasa justo al lado, y su faro tambien quedaba en
      la foto.
    */
    const escondidas: THREE.Object3D[] = []
    const apagadas: [THREE.Light, number][] = []
    scene.getObjectByName('trafico')?.traverse((o) => {
      if ((o as THREE.Light).isLight) {
        apagadas.push([o as THREE.Light, (o as THREE.Light).intensity])
        ;(o as THREE.Light).intensity = 0
      } else if (((o as THREE.Mesh).isMesh || (o as THREE.Sprite).isSprite) && o.visible) {
        o.visible = false
        escondidas.push(o)
      }
    })
    cam.update(gl, scene)
    scene.environment = rt.texture
    // Ojo con este numero: la sonda captura la ciudad ENTERA, asi que cada vez que
    // se agrega algo brillante afuera, el interior se aclara solo. Con la vidriera
    // nueva, 0.95 pintaba de naranja hasta el techo.
    /*
      Sube de 0.5 a 1.35.

      Antes el entorno era un relleno que habia que contener, porque ADEMAS estaban
      las luces de la ciudad metiendose en la cabina: entre las dos cosas el interior
      se lavaba. Ahora las luces se quedan afuera y el entorno es la fuente principal
      del interior, que es como funciona de verdad un auto de noche: lo que ves del
      tablero es el reflejo de la calle, no la calle iluminandolo.

      Ronda 9: de 1.5 a 0.7, por lo mismo que bajaron todas las demas potencias. El
      albedo del interior subio treinta y tres veces al pasar a valores reales, asi
      que todo lo que lo ilumina tiene que bajar en la misma proporcion o la cabina
      sale beige. El entorno baja menos que las luces directas a proposito: es la
      fuente que mejor cuenta la forma, porque llega de todos lados y deja que cada
      curva devuelva la parte de calle que le toca.
    */
    scene.environmentIntensity =
      typeof window !== 'undefined' && new URLSearchParams(location.search).has('env')
        ? parseFloat(new URLSearchParams(location.search).get('env')!)
        : 0.7
    // la escena queda a mano desde la consola del navegador: sirve para medir cosas
    // sin tener que agregar codigo cada vez
    if (import.meta.env.DEV && typeof window !== 'undefined') {
      ;(window as unknown as Record<string, unknown>).__scene = scene
    }
    ENTORNOS.ciudad = rt.texture

    /*
      Segunda pasada: las franjas de las aberturas entran a la escena, se captura el
      cubo de la cabina, y salen. Dura seis renders y se hace una sola vez.

      Que las franjas estén EN LA ESCENA y no en un set aparte es lo que hace que el
      interior refleje la ciudad de verdad detrás de ellas, en vez de un estudio de
      fotografía que reemplaza la calle.
    */
    scene.add(paneles)
    camCabina.update(gl, scene)
    scene.remove(paneles)
    for (const o of escondidas) o.visible = true
    for (const [l, i] of apagadas) l.intensity = i

    /*
      Y se filtra con PMREM.

      Un cubo crudo como `envMap` funciona, pero three lo muestrea por niveles de
      mipmap, y un mipmap es un promedio de caja: no tiene nada que ver con cómo se
      desparrama un reflejo según la rugosidad. Con una franja finita sobre un fondo
      negro eso se nota muchísimo — la franja se corta en escalones en las superficies
      rugosas y desaparece en las medias — y además la parte difusa queda mal, que es
      justo la que hace de relleno. PMREM precalcula el desparramo real para cada
      rugosidad. Se paga una vez, al cargar.
    */
    const pmrem = new THREE.PMREMGenerator(gl)
    pmrem.compileCubemapShader()
    const envCabina = pmrem.fromCubemap(rtCabina.texture).texture
    pmrem.dispose()
    ENTORNOS.cabina = envCabina
    ponerEntornoCabina(envCabina)

    if (!ENTORNOS.estudio) ENTORNOS.estudio = armarEstudio(gl)
    if (prev && prev !== ENTORNOS.estudio && prev !== ENTORNOS.ciudad) prev.dispose?.()
    done.current = true
    // en desarrollo se puede volver a sacar la sonda despues de mover algo de la
    // calle, para medir cuanto le cambia al interior sin recargar la pagina
    if (import.meta.env.DEV && typeof window !== 'undefined') {
      ;(window as unknown as Record<string, unknown>).__resondear = () => {
        done.current = false
        frames.current = 24
      }
    }
  })

  return null
}

/** El display del stereo tira su propia luz sobre el tablero y la palanca. */
function HeadUnitGlow() {
  const light = useRef<THREE.PointLight>(null)
  const power = useStore((s) => s.power)
  const playing = useStore((s) => s.playing)

  useFrame((state) => {
    if (!light.current) return
    const t = state.clock.elapsedTime
    // Un display alumbra el tablero que tiene AL LADO, no el auto entero. Con el
    // equipo en el centro del tablero y el apoyabrazos a 30 cm, cualquier valor por
    // encima de 0.1 pinta de verde la consola, la tapa y la palanca. Ya me paso dos
    // veces: es el error mas facil de cometer con una luz puntual en un espacio chico.
    /*
      Baja otra vez, de 0.055 a 0.032. Con el disco puesto el display se delataba
      como un manchon verde sobre la consola y el tunel —el "glow sin sentido" del
      informe—, y un display de un equipo de los 90 no alumbra: se ve EL, y a lo sumo
      se le adivina el reflejo en el plastico de al lado. El alcance tambien se acorta
      a 22 cm para que no llegue ni a la palanca.
    */
    const target = power ? (playing ? 0.032 : 0.024) : 0
    // el display de un equipo viejo no es estable, late apenas
    const flick = power ? 1 + Math.sin(t * 7.3) * 0.03 + Math.sin(t * 23.1) * 0.015 : 1
    light.current.intensity += (target * flick - light.current.intensity) * 0.08
  })

  // La posicion sigue al equipo, que se mudo al hueco de verdad del tablero. Un
  // comentario JSX no puede ir entre atributos: ahi adentro lo que se espera es un
  // atributo, y `{/* ... */}` se lee como uno mal escrito.
  return (
    <pointLight
      ref={light}
      position={[0.09, 0.48, -0.41]}
      color="#4fe39a"
      intensity={0}
      distance={0.22}
      decay={2}
    />
  )
}

/**
 * El plafón del techo.
 *
 * Es la única luz propia del auto y funciona como en uno de verdad: tenue, cálida,
 * cae desde arriba y adelante, y no alcanza para iluminar la cabina entera — apenas
 * te deja leer lo que tenés en la mano y deja el resto en penumbra. Esa penumbra es
 * el punto: un interior de noche bien iluminado se ve a escenario.
 *
 * Se prende sola al mirar un disco, que es lo que uno hace de verdad, y queda prendida
 * si además tocás el plafón.
 */
function DomeLight() {
  const light = useRef<THREE.PointLight>(null)
  const dome = useStore((s) => s.dome)
  const view = useStore((s) => s.view)
  const openDrawer = useStore((s) => s.openDrawer)
  // se prende sola cuando vas a buscar un disco o cuando lo tenés en la mano:
  // es exactamente el momento en que uno estira la mano y toca el plafón
  const on = dome || view === 'inspect' || openDrawer !== null

  useFrame((_, dt) => {
    if (!light.current) return
    // una lamparita de plafón tarda un instante en llegar a su brillo, no es un LED
    const k = 1 - Math.pow(0.0005, dt)
    light.current.intensity += ((on ? 0.17 : 0) - light.current.intensity) * k
  })

  return (
    <pointLight
      ref={light}
      /*
        A ras del techo DE ESTE auto. Estaba a 1.345 m, que era el techo del proxy;
        en el Jaguar el techo esta a 0.95 y la luz quedaba literalmente afuera, arriba
        de la chapa. Por eso el CD en la mano salia negro.
      */
      position={[-0.1, 0.9, 0.1]}
      color="#ffcf96"
      intensity={0}
      distance={1.7}
      decay={2}
    />
  )
}

/*
  TODAS LAS POTENCIAS BAJAN ENTRE TRES Y CUATRO VECES EN LA RONDA 9, Y NO ES GUSTO.

  Es la consecuencia aritmética de haber corregido el albedo del interior. Lo que se
  ve de una superficie difusa es albedo / pi por la irradiancia que le llega. El
  tablero pasó de un albedo de 0,0015 —"#050507", negro absoluto— a 0,05, que es el
  5 % de reflectancia que mide de verdad un plástico negro de auto: treinta y tres
  veces más. Con las mismas luces, la cabina salía treinta y tres veces más clara, y
  en la captura se veía exactamente así: un tablero beige parejo.

  El presupuesto, ahora que el albedo es correcto: la suma de todas las fuentes sobre
  el tablero tiene que rondar los 2 W/m², y los picos no pasar de 10. Con 0,05 de
  albedo eso deja el tablero en 0,03 de radiancia, que después del mapeo de tonos es
  el gris oscuro apenas legible de la referencia.
*/
/*
  ---------------------------------------------------------------------------
  LAS TRES LUCES DE AREA APUNTABAN HACIA AFUERA DEL AUTO.

  Encontrado en el pulido de la ronda 9, mirando por que la cara del tablero —la de
  las rejillas— quedaba casi negra contra el render de Cycles, donde se lee entera.

  Una RectAreaLight de three ilumina hacia su -Z LOCAL. Eso no esta documentado de
  forma obvia y es facil de errar; sale de leer LTC_Evaluate, que descarta el pixel
  cuando `dot(lightNormal, P - lightPos) < 0` con lightNormal = cross(v1, v2) = -Z.

  Con eso, las rotaciones que tenian:

    parabrisas  rot X -0.72   ->  emite hacia (0, -0.66, -0.75): abajo y ADELANTE
    ventanilla izquierda (x -0.7)  rot Y  +PI/2  ->  emite hacia -X: a la calle
    ventanilla derecha   (x +0.72) rot Y  -PI/2  ->  emite hacia +X: a la calle

  O sea que las tres estaban iluminando la calle y el capo, no la cabina. Lo poco que
  llegaba al interior era por el mapa de entorno, no por ellas. Puestas al derecho, el
  tablero recibe la luz que le corresponde y la cara frontal deja de ser un agujero
  negro.
*/
export function Lighting() {
  return (
    <>
      {/*
        La neblina de lluvia. El color es el del cielo cerca del horizonte, no un gris
        neutro: así los edificios lejanos se funden con las nubes en vez de recortarse
        contra ellas.
      */}
      <fogExp2 attach="fog" args={['#15110e', NIEBLA]} />

      {/*
        El cielo nublado de una ciudad de noche nunca es negro: es naranja sucio.
        Los valores son bajos a propósito. Un interior de auto de noche está casi
        a oscuras: lo único que entra es lo que se cuela por los vidrios. Subir el
        ambiente "para que se vea" es exactamente lo que delata un render.
      */}
      {/*
        Ni hemisférica ni ambiente.
        
        Las dos se fueron cuando entró la luz horneada. Una luz ambiente es una
        mentira: aclara todo por igual, incluido el fondo de la guantera y la cara de
        abajo del tablero, que en un auto de noche están negras. El lightmap hace el
        trabajo bien, con rebotes de verdad calculados en Cycles.

        Queda una hemisférica mínima, casi homeopática, solo para los objetos que NO
        están horneados: las cajas de CD, que se mueven, y el disco en la mano. Sin
        ella esos salen en negro absoluto en cuanto se alejan de una luz.
      */}
      <hemisphereLight args={['#1b2436', '#2a160c', 0.022]} />

      {/*
        ACA ESTABAN EL FAROL DE SODIO Y EL REBOTE DEL ASFALTO, Y SE FUERON.

        No porque sobraran: porque estaban DOS VECES. Las dos están en
        blender/lib/luces.py, que es la lista que hornea el lightmap, y además
        estaban acá como luces de verdad. Una luz contada dos veces no se ve como una
        luz más fuerte, se ve como una cabina lavada: el relleno sube parejo y los
        negros se van, que es exactamente lo que pasaba.

        Es el mismo error que la ronda pasada encontró en el farol —que estaba
        horneado y encima era una puntual con 26 m de alcance— y que había quedado a
        medio arreglar: se le bajó el alcance en vez de sacarla.

        La regla queda escrita: lo que está en luces.py NO va acá. Lo que va acá es lo
        que el horneado no puede dar — lo que se mueve (los faros que pasan, el
        plafón, el display) y lo que necesita BRILLO ESPECULAR, que es el trabajo de
        las tres luces de área de abajo.
      */}

      {/*
        La luz que entra por el parabrisas, como luz de AREA.

        Es la pieza que faltaba para que el interior se lea sin post. Una luz puntual
        deja sobre el tablero un punto de brillo; una luz de area deja una FRANJA, y
        esa franja, al estirarse sobre una superficie curva, es lo que cuenta la
        curvatura. Es el mismo motivo por el que un fotografo de autos usa paneles
        largos y no flashes: lo que dibuja la chapa es el reflejo de algo largo.

        Y es lo que de verdad pasa: por el parabrisas no entra una lamparita, entra un
        rectangulo de calle iluminada de metro y medio por medio metro. Ponerla
        justo en el plano del vidrio, mirando hacia adentro, es copiar la situacion.

        La intensidad es baja a proposito: el trabajo es el brillo especular, no
        aclarar la cabina. El relleno ya lo da el lightmap.
      */}
      <rectAreaLight
        position={[0, 0.74, -0.47]}
        /* -2.42 y no -0.72: emite hacia abajo y HACIA ATRAS, o sea hacia el tablero
           y el conductor. Ver la nota de arriba. */
        rotation={[-2.42, 0, 0]}
        width={1.45}
        height={0.4}
        color="#ffb066"
        /*
          0.42, y la historia de este número es la historia de la ronda.

          Primero estaba en 3.4, después bajó a 0.85 con la corrección de albedo, y
          después subió a 2.4 cuando las luces de área salieron del horneado. Todo
          eso se hizo con la luz APUNTANDO A LA CALLE: lo poco que llegaba al interior
          venía rebotado, así que había que subirla mucho para que se notara algo.

          Puesta al derecho ilumina el tablero de frente, que es lo que corresponde, y
          con 2.4 la cabina se veía a mediodía. 0.42 la deja donde tiene que estar: la
          cara del tablero se lee entera y los rincones siguen negros.

          Se queda en el navegador y no en el lightmap porque es la única que puede
          dar BRILLO ESPECULAR, que es lo que dibuja la curva del tablero y ningún
          lightmap guarda.
        */
        intensity={0.42}
      />
      {/*
        La segunda, por la ventanilla del conductor: angosta, alta y mas fria. Es la
        que deja el filo de luz en el canto izquierdo del tablero y en el aro del
        volante, que es el borde que mas cerca tenes y el que mas forma cuenta.
      */}
      <rectAreaLight
        position={[-0.7, 0.74, 0.1]}
        /* esta esta a la IZQUIERDA del conductor, asi que tiene que emitir hacia +X */
        rotation={[0, -Math.PI / 2, 0]}
        width={0.75}
        height={0.3}
        color="#9fc0e8"
        intensity={0.22}
      />

      {/*
        La tercera, por la ventanilla del acompañante. Es la más tenue de las tres y
        está del lado del cartel del hotel, así que es cálida. Hace poco en el cuadro
        —entra casi de canto— pero es la que le da el filo al borde derecho del
        tablero y al canto de la guantera, que sin ella se funden con el negro.
      */}
      <rectAreaLight
        position={[0.72, 0.74, 0.05]}
        /* y esta a la derecha, asi que emite hacia -X */
        rotation={[0, Math.PI / 2, 0]}
        width={0.75}
        height={0.3}
        color="#ffc2a8"
        intensity={0.11}
      />

      <HeadUnitGlow />
      <DomeLight />
      <EnvironmentProbe />
    </>
  )
}
