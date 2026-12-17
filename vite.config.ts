/// <reference types="vitest/config" />
import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { fileURLToPath, pathToFileURL, URL } from 'node:url'

const raiz = fileURLToPath(new URL('.', import.meta.url))

/** Em desenvolvimento, serve /api/precos (função do Vercel em api/precos.js) pelo próprio Vite. */
function apiPrecosLocal(): Plugin {
  return {
    name: 'api-precos-local',
    configureServer(server) {
      server.middlewares.use('/api/precos', async (req, res) => {
        const caminho = pathToFileURL(`${raiz}api/precos.js`).href // JS puro (função do Vercel): importado sem tipos
        const { pesquisarPrecos } = (await import(/* @vite-ignore */ caminho)) as { pesquisarPrecos(q: string | null): Promise<unknown> }
        const q = new URL(req.url ?? '', 'http://local').searchParams.get('q')
        res.setHeader('Content-Type', 'application/json; charset=utf-8')
        res.end(JSON.stringify(await pesquisarPrecos(q)))
      })
    },
  }
}

// O app vive em web/; o .env fica na raiz do repositório.
export default defineConfig({
  root: 'web',
  envDir: raiz,
  plugins: [react(), tailwindcss(), apiPrecosLocal()],
  resolve: {
    alias: { '@': fileURLToPath(new URL('./web/src', import.meta.url)) },
  },
  server: { port: 5173, strictPort: true },
  build: { outDir: '../dist', emptyOutDir: true },
  test: {
    root: raiz,
    environment: 'node',
    include: ['web/src/**/*.test.{ts,tsx}', 'n8n/**/*.test.mjs'],
    passWithNoTests: true,
  },
})
