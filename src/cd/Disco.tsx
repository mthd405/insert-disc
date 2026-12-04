import { forwardRef, useMemo } from 'react'
import * as THREE from 'three'
import { antiAliasEspecular } from '../shaders/pbr'
import type { Album } from '../data/albums'
import { discLabel, scratches } from '../shaders/textures'

/**
 * El disco suelto, el que llevás en la mano hasta el equipo.
 *
 * Es el mismo disco que vive adentro de la caja, pero como pieza aparte: mientras lo
 * llevás, la caja se queda donde estaba y vacía. Separarlo es lo que permite que el
 * gesto sea el de verdad —sacás el disco, la caja queda abierta sobre la pierna— en
 * lugar de que la caja entera vuele hasta el tablero.
 *
 * Sin arcoíris, por decisión del cliente: la cara de datos se comporta como lo que
 * es, aluminio pulido bajo policarbonato. Lo que hace girar la luz cuando lo movés
 * son los rayones circulares del mapa de rugosidad, no una difracción simulada.
 */

const R = 0.06
const HUECO = 0.0075

export interface DiscoProps {
  album: Album
  visible: boolean
}

export const Disco = forwardRef<THREE.Group, DiscoProps>(function Disco(
  { album, visible },
  ref,
) {
  const geo = useMemo(() => {
    const g = new THREE.RingGeometry(HUECO, R, 160, 1)
    const pos = g.attributes.position
    const uv = g.attributes.uv
    for (let i = 0; i < pos.count; i++) {
      uv.setXY(i, pos.getX(i) / (R * 2) + 0.5, pos.getY(i) / (R * 2) + 0.5)
    }
    uv.needsUpdate = true
    return g
  }, [])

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
      // la cara de datos es un espejo con rayones: es lo que mas parpadea de todo
      antiAliasEspecular(new THREE.MeshPhysicalMaterial({
        color: '#c7ccd4',
        metalness: 1,
        roughness: 0.13,
        roughnessMap: scuff,
        envMapIntensity: 3.2,
        clearcoat: 1,
        clearcoatRoughness: 0.05,
      })),
    [scuff],
  )

  return (
    <group ref={ref} visible={visible}>
      <mesh geometry={geo} position={[0, 0, 0.0006]} material={labelMat} />
      <mesh
        geometry={geo}
        position={[0, 0, -0.0006]}
        rotation={[0, Math.PI, 0]}
        material={dataMat}
      />
      <mesh rotation={[Math.PI / 2, 0, 0]}>
        <cylinderGeometry args={[R, R, 0.0012, 128, 1, true]} />
        <meshPhysicalMaterial color="#aeb4bd" metalness={0.85} roughness={0.3} />
      </mesh>
    </group>
  )
})
