import * as THREE from 'three'

/**
 * Memoización por argumentos para todo lo que genera una textura.
 *
 * Todo lo de este archivo es una FUNCIÓN PURA: los mismos datos del disco dan
 * siempre la misma tapa. Pero se las llamaba desde `useMemo` adentro de componentes
 * que se desmontan —la fila de discos solo existe con el apoyabrazos abierto—, así
 * que cada apertura volvía a dibujar los lienzos y a subirlos a la GPU.
 *
 * Medido: la primera apertura costaba mil milisegundos de CPU adentro de un cuadro, y
 * el contador de texturas vivas subía entre veinte y cuarenta en cada apertura, sin
 * bajar nunca. Eso no es un detalle de rendimiento: es el tirón que el documento pide
 * sacar en el bloque F, y es también una fuga de memoria.
 *
 * `useMemo` no podía resolverlo porque vive adentro del componente y se va con él.
 * El caché va acá, al lado de la función, que es donde corresponde: si el resultado
 * depende solo de los argumentos, el caché depende solo de los argumentos.
 *
 * No se libera nada a propósito. Son veinte discos y un puñado de mapas; mantenerlos
 * ocupa menos que regenerarlos, y antes igual estaban todos en memoria mientras la
 * tapa estaba abierta — con la diferencia de que cada apertura creaba un juego nuevo
 * y dejaba el anterior esperando al recolector.
 */
function memo<A extends unknown[], R>(fn: (...a: A) => R): (...a: A) => R {
  const cache = new Map<string, R>()
  return (...a: A) => {
    const clave = JSON.stringify(a)
    let v = cache.get(clave)
    if (v === undefined) {
      v = fn(...a)
      cache.set(clave, v)
    }
    return v
  }
}


/**
 * Texturas generadas con Canvas 2D.
 *
 * Nada de esto baja assets: la escena arranca y se ve completa desde el primer frame.
 * Las tapas de los discos se reemplazan por los JPG reales cuando lleguen; el resto
 * (ventanas de edificios, neones, rayones de los CDs) conviene dejarlo procedural
 * porque así cada instancia es distinta y no se repite el patrón.
 */

function canvas(w: number, h: number) {
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  return { c, ctx: c.getContext('2d')! }
}

function finish(c: HTMLCanvasElement, repeat?: [number, number]) {
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  t.anisotropy = 8
  if (repeat) {
    t.wrapS = t.wrapT = THREE.RepeatWrapping
    t.repeat.set(repeat[0], repeat[1])
  }
  return t
}

/** random determinístico, para que cada edificio sea distinto pero estable entre recargas */
function rng(seed: number) {
  let s = seed >>> 0
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0
    return s / 4294967296
  }
}

function grain(ctx: CanvasRenderingContext2D, w: number, h: number, amount: number) {
  const img = ctx.getImageData(0, 0, w, h)
  const d = img.data
  for (let i = 0; i < d.length; i += 4) {
    const n = (Math.random() - 0.5) * amount
    d[i] += n
    d[i + 1] += n
    d[i + 2] += n
  }
  ctx.putImageData(img, 0, 0)
}

/* ------------------------------------------------------------------ ciudad */

/**
 * Fachada de edificio: una grilla de ventanas, la mayoría apagadas.
 * Las encendidas no son todas del mismo color — tubo fluorescente, lámpara incandescente,
 * y de vez en cuando el azul parpadeante de un televisor.
 */
export interface Facade {
  /** el muro con las ventanas apagadas: le da masa al edificio */
  map: THREE.CanvasTexture
  /** solo las ventanas encendidas, el resto negro: lo que de verdad emite luz */
  emissive: THREE.CanvasTexture
}

