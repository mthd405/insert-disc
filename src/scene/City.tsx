import { MeshReflectorMaterial } from '@react-three/drei'
import { useFrame } from '@react-three/fiber'
import { useMemo, useRef } from 'react'
import * as THREE from 'three'
import { buildingFacade, neonSign } from '../shaders/textures'
import { luzDe, type Luz } from './semaforo'
import { FILA, FILA_ALTO, FILA_BRAZO, FILA_POSTE_X, NIEBLA, PARED, type FarolDePared as FarolDeParedT } from './faroles'

/**
 * La ciudad del otro lado del vidrio.
 *
 * Está estacionado contra el cordón de la derecha, así que la calle queda a la izquierda
 * y la vereda a la derecha. Adelante, a unos 28 metros, cruza una avenida: eso es lo que
 * llena el parabrisas de luces desenfocadas, que es el encuadre de las referencias.
 *
 * Casi nada de esto es una luz real. Son materiales emisivos que el bloom convierte en
 * halos. Las luces de verdad son cuatro y están donde se notan: los dos faroles de sodio
 * más cercanos, el cartel rojo y los faros del tráfico.
 */

const SODIO = '#ff8c2a'

/**
 * ===========================================================================
 * CUANTA CALLE LLEGA AL OJO
 * ===========================================================================
 *
 * "Afuera bajaria mucho la intensidad de la luz. Se tiene que ver un poco mas de
 * noche afuera. Ahora como que veo mucho los lugares."
 *
 * Lo medi antes de tocar nada, en luminancia lineal, sobre la captura de la cabina:
 *
 *     zona                   media       p99
 *     vidriera izquierda     0.241      0.881
 *     por el parabrisas      0.118      1.000   <- recortado a blanco puro
 *     tablero                0.0060     0.099
 *     puerta del conductor   0.0030     0.029
 *
 * O sea que la calle venia CUARENTA VECES mas brillante que el tablero: mas de cinco
 * pasos de diafragma. Con esa diferencia el ojo no tiene opcion, se va afuera, y la
 * cabina —que es donde pasa la escena— queda de recorte. Y el p99 del parabrisas
 * clavado en 1.000 quiere decir que habia pixeles en blanco puro: nada delata mas
 * rapido que una noche no es una noche.
 *
 * POR QUE SON TRES FACTORES Y NO UNO. Bajar todo por igual no es lo que hace la
 * noche: la noche es CONTRASTE. Lo que desaparece es la materia —las paredes, las
 * veredas, las vidrieras, la gente— y lo que queda son los puntos de luz. Un
 * multiplicador unico apaga las dos cosas a la vez, y lo que queda es la misma escena
 * con menos exposicion: se lee a dia nublado con el brillo bajo, no a noche.
 *
 *   lugares  las superficies grandes encendidas: vidrieras, ventanas de los
 *            edificios, el fondo de los carteles. Son las que te dicen DONDE estas,
 *            y son las que estaban de mas. Bajan fuerte.
 *   fuentes  lo que ES una luz: el bulbo del farol, los tubos de neon, el semaforo.
 *            Bajan poco, porque tienen que seguir siendo lo unico que se lee.
 *   luces    las luces de verdad que alumbran la calle. Bajan parejo con la materia
 *            que alumbran.
 *
 * Se mueven desde la barra de direcciones (?lugares= ?fuentes= ?luces=) para medir
 * sin recompilar.
 *
 * OJO CON LA SONDA DE ENTORNO: `scene.environment` se captura de ESTA ciudad (ver
 * `EnvironmentProbe` en Lighting.tsx), asi que bajar la calle baja tambien lo que
 * ilumina la cabina. Se compensa alla con `environmentIntensity`, y la compensacion
 * esta medida: la cabina se queda donde estaba.
 */
const num = (clave: string, porDefecto: number) => {
  if (typeof window === 'undefined') return porDefecto
  const v = parseFloat(new URLSearchParams(location.search).get(clave) ?? '')
  return Number.isFinite(v) ? v : porDefecto
}

export const NOCHE = {
  lugares: num('lugares', 0.2),
  fuentes: num('fuentes', 0.5),
  luces: num('luces', 0.35),
}

/** escala un color escrito como tres numeros, que es como van los emisivos aca */
const esc = (c: readonly number[], k = 1) =>
  c.map((v) => v * k) as unknown as THREE.ColorRepresentation


/**
 * El cielo. Una noche nublada sobre una ciudad grande nunca es negra: las nubes bajas
 * devuelven el naranja de miles de faroles de sodio. Ese resplandor sucio sobre el
 * horizonte es la mitad de la atmósfera de la escena y sale gratis.
 */
function NightSky() {
  const tex = useMemo(() => {
    const c = document.createElement('canvas')
    c.width = 4
    c.height = 256
    const ctx = c.getContext('2d')!
    const g = ctx.createLinearGradient(0, 0, 0, 256)
    g.addColorStop(0, '#020308') // cenit
    g.addColorStop(0.5, '#05060b')
    g.addColorStop(0.78, '#0f0c0a')
    g.addColorStop(0.92, '#1d1510') // la panza naranja de las nubes
    g.addColorStop(1, '#0c0908')
    ctx.fillStyle = g
    ctx.fillRect(0, 0, 4, 256)
    const t = new THREE.CanvasTexture(c)
    t.colorSpace = THREE.SRGBColorSpace
    return t
  }, [])

  return (
    <mesh renderOrder={-1}>
      <sphereGeometry args={[170, 24, 18]} />
      <meshBasicMaterial map={tex} side={THREE.BackSide} fog={false} depthWrite={false} />
    </mesh>
  )
}

