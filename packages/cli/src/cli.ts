#!/usr/bin/env node
import { join, resolve } from 'node:path'
import { parseArgs } from 'node:util'
import { checkMod, createMod, devMod, packMod } from './api'

const help = `Usage
  syntax create <directory> [--kind course|tool] [--id <mod-id>] [--name <title>] [--sdk-tarballs <directory>]
  syntax dev [directory] [--port 5191]
  syntax pack [directory] [--out <file.syntax>] [--no-build]
  syntax check <file.syntax>`

async function main() {
  const [command, ...args] = process.argv.slice(2)
  if (!command || command === '--help' || args.includes('--help')) {
    console.log(help)
    return
  }
  if (command === 'create') {
    const { values, positionals } = parseArgs({
      args, allowPositionals: true,
      options: { kind: { type: 'string' }, id: { type: 'string' }, name: { type: 'string' }, 'sdk-tarballs': { type: 'string' } },
    })
    if (positionals.length !== 1) throw new Error('Give syntax create one project directory.')
    const kind = values.kind ?? 'course'
    if (kind !== 'course' && kind !== 'tool') throw new Error('--kind must be course or tool.')
    const local = values['sdk-tarballs'] && resolve(values['sdk-tarballs'])
    const tarball = (dir: string, file: string) => 'file:' + join(dir, file).replaceAll('\\', '/')
    const { root } = await createMod({
      directory: positionals[0], kind, id: values.id, name: values.name,
      dependencies: local ? {
        '@syntax/sdk': tarball(local, 'syntax-sdk-0.1.0.tgz'),
        '@syntax/ui': tarball(local, 'syntax-ui-0.1.0.tgz'),
        '@syntax/vite-plugin': tarball(local, 'syntax-vite-plugin-0.3.0.tgz'),
      } : undefined,
    })
    console.log(`Created ${root}\nInstall dependencies with npm install, then run syntax dev.`)
  } else if (command === 'dev') {
    const { values, positionals } = parseArgs({
      args, allowPositionals: true, options: { port: { type: 'string' } },
    })
    const port = Number(values.port ?? 5191)
    if (positionals.length > 1 || !Number.isInteger(port) || port < 1 || port > 65535) {
      throw new Error('Use syntax dev [directory] [--port 5191].')
    }
    const server = await devMod({ directory: positionals[0], port })
    console.log(`Connect Syntax to ${server.origin}`)
    const close = () => { void server.close().catch(reportError) }
    process.once('SIGINT', close)
    process.once('SIGTERM', close)
  } else if (command === 'pack') {
    const { values, positionals } = parseArgs({
      args, allowPositionals: true,
      options: { out: { type: 'string' }, 'no-build': { type: 'boolean' } },
    })
    if (positionals.length > 1) throw new Error('Give syntax pack at most one project directory.')
    const result = await packMod({ directory: positionals[0], output: values.out, build: !values['no-build'] })
    console.log(`Packed ${result.path} (${result.fileCount} files, ${result.bytes} bytes)`)
  } else if (command === 'check') {
    if (args.length !== 1) throw new Error('Give syntax check a .syntax file.')
    const { manifest, fileCount } = await checkMod(args[0])
    console.log(`${manifest.id} v${manifest.version} passed (${fileCount} files)`)
  } else {
    throw new Error(`Unknown command "${command}".\n${help}`)
  }
}

function reportError(error: unknown) {
  console.error(error instanceof Error ? error.message : String(error))
  process.exitCode = 1
}

main().catch(reportError)
