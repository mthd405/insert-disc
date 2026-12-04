import * as THREE from 'three'

/**
 * Las franjas de luz que el interior refleja.
 *
 * Es la pieza que faltaba para el punto B1 del documento: rim lights coherentes en
 * todo el interior, una línea finita de luz donde cada superficie curva mira hacia la
 * calle. La curva de arriba del tablero, la capota de los relojes, el borde de la
 * consola, los marcos de las rejillas, el apoyabrazos, las puertas.
 *
 * POR QUÉ UN RIM LIGHT NO SE PONE CON UNA LUZ
 *
 * Un rim light no es una luz: es un REFLEJO. Lo que se ve en el canto de una pieza
 * curva es la imagen de algo brillante que está en la dirección en que ese canto
 * refleja. Con una fuente puntual, el canto devuelve un punto, y un punto sobre una
 * curva es un lunar; con una fuente ALARGADA, el canto devuelve la franja entera, y
 * la franja estirándose a lo largo de la curva es literalmente lo que dibuja la
 * curva. Por eso un fotógrafo de autos trabaja con paneles de dos metros y no con
 * flashes: lo que dibuja la chapa es el reflejo de algo largo.
 *
 * Adentro de un auto de noche esas fuentes alargadas existen y son las aberturas: por
 * el parabrisas entra un rectángulo de calle iluminada de metro y medio de ancho, y
 * por cada ventanilla una franja alta y angosta. Lo único que hay que hacer es ponerlas
 * en el mapa de entorno, que es donde los materiales las van a buscar.
 *
 * CÓMO SE USA
 *
 * Estos paneles se agregan a la escena un instante, se captura un cubo desde adentro
 * de la cabina, y se sacan. Así el mapa resultante tiene las franjas Y la ciudad de
 * verdad detrás, en vez de un set armado que reemplaza la calle. Los materiales del
 * interior usan ese cubo como `envMap` propio; el resto de la escena sigue con la
 * sonda de ciudad sin franjas, porque un edificio no tiene por qué reflejar la luz
 * que entra por MI parabrisas.
 *
 * Las medidas salen de las aberturas reales, medidas sobre el modelo en
 * `src/scene/Glass.tsx`. Los paneles van un poco por fuera del vidrio y bastante más
 * grandes: lo que se refleja no es el marco del vidrio sino la calle que se ve a
 * través, que es mucho más ancha que la abertura.
 */

/** desde dónde se captura el cubo: el centro de la cabina, a la altura de los ojos */
export const CENTRO_CABINA = new THREE.Vector3(0, 0.78, 0.1)

interface Panel {
  color: string
  /** cuánto brilla. Es el multiplicador sobre el color, en lineal */
  fuerza: number
  tam: [number, number]
  pos: [number, number, number]
  rot: [number, number, number]
}

/*
  Las fuerzas son bajas a propósito.

  El trabajo de estas franjas es el BRILLO ESPECULAR, no aclarar la cabina: el relleno
  ya lo dan la luz horneada y la sonda de ciudad. Un panel que ilumina es un panel que
  se nota como truco; uno que solo se refleja es una ventana.
*/
const PANELES: Panel[] = [
  /*
    El parabrisas. Ancho, bajo y cálido.

    Va más ancho que la abertura (3,2 m contra 1,55) porque lo que se refleja en el
    tablero no es el marco del vidrio: es la calle que se ve a través, y la calle
    sigue para los costados. Un panel del ancho exacto de la abertura deja el reflejo
    cortado justo donde el tablero sigue curvando, y un reflejo que se corta en el
    medio de una curva se lee a error.
  */
  {
    color: '#ffb570',
    fuerza: 5.0,
    tam: [3.2, 0.52],
    pos: [0, 0.78, -2.2],
    rot: [0, 0, 0],
  },
  /*
    La ventanilla del conductor. Alta, angosta y fría.

    Es la franja que más trabaja: deja el filo de luz en el canto izquierdo del
    tablero, en el aro del volante y en el borde de la puerta, que son los tres bordes
    que uno tiene más cerca y los que más forma cuentan.
  */
  {
    color: '#cfe0ff',
    fuerza: 6.5,
    tam: [1.5, 0.68],
    pos: [-2.1, 0.82, 0.05],
    rot: [0, Math.PI / 2, 0],
  },
  /* la del acompañante: lo mismo pero más lejos, más tenue y del color del hotel */
  {
    color: '#ffc3a8',
    fuerza: 2.8,
    tam: [1.5, 0.6],
    pos: [2.1, 0.8, 0.0],
    rot: [0, -Math.PI / 2, 0],
  },
  /*
    La luneta de atrás. Casi nada, pero no cero: es lo que separa el borde de arriba
    del apoyabrazos y la parte de atrás de la consola del negro de alrededor.
  */
  {
    color: '#9fb4d8',
    fuerza: 1.3,
    tam: [1.6, 0.4],
    pos: [0, 0.85, 2.0],
    rot: [0, Math.PI, 0],
  },
  /*
    El asfalto mojado, desde abajo y adelante. Un panel grande, tenue y frío mirando
    hacia arriba: es lo que hace que la cara de abajo del tablero y el borde del
    volante no sean negro absoluto, sin tener que poner una luz de relleno.
  */
  {
    color: '#5a7490',
    fuerza: 1.0,
    tam: [4.0, 3.0],
    pos: [0, -0.9, -1.4],
    rot: [-Math.PI / 2, 0, 0],
  },
]

/**
 * Arma el grupo de paneles. Son `MeshBasicMaterial`, o sea que no reciben luz y no la
 * dan: existen solo para que algo los vea. Y lo único que los ve es la cámara de cubo
 * que arma el entorno, porque el grupo vive en la escena una sola vez, el tiempo de
 * seis renders.
 */
export function panelesCabina() {
  const g = new THREE.Group()
  g.name = 'paneles_cabina'
  for (const p of PANELES) {
    const col = new THREE.Color(p.color).multiplyScalar(p.fuerza)
    const m = new THREE.Mesh(
      new THREE.PlaneGeometry(p.tam[0], p.tam[1]),
      new THREE.MeshBasicMaterial({ color: col, side: THREE.DoubleSide, fog: false }),
    )
    m.position.set(...p.pos)
    m.rotation.set(...p.rot)
    g.add(m)
  }
  return g
}