function Asphalt() {
  return (
    // 200 m y no 120: la calle sigue pasando la avenida, hasta la fila de faroles (doc 11)
    <mesh position={[-2.4, -0.01, -10]} rotation={[-Math.PI / 2, 0, 0]}>
      <planeGeometry args={[90, 200]} />
      {/*
        El asfalto mojado es lo que dice "está lloviendo" sin mostrar una sola gota:
        los faroles y los faros se estiran hacia abajo en un reguero.
        `mirror` es la mezcla del reflejo — en 0 el material no refleja nada y la calle
        queda negra, que es justamente lo que no queremos.
      */}
      {/*
        El reflejo del asfalto renderiza la escena entera otra vez. A 512 costaba casi
        un tercio del frame para algo que despues pasa por el desenfoque de la lente,
        por la bruma del parabrisas y por el grano: a 256 no se distingue.
      */}
      <MeshReflectorMaterial
        resolution={256}
        mixBlur={0.85}
        mixStrength={10}
        blur={[300, 90]}
        depthScale={0.9}
        minDepthThreshold={0.25}
        maxDepthThreshold={1.2}
        color="#090a0d"
        metalness={0.55}
        roughness={0.42}
        mirror={0.62}
      />
    </mesh>
  )
}

/** Charcos: el agua no cubre parejo, se junta donde el asfalto está hundido. */
function Puddles() {
  const spots = useMemo(
    () =>
      [
        [-2.0, -4.5, 2.6, 1.3],
        [-4.6, -13.0, 3.4, 1.6],
        [-1.4, -21.0, 2.2, 1.1],
        [0.2, -8.0, 1.6, 0.9],
        [-5.8, -30.0, 3.0, 1.4],
      ] as const,
    [],
  )
  return (
    <group>
      {spots.map(([x, z, w, h], i) => (
        <mesh
          key={i}
          position={[x, 0.004, z]}
          rotation={[-Math.PI / 2, 0, i * 0.7]}
          scale={[w, h, 1]}
        >
          <circleGeometry args={[1, 24]} />
          <meshStandardMaterial
            color="#0b0d12"
            roughness={0.04}
            metalness={0.95}
            transparent
            opacity={0.75}
          />
        </mesh>
      ))}
    </group>
  )
}

function Sidewalk() {
  return (
    <group>
      {/* vereda derecha, la del auto. Mojada pero no espejo: la baldosa absorbe */}
      <mesh position={[3.4, 0.07, -10]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[4.6, 200]} />
        <meshStandardMaterial color="#070809" roughness={0.42} metalness={0.3} />
      </mesh>
      {/* cordón, con la pintura amarilla gastada del lado de la calle */}
      <mesh position={[1.12, 0.035, -10]}>
        <boxGeometry args={[0.2, 0.14, 200]} />
        <meshStandardMaterial color="#0e0f12" roughness={0.72} />
      </mesh>
      <mesh position={[1.018, 0.04, -10]} rotation={[0, Math.PI / 2, 0]}>
        <planeGeometry args={[120, 0.1]} />
        <meshStandardMaterial color="#6b5a28" roughness={0.95} transparent opacity={0.42} />
      </mesh>
      {/* vereda de enfrente */}
      <mesh position={[-9.5, 0.07, -10]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[5, 200]} />
        <meshStandardMaterial color="#070809" roughness={0.42} metalness={0.3} />
      </mesh>
      <mesh position={[-7.1, 0.035, -10]}>
        <boxGeometry args={[0.2, 0.14, 200]} />
        <meshStandardMaterial color="#0e0f12" roughness={0.72} />
      </mesh>
      {/* línea divisoria de carriles, despintada */}
      {Array.from({ length: 24 }).map((_, i) => (
        <mesh key={i} position={[-4.1, 0.005, -46 + i * 4]} rotation={[-Math.PI / 2, 0, 0]}>
          <planeGeometry args={[0.12, 1.8]} />
          <meshStandardMaterial color="#5a5648" roughness={0.9} transparent opacity={0.3} />
        </mesh>
      ))}
    </group>
  )
}

function Building({
  position,
  size,
  seed,
  rotY = 0,
}: {
  position: [number, number, number]
  size: [number, number, number]
  seed: number
  rotY?: number
}) {
  // Una ventana mide lo mismo en todos los edificios, así que la cantidad sale de las
  // medidas: ~3.4 m de ancho por departamento, ~2.9 m por piso. Si no, los edificios
  // chicos parecen maquetas y los grandes parecen papel cuadriculado.
  const tex = useMemo(
    () => buildingFacade(seed, Math.max(3, Math.round(size[2] / 3.4)), Math.max(4, Math.round(size[1] / 2.9))),
    [seed, size],
  )

  return (
    <group position={position} rotation={[0, rotY, 0]}>
      {/*
        La fachada va en TODO el bloque, no solo en la cara que mira a la calle: desde el
        asiento se ven las medianeras y los costados, y una cara gris lisa convierte el
        edificio en una caja de cartón. `map` le da masa al muro y `emissiveMap` prende
        las ventanas; con un basic material las luces quedaban flotando sin edificio detrás.
      */}
      <mesh>
        <boxGeometry args={size} />
        {/*
          El muro va casi negro a propósito.

          En las tres referencias del cliente afuera no se ven edificios: se ven
          PUNTOS DE LUZ en la oscuridad. Un muro que se lee delata la escala del
          modelo y arruina la profundidad. Bajando el color del mapa y subiendo
          el emisivo, lo único que sobrevive al desenfoque son las ventanas
          encendidas, que es lo que de verdad se ve desde adentro de un auto.
        */}
        <meshStandardMaterial
          map={tex.map}
          color="#2a2c33"
          emissiveMap={tex.emissive}
          emissive="#ffffff"
          emissiveIntensity={1.9 * NOCHE.lugares}
          roughness={0.96}
        />
      </mesh>
      {/* el tanque de agua y la sala de máquinas en la terraza: rompe la silueta plana */}
      <mesh position={[size[0] * 0.1, size[1] / 2 + 0.9, size[2] * 0.15]}>
        <boxGeometry args={[size[0] * 0.3, 1.8, size[2] * 0.25]} />
        <meshStandardMaterial color="#0a0b10" roughness={0.95} />
      </mesh>
    </group>
  )
}

