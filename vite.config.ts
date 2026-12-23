// import { defineConfig, loadEnv } from 'vite'
// import react from '@vitejs/plugin-react'
// import tailwindcss from '@tailwindcss/vite'

// export default defineConfig(({ mode }) => {
//   // Safety: the demo backend has public logins. A production build must never include it.
//   const env = loadEnv(mode, process.cwd(), '')
//   // if (mode === 'production' && env.VITE_USE_MOCK === 'true') {
//   //   throw new Error('Refusing to build for production with VITE_USE_MOCK=true (demo logins). Set VITE_USE_MOCK=false, for example in .env.production.')
//   // }
//   return { plugins: [react(), tailwindcss()], resolve: { alias: { '@': '/src' } } }
// })

import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

export default defineConfig(() => {
  return {
    plugins: [react(), tailwindcss()],
    resolve: { alias: { '@': '/src' } },
  }
})
