import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import fs from 'fs'
import path from 'path'

const FISCAL_CONFIG = path.resolve(__dirname, './src/config/fiscal.config.json')

/**
 * Publishes the fiscal rules at /fiscal.config.json, read from the same file the
 * calculator uses (src/config/fiscal.config.json), so other tools such as the
 * quote builder can use the exact same rules. vercel.json allows any origin to read it.
 */
function publicFiscalConfig(): Plugin {
  return {
    name: 'public-fiscal-config',
    configureServer(server) {
      server.middlewares.use('/fiscal.config.json', (_req, res) => {
        res.setHeader('Content-Type', 'application/json; charset=utf-8')
        res.setHeader('Access-Control-Allow-Origin', '*')
        res.end(fs.readFileSync(FISCAL_CONFIG, 'utf8'))
      })
    },
    generateBundle() {
      this.emitFile({
        type: 'asset',
        fileName: 'fiscal.config.json',
        source: fs.readFileSync(FISCAL_CONFIG, 'utf8'),
      })
    },
  }
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), publicFiscalConfig()],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
})