function Streetlight({ z, lit = false, brazo = 1.42 }: { z: number; lit?: boolean; brazo?: number }) {
  // el brazo va recto de la punta del poste a la lampara, sea del largo que sea
  const dx = -brazo
  const dy = 6.55 - 6.8
  const largo = Math.hypot(dx, dy) + 0.15
  return (
    <group position={[1.35, 0, z]}>
      <mesh position={[0, 3.4, 0]}>
        <cylinderGeometry args={[0.055, 0.08, 6.8, 10]} />
        <meshStandardMaterial color="#0a0a0c" roughness={0.9} />
      </mesh>
      {/* el brazo hacia la calle */}
      <mesh position={[dx / 2, 6.8 + dy / 2 + 0.05, 0]} rotation={[0, 0, Math.PI / 2 + Math.atan2(dy, dx)]}>
        <cylinderGeometry args={[0.045, 0.045, largo, 8]} />
        <meshStandardMaterial color="#0a0a0c" roughness={0.9} />
      </mesh>
      {/* la lámpara */}
      <mesh position={[-brazo, 6.5, 0]} rotation={[0, 0, 0.2]}>
        <capsuleGeometry args={[0.16, 0.42, 4, 12]} />
        {/* color por encima de 1: el buffer es de punto flotante, y es lo unico que
            sobrevive al ACES y hace que el bloom arranque de verdad */}
        <meshBasicMaterial color={esc([6.5, 3.0, 0.9], NOCHE.fuentes)} />
      </mesh>
      {/*
        El alcance baja de 26 m a 10. El farol esta justo encima del auto, y con 26 m
        de alcance su luz entraba a la cabina y la pintaba de naranja parejo: la
        "barra de luz" del canto del tablero y el lavado de todo el interior salian
        de aca. Y era doble contabilidad, porque ESTE MISMO farol ya esta horneado en
        el lightmap, con rebotes de verdad. A 10 m sigue iluminando la vereda y el
        asfalto mojado debajo suyo, que es su trabajo, y deja de iluminar el interior
        por segunda vez.
      */}
      {lit && (
        <pointLight
          position={[-brazo, 6.3, 0]}
          color={SODIO}
          intensity={60 * NOCHE.luces}
          distance={10}
          decay={2}
        />
      )}
    </group>
  )
}

/*
  ===========================================================================
  DOC 11, PUNTO 1: UN FAROL QUE SE LEE COMO FAROL
  ===========================================================================

  Los de la fila de la calle que sigue (ver scene/faroles.ts). Lo que hace que un
  farol se lea como farol a cincuenta metros y desenfocado no es la lampara —es un
  punto— sino tres cosas alrededor:

    - la cabeza con forma: una carcasa oscura y, ABAJO, la lente encendida. La luz
      sale para abajo, no para todos lados como una bola;
    - el charco de luz que deja en el piso, que es lo que dice que alumbra la calle;
    - y la fila entera, igual cada doce metros, achicandose hacia el punto de fuga.

  El charco es un disco aditivo sobre el asfalto con caida suave, no una luz de
  verdad: seis pointLight mas obligan a recompilar todos los materiales iluminados y
  cada una cuesta en cada pixel de la ciudad. El disco cuesta su area.
*/
/*
  La niebla, a mano: un material aditivo con la niebla de three se suma con el color
  de la niebla encima, o sea que pinta un rectangulo marron en el aire. Aca se apaga
  con la misma curva que todo lo demas y no agrega nada.
*/
const charcoVert = /* glsl */ `
uniform float uNiebla;
varying vec2 vUv;
varying float vNiebla;
void main(){
  vUv = uv * 2.0 - 1.0;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  float d = uNiebla * length(mv.xyz);
  vNiebla = exp(-d * d);
  gl_Position = projectionMatrix * mv;
}
`
const charcoFrag = /* glsl */ `
uniform vec3 uColor;
varying vec2 vUv;
varying float vNiebla;
void main(){
  float r2 = dot(vUv, vUv);
  // gaussiana recortada: centro fuerte, borde que se pierde sin linea
  float a = exp(-r2 * 3.2) * (1.0 - smoothstep(0.75, 1.0, r2));
  gl_FragColor = vec4(uColor * a * vNiebla, 1.0);
}
`
/*
  La luz de un farol de pared sobre su propia pared: el abanico. Arriba de la lampara
  un resplandor corto; abajo un cono que se abre y se apaga hacia el piso. Es la forma
  que dice "aca hay una lampara colgada de la pared" aunque la lampara misma sea un
  disco desenfocado. Las medidas van en metros: uSize es el plano, uLampY la altura de
  la lampara medida desde el centro del plano.
*/
const abanicoFrag = /* glsl */ `
uniform vec3 uColor;
uniform vec2 uSize;
uniform float uLampY;
varying vec2 vUv;
varying float vNiebla;
void main(){
  vec2 q = vUv * 0.5 * uSize - vec2(0.0, uLampY);
  float dy = max(-q.y, 0.0);
  float ancho = 0.3 + dy * 0.7;
  float vertical = q.y < 0.0 ? exp(-dy * 0.5) : exp(-q.y * q.y * 5.0);
  float a = exp(-q.x * q.x / (ancho * ancho)) * vertical + 0.6 * exp(-dot(q, q) * 4.0);
  float borde = (1.0 - smoothstep(0.75, 1.0, abs(vUv.x))) * (1.0 - smoothstep(0.85, 1.0, abs(vUv.y)));
  gl_FragColor = vec4(uColor * a * borde * vNiebla, 1.0);
}
`

function materialAditivo(frag: string, uniforms: Record<string, THREE.IUniform>) {
  return new THREE.ShaderMaterial({
    vertexShader: charcoVert,
    fragmentShader: frag,
    uniforms: { uNiebla: { value: NIEBLA }, ...uniforms },
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    polygonOffset: true,
    polygonOffsetFactor: -2,
  })
}
const color3 = (c: readonly number[], k: number) => new THREE.Color(c[0] * k, c[1] * k, c[2] * k)

