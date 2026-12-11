import assert from 'node:assert/strict'
import test from 'node:test'
import {
  DrawEngine,
  HistoryStack,
  SEMANTIC_COLORS,
  boundsIntersect,
  computeStrokeBounds,
  createEmptyDocument,
  deserializeDocument,
  exportDocumentToSvg,
  getStrokePath,
  getViewportWorldBounds,
  hitTestStroke,
  resolveInkColor,
  serializeDocument,
  snapLineEndpoint,
  splitStrokeBySegment,
} from '../dist/index.js'

const RECT = { left: 0, top: 0, width: 800, height: 600 }

test('overlapping gestures in independent engines keep their own draft and pointer-up sample', () => {
  for (const initialTool of ['pen', 'highlighter', 'line', 'pan']) {
    const first = new DrawEngine({ initialTool })
    const second = new DrawEngine({ initialTool })
    const pointer = (pointerId, x) => ({ pointerId, clientX: x, clientY: 10 })
    first.handlePointerDown(pointer(1, 10), RECT)
    second.handlePointerDown(pointer(2, 80), RECT)
    first.handlePointerMove(pointer(1, 20), RECT)
    second.handlePointerMove(pointer(2, 95), RECT)
    first.handlePointerUp(pointer(1, 30), RECT)
    second.handlePointerUp(pointer(2, 110), RECT)
    if (initialTool === 'pan') {
      assert.equal(first.getSnapshot().camera.x, 10)
      assert.equal(second.getSnapshot().camera.x, 15)
    } else {
      const xs = engine => engine.getDocument().strokes[0].points.map(point => point[0])
      assert.deepEqual(xs(first), initialTool === 'line' ? [10, 30] : [10, 20, 30])
      assert.deepEqual(xs(second), initialTool === 'line' ? [80, 110] : [80, 95, 110])
    }
  }
})

function drawLineStroke(engine, pts, opts = {}) {
  const pointerId = opts.pointerId ?? 1
  const pointerType = opts.pointerType ?? 'mouse'
  const shiftKey = opts.shiftKey ?? false
  const button = opts.button ?? 0
  const buttons = opts.buttons ?? 1

  engine.handlePointerDown(
    {
      pointerId,
      pointerType,
      clientX: pts[0][0],
      clientY: pts[0][1],
      pressure: pts[0][2] ?? 0.5,
      button,
      buttons,
      shiftKey,
    },
    RECT,
  )
  for (let i = 1; i < pts.length; i++) {
    engine.handlePointerMove(
      {
        pointerId,
        pointerType,
        clientX: pts[i][0],
        clientY: pts[i][1],
        pressure: pts[i][2] ?? 0.5,
        button,
        buttons,
        shiftKey,
      },
      RECT,
    )
  }
  const last = pts[pts.length - 1]
  engine.handlePointerUp(
    {
      pointerId,
      pointerType,
      clientX: last[0],
      clientY: last[1],
      pressure: last[2] ?? 0.5,
      button,
      buttons: 0,
      shiftKey,
    },
    RECT,
  )
}

test('DrawEngine commit, undo, redo, and clear lifecycle', () => {
  const changes = []
  const sounds = []
  const engine = new DrawEngine({
    onChange: (doc) => changes.push(doc.strokes.length),
    onSound: (ev) => sounds.push(ev),
  })

  assert.equal(engine.getDocument().strokes.length, 0)
  assert.equal(engine.getSnapshot().canUndo, false)
  assert.equal(engine.getSnapshot().canRedo, false)

  // Draw two pen strokes
  drawLineStroke(engine, [
    [10, 10],
    [50, 20],
    [90, 30],
  ])
  drawLineStroke(engine, [
    [120, 40],
    [180, 90],
  ])

  assert.equal(engine.getDocument().strokes.length, 2)
  assert.equal(engine.getSnapshot().canUndo, true)
  assert.equal(engine.getSnapshot().canRedo, false)

  // Undo one stroke
  assert.equal(engine.undo(), true)
  assert.equal(engine.getDocument().strokes.length, 1)
  assert.equal(engine.getSnapshot().canRedo, true)

  // Redo restores second stroke
  assert.equal(engine.redo(), true)
  assert.equal(engine.getDocument().strokes.length, 2)

  // Clear creates an undoable empty state
  engine.clear()
  assert.equal(engine.getDocument().strokes.length, 0)
  assert.equal(engine.undo(), true)
  assert.equal(engine.getDocument().strokes.length, 2)

  assert.ok(changes.length >= 5)
  assert.ok(sounds.includes('stroke-start'))
  assert.ok(sounds.includes('stroke-end'))
  assert.ok(sounds.includes('undo'))
  assert.ok(sounds.includes('redo'))
  assert.ok(sounds.includes('clear'))
})

test('HistoryStack enforces maxHistory bound and transaction batching', () => {
  const stack = new HistoryStack(0, 3)
  stack.push(1)
  stack.push(2)
  stack.push(3)
  stack.push(4)
  assert.equal(stack.undoCount, 3)
  assert.equal(stack.present, 4)

  stack.beginTransaction()
  stack.updateTransaction(5)
  stack.updateTransaction(6)
  stack.updateTransaction(7)
  assert.equal(stack.commitTransaction(), true)
  assert.equal(stack.present, 7)
  assert.equal(stack.undo(), 4)
})

