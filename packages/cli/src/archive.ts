import { readFile, readdir, writeFile } from 'node:fs/promises'
import { join, posix, resolve } from 'node:path'
import { init, parse } from 'es-module-lexer'
import { unzipSync, zipSync } from 'fflate'
import { HOST_MODULES, MOD_MANIFEST, parseModManifest, type ModManifest } from '@syntax/sdk'

export type BuiltModFiles = Record<string, Uint8Array>

const decoder = new TextDecoder('utf-8', { fatal: true })
const hostImports: ReadonlySet<string> = new Set(HOST_MODULES)

function isPackagePath(name: string): boolean {
  return name.length <= 240
    && name.split('/').every(segment => /^[\w.-]+$/.test(segment) && segment !== '.' && segment !== '..')
}

export async function readBuildFiles(dir: string): Promise<BuiltModFiles> {
  const files: BuiltModFiles = Object.create(null)
  async function walk(parent: string) {
    const entries = await readdir(join(dir, parent), { withFileTypes: true })
    entries.sort((a, b) => a.name.localeCompare(b.name))
    for (const entry of entries) {
      const name = parent ? parent + '/' + entry.name : entry.name
      if (!isPackagePath(name)) throw new Error(`Unsupported bundle path: ${name}`)
      if (entry.isDirectory()) await walk(name)
      else if (entry.isFile()) files[name] = await readFile(join(dir, name))
      else throw new Error(`Bundle contains an unsupported file type: ${name}`)
    }
  }
  await walk('')
  return files
}

export async function checkBuildFiles(files: BuiltModFiles): Promise<ModManifest> {
  for (const name of Object.keys(files)) {
    if (!isPackagePath(name)) throw new Error(`Invalid bundle path: ${name}`)
  }
  if (!Object.hasOwn(files, MOD_MANIFEST)) throw new Error(`Missing ${MOD_MANIFEST} at the bundle root.`)
  const manifest = parseModManifest(JSON.parse(decoder.decode(files[MOD_MANIFEST])))
  const required = [
    manifest.entry,
    ...(manifest.styles ?? []),
    ...(manifest.icon ? [manifest.icon] : []),
    ...(manifest.previewImages ?? []).filter(path => !/^https?:\/\//.test(path)),
  ]
  for (const path of required) {
    if (!Object.hasOwn(files, path)) throw new Error(`Missing file listed in ${MOD_MANIFEST}: ${path}`)
  }

  await init()
  for (const [path, file] of Object.entries(files)) {
    if (!path.endsWith('.js')) continue
    const [imports, exports] = parse(decoder.decode(file), path)
    if (path === manifest.entry && !exports.some(item => 'name' in item && item.name === 'default')) {
      throw new Error(`${path} must have a default export created with defineMod().`)
    }
    for (const item of imports) {
      if (item.type === 'import-meta') continue
      const dependency = item.specifier
      if (!dependency) throw new Error(`Use a literal or import.meta.glob for dynamic imports in ${path}.`)
      if (hostImports.has(dependency)) continue
      if (!dependency.startsWith('./') && !dependency.startsWith('../')) {
        throw new Error(`Unbundled import "${dependency}" in ${path}.`)
      }
      const resolved = posix.normalize(posix.join(posix.dirname(path), dependency))
      if (!Object.hasOwn(files, resolved)) {
        throw new Error(`Missing module "${dependency}" imported by ${path}.`)
      }
    }
  }
  return manifest
}

export async function checkMod(input: string | Uint8Array): Promise<{ manifest: ModManifest; fileCount: number }> {
  const archive = typeof input === 'string' ? await readFile(input) : input
  const files = unzipSync(archive)
  const manifest = await checkBuildFiles(files)
  return { manifest, fileCount: Object.keys(files).length }
}

export async function packDirectory(dir: string, output?: string, outputDir = process.cwd()) {
  const files = await readBuildFiles(dir)
  const manifest = await checkBuildFiles(files)
  const path = output ? resolve(output) : join(outputDir, `${manifest.id}-${manifest.version}.syntax`)
  const archive = zipSync(files, {
    level: 6,
    mtime: new Date('2000-01-01T12:00:00'),
  })
  await writeFile(path, archive)
  return { path, manifest, fileCount: Object.keys(files).length, bytes: archive.byteLength }
}
