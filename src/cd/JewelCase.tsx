import { useGLTF } from '@react-three/drei'
import { useFrame } from '@react-three/fiber'
import { useMemo, useRef } from 'react'
import * as THREE from 'three'
import type { Album } from '../data/albums'
import { surfaces, tile } from '../shaders/surfaces'
import { albumBack, albumCover, albumSpine, discLabel, scratches } from '../shaders/textures'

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
  return useMemo(() => {
    const g = new THREE.RingGeometry(HOLE_R, DISC_R, 160, 1)
    const pos = g.attributes.position
    const uv = g.attributes.uv
    for (let i = 0; i < pos.count; i++) {
      uv.setXY(i, pos.getX(i) / (DISC_R * 2) + 0.5, pos.getY(i) / (DISC_R * 2) + 0.5)
    }
    uv.needsUpdate = true
    return g
  }, [])
}

/**
 * El disco.
 *
 * Sin arcoíris: por decisión del cliente la cara de datos no difracta, se comporta
 * como lo que es, aluminio pulido bajo una capa de policarbonato. El brillo sale de
 * metalness 1 con el environment de la cabina y de los rayones circulares en el mapa
 * de rugosidad, que son los que rompen el reflejo y hacen que gire la luz al moverlo.
 */
function Disc({ album }: { album: Album }) {
  const geo = useDiscGeometry()

  const label = useMemo(
    () => discLabel(album.title, album.palette, !!album.burned),
    [album.title, album.palette, album.burned],
  )
  const scuff = useMemo(() => scratches(album.id.charCodeAt(2) * 31), [album.id])

  const labelMat = useMemo(
    () =>
      new THREE.MeshPhysicalMaterial({
        map: label,
        transparent: true,
        roughness: 0.46,
        metalness: 0.2,
        clearcoat: 0.85,
        clearcoatRoughness: 0.18,
      }),
    [label],
  )

  const dataMat = useMemo(
    () =>
      new THREE.MeshPhysicalMaterial({
        color: '#c7ccd4',
        metalness: 1,
        roughness: 0.13,
        roughnessMap: scuff,
        envMapIntensity: 1.7,
        clearcoat: 1,
        clearcoatRoughness: 0.05,
      }),
    [scuff],
  )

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
}

export function JewelCase({ album, open = 0, quality = 'low', showDisc = true }: JewelCaseProps) {
  const { nodes } = useGLTF(MODEL) as unknown as {
    nodes: Record<string, THREE.Mesh>
  }
  const lid = useRef<THREE.Group>(null)
  const openRef = useRef(0)

  const cover = useMemo(
    () => albumCover(album.title, album.artist, album.palette, album.id.charCodeAt(1) * 17, album.burned),
    [album],
  )
  const back = useMemo(
    () => albumBack(album.title, album.artist, album.year, album.tracks, album.palette, !!album.burned),
    [album],
  )
  const spine = useMemo(() => albumSpine(album.title, album.artist, album.palette, album.wear), [album])

  /**
   * El lomo se dibuja a lo largo, pero el plano del lomo tiene el alto de la caja en V.
   * Rotar la textura 90° es más barato que generar un segundo canvas transpuesto.
   */
  const spineTex = useMemo(() => {
    const t = spine.clone()
    t.center.set(0.5, 0.5)
    t.rotation = Math.PI / 2
    t.needsUpdate = true
    return t
  }, [spine])

  /**
   * El plástico.
   *
   * Los rayones finos van en el mapa de NORMALES, no en el color: un rayón se ve
   * porque desvía el reflejo, y pintado en el color desaparecería en cuanto la caja
   * gira. Es lo que hace que al inclinarla los cantos biselados y las marcas de uso
   * enganchen la luz.
   */
  const clearMat = useMemo(() => {
    const s = surfaces()
    const m = new THREE.MeshPhysicalMaterial({
      color: '#eef2f6',
      roughness: 0.07,
      metalness: 0,
      clearcoat: 1,
      clearcoatRoughness: 0.05,
      ior: 1.58,
      normalMap: s.caseNormal,
      normalScale: new THREE.Vector2(0.28, 0.28),
      roughnessMap: s.caseRough,
    })
    if (quality === 'high') {
      m.transmission = 1
      m.thickness = 0.004
      m.transparent = true
      m.opacity = 1
      m.attenuationColor = new THREE.Color('#dce8ef')
      m.attenuationDistance = 0.3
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
    return m
  }, [quality])

  const trayMat = useMemo(() => {
    const s = surfaces()
    return new THREE.MeshStandardMaterial({
      color: album.burned ? '#0d0d11' : '#08080a',
      roughness: 0.62,
      metalness: 0.03,
      normalMap: tile(s.plastic.normal, 3),
      normalScale: new THREE.Vector2(0.5, 0.5),
      roughnessMap: tile(s.plastic.roughness, 3),
    })
  }, [album.burned])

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
    <group>
      {/* ---------------- base, bandeja y disco ---------------- */}
      <mesh geometry={nodes.case_base.geometry} material={clearMat} />
      <mesh geometry={nodes.case_tray.geometry} material={trayMat} />
      {showDisc && <Disc album={album} />}

      {/* la contratapa de papel, apoyada contra el fondo de la base */}
      <mesh position={[0, 0, -HALF + WALL - 0.0003]} rotation={[0, Math.PI, 0]}>
        <planeGeometry args={[W - SPINE * 2 - 0.001, H - 0.007]} />
        <meshStandardMaterial {...paper(back)} />
      </mesh>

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
          {/* la portada, contra la cara interna de la tapa */}
          <mesh position={[0, 0, HALF - WALL - 0.0004]}>
            <planeGeometry args={[W - 0.004, H - 0.004]} />
            <meshStandardMaterial {...paper(cover)} />
          </mesh>
        </group>
      </group>
    </group>
  )
}

export { W as CASE_W, H as CASE_H }
