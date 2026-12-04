import { useThree } from '@react-three/fiber'
import { useEffect } from 'react'
import * as THREE from 'three'

/**
 * Precalentar los shaders.
 *
 * El problema que resuelve: al cambiar de pose la escena se frisaba un instante. No
 * era el movimiento de cámara ni la carga de texturas — era que en ese momento
 * aparecían por primera vez materiales que el navegador todavía no había compilado.
 *
 * Un material de three no es un objeto suelto: es un programa de GPU que se arma a
 * partir de qué mapas tiene, qué luces hay en la escena y qué opciones están
 * activadas. Compilarlo cuesta entre decenas y cientos de milisegundos y ocurre la
 * PRIMERA VEZ que ese material se dibuja. Si esa primera vez cae en el cuadro en que
 * arranca una transición, la transición empieza con un tirón.
 *
 * El caso peor es la caja del CD en la mano, que usa refracción: ese material obliga
 * a three a compilar una variante aparte y además a renderizar la escena otra vez por
 * detrás del plástico. Antes se compilaba justo al agarrar un disco.
 *
 * La solución es dibujarlo una vez cuando no molesta: durante la carga, en un rincón
 * del mundo donde no se ve. Un triángulo de un milímetro a cincuenta metros compila
 * exactamente el mismo programa que la caja entera.
 */

/** las variantes que hay que tener compiladas antes de la primera transición */
function materialesCalientes() {
  const refraccion = new THREE.MeshPhysicalMaterial({
    transmission: 1,
    thickness: 0.004,
    transparent: true,
    roughness: 0.07,
    clearcoat: 1,
    clearcoatRoughness: 0.05,
    ior: 1.58,
    normalMap: new THREE.Texture(),
    roughnessMap: new THREE.Texture(),
  })
  const metal = new THREE.MeshPhysicalMaterial({
    metalness: 1,
    roughness: 0.13,
    roughnessMap: new THREE.Texture(),
    clearcoat: 1,
  })
  const papel = new THREE.MeshStandardMaterial({ map: new THREE.Texture(), roughness: 0.86 })
  return [refraccion, metal, papel]
}

export function Precalentar() {
  const gl = useThree((s) => s.gl)
  const scene = useThree((s) => s.scene)
  const camera = useThree((s) => s.camera)

  useEffect(() => {
    const mats = materialesCalientes()
    const geo = new THREE.PlaneGeometry(0.001, 0.001)
    /*
      Lejos pero DENTRO del campo de visión: `compile` recorre lo visible, así que
      un objeto detrás de la cámara o fuera del frustum no compilaría nada. A
      cincuenta metros y de un milímetro no llega a ocupar un píxel.
    */
    const grupo = new THREE.Group()
    grupo.position.set(0, -40, -50)
    for (const m of mats) grupo.add(new THREE.Mesh(geo, m))
    scene.add(grupo)

    let vivo = true
    // dos cuadros: uno para que `compile` vea el grupo, otro para sacarlo
    requestAnimationFrame(() => {
      if (!vivo) return
      gl.compile(scene, camera)
      requestAnimationFrame(() => {
        scene.remove(grupo)
        for (const m of mats) m.dispose()
        geo.dispose()
      })
    })
    return () => {
      vivo = false
      scene.remove(grupo)
    }
  }, [gl, scene, camera])

  return null
}
