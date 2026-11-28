export const SYNTAX_API_VERSION = '3.0.0'

export type ModKind = 'course' | 'tool' | 'library'

export interface RecommendedModRef {
  id: string
  name: string
  description: string
  url?: string
}

export interface ModManifest {
  manifestVersion: 3
  id: string
  name: string
  version: string
  kind: ModKind
  syntaxApi: string
  entry: string
  description?: string
  author?: string
  styles?: string[]
  icon?: string
  previewImages?: string[]
  requires?: string[]
  recommendedMods?: RecommendedModRef[]
}

export class ModManifestError extends Error {
  readonly code: string

  constructor(code: string, message: string) {
    super(message)
    this.name = 'ModManifestError'
    this.code = code
  }
}

const MOD_ID_RE = /^[a-z][a-z0-9-]+(?:\.[a-z][a-z0-9-]+)+$/
const SEMVER_RE = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-[0-9A-Za-z.-]+)?$/
const API_RANGE_RE = /^\^?(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/
const RELATIVE_PATH_RE = /^(?!\/)(?!.*(?:^|\/)\.\.(?:\/|$))(?!.*\\)[a-zA-Z0-9._/-]+$/

export function parseSemver(version: string): [number, number, number] | null {
  const m = SEMVER_RE.exec(version)
  if (!m) return null
  return [Number(m[1]), Number(m[2]), Number(m[3])]
}

export function compareSemver(a: string, b: string): number {
  const pa = parseSemver(a)
  const pb = parseSemver(b)
  if (!pa || !pb) return a.localeCompare(b)
  for (let i = 0; i < 3; i++) {
    if (pa[i] !== pb[i]) return pa[i] - pb[i]
  }
  return 0
}

export function satisfiesApiRange(hostVersion: string, range: string): boolean {
  if (!API_RANGE_RE.test(range)) return false
  const caret = range.startsWith('^')
  const base = parseSemver(caret ? range.slice(1) : range)
  const host = parseSemver(hostVersion)
  if (!base || !host) return false
  if (!caret) {
    return host[0] === base[0] && host[1] === base[1] && host[2] === base[2]
  }
  if (host[0] !== base[0]) return false
  if (host[1] !== base[1]) return host[1] > base[1]
  return host[2] >= base[2]
}

function assertRelativePath(value: unknown, field: string, suffix?: string): string {
  if (typeof value !== 'string' || !value.trim() || value.length > 240 || !RELATIVE_PATH_RE.test(value)) {
    throw new ModManifestError('MANIFEST_INVALID', `${field} must be a clean package-relative path.`)
  }
  if (suffix && !value.endsWith(suffix)) {
    throw new ModManifestError('MANIFEST_INVALID', `${field} must end with ${suffix}.`)
  }
  return value
}

function assertOptionalString(value: unknown, field: string, maxLen: number): string | undefined {
  if (value === undefined) return undefined
  if (typeof value !== 'string' || !value.trim() || value.length > maxLen) {
    throw new ModManifestError('MANIFEST_INVALID', `${field} must be a non-empty string up to ${maxLen} characters.`)
  }
  return value.trim()
}

export function parseModManifest(
  input: unknown,
  hostApiVersion = SYNTAX_API_VERSION,
): ModManifest {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    throw new ModManifestError('MANIFEST_INVALID', 'Manifest must be a JSON object.')
  }
  const raw = input as Record<string, unknown>

  if (raw.manifestVersion !== 3) {
    throw new ModManifestError('MANIFEST_INVALID', 'manifestVersion must be 3.')
  }
  if (typeof raw.id !== 'string' || raw.id.length > 100 || !MOD_ID_RE.test(raw.id)) {
    throw new ModManifestError('MANIFEST_INVALID', 'id must be reverse-DNS lowercase (for example "acme.my-course").')
  }
  if (typeof raw.name !== 'string' || !raw.name.trim() || raw.name.trim().length > 80) {
    throw new ModManifestError('MANIFEST_INVALID', 'name must be 1 to 80 characters.')
  }
  if (typeof raw.version !== 'string' || !SEMVER_RE.test(raw.version)) {
    throw new ModManifestError('MANIFEST_INVALID', 'version must be valid semver (for example "1.0.0").')
  }
  const kind = raw.kind ?? 'tool'
  if (kind !== 'course' && kind !== 'tool' && kind !== 'library') {
    throw new ModManifestError('MANIFEST_INVALID', 'kind must be "course", "tool", or "library".')
  }
  if (typeof raw.syntaxApi !== 'string' || !API_RANGE_RE.test(raw.syntaxApi)) {
    throw new ModManifestError('MANIFEST_INVALID', 'syntaxApi must be a valid semver range (for example "^3.0.0").')
  }
  if (!satisfiesApiRange(hostApiVersion, raw.syntaxApi)) {
    throw new ModManifestError(
      'API_INCOMPATIBLE',
      `This mod requires Syntax API ${raw.syntaxApi}, but this host provides ${hostApiVersion}.`,
    )
  }

  const entry = assertRelativePath(raw.entry, 'entry', '.js')
  const description = assertOptionalString(raw.description, 'description', 280)
  const author = assertOptionalString(raw.author, 'author', 100)
  const icon = raw.icon === undefined ? undefined : assertRelativePath(raw.icon, 'icon')

  let styles: string[] | undefined
  if (raw.styles !== undefined) {
    if (!Array.isArray(raw.styles)) {
      throw new ModManifestError('MANIFEST_INVALID', 'styles must be an array of CSS paths.')
    }
    styles = raw.styles.map((item, idx) => assertRelativePath(item, `styles[${idx}]`, '.css'))
  }

  let previewImages: string[] | undefined
  if (raw.previewImages !== undefined) {
    if (!Array.isArray(raw.previewImages) || raw.previewImages.length > 8) {
      throw new ModManifestError('MANIFEST_INVALID', 'previewImages must be an array of up to 8 paths or URLs.')
    }
    previewImages = raw.previewImages.map((item, idx) => {
      if (typeof item !== 'string' || !item.trim()) {
        throw new ModManifestError('MANIFEST_INVALID', `previewImages[${idx}] must be a non-empty string.`)
      }
      if (item.startsWith('https://') || item.startsWith('http://')) return item
      return assertRelativePath(item, `previewImages[${idx}]`)
    })
  }

  let requires: string[] | undefined
  if (raw.requires !== undefined) {
    if (!Array.isArray(raw.requires)) {
      throw new ModManifestError('MANIFEST_INVALID', 'requires must be an array of mod IDs.')
    }
    requires = raw.requires.map((item, idx) => {
      if (typeof item !== 'string' || !MOD_ID_RE.test(item)) {
        throw new ModManifestError('MANIFEST_INVALID', `requires[${idx}] must be a valid mod ID.`)
      }
      return item
    })
  }

  let recommendedMods: RecommendedModRef[] | undefined
  if (raw.recommendedMods !== undefined) {
    if (!Array.isArray(raw.recommendedMods)) {
      throw new ModManifestError('MANIFEST_INVALID', 'recommendedMods must be an array.')
    }
    recommendedMods = raw.recommendedMods.map((item, idx) => {
      if (!item || typeof item !== 'object') {
        throw new ModManifestError('MANIFEST_INVALID', `recommendedMods[${idx}] must be an object.`)
      }
      const rec = item as Record<string, unknown>
      if (typeof rec.id !== 'string' || !MOD_ID_RE.test(rec.id)) {
        throw new ModManifestError('MANIFEST_INVALID', `recommendedMods[${idx}].id must be a valid mod ID.`)
      }
      const name = assertOptionalString(rec.name, `recommendedMods[${idx}].name`, 80)
      const desc = assertOptionalString(rec.description, `recommendedMods[${idx}].description`, 240)
      const url = assertOptionalString(rec.url, `recommendedMods[${idx}].url`, 400)
      if (!name || !desc) {
        throw new ModManifestError('MANIFEST_INVALID', `recommendedMods[${idx}] requires name and description.`)
      }
      return { id: rec.id, name, description: desc, ...(url ? { url } : {}) }
    })
  }

  return {
    manifestVersion: 3,
    id: raw.id,
    name: raw.name.trim(),
    version: raw.version,
    kind,
    syntaxApi: raw.syntaxApi,
    entry,
    ...(description ? { description } : {}),
    ...(author ? { author } : {}),
    ...(styles ? { styles } : {}),
    ...(icon ? { icon } : {}),
    ...(previewImages ? { previewImages } : {}),
    ...(requires ? { requires } : {}),
    ...(recommendedMods ? { recommendedMods } : {}),
  }
}
