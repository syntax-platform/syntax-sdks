import { createServer, type ServerResponse } from 'node:http'
import { randomInt } from 'node:crypto'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { extname, join, resolve } from 'node:path'
import { build } from 'vite'
import { MOD_MANIFEST, type ModManifest } from '@syntax/sdk'
import { checkBuildFiles, readBuildFiles, type BuiltModFiles } from './archive'

type Snapshot = { revision: number; files: BuiltModFiles; manifest: ModManifest }

const types: Record<string, string> = {
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.json': 'application/json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.webp': 'image/webp',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.mp3': 'audio/mpeg',
  '.vtt': 'text/vtt',
  '.woff2': 'font/woff2',
}

export async function devMod({ directory = '.', port = 5191 }: {
  directory?: string
  port?: number
} = {}) {
  const dist = await mkdtemp(join(tmpdir(), 'syntax-dev-'))
  const clients = new Set<ServerResponse>()
  const snapshots = new Map<number, Snapshot>()
  // Module URLs must stay unique when the CLI restarts on the same port.
  let revision = randomInt(2 ** 47)
  let latest: Snapshot | undefined
  let buildError: string | undefined

  const server = createServer((req, res) => {
    res.setHeader('Access-Control-Allow-Origin', '*')
    res.setHeader('Access-Control-Allow-Private-Network', 'true')
    res.setHeader('Access-Control-Allow-Headers', 'Range')
    res.setHeader('Cache-Control', 'no-store')
    if (req.method === 'OPTIONS') {
      res.writeHead(204, { 'Access-Control-Allow-Methods': 'GET, HEAD, OPTIONS' }).end()
      return
    }
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.writeHead(405).end()
      return
    }
    const path = (req.url ?? '/').split('?')[0]
    if (path === '/__syntax-dev-events' && req.method === 'GET') {
      res.writeHead(200, { 'Content-Type': 'text/event-stream', Connection: 'keep-alive' })
      res.write(': connected\n\n')
      clients.add(res)
      res.on('close', () => clients.delete(res))
      if (latest) sendEvent(res, 'build', publicSnapshot(latest))
      if (buildError) sendEvent(res, 'build-error', { message: buildError })
      return
    }
    if (path === '/__syntax-dev' || path === '/' + MOD_MANIFEST) {
      res.writeHead(latest ? 200 : 503, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify(latest ? publicSnapshot(latest) : { message: buildError ?? 'Starting build' }))
      return
    }
    const match = /^\/r\/(\d+)\/(.+)$/.exec(path)
    const files = match && snapshots.get(Number(match[1]))?.files
    const file = files && Object.hasOwn(files, match[2]) ? files[match[2]] : undefined
    if (!file) {
      res.writeHead(404).end()
      return
    }
    res.setHeader('Content-Type', types[extname(match![2])] ?? 'application/octet-stream')
    res.setHeader('Accept-Ranges', 'bytes')
    const range = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range ?? '')
    let bytes = file
    let status = 200
    if (range && (range[1] || range[2])) {
      const start = range[1] ? Number(range[1]) : Math.max(0, file.length - Number(range[2]))
      const end = range[1] && range[2] ? Math.min(Number(range[2]), file.length - 1) : file.length - 1
      if (start > end) {
        res.writeHead(416, { 'Content-Range': `bytes */${file.length}` }).end()
        return
      }
      status = 206
      bytes = file.subarray(start, end + 1)
      res.setHeader('Content-Range', `bytes ${start}-${end}/${file.length}`)
    }
    res.writeHead(status, { 'Content-Length': bytes.length }).end(req.method === 'HEAD' ? undefined : bytes)
  })

  const publicSnapshot = ({ manifest, revision }: Snapshot) => ({
    manifest,
    revision,
    base: `/r/${revision}/`,
  })

  function sendEvent(client: ServerResponse, event: string, data: unknown) {
    client.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`)
  }

  async function publish() {
    try {
      const files = await readBuildFiles(dist)
      const manifest = await checkBuildFiles(files)
      revision += 1
      latest = { revision, files, manifest }
      snapshots.set(revision, latest)
      if (snapshots.size > 3) snapshots.delete(revision - 3)
      buildError = undefined
      for (const client of clients) sendEvent(client, 'build', publicSnapshot(latest))
    } catch (error) {
      reportError(error)
    }
  }

  function reportError(error: unknown) {
    buildError = error instanceof Error ? error.message : String(error)
    for (const client of clients) sendEvent(client, 'build-error', { message: buildError })
  }

  try {
    await new Promise<void>((accept, reject) => {
      server.once('error', reject)
      server.listen(port, '127.0.0.1', () => {
        server.off('error', reject)
        accept()
      })
    })
    const address = server.address()
    if (!address || typeof address === 'string') throw new Error('Cannot determine dev server address.')
    const watcher = await build({
      root: resolve(directory),
      logLevel: 'error',
      build: { outDir: dist, emptyOutDir: true, watch: {} },
    })
    if (!('on' in watcher)) throw new Error('Expected Vite to start a build watcher.')
    let publishing: Promise<void> = Promise.resolve()
    watcher.on('event', event => {
      if (event.code === 'END') publishing = publishing.then(publish)
      if (event.code === 'ERROR') reportError(event.error)
      if (event.code === 'BUNDLE_END') void event.result.close()
    })
    return {
      origin: `http://127.0.0.1:${address.port}`,
      async close() {
        await watcher.close()
        await publishing
        for (const client of clients) client.end()
        await new Promise<void>(accept => server.close(() => accept()))
        await rm(dist, { recursive: true, force: true })
      },
    }
  } catch (error) {
    server.close()
    await rm(dist, { recursive: true, force: true })
    throw error
  }
}