function crear_buildingFacade(seed: number, cols = 10, rows = 22): Facade {
  const W = 512
  const H = 1024
  const { c, ctx } = canvas(W, H)
  // segundo canvas: acá van SOLO las ventanas encendidas. Si la pared también fuera al
  // emissiveMap, el edificio entero brillaría y de noche se vería como una pastilla gris.
  const { c: ce, ctx: ec } = canvas(W, H)
  ec.fillStyle = '#000'
  ec.fillRect(0, 0, W, H)
  const r = rng(seed)

  // La pared tiene color: si fuera negra, el edificio se vería como cuadraditos de luz
  // flotando en el aire en vez de un bloque de material.
  const wallTone = 16 + Math.floor(r() * 14)
  ctx.fillStyle = `rgb(${wallTone},${wallTone + 2},${wallTone + 6})`
  ctx.fillRect(0, 0, W, H)

  // manchas de humedad y hollín: una medianera porteña nunca es lisa
  for (let i = 0; i < 70; i++) {
    const g = ctx.createRadialGradient(r() * W, r() * H, 0, r() * W, r() * H, 30 + r() * 120)
    g.addColorStop(0, `rgba(0,0,0,${0.04 + r() * 0.1})`)
    g.addColorStop(1, 'rgba(0,0,0,0)')
    ctx.fillStyle = g
    ctx.fillRect(0, 0, W, H)
  }

  const cw = W / cols
  const ch = H / rows
  // fluorescente, incandescente, y el azul del televisor prendido
  const lit = ['#ffcf8a', '#ffe0ac', '#f5f0e0', '#bcd4f5', '#8fb6ee', '#ffab5e']

  // algunos pisos están enteros a oscuras: oficinas vacías, gente durmiendo
  const darkFloors = new Set<number>()
  for (let y = 0; y < rows; y++) if (r() < 0.26) darkFloors.add(y)

  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      const px = x * cw + cw * 0.26
      const py = y * ch + ch * 0.22
      const pw = cw * 0.48
      const ph = ch * 0.5

      // el marco de la ventana, siempre
      ctx.globalAlpha = 1
      ctx.fillStyle = `rgb(${wallTone - 8},${wallTone - 7},${wallTone - 3})`
      ctx.fillRect(px - 2, py - 2, pw + 4, ph + 4)

      const on = !darkFloors.has(y) && r() < 0.3
      if (!on) {
        ctx.fillStyle = '#070910'
        ctx.fillRect(px, py, pw, ph)
        continue
      }

      const col = lit[Math.floor(r() * lit.length)]
      const bright = 0.4 + r() * 0.45
      // cuánto baja la persiana o la cortina
      const blind = r() < 0.34 ? 0.2 + r() * 0.55 : 0

      for (const g of [ctx, ec]) {
        g.fillStyle = col
        g.globalAlpha = bright
        g.fillRect(px, py, pw, ph)
        if (blind > 0) {
          g.fillStyle = '#000000'
          g.globalAlpha = 0.85
          g.fillRect(px, py, pw, ph * blind)
        }
        g.globalAlpha = 1
      }
    }
  }
  grain(ctx, W, H, 10)
  return { map: finish(c), emissive: finish(ce) }
}

/** Cartel de neón. Los de la época: tubo de un solo color, tipografía gorda. */
function crear_neonSign(text: string, color: string, w = 256, h = 96) {
  const { c, ctx } = canvas(w, h)
  ctx.fillStyle = '#000'
  ctx.fillRect(0, 0, w, h)
  ctx.font = `bold ${Math.floor(h * 0.52)}px Impact, "Arial Black", Haettenschweiler, sans-serif`
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  // el halo del tubo
  ctx.shadowColor = color
  ctx.shadowBlur = h * 0.3
  ctx.fillStyle = color
  ctx.fillText(text, w / 2, h / 2)
  ctx.fillText(text, w / 2, h / 2)
  ctx.shadowBlur = h * 0.12
  ctx.fillStyle = '#ffffff'
  ctx.globalAlpha = 0.72
  ctx.fillText(text, w / 2, h / 2)
  return finish(c)
}

/* --------------------------------------------------------------------- CDs */

/**
 * Tapa de disco falsa, con pinta de los 90: una forma geométrica grande,
 * el nombre de la banda chico arriba y el título abajo.
 * Se reemplaza por el JPG real apenas lleguen las tapas.
 */
