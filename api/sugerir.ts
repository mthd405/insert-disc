/**
 * GUARDAR UNA SUGERENCIA. Doc 15, C.
 *
 *   POST /api/sugerir
 *   { "mbids": ["<release group>", ...1 a 3], "usuario": "@alguien" | "", "navegador": "<uuid>" }
 *   -> 200 { ok: true } | 400 datos | 429 ya sugirio hoy | 502 MusicBrainz | 503 sin configurar
 *
 * Lo que se guarda NO es lo que manda el navegador: de cada mbid se le pregunta a
 * MusicBrainz el titulo, el artista y el año. Asi un mbid inventado no entra (no
 * existe) y nadie puede guardar un disco con un nombre que no es el suyo.
 *
 * La escritura va a Supabase con la clave secreta, que vive SOLO en las variables de
 * entorno de Vercel (SUPABASE_URL y SUPABASE_SECRET_KEY): nunca en el codigo del
 * navegador. La tabla no tiene ninguna politica de RLS, asi que con la clave publica no
 * se puede ni leer ni escribir; se entra solo por la funcion `sugerir` de la base,
 * que es la que aplica el limite de un envio por navegador y por IP cada 24 h (ver
 * supabase/sugerencias.sql).
 *
 * La IP no se guarda: se guarda su hash.
 */

declare const process: { env: Record<string, string | undefined> }

const UA = 'NODISC/1.0 ( https://insert-disc.app )'
const MB = 'https://musicbrainz.org/ws/2'
const CAA = 'https://coverartarchive.org/release-group'
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

let proximoTurno = 0
async function turno() {
  const ahora = Date.now()
  const espera = Math.max(0, proximoTurno - ahora)
  proximoTurno = Math.max(ahora, proximoTurno) + 1100
  if (espera > 0) await new Promise((r) => setTimeout(r, espera))
}

const json = (cuerpo: unknown, status = 200) =>
  new Response(JSON.stringify(cuerpo), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
  })

async function sha256(s: string) {
  const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s))
  return [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('')
}

interface Disco {
  mbid: string
  titulo: string
  artista: string
  anio: number | null
  tapa: string
}

/** El disco segun MusicBrainz, o null si ese mbid no es un release group. */
async function disco(mbid: string): Promise<Disco | null | 'caido'> {
  let r: Response | null = null
  // 503 es MusicBrainz ocupado: hasta tres veces mas, cada vez esperando un poco mas.
  // Antes era un solo intento, y con MusicBrainz ocupado la sugerencia se perdia.
  for (let intento = 0; intento < 4; intento++) {
    await turno()
    try {
      r = await fetch(`${MB}/release-group/${mbid}?inc=artist-credits&fmt=json`, {
        headers: { 'User-Agent': UA, Accept: 'application/json' },
      })
    } catch {
      r = null
    }
    if (r && r.status !== 503) break
    await new Promise((ok) => setTimeout(ok, 400 * (intento + 1)))
  }
  if (!r) return 'caido'
  if (r.status === 404 || r.status === 400) return null
  if (!r.ok) return 'caido'
  const g = (await r.json()) as {
    id: string
    title: string
    'first-release-date'?: string
    'artist-credit'?: { name: string; joinphrase?: string }[]
  }
  return {
    mbid: g.id,
    titulo: g.title,
    artista: (g['artist-credit'] ?? []).map((a) => a.name + (a.joinphrase ?? '')).join('').trim(),
    anio: g['first-release-date'] ? Number(g['first-release-date'].slice(0, 4)) || null : null,
    tapa: `${CAA}/${g.id}/front-250`,
  }
}

export async function POST(req: Request) {
  const url = process.env.SUPABASE_URL
  const clave = process.env.SUPABASE_SECRET_KEY
  if (!url || !clave) return json({ error: 'no-configurado' }, 503)

  let cuerpo: { mbids?: unknown; usuario?: unknown; navegador?: unknown }
  try {
    cuerpo = await req.json()
  } catch {
    return json({ error: 'datos' }, 400)
  }
  const mbids = Array.isArray(cuerpo.mbids) ? [...new Set(cuerpo.mbids.filter((m): m is string => typeof m === 'string'))] : []
  const navegador = typeof cuerpo.navegador === 'string' ? cuerpo.navegador : ''
  const usuarioCrudo = typeof cuerpo.usuario === 'string' ? cuerpo.usuario.trim().replace(/^@/, '') : ''
  if (mbids.length < 1 || mbids.length > 3 || !mbids.every((m) => UUID.test(m)) || !UUID.test(navegador)) {
    return json({ error: 'datos' }, 400)
  }
  // los usuarios de X: letras, numeros y guion bajo, hasta 15
  if (usuarioCrudo && !/^[A-Za-z0-9_]{1,15}$/.test(usuarioCrudo)) return json({ error: 'usuario' }, 400)

  const discos: Disco[] = []
  for (const m of mbids) {
    const d = await disco(m)
    if (d === 'caido') {
      console.error('sugerir: musicbrainz no contesta', m)
      return json({ error: 'musicbrainz' }, 502)
    }
    if (!d) return json({ error: 'mbid', mbid: m }, 400)
    discos.push(d)
  }

  const ip = (req.headers.get('x-forwarded-for') ?? req.headers.get('x-real-ip') ?? '').split(',')[0].trim()
  const ipHash = await sha256(`insert-disc:${ip || 'sin-ip'}`)

  const cabeceras: Record<string, string> = { apikey: clave, 'Content-Type': 'application/json' }
  // las claves viejas (service_role) son JWT y van tambien como Bearer; las nuevas, no
  if (clave.startsWith('eyJ')) cabeceras.Authorization = `Bearer ${clave}`
  const r = await fetch(`${url.replace(/\/$/, '')}/rest/v1/rpc/sugerir`, {
    method: 'POST',
    headers: cabeceras,
    body: JSON.stringify({
      p_navegador: navegador,
      p_ip_hash: ipHash,
      p_usuario: usuarioCrudo || null,
      p_discos: discos,
    }),
  })
  // cada resultado queda en los logs de Vercel (sin la IP), para saber que paso con un envio
  const nombres = discos.map((d) => `${d.artista} - ${d.titulo}`).join(' | ')
  if (r.ok) {
    console.log('sugerir: guardado', nombres)
    return json({ ok: true, discos: discos.map((d) => d.titulo) })
  }
  const error = (await r.json().catch(() => null)) as { message?: string } | null
  if (error?.message?.includes('limite-24h')) {
    console.log('sugerir: limite de 24 h', nombres)
    return json({ error: 'limite' }, 429)
  }
  console.error('sugerir: la base fallo', r.status, error?.message, nombres)
  return json({ error: 'base' }, 502)
}
