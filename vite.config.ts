import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// base './' so the build works from any sub-path (or a static file host).
export default defineConfig({
  base: './',
  plugins: [react()],
})
