import { copyFile, mkdir, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { build } from 'tsup'

const pkgRoot = fileURLToPath(new URL('.', import.meta.url))
const distDir = join(pkgRoot, 'dist')
const mathDistDir = join(distDir, 'math')

await rm(distDir, { recursive: true, force: true })

await build({
  entry: {
    index: join(pkgRoot, 'src/index.ts'),
    'math/index': join(pkgRoot, 'src/math/index.ts'),
  },
  outDir: distDir,
  format: ['esm'],
  dts: true,
  splitting: false,
  sourcemap: true,
  target: 'es2022',
  tsconfig: join(pkgRoot, 'tsconfig.json'),
  external: ['react', 'react-dom', 'react/jsx-runtime', 'react/jsx-dev-runtime', '@base-ui/react'],
})

await mkdir(mathDistDir, { recursive: true })

await copyFile(join(pkgRoot, 'src/styles/styles.css'), join(distDir, 'styles.css'))
await copyFile(join(pkgRoot, 'src/math/styles.css'), join(mathDistDir, 'styles.css'))
