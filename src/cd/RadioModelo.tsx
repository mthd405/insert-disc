import { useGLTF } from '@react-three/drei'
import { useFrame } from '@react-three/fiber'
import { useEffect, useMemo, useRef, useState } from 'react'
import * as THREE from 'three'

/**
 * La radio modelada a mano, cuando exista.
 *
 * Esto es el punto D3 de docs/05-correcciones.md: "dejá el código listo para cargar
 * radio.glb por nombre de pieza, así cuando llegue solo lo soltás". No modela nada:
 * es el enchufe. Mientras `public/models/radio.glb` no esté, este módulo avisa que no
 * está y la escena sigue dibujando la radio procedural de `HeadUnit.tsx` sin enterarse.
 *
 * ---------------------------------------------------------------------------
 * POR QUÉ UNA SONDA Y NO UN `useGLTF` A SECAS
 *
 * `useGLTF` tira el error adentro de Suspense, y un archivo que no existe no es un
 * error recuperable: deja la escena colgada en el fallback para siempre. Como acá la
 * ausencia es el estado NORMAL hasta que Santi mande el archivo, primero se pregunta
 * con un HEAD y recién si está se monta el componente que lo carga. Un pedido HEAD a
 * un archivo que no existe cuesta un 404 y nada más.
 *
 * ---------------------------------------------------------------------------
 * EL CONTRATO
 *
 * Las piezas se buscan POR NOMBRE, no por orden ni por posición. Si falta alguna, se
 * dice cuál por consola y se sigue con lo que haya: una radio a la que le falta el
 * botón de eject es mejor que una pantalla en negro.
 *
 *   radio_body        carcasa y frente, con el hueco de la ranura modelado
 *   radio_display     plano de la pantalla, UV de 0 a 1 llenando el display
 *   radio_slot        plano negro dentro de la ranura (es el destino del disco)
 *   radio_knob_vol    perilla de volumen, origen en su EJE DE GIRO
 *   radio_btn_prev    \
 *   radio_btn_next     |  un objeto por botón, origen en el centro de su cara
 *   radio_btn_play     |  TRASERA, para poder animar el pulsado hacia adentro
 *   radio_btn_eject   /
 *
 * Los materiales vienen sólo nombrados —body, display, button, knob— y se reemplazan
 * acá. Blender aporta la forma; el look lo pone el navegador, que es la misma regla
 * que sigue todo el resto del pipeline.
 */

const RUTA = '/models/radio.glb'

export const PIEZAS = [
  'radio_body',
  'radio_display',
  'radio_slot',
  'radio_knob_vol',
  'radio_btn_prev',
  'radio_btn_next',
  'radio_btn_play',
  'radio_btn_eject',
] as const

export type NombrePieza = (typeof PIEZAS)[number]

/**
 * ¿Está el archivo?
 *
 * Devuelve `null` mientras pregunta, y después `true` o `false`. El `null` importa:
 * si se tratara como `false` se dibujaría la radio procedural y un instante después
 * se cambiaría por la modelada, que es un parpadeo gratis.
 */
export function useRadioDisponible(): boolean | null {
  const [hay, setHay] = useState<boolean | null>(null)
  useEffect(() => {
    let vivo = true
    fetch(RUTA, { method: 'HEAD' })
      .then((r) => {
        if (!vivo) return
        /*
          Vite devuelve el index.html con 200 para cualquier ruta desconocida, así que
          un 200 no alcanza: hay que mirar que lo que vuelve sea binario. Sin esto, en
          desarrollo la sonda dice que sí siempre y después el parser revienta.
        */
        const tipo = r.headers.get('content-type') ?? ''
        setHay(r.ok && !tipo.includes('text/html'))
      })
      .catch(() => {
        if (vivo) setHay(false)
      })
    return () => {
      vivo = false
    }
  }, [])
  return hay
}

export interface AccionesRadio {
  lcd: THREE.Texture
  encendido: boolean
  sonando: boolean
  /** 0 a 1 */
  volumen: number
  onPower: () => void
  onPlay: () => void
  onNext: () => void
  onPrev: () => void
  onEject: () => void
  onVolumen: (v: number) => void
  onHover: (texto: string | null) => void
  /**
   * La radio RESPONDE.
   *
   * Falso mientras no la estas mirando de cerca: ahi la radio se dibuja igual pero sin
   * manejadores, y el rayo la atraviesa hasta la zona grande que te acerca. Es la
   * misma regla que sigue la radio dibujada a mano en HeadUnit.tsx, y tiene que
   * valer para las dos o el dia que llegue radio.glb la escena cambia de modales sola.
   */
  activo?: boolean
  /** se avisa dónde quedó la ranura en el mundo: es el destino del disco */
  onRanura?: (objeto: THREE.Object3D) => void
}