function crear_albumCover(
  title: string,
  artist: string,
  palette: [string, string, string],
  seed: number,
  burned = false,
) {
  const S = 512
  const { c, ctx } = canvas(S, S)
  const r = rng(seed)
  const [bg, ink, accent] = palette

  if (burned) {
    // CD-R: la tapa es el papelito del estuche, escrito a mano con fibrón
    ctx.fillStyle = '#efe9dc'
    ctx.fillRect(0, 0, S, S)
    // manchas de uso
    for (let i = 0; i < 40; i++) {
      ctx.fillStyle = `rgba(120,100,70,${r() * 0.05})`
      const rad = 10 + r() * 70
      ctx.beginPath()
      ctx.arc(r() * S, r() * S, rad, 0, Math.PI * 2)
      ctx.fill()
    }
    ctx.strokeStyle = 'rgba(40,40,40,0.25)'
    ctx.lineWidth = 2
    ctx.strokeRect(14, 14, S - 28, S - 28)

    ctx.fillStyle = '#1a1a1a'
    ctx.textAlign = 'center'
    ctx.font = `600 ${Math.floor(S * 0.11)}px "Segoe Script", "Bradley Hand", "Comic Sans MS", cursive`
    ctx.fillText(title.replace('Mixtape — ', ''), S / 2, S * 0.46)
    ctx.font = `400 ${Math.floor(S * 0.055)}px "Segoe Script", "Bradley Hand", "Comic Sans MS", cursive`
    ctx.fillStyle = '#333'
    ctx.fillText(artist, S / 2, S * 0.58)
    // las rayitas de abajo para anotar los temas
    ctx.strokeStyle = 'rgba(60,60,60,0.3)'
    ctx.lineWidth = 1.5
    for (let i = 0; i < 4; i++) {
      const y = S * 0.68 + i * S * 0.06
      ctx.beginPath()
      ctx.moveTo(S * 0.18, y)
      ctx.lineTo(S * 0.82, y)
      ctx.stroke()
    }
    grain(ctx, S, S, 16)
    return finish(c)
  }

  ctx.fillStyle = bg
  ctx.fillRect(0, 0, S, S)

  // una forma grande, que es lo que define la tapa de lejos
  const kind = Math.floor(r() * 4)
  ctx.fillStyle = accent
  ctx.globalAlpha = 0.9
  if (kind === 0) {
    ctx.beginPath()
    ctx.arc(S * 0.5, S * 0.44, S * 0.26, 0, Math.PI * 2)
    ctx.fill()
  } else if (kind === 1) {
    ctx.fillRect(S * 0.12, S * 0.2, S * 0.76, S * 0.34)
  } else if (kind === 2) {
    ctx.beginPath()
    ctx.moveTo(S * 0.5, S * 0.14)
    ctx.lineTo(S * 0.86, S * 0.6)
    ctx.lineTo(S * 0.14, S * 0.6)
    ctx.closePath()
    ctx.fill()
  } else {
    for (let i = 0; i < 7; i++) {
      ctx.globalAlpha = 0.14 + i * 0.1
      ctx.fillRect(S * 0.1, S * 0.18 + i * S * 0.055, S * 0.8, S * 0.03)
    }
  }
  ctx.globalAlpha = 1

  // tipografía
  ctx.fillStyle = ink
  ctx.textAlign = 'left'
  ctx.font = `500 ${Math.floor(S * 0.042)}px "Helvetica Neue", Helvetica, Arial, sans-serif`
  ctx.globalAlpha = 0.85
  ctx.fillText(artist.toUpperCase(), S * 0.1, S * 0.74)
  ctx.globalAlpha = 1
  ctx.font = `700 ${Math.floor(S * 0.085)}px "Helvetica Neue", Helvetica, Arial, sans-serif`
  const words = title.split(' ')
  words.forEach((w, i) => ctx.fillText(w, S * 0.1, S * 0.82 + i * S * 0.088))

  // viñeta y grano: lo que lo saca de "vector plano"
  const g = ctx.createRadialGradient(S / 2, S / 2, S * 0.2, S / 2, S / 2, S * 0.75)
  g.addColorStop(0, 'rgba(0,0,0,0)')
  g.addColorStop(1, 'rgba(0,0,0,0.5)')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, S, S)
  grain(ctx, S, S, 18)

  return finish(c)
}

/**
 * La contratapa: la lista de temas con los tiempos, el sello y el código de barras.
 *
 * Es la cara que mirabas en la disquería antes de decidir si lo comprabas, y la que
 * leías en el asiento de atrás mientras sonaba. Sin ella, dar vuelta la caja mostraba
 * otra vez la tapa y se caía toda la ilusión de estar sosteniendo un objeto.
 */
