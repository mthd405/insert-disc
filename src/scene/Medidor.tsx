import { useFrame, useThree } from '@react-three/fiber'
import * as THREE from 'three'
import { useEffect, useRef } from 'react'
import { useStore } from '../state/store'

/**
 * Cuánto tarda cada cuadro, de verdad.
 *
 * Esto es el punto F1 del documento, que es explícito: "medir de verdad, no adivinar".
 * Y hace falta precisamente porque adivinar acá sale mal. El tirón al abrir el
 * apoyabrazos o un disco dura uno o dos cuadros, así que mirando la pantalla no se
 * puede decir mucho más que "se trabó"; para saber QUÉ se trabó hace falta el número.
 *
 * Y hay una razón más puntual: yo no puedo ver la escena en movimiento. Comparo
 * capturas fijas, y además el panel del navegador se estrangula a 30 fps cuando no
 * está a la vista. Cualquier juicio mío sobre fluidez mirando sería inventado. El
 * medidor, en cambio, corre adentro de la página y mide el tiempo que mide el motor:
 * eso sí es un dato.
 *
 * Guarda cada cuadro con la etiqueta del estado en el que estaba la escena, así un
 * pico se puede atribuir a algo. Se lee desde la consola del navegador:
 *
 *     __cuadros.reset()                 // arranca a contar de cero
 *     __cuadros.peores(8)               // los ocho cuadros más largos, con su estado
 *     __cuadros.resumen()               // por estado: cuántos cuadros, el peor, cuántos pasan de 33 ms
 *
 * El umbral de 33 ms es el del documento: es el cuadro de 30 fps. Un cuadro más largo
 * que eso ya no se lee como "va a 55 en vez de 60", se lee como un tropezón.
 *
 * ---------------------------------------------------------------------------
 * QUÉ SE PUEDE MEDIR DESDE ACÁ Y QUÉ NO
 *
 * La primera versión de esto medía el tiempo de RELOJ entre cuadros, que es lo obvio,
 * y devolvió cuadros de 1006 ms parejos. No es que la escena vaya a un cuadro por
 * segundo: es que el navegador, cuando su ventana no está a la vista, baja
 * `requestAnimationFrame` a una vez por segundo. O sea que el tiempo entre cuadros,
 * medido mientras nadie mira la pantalla, no mide la escena: mide la política de
 * ahorro de energía del navegador. Ese número queda guardado en `reloj` y hay que
 * leerlo sabiendo esto.
 *
 * Lo que SÍ se puede medir sin que la ventana esté a la vista es el TRABAJO: cuántos
 * milisegundos de CPU se gastan adentro del cuadro. Eso no depende de cada cuánto
 * arranca el cuadro. Y resulta que es justo lo que interesa para un tirón de
 * transición, porque la causa típica —compilar un shader, subir una textura, generar
 * un mapa de entorno— es trabajo sincrónico que bloquea el hilo.
 *
 * Se mide con dos suscripciones al loop: una con prioridad muy baja, que corre
 * primero y marca el arranque, y otra con prioridad alta, que corre después del
 * render del compositor y marca el final. Entre las dos pasa todo el cuadro.
 *
 * Lo que queda afuera es el tiempo de GPU: `render()` encola comandos y vuelve. Para
 * los tirones de este proyecto alcanza, porque son de compilación y de subida, que
 * son de CPU. Un tirón puramente de GPU no lo veria este medidor.
 */

interface Cuadro {
  /** milisegundos de CPU adentro del cuadro: lo único que se puede medir desde acá */
  ms: number
  /** milisegundos de reloj entre un cuadro y el siguiente. Ver el comentario abajo. */
  reloj: number
  estado: string
  /** programas de shader compilados hasta ese momento */
  programas: number
  /** texturas vivas en la GPU: un salto acá es una subida, que cuesta como compilar */
  texturas: number
  /** llamadas de dibujo del cuadro */
  draws: number
  /** segundos desde que arrancó la medición */
  t: number
}

const TOPE = 2400 // unos cuarenta segundos a 60 fps
const LIMITE_MS = 33

