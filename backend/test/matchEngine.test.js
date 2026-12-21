import assert from 'node:assert/strict'
import test from 'node:test'
import { applyDelivery, createDemoMatch, scorecardOvers } from '../dist/services/matchEngine.js'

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
