import assert from 'node:assert/strict'
import test from 'node:test'
import { applyDelivery, chooseOutcome, createDemoMatch, replayDeliveries, scorecardOvers } from '../dist/services/matchEngine.js'

test('scores batter runs, extras, strike rotation, strike rate and economy', () => {
  const match = createDemoMatch()
  const innings = match.innings[0]
  const originalStriker = innings.strikerId
  const originalNonStriker = innings.nonStrikerId

  applyDelivery(match, 'single')
  assert.equal(innings.strikerId, originalNonStriker)
  assert.equal(innings.nonStrikerId, originalStriker)

  applyDelivery(match, 'wide')
  applyDelivery(match, 'no-ball')
  applyDelivery(match, 'four')

  assert.equal(innings.runs, 7)
  assert.equal(innings.legalBalls, 2)
  assert.deepEqual(innings.extras, { total: 2, wides: 1, noBalls: 1 })
  assert.equal(innings.batting[0].runs, 1)
  assert.equal(innings.batting[0].ballsFaced, 1)
  assert.equal(innings.batting[0].strikeRate, 100)
  assert.equal(innings.batting[1].runs, 4)
  assert.equal(innings.batting[1].ballsFaced, 2)
  assert.equal(innings.batting[1].strikeRate, 200)
  assert.equal(innings.bowling[0].runsConceded, 7)
  assert.equal(innings.bowling[0].economy, 21)
})

test('wickets dismiss the striker, replace them, and do not allow dismissal from extras', () => {
  const match = createDemoMatch()
  const innings = match.innings[0]
  const striker = innings.strikerId
  const nonStriker = innings.nonStrikerId

  applyDelivery(match, 'wide')
  assert.equal(innings.wickets, 0)
  assert.equal(innings.strikerId, striker)

  applyDelivery(match, 'wicket')
  assert.equal(innings.wickets, 1)
  assert.equal(innings.batting.find(batter => batter.playerId === striker).isOut, true)
  assert.equal(innings.strikerId, innings.batting[2].playerId)
  assert.equal(innings.nonStrikerId, nonStriker)
  assert.equal(innings.bowling[0].wickets, 1)
})

test('over completion rotates strike and changes bowler', () => {
  const match = createDemoMatch()
  const innings = match.innings[0]
  const striker = innings.strikerId
  const firstBowler = innings.currentBowlerId

  for (let ball = 0; ball < 6; ball++) applyDelivery(match, 'dot')

  assert.equal(innings.legalBalls, 6)
  assert.equal(innings.strikerId, innings.batting[1].playerId)
  assert.notEqual(innings.currentBowlerId, firstBowler)
  assert.equal(innings.bowling[0].legalBalls, 6)
  assert.equal(striker, innings.batting[0].playerId)
  assert.equal(scorecardOvers(innings.legalBalls), '1.0')
})

test('twenty overs transition to a chase and finish when the target is reached', () => {
  const match = createDemoMatch()

  for (let ball = 0; ball < 120; ball++) applyDelivery(match, 'dot')

  assert.equal(match.inningsNumber, 2)
  assert.equal(match.innings[0].completed, true)
  assert.equal(match.innings[1].target, 1)
  assert.equal(match.innings[1].battingTeam, 'AUS')
  assert.equal(match.status, 'live')

  applyDelivery(match, 'single')
  assert.equal(match.status, 'complete')
  assert.equal(match.result, 'Australia win by 10 wickets')
  assert.throws(() => applyDelivery(match, 'dot'), /completed match/)
})

test('scoring stays deterministic through extras, a free hit and a last-ball wicket', () => {
  const match = createDemoMatch(17)
  const frame = match.innings[0]
  const [opener, partner, incoming] = frame.batting
  const kinds = ['dot', 'double', 'four', 'no-ball', 'wide', 'wicket', 'six', 'wicket']
  const events = kinds.map((kind, i) => applyDelivery(match, kind, new Date(1000 * i)).delivery)
  assert.equal(events[5].kind, 'dot')
  assert.equal(frame.freeHit, false)
  assert.equal(frame.wickets, 1)
  assert.deepEqual(frame.fallOfWickets, [{
    sequence: 8, wicket: 1, batterId: opener.playerId, batterName: opener.playerName, runs: 14, legalBalls: 6,
  }])
  assert.equal(frame.strikerId, partner.playerId)
  assert.equal(frame.nonStrikerId, incoming.playerId)
  assert.equal(frame.bowling[0].wickets, 1)
  assert.equal(frame.bowling[0].economy, 14)
  assert.equal(opener.fours, 1)
  assert.equal(opener.sixes, 1)
  assert.equal(match.currentRunRate, '14.00')
  assert.equal(match.remainingBalls, 114)
  assert.equal(match.remainingRuns, null)
  assert.deepEqual(events.at(-1).scoreAfter, { runs: 14, wickets: 1, legalBalls: 6 })
  assert.deepEqual(replayDeliveries(match.runId, events), match)
  assert.throws(() => replayDeliveries(match.runId, events.slice(1)), /sequence/)
  assert.throws(() => replayDeliveries(match.runId, [{ ...events[0], totalRuns: 2 }]), /reconcile/)
})

test('all-out, chase arithmetic, defended totals, ties and victory off an extra', () => {
  const game = createDemoMatch(42)
  applyDelivery(game, 'six')
  for (let i = 0; i < 10; i++) applyDelivery(game, 'wicket')
  assert.equal(game.innings[0].strikerId, null)
  assert.equal(game.innings[0].fallOfWickets.length, 10)
  assert.equal(game.target, 7)
  assert.equal(game.remainingBalls, 120)
  assert.equal(game.requiredRunRate, '0.35')
  const defended = structuredClone(game)
  for (let i = 0; i < 10; i++) applyDelivery(defended, 'wicket')
  assert.equal(defended.result, 'India win by 6 runs')
  assert.equal(defended.remainingBalls, 0)
  assert.equal(defended.requiredRunRate, null)
  applyDelivery(game, 'six')
  assert.equal(game.remainingRuns, 1)
  assert.equal(game.remainingBalls, 119)
  assert.equal(game.requiredRunRate, '0.05')
  const tie = structuredClone(game)
  for (let i = 0; i < 119; i++) applyDelivery(tie, 'dot')
  assert.equal(tie.result, 'Match tied')
  assert.deepEqual(tie.innings[1].bowling.slice(0, 5).map(b => b.legalBalls), [24, 24, 24, 24, 24])
  applyDelivery(game, 'wide')
  assert.equal(game.innings[1].legalBalls, 1)
  assert.equal(game.remainingRuns, 0)
  assert.equal(game.result, 'Australia win by 10 wickets')
})

test('the weighted distribution favors dots and singles over boundaries and dismissals', () => {
  const outcomes = Array.from({ length: 100 }, (_, i) => chooseOutcome(() => (i + 0.5) / 100))
  assert.equal(new Set(outcomes).size, 9)
  assert.ok(outcomes.filter(k => k === 'dot' || k === 'single').length > 60)
  assert.ok(outcomes.filter(k => k === 'wicket').length < 10)
})