function crear_albumBack(
  title: string,
  artist: string,
  year: number,
  tracks: { title: string; duration: number }[],
  palette: [string, string, string],
  burned: boolean,
) {
  const S = 512
  const { c, ctx } = canvas(S, S)
  const [bg, ink, accent] = palette

  if (burned) {
    // un CD-R no tiene contratapa: es el estuche vacío, se ve el plástico y nada más
    ctx.fillStyle = '#d9d4c6'
    ctx.fillRect(0, 0, S, S)
    for (let i = 0; i < 50; i++) {
      ctx.fillStyle = `rgba(110,95,70,${Math.random() * 0.06})`
      ctx.beginPath()
      ctx.arc(Math.random() * S, Math.random() * S, 8 + Math.random() * 60, 0, Math.PI * 2)
      ctx.fill()
    }
    grain(ctx, S, S, 16)
    return finish(c)
  }

  ctx.fillStyle = bg
  ctx.fillRect(0, 0, S, S)

  // banda de color arriba, como tenían casi todas
  ctx.fillStyle = accent
  ctx.globalAlpha = 0.85
  ctx.fillRect(0, 0, S, S * 0.055)
  ctx.globalAlpha = 1

  ctx.fillStyle = ink
  ctx.textAlign = 'left'
  ctx.font = `600 ${Math.floor(S * 0.038)}px "Helvetica Neue", Helvetica, Arial, sans-serif`
  ctx.globalAlpha = 0.7
  ctx.fillText(artist.toUpperCase(), S * 0.08, S * 0.135)
  ctx.globalAlpha = 1
  ctx.font = `700 ${Math.floor(S * 0.058)}px "Helvetica Neue", Helvetica, Arial, sans-serif`
  ctx.fillText(title, S * 0.08, S * 0.2)

  // la lista de temas
  ctx.font = `400 ${Math.floor(S * 0.037)}px "Helvetica Neue", Helvetica, Arial, sans-serif`
  tracks.forEach((t, i) => {
    const y = S * 0.3 + i * S * 0.062
    ctx.globalAlpha = 0.55
    ctx.fillText(String(i + 1).padStart(2, '0'), S * 0.08, y)
    ctx.globalAlpha = 0.92
    ctx.fillText(t.title, S * 0.17, y)
    ctx.globalAlpha = 0.5
    ctx.textAlign = 'right'
    const m = Math.floor(t.duration / 60)
    const s = Math.floor(t.duration % 60)
    ctx.fillText(`${m}:${String(s).padStart(2, '0')}`, S * 0.92, y)
    ctx.textAlign = 'left'
  })
  ctx.globalAlpha = 1

  // la letra chica de abajo
  ctx.font = `400 ${Math.floor(S * 0.022)}px "Helvetica Neue", Helvetica, Arial, sans-serif`
  ctx.globalAlpha = 0.4
  ctx.fillText(`℗ ${year} · INDUSTRIA ARGENTINA · TODOS LOS DERECHOS RESERVADOS`, S * 0.08, S * 0.84)
  ctx.globalAlpha = 1

  // código de barras
  const bx = S * 0.62
  const by = S * 0.88
  ctx.fillStyle = '#f4f2ec'
  ctx.fillRect(bx - 8, by - 6, S * 0.32, S * 0.085)
  ctx.fillStyle = '#111'
  let x = bx
  while (x < bx + S * 0.29) {
    const w = 1 + Math.floor(Math.random() * 4)
    ctx.fillRect(x, by, w, S * 0.062)
    x += w + 1 + Math.floor(Math.random() * 3)
  }

  const g = ctx.createRadialGradient(S / 2, S / 2, S * 0.25, S / 2, S / 2, S * 0.78)
  g.addColorStop(0, 'rgba(0,0,0,0)')
  g.addColorStop(1, 'rgba(0,0,0,0.42)')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, S, S)
  grain(ctx, S, S, 16)

  return finish(c)
}

