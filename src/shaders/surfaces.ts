import * as THREE from 'three'

/**
 * Relieve de superficie.
 *
 * Esto es lo que separa un blockout de una escena. Una caja con un color plano se lee
 * como una caja aunque la luz sea perfecta: no tiene con qué devolver la luz distinto
 * en cada milímetro. Lo que hace que un tablero parezca vinilo de 1994 no es el color,
 * es el grano: miles de hoyitos irregulares que rompen el reflejo especular.
 *
 * El método: se dibuja un MAPA DE ALTURA en escala de grises con Canvas 2D (rápido y
 * controlable) y después se deriva el MAPA DE NORMALES por diferencias centrales. Eso
 * da relieve de verdad que responde a cada luz que pasa, a diferencia de pintar las
 * sombras en el color, que queda fijo y se delata en cuanto algo se mueve.
 *
 * Todo se genera una sola vez y se comparte. Cuando dos materiales necesitan la misma
 * textura con repeticiones distintas se usa `tile()`, que clona el objeto Texture pero
 * reutiliza el mismo `source`: three sube los pixeles a la GPU una vez sola.
 */

function canvas(w: number, h: number) {
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  const ctx = c.getContext('2d')!
  return { c, ctx }
}

function rng(seed: number) {
  let s = seed >>> 0 || 1
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0
    return s / 4294967296
  }
}

/** textura de datos: normales y rugosidad NO son color, no llevan conversión sRGB */
function dataTex(c: HTMLCanvasElement, repeat: number) {
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.NoColorSpace
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  t.repeat.set(repeat, repeat)
  t.anisotropy = 8
  return t
}

function colorTex(c: HTMLCanvasElement, repeat: number) {
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  t.repeat.set(repeat, repeat)
  t.anisotropy = 8
  return t
}

/**
 * Mismo mapa, otra escala.
 *
 * Clonar una Texture comparte el `source`, o sea los píxeles. Pero el clon es un
 * objeto Texture distinto, y three lleva su contabilidad de GPU POR OBJETO Texture:
 * cada clon nuevo es una entrada nueva y vuelve a pasar por la subida.
 *
 * Eso importaba de verdad. La fila de discos solo existe con la tapa abierta, así que
 * al abrirla se montan diecinueve cajas, cada una pidiendo sus clones; medido, cada
 * apertura sumaba entre veinte y cuarenta texturas y varios cientos de milisegundos.
 * Con el caché, las diecinueve cajas comparten exactamente el mismo objeto Texture,
 * que es lo que siempre se quiso: es la misma imagen a la misma escala.
 *
 * La clave incluye la textura de origen, porque el mismo par (repeticiones, rotación)
 * sobre dos mapas distintos son dos cosas distintas.
 */
const CLONES = new Map<string, THREE.Texture>()

export function tile(t: THREE.Texture, repeat: number, rot = 0) {
  const clave = t.uuid + '|' + repeat + '|' + rot
  let n = CLONES.get(clave)
  if (!n) {
    n = t.clone()
    n.repeat.set(repeat, repeat)
    n.rotation = rot
    n.needsUpdate = true
    CLONES.set(clave, n)
  }
  return n
}

/**
 * Altura → normales, por diferencias centrales.
 *
 * El canal verde va invertido respecto de lo que uno esperaría: los CanvasTexture se
 * suben con flipY, así que bajar una fila del canvas es bajar en V, y hay que compensar
 * o el relieve queda iluminado al revés (los hoyos se ven como bultos).
 */
function normalFromHeight(src: HTMLCanvasElement, strength: number, repeat: number) {
  const w = src.width
  const h = src.height
  const sctx = src.getContext('2d')!
  const hdata = sctx.getImageData(0, 0, w, h).data

  const { c: out, ctx } = canvas(w, h)
  const img = ctx.createImageData(w, h)
  const d = img.data

  const at = (x: number, y: number) => {
    const xx = (x + w) % w
    const yy = (y + h) % h
    return hdata[(yy * w + xx) * 4] / 255
  }

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const dx = at(x + 1, y) - at(x - 1, y)
      const dy = at(x, y + 1) - at(x, y - 1)
      let nx = -dx * strength
      let ny = dy * strength
      const nz = 1
      const len = Math.sqrt(nx * nx + ny * ny + nz * nz)
      nx /= len
      ny /= len
      const i = (y * w + x) * 4
      d[i] = (nx * 0.5 + 0.5) * 255
      d[i + 1] = (ny * 0.5 + 0.5) * 255
      d[i + 2] = (nz / len) * 255
      d[i + 3] = 255
    }
  }
  ctx.putImageData(img, 0, 0)
  return dataTex(out, repeat)
}

