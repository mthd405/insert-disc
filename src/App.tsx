import { Canvas } from '@react-three/fiber'
import { Suspense } from 'react'
import * as THREE from 'three'
import { useAudio } from './audio/useAudio'
import { Scene } from './scene/Scene'
import { Cargando } from './ui/Cargando'
import { Hud } from './ui/Hud'

export function App() {
  useAudio()

  return (
    <>
      <Canvas
        // mas pixeles de verdad: el resto de la cadena solo puede conservar
        // detalle, no inventarlo
        dpr={[1.25, 2]}
        gl={{
          // el antialias del contexto no se usa cuando hay EffectComposer: lo
          // resuelve el `multisampling` del composer, que es donde hay que subirlo
          antialias: false,
          powerPreference: 'high-performance',
          alpha: false,
          toneMapping: THREE.NoToneMapping,
          /*
            `?medir=1` deja el buffer de dibujo en pie despues de presentar.

            Hace falta porque las capturas de pantalla de este entorno no pasan de la
            resolucion del panel, y el criterio del bloque C de docs/05-correcciones.md
            esta escrito en pixeles de una captura de 1920x1080: medir las gotas en una
            imagen de 739 px de ancho y multiplicar por dos y medio no mide nada,
            porque a ese tamano una gota ocupa menos de un pixel y lo que se cuenta es
            el remuestreo. Con esto la medicion corre ADENTRO de la pagina, leyendo el
            canvas a su tamano real.

            Normalmente va apagado: conservar el buffer obliga al navegador a no
            reciclarlo y cuesta memoria y algo de velocidad en cada cuadro. Es una
            herramienta de medicion, no una opcion.
          */
          preserveDrawingBuffer:
            typeof window !== 'undefined' &&
            new URLSearchParams(location.search).has('medir'),
        }}
        camera={{ fov: 37.8, near: 0.05, far: 220, position: [-0.3657, 0.782, 0.9569] }}
        onCreated={({ gl }) => {
          gl.setClearColor('#04060a')
        }}
      >
        <Suspense fallback={null}>
          <Scene />
        </Suspense>
      </Canvas>
      <Hud />
      {/*
        El logo de carga va FUERA del Canvas y por encima de todo: mientras la escena
        se arma —y el armado incluye precalentar todos los estados, que es lo que mas
        tarda— esto es lo unico que se ve. Ver src/ui/Cargando.tsx.
      */}
      <Cargando />
    </>
  )
}
