/** Eigener Build nur für das Klienten-Formular (Ordner dist-form). Enthält nichts von der Coach-App. */
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { renameSync } from 'node:fs'
import { defineConfig } from 'vite'

export default defineConfig({
  base: './',
  plugins: [
    react(),
    tailwindcss(),
    // form.html → index.html, damit der Link ohne Dateinamen auskommt
    { name: 'form-index', closeBundle() { try { renameSync('dist-form/form.html', 'dist-form/index.html') } catch { /* schon umbenannt */ } } },
  ],
  publicDir: false,
  build: { outDir: 'dist-form', emptyOutDir: true, sourcemap: false, rollupOptions: { input: 'form.html' } },
})
