import { resolve } from 'node:path'
import { build } from 'vite'
import { packDirectory } from './archive'

export { checkMod } from './archive'
export { createMod, type CreateModOptions } from './create'
export { devMod } from './dev'

export async function packMod({
  directory = '.', output, build: shouldBuild = true, dist = 'dist',
}: {
  directory?: string
  output?: string
  build?: boolean
  dist?: string
} = {}) {
  const root = resolve(directory)
  const builtDir = resolve(root, dist)
  if (shouldBuild) await build({ root, build: { outDir: builtDir } })
  return packDirectory(builtDir, output, root)
}
