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

/**
 * Empezar a contar de nuevo. Lo llama la escena al arrancar (doc 13, C): el tiempo de
 * carga no es "estar quieto", y contado desde la carga la pista salia en el mismo
 * instante en que aparecia el auto, antes de que nadie pudiera mirar nada.
 */
export function contarDesdeAhora() {
  w.__ultimoGesto = performance.now()
}

/** segundos desde el ultimo clic, rueda o tecla */
export function segundosQuieto() {
  return (performance.now() - (w.__ultimoGesto ?? 0)) / 1000
}

/*
  LO QUE LA PERSONA YA APRENDIO, EN ESTA CARGA (doc 13, C).

  Cada pista se retira para siempre cuando se hace lo que pide: abrir el apoyabrazos,
  tocar la tecla de la luz. Eso se anota aca y NO se guarda en el navegador: en cada
  carga las pistas vuelven, y se ponen en cero ademas en el momento en que la escena
  arranca (`started`), que es lo que de verdad faltaba.

  La causa de que no se vieran nunca: el precalentado de shaders (scene/Precalentar)
  abre el apoyabrazos detras del logo de carga para compilar sus materiales, y la
  pista del apoyabrazos lo tomaba como "ya lo abrio". Se retiraba antes de que la
  persona entrara al auto.

  `?pistas=reset` las pone en cero y borra cualquier marca de pistas que hubiera
  quedado en localStorage de versiones viejas. Hoy no se guarda ninguna: es por las
  dudas, como pidio el documento.
*/
export interface Aprendido {
  apoyabrazos: boolean
  tecla: boolean
}
const wa = window as unknown as { __aprendido?: Aprendido }
export const aprendido: Aprendido = wa.__aprendido ?? { apoyabrazos: false, tecla: false }
wa.__aprendido = aprendido

export function reiniciarPistas() {
  aprendido.apoyabrazos = false
  aprendido.tecla = false
}

if (new URLSearchParams(location.search).get('pistas') === 'reset') {
  reiniciarPistas()
  try {
    for (const k of Object.keys(localStorage)) if (/pista/i.test(k)) localStorage.removeItem(k)
  } catch {
    /* sin acceso a localStorage: no hay nada que borrar */
  }
}

/**
 * Lo que se esta mostrando ahora de la pista de la tecla (el brillo del LED mientras
 * respira, 0 si no hay pista). La del apoyabrazos se lee de `pista.alfa`. Lo mira la
 * prueba automatica (doc 13, C4).
 */
const ws = window as unknown as { __senalPistas?: { tecla: number } }
export const senalPistas = ws.__senalPistas ?? { tecla: 0 }
ws.__senalPistas = senalPistas
