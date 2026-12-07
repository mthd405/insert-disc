import { useLoader } from '@react-three/fiber'
import { useEffect, useMemo } from 'react'
import * as THREE from 'three'
import { SVGLoader } from 'three/examples/jsm/loaders/SVGLoader.js'
import { antiAliasEspecular, pedirEntornoCabina, toparBrillo } from '../shaders/pbr'

/**
 * El volante: el cuero de las uniones y el emblema del centro (doc 13, A).
 *
 * ---------------------------------------------------------------------------
 * DONDE ESTA EL VOLANTE
 *
 * Medido sobre la malla `weel_default_0` del glb (ajuste de plano por componentes
 * principales y de circulo sobre los vertices del aro):
 *
 * - el plano del volante lo dan E1 (a la derecha) y E2 (para arriba, inclinado como
 *   la columna); N sale hacia el conductor;
 * - el aro va de 0,170 a 0,206 m del centro;
 * - los cuatro rayos, a 13,3°, 165,1°, -135° y -46,6° (los de arriba casi
 *   horizontales, los de abajo a 45°), de 0,122 a 0,160 m, unos ±10° de ancho;
 * - el pad del centro es una cupula de 45 mm de radio, con la punta a -7,9 mm sobre N.
 *
 * El glb no tiene transformaciones, asi que estas coordenadas son las del mundo.
 */
const E1 = new THREE.Vector3(0.99989, 0.01334, -0.00649)
const E2 = new THREE.Vector3(-0.01483, 0.90595, -0.42313)
const N = new THREE.Vector3(0.00024, 0.42318, 0.90604)
const CENTRO = new THREE.Vector3(-0.38017, 0.51284, -0.23943)
const RAYOS = [13.3, 165.1, -135, -46.6]

const num = (clave: string, porDefecto: number) => {
  if (typeof window === 'undefined') return porDefecto
  const v = parseFloat(new URLSearchParams(location.search).get(clave) ?? '')
  return Number.isFinite(v) ? v : porDefecto
}

/**
 * `?aro=0` deja el cuero solo en las uniones; por defecto va tambien en el aro entero.
 *
 * Decidido comparando las dos capturas (LOG, ronda 25): con el aro negro, las cuatro
 * uniones marrones se leian como parches sueltos pegados al volante. Con el aro
 * forrado, las uniones son la continuacion del forro y el volante se lee como lo que
 * eran los de cuero de los 90: aro y uniones de cuero, rayos y pad de goma.
 */
const ARO = num('aro', 1)

/*
  LA HENDIDURA, que es donde termina el cuero.

  Cada rayo tiene una ranura que lo cruza en diagonal antes de llegar al aro: ahi
  empieza la funda de la union, que en el modelo es su propia isla de UV. El cuero va
  de la ranura hacia afuera y no puede pasarse ni un milimetro, asi que el borde no es
  un radio sino esa linea: se ajusto una recta a los vertices del borde interno de
  cada funda (17 a 24 puntos por rayo, con 1,3 mm de residuo como mucho).

  Cada recta es (nx, ny, c) en el plano del volante: el cuero esta donde
  nx·x + ny·y > c, con la normal apuntando al aro. El orden es el de RAYOS.
*/
const HENDIDURAS = [
  new THREE.Vector3(0.9278, 0.3732, 0.1255),
  new THREE.Vector3(-0.9248, 0.3805, 0.1252),
  new THREE.Vector3(-0.6997, -0.7144, 0.129),
  new THREE.Vector3(0.6592, -0.752, 0.1296),
]

/*
  EL CUERO DE LAS UNIONES.

  El volante es una sola malla con un solo material, asi que el cuero no puede ser
  otra pieza: se decide pixel por pixel sobre el plano del volante. Una union es la
  funda de la punta del rayo: de la hendidura hasta el aro (0,174 m del centro), y a
  menos de 16° del eje del rayo (el rayo mide ±10°, asi que el borde lateral cae en
  el vacio y el cuero envuelve los costados y la cara de atras).

  El borde arranca 0,6 mm DESPUES de la hendidura: con el ancho de un pixel de
  suavizado, empezar justo en la recta lo pintaba de los dos lados de la ranura.

  Que se lea como cuero y no como un color:
  - EL TONO es tabaco oscuro, y se lo pone multiplicando al color que ya sale de la
    textura de cuero del volante: el poro, el desgaste y la luz horneada son los
    mismos, solo cambia el pigmento.
  - EL PORO es el del mapa de normales del volante (cuero de ambientCG a 11
    repeticiones por metro), que ya es fino.
  - LA COSTURA corre paralela a la hendidura, 3,5 mm adentro del cuero: puntadas de
    2,6 mm cada 4, de hilo un tono mas claro. El canto del cuero metido en la ranura
    ya lo dibuja la ranura misma, que es geometria. El ancho se ata al pixel para que
    no titile.
  - EL USO: el cuero es un poco mas liso que la goma del volante.
*/
const HEAD = /* glsl */ `
uniform vec3 uVolC;
uniform vec3 uVolE1;
uniform vec3 uVolE2;
uniform vec3 uCueroTinte;
uniform float uCueroAro;
uniform vec4 uRayos;
uniform vec3 uHend[4];

float volAng( float a, float b ) { return abs( mod( a - b + 180.0, 360.0 ) - 180.0 ); }
`

