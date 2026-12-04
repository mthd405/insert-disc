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

/**
 * Cuanto pesa la luz horneada. Se sube con cuidado: el lightmap trae el farol de
 * sodio, y pasado de rosca el interior deja de ser silueta y vuelve a verse naranja.
 */
const LIGHTMAP_INTENSITY = 0.55

function useMaterials() {
  return useMemo(() => {
    const s = surfaces()

    /** plastico gris muy oscuro granulado: tablero, consola, paneles */
    /*
      La rugosidad baja de 0.80 a 0.52 y el entorno sube a 1.6.

      Es el cambio que hace que el interior deje de verse a blockout. A 0.80 el
      tablero no devolvia NADA: lo unico que se veia de el era donde le pegaba una
      luz rasante, o sea un canto encendido y el resto plano. Asi se ve un dibujo con
      contorno, no un objeto.

      Un tablero de los 90 no es mate: es plastico soft-touch, y de noche se le ve
      correr el farol por encima en una franja larga y difusa. Esa franja es la que
      cuenta la curvatura. En 01-referencia-nitidez.png no hay una sola superficie del
      interior que no tenga su reflejo: el tablero, el canto de la consola, el aro del
      volante, hasta el plastico del equipo.
    */
    const plastico = new THREE.MeshStandardMaterial({
      color: '#050507',
      roughness: 0.52,
      metalness: 0,
      envMapIntensity: 1.6,
      /*
        El granulado del tablero tiene que VERSE, no solo estar.

        A 85 repeticiones quedaba tan fino que a esta distancia se promediaba y el
        tablero salia como un degrade liso. En la referencia el granulado se lee: es
        de los cues mas fuertes de que hay un material y no un poligono. 42 lo deja en
        el tamano real de un grano de vinilo visto desde el asiento, y el relieve sube
        porque la luz le entra casi rasante y es asi como un grano se delata.
      */
      normalMap: tile(s.vinyl.normal, 42),
      normalScale: new THREE.Vector2(1.7, 1.7),
      roughnessMap: tile(s.vinyl.roughness, 42),
    })

    /** tela jaspeada: techo */
    const tela = new THREE.MeshStandardMaterial({
      color: '#0b0b0f',
      // el techo si es mate: es tela. Pero no 0.98, que es papel secante
      roughness: 0.9,
      metalness: 0,
      envMapIntensity: 0.5,
      normalMap: tile(s.cloth.normal, 95),
      normalScale: new THREE.Vector2(1.0, 1.0),
      roughnessMap: tile(s.cloth.roughness, 95),
    })

    const alfombra = new THREE.MeshStandardMaterial({
      color: '#060608',
      roughness: 0.95,
      metalness: 0,
      envMapIntensity: 0.35,
      normalMap: tile(s.carpet.normal, 80),
      normalScale: new THREE.Vector2(1.2, 1.2),
      roughnessMap: tile(s.carpet.roughness, 80),
    })

    /**
     * El volante. Goma negra mate, pero con un brillo de uso donde van las manos:
     * es lo que separa un volante de un toroide negro. El mapa de rugosidad del
     * cuero tiene zonas pulidas y zonas con poro, y eso alcanza para insinuarlo.
     */
    /*
      El volante. Goma con brillo de uso: la rugosidad baja a 0.38 porque el aro es
      lo que esta MAS CERCA de los ojos y es donde un reflejo cuenta mas forma. En la
      referencia el aro del volante se lee entero como una linea de luz curva que
      sigue su seccion; eso es especular, no difusa.
    */
    const volante = new THREE.MeshStandardMaterial({
      color: '#040405',
      roughness: 0.38,
      metalness: 0,
      envMapIntensity: 2.0,
      normalMap: tile(s.leather.normal, 55),
      normalScale: new THREE.Vector2(0.9, 0.9),
      roughnessMap: tile(s.leather.roughness, 55),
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

  /**
   * Cada zona lleva SU lightmap.
   *
   * La luz fija de la calle —el farol de sodio arriba a la izquierda, el cartel rojo
   * a la derecha, el rebote frío del asfalto— está horneada en Cycles sobre un segundo
   * juego de UV sin solapes. Eso da algo que ninguna luz en tiempo real puede dar sin
   * pagar carísimo: rebotes. La luz que entra por el parabrisas y pega en el tablero
   * vuelve y aclara apenas el techo, y los rincones quedan oscuros porque de verdad
   * les llega menos luz, no porque alguien los pintó más oscuros.
   *
   * La textura viaja adentro del glb colgada del color base, que es la única forma de
   * que el exportador escriba el segundo juego de UV. Acá se la saca de ahí y se la
   * reconecta donde corresponde: canal 1, como lightMap.
   */
  const piezas = useMemo(
    () =>
      Object.entries(nodes)
        .filter(([name, n]) => n.isMesh && !HIDDEN.has(name) && name !== 'consola_tapa')
        .map(([name, n]) => {
          const base = mats[MATERIAL_BY_ZONE[name] ?? 'plastico']
          const horneada = (n.material as THREE.MeshStandardMaterial | undefined)?.map
          if (!horneada) return { name, geometry: n.geometry, material: base }
          horneada.channel = 1
          horneada.colorSpace = THREE.SRGBColorSpace
          horneada.flipY = false
          const m = base.clone()
          m.lightMap = horneada
          m.lightMapIntensity = LIGHTMAP_INTENSITY
          return { name, geometry: n.geometry, material: m }
        }),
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