function FarolLejano({ z }: { z: number }) {
  const charco = useMemo(() => materialAditivo(charcoFrag, { uColor: { value: color3([1.5, 0.62, 0.15], NOCHE.luces) } }), [])
  const largo = FILA_BRAZO + 0.1
  return (
    <group position={[FILA_POSTE_X, 0, z]}>
      <mesh position={[0, FILA_ALTO / 2 + 0.15, 0]}>
        <cylinderGeometry args={[0.06, 0.09, FILA_ALTO + 0.3, 8]} />
        <meshStandardMaterial color="#0a0a0c" roughness={0.9} />
      </mesh>
      {/* el brazo, apenas subiendo hacia la calle, como los de las avenidas */}
      <mesh position={[largo / 2, FILA_ALTO + 0.22, 0]} rotation={[0, 0, Math.PI / 2 - 0.08]}>
        <cylinderGeometry args={[0.045, 0.045, largo, 6]} />
        <meshStandardMaterial color="#0a0a0c" roughness={0.9} />
      </mesh>
      {/* la cabeza: carcasa oscura alargada... */}
      <mesh position={[FILA_BRAZO, FILA_ALTO + 0.08, 0]}>
        <boxGeometry args={[0.78, 0.16, 0.34]} />
        <meshStandardMaterial color="#121214" roughness={0.6} metalness={0.3} />
      </mesh>
      {/*
        ...y la lente encendida colgando abajo: un casco de vidrio y no un plano. Desde
        el auto se la mira casi de canto, y un plano de canto mide medio pixel.
      */}
      <mesh position={[FILA_BRAZO, FILA_ALTO, 0]} scale={[0.34, 0.11, 0.15]} rotation={[Math.PI, 0, 0]}>
        <sphereGeometry args={[1, 14, 6, 0, Math.PI * 2, 0, Math.PI / 2]} />
        {/*
          Sin niebla y fuerte. A 60 m la niebla exponencial se comia dos tercios de la
          lente, y el desenfoque reparte una fuente de dos pixeles en un disco de
          veinte: lo que quedaba era una raya naranja apenas mas clara que el fondo.
          La fuente misma no se apaga con la distancia; lo que la niebla le agrega es
          el halo, y eso lo pone el pase de aire.
        */}
        <meshBasicMaterial color={esc([26, 11.5, 3.0], NOCHE.fuentes)} side={THREE.DoubleSide} fog={false} />
      </mesh>
      {/* el charco de luz en el asfalto, un poco hacia la calle */}
      <mesh position={[FILA_BRAZO + 0.3, 0.02, 0]} rotation={[-Math.PI / 2, 0, 0]} material={charco}>
        <planeGeometry args={[9, 9]} />
      </mesh>
    </group>
  )
}

/*
  Un farol de pared (ver PARED en scene/faroles.ts): brazo corto, sombrerete oscuro y
  el vidrio encendido abajo; su abanico en la fachada y su charco en la vereda. Va
  mirando a la calle, o sea hacia +x, colgado de la fachada de enfrente.
*/
function FarolDePared({ en: [x, y, z], giro, piso }: FarolDeParedT) {
  const ALTO = 5
  const abanico = useMemo(
    () =>
      materialAditivo(abanicoFrag, {
        uColor: { value: color3([0.95, 0.4, 0.1], NOCHE.luces) },
        uSize: { value: new THREE.Vector2(5, ALTO) },
        // el plano va del piso a ALTO, la lampara a y - 0.1
        uLampY: { value: y - 0.1 - ALTO / 2 },
      }),
    [y],
  )
  const charco = useMemo(() => materialAditivo(charcoFrag, { uColor: { value: color3([1.1, 0.46, 0.11], NOCHE.luces) } }), [])
  return (
    <group position={[x, 0, z]} rotation={[0, giro, 0]}>
      {/* el brazo, saliendo de la pared, y la placa donde se atornilla */}
      <mesh position={[0.3, y + 0.12, 0]}>
        <boxGeometry args={[0.6, 0.04, 0.04]} />
        <meshStandardMaterial color="#0a0a0c" roughness={0.9} />
      </mesh>
      <mesh position={[0.03, y + 0.1, 0]}>
        <boxGeometry args={[0.05, 0.26, 0.16]} />
        <meshStandardMaterial color="#0a0a0c" roughness={0.9} />
      </mesh>
      {/* el sombrerete */}
      <mesh position={[0.55, y + 0.06, 0]}>
        <coneGeometry args={[0.2, 0.14, 4]} />
        <meshStandardMaterial color="#111113" roughness={0.6} metalness={0.3} />
      </mesh>
      {/* el vidrio encendido, sin niebla por lo mismo que la lente de la fila */}
      <mesh position={[0.55, y - 0.1, 0]}>
        <cylinderGeometry args={[0.1, 0.075, 0.26, 10]} />
        <meshBasicMaterial color={esc([22, 9.8, 2.5], NOCHE.fuentes)} fog={false} />
      </mesh>
      {/* el abanico sobre la fachada, apenas despegado */}
      <mesh position={[0.02, ALTO / 2, 0]} rotation={[0, Math.PI / 2, 0]} material={abanico}>
        <planeGeometry args={[5, ALTO]} />
      </mesh>
      {/* el charco en el piso de abajo */}
      <mesh position={[1.2, piso, 0]} rotation={[-Math.PI / 2, 0, 0]} material={charco}>
        <planeGeometry args={[4.5, 4.5]} />
      </mesh>
    </group>
  )
}

/**
 * La vidriera de enfrente, y el farol de la vereda de la izquierda.
 *
 * Son la fuente grande y cercana que faltaba. En la foto de referencia el parabrisas
 * esta lleno de luz porque hay algo brillante a pocos metros, y mi calle solo tenia
 * luces chicas y lejanas: por mas que subiera el bloom, no habia de donde sacar luz.
 *
 * Clave: van SIN pointLight. Son geometria emisiva y nada mas.
 *
 * Una luz de verdad aca entraria por el parabrisas y volveria a lavar el tablero de
 * naranja, que es justo el problema que costo tres iteraciones arreglar. Lo que se
 * necesita no es que iluminen la cabina: se necesita que esten BRILLANTES EN EL
 * CUADRO, para que el bloom las esparza y, sobre todo, para que la pelicula de agua
 * del parabrisas las disperse. El brillo del vidrio sale de ahi, no de la calle.
 */