/** convierte un canvas de grises en mapa de rugosidad entre `lo` y `hi` */
function roughFromHeight(src: HTMLCanvasElement, lo: number, hi: number, repeat: number) {
  const w = src.width
  const h = src.height
  const data = src.getContext('2d')!.getImageData(0, 0, w, h)
  const d = data.data
  for (let i = 0; i < d.length; i += 4) {
    const v = lo + (d[i] / 255) * (hi - lo)
    const b = Math.max(0, Math.min(255, v * 255))
    d[i] = d[i + 1] = d[i + 2] = b
    d[i + 3] = 255
  }
  const { c, ctx } = canvas(w, h)
  ctx.putImageData(data, 0, 0)
  return dataTex(c, repeat)
}

export interface Surface {
  normal: THREE.Texture
  roughness: THREE.Texture
  /** solo algunas superficies necesitan variación de color además del relieve */
  map?: THREE.Texture
}

/* ------------------------------------------------------- vinilo del tablero */

/**
 * El grano del tablero. Los tableros de los 90 no son lisos: tienen un granulado
 * irregular, mitad cuero falso mitad piel de naranja, que es justamente lo que impide
 * que el plástico devuelva un reflejo limpio.
 *
 * Se dibuja con degradados radiales sobre una grilla con jitter. Un Voronoi de verdad
 * sería más correcto y mil veces más lento: a este tamaño de celda no se distingue.
 */
function makeVinyl(): Surface {
  const S = 512
  const { c, ctx } = canvas(S, S)
  const r = rng(7781)

  ctx.fillStyle = '#6a6a6a'
  ctx.fillRect(0, 0, S, S)

  // celdas del granulado: centro alto, borde bajo
  const CELL = 11
  ctx.globalCompositeOperation = 'lighter'
  for (let gy = -1; gy < S / CELL + 1; gy++) {
    for (let gx = -1; gx < S / CELL + 1; gx++) {
      const x = (gx + 0.5 + (r() - 0.5) * 0.85) * CELL
      const y = (gy + 0.5 + (r() - 0.5) * 0.85) * CELL
      const rad = CELL * (0.45 + r() * 0.42)
      const g = ctx.createRadialGradient(x, y, 0, x, y, rad)
      const peak = 0.18 + r() * 0.3
      g.addColorStop(0, `rgba(255,255,255,${peak})`)
      g.addColorStop(0.55, `rgba(255,255,255,${peak * 0.45})`)
      g.addColorStop(1, 'rgba(255,255,255,0)')
      ctx.fillStyle = g
      ctx.beginPath()
      ctx.arc(x, y, rad, 0, Math.PI * 2)
      ctx.fill()
    }
  }
  // los surcos entre celdas: lo mismo pero restando, más chico y desfasado
  ctx.globalCompositeOperation = 'multiply'
  for (let i = 0; i < 2600; i++) {
    const x = r() * S
    const y = r() * S
    const rad = 1.2 + r() * 2.6
    const g = ctx.createRadialGradient(x, y, 0, x, y, rad)
    g.addColorStop(0, `rgba(0,0,0,${0.12 + r() * 0.2})`)
    g.addColorStop(1, 'rgba(0,0,0,0)')
    ctx.fillStyle = g
    ctx.beginPath()
    ctx.arc(x, y, rad, 0, Math.PI * 2)
    ctx.fill()
  }
  ctx.globalCompositeOperation = 'source-over'

  // ruido fino encima: el microrrelieve que hace que no haya dos pixeles iguales
  const img = ctx.getImageData(0, 0, S, S)
  const d = img.data
  for (let i = 0; i < d.length; i += 4) {
    const n = (r() - 0.5) * 26
    d[i] += n
    d[i + 1] += n
    d[i + 2] += n
  }
  ctx.putImageData(img, 0, 0)

  return {
    normal: normalFromHeight(c, 2.2, 34),
    roughness: roughFromHeight(c, 0.62, 0.86, 34),
  }
}

/* ----------------------------------------------------------- tela jaspeada */

/**
 * El tapizado. Tela jaspeada gris de los 90: una trama visible, con hilos de dos tonos
 * que es de donde sale el "jaspeado". La trama se dibuja hilo por hilo, alternando
 * horizontal y vertical, que es literalmente cómo está tejida.
 */