/** El lomo de papel del estuche, visto de canto cuando el CD está guardado. */
function crear_albumSpine(
  title: string,
  artist: string,
  palette: [string, string, string],
  wear: number,
) {
  const W = 512
  const H = 48
  const { c, ctx } = canvas(W, H)
  const [bg, ink] = palette
  ctx.fillStyle = bg
  ctx.fillRect(0, 0, W, H)

  ctx.fillStyle = ink
  ctx.textBaseline = 'middle'
  ctx.textAlign = 'left'
  ctx.globalAlpha = 0.95 - wear * 0.35 // la tinta se fue borrando
  ctx.font = `700 ${Math.floor(H * 0.46)}px "Helvetica Neue", Helvetica, Arial, sans-serif`
  ctx.fillText(title.toUpperCase(), 24, H * 0.5)
  const tw = ctx.measureText(title.toUpperCase()).width
  ctx.globalAlpha = (0.95 - wear * 0.35) * 0.65
  ctx.font = `400 ${Math.floor(H * 0.36)}px "Helvetica Neue", Helvetica, Arial, sans-serif`
  ctx.fillText(artist.toUpperCase(), 24 + tw + 20, H * 0.5)
  ctx.globalAlpha = 1

  // bordes gastados: el papel se peló de tanto sacarlo y meterlo
  for (let i = 0; i < 160 * wear; i++) {
    const x = Math.random() * W
    const edge = Math.random() < 0.5 ? 0 : H
    ctx.fillStyle = `rgba(230,225,212,${0.25 + Math.random() * 0.5})`
    ctx.fillRect(x, edge - Math.random() * 4, 1 + Math.random() * 3, 3)
  }
  grain(ctx, W, H, 20)
  return finish(c)
}

/** La cara impresa del disco: el anillo plateado interior y el label impreso. */
function crear_discLabel(title: string, palette: [string, string, string], burned: boolean) {
  const S = 512
  const { c, ctx } = canvas(S, S)
  const [bg, ink, accent] = palette

  // el disco entero transparente; dibujamos solo la corona impresa
  ctx.clearRect(0, 0, S, S)

  if (burned) {
    // CD-R: cara superior blanca mate, y el título escrito con fibrón indeleble
    ctx.fillStyle = '#e8e4d8'
    ctx.beginPath()
    ctx.arc(S / 2, S / 2, S * 0.5, 0, Math.PI * 2)
    ctx.arc(S / 2, S / 2, S * 0.16, 0, Math.PI * 2, true)
    ctx.fill()
    ctx.save()
    ctx.translate(S / 2, S / 2)
    ctx.rotate(-0.22)
    ctx.textAlign = 'center'
    ctx.fillStyle = '#1b1b1b'
    ctx.font = `600 ${Math.floor(S * 0.085)}px "Segoe Script", "Bradley Hand", "Comic Sans MS", cursive`
    ctx.fillText(title.replace('Mixtape — ', ''), 0, -S * 0.26)
    ctx.restore()
  } else {
    ctx.fillStyle = bg
    ctx.beginPath()
    ctx.arc(S / 2, S / 2, S * 0.5, 0, Math.PI * 2)
    ctx.arc(S / 2, S / 2, S * 0.16, 0, Math.PI * 2, true)
    ctx.fill()

    ctx.strokeStyle = accent
    ctx.globalAlpha = 0.8
    ctx.lineWidth = S * 0.02
    ctx.beginPath()
    ctx.arc(S / 2, S / 2, S * 0.33, 0, Math.PI * 2)
    ctx.stroke()
    ctx.globalAlpha = 1

    // el título curvado alrededor del agujero, como en los discos de verdad
    ctx.save()
    ctx.translate(S / 2, S / 2)
    ctx.fillStyle = ink
    ctx.font = `700 ${Math.floor(S * 0.06)}px "Helvetica Neue", Helvetica, Arial, sans-serif`
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    const t = title.toUpperCase()
    const arc = Math.PI * 0.9
    const step = arc / Math.max(t.length, 1)
    // Sin desfase de -90°: a ángulo 0 la letra se dibuja arriba y derecha, y cada paso
    // la rota justo lo que la mueve, así queda tangente al arco. Con el -90° extra
    // salían todas acostadas.
    ctx.rotate(-arc / 2 + step / 2)
    for (const ch of t) {
      ctx.save()
      ctx.translate(0, -S * 0.4)
      ctx.fillText(ch, 0, 0)
      ctx.restore()
      ctx.rotate(step)
    }
    ctx.restore()
  }

  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  t.anisotropy = 8
  return t
}

