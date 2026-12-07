/*
  LAS PISTAS (doc 10, D1).

  Un cartel como el del cursor, pero anclado a un objeto y no al puntero: aparece al
  lado del apoyabrazos cuando hace rato que nadie toca nada, para decir que ahi adentro
  estan los discos. Lo escribe la escena —que sabe donde cae el objeto en pantalla cada
  cuadro— y lo dibuja el Hud, que lo lee en su propio requestAnimationFrame y mueve el
  div a mano, igual que el cartel del cursor: sesenta cambios por segundo no pasan por
  React.

  Estado de modulo colgado de la ventana, por la misma razon que el gesto de la rueda:
  con la recarga en caliente conviven dos copias del modulo y la escena y el Hud podrian
  quedar mirando copias distintas.
*/
export interface Pista {
  texto: string
  /** posicion en pixeles CSS dentro de la ventana */
  x: number
  y: number
  /** 0 oculto, 1 del todo visible */
  alfa: number
}

const w = window as unknown as { __pista?: Pista; __ultimoGesto?: number }
export const pista: Pista = w.__pista ?? { texto: '', x: 0, y: 0, alfa: 0 }
w.__pista = pista

/*
  Lo ultimo que hizo la persona: un clic, la rueda o una tecla. Mover el mouse NO
  cuenta, a proposito: mirar alrededor buscando que hacer es justamente el momento en
  que la pista sirve.
*/
if (w.__ultimoGesto === undefined) {
  w.__ultimoGesto = performance.now()
  const marcar = () => {
    w.__ultimoGesto = performance.now()
  }
  window.addEventListener('pointerdown', marcar, { capture: true, passive: true })
  window.addEventListener('wheel', marcar, { capture: true, passive: true })
  window.addEventListener('keydown', marcar, { capture: true, passive: true })
}

/** segundos desde el ultimo clic, rueda o tecla */
export function segundosQuieto() {
  return (performance.now() - (w.__ultimoGesto ?? 0)) / 1000
}