function Vidriera({ position, size, color, scale = 1, rotY = 0 }: {
  position: [number, number, number]
  size: [number, number]
  color: [number, number, number]
  scale?: number
  rotY?: number
}) {
  return (
    <group position={position} rotation={[0, rotY, 0]}>
      {/* el vidrio iluminado */}
      <mesh>
        <planeGeometry args={size} />
        <meshBasicMaterial color={esc(color, scale * NOCHE.lugares)} />
      </mesh>
      {/* el marco, que la recorta y le da escala de local */}
      <mesh position={[0, 0, -0.04]}>
        <planeGeometry args={[size[0] + 0.3, size[1] + 0.3]} />
        <meshStandardMaterial color="#0a0a0c" roughness={0.9} />
      </mesh>
      {/*
        Lo que hay ADENTRO del local.

        Sin esto es un rectangulo blanco recortado y se lee a caja de luz. Lo que
        convierte una mancha brillante en una vidriera son las cosas oscuras que se
        recortan contra ella: los montantes del vidrio, las estanterias del fondo, el
        mostrador, alguien parado. Son siluetas negras y nada mas —a esta distancia y
        con el desenfoque no hace falta un modelo— pero rompen el plano y le dan
        profundidad a la zona mas brillante del cuadro.
      */}
      {[-0.32, 0.32].map((f) => (
        <mesh key={f} position={[size[0] * f, 0, 0.01]}>
          <planeGeometry args={[0.06, size[1]]} />
          <meshStandardMaterial color="#09090b" roughness={0.9} />
        </mesh>
      ))}
      {/* estanterias del fondo */}
      {[-0.26, 0.04, 0.3].map((f, i) => (
        <mesh key={i} position={[0, size[1] * f, 0.012]}>
          <planeGeometry args={[size[0] * 0.82, 0.055 + i * 0.015]} />
          <meshStandardMaterial color="#0b0b0d" roughness={0.9} />
        </mesh>
      ))}
      {/* el mostrador */}
      <mesh position={[size[0] * 0.08, -size[1] * 0.38, 0.014]}>
        <planeGeometry args={[size[0] * 0.55, size[1] * 0.2]} />
        <meshStandardMaterial color="#09090b" roughness={0.9} />
      </mesh>
      {/* alguien adentro, atendiendo */}
      <mesh position={[-size[0] * 0.21, -size[1] * 0.12, 0.016]}>
        <capsuleGeometry args={[size[0] * 0.052, size[1] * 0.3, 3, 8]} />
        <meshStandardMaterial color="#08080a" roughness={0.95} />
      </mesh>
    </group>
  )
}

/*
  LOS NEONES NO PARPADEAN MAS (doc 09, E).

  Habia dos "tubos cansados" —HOTEL y FARMACIA— que se apagaban de golpe con un
  producto de senos. Tres problemas: el corte era de un cuadro (se leia a error de
  render, no a tubo), el HOTEL se apagaba pero la luz roja que alumbra su pared
  seguia prendida, y con el desenfoque y el agua del vidrio el parpadeo llegaba a la
  cabina como un latido en el bloom. Un neon que falla es un detalle de cine cuando
  se lo puede mirar; detras de un parabrisas mojado es ruido.

  Y LOS DE LA VEREDA DE ENFRENTE ESTABAN ADENTRO DE LA PARED. El cartel se rota para
  mirar hacia -X, que es la calle vista desde la vereda de la derecha; FARMACIA y
  LOTERIA, en la de la izquierda, quedaban mirando para adentro del edificio y diez
  centimetros detras de la fachada. Un plano de una sola cara visto de atras no se
  dibuja: no existian. Ahora cada uno mira a la calle desde su vereda.
*/
function Neon({
  text,
  color,
  position,
  scale = 1,
}: {
  text: string
  color: string
  position: [number, number, number]
  scale?: number
}) {
  const tex = useMemo(() => neonSign(text, color), [text, color])
  const izquierda = position[0] < 0
  return (
    <mesh position={position} rotation={[0, izquierda ? Math.PI / 2 : -Math.PI / 2, 0]} scale={scale}>
      <planeGeometry args={[2.4, 0.9]} />
      <meshBasicMaterial map={tex} color={esc([3.4, 3.4, 3.4], NOCHE.fuentes)} transparent />
    </mesh>
  )
}

/**
 * El cartel cercano. Es la fuente que le faltaba al interior.
 *
 * El problema que resuelve: la cabina se ve a blockout porque sus superficies no
 * reflejan nada. Y no reflejan nada porque afuera no hay nada lo bastante grande,
 * cercano y brillante como para dejar un reflejo con forma. Las luces de la calle
 * son chicas y estan a veinte metros: en un tablero devuelven un punto, y un punto
 * no cuenta una curvatura. Lo que cuenta una curvatura es una franja larga, y para
 * tener una franja hace falta una fuente ANCHA y CERCA.
 *
 * Va SIN pointLight, a proposito. Si fuera una luz de verdad volveria a lavar el
 * interior de naranja difuso, que es el problema que veniamos de sacar. Lo unico que
 * hace es estar brillante en el lugar correcto para que la sonda de entorno lo
 * capture: a partir de ahi, cada superficie con rugosidad baja lo devuelve sola,
 * estirado segun su forma. Eso es un reflejo especular y es lo que hace que un canto
 * se lea como canto.
 *
 * Los tubos son barras horizontales con separacion: un cartel de neon no es un panel
 * parejo, y esa estructura se ve en el reflejo. Un rectangulo liso se delata.
 */
