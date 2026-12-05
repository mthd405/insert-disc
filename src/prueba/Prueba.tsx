import { useFrame, useThree } from '@react-three/fiber'
import { useEffect } from 'react'
import { instalarPrueba, metro, PRUEBA_FLUJO, registrarContexto } from './flujo'

/**
 * El enganche de la prueba con la escena. Solo existe con `?prueba=flujo`.
 *
 * Son dos cosas:
 *
 * 1. Registrar la camara, la escena y el lienzo, que es lo que le permite a la prueba
 *    saber DONDE esta cada blanco en pantalla. Sin esto habria que escribir
 *    coordenadas a mano, y una coordenada a mano deja de valer en cuanto alguien
 *    mueve una pieza un centimetro: la prueba seguiria "pasando" clickeando el aire.
 *
 * 2. Medir el trabajo de cada cuadro. Las dos prioridades no son un detalle: con
 *    `-1000` este `useFrame` corre ANTES que todos los demas y con `1000` corre
 *    DESPUES del compositor, asi que la diferencia es el cuadro entero. Medido entre
 *    dos llamadas de `requestAnimationFrame` seria otra cosa: seria la pausa del
 *    panel del navegador, que estrangula el dibujado a un cuadro por segundo y no
 *    tiene nada que ver con lo que tarda la pagina.
 *
 * Que haya prioridades distintas de cero no cambia el modo de dibujo: la escena ya
 * dibuja a mano desde que existen `RainMask` y el compositor, los dos con prioridad.
 */
export function Prueba() {
  const gl = useThree((s) => s.gl)
  const camera = useThree((s) => s.camera)
  const scene = useThree((s) => s.scene)

  useEffect(() => {
    if (!PRUEBA_FLUJO) return
    registrarContexto({ canvas: gl.domElement, camara: camera, escena: scene, gl })
    instalarPrueba()
  }, [gl, camera, scene])

  useFrame(() => metro.empieza(), -1000)
  useFrame(() => metro.termina(), 1000)

  return null
}
