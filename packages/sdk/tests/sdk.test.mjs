import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  ModManifestError,
  SYNTAX_API_VERSION,
  compareSemver,
  defineMod,
  parseModManifest,
  satisfiesApiRange,
} from '../dist/index.js'

test('parseModManifest accepts valid v3 course manifest with styles, assets, and requires', () => {
  const manifest = parseModManifest({
    manifestVersion: 3,
    id: 'syntax.mpm2d-analytic-geometry',
    name: 'Analytic Geometry (MPM2D)',
    version: '2.0.0',
    kind: 'course',
    syntaxApi: '^3.0.0',
    entry: 'entry.js',
    styles: ['styles.css'],
    icon: 'assets/icon.svg',
    previewImages: ['assets/preview-1.png', 'https://example.com/p2.png'],
    requires: ['syntax.helper-lib'],
    description: 'Interactive Grade 10 analytic geometry course.',
    author: 'Syntax Team',
  })
  assert.equal(manifest.id, 'syntax.mpm2d-analytic-geometry')
  assert.equal(manifest.kind, 'course')
  assert.deepEqual(manifest.styles, ['styles.css'])
  assert.deepEqual(manifest.requires, ['syntax.helper-lib'])
})

test('parseModManifest rejects path traversal, invalid IDs, and incompatible syntaxApi', () => {
  assert.throws(
    () => parseModManifest({ manifestVersion: 3, id: 'bad', name: 'X', version: '1.0.0', syntaxApi: '^3.0.0', entry: 'entry.js' }),
    err => err instanceof ModManifestError && err.code === 'MANIFEST_INVALID',
  )
  assert.throws(
    () => parseModManifest({ manifestVersion: 3, id: 'acme.course', name: 'X', version: '1.0.0', syntaxApi: '^3.0.0', entry: '../evil.js' }),
    err => err instanceof ModManifestError && err.code === 'MANIFEST_INVALID',
  )
  assert.throws(
    () => parseModManifest({ manifestVersion: 3, id: 'acme.course', name: 'X', version: '1.0.0', syntaxApi: '^4.0.0', entry: 'entry.js' }),
    err => err instanceof ModManifestError && err.code === 'API_INCOMPATIBLE',
  )
})

test('semver helpers and defineMod work cleanly', () => {
  assert.equal(SYNTAX_API_VERSION, '3.0.0')
  assert.ok(compareSemver('2.1.0', '2.0.9') > 0)
  assert.equal(satisfiesApiRange('3.2.0', '^3.0.0'), true)
  assert.equal(satisfiesApiRange('3.2.0', '^3.3.0'), false)
  const mod = defineMod({ activate: () => {} })
  assert.equal(typeof mod.activate, 'function')
})