const MAPA = /* glsl */ `
float cuero = 0.0;
float costura = 0.0;
{
  vec3 dv = vTriPos - uVolC;
  vec2 pv = vec2( dot( dv, uVolE1 ), dot( dv, uVolE2 ) );
  float rv = length( pv );
  float av = degrees( atan( pv.y, pv.x ) );
  // el rayo mas cercano y su hendidura
  float aRayo = 999.0;
  vec3 hend = uHend[0];
  for ( int i = 0; i < 4; i++ ) {
    float ai = volAng( av, uRayos[i] );
    if ( ai < aRayo ) { aRayo = ai; hend = uHend[i]; }
  }
  float enRayo = 1.0 - smoothstep( 15.0, 17.0, aRayo );
  // distancia a la hendidura, positiva del lado del aro
  float dh = dot( pv, hend.xy ) - hend.z;
  float px = fwidth( dh ) + 0.0002;
  float enUnion = smoothstep( 0.0006, 0.0006 + px, dh ) * enRayo;
  enUnion *= 1.0 - smoothstep( 0.174, 0.177, rv );
  // el aro entero, si va
  float aro = uCueroAro * smoothstep( 0.165, 0.168, rv );
  cuero = max( enUnion, aro );

  // la costura: paralela a la hendidura, 3,5 mm adentro del cuero
  float banda = 1.0 - smoothstep( 0.00028, 0.00028 + px, abs( dh - 0.0035 ) );
  // a lo largo de la costura: la coordenada sobre la recta
  float s = dot( pv, vec2( -hend.y, hend.x ) ) / 0.004;
  float ds = fwidth( s ) + 0.02;
  float puntada = smoothstep( 0.0, ds, fract( s ) ) * ( 1.0 - smoothstep( 0.65 - ds, 0.65, fract( s ) ) );
  costura = banda * puntada * enRayo;

  diffuseColor.rgb *= mix( vec3( 1.0 ), uCueroTinte, cuero );
  diffuseColor.rgb = mix( diffuseColor.rgb, diffuseColor.rgb * 1.7 + vec3( 0.006, 0.004, 0.002 ), costura );
}
`

const RUGOSIDAD = /* glsl */ `
roughnessFactor = clamp( roughnessFactor, 0.015, 1.0 );
roughnessFactor *= mix( 1.0, 0.86, cuero );
roughnessFactor = mix( roughnessFactor, 0.7, costura );
`

/**
 * Le pone al material del volante el cuero de las uniones. Se llama sobre el material
 * BASE, antes de clonarlo con el lightmap: `clonarPBR` copia `onBeforeCompile`.
 */
export function cueroDelVolante(mat: THREE.MeshStandardMaterial) {
  /*
    El tinte es lo que se MULTIPLICA al gris del volante (albedo 0,036): tabaco oscuro
    es un marron de albedo 0,058 / 0,031 / 0,016, mas claro que la goma negra y
    saturado sin llegar al naranja (con 0,072 / 0,034 se leia suela, no tabaco). En
    una escena tan oscura un marron mas apagado se lee negro.
  */
  const tinte = new THREE.Vector3(0.058, 0.031, 0.016).divideScalar(0.036)
  const uniforms = {
    uVolC: { value: CENTRO },
    uVolE1: { value: E1 },
    uVolE2: { value: E2 },
    uCueroTinte: { value: tinte },
    uCueroAro: { value: ARO },
    uRayos: { value: new THREE.Vector4(...RAYOS) },
    uHend: { value: HENDIDURAS },
  }
  ;(mat as unknown as { uniformsVolante: typeof uniforms }).uniformsVolante = uniforms
  const previo = mat.onBeforeCompile
  mat.onBeforeCompile = (shader, renderer) => {
    previo.call(mat, shader, renderer)
    Object.assign(shader.uniforms, uniforms)
    const marcaMapa = 'diffuseColor.rgb *= 1.0 - 0.18 * uso;'
    const marcaRug = 'roughnessFactor = clamp( roughnessFactor, 0.015, 1.0 );'
    if (!shader.fragmentShader.includes(marcaMapa) || !shader.fragmentShader.includes(marcaRug)) {
      throw new Error('cueroDelVolante: el shader del volante cambio, no encuentro donde va el cuero')
    }
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\n' + HEAD)
      .replace(marcaMapa, marcaMapa + '\n' + MAPA)
      .replace(marcaRug, RUGOSIDAD)
  }
  const clave = mat.customProgramCacheKey
  mat.customProgramCacheKey = () => clave.call(mat) + '|volante'
  return mat
}

