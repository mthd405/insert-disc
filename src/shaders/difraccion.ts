import * as THREE from 'three'

/**
 * EL ARCOÍRIS DE LA CARA DE DATOS, PERO FÍSICO.
 *
 * El brief tenía "sin arcoíris en el disco": el cliente quería luz real y no efecto.
 * Lo que se había descartado era `iridescent.ts`, un arcoíris PINTADO que barría el
 * disco según el radio y estaba siempre, hubiera luz o no. Santi lo pidió de vuelta
 * después de ver la caja de thecurseofmonkeyisland.com, con la condición de que sea el
 * físico y sutil.
 *
 * Esto es lo que hace un CD de verdad. Los surcos son una rejilla de difracción de
 * 1,6 micrones de paso; la luz que llega desde una dirección sale abierta en colores
 * según la ecuación de la rejilla:
 *
 *     (dirección de la luz) · radial = m · λ / d − (dirección de la vista) · radial
 *
 * O sea, para cada largo de onda λ y cada orden m, hay UNA dirección desde la que
 * tendría que venir la luz para que ese color llegue al ojo. Se muestrea el entorno en
 * esa dirección y se tiñe con el color de λ. Si ahí no hay nada brillante, no hay
 * arcoíris: de frente y contra lo oscuro, el disco es aluminio y nada más. Y donde hay
 * una franja de luz, sale abierta en un abanico de colores que se mueve con la cabeza,
 * como pasa con un CD bajo una lámpara.
 *
 * Además los surcos son concéntricos, así que el brillo se estira en RAYOS radiales
 * (anisotropía, ver el mapa de abajo). Eso es lo que hace que un CD se lea
 * como CD aunque no haya color.
 *
 * Se inyecta sobre el MeshPhysicalMaterial del disco, antes de `toparBrillo`: el techo
 * de brillo del CD (doc F1) también lo muerde a él.
 */

/** paso de pista de un CD, en nanómetros */
const PASO = 1600

/*
  Color de cada largo de onda: la aproximación de seis jorobas de Alan Zucconi
  ("Improving the Rainbow"), la misma que usa la caja de Monkey Island. Se calcula acá,
  en JS, porque los largos de onda son fijos: al shader llegan como constantes.
*/
function espectro(nm: number): [number, number, number] {
  const x = Math.min(1, Math.max(0, (nm - 400) / 300))
  const c1 = [3.54585104, 2.93225262, 2.41593945]
  const x1 = [0.69549072, 0.49228336, 0.2769988]
  const y1 = [0.02312639, 0.15225084, 0.52607955]
  const c2 = [3.9030714, 3.21182957, 3.96587128]
  const x2 = [0.11748627, 0.86755042, 0.6607786]
  const y2 = [0.8489713, 0.88445281, 0.73949448]
  const joroba = (c: number, x0: number, y0: number) => {
    const t = c * (x - x0)
    return Math.min(1, Math.max(0, 1 - t * t - y0))
  }
  return [0, 1, 2].map((i) => joroba(c1[i], x1[i], y1[i]) + joroba(c2[i], x2[i], y2[i])) as [
    number,
    number,
    number,
  ]
}

/** reparte n largos de onda entre 415 y 685 nm */
const ondas = (n: number) => Array.from({ length: n }, (_, i) => 415 + ((i + 0.5) * 270) / n)

/*
  Primer orden con seis colores y segundo con cuatro, a la mitad de fuerza. Son veinte
  lecturas del entorno por píxel, pero SOLO en la cara de datos (la otra cara la
  descarta el recorte de caras) y solo dentro de la zona grabada.
*/
const ORDENES: [number, number[], number][] = [
  [1, ondas(6), 1],
  [2, ondas(4), 0.55],
]

function glslDifraccion() {
  let cuerpo = ''
  const suma = [0, 0, 0]
  for (const [m, lista, peso] of ORDENES) {
    for (const nm of lista) {
      const c = espectro(nm).map((v) => v * peso)
      c.forEach((v, i) => (suma[i] += v * 2))
      const s = ((m * nm) / PASO).toFixed(5)
      const col = `vec3(${c.map((v) => v.toFixed(4)).join(', ')})`
      // los dos lados de la rejilla: +m y -m
      cuerpo += `      amb += difOrden( ${s}, vR, vT, N, R, T) * ${col};\n`
      cuerpo += `      amb += difOrden(-${s}, vR, vT, N, R, T) * ${col};\n`
    }
  }
  return { cuerpo, suma: `vec3(${suma.map((v) => v.toFixed(4)).join(', ')})` }
}

