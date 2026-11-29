export type GeoColor =
  | 'blue'
  | 'teal'
  | 'amber'
  | 'violet'
  | 'green'
  | 'red'
  | 'muted'
  | 'ink'

export type GeoPoint = {
  id: string
  x: number
  y: number
  label?: string
  showCoords?: boolean
  color?: GeoColor
  emphasis?: boolean
  dim?: boolean
  group?: string
}

export type GeoSegment = {
  from: readonly [number, number]
  to: readonly [number, number]
  color?: GeoColor
  dashed?: boolean
  width?: number
  label?: string
  /** Equal-length congruence tick marks */
  ticks?: 1 | 2
  dim?: boolean
  group?: string
}

export type GeoLine = {
  /** Canonical linear equation: a*x + b*y + c = 0 */
  a: number
  b: number
  c: number
  color?: GeoColor
  dashed?: boolean
  label?: string
  width?: number
  dim?: boolean
  group?: string
}

export type GeoPolygon = {
  vertices: readonly (readonly [number, number])[]
  color?: GeoColor
  fillOpacity?: number
  dim?: boolean
  group?: string
}

export type GeoCircle = {
  cx: number
  cy: number
  r: number
  color?: GeoColor
  dashed?: boolean
  label?: string
  dim?: boolean
  group?: string
}

export type GeoRightAngle = {
  vertex: readonly [number, number]
  /** Direction vector 1 from vertex */
  dir1: readonly [number, number]
  /** Direction vector 2 from vertex */
  dir2: readonly [number, number]
  color?: GeoColor
  dim?: boolean
  group?: string
}

export type GeoRiseRun = {
  from: readonly [number, number]
  to: readonly [number, number]
  color?: GeoColor
  showLabels?: boolean
  dim?: boolean
  group?: string
}

export type MathGraphCurve = {
  id?: string
  fn: (x: number) => number | null
  color?: GeoColor
  dashed?: boolean
  width?: number
  label?: string
  domain?: readonly [number, number]
  group?: string
  dim?: boolean
}

export type GeoScene = {
  xMin?: number
  xMax?: number
  yMin?: number
  yMax?: number
  showGrid?: boolean
  showAxisNumbers?: boolean
  showHoverCoords?: boolean
  xAxisLabel?: string
  yAxisLabel?: string
  polygons?: readonly GeoPolygon[]
  circles?: readonly GeoCircle[]
  lines?: readonly GeoLine[]
  curves?: readonly MathGraphCurve[]
  segments?: readonly GeoSegment[]
  riseRuns?: readonly GeoRiseRun[]
  rightAngles?: readonly GeoRightAngle[]
  points?: readonly GeoPoint[]
}
