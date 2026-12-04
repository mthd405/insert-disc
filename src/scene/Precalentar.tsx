import { useThree } from '@react-three/fiber'
import { useEffect } from 'react'
import * as THREE from 'three'
import { ALBUMS, useStore } from '../state/store'

/**
 * Precalentar: pasar la escena por TODOS sus estados antes de que la vea nadie.
 *
 * ---------------------------------------------------------------------------
 * LO QUE DIJO LA MEDICIÓN
 *
 * El punto F1 del documento pide medir en vez de adivinar, y la medición
 * (`scene/Medidor.tsx`) dio esto, en milisegundos de CPU adentro del cuadro:
 *
 *     estado            cuadros   medio    peor     programas de shader
 *     cabina                 16     7.2    18.1     77
 *     consola                13    86.3  1016.1     83
 *     inspect                 7   278.9  1889.4    102
 *     inspect-abierta       434     9.2    20.0    102
 *
 * O sea: la escena anda a siete milisegundos por cuadro y no se traba NUNCA… salvo
 * exactamente dos cuadros, el de abrir el apoyabrazos y el de agarrar un disco. Y la
 * última columna cuenta la historia entera: abrir el apoyabrazos compila seis
 * programas nuevos y agarrar un disco compila diecinueve. A unos cien milisegundos
 * por programa, eso es todo el tirón. No hay nada más que optimizar: el resto de la
 * escena ya está dentro del presupuesto.
 *
 * ---------------------------------------------------------------------------
 * POR QUÉ LA VERSIÓN ANTERIOR NO ALCANZABA
 *
 * La anterior ADIVINABA cuáles eran los materiales caros y los compilaba a mano
 * —uno con refracción, un metal, un papel— sobre planos de un milímetro. Acertaba en
 * el más caro, que era la refracción, y por eso mejoró algo; pero quedaban
 * diecinueve programas sin compilar, porque un programa de three no sale del material
 * solo: sale de la combinación de ese material con las luces que hay, con si tiene
 * lightmap, con si la escena tiene niebla, con cuántas luces de área, con el mapa de
 * entorno… Escribir a mano esa combinatoria es imposible de mantener y, como se ve,
 * imposible de acertar.
 *
 * Lo que sí funciona es no adivinar: LLEVAR LA ESCENA A CADA ESTADO y dejar que
 * three compile lo que de verdad hace falta. Dos cuadros por estado —uno para que
 * React monte los objetos, otro para compilarlos— y listo.
 *
 * Durante el precalentado se fuerza visible TODO lo que esté montado, incluso lo que
 * está apagado: `compile()` recorre solo lo visible, así que un objeto montado pero
 * invisible —el disco suelto que llevás a la radio, por ejemplo— no compilaría nada
 * y el tirón volvería a aparecer justo cuando lo sacás de la caja.
 *
 * Esto corre detrás de la portada, que tapa la pantalla entera. El costo es un
 * segundo y pico de carga, que es exactamente lo que el documento autoriza en el
 * bloque I: "puede tardar lo que haga falta".
 */

/*
  Los estados, en orden. Se escriben con `setState` directo y no con las acciones del
  store a propósito: las acciones disparan sonido, y precalentar no tiene que sonar.
*/
const PASOS: Record<string, unknown>[] = [
  // el apoyabrazos abierto, con un disco resaltado: el hover tiene su propia variante
  { consoleOpen: true, hoverId: ALBUMS[0].id, luzConsola: true },
  // un disco en la mano, caja cerrada: acá estaban los diecinueve programas
  { consoleOpen: false, hoverId: null, view: 'inspect', inspectId: ALBUMS[0].id },
  // la caja abierta: aparecen el disco, la bandeja y los papeles
  { caseOpen: true },
  // la contratapa
  { caseFlipped: true },
  // la guantera y la visera, que tienen sus propias filas de cajas
  { view: 'cabin', inspectId: null, caseOpen: false, caseFlipped: false, openDrawer: 'glovebox' },
  { openDrawer: 'visor' },
  // el equipo encendido con un disco adentro: el display tiene material propio.
  // `playing` queda en false para no arrancar el audio.
  { openDrawer: null, loadedId: ALBUMS[0].id, power: true, playing: false, dome: true },
]

/** el estado al que se vuelve cuando termina */
const LIMPIO: Record<string, unknown> = {
  consoleOpen: false,
  hoverId: null,
  luzConsola: false,
  view: 'cabin',
  inspectId: null,
  caseOpen: false,
  caseFlipped: false,
  openDrawer: null,
  loadedId: null,
  power: false,
  playing: false,
  dome: false,
  hover: null,
}

const SALTEAR =
  typeof window !== 'undefined' && new URLSearchParams(location.search).has('auto')

/** candado de pagina: el precalentado corre una sola vez, no una por montaje */
let corriendo = false

