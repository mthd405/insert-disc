import { Canvas } from '@react-three/fiber'
import { Suspense } from 'react'
import * as THREE from 'three'
import { useAudio } from './audio/useAudio'
import { Scene } from './scene/Scene'
import { Hud } from './ui/Hud'

export function App() {
  useAudio()

  return (
    <>
      <Canvas
        dpr={[1, 1.75]}
        gl={{
          antialias: false,
          powerPreference: 'high-performance',
          alpha: false,
          toneMapping: THREE.NoToneMapping,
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
    </>
  )
}
