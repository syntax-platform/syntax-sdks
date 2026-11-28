import { execFileSync } from 'node:child_process'
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(fileURLToPath(new URL('..', import.meta.url)))
const outDir = join(root, 'release-tarballs')
const tag = process.env.SYNTAX_KIT_TAG || process.argv[2] || ''
const repo = process.env.SYNTAX_KIT_REPO || 'syntax-platform/syntax-kit'

const packageDirs = [
  'packages/sdk',
  'packages/ui',
  'packages/draw',
  'packages/vite-plugin',
  'packages/cli',
]

function npmBin() {
  return process.platform === 'win32' ? 'npm.cmd' : 'npm'
}

function runNpm(args, cwd) {
  if (process.platform === 'win32') {
    execFileSync(process.env.ComSpec || 'cmd.exe', ['/d', '/s', '/c', `npm ${args.join(' ')}`], {
      cwd,
      stdio: 'inherit',
    })
  } else {
    execFileSync(npmBin(), args, { cwd, stdio: 'inherit' })
  }
}

await rm(outDir, { recursive: true, force: true })
await mkdir(outDir, { recursive: true })

// Discover active packages and tarball names
const metas = []
for (const rel of packageDirs) {
  const dir = join(root, rel)
  try {
    const raw = await readFile(join(dir, 'package.json'), 'utf8')
    const pkg = JSON.parse(raw)
    const slug = pkg.name.replace(/^@/, '').replace(/\//g, '-')
    const tgzName = `${slug}-${pkg.version}.tgz`
    metas.push({ rel, dir, pkg, raw, tgzName })
  } catch {
    // Package not created in this phase yet; skip cleanly.
  }
}

const tarballUrlByName = new Map()
for (const meta of metas) {
  if (tag) {
    tarballUrlByName.set(
      meta.pkg.name,
      `https://github.com/${repo}/releases/download/${tag}/${meta.tgzName}`,
    )
  }
}

// Build all active packages first
runNpm(['run', 'build'], root)

// Pack each package, temporarily rewriting any internal @syntax/* dependencies to immutable release URLs
for (const meta of metas) {
  const pkgPath = join(meta.dir, 'package.json')
  const patched = structuredClone(meta.pkg)
  let changed = false
  for (const field of ['dependencies', 'optionalDependencies']) {
    if (!patched[field]) continue
    for (const [depName, depSpec] of Object.entries(patched[field])) {
      if (tarballUrlByName.has(depName)) {
        patched[field][depName] = tarballUrlByName.get(depName)
        changed = true
      } else if (typeof depSpec === 'string' && depSpec.startsWith('workspace:')) {
        throw new Error(`Cannot pack ${meta.pkg.name} with unresolved workspace dep ${depName} without SYNTAX_KIT_TAG`)
      }
    }
  }
  try {
    if (changed) {
      await writeFile(pkgPath, JSON.stringify(patched, null, 2) + '\n')
    }
    runNpm(['pack', '--pack-destination', outDir], meta.dir)
  } finally {
    if (changed) {
      await writeFile(pkgPath, meta.raw)
    }
  }
}

console.log(`Packed ${metas.length} package(s) into ${outDir}`)