const VERT_HEAD = /* glsl */ `
varying vec3 vDifRadial;
varying float vDifRadio;
`
const VERT_BODY = /* glsl */ `
  // la dirección radial en espacio de vista: los surcos son círculos alrededor del eje
  vDifRadial = ( modelViewMatrix * vec4( position.xy, 0.0, 0.0 ) ).xyz;
  vDifRadio = length( position.xy );
`

function fragHead() {
  return /* glsl */ `
varying vec3 vDifRadial;
varying float vDifRadio;
uniform float uDifFuerza;

/* el mismo espectro de Zucconi, para las lamparitas, donde el largo de onda sale del ángulo */
vec3 difEspectro( float nm ) {
  float x = clamp( ( nm - 400.0 ) / 300.0, 0.0, 1.0 );
  vec3 t1 = vec3( 3.54585104, 2.93225262, 2.41593945 ) * ( x - vec3( 0.69549072, 0.49228336, 0.2769988 ) );
  vec3 t2 = vec3( 3.9030714, 3.21182957, 3.96587128 ) * ( x - vec3( 0.11748627, 0.86755042, 0.6607786 ) );
  vec3 c = clamp( 1.0 - t1 * t1 - vec3( 0.02312639, 0.15225084, 0.52607955 ), 0.0, 1.0 )
         + clamp( 1.0 - t2 * t2 - vec3( 0.8489713, 0.88445281, 0.73949448 ), 0.0, 1.0 );
  return c * step( 400.0, nm ) * step( nm, 700.0 );
}

/*
  Una lamparita. Acá es al revés que con el entorno: la dirección de la luz es UNA y lo
  que se despeja es el largo de onda. La suma de las componentes radiales de la luz y
  de la vista es m·λ/d; la componente a lo largo del surco tiene que dar casi cero, y
  esa tolerancia es la que deja el arcoíris como un RAYO que pasa por el centro, que es
  lo que hace un CD bajo una lámpara.
*/
vec3 difLampara( vec3 L, vec3 V, vec3 R, vec3 T ) {
  float x = abs( dot( L, R ) + dot( V, R ) );
  float y = dot( L, T ) + dot( V, T );
  float surco = exp( - y * y * 260.0 );
  if ( surco < 0.01 ) return vec3( 0.0 );
  vec3 c = difEspectro( x * ${PASO.toFixed(1)} )
         + difEspectro( x * ${(PASO / 2).toFixed(1)} ) * 0.55
         + difEspectro( x * ${(PASO / 3).toFixed(1)} ) * 0.3;
  return c * surco;
}

#if defined( USE_ENVMAP ) && defined( ENVMAP_TYPE_PMREM )
  /*
    Una dirección de luz posible para un orden y un largo de onda. Devuelve lo que
    hay en el entorno en esa dirección, menos un umbral: solo lo BRILLANTE se abre en
    colores, como en un disco de verdad, donde el cielo gris no hace arcoíris y una
    lamparita sí.
  */
  vec3 difOrden( float s, float vR, float vT, vec3 N, vec3 R, vec3 T ) {
    float a = s - vR;
    float h = 1.0 - a * a - vT * vT;
    if ( h <= 0.0 ) return vec3( 0.0 );
    vec3 l = R * a - T * vT + N * sqrt( h );
    vec3 w = transformDirectionByInverseViewMatrix( l, viewMatrix );
    vec3 c = textureLod( envMap, envMapRotation * w, roughnessToMip( 0.09 ) ).rgb;
    return max( c - 0.12, 0.0 ) * smoothstep( 0.0, 0.02, h );
  }
#endif
`
}

