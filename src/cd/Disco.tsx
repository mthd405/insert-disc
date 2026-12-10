import { forwardRef, useEffect, useLayoutEffect, useMemo } from 'react'
import * as THREE from 'three'
import { antiAliasEspecular, toparBrillo } from '../shaders/pbr'
import { difraccion } from '../shaders/difraccion'
import type { Album } from '../data/albums'
import { discLabel, scratches } from '../shaders/textures'
import { textura } from '../data/arte'

/**
 * El disco suelto, el que llevás en la mano hasta el equipo.
 *
 * Es el mismo disco que vive adentro de la caja, pero como pieza aparte: mientras lo
 * llevás, la caja se queda donde estaba y vacía. Separarlo es lo que permite que el
 * gesto sea el de verdad —sacás el disco, la caja queda abierta sobre la pierna— en
 * lugar de que la caja entera vuele hasta el tablero.
 *
 * La cara de datos es aluminio pulido bajo policarbonato, con la difracción física de
 * los surcos (ver shaders/difraccion.ts): el arcoíris aparece solo donde una luz fuerte
 * pega en el ángulo justo, como en un disco de verdad.
 */

const R = 0.06
const HUECO = 0.0075

export interface DiscoProps {
  album: Album
  visible: boolean
  /**
   * Planos de recorte, en coordenadas de mundo.
   *
   * Los usa el disco que entra en la ranura: la parte que ya entro no se dibuja,
   * asi que el disco DESAPARECE DETRAS DEL FRENTE en vez de encogerse o esfumarse.
   * Hace falta recorte y no oclusion porque un CD mide doce centimetros y el frente
   * del equipo cinco y medio de alto: no hay nada detras que lo pueda tapar.
   */
  clip?: THREE.Plane[] | null
}

export const Disco = forwardRef<THREE.Group, DiscoProps>(function Disco(
  { album, visible, clip = null },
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
  /*
    DOC 12, H: el anillo se arma a mano, asi que React no lo libera al desmontar: cada
    disco que entraba y salia de la escena dejaba su geometria en la placa (11 por
    corrida de la prueba del flujo). Se libera aca.
  */
  useEffect(() => () => geo.dispose(), [geo])

  /*
    LA ESTAMPA DEL DISCO ES LA DE FABRICA, LA MISMA QUE EN LA CAJA. Santi: "que la
    misma estampa del CD se meta asi con todo y salga igual". El disco suelto usaba
    el sello DIBUJADO (titulo en letras y los colores de la paleta) aunque la edicion
    trajera el escaneo, asi que al agarrarlo le aparecia un texto encima y cambiaba de
    color. Ahora usa lo mismo que la caja (ver materialesDelDisco en JewelCase): el
    escaneo del sello, y el dibujado solo si la edicion no lo tiene. El mismo disco en
    la caja, en la mano, entrando a la ranura y asomando al expulsar.
  */
  const label = useMemo(
    () => textura(album.arte?.disc) ?? discLabel(album.title, album.palette, !!album.burned),
    [album.arte?.disc, album.title, album.palette, album.burned],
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
        // doc 12, I4: el mismo tornasolado que el disco de la caja (ver JewelCase).
        // Si difieren, ademas, no comparten programa de shader y agarrar el disco
        // compilaba dos programas en el momento: 288 ms en la prueba del flujo.
        iridescence: 0.2,
        iridescenceIOR: 1.45,
        iridescenceThicknessRange: [260, 520],
      }),
    [label],
  )

  const dataMat = useMemo(
    () =>
      // la cara de datos es un espejo con rayones: es lo que mas parpadea de todo
      // F1: el techo va ACA y no en los numeros de las luces. Ver toparBrillo.
      toparBrillo(antiAliasEspecular(difraccion(new THREE.MeshPhysicalMaterial({
        color: '#c7ccd4',
        metalness: 1,
        roughness: 0.13,
        roughnessMap: scuff,
        // ver G2 en JewelCase: el disco nunca es lo mas brillante del cuadro
        envMapIntensity: 1.7,
        clearcoat: 1,
        clearcoatRoughness: 0.05,
        iridescence: 0.55,
        iridescenceIOR: 1.45,
        iridescenceThicknessRange: [240, 560],
      })))),
    [scuff],
  )

  /*
    G6: EL DISCO EN LA MANO SE DIBUJA SIEMPRE ADELANTE.

    Mientras lo llevás, el disco pasa por encima de la caja, del volante, del tablero
    y del equipo. Separarlo en el espacio no alcanza —la caja tiene un centímetro de
    fondo y además se inclina con el mouse, así que siempre hay un ángulo donde se
    cruzan— y alejarlo lo suficiente como para que nunca se crucen lo deja tan cerca
    de la cara que ocupa la pantalla entera.

    La solución es la que pide el documento al pie de la letra: que se DIBUJE
    adelante. Sin prueba de profundidad y último en la fila, el disco siempre gana.
    Y es lo correcto también para lo que viene después: al llevarlo hasta la ranura
    tiene que verse por encima del equipo, no hundirse en el tablero.

    Solo mientras está en la mano. En la caja el disco es un objeto más y se ordena
    por profundidad como cualquiera.
  */
  const cantoMat = useMemo(
    () => new THREE.MeshPhysicalMaterial({ color: '#aeb4bd', metalness: 0.85, roughness: 0.3 }),
    [],
  )

  useLayoutEffect(() => {
    /*
      Con recorte, el disco se ordena por profundidad como cualquier objeto: esta
      METIDO en el tablero, no por delante de todo. Dibujarlo encima seria verlo
      flotar sobre el equipo en el que acaba de entrar.
    */
    const encima = visible && !clip
    for (const m of [labelMat, dataMat, cantoMat]) {
      m.depthTest = !encima
      m.depthWrite = !encima
      m.clippingPlanes = clip
      m.needsUpdate = true
    }
  }, [visible, clip, labelMat, dataMat, cantoMat])

  return (
    <group ref={ref} visible={visible} renderOrder={visible && !clip ? 9000 : 0}>
      <mesh geometry={geo} position={[0, 0, 0.0006]} material={labelMat} />
      <mesh
        geometry={geo}
        position={[0, 0, -0.0006]}
        rotation={[0, Math.PI, 0]}
        material={dataMat}
      />
      <mesh rotation={[Math.PI / 2, 0, 0]} material={cantoMat}>
        <cylinderGeometry args={[R, R, 0.0012, 128, 1, true]} />
      </mesh>
    </group>
  )
})
