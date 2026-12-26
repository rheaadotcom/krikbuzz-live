import test from 'node:test'
import assert from 'node:assert/strict'
import { createMatchClient } from '../src/live/contract.ts'
import { currentBalls, deliveryLabel, latestSnapshot, overs, summarizeOvers } from '../src/live/match.ts'
import { demoResult, nextOver, previewReply } from '../src/centre/fanData.ts'
import { shot } from '../src/centre/oval.ts'

const initial = {
  id: 'demo', runId: 3, revision: 400, inningsNumber: 1, status: 'live',
  teams: [{code:'IND',name:'India'}, {code:'AUS',name:'Australia'}],
  innings: [{ battingTeam: 'IND', completed: false, legalBalls: 6, runs: 9 }],
  currentRunRate: '9.00',
  deliveries: [],
}

test('the REST snapshot uses the demo endpoint and respects the abort signal', async () => {
  const { signal } = new AbortController()
  const client = createMatchClient('http://localhost:5173', async (url, options) => {
    assert.equal(url.pathname, '/api/matches/demo')
    assert.equal(options.signal, signal)
    return Response.json({ data: initial })
  })
  const { data } = await client.match('demo').snapshot(signal)
  assert.deepEqual(latestSnapshot(null, data, 'demo'), initial)
})

test('delayed REST and duplicate socket packets cannot rewind a newer snapshot or restart', () => {
  const fresh = { ...initial, revision: 401 }
  assert.equal(latestSnapshot(fresh, initial, 'demo'), fresh)
  assert.equal(latestSnapshot(fresh, {...fresh}, 'demo'), fresh)
  const reset = { ...fresh, runId: 4 }
  assert.equal(latestSnapshot(fresh, reset, 'demo'), reset)
  assert.equal(latestSnapshot(reset, fresh, 'demo'), reset)
  assert.throws(() => latestSnapshot(reset, { ...reset, id: 'other' }, 'demo'))
})

test('over analytics, practice picks and strike labels follow legal balls and innings', () => {
  let legalBalls = 0
  let runs = 0
  const balls = ['wide', 'dot', 'four', 'dot', 'single', 'no-ball', 'dot', 'double'].map((kind, i) => {
    const legal = !['wide','no-ball'].includes(kind)
    const totalRuns = [1,0,4,0,1,1,0,2][i]
    legalBalls += +legal
    runs += totalRuns
    return { innings: 1, overNumber: 1, sequence: i + 401, kind, legal, totalRuns, bowlerId: 'a',
      scoreAfter: { legalBalls, runs } }
  })
  const pick = { innings: 1, over: 1, bucket: '6-10' }
  assert.equal(demoResult(pick, { ...initial, deliveries: balls.slice(0, 7) }).result, 'Locked')
  const match = { ...initial, deliveries: balls }
  assert.equal(nextOver(initial), 1)
  assert.equal(nextOver(match), 2)
  assert.equal(demoResult(pick, match).points, 10)
  assert.deepEqual(summarizeOvers(balls), [{ bowlerId: 'a', runs: 9, legal: 6, total: 9, rate: 9 }])
  assert.deepEqual(balls.map(deliveryLabel), ['WD','0','4','0','1','NB','0','2'])
  assert.equal(overs(legalBalls), '1.0')
  assert.match(previewReply('Boundaries?', match).text,/1 four/)
  const chase = { ...match, inningsNumber: 2, innings: [...initial.innings, { battingTeam: 'AUS' }] }
  assert.deepEqual(currentBalls(chase), [])
  assert.equal(nextOver(chase), 1)
  assert.equal(nextOver({ ...chase, status: 'complete' }), null)
})

test('pitch distinguishes defended balls, runs, grounded fours, aerial sixes, wickets and extras', () => {
  const trajectory = (kind, batterRuns = 0) => shot({ sequence: 71, kind, batterRuns })
  const distance = ({ points }) => {
    const [x,,z] = points.at(-1)
    return Math.hypot(x, z)
  }
  const height = ({ points }) => Math.max(...points.map(([, y]) => y))
  const dot = trajectory('dot'), one = trajectory('single',1), two = trajectory('double',2)
  const four = trajectory('four',4), six = trajectory('six',6)
  assert.ok(distance(dot) < distance(one) && distance(one) < distance(two) && distance(two) < distance(four))
  assert.ok(height(six) > height(four))
  assert.deepEqual(trajectory('wicket').points.at(-1), [0,.8,11])
  assert.notDeepEqual(trajectory('wide').points, trajectory('no-ball').points)
})
