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

/*
  El TECHO va a doble cara. Los demas, no.

  Esto es lo que hacia que el auto pareciera descapotable, y no habia gotas de mas ni
  techo de menos: el techo esta, pero con buena parte de sus normales mirando hacia
  AFUERA, como corresponde a un modelo pensado para verse por fuera. Desde el asiento
  uno mira la cara de atras de esa chapa, y la cara de atras no se dibuja: el
  descarte de caras traseras la saca, y por el agujero se ve la ciudad.

  Por que SOLO el techo: puesto en todo el interior aparecen caras que el descarte
  estaba sacando con razon —la cara interna de la chapa de la puerta, el respaldo del
  asiento— y se plantan entre vos y la ventanilla como paneles negros. El descarte de
  caras traseras no es un error que haya que apagar; es lo que mantiene el interior
  limpio. El techo es la excepcion porque ahi la normal esta al reves.
*/
const DOBLE = THREE.DoubleSide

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
      /*
        El relieve baja de 1.7 a 0.55 y el grano se hace mas fino (42 a 76).

        A 1.7 el tablero se veia plasticoso, y el motivo es que un relieve fuerte con
        grano grueso es exactamente la firma del plastico barato inyectado: piel de
        naranja. Un tablero de los 90 de gama alta es soft-touch, que es casi liso al
        tacto y a la vista: tiene poro, pero es un poro fino que solo se insinua
        cuando la luz entra rasante. Eso es grano chico y relieve bajo.

        Bajar el relieve no es perder detalle. El detalle que se ve a esta distancia
        no sale del mapa de normales sino del especular que agrega la luz de area:
        una franja larga corriendo por la curvatura dice mas de la superficie que
        mil bultitos.
      */
      normalMap: tile(s.vinyl.normal, 76),
      normalScale: new THREE.Vector2(0.55, 0.55),
      roughnessMap: tile(s.vinyl.roughness, 76),
    })

    /** tela jaspeada: techo */
    const tela = new THREE.MeshStandardMaterial({
      side: DOBLE,
      color: '#0b0b0f',
      // el techo si es mate: es tela. Pero no 0.98, que es papel secante
      roughness: 0.9,
      metalness: 0,
      envMapIntensity: 0.5,
      normalMap: tile(s.cloth.normal, 120),
      normalScale: new THREE.Vector2(0.4, 0.4),
      roughnessMap: tile(s.cloth.roughness, 120),
    })

    const alfombra = new THREE.MeshStandardMaterial({
      color: '#060608',
      roughness: 0.95,
      metalness: 0,
      envMapIntensity: 0.35,
      normalMap: tile(s.carpet.normal, 100),
      normalScale: new THREE.Vector2(0.5, 0.5),
      roughnessMap: tile(s.carpet.roughness, 100),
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
      /*
        Cuero con poro fino, no cuero de bolso. El aro del volante es lo que esta mas
        cerca de los ojos y lo que uno conoce de memoria al tacto: cualquier
        exageracion del grano ahi se lee enseguida. Poro chico (90 repeticiones) y
        relieve a menos de la mitad.
      */
      normalMap: tile(s.leather.normal, 90),
      normalScale: new THREE.Vector2(0.4, 0.4),
      roughnessMap: tile(s.leather.roughness, 90),
    })

    /**
     * El panel de puerta.
     *
     * Tiene material propio y no el del tablero por dos razones. La de forma: un
     * panel de puerta no es la misma pieza que el tablero —es vinilo texturado sobre
     * carton, mas mate y con grano mas grueso—, y darle el mismo material era una
     * simplificacion que se notaba.
     *
     * La de fondo: en el canto donde el panel se junta con el tablero hay una tira de
     * geometria de un poligono de ancho, casi de canto a la camara. Con rugosidad
     * baja esa tira devolvia la vidriera de enfrente como una raya celeste
     * entrecortada que cruzaba en diagonal, y no se leia a reflejo sino a error. Es
     * la "estela blanca del vidrio lateral" del informe: no estaba en el vidrio,
     * estaba ahi. Subiendole la rugosidad el reflejo se abre y deja de ser una raya.
     */
    const puerta = new THREE.MeshStandardMaterial({
      color: '#060609',
      roughness: 0.74,
      metalness: 0,
      envMapIntensity: 0.55,
      // el panel de puerta si lleva grano mas grueso que el tablero, es su textura,
      // pero el relieve igual baja
      normalMap: tile(s.vinyl.normal, 44),
      normalScale: new THREE.Vector2(0.45, 0.45),
      roughnessMap: tile(s.vinyl.roughness, 44),
    })

    /**
     * El retrovisor.
     *
     * Es la unica superficie de la cabina que no es plastico negro, y hace mas de lo
     * que parece: cuelga en el medio del parabrisas, contra la zona mas brillante
     * del cuadro, asi que es lo primero que el ojo encuentra. En la referencia el
     * espejo tiene la calle adentro y eso solo ya cuenta que hay un mundo detras.
     *
     * Metal pulido con rugosidad muy baja: devuelve la sonda de entorno, que captura
     * la ciudad entera, asi que lo que se ve adentro ES la calle. Tintado oscuro
     * porque un espejo de noche no es un espejo de dia: devuelve poco, y lo que
     * devuelve son las luces.
     */
    const espejo = new THREE.MeshStandardMaterial({
      color: '#6a7078',
      roughness: 0.09,
      metalness: 1,
      envMapIntensity: 1.1,
    })

    return { plastico, tela, alfombra, volante, puerta, espejo }
  }, [])
}

