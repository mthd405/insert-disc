import { useGLTF } from '@react-three/drei'
import { useFrame } from '@react-three/fiber'
import { useEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import { antiAliasEspecular, reflejoPleno, toparBrillo, usePBR } from '../shaders/pbr'
import type { Album } from '../data/albums'
import { surfaces, tile } from '../shaders/surfaces'
import { albumBack, albumCover, albumSpine, discLabel, scratches } from '../shaders/textures'
import { textura } from '../data/arte'
import { difraccion } from '../shaders/difraccion'

/**
 * La caja de CD.
 *
 * Las tres piezas inyectadas —base, tapa y bandeja— salen de Blender
 * (`blender/jewel_case.py`), con sus biseles, el marco del frente, las orejas y los
 * pernos de la bisagra, los 24 nervios de la bandeja, el hub de ocho dientes y las
 * muescas para sacar el disco con el dedo. Nada de eso se puede aproximar con cajas
 * redondeadas: es lo que decía el autor de la referencia cuando contaba que lo que
 * refinó fue la forma, los biseles y la bisagra para que la tapa cierre a ras.
 *
 * Lo plano se sigue armando acá: portada, contratapa, lomos y disco son planos y
 * anillos donde lo que importa son las UV y el arte, que se genera por código.
 *
 * Dos niveles de calidad a propósito. La caja que tenés en la mano usa refracción de
 * verdad (transmission), que obliga a three a renderizar la escena otra vez por detrás
 * del plástico. Las que están guardadas usan plástico barato: a esa distancia y con
 * esa luz no se distingue, y pagar ocho refracciones sería tirar frames.
 */

const MODEL = '/models/jewel-case.glb'
useGLTF.preload(MODEL)

/* Las mismas cotas que `blender/jewel_case.py`, pasadas a metros. */
const W = 0.142
const H = 0.125
const HALF = 0.005
const WALL = 0.0008
const SPINE = 0.006
/** eje de la bisagra, contra el borde izquierdo */
const HINGE_X = -0.069
const DISC_R = 0.06
const HOLE_R = 0.0075
/** piso del hundido de la bandeja; de acá cuelgan las alturas del disco */
const PIT = -0.0028

/** Anillo con las UV pasadas de polares a planares, para pegarle una etiqueta redonda. */
function useDiscGeometry() {
  const geo = useMemo(() => {
    const g = new THREE.RingGeometry(HOLE_R, DISC_R, 160, 1)
    const pos = g.attributes.position
    const uv = g.attributes.uv
    for (let i = 0; i < pos.count; i++) {
      uv.setXY(i, pos.getX(i) / (DISC_R * 2) + 0.5, pos.getY(i) / (DISC_R * 2) + 0.5)
    }
    uv.needsUpdate = true
    return g
  }, [])
  // DOC 12, H: armado a mano, React no lo libera; sin esto cada caja que se
  // desmontaba dejaba su anillo en la placa
  useEffect(() => () => geo.dispose(), [geo])
  return geo
}

/**
 * El disco.
 *
 * La cara de datos es aluminio pulido bajo una capa de policarbonato. El brillo sale
 * de metalness 1 con el environment y de los rayones del mapa de rugosidad; encima va
 * la difracción física de los surcos (shaders/difraccion.ts), que abre en colores solo
 * la luz fuerte. La misma función que el disco suelto, para que compartan programa.
 */
/**
 * Los materiales del disco, uno por álbum y para siempre.
 *
 * Mismo motivo que `artesDe`: estaban en `useMemo` adentro del componente, así que
 * cada vez que agarrabas OTRO disco se creaban de nuevo. Medido, cambiar de disco en
 * la mano costaba casi doscientos milisegundos, sin compilar ni subir nada: era puro
 * crear objetos y que three los volviera a preparar.
 */
const MAT_DISCO = new Map<string, { labelMat: THREE.Material; dataMat: THREE.Material }>()

function materialesDelDisco(album: Album) {
  let m = MAT_DISCO.get(album.id)
  if (!m) {
    m = {
      labelMat: new THREE.MeshPhysicalMaterial({
        /*
          El sello del disco. Si la edicion lo trae escaneado va ese; si no, el
          dibujado de siempre. Ojo que el escaneo del `Medium` viene cuadrado y con el
          agujero del centro adentro de la imagen, que es justo lo que necesita el
          anillo: las UV del anillo van de 0 a 1 sobre el cuadrado que lo contiene.
        */
        map: textura(album.arte?.disc) ?? discLabel(album.title, album.palette, !!album.burned),
        transparent: true,
        roughness: 0.46,
        metalness: 0.2,
        clearcoat: 0.85,
        clearcoatRoughness: 0.18,
        // I4: en la cara impresa apenas: la laca agarra un poco de color en el reflejo
        iridescence: 0.2,
        iridescenceIOR: 1.45,
        iridescenceThicknessRange: [260, 520],
      }),
      // la cara de datos es un espejo con rayones: es lo que mas parpadea de todo
      // F1: techo de brillo. Ver toparBrillo en shaders/pbr.ts
      dataMat: toparBrillo(antiAliasEspecular(difraccion(
        new THREE.MeshPhysicalMaterial({
          color: '#c7ccd4',
          metalness: 1,
          roughness: 0.13,
          roughnessMap: scratches(album.id.charCodeAt(2) * 31),
          // ver G2: el disco nunca es lo mas brillante del cuadro
        envMapIntensity: 1.7,
          clearcoat: 1,
          clearcoatRoughness: 0.05,
          /*
            DOC 12, I4: EL TORNASOLADO, LEVE. La "decision del cliente" de abajo era
            de una ronda vieja; la referencia 07 lo pide de vuelta, controlado. Es
            pelicula delgada (iridescence de three): solo tiñe el reflejo, asi que
            aparece cuando la luz le pega y no pinta el disco de arcoiris. Y pasa por
            el mismo techo de brillo que todo lo demas.
          */
          iridescence: 0.55,
          iridescenceIOR: 1.45,
          iridescenceThicknessRange: [240, 560],
        }))),
      ),
    }
    MAT_DISCO.set(album.id, m)
  }
  return m
}

function Disc({ album }: { album: Album }) {
  const geo = useDiscGeometry()

  const { labelMat, dataMat } = materialesDelDisco(album)

  const Z = PIT + 0.0007 + 0.0006 // apoyado sobre el reborde de la bandeja

  return (
    <group position={[0, 0, Z]}>
      {/* cara impresa, hacia arriba */}
      <mesh geometry={geo} position={[0, 0, 0.0006]} material={labelMat} />
      {/* cara de datos, hacia la bandeja */}
      <mesh
        geometry={geo}
        position={[0, 0, -0.0006]}
        rotation={[0, Math.PI, 0]}
        material={dataMat}
      />
      {/* el canto */}
      <mesh rotation={[Math.PI / 2, 0, 0]}>
        <cylinderGeometry args={[DISC_R, DISC_R, 0.0012, 128, 1, true]} />
        <meshPhysicalMaterial color="#aeb4bd" metalness={0.85} roughness={0.3} />
      </mesh>
    </group>
  )
}

export interface JewelCaseProps {
  album: Album
  /** 0 cerrada, 1 abierta del todo */
  open?: number
  quality?: 'high' | 'low'
  showDisc?: boolean
  /** doble clic sobre la caja: la abre y la cierra */
  onCaseDoubleClick?: () => void
  /**
   * UN clic sobre el disco, con la caja abierta: lo agarras (doc 09, A3). Antes era
   * doble clic, y el documento lo llama tosco: abrir la caja es un gesto deliberado,
   * pero sacar el disco de una caja abierta es lo unico que se quiere hacer ahi.
   */
  onDiscClick?: () => void
  /** el cursor entra o sale de la caja (la tapa, la base, el papel) */
  onHoverCase?: (dentro: boolean) => void
  /** el cursor entra o sale del disco */
  onHoverDisc?: (dentro: boolean) => void
}

/**
 * Las tapas, contratapas y lomos, generados UNA SOLA VEZ por disco.
 *
 * Esto es el resto del bloque F, y salió de medir. Después de precalentar todos los
 * estados seguía habiendo un cuadro de mil milisegundos al abrir el apoyabrazos, pero
 * ya no era compilación: entre un cuadro y el otro se compilaban solo dos programas.
 * Lo que pasaba es otra cosa, y es de diseño: la fila de discos SOLO EXISTE con la
 * tapa abierta, así que al cerrarla React desmonta las diecinueve cajas y al abrirla
 * las vuelve a montar. Cada caja genera su tapa, su contratapa y su lomo dibujándolos
 * con Canvas 2D, y después hay que subir esos cincuenta y siete lienzos a la GPU. Mil
 * milisegundos, cada vez.
 *
 * `useMemo` no alcanzaba porque useMemo vive adentro del componente: cuando el
 * componente se desmonta, se va con él. Un Map de módulo sobrevive, y es lo correcto
 * acá — la tapa de un disco no cambia nunca, es una función pura de los datos del
 * disco.
 *
 * No se liberan a propósito. Son veinte discos, y mantenerlos ocupa menos que
 * regenerarlos: antes también estaban todos en memoria mientras la tapa estaba
 * abierta, con la diferencia de que cada apertura creaba un juego nuevo y dejaba el
 * anterior esperando al recolector.
 */
const ARTES = new Map<string, { cover: THREE.Texture; back: THREE.Texture; spineTex: THREE.Texture }>()

/**
 * El arte de un disco: el escaneado si lo tiene, el dibujado si no.
 *
 * Los dos caminos conviven PIEZA POR PIEZA y no disco por disco, y eso importa: hay
 * ediciones que tienen tapa y contratapa escaneadas pero no el lomo, que es la parte
 * que menos gente escanea. Ese disco usa sus dos escaneos y dibuja el lomo con los
 * colores sacados de su propia tapa (ver `paleta_de` en scripts/discos-preparar.py),
 * asi que el lomo generado se lee como parte del mismo disco y no como un intruso en
 * la fila.
 *
 * EL LOMO ESCANEADO NO SE ROTA y el dibujado si. No es un capricho: el plano del lomo
 * mide 8,8 x 118 mm, o sea que es alto y angosto, igual que un lomo de verdad. Un
 * escaneo del lomo ya viene asi y entra derecho. El canvas generado, en cambio, se
 * dibuja a lo largo —es la unica forma de escribir el titulo en horizontal— y por eso
 * hay que darlo vuelta noventa grados.
 */
function artesDe(album: Album) {
  let a = ARTES.get(album.id)
  if (!a) {
    const lomoReal = textura(album.arte?.spine)
    let spineTex: THREE.Texture
    if (lomoReal) {
      spineTex = lomoReal
    } else {
      const spine = albumSpine(album.title, album.artist, album.palette, album.wear)
      spineTex = spine.clone()
      spineTex.center.set(0.5, 0.5)
      spineTex.rotation = Math.PI / 2
      spineTex.needsUpdate = true
    }
    a = {
      cover:
        textura(album.arte?.front) ??
        albumCover(
          album.title,
          album.artist,
          album.palette,
          album.id.charCodeAt(1) * 17,
          album.burned,
        ),
      back:
        textura(album.arte?.back) ??
        albumBack(
          album.title,
          album.artist,
          album.year,
          album.tracks,
          album.palette,
          !!album.burned,
        ),
      spineTex,
    }
    ARTES.set(album.id, a)
  }
  return a
}

/*
  El acrilico y la bandeja no dependen del disco, solo de si es grabado y de la
  calidad: son cuatro combinaciones en total. Guardarlos evita crear ciento catorce
  materiales cada vez que se monta la fila.
*/
const CLEAR = new Map<string, THREE.MeshPhysicalMaterial>()
const BANDEJA = new Map<string, THREE.MeshPhysicalMaterial>()

/** sube por los padres hasta encontrar el grupo del disco, si es que lo hay */
function dentroDelDisco(o: THREE.Object3D | null): boolean {
  while (o) {
    if (o.userData?.disco) return true
    o = o.parent
  }
  return false
}

export function JewelCase({
  album,
  open = 0,
  quality = 'low',
  showDisc = true,
  onCaseDoubleClick,
  onDiscClick,
  onHoverCase,
  onHoverDisc,
}: JewelCaseProps) {
  const { nodes } = useGLTF(MODEL) as unknown as {
    nodes: Record<string, THREE.Mesh>
  }
  const lid = useRef<THREE.Group>(null)
  const openRef = useRef(0)

  const { cover, back, spineTex } = artesDe(album)
  /** con tapa escaneada el librito es cuadrado; con tapa dibujada, no. Ver abajo. */
  const libritoCuadrado = !!album.arte?.front

  /**
   * El plástico.
   *
   * Los rayones finos van en el mapa de NORMALES, no en el color: un rayón se ve
   * porque desvía el reflejo, y pintado en el color desaparecería en cuanto la caja
   * gira. Es lo que hace que al inclinarla los cantos biselados y las marcas de uso
   * enganchen la luz.
   */
  const pbr = usePBR()

  const clearMat = useMemo(() => {
    const yaEsta = CLEAR.get(String(quality))
    if (yaEsta) return yaEsta
    const s = surfaces()
    const m = new THREE.MeshPhysicalMaterial({
      color: '#eef2f6',
      // sube de 0.07 a 0.20 porque ahora la rugosidad la MODULA el mapa real, cuyo
      // recorrido util va de 0.38 a 0.56: el resultado cae entre 0.076 y 0.112, que
      // es un acrilico pulido con el reflejo roto donde esta rayado
      roughness: 0.2,
      metalness: 0,
      clearcoat: 1,
      clearcoatRoughness: 0.05,
      ior: 1.58,
      /*
        LA RUGOSIDAD VIENE DE UN MAPA REAL, no de ruido dibujado.

        Es el punto G3 del documento: "la textura de la caja parece revoque (radial
        más líneas)". Y era exactamente eso — el mapa procedural dibujaba arcos
        concéntricos y rayas rectas con Canvas 2D, y a esa escala el ojo los lee como
        un patrón, no como uso. El problema no es que estuviera mal dibujado: es que
        las imperfecciones de una superficie usada NO TIENEN PATRÓN, y cualquier cosa
        que uno dibuje con un bucle lo tiene.

        El mapa que entra es la rugosidad de Plastic018A (ambientCG, CC0), que es un
        plástico gris fotografiado con sus rayones, sus roces y sus manchones de
        huellas. Es el mismo mapa de uso que lleva el interior del auto, acá a otra
        escala.

        El relieve se queda en el procedural pero a la mitad: para un rayón lo que
        importa es que DESVÍE el reflejo, y eso ya lo hace la rugosidad; el relieve
        solo tiene que insinuar el surco.
      */
      normalMap: s.caseNormal,
      normalScale: new THREE.Vector2(0.22, 0.22),
      /*
        DOC 12, I3: el mapa de uso va UNA vez sobre la caja y no tres: repetido, las
        mismas huellas y el mismo roce aparecian tres veces en la tapa, y eso es un
        patron. Una vez, son las marcas de esta caja.
      */
      roughnessMap: tile(pbr.tex.desgaste_rough, 1),
    })
    if (quality === 'high') {
      /*
        SIN refraccion.

        La version anterior usaba transmission, que simula luz atravesando un
        volumen: three renderiza la escena otra vez por detras del plastico y la
        deforma segun el espesor. Eso esta bien para un vaso o una botella, y mal
        para esto. Una tapa de caja de CD tiene UN MILIMETRO de acrilico: a ese
        espesor el desvio real es de decimas de milimetro, invisible. Lo que se veia
        en cambio era el efecto llevado al exceso — de costado, el logo y las letras
        de la portada se ponian borrosos, como si la caja fuera un bloque de vidrio.

        Un acrilico fino es simplemente transparente, con un reflejo fuerte en la
        superficie. Eso es opacidad baja mas clearcoat, y encima cuesta una fraccion.
      */
      m.transparent = true
      // I2: de 0.26 a 0.17: el acrilico es transparente de verdad, el librito y el
      // disco se leen a traves sin velo gris; lo que lo dibuja son cantos y reflejos
      m.opacity = 0.17
      m.depthWrite = false
      /*
        De 2.8 a 1.4. Es el punto G2 del documento, que es una regla y no un gusto:
        EL CD NUNCA ES LO MAS BRILLANTE DEL CUADRO. Lo mas brillante es el
        parabrisas, siempre. Un acrilico a 2.8 contra el set de inspeccion devolvia
        franjas que se iban al blanco y el disco se convertia en una linterna.
      */
      m.envMapIntensity = 1.4
      // el especular se acota: en la referencia el reflejo CORTA limpio sobre la
      // caja, no la revienta.
      m.roughness = 0.1
      m.clearcoatRoughness = 0.07
      /*
        El relieve dibujado, a un tercio. Con el reflejo entero (ver reflejoPleno) y la
        ventanilla del set de estudio pasando por la tapa, el mapa procedural se leia
        entero: arcos concentricos y rayas rectas, el "revoque" del punto G3. Los
        rayones que se ven en el brillo los pone ahora la rugosidad, que es un mapa
        fotografiado y no tiene patron.
      */
      m.normalScale = new THREE.Vector2(0.07, 0.07)
    } else {
      /*
        El acrilico barato de las cajas guardadas.

        El environment estaba en 2.1 y, vistas de canto en la fila de la consola, las
        cajas se volvian un bloque blanco que se comia el lomo de papel. Mirando una
        fila de CDs de verdad lo que domina es el PAPEL, no el plastico: el plastico
        es un filo de dos milimetros entre lomo y lomo.
      */
      m.transparent = true
      m.opacity = 0.13
      m.envMapIntensity = 0.45
      m.depthWrite = false
    }
    // el bisel de 0.35 mm es lo que mas parpadea: ver antiAliasEspecular
    // F1: el acrilico tambien. Es el que devuelve la franja que encandila.
    const topado = toparBrillo(antiAliasEspecular(m))
    /*
      El reflejo entero solo en la caja de la mano (ver reflejoPleno en pbr.ts). En la
      fila de la consola las cajas se ven de canto, donde el reflejo es casi total, y
      entero las volvia el bloque blanco que se comia los lomos.
    */
    const listo = quality === 'high' ? reflejoPleno(topado) : topado
    CLEAR.set(String(quality), listo)
    return listo
  }, [quality, pbr])

  /**
   * La bandeja.
   *
   * Es del MISMO acrilico que la caja, no un plastico aparte. Era lo que hacia que
   * el conjunto se leyera como tres materiales pegados en vez de una pieza: la caja
   * transparente, la bandeja mate y el disco, cada uno de su padre y de su madre.
   *
   * Lo que la diferencia de la tapa no es el material sino el ESPESOR. La bandeja es
   * una pieza moldeada de dos milimetros y medio con nervios, contra el milimetro de
   * la tapa, y mas espesor deja pasar menos luz: por eso se lee solida aunque sea el
   * mismo acrilico. Eso aca es opacidad mas alta y un tinte apenas mas cargado.
   */
  const trayMat = useMemo(() => {
    const clave = String(album.burned) + quality
    const yaEsta = BANDEJA.get(clave)
    if (yaEsta) return yaEsta
    const s = surfaces()
    // F1: la bandeja tambien lleva techo: su clearcoat devuelve la misma franja
    const hecho = toparBrillo(antiAliasEspecular(new THREE.MeshPhysicalMaterial({
      color: album.burned ? '#121219' : '#0b0b10',
      transparent: quality === 'high',
      opacity: quality === 'high' ? 0.82 : 1,
      roughness: 0.14,
      metalness: 0,
      clearcoat: 1,
      clearcoatRoughness: 0.1,
      ior: 1.58,
      envMapIntensity: quality === 'high' ? 1.15 : 0.35,
      normalMap: tile(s.caseNormal, 2),
      normalScale: new THREE.Vector2(0.18, 0.18),
      // I3: dos y no cinco veces sobre la bandeja: a cinco se leia la repeticion
      roughnessMap: tile(pbr.tex.desgaste_rough, 2),
    })))
    BANDEJA.set(clave, hecho)
    return hecho
  }, [album.burned, quality, pbr])

  const paper = (map: THREE.Texture) =>
    ({ map, roughness: 0.86, metalness: 0 }) as const

  useFrame((_, dt) => {
    if (!lid.current) return
    const k = 1 - Math.pow(0.004, dt)
    openRef.current += (open - openRef.current) * k
    // hasta 125°: a 180° la tapa queda plana contra la bandeja y se ve peor
    lid.current.rotation.y = -openRef.current * THREE.MathUtils.degToRad(125)
  })

  return (
    <group
      onDoubleClick={(e) => {
        e.stopPropagation()
        onCaseDoubleClick?.()
      }}
      onClick={
        onDiscClick
          ? (e) => {
              /*
                QUE TOCASTE: el disco o la caja.

                No alcanza con mirar lo primero que pego el rayo. El acrilico de la tapa
                esta DELANTE del disco, asi que un clic sobre el disco pega primero en el
                plastico. El evento trae `intersections`, todo lo que el rayo atraveso en
                orden: alcanza con preguntar si el disco esta en esa lista.

                Y tiene que ser un clic, no el final de un arrastre: la caja se gira
                manteniendo el clic, y soltar despues de girarla no puede sacar el disco.
                `delta` es cuanto se movio el puntero entre apretar y soltar, en pixeles.
              */
              if (e.delta > 6) return
              if (!e.intersections.some((i) => dentroDelDisco(i.object))) return
              e.stopPropagation()
              onDiscClick()
            }
          : undefined
      }
      onPointerOver={onHoverCase ? (e) => (e.stopPropagation(), onHoverCase(true)) : undefined}
      onPointerOut={onHoverCase ? () => onHoverCase(false) : undefined}
    >
      {/* ---------------- base, bandeja y disco ---------------- */}
      <mesh geometry={nodes.case_base.geometry} material={clearMat} />
      <mesh geometry={nodes.case_tray.geometry} material={trayMat} />
      {showDisc && (
        <group
          userData={{ disco: true }}
          onPointerOver={
            onHoverDisc ? (e) => (e.stopPropagation(), onHoverDisc(true)) : undefined
          }
          onPointerOut={onHoverDisc ? () => onHoverDisc(false) : undefined}
        >
          <Disc album={album} />
        </group>
      )}

      {/*
        LA CONTRATAPA, y su reverso.

        La impresa mira hacia AFUERA, que es como esta en una caja de verdad: se lee
        desde atras, a traves del plastico de la base. Pero eso significa que desde
        adelante —o sea con la tapa abierta, que es cuando mas se mira la caja— lo
        unico que habia ahi era la cara trasera de un plano, que el descarte de caras
        saca: por el hueco se veia el tablero.

        Es el punto G4 del documento, "esa parte se ve transparente". Lo que falta no
        es la contratapa: es el DORSO de la contratapa, el papel crudo que uno ve
        cuando abre una caja y mira el fondo. Un plano mas, mirando hacia adentro, y
        la caja deja de ser una ventana.
      */}
      <mesh position={[0, 0, -HALF + WALL - 0.0003]} rotation={[0, Math.PI, 0]}>
        <planeGeometry args={[W - SPINE * 2 - 0.001, H - 0.007]} />
        <meshStandardMaterial {...paper(back)} />
      </mesh>
      <mesh position={[0, 0, -HALF + WALL - 0.0001]}>
        <planeGeometry args={[W - SPINE * 2 - 0.001, H - 0.007]} />
        <meshStandardMaterial color="#b9b2a4" roughness={0.94} metalness={0} />
      </mesh>

      {/*
        DOC 12, I5: LOS COSTADOS DE LA BANDEJA, MOLDEADOS HASTA LA PARED.

        La base tiene a cada lado un lomo macizo de 6 mm y la bandeja terminaba antes,
        asi que entre la bandeja y el lomo de papel quedaba un bloque de acrilico
        transparente sin nada adentro: mirado de frente se leia como un hueco. En una
        caja real la bandeja llega hasta las paredes (referencia 06), y es ahi donde se
        moldean la bisagra y las lenguetas. Un riel del plastico de la bandeja, del
        mismo alto, llena cada costado.
      */}
      {[-1, 1].map((s) => (
        <mesh key={'riel' + s} position={[s * (W / 2 - SPINE / 2 - 0.0002), 0, -HALF + WALL + 0.0022]} material={trayMat}>
          <boxGeometry args={[SPINE - 0.0016, H - 0.0072, 0.0044]} />
        </mesh>
      ))}

      {/* los dos lomos, que es lo que se lee cuando están paradas en la guantera */}
      {[-1, 1].map((s) => (
        <mesh key={s} position={[s * (W / 2 - 0.0005), 0, 0]} rotation={[0, (s * Math.PI) / 2, 0]}>
          <planeGeometry args={[HALF * 2 - 0.0012, H - 0.007]} />
          <meshStandardMaterial {...paper(spineTex)} />
        </mesh>
      ))}

      {/*
        La tapa. El grupo exterior pone el pivote sobre la bisagra y el interior
        devuelve la geometría a su lugar: así la malla puede venir de Blender en
        espacio de la caja y aun así abrirse por donde corresponde.
      */}
      <group ref={lid} position={[HINGE_X, 0, 0]}>
        <group position={[-HINGE_X, 0, 0]}>
          <mesh geometry={nodes.case_lid.geometry} material={clearMat} />
          {/*
            EL LIBRITO, contra la cara interna de la tapa, y su contraportada.

            Lo mismo que con la contratapa: la portada mira hacia afuera porque es
            lo que se lee con la caja cerrada. Con la tapa abierta uno ve el otro
            lado del librito, que en un disco de verdad es la ultima pagina. Acá va
            un papel liso: lo que importa es que ahi HAYA papel y no un agujero.
          */}
          {/*
            EL LIBRITO DE UN CD ES CUADRADO: 120 x 120 mm.

            El plano estaba en 138 x 121, o sea que ocupaba casi toda la tapa. Con una
            portada DIBUJADA eso no se notaba —el canvas se generaba con esa misma
            proporcion—, pero una tapa escaneada es cuadrada de verdad, y estirada un
            catorce por ciento a lo ancho se nota en cualquier cosa que tenga una cara
            o un circulo. El prisma de Dark Side dejaba de ser equilatero.

            Asi que con arte de verdad el librito va cuadrado, del alto de la tapa. Con
            arte dibujada se queda como estaba, porque ese canvas esta hecho a medida.

            DOC 12, I5: Y CENTRADO, CONCENTRICO CON EL DISCO. Iba corrido hacia la
            apertura, y la franja de 21 mm que dejaba contra la bisagra mostraba el
            canto del disco, la muesca de la bandeja y el lomo macizo de acrilico: la
            "franja vacia" de D1-caja-franja-vacia.png. En una caja de verdad el disco
            es concentrico con el librito, asi que el librito lo tapa entero; aca el
            disco esta centrado en la caja, y el librito va con el.
          */}
          <mesh
            position={[0, 0, HALF - WALL - 0.0004]}
          >
            <planeGeometry
              args={libritoCuadrado ? [H - 0.004, H - 0.004] : [W - 0.004, H - 0.004]}
            />
            <meshStandardMaterial {...paper(cover)} />
          </mesh>
          {/*
            La ultima pagina del librito, o sea el DORSO de la portada. Tiene que
            medir y estar exactamente donde esta la portada: si la portada es cuadrada
            —como lo es con arte escaneada— y el dorso sigue siendo el rectangulo
            ancho de antes, el papel crudo asoma por los costados de la tapa y se ve
            una moldura color crema alrededor del disco que no existe en ninguna caja.
          */}
          <mesh
            position={[0, 0, HALF - WALL - 0.0006]}
            rotation={[0, Math.PI, 0]}
          >
            <planeGeometry
              args={libritoCuadrado ? [H - 0.004, H - 0.004] : [W - 0.004, H - 0.004]}
            />
            <meshStandardMaterial color="#c4bdaf" roughness={0.93} metalness={0} />
          </mesh>
        </group>
      </group>
    </group>
  )
}

export { W as CASE_W, H as CASE_H }
