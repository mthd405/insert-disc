import * as THREE from 'three'

/**
 * Dónde está mirando el ojo, en coordenadas del mundo y actualizado cada frame.
 *
 * Existe porque el desenfoque no puede apuntar a una constante. El CD en la mano no
 * está quieto: entra desde abajo con una animación, respira, y se inclina al
 * arrastrarlo. Con un punto fijo, el foco quedaba un par de centímetros detrás de la
 * caja — lo suficiente para que la caja saliera blanda y la ciudad, que casualmente
 * caía en el plano enfocado, saliera nítida. Exactamente al revés de lo que querés
 * cuando tenés un disco a veinte centímetros de la cara.
 *
 * Es un único Vector3 mutado en el lugar a propósito: pasarlo por estado de React
 * significaría re-renderizar la cadena de post sesenta veces por segundo.
 */
export const FOCUS_POINT = new THREE.Vector3(0, 1.05, -1.0)
