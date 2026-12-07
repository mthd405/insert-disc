/**
 * Baja los escaneos de la edicion elegida para cada disco.
 *
 *     node scripts/discos-bajar.mjs [slug ...]
 *
 * Lee `scripts/discos-ediciones.json` (lo escribe `discos-buscar.mjs`) y deja los
 * archivos crudos en `public/albums/<slug>/crudo-*.jpg`. Prepararlos para su lugar
 * en la caja es el paso siguiente y lo hace `discos-preparar.py`, que es donde estan
 * las herramientas de imagen.
 *
 * Crudo y preparado van SEPARADOS a proposito. Preparar una imagen es destructivo
 * —se recorta, se cuadra, se achica— y si el recorte sale mal no hay vuelta atras sin
 * volver a bajar diez megas. Teniendo el crudo guardado, probar otro recorte cuesta
 * un segundo.
 *
 * SE BAJA LA RESOLUCION MAS ALTA. El archivo ofrece la original y tres miniaturas
 * (250, 500, 1200). La tapa termina ocupando 1200 pixeles en la caja cuando la mirás
 * de cerca, asi que una miniatura de 500 se ve blanda justo en el momento en que el
 * disco es lo unico en pantalla.
 */
import fs from 'node:fs'
import path from 'node:path'
import process from 'node:process'

const AQUI = path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1'))
const RAIZ = path.resolve(AQUI, '..')
const EDICIONES = path.join(AQUI, 'discos-ediciones.json')
const DESTINO = path.join(RAIZ, 'public', 'albums')

const UA = 'noche-de-lluvia-1994/1.0 ( proyecto personal sin fines comerciales )'

/** que tipo de escaneo va en cada lugar de la caja */
const LUGARES = [
  ['front', 'Front'],
  ['back', 'Back'],
  ['disc', 'Medium'],
  ['tray', 'Tray'],
]

const dormir = (ms) => new Promise((r) => setTimeout(r, ms))

/** la primera imagen de ese tipo, prefiriendo la marcada como principal */
function elegir(images, tipo) {
  const candidatas = images.filter((i) => (i.types || []).includes(tipo))
  if (!candidatas.length) return null
  if (tipo === 'Front') return candidatas.find((i) => i.front) || candidatas[0]
  if (tipo === 'Back') return candidatas.find((i) => i.back) || candidatas[0]
  return candidatas[0]
}

async function bajar(url, destino) {
  if (fs.existsSync(destino) && fs.statSync(destino).size > 1000) return 'ya estaba'
  await dormir(350)
  const r = await fetch(url, { headers: { 'User-Agent': UA } })
  if (!r.ok) throw new Error(`${r.status}`)
  const buf = Buffer.from(await r.arrayBuffer())
  fs.writeFileSync(destino, buf)
  return `${(buf.length / 1024 / 1024).toFixed(1)} MB`
}

async function main() {
  const soloEstos = process.argv.slice(2)
  const ediciones = JSON.parse(fs.readFileSync(EDICIONES, 'utf8'))
  // con discos sueltos se suma al informe anterior: sin esto quedaba solo lo de esta corrida
  const INFORME = path.join(AQUI, 'discos-bajados.json')
  const informe = soloEstos.length && fs.existsSync(INFORME) ? JSON.parse(fs.readFileSync(INFORME, 'utf8')) : {}

  for (const [slug, d] of Object.entries(ediciones)) {
    if (soloEstos.length && !soloEstos.includes(slug)) continue
    if (d.error || !d.images) {
      informe[slug] = { error: d.error || 'sin imagenes' }
      continue
    }
    const dir = path.join(DESTINO, slug)
    fs.mkdirSync(dir, { recursive: true })

    /*
      SI CAMBIO LA EDICION, LOS CRUDOS VIEJOS SE TIRAN.

      Bajar saltea los archivos que ya estan, que es lo correcto —son diez megas cada
      uno— pero "ya esta" se decide por el nombre del archivo, y el nombre no dice de
      que edicion salio. Cuando el buscador cambia de edicion (paso justo: al empezar
      a puntuar la resolucion, once discos cambiaron de edicion) los crudos de la
      anterior se quedaban, y la escena terminaba con la tapa de una edicion y la
      contratapa de otra. Que es exactamente lo que el buscador existe para evitar.
    */
    const sello = path.join(dir, '.mbid')
    const anterior = fs.existsSync(sello) ? fs.readFileSync(sello, 'utf8').trim() : null
    if (anterior && anterior !== d.mbid) {
      for (const f of fs.readdirSync(dir)) {
        if (f.startsWith('crudo-')) fs.unlinkSync(path.join(dir, f))
      }
      process.stderr.write(`  (cambio de edicion ${anterior} -> ${d.mbid}: crudos borrados)
`)
    }
    fs.writeFileSync(sello, d.mbid)
    process.stderr.write(`\n== ${slug} (${d.mbid})\n`)

    const falta = []
    const tiene = {}
    for (const [lugar, tipo] of LUGARES) {
      const im = elegir(d.images, tipo)
      if (!im) {
        falta.push(lugar)
        process.stderr.write(`  ${lugar}: NO HAY ${tipo}\n`)
        continue
      }
      const destino = path.join(dir, `crudo-${lugar}.jpg`)
      try {
        const r = await bajar(im.image, destino)
        tiene[lugar] = { id: im.id, url: im.image }
        process.stderr.write(`  ${lugar}: ${r}\n`)
      } catch (e) {
        falta.push(lugar)
        process.stderr.write(`  ${lugar}: fallo ${e.message}\n`)
      }
    }
    informe[slug] = { mbid: d.mbid, tiene, falta }
  }

  fs.writeFileSync(INFORME, JSON.stringify(informe, null, 2))
  process.stderr.write('\nlisto\n')
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
