import { BlendFunction, Effect, EffectAttribute } from 'postprocessing'
import * as THREE from 'three'
import { FAROLES } from '../scene/faroles'

/**
 * EL AIRE (doc 11, punto 3).
 *
 * La noche de la referencia de Jav tiene aire: la distancia se aclara y se enfria, y
 * cada lampara tiene su halo en la neblina. La escena tenia una niebla exponencial
 * plana, que solo oscurece hacia un marron; no hay luz EN el aire. Este pase pone las
 * dos cosas que faltan, calculadas por pixel a partir de la profundidad:
 *
 *   - EL HALO DE CADA FAROL. La luz que una lampara le manda a la neblina a lo largo
 *     del rayo de cada pixel, hasta donde ese rayo choca con algo. Para una luz
 *     puntual en un medio que dispersa parejo, esa integral tiene solucion cerrada
 *     (la de "airlight" de Sun et al.):
 *
 *         t0 = distancia del ojo al punto del rayo mas cercano a la lampara
 *         h  = distancia de la lampara al rayo
 *         I  = ( atan((T - t0) / h) - atan(-t0 / h) ) / h
 *
 *     No es niebla pintada alrededor de un punto: es la luz que el aire devuelve, asi
 *     que el halo termina donde termina el aire (contra una pared, contra el techo
 *     del auto) y la lampara que esta fuera de cuadro igual deja su cono en el
 *     pedazo de aire que si se ve. Eso es lo que se ve por el parabrisas: no la
 *     lampara, la parte de abajo de su cono.
 *
 *     Encima, dos cosas que hacen que se lea como un farol y no como una bola: la
 *     dispersion va mas hacia adelante (Henyey-Greenstein), asi que el halo se
 *     aprieta alrededor de la fuente cuando se la mira; y el farol alumbra para
 *     abajo, asi que el aire de arriba de la lampara recibe poco.
 *
 *   - EL VELO DE LA DISTANCIA, frio y apenas mas claro que el negro, que separa los
 *     planos: lo cercano queda contrastado y lo lejano se aplana y se va al azul.
 *     Respira: la densidad se mueve despacio con el viento.
 *
 * Y adentro de la cabina, apenas: el tramo de aire entre el ojo y el tablero es de
 * un metro, asi que el halo de los faroles de afuera casi no lo toca. Lo que si hay
 * es un velo calido muy tenue proporcional a ese tramo, que es el polvo del auto
 * iluminado por la calle.
 *
 * Va DESPUES de la oclusion ambiental y ANTES del desenfoque: el aire esta en la
 * escena, no en la lente, asi que el bokeh tiene que deshacerlo junto con la calle.
 */

/*
  Solo los faroles a menos de 90 m. Los de la fila que siguen (hasta 176 m) estan ahi
  por su estela en el asfalto; en el aire, lo que llega de ellos atraviesa cien metros
  de niebla y es un 3 % de lo de los cercanos. Sacarlos parte el costo del pase a la
  mitad: el lazo corre por cada pixel de la pantalla.
*/
const LAMPARAS = FAROLES.filter((f) => f.lampara[2] > -90)
const N = LAMPARAS.length

