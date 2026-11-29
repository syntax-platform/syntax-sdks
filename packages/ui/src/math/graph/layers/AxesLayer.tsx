import { ARROWHEAD_PATH, STROKE } from '../tokens'
import { computeAxisCadence, fmtNum, type Viewport } from '../math'

export function AxesLayer({
  vp,
  showGrid,
  showAxisNumbers,
  xAxisLabel = 'x',
  yAxisLabel = 'y',
  snapDots,
  activeSnapPt,
}: {
  vp: Viewport
  showGrid: boolean
  showAxisNumbers: boolean
  xAxisLabel?: string
  yAxisLabel?: string
  snapDots: [number, number][] | null
  activeSnapPt: [number, number] | null
}) {
  const { gridStep, labelStep } = computeAxisCadence(vp)
  const { bounds, plotX, plotY, plotW, plotH, toPxX, toPxY } = vp

  const xTicks: number[] = []
  const xStart = Math.ceil((bounds.xMin + 1e-6) / gridStep) * gridStep
  for (let x = xStart; x <= bounds.xMax - 1e-6; x += gridStep) {
    const r = Math.round(x * 1000) / 1000
    if (Math.abs(r) > 1e-6) xTicks.push(r)
  }

  const yTicks: number[] = []
  const yStart = Math.ceil((bounds.yMin + 1e-6) / gridStep) * gridStep
  for (let y = yStart; y <= bounds.yMax - 1e-6; y += gridStep) {
    const r = Math.round(y * 1000) / 1000
    if (Math.abs(r) > 1e-6) yTicks.push(r)
  }

  const hasYAxis = bounds.xMin <= 0 && bounds.xMax >= 0
  const hasXAxis = bounds.yMin <= 0 && bounds.yMax >= 0
  const xAxisY = hasXAxis ? toPxY(0) : plotY + plotH
  const yAxisX = hasYAxis ? toPxX(0) : plotX

  // Keep axis numbers legible even when an axis sits near the bottom/left edge
  const xNumOffsetY = xAxisY > plotY + plotH - 18 ? -14 : 16
  const yNumOffsetX = yAxisX < plotX + 22 ? 12 : -11
  const yNumAnchor = yAxisX < plotX + 22 ? 'start' : 'end'

  // Keep arrowheads and labels cleanly inside viewBox (never overflowing at 320px)
  const xArrowTipX = Math.min(vp.width - 4, plotX + plotW + 10.25)
  const xLabelX = Math.min(vp.width - 4, plotX + plotW + 10)
  const yArrowTipY = Math.max(4, plotY - 10)
  const yLabelY = Math.max(4, plotY - 11)

  return (
    <g
      data-layer="axes"
      data-scene-graph-name="axes"
      className="sx-math-axes-layer"
    >
      {/* Live snap lattice: crisp r=2 dots that appear ONLY while a drag handle is pressed */}
      {snapDots && snapDots.length > 0 && (
        <g className="sx-math-snap-lattice" aria-hidden="true">
          {snapDots.map(([sx, sy], i) => {
            const isTarget =
              activeSnapPt !== null &&
              Math.abs(activeSnapPt[0] - sx) < 1e-4 &&
              Math.abs(activeSnapPt[1] - sy) < 1e-4
            return (
              <circle
                key={i}
                cx={toPxX(sx)}
                cy={toPxY(sy)}
                r={isTarget ? 3.2 : 2}
                className={
                  isTarget
                    ? 'sx-math-snap-dot is-target'
                    : 'sx-math-snap-dot'
                }
              />
            )
          })}
        </g>
      )}

      {/* Gridlines (skipping x=0 and y=0) */}
      {showGrid && (
        <g className="sx-math-grid-lines">
          {xTicks.map(x => {
            const px = toPxX(x)
            return (
              <line
                key={`gx-${x}`}
                x1={px}
                y1={plotY}
                x2={px}
                y2={plotY + plotH}
                className="sx-math-grid-line"
                strokeWidth={STROKE.grid}
                strokeLinecap="round"
              />
            )
          })}
          {yTicks.map(y => {
            const py = toPxY(y)
            return (
              <line
                key={`gy-${y}`}
                x1={plotX}
                y1={py}
                x2={plotX + plotW}
                y2={py}
                className="sx-math-grid-line"
                strokeWidth={STROKE.grid}
                strokeLinecap="round"
              />
            )
          })}
        </g>
      )}

      {/* X Axis */}
      {hasXAxis && (
        <g data-scene-graph-name="x-axis">
          <g>
            {xTicks.map(x => {
              const px = toPxX(x)
              return (
                <line
                  key={`xt-${x}`}
                  x1={px}
                  y1={xAxisY - STROKE.tickHalf}
                  x2={px}
                  y2={xAxisY + STROKE.tickHalf}
                  className="sx-math-axis-stroke"
                  strokeWidth={STROKE.axis}
                  strokeLinecap="round"
                />
              )
            })}
          </g>
          <line
            x1={plotX}
            y1={xAxisY}
            x2={plotX + plotW}
            y2={xAxisY}
            className="sx-math-axis-stroke"
            strokeWidth={STROKE.axis}
            strokeLinecap="round"
          />
          <g
            transform={`translate(${xArrowTipX} ${xAxisY}) rotate(90) translate(-6 0)`}
          >
            <path d={ARROWHEAD_PATH} className="sx-math-axis-fill" />
          </g>
          {xAxisLabel && (
            <text
              x={xLabelX}
              y={xAxisY > plotY + plotH - 18 ? xAxisY - 12 : xAxisY + 12}
              textAnchor="end"
              dominantBaseline={xAxisY > plotY + plotH - 18 ? 'auto' : 'hanging'}
              className="sx-math-axis-name"
            >
              {xAxisLabel}
            </text>
          )}
        </g>
      )}

      {/* Y Axis */}
      {hasYAxis && (
        <g data-scene-graph-name="y-axis">
          <g>
            {yTicks.map(y => {
              const py = toPxY(y)
              return (
                <line
                  key={`yt-${y}`}
                  x1={yAxisX - STROKE.tickHalf}
                  y1={py}
                  x2={yAxisX + STROKE.tickHalf}
                  y2={py}
                  className="sx-math-axis-stroke"
                  strokeWidth={STROKE.axis}
                  strokeLinecap="round"
                />
              )
            })}
          </g>
          <line
            x1={yAxisX}
            y1={plotY + plotH}
            x2={yAxisX}
            y2={plotY}
            className="sx-math-axis-stroke"
            strokeWidth={STROKE.axis}
            strokeLinecap="round"
          />
          <g transform={`translate(${yAxisX} ${yArrowTipY}) translate(-6 0)`}>
            <path d={ARROWHEAD_PATH} className="sx-math-axis-fill" />
          </g>
          {yAxisLabel && (
            <text
              x={yAxisX < plotX + 26 ? yAxisX + 10 : yAxisX - 12}
              y={yLabelY}
              textAnchor={yAxisX < plotX + 26 ? 'start' : 'end'}
              dominantBaseline="hanging"
              className="sx-math-axis-name"
            >
              {yAxisLabel}
            </text>
          )}
        </g>
      )}

      {/* Auto-spaced tick numbers with surface-knockout halo */}
      {showAxisNumbers && (
        <g className="sx-math-tick-labels">
          {hasXAxis &&
            xTicks
              .filter(
                x => Math.abs(Math.round(x / labelStep) * labelStep - x) < 1e-6,
              )
              .map(x => {
                const px = toPxX(x)
                if (px < plotX + 6 || px > plotX + plotW - 10) return null
                return (
                  <text
                    key={`xl-${x}`}
                    x={px}
                    y={xAxisY + xNumOffsetY}
                    textAnchor="middle"
                    dominantBaseline="central"
                    className="sx-math-tick-num"
                  >
                    {fmtNum(x)}
                  </text>
                )
              })}
          {hasYAxis &&
            yTicks
              .filter(
                y => Math.abs(Math.round(y / labelStep) * labelStep - y) < 1e-6,
              )
              .map(y => {
                const py = toPxY(y)
                if (py < plotY + 8 || py > plotY + plotH - 8) return null
                return (
                  <text
                    key={`yl-${y}`}
                    x={yAxisX + yNumOffsetX}
                    y={py}
                    textAnchor={yNumAnchor}
                    dominantBaseline="central"
                    className="sx-math-tick-num"
                  >
                    {fmtNum(y)}
                  </text>
                )
              })}
        </g>
      )}
    </g>
  )
}