function makeCloth(): Surface {
  const S = 512
  const { c, ctx } = canvas(S, S)
  const col = canvas(S, S)
  const r = rng(4412)

  ctx.fillStyle = '#4a4a4a'
  ctx.fillRect(0, 0, S, S)
  col.ctx.fillStyle = '#26262c'
  col.ctx.fillRect(0, 0, S, S)

  // trama: pasadas de 8 px, el hilo que pasa por arriba alterna como en un tejido real
  const T = 8
  for (let y = 0; y < S; y += T) {
    for (let x = 0; x < S; x += T) {
      const over = ((x / T + y / T) & 1) === 0
      const bright = 150 + r() * 95
      // el hilo de arriba es más claro en el mapa de altura
      const v = over ? bright : bright * 0.52
      ctx.fillStyle = `rgb(${v | 0},${v | 0},${v | 0})`
      if (over) ctx.fillRect(x, y + 1, T, T - 2)
      else ctx.fillRect(x + 1, y, T - 2, T)

      // jaspeado: uno de cada cinco hilos es casi negro y otro casi claro
      const k = r()
      const tone = k < 0.17 ? 14 : k > 0.88 ? 76 : 38
      const tint = tone + r() * 10
      col.ctx.fillStyle = `rgb(${(tint * 1.0) | 0},${(tint * 0.98) | 0},${(tint * 1.12) | 0})`
      if (over) col.ctx.fillRect(x, y + 1, T, T - 2)
      else col.ctx.fillRect(x + 1, y, T - 2, T)
    }
  }

  // pelusa: fibras sueltas que levantan el hilo y rompen la regularidad del tejido
  for (let i = 0; i < 1500; i++) {
    const x = r() * S
    const y = r() * S
    const a = r() * Math.PI * 2
    const l = 2 + r() * 7
    ctx.strokeStyle = `rgba(255,255,255,${0.05 + r() * 0.13})`
    ctx.lineWidth = 1
    ctx.beginPath()
    ctx.moveTo(x, y)
    ctx.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l)
    ctx.stroke()
  }

  return {
    normal: normalFromHeight(c, 1.5, 30),
    roughness: roughFromHeight(c, 0.86, 0.99, 30),
    map: colorTex(col.c, 30),
  }
}

/* -------------------------------------------------- techo de pana y alfombra */

/** El techo: tela de espuma, fibra mucho más fina y pareja que el tapizado. */
function makeHeadliner(): Surface {
  const S = 512
  const { c, ctx } = canvas(S, S)
  const r = rng(991)
  ctx.fillStyle = '#585858'
  ctx.fillRect(0, 0, S, S)
  for (let i = 0; i < 42000; i++) {
    const x = r() * S
    const y = r() * S
    const a = r() * Math.PI * 2
    const l = 1 + r() * 3
    ctx.strokeStyle = `rgba(${r() > 0.5 ? 255 : 0},${r() > 0.5 ? 255 : 0},255,${0.03 + r() * 0.06})`
    ctx.beginPath()
    ctx.moveTo(x, y)
    ctx.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l)
    ctx.stroke()
  }
  return { normal: normalFromHeight(c, 1.1, 34), roughness: roughFromHeight(c, 0.92, 1.0, 34) }
}

/** La alfombra: bucles gruesos, relieve fuerte, nada de brillo. */
function makeCarpet(): Surface {
  const S = 512
  const { c, ctx } = canvas(S, S)
  const r = rng(3317)
  ctx.fillStyle = '#4e4e4e'
  ctx.fillRect(0, 0, S, S)
  for (let i = 0; i < 9000; i++) {
    const x = r() * S
    const y = r() * S
    const rad = 2 + r() * 4.5
    const g = ctx.createRadialGradient(x - rad * 0.3, y - rad * 0.3, 0, x, y, rad)
    g.addColorStop(0, `rgba(255,255,255,${0.1 + r() * 0.22})`)
    g.addColorStop(1, 'rgba(0,0,0,0.12)')
    ctx.fillStyle = g
    ctx.beginPath()
    ctx.arc(x, y, rad, 0, Math.PI * 2)
    ctx.fill()
  }
  return { normal: normalFromHeight(c, 3.0, 26), roughness: roughFromHeight(c, 0.93, 1.0, 26) }
}

/* ------------------------------------------------------- plástico y cuerina */

/**
 * Plástico texturado de paneles y consola: arenado fino, casi liso pero nunca liso.
 * Un panel realmente liso es la marca más clara de que algo es un render.
 */
