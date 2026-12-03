import { BlendFunction, Effect, EffectAttribute } from 'postprocessing'
import * as THREE from 'three'

/**
 * Lluvia sobre el parabrisas.
 *
 * Una gota no es una mancha: es una LENTE. Y una lente convergente mirando algo que
 * está lejos no lo desenfoca, lo da vuelta. Por eso en una foto de un parabrisas
 * mojado cada gota tiene adentro una miniatura invertida de la calle, y por eso un
 * farol detrás de una gota aparece como un punto nítido y brillante en vez de como
 * una mancha difusa. Esa inversión es la diferencia entre "vidrio sucio" y "vidrio
 * con agua", y es lo único que el ojo necesita para creerlo.
 *
 * Cómo se consigue: dentro de la gota la superficie es un casquete esférico, así que
 * la normal se inclina en proporción a la distancia al centro. Al refractar, el rayo
 * se desvía HACIA el centro; cuando esa desviación supera el radio de la gota, la
 * imagen que se ve adentro queda invertida. Alcanza con muestrear la imagen ya
 * renderizada en `uv - q * fuerza`, con q la posición normalizada dentro de la gota.
 *
 * El resto de lo que vende la toma:
 *
 * - Entre gota y gota el vidrio NO está limpio: hay una película de agua que difumina.
 *   Esa bruma es la que convierte la calle en manchones de luz, que es exactamente
 *   como se ve en las referencias: afuera no hay nada legible, hay bokeh.
 * - Las gotas son muchas y casi todas chiquitas. La distribución importa: con un
 *   tamaño medio parejo se lee a textura de videojuego. Van seis capas con grillas
 *   de escalas primas entre sí y cada una rotada, para que no se vea la cuadrícula.
 * - Cada gota tiene un punto especular. Es lo que las hace existir cuando lo que
 *   tienen detrás está oscuro.
 *
 * La máscara NO sale de la distancia. Sale de renderizar los vidrios solos en un
 * render target aparte (`scene/RainMask.tsx`), que entrega dónde hay vidrio y a qué
 * distancia está. Antes se usaba la profundidad —todo lo que estuviera a más de
 * 1.15 m se mojaba— y el tablero terminaba mojado, porque la capota del instrumental
 * y el fondo del tablero se van más lejos que eso. La distancia nunca fue la pregunta
 * correcta: la pregunta es si entre este píxel y yo hay un vidrio.
 *
 * IMPORTANTE: este pase va DESPUÉS del bloom. Las gotas tienen que refractar las luces
 * ya florecidas; al revés, cada gota se ve como mugre en vez de multiplicar los faroles.
 */

