// Builds a single-file, zero-chunk-dependency `remote-host.cjs` bundle so it can be dropped
// directly into any official Kettu daemon version directory across Linux, macOS, and Windows.

import { fileURLToPath } from 'node:url'
import { defineConfig, type Plugin } from 'vite'
import { pageRuntime } from '../build/page-runtime'

const root = fileURLToPath(new URL('../..', import.meta.url))
const source = (file: string): string => fileURLToPath(new URL(`../../${file}`, import.meta.url))

function noElectron(): Plugin {
  return {
    name: 'kettu:no-electron-fcm-daemon',
    enforce: 'pre',
    resolveId(id, importer) {
      if (id === 'electron' || id.startsWith('electron/')) {
        this.error(`${importer ?? 'An entry'} imports ${id}, which the daemon runs without`)
      }
      return null
    },
  }
}

export default defineConfig({
  root,
  resolve: { alias: { '@shared': source('src/shared') } },
  ssr: { noExternal: true },
  plugins: [noElectron(), pageRuntime(source('src/shared/artifact-runtime/runtime.ts'))],
  build: {
    ssr: true,
    outDir: source('out/fcm-daemon'),
    emptyOutDir: true,
    minify: false,
    rolldownOptions: {
      input: {
        'remote-host': source('src/remote-host/node-main.ts'),
      },
      external: [/^node:/],
      output: {
        format: 'cjs',
        entryFileNames: '[name].cjs',
        codeSplitting: false,
      },
    },
  },
})