function makePlastic(): Surface {
  const S = 512
  const { c, ctx } = canvas(S, S)
  const r = rng(5501)
  const img = ctx.createImageData(S, S)
  const d = img.data
  for (let i = 0; i < d.length; i += 4) {
    const v = 110 + r() * 70
    d[i] = d[i + 1] = d[i + 2] = v
    d[i + 3] = 255
  }
  ctx.putImageData(img, 0, 0)
  // un pelín de borroneo para que el ruido sea relieve y no sal y pimienta
  ctx.filter = 'blur(0.7px)'
  ctx.drawImage(c, 0, 0)
  ctx.filter = 'none'
  // lunares del arenado, apenas más gruesos
  for (let i = 0; i < 5200; i++) {
    const x = r() * S
    const y = r() * S
    ctx.fillStyle = `rgba(${r() > 0.5 ? 255 : 30},${r() > 0.5 ? 255 : 30},255,${0.05 + r() * 0.08})`
    ctx.beginPath()
    ctx.arc(x, y, 0.8 + r() * 1.6, 0, Math.PI * 2)
    ctx.fill()
  }
  return { normal: normalFromHeight(c, 1.3, 22), roughness: roughFromHeight(c, 0.52, 0.8, 22) }
}

/** El aro del volante: cuerina con poro grueso y el brillo que le dejaron las manos. */
function makeLeather(): Surface {
  const S = 512
  const { c, ctx } = canvas(S, S)
  const r = rng(8123)
  ctx.fillStyle = '#707070'
  ctx.fillRect(0, 0, S, S)
  // poros
  for (let i = 0; i < 7000; i++) {
    const x = r() * S
    const y = r() * S
    const rad = 1 + r() * 3
    const g = ctx.createRadialGradient(x, y, 0, x, y, rad)
    g.addColorStop(0, `rgba(0,0,0,${0.2 + r() * 0.3})`)
    g.addColorStop(1, 'rgba(0,0,0,0)')
    ctx.fillStyle = g
    ctx.beginPath()
    ctx.arc(x, y, rad, 0, Math.PI * 2)
    ctx.fill()
  }
  // las grietas del cuero: red irregular de surcos largos
  ctx.strokeStyle = 'rgba(0,0,0,0.3)'
  for (let i = 0; i < 700; i++) {
    let x = r() * S
    let y = r() * S
    ctx.lineWidth = 0.6 + r() * 1.2
    ctx.beginPath()
    ctx.moveTo(x, y)
    for (let k = 0; k < 4; k++) {
      x += (r() - 0.5) * 26
      y += (r() - 0.5) * 26
      ctx.lineTo(x, y)
    }
    ctx.stroke()
  }
  return { normal: normalFromHeight(c, 2.0, 20), roughness: roughFromHeight(c, 0.45, 0.82, 20) }
}

/* -------------------------------------------------------------------- polvo */

/**
 * Polvo y mugre.
 *
 * Un auto de 1994 con 200.000 km no tiene superficies limpias. El polvo hace dos cosas
 * a la vez: sube la rugosidad (mata el reflejo donde se acumula) y aclara apenas el
 * color. Es una capa de manchones grandes y suaves más motas finas, y se aplica sobre
 * todo en las superficies horizontales, que es donde se junta de verdad.
 */
function makeDust() {
  const S = 512
  const { c, ctx } = canvas(S, S)
  const r = rng(6677)
  ctx.fillStyle = '#000'
  ctx.fillRect(0, 0, S, S)

  // manchones: zonas donde se acumuló
  for (let i = 0; i < 90; i++) {
    const x = r() * S
    const y = r() * S
    const rad = 28 + r() * 110
    const g = ctx.createRadialGradient(x, y, 0, x, y, rad)
    g.addColorStop(0, `rgba(255,255,255,${0.1 + r() * 0.3})`)
    g.addColorStop(1, 'rgba(255,255,255,0)')
    ctx.fillStyle = g
    ctx.beginPath()
    ctx.arc(x, y, rad, 0, Math.PI * 2)
    ctx.fill()
  }
  // motas y pelusas
  for (let i = 0; i < 4200; i++) {
    const x = r() * S
    const y = r() * S
    ctx.fillStyle = `rgba(255,255,255,${0.1 + r() * 0.5})`
    ctx.beginPath()
    ctx.arc(x, y, 0.4 + r() * 1.5, 0, Math.PI * 2)
    ctx.fill()
  }
  // algún pelo o hilacha
  for (let i = 0; i < 70; i++) {
    let x = r() * S
    let y = r() * S
    ctx.strokeStyle = `rgba(255,255,255,${0.12 + r() * 0.2})`
    ctx.lineWidth = 0.7
    ctx.beginPath()
    ctx.moveTo(x, y)
    for (let k = 0; k < 6; k++) {
      x += (r() - 0.5) * 22
      y += (r() - 0.5) * 22
      ctx.lineTo(x, y)
    }
    ctx.stroke()
  }
  return c
}