const MATERIAL_BY_ZONE: Record<
  string,
  'plastico' | 'tela' | 'alfombra' | 'volante' | 'puerta' | 'espejo'
> = {
  zona_techo: 'tela',
  zona_espejo: 'espejo',
  zona_piso: 'alfombra',
  zona_puertas: 'puerta',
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
        .filter(
          ([name, n]) =>
            n.isMesh &&
            // en modo depuracion se dibuja todo, incluido lo que normalmente se oculta
            (ZONA_DEBUG === name || !HIDDEN.has(name)) &&
            name !== 'consola_tapa',
        )
        .map(([name, n]) => {
          const base = mats[MATERIAL_BY_ZONE[name] ?? 'plastico']
          const horneada = (n.material as THREE.MeshStandardMaterial | undefined)?.map
          // el espejo no lleva luz horneada: lo que devuelve es reflejo, no difusa
          if (!horneada || name === 'zona_espejo') {
            return { name, geometry: n.geometry, material: base }
          }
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

  /*
    Depuracion: `?zona=zona_techo` pinta esa zona de fucsia plano y el resto de gris
    oscuro. Sirve para contestar donde esta cada cosa en el encuadre, que mirando la
    escena terminada no se puede: a esta oscuridad las zonas se confunden entre si.
  */
  const resaltar = ZONA_DEBUG
  return (
    <group>
      {piezas.map((p) => (
        <mesh
          key={p.name}
          geometry={p.geometry}
          material={resaltar ? (p.name === resaltar ? DEBUG_ON : DEBUG_OFF) : p.material}
        />
      ))}
    </group>
  )
}

const ZONA_DEBUG =
  typeof window !== 'undefined' ? new URLSearchParams(location.search).get('zona') : null
const DEBUG_ON = new THREE.MeshBasicMaterial({ color: '#ff00aa' })
const DEBUG_OFF = new THREE.MeshBasicMaterial({ color: '#1a1a20' })

/** la tapa del apoyabrazos se exporta aparte: la anima la consola */
export function useConsoleParts() {
  const { nodes } = useGLTF(MODEL) as unknown as { nodes: Record<string, THREE.Mesh> }
  const mats = useMaterials()
  return { tapa: nodes.consola_tapa, material: mats.plastico }
}