/** cuánto se hunde un botón al apretarlo */
const HUNDIDO = 0.0012
/** cuánto gira la perilla entre volumen 0 y volumen 1, en radianes */
const GIRO = 2.6

function materiales() {
  return {
    /*
      La carcasa. Plástico negro de equipo aftermarket: más duro y más brillante que
      el soft-touch del tablero, porque es otro plástico y de otra década.
    */
    body: new THREE.MeshStandardMaterial({
      color: '#0d0d10',
      roughness: 0.42,
      metalness: 0.15,
    }),
    /*
      La pantalla la pone el llamador: es la textura de canvas del LCD, la misma que
      usa la radio procedural, así que el contenido no se duplica.
    */
    display: new THREE.MeshBasicMaterial({ toneMapped: false }),
    button: new THREE.MeshStandardMaterial({
      color: '#15151a',
      roughness: 0.55,
      metalness: 0.1,
    }),
    knob: new THREE.MeshStandardMaterial({
      color: '#17171d',
      roughness: 0.38,
      metalness: 0.45,
    }),
  }
}

/**
 * Monta la radio modelada. Sólo se renderiza cuando `useRadioDisponible()` dijo que sí.
 *
 * ===========================================================================
 * CADA PIEZA ES UN `<mesh>` DE REACT, NO UN `<primitive>` CON TODO ADENTRO
 * ===========================================================================
 *
 * Es el mismo patrón que usa `scene/Interior.tsx` con el auto, y acá además hace falta
 * por dos razones que sólo aparecieron al probarlo con un archivo de verdad
 * (`blender/radio_prueba.py`, que arma una radio de mentira con los nombres del
 * contrato).
 *
 * LA PRIMERA: los eventos no llegaban. Con el modelo entero metido en un
 * `<primitive>` —con los manejadores encima o en un grupo que lo envolviera— el rayo
 * pegaba en la perilla (comprobado a mano: 1,02 m), el objeto figuraba en el árbol con
 * sus cuatro manejadores y su `eventCount` en 4, y aun así no llegaba ni un hover. Lo
 * que sí anda es lo de siempre: que cada cosa clickeable sea un objeto de React con
 * sus propios manejadores.
 *
 * LA SEGUNDA, y es la importante para quien modela: **el exportador borra los
 * orígenes**. `common.export_gltf` hace `transform_apply(location=True)` sobre cada
 * objeto, así que la geometría se hornea en su lugar y el origen de todos termina en
 * cero. O sea que pedirle a alguien "poné el origen en el eje de giro" es pedirle algo
 * que el pipeline tira a la basura antes de que llegue.
 *
 * Así que el pivote se CALCULA acá, de la caja de la propia pieza:
 *
 *   - Los botones no necesitan pivote: hundirlos es una traslación, no un giro.
 *   - La perilla se re-centra sobre su propio medio y gira ahí.
 *
 * El contrato queda más corto y más difícil de errar: alcanza con los NOMBRES.
 */
