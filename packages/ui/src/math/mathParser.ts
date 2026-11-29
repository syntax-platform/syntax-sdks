export type ParsedNumber =
  | { kind: 'undefined' }
  | { kind: 'value'; value: number; hasRadical: boolean; raw: string }

export type ParsedPoint = { x: number; y: number }

/** Canonical line: a*x + b*y + c = 0 */
export type ParsedLine = {
  a: number
  b: number
  c: number
  isSlopeIntercept: boolean
  isVertical: boolean
  slope: number | null
  intercept: number | null
}

/**
 * General circle equation: (x - h)^2 + (y - k)^2 = r^2.
 * Includes `rSquared` as an alias for `r2` for backwards compatibility.
 */
export type ParsedCircle = {
  h: number
  k: number
  r2: number
  r: number
  rSquared: number
}

export type MathHintContext = 'generic' | 'slope' | 'length'

export type ParseNumberOptions = {
  /**
   * Strip leading variable assignments like `m = 3/2` or `d = sqrt(50)`.
   * Pass `true` (default) for common math variables, `false` to disable,
   * a custom RegExp matching the leading prefix, or a list of variable names.
   */
  stripVariablePrefix?: boolean | RegExp | readonly string[]
  /**
   * Strip trailing measurement units like `12 units`, `46.4 km`.
   * Pass `true` (default) for common units, `false` to disable,
   * a custom RegExp matching the trailing unit, or a list of unit strings.
   */
  stripUnits?: boolean | RegExp | readonly string[]
}

export type StepAnswerSpec =
  | {
      kind: 'number'
      expected: number | 'undefined'
      exactRequired?: boolean
      tolerance?: number
      display: string
      hintContext?: MathHintContext
      parseOptions?: ParseNumberOptions
      commonMistakes?: readonly { value: number | 'undefined'; message: string }[]
    }
  | {
      kind: 'point'
      expected: readonly [number, number]
      tolerance?: number
      display: string
      parseOptions?: ParseNumberOptions
      commonMistakes?: readonly { value: readonly [number, number]; message: string }[]
    }
  | {
      kind: 'line'
      /** Canonical line: a*x + b*y + c = 0 */
      expected: { a: number; b: number; c: number }
      requireSlopeIntercept?: boolean
      display: string
    }
  | {
      kind: 'circle'
      expectedRadius: number
      /** Circle center `[h, k]`. Defaults to `[0, 0]` (origin-centered). */
      expectedCenter?: readonly [number, number]
      display: string
    }
  | {
      kind: 'choice'
      options: readonly { id: string; label: string; hint?: string }[]
      expectedId: string
      display: string
    }

export type GradeResult = {
  correct: boolean
  feedback?: string
  /** True when the input failed syntax parsing (do not burn a Check attempt) */
  isFormatError?: boolean
}

export type GradeOptions = {
  hintContext?: MathHintContext
  parseOptions?: ParseNumberOptions
}

export type GhostGeometry =
  | { kind: 'point'; x: number; y: number }
  | { kind: 'line'; a: number; b: number; c: number }
  | { kind: 'circle'; cx: number; cy: number; r: number }
  | null

const EPS = 1e-4

const DEFAULT_VAR_PREFIX_RE =
  /^(?:m(?:_[a-z0-9⊥]+|⊥)?|d(?:_[a-z0-9]+)?|r|b|k|a|c|h|x|y|slope|length|radius|distance|area)\s*=\s*/i

const DEFAULT_UNITS_RE =
  /(?<=[0-9)])\s*(?:sq\.?\s*units?|square\s+units?|units?\^2|u\^2|km\^2|m\^2|cm\^2|mm\^2|units?|km|cm|mm|mi|ft|in|m|u)\.?$/i

function cleanZero(n: number): number {
  return Math.abs(n) < 1e-12 ? 0 : n
}

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

function fmtFeedbackNum(n: number): string {
  if (!Number.isFinite(n)) return String(n)
  const rounded = Math.round(n * 1000) / 1000
  if (Math.abs(rounded - Math.round(rounded)) < 1e-6) {
    return String(Math.round(rounded))
  }
  return String(rounded)
}

/**
 * Normalizes typographic math symbols (Unicode minus, multiplication/division
 * signs, superscript powers) into ASCII math notation.
 */