/*
  DOC 10, B1: EL CARTEL DEL KIOSCO SE LEIA COMO UN COLECTIVO.

  El de arriba del puesto de diarios tenia tres tubos iguales, horizontales, sobre una
  caja oscura mas ancha que alta, a diez metros y detras del retrovisor. Desenfocado
  por la lente y por el agua eso es exactamente la fila de ventanillas encendidas de un
  colectivo con la cola en sombra: nadie podia decir que era. Lo que hace que un neon se
  lea como neon aunque este borroso es que sus tubos dibujan LETRAS —trazos de largo
  distinto, verticales y curvas— y no franjas parejas.

  Asi que ese cartel ahora dice KIOSCO en tubo: el texto trazado (no relleno) con el
  grosor de un tubo, sobre la misma caja oscura. El area encendida queda parecida a la
  de los tres tubos, asi que la sonda de entorno —para eso estaba el cartel— sigue
  recibiendo la misma luz.
*/
function texturaDeNeon(texto: string, aspecto: number) {
  const c = document.createElement('canvas')
  c.width = 1024
  c.height = Math.round(1024 / aspecto)
  const ctx = c.getContext('2d')!
  ctx.clearRect(0, 0, c.width, c.height)
  let tam = c.height * 0.86
  ctx.font = `700 ${tam}px "Arial Narrow", "Helvetica Neue", Arial, sans-serif`
  const ancho = ctx.measureText(texto).width
  if (ancho > c.width * 0.92) {
    tam *= (c.width * 0.92) / ancho
    ctx.font = `700 ${tam}px "Arial Narrow", "Helvetica Neue", Arial, sans-serif`
  }
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.lineJoin = 'round'
  ctx.lineCap = 'round'
  ctx.strokeStyle = '#fff'
  ctx.lineWidth = tam * 0.085
  ctx.strokeText(texto, c.width / 2, c.height * 0.54)
  const t = new THREE.CanvasTexture(c)
  t.anisotropy = 4
  return t
}

function CartelCerca({
  position,
  size,
  color,
  rotY = -Math.PI / 2,
  poste = false,
  letrero,
}: {
  position: [number, number, number]
  size: [number, number]
  color: [number, number, number]
  rotY?: number
  /** un pie desde la vereda hasta la caja, para los que estan parados en el piso */
  poste?: boolean
  /** si lo tiene, los tubos dibujan esta palabra en vez de franjas */
  letrero?: string
}) {
  const [w, h] = size
  const tubos = Math.max(3, Math.round(h / 0.22))
  const neon = useMemo(() => (letrero ? texturaDeNeon(letrero, w / h) : null), [letrero, w, h])
  const piso = -position[1] + 0.07
  const abajo = -(h + 0.26) / 2
  return (
    <group position={position} rotation={[0, rotY, 0]}>
      {poste && (
        <>
          <mesh position={[0, (piso + abajo) / 2, -0.1]}>
            <boxGeometry args={[0.12, abajo - piso, 0.12]} />
            <meshStandardMaterial color="#0a0a0c" roughness={0.8} />
          </mesh>
          <mesh position={[0, piso + 0.04, -0.1]}>
            <boxGeometry args={[0.5, 0.08, 0.36]} />
            <meshStandardMaterial color="#0a0a0c" roughness={0.8} />
          </mesh>
          {/* la caja tiene cuerpo: un cartel de pie no es un plano */}
          <mesh position={[0, 0, -0.16]}>
            <boxGeometry args={[w + 0.26, h + 0.26, 0.18]} />
            <meshStandardMaterial color="#09090b" roughness={0.85} />
          </mesh>
        </>
      )}
      {/* la caja del cartel, que lo recorta contra la pared */}
      <mesh position={[0, 0, -0.06]}>
        <planeGeometry args={[w + 0.26, h + 0.26]} />
        <meshStandardMaterial color="#09090b" roughness={0.9} />
      </mesh>
      {/* el fondo encendido, mas apagado que los tubos. Detras de un letrero va casi
          negro: un panel parejo encendido detras de las letras vuelve a ser un
          rectangulo de luz, que es lo que habia que sacar */}
      <mesh>
        <planeGeometry args={[w, h]} />
        <meshBasicMaterial color={esc(color, (neon ? 0.05 : 0.26) * NOCHE.lugares)} />
      </mesh>
      {neon && (
        <mesh position={[0, 0, 0.015]}>
          <planeGeometry args={[w, h]} />
          {/* al 55 %: el trazo de las letras tiene mas area encendida que los tres tubos
              y a pleno florecia en un solo manchon donde no se leia ninguna letra */}
          <meshBasicMaterial map={neon} color={esc(color, NOCHE.fuentes * 0.55)} transparent alphaTest={0.02} />
        </mesh>
      )}
      {/* los tubos */}
      {!neon && Array.from({ length: tubos }, (_, i) => {
        const y = (i / (tubos - 1) - 0.5) * (h - 0.1)
        return (
          <mesh key={i} position={[0, y, 0.015]}>
            <planeGeometry args={[w * 0.9, 0.055]} />
            <meshBasicMaterial color={esc(color, NOCHE.fuentes)} />
          </mesh>
        )
      })}
    </group>
  )
}

/**
 * El puesto de diarios del cordon. Una caja oscura de chapa con techito; lo unico
 * encendido es la vitrina del frente, que es el cartel que tiene delante.
 */
function PuestoDeDiarios({ position }: { position: [number, number, number] }) {
  const [ancho, alto, fondo] = [2.4, 2.3, 1.7]
  return (
    <group position={position}>
      <mesh position={[0, alto / 2 + 0.07, -fondo / 2 - 0.05]}>
        <boxGeometry args={[ancho, alto, fondo]} />
        <meshStandardMaterial color="#060607" roughness={0.9} />
      </mesh>
      <mesh position={[0, alto + 0.12, -fondo / 2 - 0.05]}>
        <boxGeometry args={[ancho + 0.3, 0.08, fondo + 0.4]} />
        <meshStandardMaterial color="#060607" roughness={0.85} />
      </mesh>
    </group>
  )
}

/**
 * Las tres luces del semaforo. Antes era un solo circulo rojo, clavado, y encima
 * del lado de atras de la caja —mirando a la avenida, tapado por la caja misma
 * para quien venia por esta calle—. Ahora miran a nuestra calle y son el
 * reloj de `semaforo.ts`, el mismo que obedecen los autos. Las apagadas no son
 * negras: un vidrio de color sin lampara atras igual devuelve algo de la calle.
 */
