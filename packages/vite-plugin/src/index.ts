import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { HOST_MODULES, MOD_ASSET_RESOLVER, MOD_MANIFEST, parseModManifest } from '@syntax/sdk'
import type { Plugin } from 'vite'

export const MOD_PROJECT_MANIFEST = 'syntax.mod.json'

const hostModules: ReadonlySet<string> = new Set(HOST_MODULES)

export interface SyntaxModOptions {
  /** Source module whose default export is a Syntax mod. Resolved from Vite root. */
  entry?: string
  /** Source manifest. Build fills in the final JavaScript and stylesheet paths. */
  manifest?: string
}

export function syntaxMod({
  entry = 'src/index.tsx',
  manifest = MOD_PROJECT_MANIFEST,
}: SyntaxModOptions = {}): Plugin {
  let manifestPath: string

  return {
    name: 'syntax-mod',
    apply: 'build',
    config(config) {
      const root = resolve(config.root ?? '.')
      manifestPath = resolve(root, manifest)
      return {
        base: './',
        esbuild: { jsx: 'automatic' },
        build: {
          target: 'es2022',
          assetsInlineLimit: 0,
          cssCodeSplit: false,
          modulePreload: false,
          rollupOptions: {
            input: resolve(root, entry),
            preserveEntrySignatures: 'strict',
            external: id => hostModules.has(id),
            output: {
              entryFileNames: 'index.js',
              chunkFileNames: 'chunks/[name]-[hash].js',
              assetFileNames: 'assets/[name]-[hash][extname]',
            },
          },
        },
        experimental: {
          renderBuiltUrl(filename, { hostType, hostId }) {
            if (hostType !== 'js') return { relative: true }
            const path = JSON.stringify(filename)
            const relative = JSON.stringify(hostId.includes('/') ? '../' + filename : './' + filename)
            const resolver = `globalThis[Symbol.for(${JSON.stringify(MOD_ASSET_RESOLVER)})]`
            return { runtime: `(${resolver}?.(import.meta.url,${path}) ?? new URL(${relative},import.meta.url).href)` }
          },
        },
      }
    },
    generateBundle: {
      order: 'post',
      async handler(_, bundle) {
        this.addWatchFile(manifestPath)
        const entries = Object.values(bundle).filter(file => file.type === 'chunk' && file.isEntry)
        if (entries.length !== 1) this.error('A Syntax project must build exactly one entry module.')
        const styles = Object.values(bundle)
          .filter(file => file.type === 'asset' && file.fileName.endsWith('.css'))
          .map(file => file.fileName)
        const raw = JSON.parse(await readFile(manifestPath, 'utf8')) as Record<string, unknown>
        const parsed = parseModManifest({ ...raw, entry: entries[0].fileName, styles })
        this.emitFile({
          type: 'asset',
          fileName: MOD_MANIFEST,
          source: JSON.stringify(parsed, null, 2) + '\n',
        })
      },
    },
  }
}
