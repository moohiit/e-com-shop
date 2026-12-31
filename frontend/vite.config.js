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
    build: {
      rollupOptions: {
        output: {
          // Libraries in chunks of their own: they change less often than the
          // app, so a visitor keeps them cached across releases, and the first
          // script is smaller. three.js stays with the lazily loaded 3D scene.
          manualChunks(id) {
            if (!id.includes("node_modules")) return undefined;
            if (/node_modules\/(react|react-dom|scheduler|react-router|react-router-dom)\//.test(id)) return "react";
            if (/node_modules\/(@mui|@emotion|@popperjs|react-transition-group|stylis)\//.test(id)) return "mui";
            if (/node_modules\/(@reduxjs|redux|react-redux|immer|reselect)\//.test(id)) return "redux";
            if (/node_modules\/(framer-motion|motion-dom|motion-utils)\//.test(id)) return "motion";
            if (/node_modules\/(socket\.io-client|engine\.io-client|socket\.io-parser|@socket\.io)\//.test(id)) return "socket";
            return undefined;
          },
        },
      },
    },
    server: {
      proxy: {
        '/api': { target: backend, changeOrigin: true, secure: false },
        '/socket.io': { target: backend, changeOrigin: true, secure: false, ws: true },
      },
    },
  }
})