const fragmentShader = /* glsl */ `
uniform float uTime;
uniform float uNear;
uniform float uFar;
uniform float uIntensity;
uniform float uBlur;
uniform vec2  uAspect;
uniform vec2  uTexel;
uniform sampler2D uMask;

float hash11(float p){
  p = fract(p * 0.1031);
  p *= p + 33.33;
  p *= p + p;
  return fract(p);
}

vec2 hash22(vec2 p){
  vec3 p3 = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.xx + p3.yz) * p3.zy);
}

vec3 hash32(vec2 p){
  vec3 p3 = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
  p3 += dot(p3, p3.yxz + 33.33);
  return fract((p3.xxy + p3.yzz) * p3.zyx);
}

float linearDepth(float d){
  float z = d * 2.0 - 1.0;
  return (2.0 * uNear * uFar) / (uFar + uNear - z * (uFar - uNear));
}

mat2 rot(float a){
  float c = cos(a), s = sin(a);
  return mat2(c, -s, s, c);
}

/*
  Una capa de gotas quietas.

  Grilla con jitter: una gota por celda, con el radio siempre por debajo de media
  celda para no tener que mirar las vecinas. La irregularidad no sale de la celda
  sino de superponer varias capas con escalas y rotaciones que no son múltiplos
  entre sí. Es mucho más barato que un Voronoi y a esta densidad no se distingue.

  Devuelve: xy = desplazamiento de refracción, z = máscara, w = especular.
*/
vec4 dropLayer(vec2 p, float cells, float seed, float rMin, float rMax, float fill, float ang){
  vec2 q = rot(ang) * p;
  vec2 gp = q * cells;
  vec2 cell = floor(gp);
  vec2 f = fract(gp);

  vec3 h = hash32(cell + seed);
  // no todas las celdas tienen gota: si están todas, se ve la grilla
  if (h.x > fill) return vec4(0.0);

  vec2 centre = vec2(0.5) + (hash22(cell + seed * 1.7) - 0.5) * 0.74;
  // la mayoría chicas y unas pocas gordas: elevar al cubo sesga la distribución
  float r = mix(rMin, rMax, h.y * h.y * h.y);

  vec2 d = f - centre;
  float dist = length(d);
  if (dist > r) return vec4(0.0);

  // posición normalizada adentro de la gota
  vec2 n = d / r;
  float nz = sqrt(max(0.0, 1.0 - dot(n, n)));

  // el borde no es un corte: hay un menisco de un par de píxeles
  float mask = smoothstep(r, r * 0.86, dist);

  /*
    La refracción. El signo es NEGATIVO a propósito: desvía hacia el centro, y con
    suficiente fuerza la miniatura de adentro queda invertida, que es lo que pasa
    de verdad. El desplazamiento se divide por cells para volver a espacio UV.
  */
  float power = r * 3.5;
  vec2 off = -(rot(-ang) * n) * power / cells;

  // reflejo especular del casquete. Luz desde arriba a la izquierda, como el farol.
  vec3 L = normalize(vec3(-0.45, 0.62, 0.64));
  float spec = pow(max(0.0, dot(normalize(vec3(n * 0.8, nz)), L)), 46.0);

  return vec4(off, mask, spec);
}

/*
  Las gotas que corren.

  Una que se juntó con otras y ya pesa demasiado baja dejando un reguero de gotitas
  y, sobre todo, un surco LIMPIO: por donde pasó, el vidrio queda sin la película de
  agua y ahí se ve nítido. Ese contraste entre el surco limpio y la bruma de al lado
  es la mitad del efecto.
*/
vec4 runLayer(vec2 p, float cols, float t, float seed){
  float col = floor(p.x * cols);
  vec3 h = hash32(vec2(col, seed));
  if (h.x > 0.42) return vec4(0.0);

  float speed = 0.035 + h.y * 0.085;
  // zigzag: el agua no baja derecho, sigue la suciedad del vidrio
  float wig = sin(p.y * 22.0 + h.z * 6.28) * 0.004 + sin(p.y * 7.3 + h.y * 6.28) * 0.007;
  float cx = (col + 0.5) / cols + wig;
  float dx = (p.x - cx) * uAspect.x;

  float head = fract(h.z + t * speed);
  float dy = p.y - head;

  float r = 0.009 + h.y * 0.013;
  vec4 out4 = vec4(0.0);

  // la cabeza
  float dh = length(vec2(dx, dy * 0.75));
  if (dh < r) {
    vec2 n = vec2(dx, dy * 0.75) / r;
    float nz = sqrt(max(0.0, 1.0 - dot(n, n)));
    out4.xy = -n * r * 1.9;
    out4.z = smoothstep(r, r * 0.85, dh);
    vec3 L = normalize(vec3(-0.45, 0.62, 0.64));
    out4.w = pow(max(0.0, dot(normalize(vec3(n * 0.8, nz)), L)), 46.0);
  }

  // el reguero de gotitas que quedó arriba, dentro de la estela reciente
  if (dy > 0.0 && dy < 0.34) {
    float bead = fract(dy * 36.0 + h.y * 10.0);
    float br = r * (0.3 + 0.34 * hash11(floor(dy * 36.0) + col)) * (1.0 - dy / 0.34);
    float db = length(vec2(dx, (bead - 0.5) / 36.0));
    if (db < br && br > 0.0008) {
      vec2 n = vec2(dx, (bead - 0.5) / 36.0) / br;
      float m = smoothstep(br, br * 0.8, db);
      if (m > out4.z) {
        out4.xy = -n * br * 1.9;
        out4.z = m;
        out4.w = pow(max(0.0, n.y * 0.5 + 0.5), 20.0) * 0.5;
      }
    }
  }
  return out4;
}

/* se queda con la gota de arriba, no las promedia: dos gotas no se transparentan */
vec4 topmost(vec4 a, vec4 b){
  return b.z > a.z ? b : a;
}

/* bruma del agua sobre el vidrio: una cruz de 9 tomas, suficiente a esta escala */
vec3 haze(vec2 uv, float radius){
  vec3 c = texture2D(inputBuffer, uv).rgb * 0.26;
  vec2 e = uTexel * radius;
  c += texture2D(inputBuffer, uv + vec2( e.x, 0.0)).rgb * 0.115;
  c += texture2D(inputBuffer, uv + vec2(-e.x, 0.0)).rgb * 0.115;
  c += texture2D(inputBuffer, uv + vec2(0.0,  e.y)).rgb * 0.115;
  c += texture2D(inputBuffer, uv + vec2(0.0, -e.y)).rgb * 0.115;
  c += texture2D(inputBuffer, uv + e * 0.72).rgb * 0.0725;
  c += texture2D(inputBuffer, uv - e * 0.72).rgb * 0.0725;
  c += texture2D(inputBuffer, uv + vec2(e.x, -e.y) * 0.72).rgb * 0.0725;
  c += texture2D(inputBuffer, uv + vec2(-e.x, e.y) * 0.72).rgb * 0.0725;
  return c;
}

void mainImage(const in vec4 inputColor, const in vec2 uv, const in float depth, out vec4 outputColor){
  /*
    Dos condiciones, no una. Hay gotas si:
      1. en este píxel hay vidrio, y
      2. lo que se ve está MÁS LEJOS que ese vidrio.

    La segunda es la que impide que llueva sobre el espejo retrovisor y el pilar A,
    que están delante del parabrisas y por lo tanto de este lado del agua.
  */
  vec2 m = texture2D(uMask, uv).rg;
  float sceneDist = linearDepth(depth);
  float beyond = smoothstep(0.03, 0.30, sceneDist - m.g);
  float outside = m.r * beyond;

  if (outside < 0.004 || uIntensity < 0.01) {
    outputColor = inputColor;
    return;
  }

  float t = uTime;
  vec2 p = vec2(uv.x * uAspect.x, uv.y);

  /*
    Seis capas. Las escalas no son múltiplos entre sí y cada una va rotada un ángulo
    distinto: así las seis cuadrículas nunca coinciden y el ojo no encuentra el patrón.
    Las finas llevan mucho relleno (el vidrio está cubierto de gotitas) y las gruesas
    muy poco (una gota gorda cada tanto).
  */
  vec4 d = vec4(0.0);
  d = topmost(d, dropLayer(p, 118.0, 11.3, 0.07, 0.17, 0.90, 0.0));
  d = topmost(d, dropLayer(p,  83.0, 27.9, 0.08, 0.20, 0.78, 0.7));
  d = topmost(d, dropLayer(p,  57.0, 43.1, 0.09, 0.22, 0.62, 1.9));
  d = topmost(d, dropLayer(p,  38.0, 61.7, 0.10, 0.26, 0.44, 2.8));
  d = topmost(d, dropLayer(p,  25.0, 83.3, 0.11, 0.28, 0.26, 4.1));
  d = topmost(d, dropLayer(p,  16.0, 97.7, 0.12, 0.30, 0.13, 5.3));

  d = topmost(d, runLayer(uv, 11.0, t, 3.0));
  d = topmost(d, runLayer(uv, 17.0, t, 71.0));

  float mask = d.z * uIntensity;

  // La película de agua entre las gotas. Es lo que convierte la calle en manchones
  // de luz: en las referencias afuera no se lee nada, son luces desenfocadas.
  vec3 wet = haze(uv, 3.4 * uBlur);
  vec3 lens = haze(uv + d.xy * uIntensity, 0.9);

  vec3 col = mix(wet, lens, mask);

  /*
    El brillo de la gota NO es libre: lo toma de lo que tiene detrás.

    Con un especular de valor fijo, las gotas sobre una pared oscura se encienden
    igual que las que tienen un farol atrás y todo el parabrisas se lee como nieve.
    Una gota sobre fondo negro es negra. Por eso el especular se escala con la
    luminancia de lo que hay detrás, y queda apenas un piso mínimo para que el
    borde del menisco siga existiendo.
  */
  float behind = dot(wet, vec3(0.2126, 0.7152, 0.0722));
  col *= 1.0 + mask * 0.28;
  col += d.w * mask * (0.035 + behind * 1.5) * vec3(1.0, 0.97, 0.92);

  /*
    El menisco: solo el filo claro.

    Es lo que hace que una gota sobre fondo negro siga siendo visible. La tensión
    superficial levanta el borde de la gota y ese reborde capta luz rasante, así que
    toda gota tiene un filo más claro que su entorno.

    Antes esto además oscurecía el interior del anillo (col *= 1 - rim*0.42) y estaba
    mal: sobre fondo oscuro, que es casi toda esta escena, un borde negro no se lee
    como agua, se lee como mugre pegada al vidrio.
  */
  float rim = d.z * (1.0 - d.z) * 4.0 * uIntensity;
  col += rim * 0.07 * vec3(0.82, 0.9, 1.0);

  // el agua tira a frío y come un poco de saturación
  col = mix(col, col * vec3(0.93, 0.97, 1.06), 0.3);

  outputColor = vec4(mix(inputColor.rgb, col, outside), inputColor.a);
}
`

