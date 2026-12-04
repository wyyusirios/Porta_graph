import { readFile } from 'node:fs/promises'
import { defineConfig } from 'vite'

const proxy = { '/api': `http://127.0.0.1:${process.env.PORT ?? 3001}` }

export default defineConfig({
  build: { rollupOptions: { input: { landing: 'index.html', app: 'app.html' } } },
  base: './',
  server: { proxy },
  preview: { proxy },
  esbuild: { jsx: 'automatic' },
  plugins: [{
    name: 'jetbrains-mono-license',
    apply: 'build',
    async generateBundle() {
      const source = await readFile(new URL('./assets/fonts/JetBrains-Mono-OFL.txt', import.meta.url), 'utf8')
      this.emitFile({ type: 'asset', fileName: 'assets/JetBrains-Mono-OFL.txt', source })
    },
  }],
})
