import { useFrame } from '@react-three/fiber'
import { useMemo, useRef } from 'react'
import * as THREE from 'three'

/**
 * La lluvia que cae afuera.
 *
 * Son segmentos de línea, no partículas: una gota vista de noche contra una luz no es un
 * punto, es una raya. Toda la animación vive en el vertex shader, así que son 4000 gotas
 * sin costo de CPU.
 *
 * El volumen tiene un agujero donde está el auto para que no llueva adentro de la cabina.
 */

/*
  ===========================================================================
  LA MISMA CANTIDAD DE GOTAS, PERO DONDE SE VEN
  ===========================================================================

  "Me gustaria que se note mas que esta lloviendo."

  Estaban 4000 gotas repartidas en 44 x 90 x 16 metros, o sea SESENTA Y TRES MIL
  metros cubicos: seis centesimas de gota por metro cubico. A esa densidad, mires
  donde mires no hay nada; y las pocas que hay estan casi todas lejos, donde una
  gota de 17 cm mide medio pixel y se la come el desenfoque.

  Lo que importa no es cuantas gotas hay en la ciudad: es cuantas cruzan el cono de
  lo que mirás. Asi que el volumen se achica hasta donde la camara puede verlas —el
  parabrisas de este auto es una ranura— y las mismas gotas quedan diez veces mas
  juntas. No cuesta un peso mas: son los mismos vertices.

  36 m de fondo no es poco: pasada esa distancia la gota ya no se resuelve. Lo que
  hay mas alla lo cuenta la bruma del parabrisas, que es como se ve de verdad.
*/
const COUNT = 5200
const AREA_X = 20
const AREA_Z = 36
const HEIGHT = 11

const vert = /* glsl */ `
uniform float uTime;
uniform float uSpeed;
uniform vec2  uWind;
attribute float aSeed;
attribute float aTail;
varying float vTail;
varying float vSeed;

void main() {
  vSeed = aSeed;
  vTail = aTail;

  vec3 p = position;

  // caída con wrap: cada gota tiene su propia velocidad
  float spd = uSpeed * (0.75 + aSeed * 0.5);
  float y = mod(p.y - uTime * spd, ${HEIGHT.toFixed(1)});

  vec3 q = vec3(p.x, y, p.z);

  // el viento inclina la lluvia y la desplaza más cuanto más arriba está
  q.xz += uWind * (y * 0.035);

  /*
    El rastro. Baja de 0.26-0.68 m a 0.09-0.25.

    Un trazo de 68 cm a seis metros de la cara, y encima desenfocado por la
    profundidad de campo, deja de ser una gota y pasa a ser un chorro: eran los
    "cachos gigantes". Una gota de lluvia cae a unos 8 m/s y una camara de cine la
    registra con 1/48 de segundo, asi que el rastro real mide unos 17 cm. Esto es
    eso, con variacion.
  */
  float len = 0.09 + aSeed * 0.16;
  q.y += aTail * len;
  q.xz += uWind * aTail * len * 0.5;

  gl_Position = projectionMatrix * modelViewMatrix * vec4(q, 1.0);
}
`

const frag = /* glsl */ `
precision highp float;
uniform vec3 uColor;
uniform float uOpacity;
varying float vTail;
varying float vSeed;

void main() {
  // la cola se desvanece hacia arriba, la cabeza de la gota es lo que brilla
  float a = (1.0 - vTail) * uOpacity * (0.35 + vSeed * 0.65);
  gl_FragColor = vec4(uColor, a);
}
`

export function RainFall({ intensity = 1 }: { intensity?: number }) {
  const mat = useRef<THREE.ShaderMaterial>(null)

  const geometry = useMemo(() => {
    const pos = new Float32Array(COUNT * 2 * 3)
    const seed = new Float32Array(COUNT * 2)
    const tail = new Float32Array(COUNT * 2)

    for (let i = 0; i < COUNT; i++) {
      let x = (Math.random() - 0.5) * AREA_X - 3
      let z = (Math.random() - 0.5) * AREA_Z - 14
      // agujero: adentro del auto no llueve
      if (Math.abs(x) < 1.3 && z > -2.2 && z < 2.4) {
        x += x >= 0 ? 2.6 : -2.6
      }
      const y = Math.random() * HEIGHT
      const s = Math.random()

      for (let k = 0; k < 2; k++) {
        const o = (i * 2 + k) * 3
        pos[o] = x
        pos[o + 1] = y
        pos[o + 2] = z
        seed[i * 2 + k] = s
        tail[i * 2 + k] = k // 0 = cabeza, 1 = cola
      }
    }

    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3))
    g.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1))
    g.setAttribute('aTail', new THREE.BufferAttribute(tail, 1))
    return g
  }, [])

  const uniforms = useMemo(
    () => ({
      uTime: { value: 0 },
      uSpeed: { value: 13.0 },
      uWind: { value: new THREE.Vector2(-0.9, 0.25) },
      uColor: { value: new THREE.Color('#9fb6cc') },
      /*
        0,30 y no 0,14.

        El criterio viejo —"casi invisible salvo cuando pasa por delante de una
        luz"— es correcto para la lluvia de FONDO, y ahi se cumple solo: el trazo es
        aditivo, asi que sobre el negro de la calle suma poco y sobre un farol suma
        mucho. Lo que no corresponde es usarlo para apagar tambien las que pasan
        cerca de la cara, que son las unicas que uno ve de verdad. Y ahora que la
        calle de atras esta dos pasos mas oscura (ver NOCHE en City.tsx), la lluvia
        tiene contra que recortarse.
      */
      uOpacity: { value: 0.3 * intensity },
    }),
    [intensity],
  )

  useFrame((state) => {
    if (!mat.current) return
    const t = state.clock.elapsedTime
    mat.current.uniforms.uTime.value = t
    // el viento cambia en rachas, no es constante
    mat.current.uniforms.uWind.value.set(-0.9 + Math.sin(t * 0.21) * 0.55, 0.25 + Math.sin(t * 0.13) * 0.3)
  })

  return (
    <lineSegments geometry={geometry} frustumCulled={false}>
      <shaderMaterial
        ref={mat}
        vertexShader={vert}
        fragmentShader={frag}
        uniforms={uniforms}
        transparent
        depthWrite={false}
        blending={THREE.AdditiveBlending}
      />
    </lineSegments>
  )
}
