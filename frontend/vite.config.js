import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  // In development the API runs as a separate process. Requests to /api and
  // the chat socket are forwarded to it (VITE_BACKEND_URL in frontend/.env).
  const env = loadEnv(mode, process.cwd(), '')
  const backend = env.VITE_BACKEND_URL || 'http://localhost:5000'

  return {
    plugins: [react(), tailwindcss()],
    server: {
      proxy: {
        '/api': { target: backend, changeOrigin: true, secure: false },
        '/socket.io': { target: backend, changeOrigin: true, secure: false, ws: true },
      },
    },
  }
})
