/*
  LA RUEDA COMO ZOOM: arriba te acerca a lo que estas señalando, abajo te aleja.

  Una vuelta de rueda no es un evento: es una rafaga. El mouse manda uno por muesca,
  y el panel tactil de una Mac manda decenas por gesto, y despues sigue mandando
  mientras dura la inercia. Si cada evento hiciera algo, un solo gesto hacia abajo
  soltaria el disco, cerraria el apoyabrazos y te sacaria del foco de un tiron.

  Por eso se agrupan: es el MISMO gesto mientras los eventos lleguen a menos de
  PAUSA ms uno del otro, y cada gesto hace UNA cosa. El primero que la hace la marca
  (`usarGesto`) y el resto del gesto ya no hace nada. La perilla del volumen tambien
  marca el gesto: girar el volumen hacia abajo no te saca de la radio.

  El seguimiento va en fase de captura sobre la ventana, asi corre antes que
  cualquier otro: antes del de react-three-fiber (la perilla, la tapa) y antes del de
  la vista del disco.
*/

const PAUSA = 250

/*
  El estado vive en la ventana y no en el modulo: con la recarga en caliente el
  modulo se vuelve a evaluar, y un escuchador viejo escribiendo en variables viejas
  dejaba el gesto marcado para siempre.
*/
interface Gesto {
  ultimo: number
  usado: boolean
}
const w = window as unknown as { __gestoRueda?: Gesto }
const gesto: Gesto = w.__gestoRueda ?? { ultimo: -Infinity, usado: false }

if (!w.__gestoRueda) {
  w.__gestoRueda = gesto
  window.addEventListener(
    'wheel',
    (e) => {
      if (e.timeStamp - gesto.ultimo > PAUSA) gesto.usado = false
      gesto.ultimo = e.timeStamp
    },
    { capture: true, passive: true },
  )
}

export function gestoUsado() {
  return gesto.usado
}

export function usarGesto() {
  gesto.usado = true
}

/**
 * Hacia donde va la rueda como zoom: 1 acercarse (arriba), -1 alejarse (abajo), 0
 * nada. Se ignora el desplazamiento de costado del panel tactil y el pellizco
 * (que llega como rueda con Ctrl y es el zoom del navegador).
 */
export function sentidoZoom(e: { deltaX: number; deltaY: number; ctrlKey?: boolean }) {
  if (e.ctrlKey) return 0
  if (Math.abs(e.deltaY) <= Math.abs(e.deltaX)) return 0
  return e.deltaY < 0 ? 1 : -1
}
