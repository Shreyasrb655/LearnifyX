import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import os from 'node:os'
import path from 'node:path'

// Phase 13: the API is reached through this proxy, so phones on the LAN only need :5173.
const API_TARGET = process.env.VITE_PROXY_TARGET || 'http://localhost:5000'
const proxy = {
  '/api': { target: API_TARGET, changeOrigin: false, xfwd: true },
  '/socket.io': { target: API_TARGET, ws: true, changeOrigin: false, xfwd: true },
}

// Phase 14: a hosted build (Render sets RENDER=true) must know where the API lives, otherwise the
// static site would call its own /api and every request would fail.
function checkApiUrl(mode) {
  const vars = { ...loadEnv(mode, process.cwd(), 'VITE_'), ...process.env }
  if (process.env.RENDER && !vars.VITE_API_URL && !vars.VITE_API_BASE_URL) {
    throw new Error('VITE_API_URL is not set. Set it to the backend URL, e.g. https://learnifyx-api.onrender.com')
  }
}

// The build writes dist/version.json with the commit it was built from (Render sets RENDER_GIT_COMMIT
// at build time), so deploy.ps1 can tell when the new static site is live; node: the Node version that built it.
function versionFile() {
  return {
    name: 'learnifyx-version-json',
    apply: 'build',
    generateBundle() {
      this.emitFile({
        type: 'asset',
        fileName: 'version.json',
        source: JSON.stringify({ commit: process.env.RENDER_GIT_COMMIT || null, node: process.version, built_at: new Date().toISOString() }) + '\n',
      })
    },
  }
}

// https://vite.dev/config/
export default defineConfig(({ command, mode }) => {
  if (command === 'build') checkApiUrl(mode)
  return {
  cacheDir: path.join(os.tmpdir(), 'learnifyx-vite'),
  plugins: [
    react(),
    tailwindcss(),
    versionFile(),
  ],
  // host: true listens on every interface; Vite prints the "Network:" (LAN) URL on startup.
  server: { host: true, proxy },
  preview: { host: true, proxy },
  }
})
