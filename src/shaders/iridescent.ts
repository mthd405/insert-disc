import * as THREE from 'three'

/**
 * El arcoíris del reverso de un CD.
 *
 * No es una textura: en un disco real los surcos de datos son una rejilla de difracción
 * concéntrica, así que el color depende de desde dónde lo mirás. Si fuera un mapa pintado,
 * al girar el disco el arcoíris giraría con él y se notaría el truco al instante.
 *
 * Esto se inyecta en un MeshPhysicalMaterial en vez de ser un ShaderMaterial suelto, para
 * no perder la iluminación real de la escena: el disco sigue recibiendo el farol de sodio
 * y el reflejo de los neones, y encima de eso aparece la difracción.
 */

export interface DiscMaterial {
  material: THREE.MeshPhysicalMaterial
  /** llamar cada frame con la cámara y el mesh, para saber desde dónde se está mirando */
  sync: (camera: THREE.Camera, mesh: THREE.Object3D) => void
}

export function makeDiscMaterial(opts: { strength?: number } = {}): DiscMaterial {
  const uCamLocal = { value: new THREE.Vector3(0, 0, 1) }
  const uStrength = { value: opts.strength ?? 1 }

  const material = new THREE.MeshPhysicalMaterial({
    color: '#b9bec8',
    metalness: 1.0,
    roughness: 0.085,
    clearcoat: 1.0,
    clearcoatRoughness: 0.08,
    side: THREE.FrontSide,
  })

  material.onBeforeCompile = (shader) => {
    shader.uniforms.uCamLocal = uCamLocal
    shader.uniforms.uIriStrength = uStrength

    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vLocalPos;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\n  vLocalPos = position;`)

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        /* glsl */ `#include <common>
        varying vec3 vLocalPos;
        uniform vec3 uCamLocal;
        uniform float uIriStrength;

        vec3 spectrum(float h){
          return clamp(abs(mod(h * 6.0 + vec3(0.0, 4.0, 2.0), 6.0) - 3.0) - 1.0, 0.0, 1.0);
        }`,
      )
      .replace(
        '#include <emissivemap_fragment>',
        /* glsl */ `#include <emissivemap_fragment>
        {
          vec2 r   = vLocalPos.xy;
          float rad = length(r);
          vec3 Vl  = normalize(uCamLocal - vLocalPos);

          // cuánto se inclina la vista respecto del radio en este punto:
          // esto es lo que hace que el arcoíris barra el disco cuando lo girás
          vec2 rdir = rad > 0.0001 ? r / rad : vec2(1.0, 0.0);
          float along = dot(rdir, normalize(Vl.xy + vec2(1e-5)));
          float grazing = 1.0 - abs(Vl.z);

          // la rejilla: muchas vueltas en poco radio, más el término de ángulo
          float h = fract(rad * 52.0 + along * 2.6 + grazing * 1.9);

          vec3 iri = spectrum(h);
          // el arcoíris aparece fuerte en ángulo rasante y casi desaparece de frente
          float amount = pow(grazing, 1.35) * 0.85 + 0.08;

          // el anillo de sujeción central no tiene datos: ahí no hay difracción
          float dataArea = smoothstep(0.019, 0.026, rad) * (1.0 - smoothstep(0.057, 0.0605, rad));

          totalEmissiveRadiance += iri * amount * dataArea * uIriStrength * 0.55;
        }`,
      )
  }

  // hace falta para que three recompile si cambia algo
  material.customProgramCacheKey = () => 'disc-iridescent-v1'

  const tmp = new THREE.Vector3()
  const sync = (camera: THREE.Camera, mesh: THREE.Object3D) => {
    tmp.setFromMatrixPosition(camera.matrixWorld)
    mesh.worldToLocal(tmp)
    uCamLocal.value.copy(tmp)
  }

  return { material, sync }
}
