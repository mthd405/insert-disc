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
 */
export function RadioModelada(props: AccionesRadio) {
  const { scene } = useGLTF(RUTA)
  const mats = useMemo(materiales, [])
  const raiz = useRef<THREE.Group>(null)
  const perilla = useRef<THREE.Object3D | null>(null)
  /** el estado de pulsado de cada botón: el tiempo en que se lo apretó */
  const pulsado = useRef<Record<string, number>>({})

  /*
    El glTF se clona antes de tocarlo. `useGLTF` cachea la escena por URL, así que
    pisarle los materiales al original ensucia cualquier otro uso del mismo archivo y,
    peor, sobrevive a los re-montajes en desarrollo.
  */
  const modelo = useMemo(() => scene.clone(true), [scene])

  const piezas = useMemo(() => {
    const out: Partial<Record<NombrePieza, THREE.Object3D>> = {}
    modelo.traverse((o) => {
      if ((PIEZAS as readonly string[]).includes(o.name)) {
        out[o.name as NombrePieza] = o
      }
    })
    const faltan = PIEZAS.filter((n) => !out[n])
    if (faltan.length) {
      // no es un error fatal: se dibuja lo que haya y se dice qué falta
      console.warn('radio.glb: faltan piezas ->', faltan.join(', '))
    }
    return out
  }, [modelo])

  // los materiales, por nombre
  useEffect(() => {
    modelo.traverse((o) => {
      const m = (o as THREE.Mesh).material as THREE.Material | undefined
      if (!m || Array.isArray(m)) return
      const reemplazo = (mats as Record<string, THREE.Material>)[m.name]
      if (reemplazo) (o as THREE.Mesh).material = reemplazo
    })
  }, [modelo, mats])

  // la pantalla
  useEffect(() => {
    const d = mats.display
    d.map = props.lcd
    d.needsUpdate = true
  }, [mats, props.lcd])

  // la ranura, para que el disco sepa adónde va
  useEffect(() => {
    const r = piezas.radio_slot
    if (r && props.onRanura) props.onRanura(r)
  }, [piezas, props])

  useEffect(() => {
    perilla.current = piezas.radio_knob_vol ?? null
  }, [piezas])

  useFrame((state) => {
    // la perilla sigue al volumen
    if (perilla.current) {
      const objetivo = (props.volumen - 0.5) * GIRO
      perilla.current.rotation.z += (objetivo - perilla.current.rotation.z) * 0.2
    }
    /*
      El pulsado. El origen de cada botón está en el centro de su cara TRASERA, así
      que hundirlo es moverlo sobre su propio +Z, hacia adentro de la carcasa. Dura
      ciento veinte milisegundos y vuelve solo: un botón que se queda hundido se lee
      a botón trabado.
    */
    const t = state.clock.elapsedTime
    for (const nombre of PIEZAS) {
      if (!nombre.startsWith('radio_btn_')) continue
      const o = piezas[nombre]
      if (!o) continue
      const desde = pulsado.current[nombre] ?? -9
      const e = Math.max(0, 1 - (t - desde) / 0.12)
      o.position.z = (o.userData.z0 ?? (o.userData.z0 = o.position.z)) - HUNDIDO * e
    }
  })

  const apretar = (nombre: string, accion: () => void) => (e: { stopPropagation: () => void }) => {
    e.stopPropagation()
    pulsado.current[nombre] = performance.now() / 1000
    accion()
  }

  /*
    Los manejadores van sobre el grupo y se deciden por el nombre de lo que se tocó,
    en vez de poner un `<primitive>` por pieza. Es lo que permite que el archivo pueda
    cambiar —un botón partido en dos mallas, una tapa nueva— sin tocar este código.
  */
  const quien = (e: { object: THREE.Object3D }) => {
    let o: THREE.Object3D | null = e.object
    while (o && !(PIEZAS as readonly string[]).includes(o.name)) o = o.parent
    return o?.name ?? null
  }

  const PISTAS: Record<string, string> = {
    radio_btn_prev: 'Previous track',
    radio_btn_next: 'Next track',
    radio_btn_play: props.sonando ? 'Pause' : 'Play',
    radio_btn_eject: 'Eject',
    radio_knob_vol: props.encendido ? 'Turn it off\nscroll for volume' : 'Turn it on',
  }

  return (
    <group
      ref={raiz}
      onPointerOver={(e) => {
        e.stopPropagation()
        const n = quien(e)
        props.onHover(n ? (PISTAS[n] ?? null) : null)
      }}
      onPointerOut={() => props.onHover(null)}
      onWheel={(e) => {
        if (quien(e) !== 'radio_knob_vol') return
        props.onVolumen(props.volumen - Math.sign(e.deltaY) * 0.06)
      }}
      onClick={(e) => {
        const n = quien(e)
        if (!n) return
        const acciones: Record<string, () => void> = {
          radio_btn_prev: props.onPrev,
          radio_btn_next: props.onNext,
          radio_btn_play: props.onPlay,
          radio_btn_eject: props.onEject,
          radio_knob_vol: props.onPower,
        }
        const a = acciones[n]
        if (a) apretar(n, a)(e)
      }}
    >
      <primitive object={modelo} />
    </group>
  )
}