const fragmentShader = /* glsl */ `
uniform vec4 uLamparas[${N}];
uniform mat4 uCamMundo;
uniform mat4 uProjInv;
uniform float uCerca;
uniform float uLejos;
uniform float uTiempo;
uniform float uHalo;
uniform vec3 uSodio;
uniform vec3 uVelo;
uniform float uDensidad;
uniform float uCabina;
uniform float uVer;

float ruido(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float a = fract(sin(dot(i, vec2(127.1, 311.7))) * 43758.5453);
  float b = fract(sin(dot(i + vec2(1.0, 0.0), vec2(127.1, 311.7))) * 43758.5453);
  float c = fract(sin(dot(i + vec2(0.0, 1.0), vec2(127.1, 311.7))) * 43758.5453);
  float d = fract(sin(dot(i + vec2(1.0, 1.0), vec2(127.1, 311.7))) * 43758.5453);
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}

void mainImage(const in vec4 inputColor, const in vec2 uv, const in float depth, out vec4 outputColor) {
  // el rayo de este pixel, en el mundo
  vec4 dv = uProjInv * vec4(uv * 2.0 - 1.0, 1.0, 1.0);
  vec3 dirVista = normalize(dv.xyz / dv.w);
  vec3 dir = normalize(mat3(uCamMundo) * dirVista);
  vec3 ojo = uCamMundo[3].xyz;

  // hasta donde llega: la profundidad pasada a metros sobre el rayo
  float zVista = (uCerca * uLejos) / ((uLejos - uCerca) * depth - uLejos);
  float T = depth >= 0.9999 ? uLejos : zVista / dirVista.z;

  // el viento: la densidad sube y baja despacio, distinta en cada direccion
  vec2 rumbo = vec2(atan(dir.x, -dir.z) * 3.0, dir.y * 9.0);
  float viento = 0.75 + 0.5 * ruido(rumbo + vec2(uTiempo * 0.05, uTiempo * 0.013));

  vec3 aire = vec3(0.0);
  for (int i = 0; i < ${N}; i++) {
    vec3 L = uLamparas[i].xyz - ojo;
    float t0 = dot(L, dir);
    float h = sqrt(max(dot(L, L) - t0 * t0, 0.0));
    h = max(h, 0.25);
    float I = (atan((T - t0) / h) - atan(-t0 / h)) / h;
    // hacia adelante: el halo se aprieta alrededor de la fuente
    float cosA = t0 / max(length(L), 1e-3);
    float g = 0.78;
    float hg = (1.0 - g * g) / pow(1.0 + g * g - 2.0 * g * cosA, 1.5);
    // el farol alumbra para abajo: el aire de arriba de la lampara casi no recibe
    vec3 P = ojo + dir * clamp(t0, 0.0, T);
    float abajo = smoothstep(0.25, -0.45, (P.y - uLamparas[i].y) / max(length(P - uLamparas[i].xyz), 1e-3));
    // lo que se pierde en el camino, de la lampara al ojo
    float lejos = exp(-length(L) * 0.035);
    aire += uSodio * (uLamparas[i].w * I * (0.04 + 0.12 * hg) * mix(0.3, 1.0, abajo) * lejos);
  }
  aire *= uHalo * viento;

  // el velo frio de la distancia
  // empieza a los 10 m: la calle de al lado queda contrastada y se aplana lo lejos
  float velo = (1.0 - exp(-uDensidad * max(T - 10.0, 0.0))) * viento;
  vec3 col = mix(inputColor.rgb, uVelo, velo * 0.6) + uVelo * velo * 0.4;

  // el polvo de la cabina, en el tramo de aire de adentro
  col += uSodio * uCabina * min(T, 2.5);

  outputColor = vec4(col + aire, inputColor.a);
  // ?airever=1: la distancia que lee el pase, en metros / 40
  if (uVer > 0.5) outputColor = vec4(vec3(T / 40.0), 1.0);
}
`

export interface AireOpciones {
  halo?: number
  densidad?: number
  cabina?: number
}

export class AireEffect extends Effect {
  constructor({ halo = 1, densidad = 0.02, cabina = 1 }: AireOpciones = {}) {
    super('AireEffect', fragmentShader, {
      blendFunction: BlendFunction.NORMAL,
      attributes: EffectAttribute.DEPTH,
      uniforms: new Map<string, THREE.Uniform>([
        ['uLamparas', new THREE.Uniform(LAMPARAS.map(({ lampara: [x, y, z], aire }) => new THREE.Vector4(x, y, z, aire)))],
        ['uCamMundo', new THREE.Uniform(new THREE.Matrix4())],
        ['uProjInv', new THREE.Uniform(new THREE.Matrix4())],
        ['uCerca', new THREE.Uniform(0.05)],
        ['uLejos', new THREE.Uniform(220)],
        ['uTiempo', new THREE.Uniform(0)],
        ['uHalo', new THREE.Uniform(halo)],
        // sodio, en lineal: el mismo naranja de las lamparas, apagado
        ['uSodio', new THREE.Uniform(new THREE.Vector3(0.016, 0.0072, 0.0019))],
        // el velo: un gris azulado apenas por encima del negro
        ['uVelo', new THREE.Uniform(new THREE.Vector3(0.016, 0.021, 0.029))],
        ['uDensidad', new THREE.Uniform(densidad)],
        ['uCabina', new THREE.Uniform(cabina * 0.05)],
        ['uVer', new THREE.Uniform(0)],
      ]),
    })
  }

  syncCamera(cam: THREE.PerspectiveCamera) {
    ;(this.uniforms.get('uCamMundo')!.value as THREE.Matrix4).copy(cam.matrixWorld)
    ;(this.uniforms.get('uProjInv')!.value as THREE.Matrix4).copy(cam.projectionMatrixInverse)
    this.uniforms.get('uCerca')!.value = cam.near
    this.uniforms.get('uLejos')!.value = cam.far
  }

  update(_r: THREE.WebGLRenderer, _b: THREE.WebGLRenderTarget, dt: number) {
    this.uniforms.get('uTiempo')!.value += dt
  }

  set halo(v: number) {
    this.uniforms.get('uHalo')!.value = v
  }
  set densidad(v: number) {
    this.uniforms.get('uDensidad')!.value = v
  }
  set cabina(v: number) {
    this.uniforms.get('uCabina')!.value = v * 0.05
  }
}