export function RadioModelada(props: AccionesRadio) {
  const activo = props.activo !== false
  const { nodes } = useGLTF(RUTA) as unknown as { nodes: Record<string, THREE.Mesh> }
  const mats = useMemo(materiales, [])
  const perilla = useRef<THREE.Object3D>(null)
  /** el estado de pulsado de cada botón: el momento en que se lo apretó */
  const pulsado = useRef<Record<string, number>>({})
  const botones = useRef<Record<string, THREE.Object3D | null>>({})

  const piezas = useMemo(() => {
    const faltan = PIEZAS.filter((n) => !nodes[n])
    if (faltan.length) {
      // no es fatal: se dibuja lo que haya y se dice qué falta
      console.warn('radio.glb: faltan piezas ->', faltan.join(', '))
    }
    /*
      La perilla se re-centra: se le corre la geometría hasta que su medio quede en el
      origen de la malla, y la malla se pone donde estaba ese medio. Visualmente no
      cambia nada; lo que cambia es que ahora girarla la gira sobre sí misma en vez de
      hacerla orbitar alrededor del origen de la radio.
    */
    const knob = nodes.radio_knob_vol
    let centroPerilla: THREE.Vector3 | null = null
    if (knob && !knob.geometry.userData.recentrada) {
      knob.geometry.computeBoundingBox()
      const c = new THREE.Vector3()
      knob.geometry.boundingBox!.getCenter(c)
      knob.geometry.translate(-c.x, -c.y, -c.z)
      knob.geometry.userData.recentrada = true
      knob.geometry.userData.centro = c.clone()
    }
    if (knob) centroPerilla = (knob.geometry.userData.centro as THREE.Vector3) ?? null

    return { faltan, centroPerilla }
  }, [nodes])

  // la pantalla usa la textura del LCD, que es la misma que la radio dibujada
  useEffect(() => {
    mats.display.map = props.lcd
    mats.display.needsUpdate = true
  }, [mats, props.lcd])

  // la ranura, para que el disco sepa adónde va
  useEffect(() => {
    const r = nodes.radio_slot
    if (r && props.onRanura) props.onRanura(r)
  }, [nodes, props])

  useFrame((state) => {
    if (perilla.current) {
      const objetivo = (props.volumen - 0.5) * GIRO
      perilla.current.rotation.z += (objetivo - perilla.current.rotation.z) * 0.2
    }
    /*
      El pulsado dura ciento veinte milisegundos y vuelve solo: un botón que se queda
      hundido se lee a botón trabado. Y es una traslación sobre -Z, hacia adentro del
      tablero, así que no depende de dónde esté el origen de la pieza.
    */
    const t = state.clock.elapsedTime
    for (const nombre of PIEZAS) {
      if (!nombre.startsWith('radio_btn_')) continue
      const o = botones.current[nombre]
      if (!o) continue
      const desde = pulsado.current[nombre] ?? -9
      const e = Math.max(0, 1 - (t - desde) / 0.12)
      o.position.z = -HUNDIDO * e
    }
  })

  const PISTAS: Record<string, string> = {
    radio_btn_prev: 'Previous track',
    radio_btn_next: 'Next track',
    radio_btn_play: props.sonando ? 'Pause' : 'Play',
    radio_btn_eject: 'Eject',
    radio_knob_vol: props.encendido
      ? 'Turn it off' + String.fromCharCode(10) + 'scroll for volume'
      : 'Turn it on',
    radio_slot: 'CD slot',
  }

  const ACCIONES: Record<string, () => void> = {
    radio_btn_prev: props.onPrev,
    radio_btn_next: props.onNext,
    radio_btn_play: props.onPlay,
    radio_btn_eject: props.onEject,
    radio_knob_vol: props.onPower,
  }

  const material = (n: NombrePieza) =>
    n === 'radio_display'
      ? mats.display
      : n === 'radio_knob_vol'
        ? mats.knob
        : n.startsWith('radio_btn_')
          ? mats.button
          : mats.body

  return (
    <group>
      {PIEZAS.filter((n) => nodes[n]).map((n) => {
        const esPerilla = n === 'radio_knob_vol'
        const esBoton = n.startsWith('radio_btn_')
        return (
          <mesh
            key={n}
            name={n}
            ref={(o) => {
              if (esBoton) botones.current[n] = o
              if (esPerilla) (perilla as React.MutableRefObject<THREE.Object3D | null>).current = o
            }}
            geometry={nodes[n].geometry}
            material={material(n)}
            position={
              esPerilla && piezas.centroPerilla
                ? [piezas.centroPerilla.x, piezas.centroPerilla.y, piezas.centroPerilla.z]
                : [0, 0, 0]
            }
            onPointerOver={
              activo
                ? (e) => {
                    e.stopPropagation()
                    props.onHover(PISTAS[n] ?? null)
                  }
                : undefined
            }
            onPointerOut={activo ? () => props.onHover(null) : undefined}
            onWheel={
              activo && esPerilla
                ? (e) => {
                    props.onVolumen(props.volumen - Math.sign(e.deltaY) * 0.06)
                  }
                : undefined
            }
            onClick={
              activo
                ? (e) => {
                    const a = ACCIONES[n]
                    if (!a) return
                    e.stopPropagation()
                    pulsado.current[n] = performance.now() / 1000
                    a()
                  }
                : undefined
            }
          />
        )
      })}
    </group>
  )
}
