import { defineConfig } from 'vite'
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

// https://vite.dev/config/
export default defineConfig({
  cacheDir: path.join(os.tmpdir(), 'learnifyx-vite'),
  plugins: [
    react(),
    tailwindcss(),
  ],
  // host: true listens on every interface; Vite prints the "Network:" (LAN) URL on startup.
  server: { host: true, proxy },
  preview: { host: true, proxy },
})