/* --------------------------------------------- rayones finos de las cajas */

/**
 * El plástico de una caja de CD que estuvo diez años en una guantera.
 *
 * Son rayones de dos clases: los circulares que deja el disco al girar adentro, y los
 * rectos del roce contra otras cajas. Acá importan como NORMALES, no como color: un
 * rayón se ve porque desvía el reflejo, y si lo pintás en el color desaparece en cuanto
 * la caja gira.
 */
function makeCaseScuff() {
  const S = 1024
  const { c, ctx } = canvas(S, S)
  const r = rng(2029)
  ctx.fillStyle = '#808080'
  ctx.fillRect(0, 0, S, S)

  // rayones rectos, en dos direcciones dominantes: cómo entra y sale de la pila
  for (let i = 0; i < 900; i++) {
    const horiz = r() > 0.42
    const x = r() * S
    const y = r() * S
    const l = 20 + r() * 320
    const up = r() > 0.5
    ctx.strokeStyle = up
      ? `rgba(255,255,255,${0.1 + r() * 0.3})`
      : `rgba(0,0,0,${0.1 + r() * 0.3})`
    ctx.lineWidth = 0.5 + r() * 1.3
    ctx.beginPath()
    ctx.moveTo(x, y)
    if (horiz) ctx.lineTo(x + l, y + (r() - 0.5) * 5)
    else ctx.lineTo(x + (r() - 0.5) * 5, y + l)
    ctx.stroke()
  }
  // marcas circulares del disco girando contra la tapa
  for (let i = 0; i < 420; i++) {
    const rad = S * (0.1 + r() * 0.34)
    const a0 = r() * Math.PI * 2
    ctx.strokeStyle = r() > 0.5
      ? `rgba(255,255,255,${0.05 + r() * 0.16})`
      : `rgba(0,0,0,${0.05 + r() * 0.16})`
    ctx.lineWidth = 0.5 + r() * 0.9
    ctx.beginPath()
    ctx.arc(S / 2, S / 2, rad, a0, a0 + 0.2 + r() * 1.6)
    ctx.stroke()
  }
  // huellas de dedos: manchones grasos que suben la rugosidad
  for (let i = 0; i < 14; i++) {
    const x = r() * S
    const y = r() * S
    const rad = 26 + r() * 46
    const g = ctx.createRadialGradient(x, y, 0, x, y, rad)
    g.addColorStop(0, `rgba(255,255,255,${0.06 + r() * 0.1})`)
    g.addColorStop(1, 'rgba(255,255,255,0)')
    ctx.fillStyle = g
    ctx.beginPath()
    ctx.arc(x, y, rad, 0, Math.PI * 2)
    ctx.fill()
  }
  return c
}

/* ------------------------------------------------------------- singletons */

let _cache: {
  vinyl: Surface
  cloth: Surface
  headliner: Surface
  carpet: Surface
  plastic: Surface
  leather: Surface
  dustNormal: THREE.Texture
  dustRough: THREE.Texture
  dustMap: THREE.Texture
  caseNormal: THREE.Texture
  caseRough: THREE.Texture
} | null = null

/**
 * Todo se construye una vez, la primera vez que alguien lo pide, y se comparte.
 * Son unos 200 ms de canvas al arrancar: se pagan una sola vez y a cambio no baja
 * un solo byte de textura por la red.
 */
export function surfaces() {
  if (_cache) return _cache
  const dust = makeDust()
  const scuff = makeCaseScuff()
  _cache = {
    vinyl: makeVinyl(),
    cloth: makeCloth(),
    headliner: makeHeadliner(),
    carpet: makeCarpet(),
    plastic: makePlastic(),
    leather: makeLeather(),
    dustNormal: normalFromHeight(dust, 0.9, 7),
    dustRough: roughFromHeight(dust, 0.55, 1.0, 7),
    dustMap: colorTex(dust, 7),
    caseNormal: normalFromHeight(scuff, 1.5, 1),
    caseRough: roughFromHeight(scuff, 0.03, 0.26, 1),
  }
  return _cache
}
