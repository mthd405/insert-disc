import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'

/**
 * Las funciones de api/ (doc 15) en el servidor de desarrollo, sin instalar la CLI de
 * Vercel: /api/<nombre> carga api/<nombre>.ts con Vite y le pasa un Request de verdad.
 * En produccion las corre Vercel; este plugin no entra al build.
 */
function apiEnDesarrollo(): Plugin {
  return {
    name: 'api-en-desarrollo',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        const m = /^\/api\/([a-z-]+)(?:\?|$)/.exec(req.url ?? '')
        if (!m) return next()
        try {
          const mod = (await server.ssrLoadModule(`/api/${m[1]}.ts`)) as Record<string, (r: Request) => Promise<Response>>
          const manejar = mod[req.method ?? 'GET']
          if (!manejar) {
            res.statusCode = 405
            return res.end()
          }
          const trozos: Buffer[] = []
          for await (const t of req) trozos.push(t as Buffer)
          const cabeceras = new Headers()
          for (const [k, v] of Object.entries(req.headers)) if (typeof v === 'string') cabeceras.set(k, v)
          if (!cabeceras.has('x-forwarded-for')) cabeceras.set('x-forwarded-for', req.socket.remoteAddress ?? '')
          const r = await manejar(
            new Request(`http://${req.headers.host}${req.url}`, {
              method: req.method,
              headers: cabeceras,
              body: trozos.length ? Buffer.concat(trozos) : undefined,
            }),
          )
          res.statusCode = r.status
          r.headers.forEach((v, k) => res.setHeader(k, v))
          res.end(Buffer.from(await r.arrayBuffer()))
        } catch (e) {
          server.config.logger.error(String(e))
          res.statusCode = 500
          res.end()
        }
      })
    },
  }
}

export default defineConfig({
  plugins: [react(), apiEnDesarrollo()],
  server: { port: 5188, host: '127.0.0.1' },
  build: { target: 'es2022' },
})