function Lamparas() {
  const mats = useRef<(THREE.MeshBasicMaterial | null)[]>([])
  const colores = useMemo(
    () => ({
      rojo: [new THREE.Color(...(esc([7.0, 0.5, 0.25], NOCHE.fuentes) as unknown as [number, number, number])), new THREE.Color('#160605')],
      amarillo: [new THREE.Color(...(esc([7.0, 3.4, 0.3], NOCHE.fuentes) as unknown as [number, number, number])), new THREE.Color('#140c03')],
      verde: [new THREE.Color(...(esc([0.3, 5.0, 2.4], NOCHE.fuentes) as unknown as [number, number, number])), new THREE.Color('#03110a')],
    }),
    [],
  )
  const orden = ['rojo', 'amarillo', 'verde'] as const
  const anterior = useRef<Luz | null>(null)
  useFrame((state) => {
    const luz = luzDe('calle', state.clock.elapsedTime)
    if (luz === anterior.current) return
    anterior.current = luz
    orden.forEach((k, i) => {
      const m = mats.current[i]
      if (m) m.color.copy(colores[k][k === luz ? 0 : 1])
    })
  })
  return (
    <>
      {orden.map((k, i) => (
        <mesh key={k} position={[0, 4.78 - i * 0.18, -0.01]}>
          <circleGeometry args={[0.065, 16]} />
          <meshBasicMaterial
            ref={(m) => {
              mats.current[i] = m
            }}
            color={colores[k][1]}
          />
        </mesh>
      ))}
    </>
  )
}

