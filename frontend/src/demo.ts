// A fixed snapshot of a fictional T20 chase. No real match feed is connected.
export const demo = {
  india: { score: '156/3', overs: '16.2' },
  australia: { score: '184/6', overs: '20' },
  runRate: '9.55',
  deliveries: ['1', '4', '0', '6', '1', '2'],
  summary: 'India need 29 runs from 22 balls.',
}

export const questions = [
  ['What does India need?', demo.summary + ' That’s 7.91 runs per over.'],
  ['Who has the edge?', 'India. With seven wickets in hand, their scoring rate of 9.55 is well ahead of the required 7.91.'],
  ['How was the last six-ball stretch?', 'India scored 14 from the last six balls, with a four, a six and just one dot ball.'],
]

