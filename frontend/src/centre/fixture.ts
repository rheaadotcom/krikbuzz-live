// Each digit represents runs off the bat. This fictional replay has only legal balls.
export interface Delivery {
  sequence: number
  innings: number
  over: number
  ball: number
  batter: string
  bowler: string
  runs: number
  wicket: boolean
  time: string
  text: string
}

const india = ['Rohit Sharma', 'Yashasvi Jaiswal', 'Virat Kohli', 'Rishabh Pant',
  'Suryakumar Yadav', 'Hardik Pandya', 'Ravindra Jadeja', 'Kuldeep Yadav',
  'Jasprit Bumrah', 'Arshdeep Singh', 'Mohammed Siraj']
const australia = ['David Warner', 'Travis Head', 'Mitchell Marsh', 'Glenn Maxwell',
  'Steve Smith', 'Marcus Stoinis', 'Josh Inglis', 'Pat Cummins', 'Mitchell Starc',
  'Adam Zampa', 'Josh Hazlewood']

const descriptions: Record<string, string[]> = {
  W: ['Bowled! Through the gate and into middle stump.', 'Off stump goes flying as the batter plays across the line.', 'A thin inside edge brings the ball back onto the stumps.'],
  0: ['Defended firmly back down the pitch.', 'Cut straight to point. No run.', 'Beaten outside off by a change of pace.', 'A sharp stop at cover keeps it to a dot.'],
  1: ['Tucked off the pads to square leg.', 'A soft push towards cover buys a single.', 'Driven down to long-on for one.', 'Steered behind point to rotate the strike.'],
  2: ['Clipped wide of long-on. They make it back for two.', 'Into the gap at deep cover for a couple.', 'Two taken as fine leg runs around to intercept.'],
  4: ['Four! Crunched past the diving fielder at point.', 'A straight drive races away to the rope.', 'Pulled behind square for four.', 'Timed through extra cover for a boundary.'],
  6: ['Six! Launched high over long-off.', 'Picked up over midwicket and into the crowd!', 'A clean strike sends it over the sightscreen for six.'],
}

function replay(innings: number, script: string, lineup: string[], attack: string[]) {
  let [striker, partner] = lineup
  let next = 2
  const counts: Record<string, number> = {}
  return [...script.replaceAll(' ', '')].map((outcome, i): Delivery => {
    const over = Math.floor(i / 6) + 1
    const ball = i % 6 + 1
    const batter = striker
    const wicket = outcome === 'W'
    const runs = wicket ? 0 : Number(outcome)
    const lines = descriptions[outcome]
    const occurrence = counts[outcome] ?? 0
    counts[outcome] = occurrence + 1
    const time = new Date(((innings === 1 ? 19 : 21) * 3600 + i * 40) * 1000)
      .toISOString().slice(11, 19)
    if (wicket) striker = lineup[next++]
    if ((runs % 2 === 1) !== (ball === 6)) [striker, partner] = [partner, striker]
    return {
      innings, sequence: i + 1, over, ball, batter, bowler: attack[(over - 1) % attack.length],
      runs, wicket, time, text: lines[occurrence % lines.length],
    }
  })
}

export const first = replay(1,
  '014111 104021 141061 001W11 404101 120411 110610 124W10 441010 110141 10216W 140010 610114 012W11 114041 621011 041W21 140016 2014W1 601214',
  australia, [india[8], india[9], india[5], india[7], india[6]])
export const chase = replay(2,
  '014101 110641 041001 14W110 410141 120610 011411 610410 111W40 421011 114061 210141 410410 101W21 141061 111406 121014 10W121 401210 101206',
  india, [australia[10], australia[8], australia[7], australia[9], australia[3]])
export const target = first.reduce((sum, d) => sum + d.runs, 1)

function overs(balls: number) {
  return Math.floor(balls / 6) + '.' + balls % 6
}

export function score(deliveries: Delivery[]) {
  const isChase = deliveries[0]?.innings !== 1
  const lineup = isChase ? india : australia
  const innings = isChase ? chase : first
  const batting = lineup.map(name => ({ name, balls: 0, runs: 0, fours: 0, sixes: 0, dismissal: 'Not out' }))
  const fall: string[] = []
  const bowlers = new Map<string, {name: string, balls: number, runs: number, wickets: number, maidens: number}>()
  let runs = 0
  let overRuns = 0
  for (const d of deliveries) {
    const batter = batting.find(b => b.name === d.batter)!
    const bowler = bowlers.get(d.bowler) ?? {name: d.bowler, balls: 0, runs: 0, wickets: 0, maidens: 0}
    bowlers.set(d.bowler, bowler)
    runs += d.runs
    overRuns += d.runs
    batter.balls++
    batter.runs += d.runs
    bowler.balls++
    bowler.runs += d.runs
    if (d.runs === 4) batter.fours++
    if (d.runs === 6) batter.sixes++
    if (d.wicket) {
      bowler.wickets++
      batter.dismissal = 'b ' + d.bowler
      fall.push(`${runs}/${fall.length + 1} · ${d.batter} (${overs(d.sequence)})`)
    }
    if (d.ball === 6) {
      if (!overRuns) bowler.maidens++
      overRuns = 0
    }
  }
  const count = deliveries.length
  const striker = innings[count]?.batter ?? deliveries.at(-1)!.batter
  const active = batting.slice(0, 2 + fall.length)
  return {
    runs, wickets: fall.length, fall, extras: 0, overs: overs(count),
    rate: count ? runs * 6 / count : 0, batting: active,
    bowling: Array.from(bowlers.values(), b => ({ ...b, overs: overs(b.balls), economy: b.runs * 6 / b.balls })),
    striker, nonStriker: striker ? active.find(b => b.name !== striker && b.dismissal === 'Not out')!.name : '',
    bowler: (innings[count] ?? deliveries.at(-1)).bowler,
  }
}