export function normalizeMathSymbols(input: string): string {
  return input
    .trim()
    .replace(/[\u2212\u2013\u2014]/g, '-')
    .replace(/[×·⋅]/g, '*')
    .replace(/÷/g, '/')
    .replace(/²/g, '^2')
    .replace(/³/g, '^3')
    .replace(/⁴/g, '^4')
    .replace(/⁵/g, '^5')
    .replace(/⁶/g, '^6')
    .replace(/⁷/g, '^7')
    .replace(/⁸/g, '^8')
    .replace(/⁹/g, '^9')
    .replace(/\s+/g, ' ')
}

function collapseDoubleSigns(expr: string): string {
  let out = expr
  while (/[+-]{2}/.test(out)) {
    out = out.replace(/--/g, '+').replace(/\+\+/g, '+').replace(/\+-|-\+/g, '-')
  }
  return out
}

function isIdentChar(ch: string | undefined): boolean {
  if (!ch) return false
  return (
    (ch >= 'a' && ch <= 'z') ||
    (ch >= 'A' && ch <= 'Z') ||
    (ch >= '0' && ch <= '9') ||
    ch === '_'
  )
}

function isIdentStart(ch: string | undefined): boolean {
  if (!ch) return false
  return (ch >= 'a' && ch <= 'z') || (ch >= 'A' && ch <= 'Z') || ch === '_'
}

/**
 * Prepares a math expression string for the recursive-descent evaluator:
 * normalizes unicode symbols, square roots, implicit multiplication, and double signs.
 */