export function Medidor() {
  const gl = useThree((s) => s.gl)
  const escena = useThree((s) => s.scene)
  const camara = useThree((s) => s.camera)
  const rayo = useThree((s) => s.raycaster)
  const buf = useRef<Cuadro[]>([])
  const t0 = useRef(0)
  const saltar = useRef(3)
  const arranque = useRef(0)
  const anterior = useRef(0)

  useEffect(() => {
    const api = {
      reset() {
        buf.current = []
        t0.current = performance.now() / 1000
        // los primeros cuadros después de un reset siempre son raros (el propio
        // reset, la consola del navegador abriéndose): no cuentan
        saltar.current = 3
        return 'midiendo'
      },
      crudo: () => buf.current.slice(),
      peores(n = 10) {
        return buf.current
          .slice()
          .sort((a, b) => b.ms - a.ms)
          .slice(0, n)
          .map((c) => ({
            ms: +c.ms.toFixed(1),
            reloj: +c.reloj.toFixed(0),
            prog: c.programas,
            tex: c.texturas,
            draws: c.draws,
            estado: c.estado,
            t: +c.t.toFixed(2),
          }))
      },
      resumen() {
        const por: Record<string, { n: number; peor: number; largos: number; suma: number }> = {}
        for (const c of buf.current) {
          const e = (por[c.estado] ??= { n: 0, peor: 0, largos: 0, suma: 0 })
          e.n++
          e.suma += c.ms
          if (c.ms > e.peor) e.peor = c.ms
          if (c.ms > LIMITE_MS) e.largos++
        }
        return Object.fromEntries(
          Object.entries(por).map(([k, v]) => [
            k,
            {
              cuadros: v.n,
              medio: +(v.suma / v.n).toFixed(1),
              peor: +v.peor.toFixed(1),
              sobre33: v.largos,
            },
          ]),
        )
      },
    }
    ;(window as unknown as Record<string, unknown>).__cuadros = api
    /*
      La escena, a mano desde la consola. No es un atajo de depuracion suelto: hay
      preguntas sobre la luz que SOLO se contestan mirando los materiales de verdad
      —si a una zona le llego el lightmap, con cuanta intensidad, en que canal de UV—
      y desde afuera no hay forma de verlas. Mirando la pantalla uno solo puede decir
      "esa parte esta negra", que es el sintoma, nunca la causa.
    */
    ;(window as unknown as Record<string, unknown>).__escena = escena
    ;(window as unknown as Record<string, unknown>).__camara = camara
    ;(window as unknown as Record<string, unknown>).__gl = gl
    /*
      Preguntarle al RAYO que hay bajo un punto de la pantalla, no al pixel.

      Hace falta porque hay preguntas de interaccion que mirando una captura no se
      contestan: con el apoyabrazos cerrado, un disco que asoma por detras de la tapa
      ocupa dos pixeles oscuros entre otros dos mil pixeles oscuros, y acertarle a
      ojo es cuestion de suerte. Esto devuelve la lista de objetos que el rayo
      atraviesa, en orden, que es exactamente lo que decide quien se lleva el clic.
    */
    ;(window as unknown as Record<string, unknown>).__bajoElPuntero = (
      xCss: number,
      yCss: number,
    ) => {
      const lienzo = gl.domElement
      const r = lienzo.getBoundingClientRect()
      rayo.setFromCamera(
        new THREE.Vector2(((xCss - r.left) / r.width) * 2 - 1, -((yCss - r.top) / r.height) * 2 + 1),
        camara,
      )
      return rayo.intersectObjects(escena.children, true).map((i) => ({
        nombre: i.object.name || '(sin nombre)',
        material: ((i.object as THREE.Mesh).material as THREE.Material | undefined)?.name ?? '',
        visible: i.object.visible,
        distancia: +i.distance.toFixed(3),
      }))
    }
    t0.current = performance.now() / 1000
  }, [escena, camara, rayo, gl])

  // prioridad muy baja: corre ANTES que nada, incluso antes de la máscara de lluvia
  useFrame(() => {
    arranque.current = performance.now()
  }, -1000)

  // prioridad alta: corre DESPUÉS del render del compositor, que va en prioridad 1
  useFrame(() => {
    if (saltar.current > 0) {
      saltar.current--
      anterior.current = performance.now()
      return
    }
    const ahora = performance.now()
    const s = useStore.getState()
    const estado =
      s.view === 'inspect'
        ? s.caseOpen
          ? 'inspect-abierta'
          : 'inspect'
        : s.consoleOpen
          ? 'consola'
          : (s.openDrawer ?? 'cabina')
    const b = buf.current
    b.push({
      ms: ahora - arranque.current,
      reloj: ahora - anterior.current,
      programas: gl.info.programs?.length ?? 0,
      texturas: gl.info.memory.textures,
      draws: gl.info.render.calls,
      estado,
      t: ahora / 1000 - t0.current,
    })
    anterior.current = ahora
    if (b.length > TOPE) b.shift()
  }, 1000)

  return null
}
