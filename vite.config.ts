import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwind from '@tailwindcss/vite'

/**
 * The API and the collaboration socket now live in a real server (server/),
 * proxied from here. One origin in development means the session cookies
 * behave exactly as they will in production, where that server also serves
 * the built app.
 */
const API = 'http://127.0.0.1:3001'

export default defineConfig({
  plugins: [react(), tailwind()],
  server: {
    host: true,
    port: 5173,
    strictPort: true,
    proxy: {
      // xfwd adds X-Forwarded-Host/For/Proto. Without it the API sees only
      // 127.0.0.1:3001 as the host and cannot tell whether a write came from
      // the address the browser actually opened — which is how it recognises
      // a same-origin request when a teammate uses the LAN address.
      '/api': { target: API, xfwd: true },
      // The join link is a server redirect, not a client route.
      '/join': { target: API, xfwd: true },
      '/team/join': { target: API, xfwd: true },
      '/colab-sync': { target: API, ws: true, xfwd: true },
    },
  },
  preview: { host: true, port: 5173, strictPort: true },
})