/** La avenida que cruza adelante: es la que llena el parabrisas de luces. */
function CrossAvenue() {
  return (
    <group position={[0, 0, -28]}>
      <mesh position={[-4, 0.002, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[120, 14]} />
        <meshStandardMaterial color="#07080b" roughness={0.45} metalness={0.5} />
      </mesh>
      {/* el semaforo de nuestra calle, que cambia con el mismo reloj que los autos */}
      <group position={[1.6, 0, 7]}>
        <mesh position={[0, 2.4, 0]}>
          <cylinderGeometry args={[0.05, 0.06, 4.8, 8]} />
          <meshStandardMaterial color="#0a0a0c" roughness={0.9} />
        </mesh>
        <mesh position={[0, 4.6, -0.12]}>
          <boxGeometry args={[0.22, 0.6, 0.2]} />
          <meshStandardMaterial color="#0c0c0e" roughness={0.85} />
        </mesh>
        <Lamparas />
      </group>
    </group>
  )
}

export function City() {
  const buildings = useMemo(
    () =>
      [
        // vereda derecha, pegados al auto
        { position: [7.5, 9, -6] as [number, number, number], size: [6, 18, 14] as [number, number, number], seed: 11 },
        /*
          Los cuatro edificios de las esquinas se cortan en la avenida (doc 09, E).
          Estaban metidos hasta dos metros —y el de la derecha, doce— adentro de la
          calzada de la avenida. Con la avenida vacia no se notaba; con autos
          cruzandola, los autos salian de adentro de una pared.
        */
        { position: [7.5, 7, -17] as [number, number, number], size: [6, 14, 7.6] as [number, number, number], seed: 23 },
        { position: [8, 12, -46.2] as [number, number, number], size: [7, 24, 19.6] as [number, number, number], seed: 31 },
        { position: [7.5, 6, 14] as [number, number, number], size: [6, 12, 20] as [number, number, number], seed: 47 },
        // vereda de enfrente
        { position: [-15, 10, -9.6] as [number, number, number], size: [7, 20, 22.8] as [number, number, number], seed: 59, rotY: Math.PI },
        { position: [-15, 7.5, -46.6] as [number, number, number], size: [7, 15, 22] as [number, number, number], seed: 67, rotY: Math.PI },
        { position: [-15, 9, 16] as [number, number, number], size: [7, 18, 20] as [number, number, number], seed: 73, rotY: Math.PI },
        // el fondo, pasando la avenida
        { position: [4, 16, -62] as [number, number, number], size: [16, 32, 10] as [number, number, number], seed: 83, rotY: Math.PI / 2 },
        { position: [-18, 13, -60] as [number, number, number], size: [14, 26, 10] as [number, number, number], seed: 97, rotY: Math.PI / 2 },
        /*
          La calle que sigue (doc 11): paredes a los dos lados de la fila de faroles,
          para que la hilera corra entre fachadas y no sobre el vacio. Casi negras y
          con pocas ventanas, como todo lo lejano.
        */
        { position: [-15, 9, -86] as [number, number, number], size: [7, 18, 26] as [number, number, number], seed: 101, rotY: Math.PI },
        { position: [7.5, 10, -88] as [number, number, number], size: [6, 20, 30] as [number, number, number], seed: 103 },
        { position: [-15, 11, -112] as [number, number, number], size: [7, 22, 24] as [number, number, number], seed: 107, rotY: Math.PI },
      ],
    [],
  )

  return (
    <group>
      <NightSky />
      <Asphalt />
      <Puddles />
      <Sidewalk />
      <CrossAvenue />

      {buildings.map((b, i) => (
        <Building key={i} {...b} />
      ))}

      {/* faroles de sodio. Solo los dos más cercanos tienen luz real */}
      {/*
        El farol de la vereda de enfrente, cerca y adelante. Es el que cae arriba a la
        izquierda del cuadro, como en la referencia. Va emisivo y sin luz propia por lo
        mismo que la vidriera.
      */}
      {/*
        Y su poste va en la vereda. Estaba un metro y medio adentro del carril de los
        autos que vienen de frente, con un brazo que en realidad era una vara casi
        vertical colgando en el aire (doc 09, E). Ahora el poste esta en el cordon de
        enfrente y el brazo, recto y largo como los de las avenidas, lleva la lampara
        hasta el medio de la calle.
      */}
      <group position={[-6.2, 0, -6.0]} rotation={[0, Math.PI, 0]}>
        <Streetlight z={0} brazo={3.0} />
      </group>

      {/*
        Las vidrieras de los locales de enfrente, EN la planta baja del edificio.

        Estaban paradas en medio de la calle, mirando al auto: dos rectangulos de luz
        flotando sobre el asfalto, uno de ellos atravesado por los autos de contramano
        (doc 09, E). Se habian puesto ahi por la sonda de entorno, pero medido, sacarlas
        de ahi le cambia al interior menos de un nivel de 255: no las sostenia nada.

        Ahora son lo que dicen ser: locales abiertos en la vereda de enfrente, con la
        gente con paraguas pasando por delante, que es como las pedia el guion.
      */}
      <Vidriera position={[-11.42, 1.45, -7.5]} size={[3.8, 2.6]} color={[1.75, 1.22, 0.7]} rotY={Math.PI / 2} />
      <Vidriera position={[-11.42, 1.2, -15.6]} size={[2.6, 2.0]} color={[1.35, 1.05, 0.75]} rotY={Math.PI / 2} />

      <Streetlight z={-9} lit />
      {/* en la esquina y no adentro de la avenida, que empieza en -21 */}
      <Streetlight z={-19.4} lit />
      <Streetlight z={-37} />
      {/* la fila de la calle que sigue: ver scene/faroles.ts */}
      {FILA.map((z) => (
        <FarolLejano key={z} z={z} />
      ))}
      {PARED.map((p) => (
        <FarolDePared key={p.en.join()} {...p} />
      ))}
      <Streetlight z={5} />
      <Streetlight z={19} />

      {/* los carteles. El rojo grande adelante a la derecha es el que tiñe la escena */}
      <Neon text="HOTEL" color="#ff1f3d" position={[4.45, 4.3, -11]} scale={1.5} />
      <Neon text="PIZZA" color="#2bff8a" position={[4.45, 2.9, -19]} scale={0.9} />
      <Neon text="KIOSCO" color="#ffd02b" position={[4.45, 2.6, -3.5]} scale={0.7} />
      <Neon text="FARMACIA" color="#2ab6ff" position={[-11.44, 3.4, -16]} scale={1.1} />
      <Neon text="LOTERIA" color="#ff6a1f" position={[-11.44, 2.8, -40]} scale={0.8} />

      {/*
        El cartel rojo deja de mandar luz difusa adentro del auto.

        Estaba a 12 m con 18 m de alcance, asi que llegaba justito y lo que llegaba
        era un degrade rojo sobre el apoyabrazos: el "halo rojo" del informe. Una luz
        a doce metros no hace eso; lo que hace un cartel a doce metros es VERSE
        REFLEJADO en los cantos. Ahora alumbra solo la pared que tiene al lado y el
        rojo del interior llega por donde tiene que llegar, por el reflejo que captura
        la sonda de entorno.
      */}
      <pointLight
        position={[3.4, 4.2, -11]}
        color="#ff2440"
        intensity={34 * NOCHE.luces}
        distance={8}
        decay={2}
      />

      {/*
        Los carteles cercanos. Son la fuente que le da especular al interior.

        A la derecha, rojo, a 4.2 m del hombro: es el que deja el reflejo rojo sobre
        el canto de la consola y el lado derecho del tablero, como en la referencia.
        Es un cartel de pie en la vereda —un totem, como los de las farmacias— y
        ahora tiene su pie: antes flotaba a 80 cm del piso sin nada que lo sostenga.

        Los colores son los que ya tenia la escena. Nada de rosa ni de cian.
      */}
      <CartelCerca position={[2.35, 1.95, -3.2]} size={[0.5, 2.3]} color={[7.5, 0.8, 1.0]} poste />
      {/*
        Y uno DE FRENTE, a diez metros, puesto donde cae la franja que se ve por el
        parabrisas.

        El parabrisas de este auto es una ranura, y hay que poner la luz DENTRO de
        esa ranura. Lo que se ve por el parabrisas va de 5,7 grados por DEBAJO del
        horizonte a 4 por encima; a diez metros eso es una banda de 0 a 1,5 m de
        altura, o sea casi a ras de la vereda. Por eso va bajo.

        Sin esto las gotas no tienen de donde sacar su punto de luz, por mas que se
        les suba el especular: una gota sobre fondo negro es negra.

        LO QUE ES, AHORA (doc 09, E). Era una franja de luz de 2,4 m flotando a un
        metro del piso, con la mitad sobre la calzada. Una luz asi de baja y de ancha,
        en una vereda de Buenos Aires, tiene una explicacion sola: un puesto de
        diarios en el cordon, con la vitrina de revistas encendida mirando la calle.
        Se corre un metro adentro de la vereda y se le pone el puesto atras.

        Habia dos mas y se fueron: uno rosa a un metro del piso EN el carril de los
        autos que se alejan, y una franja ambar vertical en el medio de la calle. Los
        autos los atravesaban. Medido, sacarlos le cambia al interior menos de un
        nivel de 255.
      */}
      <PuestoDeDiarios position={[2.3, 0, -10.2]} />
      <CartelCerca position={[2.3, 1.22, -10.2]} size={[2.2, 0.62]} color={[7.0, 1.9, 0.5]} rotY={0} letrero="KIOSCO" />

      {/* vidriera de un local. Tiene que leerse como luz adentro de un local, no como
          un panel reventado: a 6 m de la cara, un valor alto se come medio cuadro */}
      <mesh position={[4.4, 1.35, -7.5]} rotation={[0, -Math.PI / 2, 0]}>
        <planeGeometry args={[3.4, 2.2]} />
        <meshBasicMaterial color={esc([0.42, 0.35, 0.21], NOCHE.lugares)} />
      </mesh>
      {/* las luces de adentro, que son las que sí brillan */}
      {[-1.1, 0, 1.1].map((z) => (
        <mesh key={z} position={[4.36, 2.3, -7.5 + z]} rotation={[0, -Math.PI / 2, 0]}>
          <planeGeometry args={[0.8, 0.08]} />
          <meshBasicMaterial color={esc([2.6, 2.5, 2.2], NOCHE.fuentes)} />
        </mesh>
      ))}
    </group>
  )
}
