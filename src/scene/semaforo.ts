/**
 * El semaforo de la esquina, que ahora CAMBIA (doc 09, E).
 *
 * Estaba clavado en rojo, y eso dejaba a la calle sin sentido por los dos lados: los
 * autos que se alejaban pasaban en rojo, y el unico que frenaba lo hacia trece metros
 * antes de la esquina, en medio de la cuadra. Un semaforo de verdad es un reloj que
 * reparte la esquina entre dos calles, y ese reparto es lo que ordena todo lo que se
 * mueve adelante: la fila de luces rojas que espera, los faros que cruzan la avenida
 * de un lado a otro cuando a nosotros nos toca el rojo.
 *
 * Un solo reloj para todos —el de R3F—, asi el semaforo que se ve y los autos que le
 * hacen caso nunca se desfasan.
 */

export type Luz = 'verde' | 'amarillo' | 'rojo'
export type Via = 'calle' | 'avenida'

/*
  El ciclo, en segundos. El rojo de todos (`despeje`) es lo que deja vaciar la
  esquina: un auto que entro con el amarillo tarda unos cuatro segundos en cruzar
  los catorce metros de la avenida, y en ese tiempo no puede arrancar nadie del
  otro lado. Sin ese margen los autos de las dos calles se cruzaban adentro.
*/
const VERDE_CALLE = 13
const VERDE_AVENIDA = 12
const AMARILLO = 3
const DESPEJE = 2.5
export const CICLO = VERDE_CALLE + AMARILLO + DESPEJE + VERDE_AVENIDA + AMARILLO + DESPEJE

export function luzDe(via: Via, t: number): Luz {
  const u = ((t % CICLO) + CICLO) % CICLO
  // la calle arranca el ciclo; la avenida tiene su turno despues del despeje
  const inicio = via === 'calle' ? 0 : VERDE_CALLE + AMARILLO + DESPEJE
  const verde = via === 'calle' ? VERDE_CALLE : VERDE_AVENIDA
  const k = (((u - inicio) % CICLO) + CICLO) % CICLO
  if (k < verde) return 'verde'
  if (k < verde + AMARILLO) return 'amarillo'
  return 'rojo'
}