/**
 * Rayones finos para el mapa de rugosidad de la caja y del disco.
 * Es lo que hace que al inclinar la caja los bordes "enganchen" la luz
 * en vez de verse como plástico perfecto de render.
 */
function crear_scratches(seed = 1) {
  const S = 512
  const { c, ctx } = canvas(S, S)
  const r = rng(seed)
  ctx.fillStyle = '#2a2a2a' // base: bastante pulido
  ctx.fillRect(0, 0, S, S)

  // rayones circulares, como los deja el estuche al rotar
  ctx.lineWidth = 1
  for (let i = 0; i < 260; i++) {
    const rad = S * (0.12 + r() * 0.38)
    const a0 = r() * Math.PI * 2
    const a1 = a0 + 0.1 + r() * 1.2
    ctx.strokeStyle = `rgba(${150 + r() * 80 | 0},${150 + r() * 80 | 0},${150 + r() * 80 | 0},${0.05 + r() * 0.16})`
    ctx.beginPath()
    ctx.arc(S / 2, S / 2, rad, a0, a1)
    ctx.stroke()
  }
  // algunos rayones rectos más feos
  for (let i = 0; i < 40; i++) {
    ctx.strokeStyle = `rgba(200,200,200,${0.04 + r() * 0.1})`
    ctx.beginPath()
    ctx.moveTo(r() * S, r() * S)
    ctx.lineTo(r() * S, r() * S)
    ctx.stroke()
  }
  grain(ctx, S, S, 10)

  const t = new THREE.CanvasTexture(c)
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  t.anisotropy = 8
  return t
}

/* ------------------------------------------------------------- instrumental */

/**
 * La cara de un reloj del tablero, impresa de verdad.
 *
 * Esto cambia bastante la lectura del interior: unas marcas de geometría se ven a
 * polígonos, pero números serigrafiados con el espesor y el desgaste de una tipografía
 * de 1994 se leen como un instrumento. El arco va de 225° a -45°, que es el barrido
 * clásico de 270° de los relojes de esa época.
 */
function crear_gaugeFace(
  maxLabel: number,
  step: number,
  label: string,
  opts: { redline?: number; small?: boolean } = {},
) {
  const S = opts.small ? 256 : 512
  const { c, ctx } = canvas(S, S)
  const cx = S / 2
  const cy = S / 2
  const R = S * 0.42

  // el fondo no es negro plano: tiene el degradé del fondo estampado
  const bg = ctx.createRadialGradient(cx, cy * 0.8, 0, cx, cy, R * 1.3)
  bg.addColorStop(0, '#1a1d1b')
  bg.addColorStop(0.7, '#0e100f')
  bg.addColorStop(1, '#070807')
  ctx.fillStyle = bg
  ctx.fillRect(0, 0, S, S)

  const A0 = Math.PI * 1.25
  const SWEEP = Math.PI * 1.5
  const ang = (v: number) => A0 - (v / maxLabel) * SWEEP

  // zona roja
  if (opts.redline !== undefined) {
    ctx.strokeStyle = '#8e2118'
    ctx.lineWidth = S * 0.028
    ctx.beginPath()
    ctx.arc(cx, cy, R * 0.97, ang(maxLabel), ang(opts.redline), true)
    ctx.stroke()
  }

  // marcas: la grande cada `step`, cuatro chiquitas en el medio
  const divisions = Math.round(maxLabel / step)
  for (let i = 0; i <= divisions * 4; i++) {
    const v = (i / 4) * step
    if (v > maxLabel) break
    const major = i % 4 === 0
    const a = ang(v)
    const r0 = major ? R * 0.84 : R * 0.9
    const r1 = R * 0.99
    ctx.strokeStyle = major ? 'rgba(236,240,236,0.92)' : 'rgba(190,198,190,0.5)'
    ctx.lineWidth = major ? S * 0.011 : S * 0.005
    ctx.beginPath()
    ctx.moveTo(cx + Math.cos(a) * r0, cy - Math.sin(a) * r0)
    ctx.lineTo(cx + Math.cos(a) * r1, cy - Math.sin(a) * r1)
    ctx.stroke()
  }

  // números
  ctx.fillStyle = 'rgba(232,238,232,0.9)'
  ctx.font = `600 ${S * (opts.small ? 0.1 : 0.082)}px "Helvetica Neue", Arial, sans-serif`
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  for (let v = 0; v <= maxLabel; v += step) {
    const a = ang(v)
    const r = R * 0.68
    ctx.fillText(String(v), cx + Math.cos(a) * r, cy - Math.sin(a) * r)
  }

  // la leyenda chica del centro
  ctx.fillStyle = 'rgba(190,198,190,0.62)'
  ctx.font = `500 ${S * 0.045}px "Helvetica Neue", Arial, sans-serif`
  ctx.fillText(label, cx, cy + R * 0.42)

  // el serigrafiado se gasta: unas rayitas y polvo encima
  const r = rng(maxLabel * 31 + label.length)
  for (let i = 0; i < 90; i++) {
    ctx.strokeStyle = `rgba(255,255,255,${0.02 + r() * 0.04})`
    ctx.lineWidth = 0.6
    ctx.beginPath()
    ctx.moveTo(r() * S, r() * S)
    ctx.lineTo(r() * S, r() * S)
    ctx.stroke()
  }
  grain(ctx, S, S, 9)
  return finish(c)
}

