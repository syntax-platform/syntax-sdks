import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { gzipSync } from 'node:zlib'
import { build, transform } from 'esbuild'

const root = fileURLToPath(new URL('..', import.meta.url))
const external = ['react', 'react-dom', 'react/jsx-runtime', 'perfect-freehand']

function gzipKiB(bytes) {
  return (gzipSync(bytes).length / 1024).toFixed(2)
}

for (const [label, contents] of [
  ['All exports', "export * from '@syntax/draw'"],
  ['Workspace and split pane', "export { DrawWorkspace, SplitPane } from '@syntax/draw'"],
]) {
  const { outputFiles } = await build({
    stdin: { contents, resolveDir: root },
    bundle: true,
    minify: true,
    write: false,
    format: 'esm',
    target: 'es2022',
    external,
  })
  console.log(`${label}  ${gzipKiB(outputFiles[0].contents)} KiB gzip`)
}

const css = await readFile(new URL('../packages/draw/dist/styles.css', import.meta.url), 'utf8')
const { code } = await transform(css, { loader: 'css', minify: true })
console.log(`Stylesheet  ${gzipKiB(code)} KiB gzip`)
