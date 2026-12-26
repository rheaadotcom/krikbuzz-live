import { test } from 'node:test'
import assert from 'node:assert/strict'
import { chase, first, score, target } from '../src/centre/fixture.ts'
import { demo } from '../src/demo.ts'

test('the replay opens on the original T20 snapshot', () => {
  const opening = score(chase.slice(0, 98))
  assert.equal(`${opening.runs}/${opening.wickets}`, demo.india.score)
  assert.equal(opening.overs, demo.india.overs)
  assert.equal(opening.rate.toFixed(2), demo.runRate)
  assert.deepEqual(chase.slice(92, 98).map(d => String(d.runs)), demo.deliveries)
  assert.equal(target, 185)
  assert.equal(score(first).wickets, 6)
  assert.ok(score(chase.slice(0, -1)).runs < target)
  assert.equal(score(chase).runs, target)
})

for (const innings of [first, chase]) {
  test(`innings ${innings[0].innings} reconciles after every delivery`, () => {
    assert.equal(innings.length, 120)
    for (const d of innings) {
      const current = score(innings.slice(0, d.sequence))
      const { batting, bowling, runs, wickets } = current
      assert.equal(batting.reduce((n, b) => n + b.balls, 0), d.sequence)
      assert.equal(batting.reduce((n, b) => n + b.runs, current.extras), runs)
      assert.equal(bowling.reduce((n, b) => n + b.runs, 0), runs)
      assert.equal(bowling.reduce((n, b) => n + b.wickets, 0), wickets)
      assert.equal(batting.filter(b => b.dismissal !== 'Not out').length, wickets)
      assert.ok(bowling.every(b => b.balls <= 24))
      if (d.sequence < innings.length) {
        assert.deepEqual(new Set([current.striker, current.nonStriker]),
          new Set(batting.filter(b => b.dismissal === 'Not out').map(b => b.name)))
      }
    }
  })
}