export interface RainGlassOptions {
  intensity?: number
  blur?: number
}

export class RainGlassEffect extends Effect {
  constructor({ intensity = 1, blur = 1 }: RainGlassOptions = {}) {
    super('RainGlassEffect', fragmentShader, {
      blendFunction: BlendFunction.NORMAL,
      attributes: EffectAttribute.DEPTH,
      uniforms: new Map<string, THREE.Uniform>([
        ['uTime', new THREE.Uniform(0)],
        ['uNear', new THREE.Uniform(0.05)],
        ['uFar', new THREE.Uniform(200)],
        ['uIntensity', new THREE.Uniform(intensity)],
        ['uBlur', new THREE.Uniform(blur)],
        ['uAspect', new THREE.Uniform(new THREE.Vector2(1, 1))],
        ['uTexel', new THREE.Uniform(new THREE.Vector2(1 / 1280, 1 / 720))],
        ['uMask', new THREE.Uniform(null)],
      ]),
    })
  }

  update(_renderer: THREE.WebGLRenderer, _inputBuffer: THREE.WebGLRenderTarget, deltaTime: number) {
    const t = this.uniforms.get('uTime')!
    t.value += deltaTime
  }

  setSize(width: number, height: number) {
    const a = this.uniforms.get('uAspect')!.value as THREE.Vector2
    a.set(Math.max(1, width / height), 1)
    const texel = this.uniforms.get('uTexel')!.value as THREE.Vector2
    texel.set(1 / Math.max(1, width), 1 / Math.max(1, height))
  }

  syncCamera(camera: THREE.PerspectiveCamera) {
    this.uniforms.get('uNear')!.value = camera.near
    this.uniforms.get('uFar')!.value = camera.far
  }

  set intensity(v: number) {
    this.uniforms.get('uIntensity')!.value = v
  }
  set blurAmount(v: number) {
    this.uniforms.get('uBlur')!.value = v
  }

  /** el render target donde se dibujaron los vidrios solos */
  set mask(t: THREE.Texture | null) {
    this.uniforms.get('uMask')!.value = t
  }
}
