import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'

export default defineConfig({
  plugins: [vue()],
  server: {
    // Keep Wrangler's local secrets and database files out of the Vite preview.
    fs: {
      deny: [
        '.env', '.env.*', '*.{crt,pem,key,p12,pfx,cer,der}', '.npmrc', '.yarnrc.yml', '**/.git/**',
        '.dev.vars*', '**/.wrangler/**',
      ],
    },
    proxy: {
      '/api': { target: 'http://127.0.0.1:8787', ws: true },
    },
  },
})
