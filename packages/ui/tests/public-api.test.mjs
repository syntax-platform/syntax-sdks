import assert from 'node:assert/strict'
import test from 'node:test'
import {
  evaluateMathExpression,
  gradeAnswer,
  parseCircleExpr,
  parseLineExpr,
  parseNumberExpr,
  parsePointExpr,
} from '@syntax/ui/math'
import { formatMediaTime, parseCompanionTrack } from '@syntax/ui'

test('math subpath evaluates real lesson input without JavaScript execution', () => {
  assert.equal(evaluateMathExpression('2^3^2'), 512)
  assert.equal(evaluateMathExpression('0/0'), null)
  assert.equal(evaluateMathExpression('window.alert(1)'), null)
  assert.equal(parseNumberExpr('m = 3/2')?.value, 1.5)
  assert.deepEqual(parsePointExpr('(sqrt(9), -2/3)'), { x: 3, y: -2 / 3 })
})

test('line and circle grading accepts equivalent equations', () => {
  const line = parseLineExpr('y=1/3x-1')
  assert.ok(line && Math.abs(line.slope - 1 / 3) < 1e-12)
  assert.equal(gradeAnswer('x-3y-3=0', {
    kind: 'line',
    expected: { a: 1, b: -3, c: -3 },
    display: 'y = x/3 - 1',
  }).correct, true)
  assert.deepEqual(parseCircleExpr('(x-2)^2+(y+3)^2=25'), {
    h: 2, k: -3, r2: 25, r: 5, rSquared: 25,
  })
})

test('walkthrough utilities reject missing tracks and format long clips', () => {
  assert.equal(parseCompanionTrack(null), null)
  assert.equal(formatMediaTime(Infinity), '0:00')
  assert.equal(formatMediaTime(123.9), '2:03')
})
