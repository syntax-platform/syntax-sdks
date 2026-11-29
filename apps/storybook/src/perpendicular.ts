import type { GeoScene } from '@syntax/ui/math'

export const givenLine = { a: 3, b: 1, c: 3, color: 'blue', label: 'y = -3x - 3' } as const
export const givenPoint = { id: 'p', x: 6, y: 1, label: 'P', showCoords: true, color: 'amber' } as const

export const givenScene: GeoScene = {
  xMin: -4,
  xMax: 9,
  yMin: -6,
  yMax: 7,
  showGrid: true,
  showAxisNumbers: true,
  lines: [givenLine],
  points: [givenPoint],
}

export const solutionScene: GeoScene = {
  ...givenScene,
  lines: [givenLine, { a: 1, b: -3, c: -3, color: 'teal', label: 'y = x/3 - 1' }],
  rightAngles: [{ vertex: [-0.6, -1.2], dir1: [1, -3], dir2: [3, 1], color: 'green' }],
}