function prepareExprForEval(raw: string, varNames: readonly string[]): string | null {
  const s = normalizeMathSymbols(raw)
  if (!s) return null

  // Reject mixed numbers like "1 1/2" rather than gluing digits into "11/2"
  if (/\d\s+\d/.test(s)) return null

  let expr = s
    .replace(/π/g, 'pi')
    .replace(/√\s*\(/g, 'sqrt(')
    .replace(/√\s*([0-9]+(?:\.[0-9]+)?)/g, 'sqrt($1)')
    .replace(/sqrt\s+([0-9]+(?:\.[0-9]+)?)/gi, 'sqrt($1)')
    .replace(/sqrt\(/gi, 'sqrt(')
    .replace(/abs\(/gi, 'abs(')

  // Insert implicit multiplication before stripping whitespace
  // 1. number or ')' before function calls or '('
  expr = expr
    .replace(/(\d|\))\s*(sqrt\(|abs\()/g, '$1*$2')
    .replace(/(\d)\s*\(/g, '$1*(')
    .replace(/\)\s*(\d)/g, ')*$1')
    .replace(/\)\s*\(/g, ')*(')

  // 2. Implicit multiplication involving pi and declared variables
  const sortedNames = [...new Set([...varNames, 'pi'])].sort((a, b) => b.length - a.length)
  if (sortedNames.length > 0) {
    const namesAlt = sortedNames.map(escapeRegExp).join('|')
    // e.g. 2x, )x, 2pi -> 2*x, )*x, 2*pi (only when not inside a longer identifier)
    expr = expr.replace(
      new RegExp(`(\\d|\\))\\s*(${namesAlt})(?![A-Za-z0-9_])`, 'g'),
      '$1*$2',
    )
    // e.g. x(, x2, x sqrt( -> x*(, x*2, x*sqrt(
    expr = expr.replace(
      new RegExp(`(?<![A-Za-z0-9_])(${namesAlt})\\s*(\\(|\\d|sqrt\\(|abs\\()`, 'g'),
      '$1*$2',
    )
    // Single-letter variable adjacency like "xy" -> "x*y" when both single-letter vars exist
    const singleVars = varNames.filter(v => v.length === 1)
    if (singleVars.length >= 2) {
      const cls = singleVars.map(escapeRegExp).join('')
      const pairRe = new RegExp(`(?<![A-Za-z0-9_])([${cls}])([${cls}])(?![A-Za-z0-9_])`, 'g')
      let prev = ''
      while (prev !== expr) {
        prev = expr
        expr = expr.replace(pairRe, '$1*$2')
      }
    }
  }

  expr = collapseDoubleSigns(expr.replace(/\s+/g, ''))
  return expr
}

/**
 * Zero-eval recursive-descent mathematical expression evaluator.
 * Supports `+`, `-`, `*`, `/`, unary `+`/`-`, right-associative `^`
 * (with `-3^2 === -9`), parentheses, `sqrt(...)` / `√`, `abs(...)`, `pi`/`π`,
 * implicit multiplication, and optional named variables.
 */
export function evaluateMathExpression(
  expr: string,
  vars?: Readonly<Record<string, number>>,
): number | null {
  const varNames = vars ? Object.keys(vars) : []
  const prepared = prepareExprForEval(expr, varNames)
  if (!prepared) return null

  let i = 0
  const n = prepared.length

  const parsePrimary = (): number => {
    if (prepared.startsWith('sqrt(', i)) {
      i += 5
      const v = parseAddSub()
      if (prepared[i] !== ')') return NaN
      i += 1
      return v < 0 ? NaN : Math.sqrt(v)
    }
    if (prepared.startsWith('abs(', i)) {
      i += 4
      const v = parseAddSub()
      if (prepared[i] !== ')') return NaN
      i += 1
      return Math.abs(v)
    }
    if (prepared[i] === '(') {
      i += 1
      const v = parseAddSub()
      if (prepared[i] !== ')') return NaN
      i += 1
      return v
    }
    if (isIdentStart(prepared[i])) {
      const start = i
      while (i < n && isIdentChar(prepared[i])) i++
      const ident = prepared.slice(start, i)
      if (vars && Object.prototype.hasOwnProperty.call(vars, ident)) {
        return vars[ident]!
      }
      if (ident === 'pi' || ident === 'PI') return Math.PI
      return NaN
    }
    const start = i
    let dotCount = 0
    while (i < n && ((prepared[i]! >= '0' && prepared[i]! <= '9') || prepared[i] === '.')) {
      if (prepared[i] === '.') dotCount++
      i++
    }
    if (i === start || dotCount > 1) return NaN
    const slice = prepared.slice(start, i)
    if (slice === '.') return NaN
    return Number(slice)
  }

  const parsePower = (): number => {
    const base = parsePrimary()
    if (prepared[i] === '^') {
      i += 1
      return Math.pow(base, parseUnary())
    }
    return base
  }

  const parseUnary = (): number => {
    if (prepared[i] === '+') {
      i += 1
      return parseUnary()
    }
    if (prepared[i] === '-') {
      i += 1
      return -parseUnary()
    }
    return parsePower()
  }

  const parseMulDiv = (): number => {
    let v = parseUnary()
    while (prepared[i] === '*' || prepared[i] === '/') {
      const op = prepared[i++]
      const rhs = parseUnary()
      v = op === '*' ? v * rhs : v / rhs
    }
    return v
  }

  const parseAddSub = (): number => {
    let v = parseMulDiv()
    while (prepared[i] === '+' || prepared[i] === '-') {
      const op = prepared[i++]
      const rhs = parseMulDiv()
      v = op === '+' ? v + rhs : v - rhs
    }
    return v
  }

  const out = parseAddSub()
  return i === n && Number.isFinite(out) ? cleanZero(out) : null
}

function stripLeadingVariable(
  s: string,
  opt: ParseNumberOptions['stripVariablePrefix'],
): string {
  if (opt === false) return s
  if (opt instanceof RegExp) return s.replace(opt, '').trim()
  if (Array.isArray(opt)) {
    if (opt.length === 0) return s
    const alt = [...opt]
      .sort((a, b) => b.length - a.length)
      .map(escapeRegExp)
      .join('|')
    return s.replace(new RegExp(`^(?:${alt})\\s*=\\s*`, 'i'), '').trim()
  }
  return s.replace(DEFAULT_VAR_PREFIX_RE, '').trim()
}

function stripTrailingUnits(s: string, opt: ParseNumberOptions['stripUnits']): string {
  if (opt === false) return s
  if (opt instanceof RegExp) return s.replace(opt, '').trim()
  if (Array.isArray(opt)) {
    if (opt.length === 0) return s
    const alt = [...opt]
      .sort((a, b) => b.length - a.length)
      .map(escapeRegExp)
      .join('|')
    return s.replace(new RegExp(`(?<=[0-9)])\\s*(?:${alt})\\.?$`, 'i'), '').trim()
  }
  return s.replace(DEFAULT_UNITS_RE, '').trim()
}

/**
 * Evaluates a numeric expression with integers, decimals, fractions,
 * `+`, `-`, `*`, `/`, `^`, parentheses, and `sqrt(...)` / `√...`.
 */
export function parseNumberExpr(
  input: string,
  options?: ParseNumberOptions,
): ParsedNumber | null {
  let s = normalizeMathSymbols(input).toLowerCase()
  if (!s) return null

  s = stripLeadingVariable(s, options?.stripVariablePrefix)
  if (!s) return null

  if (
    s === 'undefined' ||
    s === 'undef' ||
    s === 'und' ||
    s === 'no slope' ||
    s === 'none' ||
    s === 'dne'
  ) {
    return { kind: 'undefined' }
  }

  s = stripTrailingUnits(s, options?.stripUnits)
  if (!s) return null

  const hasRadical = s.includes('sqrt') || s.includes('√')

  // Reject mixed numbers like "1 1/2"
  if (/\d\s+\d/.test(s)) return null

  // Disallow arbitrary variables in plain numeric parsing (only digits, ops, sqrt, abs, pi)
  const stripped = s
    .replace(/sqrt|abs|pi|π|√/g, '')
    .replace(/\s+/g, '')
  if (!/^[0-9.+\-*/()^]+$/.test(stripped)) return null

  const val = evaluateMathExpression(s)
  if (val === null) return null
  return { kind: 'value', value: val, hasRadical, raw: s }
}

export function parsePointExpr(
  input: string,
  options?: ParseNumberOptions,
): ParsedPoint | null {
  let s = normalizeMathSymbols(input)
  if (!s) return null
  // Allow optional point labels like M(2, -1) or P = (1/2, -3/2)
  s = s.replace(/^[a-zA-Z][a-zA-Z0-9_']*\s*=?\s*(?=\()/, '').trim()
  if (s.startsWith('(') && s.endsWith(')')) {
    let wrapDepth = 0
    let wrapsAll = true
    for (let i = 0; i < s.length - 1; i++) {
      if (s[i] === '(') wrapDepth++
      else if (s[i] === ')') wrapDepth--
      if (wrapDepth === 0) {
        wrapsAll = false
        break
      }
    }
    if (wrapsAll) s = s.slice(1, -1).trim()
  }

  // Split on top-level comma
  let depth = 0
  let commaIdx = -1
  for (let i = 0; i < s.length; i++) {
    if (s[i] === '(') depth++
    else if (s[i] === ')') depth--
    else if (s[i] === ',' && depth === 0) {
      if (commaIdx !== -1) return null
      commaIdx = i
    }
  }
  if (commaIdx === -1) return null

  const left = parseNumberExpr(s.slice(0, commaIdx), options)
  const right = parseNumberExpr(s.slice(commaIdx + 1), options)
  if (!left || !right || left.kind !== 'value' || right.kind !== 'value') return null
  return { x: left.value, y: right.value }
}

/**
 * Evaluates a linear expression in x and y to extract a*x + b*y + c.
 */
function parseLinearSide(side: string): { a: number; b: number; c: number } | null {
  const expr = normalizeMathSymbols(side).toLowerCase()
  if (!expr) return null

  // Reject exponents or radicals in linear equations
  if (expr.includes('^') || expr.includes('sqrt') || expr.includes('√')) return null
  if (/[^0-9xy.+\-*/()\s]/.test(expr)) return null

  const evalAt = (x: number, y: number): number | null =>
    evaluateMathExpression(expr, { x, y })

  const f00 = evalAt(0, 0)
  const f10 = evalAt(1, 0)
  const f01 = evalAt(0, 1)
  const f23 = evalAt(2, 3)
  if (f00 === null || f10 === null || f01 === null || f23 === null) return null

  const c = f00
  const a = f10 - f00
  const b = f01 - f00

  // Verify linearity at (2, 3)
  if (Math.abs(a * 2 + b * 3 + c - f23) > 1e-6) return null
  return { a, b, c }
}

export function parseLineExpr(input: string): ParsedLine | null {
  const s = normalizeMathSymbols(input).replace(/\bf\s*\(\s*x\s*\)/gi, 'y')
  const parts = s.split('=')
  if (parts.length !== 2) return null
  const lhs = parseLinearSide(parts[0]!)
  const rhs = parseLinearSide(parts[1]!)
  if (!lhs || !rhs) return null

  // Move everything to lhs - rhs = 0
  const a = cleanZero(lhs.a - rhs.a)
  const b = cleanZero(lhs.b - rhs.b)
  const c = cleanZero(lhs.c - rhs.c)
  if (Math.abs(a) < EPS && Math.abs(b) < EPS) return null

  const lhsTrim = parts[0]!.trim().toLowerCase()
  const rhsTrim = parts[1]!.trim().toLowerCase()
  const isVertical = Math.abs(b) < EPS
  const isSlopeIntercept =
    !isVertical &&
    ((lhsTrim === 'y' && Math.abs(rhs.b) < EPS) ||
      (rhsTrim === 'y' && Math.abs(lhs.b) < EPS))
  const slope = isVertical ? null : cleanZero(-a / b)
  const intercept = isVertical ? null : cleanZero(-c / b)

  return { a, b, c, isSlopeIntercept, isVertical, slope, intercept }
}

/**
 * Parses both origin-centered (`x^2 + y^2 = r^2`) and general off-origin
 * (`(x - h)^2 + (y - k)^2 = r^2` or expanded `x^2 + y^2 + Dx + Ey + F = 0`)
 * circle equations.
 */
export function parseCircleExpr(input: string): ParsedCircle | null {
  const s = normalizeMathSymbols(input).toLowerCase()
  const parts = s.split('=')
  if (parts.length !== 2) return null
  const lhs = parts[0]!.trim()
  const rhs = parts[1]!.trim()
  if (!lhs || !rhs) return null

  const validateSide = (rawSide: string): boolean => {
    const stripped = rawSide
      .replace(/sqrt|abs|pi|π|√/g, '')
      .replace(/\s+/g, '')
    return stripped.length > 0 && /^[0-9xy.+\-*/()^]+$/.test(stripped)
  }
  if (!validateSide(lhs) || !validateSide(rhs)) return null

  const evalDiff = (x: number, y: number): number | null => {
    const l = evaluateMathExpression(lhs, { x, y })
    const r = evaluateMathExpression(rhs, { x, y })
    if (l === null || r === null) return null
    const v = l - r
    return Number.isFinite(v) ? v : null
  }

  const f00 = evalDiff(0, 0)
  const f10 = evalDiff(1, 0)
  const fm10 = evalDiff(-1, 0)
  const f01 = evalDiff(0, 1)
  const f0m1 = evalDiff(0, -1)
  const f11 = evalDiff(1, 1)
  const f23 = evalDiff(2, 3)
  const fm24 = evalDiff(-2, 4)

  if (
    f00 === null ||
    f10 === null ||
    fm10 === null ||
    f01 === null ||
    f0m1 === null ||
    f11 === null ||
    f23 === null ||
    fm24 === null
  ) {
    return null
  }

  // Extract coefficients of A*x^2 + A*y^2 + B*x*y + D*x + E*y + F = 0
  const ax = (f10 + fm10 - 2 * f00) / 2
  const ay = (f01 + f0m1 - 2 * f00) / 2
  const dx = (f10 - fm10) / 2
  const dy = (f01 - f0m1) / 2
  const fConst = f00
  const bxy = f11 - (ax + ay + dx + dy + fConst)

  const scale = Math.max(1, Math.abs(ax))
  if (
    Math.abs(ax) < EPS ||
    Math.abs(ax - ay) > 1e-5 * scale ||
    Math.abs(bxy) > 1e-5 * scale
  ) {
    return null
  }

  // Verify pure circle polynomial at two independent off-axis points
  const pred23 = ax * (4 + 9) + dx * 2 + dy * 3 + fConst
  const predM24 = ax * (4 + 16) + dx * -2 + dy * 4 + fConst
  if (
    Math.abs(pred23 - f23) > 1e-4 * Math.max(1, Math.abs(f23), scale * 13) ||
    Math.abs(predM24 - fm24) > 1e-4 * Math.max(1, Math.abs(fm24), scale * 20)
  ) {
    return null
  }

  const h = cleanZero(-dx / (2 * ax))
  const k = cleanZero(-dy / (2 * ax))
  const r2 = cleanZero(h * h + k * k - fConst / ax)
  if (!Number.isFinite(r2) || r2 <= EPS) return null

  const r = Math.sqrt(r2)
  return { h, k, r2, r, rSquared: r2 }
}

function linesEqual(
  p: { a: number; b: number; c: number },
  q: { a: number; b: number; c: number },
): boolean {
  const np = Math.hypot(p.a, p.b)
  const nq = Math.hypot(q.a, q.b)
  if (np < EPS || nq < EPS) return false
  const sp = p.a > EPS || (Math.abs(p.a) <= EPS && p.b > 0) ? 1 : -1
  const sq = q.a > EPS || (Math.abs(q.a) <= EPS && q.b > 0) ? 1 : -1
  const pa = (p.a / np) * sp
  const pb = (p.b / np) * sp
  const pc = (p.c / np) * sp
  const qa = (q.a / nq) * sq
  const qb = (q.b / nq) * sq
  const qc = (q.c / nq) * sq
  return (
    Math.abs(pa - qa) < 1e-3 &&
    Math.abs(pb - qb) < 1e-3 &&
    Math.abs(pc - qc) < 1e-2
  )
}

export function gradeAnswer(
  raw: string,
  spec: StepAnswerSpec,
  options?: GradeOptions,
): GradeResult {
  if (spec.kind === 'choice') {
    if (raw === spec.expectedId) return { correct: true }
    const picked = spec.options.find(o => o.id === raw)
    return {
      correct: false,
      feedback:
        picked?.hint ??
        'Look closely at what the diagram and numbers tell us, and try again.',
    }
  }

  if (spec.kind === 'number') {
    const hintContext: MathHintContext =
      spec.hintContext ?? options?.hintContext ?? 'generic'
    const parseOptions = spec.parseOptions ?? options?.parseOptions
    const parsed = parseNumberExpr(raw, parseOptions)
    if (!parsed) {
      return {
        correct: false,
        isFormatError: true,
        feedback:
          'Type a number, fraction (like -3/2), square root (like sqrt(73)), or "undefined".',
      }
    }
    if (spec.expected === 'undefined') {
      if (parsed.kind === 'undefined') return { correct: true }
      if (parsed.kind === 'value' && Math.abs(parsed.value) < EPS) {
        return {
          correct: false,
          feedback:
            hintContext === 'slope'
              ? 'A slope of 0 is a horizontal line. A vertical line has Δx = 0, so we cannot divide by zero, so its slope is undefined.'
              : '0 is a finite value, not undefined. Check whether you are dividing by zero.',
        }
      }
      return {
        correct: false,
        feedback:
          hintContext === 'slope'
            ? 'Check Δx = x₂ − x₁. What happens when you divide by 0?'
            : 'Check whether the denominator equals 0 — dividing by zero is undefined.',
      }
    }
    if (parsed.kind === 'undefined') {
      const undefMistake = spec.commonMistakes?.find(m => m.value === 'undefined')
      if (undefMistake) {
        return { correct: false, feedback: undefMistake.message }
      }
      return {
        correct: false,
        feedback: 'This answer is a finite number, not undefined. Check your calculation.',
      }
    }

    const tol = spec.tolerance ?? 1e-3
    if (Math.abs(parsed.value - spec.expected) <= tol) {
      if (spec.exactRequired && !Number.isInteger(spec.expected) && !parsed.hasRadical) {
        const isSimpleDec =
          Math.abs(spec.expected * 1000 - Math.round(spec.expected * 1000)) < 1e-6
        const isExactFrac =
          raw.includes('/') && Math.abs(parsed.value - spec.expected) < 1e-9
        if (!isSimpleDec && !isExactFrac) {
          return {
            correct: false,
            isFormatError: true,
            feedback:
              hintContext === 'length'
                ? 'Right value! Because the question asks for the exact length, leave it as a square root using sqrt(...) instead of rounding.'
                : 'Right value! Leave it in exact form using sqrt(...) instead of rounding.',
          }
        }
      }
      return { correct: true }
    }

    // Check explicit common mistakes
    if (spec.commonMistakes) {
      for (const m of spec.commonMistakes) {
        if (m.value !== 'undefined' && Math.abs(parsed.value - m.value) <= 1e-2) {
          return { correct: false, feedback: m.message }
        }
      }
    }

    // Generic sign flip check
    if (Math.abs(parsed.value + spec.expected) <= tol && Math.abs(spec.expected) > EPS) {
      return {
        correct: false,
        feedback:
          'The size is right, but the sign is flipped. Double-check your negative signs.',
      }
    }

    // Reciprocal check
    if (
      Math.abs(spec.expected) > EPS &&
      Math.abs(Math.abs(spec.expected) - 1) > 1e-2 &&
      Math.abs(parsed.value - 1 / spec.expected) <= 1e-2
    ) {
      return {
        correct: false,
        feedback:
          hintContext === 'slope'
            ? 'Your fraction is upside down. Remember slope is rise over run: (y₂ − y₁) / (x₂ − x₁).'
            : 'Your fraction is upside down (you entered the reciprocal). Check the numerator and denominator.',
      }
    }

    // Forgot square root check
    const isLikelyRadical =
      hintContext === 'length' ||
      Boolean(spec.exactRequired) ||
      spec.display.includes('√') ||
      spec.display.toLowerCase().includes('sqrt')
    if (
      isLikelyRadical &&
      spec.expected > 1 &&
      Math.abs(parsed.value - spec.expected * spec.expected) <= 1e-2
    ) {
      return {
        correct: false,
        feedback:
          hintContext === 'length'
            ? `That's d² (before taking the square root). Take the square root: type sqrt(${Math.round(parsed.value)}).`
            : `That's the squared value (before taking the square root). Try sqrt(${Math.round(parsed.value)}).`,
      }
    }

    return {
      correct: false,
      feedback: 'Not quite. Double-check your signs and arithmetic, then try again.',
    }
  }

  if (spec.kind === 'point') {
    const parseOptions = spec.parseOptions ?? options?.parseOptions
    const parsed = parsePointExpr(raw, parseOptions)
    if (!parsed) {
      return {
        correct: false,
        isFormatError: true,
        feedback:
          'Enter coordinates as two numbers separated by a comma, like (-5, -1) or (1/2, 3/2).',
      }
    }
    const tol = spec.tolerance ?? 1e-2
    const [ex, ey] = spec.expected
    if (Math.abs(parsed.x - ex) <= tol && Math.abs(parsed.y - ey) <= tol) {
      return { correct: true }
    }
    if (spec.commonMistakes) {
      for (const m of spec.commonMistakes) {
        if (
          Math.abs(parsed.x - m.value[0]) <= tol &&
          Math.abs(parsed.y - m.value[1]) <= tol
        ) {
          return { correct: false, feedback: m.message }
        }
      }
    }
    if (
      Math.abs(parsed.x - ey) <= tol &&
      Math.abs(parsed.y - ex) <= tol &&
      Math.abs(ex - ey) > tol
    ) {
      return {
        correct: false,
        feedback:
          'Your x and y values are swapped. Remember a point is always written (x, y).',
      }
    }
    if (Math.abs(parsed.x - ex) <= tol) {
      return {
        correct: false,
        feedback: `Your x-coordinate (${fmtFeedbackNum(parsed.x)}) is right. Double-check your y-coordinate.`,
      }
    }
    if (Math.abs(parsed.y - ey) <= tol) {
      return {
        correct: false,
        feedback: `Your y-coordinate (${fmtFeedbackNum(parsed.y)}) is right. Double-check your x-coordinate.`,
      }
    }
    return {
      correct: false,
      feedback: 'Not quite. Check both coordinates (watch negative signs carefully).',
    }
  }

  if (spec.kind === 'line') {
    const parsed = parseLineExpr(raw)
    if (!parsed) {
      return {
        correct: false,
        isFormatError: true,
        feedback:
          'Write a full equation with an equals sign, like y = -1/2x + 3 or x = 2.',
      }
    }
    if (linesEqual(parsed, spec.expected)) {
      if (
        spec.requireSlopeIntercept &&
        !parsed.isSlopeIntercept &&
        Math.abs(spec.expected.b) > EPS
      ) {
        return {
          correct: false,
          isFormatError: true,
          feedback:
            'That is the exact same line! Now isolate y so it is written in slope y-intercept form (y = mx + b).',
        }
      }
      return { correct: true }
    }

    const expVertical = Math.abs(spec.expected.b) < EPS
    if (!expVertical && !parsed.isVertical) {
      const expM = -spec.expected.a / spec.expected.b
      const expB = -spec.expected.c / spec.expected.b
      if (parsed.slope !== null && Math.abs(parsed.slope - expM) < 1e-2) {
        return {
          correct: false,
          feedback:
            'Your slope is right, but the y-intercept b is off. Plug the known point into y = mx + b and solve for b.',
        }
      }
      if (
        parsed.slope !== null &&
        Math.abs(parsed.slope + expM) < 1e-2 &&
        Math.abs(expM) > EPS
      ) {
        return {
          correct: false,
          feedback:
            'Check the sign on your slope; it looks flipped (did you forget to negate?).',
        }
      }
      if (
        parsed.slope !== null &&
        Math.abs(expM) > EPS &&
        Math.abs(parsed.slope + 1 / expM) < 1e-2
      ) {
        return {
          correct: false,
          feedback:
            'Your slope is perpendicular to the target line. Did you forget to flip and negate (or flip when you did not need to)?',
        }
      }
      if (
        parsed.slope !== null &&
        Math.abs(expM) > EPS &&
        Math.abs(parsed.slope - 1 / expM) < 1e-2 &&
        Math.abs(expM - 1) > 1e-2 &&
        Math.abs(expM + 1) > 1e-2
      ) {
        return {
          correct: false,
          feedback:
            'Your slope fraction looks upside down (check rise over run, or flip and switch the sign for 90°).',
        }
      }
      if (parsed.intercept !== null && Math.abs(parsed.intercept - expB) < 1e-2) {
        return {
          correct: false,
          feedback: 'Your y-intercept matches, so double-check the slope.',
        }
      }
    }
    if (expVertical && !parsed.isVertical) {
      return {
        correct: false,
        feedback:
          'Look at the two points on this line: they have the same x-value, so this is a vertical line of the form x = number.',
      }
    }

    return {
      correct: false,
      feedback:
        'That line does not match yet. Check the slope first, then check which point the line passes through.',
    }
  }

  if (spec.kind === 'circle') {
    const [eh, ek] = spec.expectedCenter ?? [0, 0]
    const isOrigin = Math.abs(eh) < EPS && Math.abs(ek) < EPS
    const parsed = parseCircleExpr(raw)
    if (!parsed) {
      return {
        correct: false,
        isFormatError: true,
        feedback: isOrigin
          ? 'Write the circle equation in the form x^2 + y^2 = r^2 (for example, x^2 + y^2 = 25).'
          : 'Write the circle equation in the form (x - h)^2 + (y - k)^2 = r^2.',
      }
    }
    const targetR2 = spec.expectedRadius * spec.expectedRadius
    const centerOk =
      Math.abs(parsed.h - eh) < 1e-3 && Math.abs(parsed.k - ek) < 1e-3
    const radiusOk = Math.abs(parsed.r2 - targetR2) < 1e-3

    if (centerOk && radiusOk) {
      return { correct: true }
    }
    if (centerOk && Math.abs(parsed.r2 - spec.expectedRadius) < 1e-3) {
      const rSqHint =
        Math.abs(spec.expectedRadius - Math.round(spec.expectedRadius)) < 1e-6
          ? `${Math.round(spec.expectedRadius)}²`
          : Math.abs(targetR2 - Math.round(targetR2)) < 1e-4
            ? `(√${Math.round(targetR2)})²`
            : `${fmtFeedbackNum(spec.expectedRadius)}²`
      return {
        correct: false,
        feedback: isOrigin
          ? `Almost! Remember the formula is x² + y² = r², so you need to square the radius: ${rSqHint}.`
          : `Almost! Your center is right, but remember to square the radius: ${rSqHint}.`,
      }
    }
    if (
      !isOrigin &&
      radiusOk &&
      Math.abs(parsed.h + eh) < 1e-3 &&
      Math.abs(parsed.k + ek) < 1e-3
    ) {
      return {
        correct: false,
        feedback:
          'Your radius is right, but the signs in the center are flipped. Remember the formula is (x − h)² + (y − k)² = r².',
      }
    }
    if (!centerOk && radiusOk) {
      return {
        correct: false,
        feedback:
          'Your radius is right, but the center (h, k) is off. Check the values inside (x − h)² + (y − k)².',
      }
    }
    return {
      correct: false,
      feedback: isOrigin
        ? 'Remember a circle centred at (0, 0) has equation x² + y² = r². Check your r² value.'
        : 'Remember a circle centred at (h, k) has equation (x − h)² + (y − k)² = r². Check your center and r².',
    }
  }

  return { correct: false, feedback: 'Check your entry and try again.' }
}

/**
 * Formats typed math nicely for live preview inside the math input.
 */
export function formatMathPreview(raw: string): string {
  const trimmed = raw.trim()
  if (!trimmed) return ''
  return trimmed
    .replace(/sqrt\(([^)]*)\)/gi, '√($1)')
    .replace(/√\((\d+(?:\.\d+)?)\)/g, '√$1')
    .replace(/\^2/g, '²')
    .replace(/\^3/g, '³')
    .replace(/-/g, '−')
}

export function parseGhostGeometry(
  raw: string,
  expectedKind: StepAnswerSpec['kind'],
): GhostGeometry {
  if (!raw.trim()) return null
  if (expectedKind === 'point') {
    const p = parsePointExpr(raw)
    if (p && Math.abs(p.x) < 100 && Math.abs(p.y) < 100) {
      return { kind: 'point', ...p }
    }
  }
  if (expectedKind === 'line') {
    const l = parseLineExpr(raw)
    if (l) return { kind: 'line', a: l.a, b: l.b, c: l.c }
  }
  if (expectedKind === 'circle') {
    const c = parseCircleExpr(raw)
    if (c && c.r2 > 0 && c.r2 < 10000) {
      return { kind: 'circle', cx: c.h, cy: c.k, r: c.r }
    }
  }
  return null
}
