/*
  LOS FAROLES DE SODIO, EN UN SOLO LUGAR (doc 11, puntos 1 y 3).

  Los dibuja la ciudad (City.tsx) y los usa el pase de aire (AireEffect) para el halo
  que cada uno deja en la neblina. Tienen que ser los mismos: un halo sin farol es un
  manchon sin lugar, que es exactamente lo que el doc 11 dice que hay que sacar, y un
  farol sin halo se ve pegado sobre la noche.

  Las posiciones son las de la LAMPARA, en metros del mundo.
*/

export interface Farol {
  /** la lampara, en coordenadas de mundo */
  lampara: [number, number, number]
  /** cuanto brilla en el aire, relativo: los lejanos de la fila valen 1 */
  aire: number
}

/*
  LA FILA DE LA CALLE QUE SIGUE (doc 11, punto 1).

  Desde el asiento, el parabrisas es una ranura: deja ver de unos 6 grados por debajo
  del horizonte a apenas 2 por encima, porque el techo baja hasta ahi. Medido
  proyectando cada lampara con la camara de manejo: una lampara a 6,4 m de alto
  tendria que estar a mas de 160 m para entrar en la ranura. Desde un auto bajo, el
  farol no se ve: se ven su CHARCO de luz en el asfalto, la parte de abajo de su cono
  en la neblina y su REFLEJO en el piso mojado, que caen todos dentro de la ranura. La
  cabeza aparece cuando uno levanta la vista o mira por la ventanilla.

  Asi que la fila va pasando la avenida, por la vereda de la izquierda, cada 12 m, de
  44 a 176 m: una hilera de charcos, conos y reflejos que se achica hacia el punto de
  fuga, que es la forma que el ojo lee como "faroles de una calle" aunque cada uno
  este desenfocado. Es la de la referencia de Jav, vista desde mas abajo.

  Por que tan larga (punto 2): el reflejo de una lampara a 6,4 m cae en el asfalto a
  0,78/7,18 de su distancia, y la franja de calle que se ve por el parabrisas empieza
  a 11 m. Solo las lamparas a mas de cien metros dejan su estela adentro del cuadro;
  las de 104 a 176 la dejan entre 11 y 19 m, en el medio de la calle.
*/
export const FILA: number[] = Array.from({ length: 12 }, (_, i) => -44 - 12 * i)
/** donde esta el poste (cordon de la izquierda) y cuanto sale el brazo hacia la calle */
export const FILA_POSTE_X = -7.45
export const FILA_BRAZO = 2.3
export const FILA_ALTO = 6.4

/*
  LOS FAROLES DE PARED (doc 11, punto 1).

  La fila de la calle no entra en el cuadro. Mapeado con rayos desde la camara de
  manejo (un rayo por celda; "ve afuera" si lo primero opaco que toca esta a mas de
  3 m): el borde de arriba del parabrisas queda a 1 grado sobre el horizonte casi en
  todo el ancho, y el unico bolsillo que sube mas, a la derecha del espejo, lo ocupa
  el puesto de diarios. Donde si entra una lampara es en la VENTANILLA del chofer,
  en su esquina de adelante: ahi se ve la fachada de enfrente a unos veinte metros,
  hasta dos metros y medio de alto. Un farol de pared sobre la puerta de la esquina,
  a 2,3 m, cae adentro. En Buenos Aires son los faroles de brazo corto de las ochavas
  y de las puertas de los locales.

  Los dos que siguen, pasando la avenida al lado del cartel de LOTERIA, quedan con la
  lampara arriba del borde del parabrisas; de ellos se ve el abanico en la pared y el
  charco, y la lampara cuando uno levanta la vista.

  `en` es el punto de la fachada donde se atornilla; `giro` orienta el farol (sin giro
  mira hacia +x); `piso` es la altura del piso debajo (la vereda o la calzada).
*/
export interface FarolDePared {
  en: [number, number, number]
  giro: number
  piso: number
}
export const PARED: FarolDePared[] = [
  { en: [-11.45, 2.4, -18.6], giro: 0, piso: 0.08 },
  { en: [-11.5, 3.0, -42.5], giro: 0, piso: 0.08 },
  { en: [-11.5, 3.1, -53.5], giro: 0, piso: 0.08 },
]

/** la densidad de la niebla de la escena (Lighting.tsx), para los materiales que la hacen a mano */
export const NIEBLA = 0.017

export const FAROLES: Farol[] = [
  // los de la vereda del auto (Streetlight en City.tsx: poste en x 1,35, brazo 1,42)
  { lampara: [-0.07, 6.5, -9], aire: 1.4 },
  { lampara: [-0.07, 6.5, -19.4], aire: 1.4 },
  { lampara: [-0.07, 6.5, -37], aire: 1 },
  { lampara: [-0.07, 6.5, 5], aire: 0.8 },
  // el de enfrente, con el brazo largo hasta el medio de la calle
  { lampara: [-3.2, 6.5, -6], aire: 1 },
  // la fila de la calle que sigue
  ...FILA.map((z) => ({ lampara: [FILA_POSTE_X + FILA_BRAZO, FILA_ALTO, z] as [number, number, number], aire: 1 })),
  // los de pared: la lampara sale medio metro de la fachada
  ...PARED.map(({ en: [x, y, z], giro }) => ({
    lampara: [x + 0.55 * Math.cos(giro), y - 0.1, z - 0.55 * Math.sin(giro)] as [number, number, number],
    aire: 0.6,
  })),
]
