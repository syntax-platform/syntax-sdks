import { mkdir, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { parseModManifest, SYNTAX_API_VERSION } from '@syntax/sdk'
import { MOD_PROJECT_MANIFEST } from '@syntax/vite-plugin'

const release = 'https://github.com/syntax-platform/syntax-sdks/releases/download/v0.3.0'
const starterDependencies = {
  '@syntax/sdk': `${release}/syntax-sdk-0.1.0.tgz`,
  '@syntax/ui': `${release}/syntax-ui-0.1.0.tgz`,
  '@syntax/vite-plugin': `${release}/syntax-vite-plugin-0.3.0.tgz`,
}

export interface CreateModOptions {
  directory: string
  id?: string
  name?: string
  kind?: 'course' | 'tool'
  /** Alternate package specs for local SDK development. */
  dependencies?: Partial<Record<keyof typeof starterDependencies, string>>
}

export async function createMod({
  directory, id, name, kind = 'course', dependencies,
}: CreateModOptions) {
  const root = resolve(directory)
  const slug = (root.split(/[\\/]/).pop() ?? '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
  const manifest = parseModManifest({
    manifestVersion: 3,
    id: id ?? `local.mod-${slug}`,
    name: name ?? slug.replace(/-/g, ' ').replace(/\b\w/g, letter => letter.toUpperCase()),
    version: '0.1.0',
    kind,
    syntaxApi: `^${SYNTAX_API_VERSION}`,
    entry: 'index.js',
  })
  const { entry: _generatedEntry, ...sourceManifest } = manifest
  const specs = { ...starterDependencies, ...dependencies }
  const title = JSON.stringify(manifest.name)
  const pkg = {
    name: manifest.id,
    version: manifest.version,
    private: true,
    type: 'module',
    scripts: { build: 'vite build', typecheck: 'tsc --noEmit' },
    dependencies: {
      '@syntax/sdk': specs['@syntax/sdk'],
      '@syntax/ui': specs['@syntax/ui'],
      react: '18.3.1',
      'react-dom': '18.3.1',
    },
    devDependencies: {
      '@syntax/vite-plugin': specs['@syntax/vite-plugin'],
      '@types/react': '18.3.24',
      'typescript': '5.9.2',
      vite: '7.3.8',
    },
  }

  await mkdir(root)
  await mkdir(join(root, 'src'))
  const files = {
    'package.json': JSON.stringify(pkg, null, 2) + '\n',
    [MOD_PROJECT_MANIFEST]: JSON.stringify(sourceManifest, null, 2) + '\n',
    'tsconfig.json': JSON.stringify({
      compilerOptions: {
        target: 'ES2022', module: 'ESNext', moduleResolution: 'Bundler',
        jsx: 'react-jsx', strict: true, skipLibCheck: true, types: ['vite/client'],
      },
      include: ['src', 'vite.config.ts'],
    }, null, 2) + '\n',
    'vite.config.ts': "import type { UserConfig } from 'vite'\nimport { syntaxMod } from '@syntax/vite-plugin'\n\nexport default { plugins: [syntaxMod()] } satisfies UserConfig\n",
    'src/index.tsx': `import { defineMod } from '@syntax/sdk'
import { Welcome } from './Welcome'
import './styles.css'

export default defineMod({
  activate(ctx) {
    ctx.registerScreen({ id: 'home', title: ${title}, kind: '${kind}', component: Welcome })
  },
})
`,
    'src/Welcome.tsx': `import { useState } from 'react'
import { Button, Card } from '@syntax/ui'

export function Welcome() {
  const [started, setStarted] = useState(false)
  return (
    <Card className="mod-welcome">
      <h1>{${title}}</h1>
      {started ? <p>You're ready to begin.</p> : <Button onClick={() => setStarted(true)}>Start</Button>}
    </Card>
  )
}
`,
    'src/styles.css': '.mod-welcome { max-width: 38rem; margin-inline: auto; }\n',
    '.gitignore': 'node_modules/\ndist/\n*.syntax\n',
  }
  await Promise.all(Object.entries(files).map(([path, contents]) => writeFile(join(root, path), contents)))
  return { root, manifest }
}
