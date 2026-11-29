import { copyFile, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { build } from 'tsup'

const pkgRoot = fileURLToPath(new URL('.', import.meta.url))
const distDir = join(pkgRoot, 'dist')

await rm(distDir, { recursive: true, force: true })

await build({
  entry: {
    index: join(pkgRoot, 'src/index.ts'),
  },
  outDir: distDir,
  format: ['esm'],
  dts: true,
  splitting: false,
  sourcemap: true,
  target: 'es2022',
  tsconfig: join(pkgRoot, 'tsconfig.json'),
  external: ['react', 'react-dom', 'react/jsx-runtime', 'react/jsx-dev-runtime'],
})

await copyFile(join(pkgRoot, 'src/styles/draw.css'), join(distDir, 'styles.css'))