/*
  EL EMBLEMA: el logo de mthd_405 en metal, encastrado en el pad.

  Sale del SVG de la marca (public/brand/mthd_logo.svg) con SVGLoader y se extruye
  2,4 mm con un bisel de 0,7 mm: el bisel es lo que agarra los filos de luz
  de la calle, que en una pieza de canto recto no existen. Mide 44 mm, la mitad del
  pad, como el emblema de una marca.

  Metal satinado: rugosidad 0,3, no espejo. Un espejo de 44 mm a 60 cm de la cara
  devolveria un solo punto quemado del parabrisas y nada mas; satinado reparte la luz
  en todo el bisel. Y con techo de brillo, como el resto de lo que refleja.

  Se apoya con la cara de atras 1,8 mm por debajo de la punta de la cupula del pad:
  el pad baja hacia los bordes y asi el emblema queda hundido, no flotando.
*/
const TAMANO = 0.044
const PROFUNDO = 0.0024
const BISEL = 0.0007

/*
  EL FILO. Medido: con el material solo, el emblema sale casi negro aunque se le suba
  el entorno a 4. Es geometria y no material: la cara mira al conductor, asi que lo
  que refleja es lo que hay atras de la cabeza, que de noche es nada. El metal de un
  emblema de verdad se ve por los CANTOS, que miran para arriba y para los costados y
  agarran el parabrisas.

  Es lo mismo que paso con la carcasa del retrovisor (ver parcheEspejo en
  Interior.tsx) y se resuelve igual: un filo por Fresnel, con mas peso en los cantos
  que miran para arriba, del color de la luz de la calle (sodio). Y la cara, un brillo
  satinado muy bajo, lo justo para que se lea metal y no un agujero en el pad.
*/
function filoDelEmblema(mat: THREE.MeshStandardMaterial) {
  const uniforms = { uFilo: { value: num('filo', 0.9) }, uCara: { value: num('cara', 0.02) } }
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms)
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uFilo;\nuniform float uCara;')
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
  {
    vec3 V = normalize( vViewPosition );
    float frente = clamp( dot( normal, V ), 0.0, 1.0 );
    vec3 nMundo = normalize( ( vec4( normal, 0.0 ) * viewMatrix ).xyz );
    float arriba = 0.25 + 0.75 * smoothstep( -0.2, 0.7, nMundo.y );
    float filo = pow( 1.0 - frente, 2.5 ) * arriba;
    totalEmissiveRadiance += filo * vec3( 1.0, 0.56, 0.26 ) * uFilo;
    // la cara: satinado, mas claro arriba, donde le llega el parabrisas
    totalEmissiveRadiance += frente * vec3( 0.9, 0.82, 0.74 ) * uCara * ( 0.6 + 0.4 * smoothstep( -0.4, 0.6, nMundo.y ) );
  }`,
      )
  }
  mat.customProgramCacheKey = () => 'emblema-mthd'
  ;(mat as unknown as { uniformsFilo: typeof uniforms }).uniformsFilo = uniforms
  return mat
}

export function Emblema() {
  const svg = useLoader(SVGLoader, '/brand/mthd_logo.svg')

  const geo = useMemo(() => {
    const formas = svg.paths.flatMap((p) => SVGLoader.createShapes(p))
    const g = new THREE.ExtrudeGeometry(formas, {
      depth: PROFUNDO - 2 * BISEL,
      bevelEnabled: true,
      bevelThickness: BISEL,
      bevelSize: BISEL * 0.8,
      bevelSegments: 3,
      curveSegments: 6,
    })
    // de las unidades del SVG (y para abajo) a metros (y para arriba), centrado
    g.computeBoundingBox()
    const b = g.boundingBox!
    const lado = Math.max(b.max.x - b.min.x, b.max.y - b.min.y)
    const k = TAMANO / lado
    g.translate(-(b.min.x + b.max.x) / 2, -(b.min.y + b.max.y) / 2, BISEL)
    /*
      El SVG tiene la y para abajo. Espejar solo la y daria vuelta las caras; espejando
      tambien la z el determinante queda positivo y las caras siguen mirando afuera.
      La extrusion queda hacia z negativa, y se la vuelve a correr al lado positivo.
    */
    g.scale(k, -k, -1)
    g.translate(0, 0, PROFUNDO)
    return g
  }, [svg])
  useEffect(() => () => geo.dispose(), [geo])

  const mat = useMemo(
    () =>
      pedir(
        toparBrillo(
          antiAliasEspecular(
            filoDelEmblema(
              new THREE.MeshStandardMaterial({
                color: '#b9bdc3',
                metalness: 1,
                roughness: num('emblemaRug', 0.3),
                envMapIntensity: 1.4,
              }),
            ),
          ),
        ),
      ),
    [],
  )

  // la base del emblema, con los ejes del volante
  const { posicion, giro } = useMemo(() => {
    const m = new THREE.Matrix4().makeBasis(E1, E2, N)
    return {
      posicion: CENTRO.clone().addScaledVector(N, -0.0079 - 0.0018),
      giro: new THREE.Euler().setFromRotationMatrix(m),
    }
  }, [])

  return <mesh geometry={geo} material={mat} position={posicion} rotation={giro} />
}

function pedir<T extends THREE.MeshStandardMaterial>(m: T) {
  pedirEntornoCabina(m)
  return m
}