export function Precalentar({ onListo }: { onListo?: (paso: number, total: number) => void }) {
  const gl = useThree((s) => s.gl)
  const scene = useThree((s) => s.scene)
  const camera = useThree((s) => s.camera)

  useEffect(() => {
    /*
      UNA SOLA VEZ POR CARGA, y no una por montaje.

      En desarrollo React monta los efectos dos veces a propósito, para que se note
      cuando un efecto no sabe limpiarse. Acá eso dejaba dos precalentados corriendo
      a la vez, cada uno llevando la escena a un estado distinto: el que terminaba
      segundo pisaba el estado limpio del primero y la escena arrancaba en
      inspección, con un disco en la mano. Lo vi pasar tal cual.

      No alcanza con la bandera `vivo` del cierre, porque el que sobra ya aplicó su
      estado antes de que lo cancelen. Un candado de módulo sí: el precalentado es un
      trabajo de la PÁGINA, no del componente.

      Ojo con el candado: tiene que SOLTARSE si el montaje que lo tomó se va sin
      terminar, que es justamente lo que hace React en desarrollo. Si no, el primer
      montaje lo toma, lo cancelan enseguida, y el segundo —el que de verdad queda—
      se encuentra la puerta cerrada y no precalienta nada. Pasó: el logo de carga se
      quedaba clavado en el 45 %, que es donde termina la descarga y empieza el
      precalentado.
    */
    /*
      `?auto=1` saltea el precalentado entero.

      Es la bandera de captura: lleva directo a la cabina, sin logo y sin esperar. Y
      tiene que saltear TAMBIÉN el precalentado, no solo el logo — si no, la escena
      arranca pasando sola por todos los estados (la consola abierta, un disco en la
      mano, la contratapa) y cualquier captura sale en el medio de eso. Me pasó.

      El precio es que con esta bandera las transiciones tienen el tirón que el
      bloque F vino a sacar. Está bien: es para mirar cuadros fijos, no para probar
      la escena.
    */
    if (SALTEAR) {
      onListo?.(PASOS.length, PASOS.length)
      return
    }

    if (corriendo) return
    corriendo = true

    let vivo = true
    let completo = false

    /*
      Esperar cuadros de verdad y no un setTimeout: lo que hace falta es que React
      MONTE los objetos, y React monta cuando le toca, no cuando pasa un tiempo. Tres
      cuadros alcanzan de sobra; con uno solo no alcanzaba, y la medición lo mostró
      —después de precalentar, abrir el apoyabrazos seguía compilando veintidós
      programas, porque `compile()` llegaba a una escena que todavía no tenía montada
      la fila de diecinueve cajas.
    */
    const esperar = (n: number) =>
      new Promise<void>((listo) => {
        let quedan = n
        /*
          Cuadro o temporizador, lo que llegue primero.

          `requestAnimationFrame` es lo correcto —lo que hace falta es que React MONTE
          los objetos, y eso ocurre entre cuadros— pero un navegador suspende los
          cuadros de una pestaña que no se ve. Si alguien abre la escena en una
          pestaña de fondo y se va a hacer otra cosa, el precalentado se quedaría
          esperando un cuadro que no va a llegar y la carga no terminaría nunca.
          Medido acá mismo: en el panel de fondo el precalentado se cortaba a los
          sesenta y nueve programas de ciento treinta y dos, y los tirones volvían.

          React no usa los cuadros para su propio trabajo, así que con el temporizador
          alcanza: el montaje pasa igual.
        */
        const pedir = (f: () => void) => {
          let hecho = false
          const una = () => {
            if (hecho) return
            hecho = true
            f()
          }
          requestAnimationFrame(una)
          setTimeout(una, 60)
        }
        const paso = () => {
          if (!vivo) return listo()
          if (--quedan <= 0) return listo()
          pedir(paso)
        }
        pedir(paso)
      })

    const demora = (ms: number) => new Promise<void>((r) => setTimeout(r, ms))

    const correr = async () => {
      for (let i = 0; i < PASOS.length; i++) {
        if (!vivo) return
        useStore.setState(PASOS[i] as never)
        await esperar(3)
        if (!vivo) return

        /*
          Todo visible mientras se compila. `compile()` recorre con traverseVisible,
          así que lo que esté apagado no compila nada — y justamente lo que más
          cuesta, el disco suelto que se lleva hasta la radio, vive apagado hasta que
          lo sacás de la caja.
        */
        const ocultos: THREE.Object3D[] = []
        scene.traverse((o) => {
          if (!o.visible) {
            o.visible = true
            ocultos.push(o)
          }
        })
        /*
          compileAsync y no compile.

          Los dos crean los mismos programas; la diferencia es que el asincrónico usa
          KHR_parallel_shader_compile, que deja que el driver enlace los programas en
          sus propios hilos en vez de bloquear el nuestro. Con ciento diez programas
          a unas decenas de milisegundos cada uno, eso es la diferencia entre una
          pantalla congelada varios segundos y una carga que avanza.
        */
        /*
          Con tope de tiempo.

          `compileAsync` espera a que el driver termine de enlazar, y eso es lo
          correcto — pero si por lo que sea no termina, la carga se queda esperando
          para siempre y lo único que ve el usuario es un logo a medio llenar. Pasa
          de verdad: un navegador con la pestaña en segundo plano limita los
          temporizadores a uno por segundo, y el sondeo interno de three se vuelve
          lentísimo.

          Cuatro segundos por paso es de sobra cuando la ventana está a la vista. Si
          se vence, se sigue igual: el programa termina de compilar solo, y lo peor
          que puede pasar es que una transición tenga un tirón. Es muchísimo mejor
          que una carga que no termina nunca.
        */
        await Promise.race([gl.compileAsync(scene, camera), demora(4000)])
        for (const o of ocultos) o.visible = false
        if (!vivo) return
        onListo?.(i + 1, PASOS.length)
      }
      useStore.setState(LIMPIO as never)
      completo = true
      onListo?.(PASOS.length, PASOS.length)
    }

    void correr()
    return () => {
      vivo = false
      if (!completo) corriendo = false
      /*
        Si lo cortan a mitad de camino, la escena queda en el estado del ultimo paso
        —la consola abierta, un disco en la mano, lo que sea—. Dejarla asi seria
        arrancar en cualquier lado. Limpiar en la salida cuesta nada y es lo unico
        que garantiza que la escena empiece donde tiene que empezar.
      */
      useStore.setState(LIMPIO as never)
    }
  }, [gl, scene, camera, onListo])

  return null
}