/**
 * Rejilla de parlante: la grilla de agujeritos perforados del panel de puerta.
 * Se usa como mapa de color y, con el mismo canvas, como relieve: cada agujero hunde
 * el plástico y es lo que hace que la luz de un auto que pasa la barra en diagonal.
 */
function crear_speakerGrille() {
  const S = 256
  const { c, ctx } = canvas(S, S)
  ctx.fillStyle = '#17171b'
  ctx.fillRect(0, 0, S, S)
  const P = 9
  for (let y = 0; y < S / P + 1; y++) {
    for (let x = 0; x < S / P + 1; x++) {
      // filas desfasadas, como una perforación de verdad
      const px = x * P + (y % 2 ? P / 2 : 0)
      const py = y * P
      const g = ctx.createRadialGradient(px, py, 0, px, py, P * 0.42)
      g.addColorStop(0, '#000000')
      g.addColorStop(0.75, '#060607')
      g.addColorStop(1, '#1d1d22')
      ctx.fillStyle = g
      ctx.beginPath()
      ctx.arc(px, py, P * 0.42, 0, Math.PI * 2)
      ctx.fill()
    }
  }
  grain(ctx, S, S, 8)
  const t = new THREE.CanvasTexture(c)
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  t.colorSpace = THREE.SRGBColorSpace
  t.anisotropy = 8
  return t
}

/** Papel: un ticket de estacionamiento, una boleta, algo olvidado en el tablero. */
function crear_paperSlip(seed = 1) {
  const { c, ctx } = canvas(128, 256)
  const r = rng(seed)
  ctx.fillStyle = '#b9b2a2'
  ctx.fillRect(0, 0, 128, 256)
  // manchas de humedad
  for (let i = 0; i < 18; i++) {
    const g = ctx.createRadialGradient(r() * 128, r() * 256, 0, r() * 128, r() * 256, 20 + r() * 40)
    g.addColorStop(0, `rgba(120,100,70,${0.05 + r() * 0.12})`)
    g.addColorStop(1, 'rgba(120,100,70,0)')
    ctx.fillStyle = g
    ctx.fillRect(0, 0, 128, 256)
  }
  // renglones impresos en matricial
  ctx.fillStyle = 'rgba(40,36,30,0.75)'
  for (let i = 0; i < 16; i++) {
    const y = 24 + i * 13
    const w = 30 + r() * 70
    ctx.fillRect(14, y, w, 2.5)
  }
  grain(ctx, 128, 256, 16)
  return finish(c)
}


/* ------------------------------------------------- versiones memoizadas */
/* Ver el comentario de `memo`: todo esto es puro, asi que se calcula una sola vez. */
export const buildingFacade = memo(crear_buildingFacade)
export const neonSign = memo(crear_neonSign)
export const albumCover = memo(crear_albumCover)
export const albumBack = memo(crear_albumBack)
export const albumSpine = memo(crear_albumSpine)
export const discLabel = memo(crear_discLabel)
export const scratches = memo(crear_scratches)
export const gaugeFace = memo(crear_gaugeFace)
export const speakerGrille = memo(crear_speakerGrille)
export const paperSlip = memo(crear_paperSlip)