test('palette resolves light/dark semantic colors and preserves custom hex', () => {
  assert.equal(resolveInkColor('ink', 'light'), '#141414')
  assert.equal(resolveInkColor('ink', 'dark'), '#F2F2F2')

  for (const name of SEMANTIC_COLORS) {
    const lightHex = resolveInkColor(name, 'light')
    const darkHex = resolveInkColor(name, 'dark')
    assert.match(lightHex, /^#[0-9A-Fa-f]{6}$/)
    assert.match(darkHex, /^#[0-9A-Fa-f]{6}$/)
    assert.notEqual(lightHex, darkHex, `semantic color ${name} adapts to theme`)
  }

  assert.equal(resolveInkColor('#FF5500', 'light'), '#FF5500')
  assert.equal(resolveInkColor('#FF5500', 'dark'), '#FF5500')
})

test('line tool Shift-snaps to 15-degree increments and produces capsule path', () => {
  const snapped = snapLineEndpoint([0, 0], [100, 12], 15)
  const angleDeg = (Math.atan2(snapped[1], snapped[0]) * 180) / Math.PI
  assert.ok(Math.abs(angleDeg - 0) < 1e-6)

  const snapped45 = snapLineEndpoint([0, 0], [100, 95], 15)
  const angle45 = (Math.atan2(snapped45[1], snapped45[0]) * 180) / Math.PI
  assert.ok(Math.abs(angle45 - 45) < 1e-6)

  const engine = new DrawEngine({ initialTool: 'line', initialSize: 6 })
  drawLineStroke(
    engine,
    [
      [10, 10],
      [110, 18],
    ],
    { shiftKey: true },
  )
  const stroke = engine.getDocument().strokes[0]
  assert.equal(stroke.tool, 'line')
  assert.equal(stroke.points.length, 2)
  assert.ok(Math.abs(stroke.points[1][1] - 10) < 1e-6)
  const d = getStrokePath(stroke)
  assert.ok(d.startsWith('M ') && d.includes(' A ') && d.endsWith(' Z'))
})

test('hit-testing, viewport culling, whole-stroke eraser, and split eraser', () => {
  const horizontal = {
    id: 'h1',
    tool: 'pen',
    color: 'ink',
    size: 4,
    opacity: 1,
    points: [
      [0, 50],
      [50, 50],
      [100, 50],
      [150, 50],
      [200, 50],
    ],
  }
  const bounds = computeStrokeBounds(horizontal.points, horizontal.size)
  assert.ok(bounds)
  const view = getViewportWorldBounds({ x: 0, y: 0, zoom: 1 }, 800, 600)
  assert.equal(boundsIntersect(bounds, view), true)
  const farView = getViewportWorldBounds({ x: -2000, y: 0, zoom: 1 }, 800, 600)
  assert.equal(boundsIntersect(bounds, farView), false)

  // Swept vertical crossing hits the horizontal stroke
  assert.equal(hitTestStroke(horizontal, 100, 10, 100, 90, 6), true)
  assert.equal(hitTestStroke(horizontal, 100, 10, 100, 30, 4), false)

  // Split mode cuts the stroke cleanly into 2 surviving fragments
  let idCounter = 0
  const pieces = splitStrokeBySegment(
    horizontal,
    100,
    20,
    100,
    80,
    8,
    () => `frag_${++idCounter}`,
  )
  assert.equal(pieces.length, 2)
  assert.ok(pieces[0].points[pieces[0].points.length - 1][0] < 100)
  assert.ok(pieces[1].points[0][0] > 100)

  // Engine eraser in 'stroke' mode removes entire hit stroke in a single undoable transaction
  const engine = new DrawEngine()
  engine.commitStroke(horizontal)
  engine.setTool('eraser')
  engine.setEraserMode('stroke')
  drawLineStroke(engine, [
    [100, 10],
    [100, 90],
  ])
  assert.equal(engine.getDocument().strokes.length, 0)
  engine.undo()
  assert.equal(engine.getDocument().strokes.length, 1)

  // Engine eraser in 'split' mode splits the stroke into 2 pieces
  engine.setEraserMode('split')
  drawLineStroke(engine, [
    [100, 10],
    [100, 90],
  ])
  assert.equal(engine.getDocument().strokes.length, 2)
})

test('adaptive palm rejection, stylus barrel eraser, and Space hold-to-pan', () => {
  const engine = new DrawEngine({ palmRejection: 'auto' })

  // Touch works initially before any pen is seen
  drawLineStroke(
    engine,
    [
      [10, 10],
      [40, 10],
    ],
    { pointerId: 10, pointerType: 'touch' },
  )
  assert.equal(engine.getDocument().strokes.length, 1)

  // Pen stroke triggers adaptive palm rejection (placed far enough from y=10)
  drawLineStroke(
    engine,
    [
      [10, 80],
      [80, 80],
    ],
    { pointerId: 11, pointerType: 'pen' },
  )
  assert.equal(engine.getDocument().strokes.length, 2)

  // Subsequent single-finger touch is rejected
  drawLineStroke(
    engine,
    [
      [10, 140],
      [60, 140],
    ],
    { pointerId: 12, pointerType: 'touch' },
  )
  assert.equal(engine.getDocument().strokes.length, 2)

  // Stylus barrel eraser (button === 5) erases the y=80 stroke without changing saved tool
  drawLineStroke(
    engine,
    [
      [40, 60],
      [40, 100],
    ],
    { pointerId: 13, pointerType: 'pen', button: 5, buttons: 32 },
  )
  assert.equal(engine.getDocument().strokes.length, 1)
  assert.equal(engine.getSnapshot().toolId, 'pen')

  // 2-finger touch pinch zooms camera even when palmRejection is 'auto' (after pen)
  engine.handlePointerDown(
    { pointerId: 20, pointerType: 'touch', clientX: 100, clientY: 100 },
    RECT,
  )
  engine.handlePointerDown(
    { pointerId: 21, pointerType: 'touch', clientX: 200, clientY: 100 },
    RECT,
  )
  engine.handlePointerMove(
    { pointerId: 21, pointerType: 'touch', clientX: 300, clientY: 100 },
    RECT,
  )
  assert.ok(engine.getSnapshot().camera.zoom > 1.5)
  engine.handlePointerUp(
    { pointerId: 20, pointerType: 'touch', clientX: 100, clientY: 100 },
    RECT,
  )
  engine.handlePointerUp(
    { pointerId: 21, pointerType: 'touch', clientX: 300, clientY: 100 },
    RECT,
  )
  engine.resetCamera()

  // Space hold-to-pan + window blur reset
  engine.handleKeyDown({
    key: ' ',
    code: 'Space',
    shiftKey: false,
    ctrlKey: false,
    metaKey: false,
    altKey: false,
  })
  assert.equal(engine.getSnapshot().effectiveToolId, 'pan')
  drawLineStroke(engine, [
    [100, 100],
    [150, 130],
  ])
  assert.equal(engine.getSnapshot().camera.x, 50)
  assert.equal(engine.getSnapshot().camera.y, 30)
  engine.handleWindowBlur()
  assert.equal(engine.getSnapshot().effectiveToolId, 'pen')
})

test('JSON serialization round-trip and malformed input safety', () => {
  const engine = new DrawEngine({ initialColor: 'teal', initialSize: 5 })
  drawLineStroke(engine, [
    [10, 20, 0.4],
    [40, 60, 0.7],
    [80, 90, 0.5],
  ])
  const original = engine.getDocument()
  const json = serializeDocument(original)
  const restored = deserializeDocument(json)

  assert.equal(restored.version, 1)
  assert.equal(restored.strokes.length, 1)
  assert.equal(restored.strokes[0].color, 'teal')
  assert.equal(restored.strokes[0].size, 5)
  assert.deepEqual(restored.strokes[0].points, original.strokes[0].points)

  // Corrupted input safely returns an empty document
  assert.deepEqual(deserializeDocument('{not json'), createEmptyDocument())
  assert.deepEqual(deserializeDocument('{"version":99}'), createEmptyDocument())
})

test('exportDocumentToSvg builds valid light/dark SVG with patterns and strokes', () => {
  const engine = new DrawEngine({ initialColor: 'ink', initialSize: 4 })
  drawLineStroke(engine, [
    [20, 20],
    [80, 60],
    [140, 30],
  ])
  engine.setTool('highlighter')
  engine.setColor('amber')
  drawLineStroke(engine, [
    [20, 80],
    [140, 80],
  ])

  const doc = engine.getDocument()
  const lightSvg = exportDocumentToSvg(doc, {
    theme: 'light',
    background: 'dot',
  })
  assert.ok(lightSvg.startsWith('<svg xmlns="http://www.w3.org/2000/svg"'))
  assert.ok(lightSvg.endsWith('</svg>'))
  assert.ok(lightSvg.includes('fill="#FFFFFF"'))
  assert.ok(lightSvg.includes('fill="#141414"'))
  assert.ok(lightSvg.includes('fill="#B45309"'))
  assert.ok(lightSvg.includes('<pattern id="sx-bg"'))
  assert.ok(lightSvg.includes('mix-blend-mode:multiply'))

  const darkSvg = exportDocumentToSvg(doc, {
    theme: 'dark',
    background: 'grid',
  })
  assert.ok(darkSvg.includes('fill="#141414"'))
  assert.ok(darkSvg.includes('fill="#F2F2F2"'))
  assert.ok(darkSvg.includes('fill="#FBBF24"'))
  assert.ok(darkSvg.includes('sx-bg-minor'))

  const transparentSvg = exportDocumentToSvg(doc, {
    theme: 'light',
    background: 'transparent',
  })
  assert.equal(transparentSvg.includes('<rect '), false)
})
