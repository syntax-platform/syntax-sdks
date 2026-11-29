import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { after, before, test } from 'node:test'
import { unzipSync, zipSync } from 'fflate'
import { checkMod, createMod, devMod, packMod } from '@syntax/cli/api'

let parent
let project
before(async () => {
  parent = await mkdtemp(join(tmpdir(), 'syntax cli '))
  project = join(parent, 'perpendicular lesson')
  const npm = process.env.npm_execpath
  if (!npm) throw new Error('Run this suite with npm test.')
  const specs = {}
  for (const name of ['sdk', 'ui', 'vite-plugin']) {
    const directory = fileURLToPath(new URL(`../../${name}`, import.meta.url))
    const result = execFileSync(process.execPath, [npm, 'pack', directory, '--json', '--pack-destination', parent], { encoding: 'utf8' })
    specs['@syntax/' + name] = 'file:' + join(parent, JSON.parse(result)[0].filename).replaceAll('\\', '/')
  }
  await createMod({
    directory: project,
    id: 'example.perpendicular-lines',
    name: 'Perpendicular lines',
    dependencies: specs,
  })
  execFileSync(process.execPath, [npm, 'install', '--no-audit', '--no-fund'], { cwd: project })
  await writeFile(join(project, 'src', 'diagram.svg'), '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><path d="M0 0L10 10"/></svg>')
  await writeFile(join(project, 'src', 'Diagram.tsx'), `import diagram from './diagram.svg'
export default function Diagram() { return <img src={diagram} alt="Line diagram" /> }
`)
  const welcome = join(project, 'src', 'Welcome.tsx')
  const source = await readFile(welcome, 'utf8')
  await writeFile(welcome, "import { lazy, Suspense } from 'react'\nconst Diagram = lazy(() => import('./Diagram'))\n"
    + source.replace('<Card className="mod-welcome">', '<Card className="mod-welcome"><Suspense><Diagram /></Suspense>'))
})

after(async () => {
  if (parent) await rm(parent, { recursive: true, force: true, maxRetries: 3 })
})

test('creates, builds, packs, and checks a multi-file Vite mod and its assets', async () => {
  execFileSync(process.execPath, [process.env.npm_execpath, 'run', 'typecheck'], { cwd: project, stdio: 'inherit' })
  const packed = await packMod({ directory: project })
  assert.equal(packed.manifest.id, 'example.perpendicular-lines')
  assert.equal(packed.manifest.entry, 'index.js')
  assert.equal(packed.manifest.styles.length, 1)
  const files = unzipSync(await readFile(packed.path))
  const chunk = Object.keys(files).find(path => path.startsWith('chunks/'))
  assert.ok(chunk, 'lazy component stays in a separate chunk')
  assert.ok(Object.keys(files).some(path => path.endsWith('.svg')), 'the graphic is bundled')
  assert.match(Buffer.from(files['index.js']).toString(), /@syntax\/ui/)
  assert.match(Buffer.from(files[chunk]).toString(), /syntax\.mod\.resolveAsset\.v3/)
  assert.equal((await checkMod(packed.path)).fileCount, packed.fileCount)
  delete files[chunk]
  await assert.rejects(() => checkMod(zipSync(files)), /Missing module/)
})

test('live development serves immutable builds and emits reload events on edit', async () => {
  const server = await devMod({ directory: project, port: 0 })
  try {
    const eventResponse = await fetch(server.origin + '/__syntax-dev-events')
    const events = eventResponse.body.pipeThrough(new TextDecoderStream()).getReader()
    const readBuild = () => withTimeout(async () => {
      let data = ''
      while (true) {
        const part = await events.read()
        if (part.done) throw new Error('The live build stream closed.')
        data += part.value
        const match = /event: build\ndata: (.+)\n\n/.exec(data)
        if (match) return JSON.parse(match[1])
      }
    })
    try {
      const first = await readBuild()
      const url = server.origin + first.base + first.manifest.entry
      const firstCode = await (await fetch(url)).text()
      const partial = await fetch(url, { headers: { Range: 'bytes=0-9' } })
      assert.equal(partial.status, 206)
      assert.equal((await partial.arrayBuffer()).byteLength, 10)

      const source = join(project, 'src', 'Welcome.tsx')
      await writeFile(source, (await readFile(source, 'utf8')).replace('>Start<', '>Begin lesson<'))
      const second = await readBuild()
      assert.notEqual(first.revision, second.revision)
      assert.match(await (await fetch(server.origin + second.base + second.manifest.entry)).text(), /Begin lesson/)
      assert.equal(await (await fetch(url)).text(), firstCode)
    } finally {
      await events.cancel()
    }
  } finally {
    await server.close()
  }
})

async function withTimeout(run) {
  let timer
  try {
    return await Promise.race([
      run(),
      new Promise((_, reject) => { timer = setTimeout(() => reject(new Error('No build event arrived.')), 10000) }),
    ])
  } finally {
    clearTimeout(timer)
  }
}