function fragBody() {
  const { cuerpo, suma } = glslDifraccion()
  return /* glsl */ `
#include <lights_fragment_end>
{
  // la zona grabada de un CD va de 23 a 58 mm de radio; el centro es policarbonato
  float grabado = smoothstep( 0.0225, 0.0240, vDifRadio ) * ( 1.0 - smoothstep( 0.0575, 0.0588, vDifRadio ) );
  if ( grabado > 0.0 ) {
    vec3 N = normal;
    vec3 R = vDifRadial - N * dot( vDifRadial, N );
    R = normalize( R + vec3( 1e-6 ) );
    vec3 T = cross( N, R );
    vec3 V = normalize( vViewPosition );
    // de canto casi rasante el policarbonato refleja todo y se come la difracción
    float nv = clamp( dot( N, V ), 0.0, 1.0 );
    float pasa = 1.0 - pow( 1.0 - nv, 5.0 );
    vec3 dif = vec3( 0.0 );

    #if defined( USE_ENVMAP ) && defined( ENVMAP_TYPE_PMREM )
    {
      float vR = dot( V, R );
      float vT = dot( V, T );
      vec3 amb = vec3( 0.0 );
${cuerpo}
      // normalizado por la suma de colores: una luz blanca da un arcoíris que, sumado, es blanco
      dif += amb / ${suma} * envMapIntensity;
    }
    #endif

    #if NUM_POINT_LIGHTS > 0
    {
      PointLight difPL;
      IncidentLight difDL;
      #pragma unroll_loop_start
      for ( int i = 0; i < NUM_POINT_LIGHTS; i ++ ) {
        difPL = pointLights[ i ];
        getPointLightInfo( difPL, geometryPosition, difDL );
        if ( difDL.visible ) {
          float nl = clamp( dot( N, difDL.direction ), 0.0, 1.0 );
          dif += difLampara( difDL.direction, V, R, T ) * difDL.color * nl * 0.35;
        }
      }
      #pragma unroll_loop_end
    }
    #endif

    totalEmissiveRadiance += dif * grabado * pasa * uDifFuerza;
  }
}
`
}

/*
  La dirección de la anisotropía. Un mapa chico donde cada píxel guarda una dirección
  (rg) y la fuerza (b): 1 en la zona grabada, 0 en el centro. Las UV del anillo son
  planas —(x, y) del disco llevados a 0..1—.

  Va la dirección RADIAL y no la de los surcos. En three el brillo se estira A LO LARGO
  de la dirección que se le da; con la de los surcos salían arcos curvos, que es un
  disco de vinilo. En un CD el reflejo de una lámpara es un rayo recto del centro al
  borde, perpendicular a los surcos.
*/
let surcos: THREE.DataTexture | null = null
function mapaDeSurcos() {
  if (surcos) return surcos
  const n = 256
  const datos = new Uint8Array(n * n * 4)
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const x = (i + 0.5) / n - 0.5
      const y = (j + 0.5) / n - 0.5
      const r = Math.hypot(x, y) || 1e-6
      // radio en metros sobre un disco de 6 cm
      const rm = r * 0.12
      const fuerza = Math.min(1, Math.max(0, (rm - 0.0225) / 0.0015)) * (rm < 0.0588 ? 1 : 0)
      const k = (j * n + i) * 4
      datos[k] = Math.round(((x / r) * 0.5 + 0.5) * 255)
      datos[k + 1] = Math.round(((y / r) * 0.5 + 0.5) * 255)
      datos[k + 2] = Math.round(fuerza * 255)
      datos[k + 3] = 255
    }
  }
  surcos = new THREE.DataTexture(datos, n, n, THREE.RGBAFormat)
  surcos.colorSpace = THREE.NoColorSpace
  surcos.magFilter = THREE.LinearFilter
  surcos.minFilter = THREE.LinearMipmapLinearFilter
  surcos.generateMipmaps = true
  surcos.needsUpdate = true
  return surcos
}

/** `?dif=0` apaga el arcoíris para comparar; `?dif=2` lo exagera para buscarlo */
const FUERZA =
  typeof window !== 'undefined' && new URLSearchParams(location.search).has('dif')
    ? parseFloat(new URLSearchParams(location.search).get('dif')!)
    : 0.9

/**
 * Le pone al material de la cara de datos la difracción y el brillo en rayos.
 * Va ANTES de `antiAliasEspecular` y `toparBrillo`, que encadenan sobre él.
 */
export function difraccion(mat: THREE.MeshPhysicalMaterial, fuerza = FUERZA) {
  mat.anisotropy = 0.45
  mat.anisotropyMap = mapaDeSurcos()
  const uFuerza = { value: fuerza }
  const previo = mat.onBeforeCompile
  mat.onBeforeCompile = (shader, renderer) => {
    previo?.call(mat, shader, renderer)
    shader.uniforms.uDifFuerza = uFuerza
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\n' + VERT_HEAD)
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n' + VERT_BODY)
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <envmap_physical_pars_fragment>', '#include <envmap_physical_pars_fragment>\n' + fragHead())
      .replace('#include <lights_fragment_end>', fragBody())
  }
  const clavePrevia = mat.customProgramCacheKey
  mat.customProgramCacheKey = () => (clavePrevia ? clavePrevia.call(mat) : '') + '|difraccion1'
  return mat
}
