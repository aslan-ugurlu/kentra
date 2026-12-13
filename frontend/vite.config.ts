import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    port: 5173,
    // Override with KENTRA_API_URL=http://127.0.0.1:<port> npm run dev if the backend runs elsewhere
    proxy: { '/api': process.env.KENTRA_API_URL ?? 'http://127.0.0.1:8765' },
  },
  build: { chunkSizeWarningLimit: 1200 },
})
