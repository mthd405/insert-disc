import { useGLTF } from '@react-three/drei'
import { useMemo } from 'react'
import * as THREE from 'three'
import { surfaces, tile } from '../shaders/surfaces'

/**
 * El interior del auto, ya no es proxy.
 *
 * Sale de `blender/car_interior.py`: el modelo de Gerhald (CC BY 4.0, ver CREDITS.md)
 * escalado a 145 cm de cabina, reorientado al espacio de la escena y partido en zonas.
 * Son 21.378 triangulos repartidos en siete zonas mas el volante y la consola.
 *
 * Las zonas no son piezas de diseno: el modelo viene como una sola malla y se separa
 * en 4.660 islas de geometria sueltas, que despues se agrupan por DONDE ESTAN en la
 * cabina. Eso alcanza para darle un material a cada una, que es lo unico que hace
 * falta, y deja siete draw calls en vez de cuatro mil seiscientos.
 */

const MODEL = '/models/interior.glb'
useGLTF.preload(MODEL)

/** El asiento del conductor no se dibuja: estas sentado en el. */
const HIDDEN = new Set(['zona_asientos'])

function useMaterials() {
  return useMemo(() => {
    const s = surfaces()

    /** plastico gris muy oscuro granulado: tablero, consola, paneles */
    const plastico = new THREE.MeshStandardMaterial({
      color: '#0b0b0e',
      roughness: 0.74,
      metalness: 0,
      normalMap: tile(s.vinyl.normal, 20),
      normalScale: new THREE.Vector2(0.75, 0.75),
      roughnessMap: tile(s.vinyl.roughness, 20),
    })

    /** tela jaspeada: techo */
    const tela = new THREE.MeshStandardMaterial({
      color: '#15151a',
      roughness: 0.97,
      metalness: 0,
      normalMap: tile(s.cloth.normal, 26),
      normalScale: new THREE.Vector2(1.0, 1.0),
      roughnessMap: tile(s.cloth.roughness, 26),
    })

    const alfombra = new THREE.MeshStandardMaterial({
      color: '#060608',
      roughness: 1,
      metalness: 0,
      normalMap: tile(s.carpet.normal, 22),
      normalScale: new THREE.Vector2(1.2, 1.2),
      roughnessMap: tile(s.carpet.roughness, 22),
    })

    /**
     * El volante. Goma negra mate, pero con un brillo de uso donde van las manos:
     * es lo que separa un volante de un toroide negro. El mapa de rugosidad del
     * cuero tiene zonas pulidas y zonas con poro, y eso alcanza para insinuarlo.
     */
    const volante = new THREE.MeshStandardMaterial({
      color: '#08080a',
      roughness: 0.62,
      metalness: 0,
      normalMap: tile(s.leather.normal, 14),
      normalScale: new THREE.Vector2(0.9, 0.9),
      roughnessMap: tile(s.leather.roughness, 14),
    })

    return { plastico, tela, alfombra, volante }
  }, [])
}

const MATERIAL_BY_ZONE: Record<string, 'plastico' | 'tela' | 'alfombra' | 'volante'> = {
  zona_techo: 'tela',
  zona_piso: 'alfombra',
  zona_puertas: 'plastico',
  zona_tablero: 'plastico',
  zona_consola: 'plastico',
  zona_resto: 'plastico',
  weel_default_0: 'volante',
  consola_hueco: 'plastico',
  consola_tapa: 'plastico',
}

export function Interior() {
  const { nodes } = useGLTF(MODEL) as unknown as { nodes: Record<string, THREE.Mesh> }
  const mats = useMaterials()

  const piezas = useMemo(
    () =>
      Object.entries(nodes)
        .filter(([name, n]) => n.isMesh && !HIDDEN.has(name) && name !== 'consola_tapa')
        .map(([name, n]) => ({
          name,
          geometry: n.geometry,
          material: mats[MATERIAL_BY_ZONE[name] ?? 'plastico'],
        })),
    [nodes, mats],
  )

  return (
    <group>
      {piezas.map((p) => (
        <mesh key={p.name} geometry={p.geometry} material={p.material} />
      ))}
    </group>
  )
}

/** la tapa del apoyabrazos se exporta aparte: la anima la consola */
export function useConsoleParts() {
  const { nodes } = useGLTF(MODEL) as unknown as { nodes: Record<string, THREE.Mesh> }
  const mats = useMaterials()
  return { tapa: nodes.consola_tapa, material: mats.plastico }
}
