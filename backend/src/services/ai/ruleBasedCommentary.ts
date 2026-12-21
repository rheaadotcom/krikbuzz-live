import type { CommentaryContext, CommentaryProvider } from './interfaces.js'

export class RuleBasedCommentary implements CommentaryProvider {
  generate(context: CommentaryContext): string {
    const delivery = `${context.overNumber - 1}.${context.ballNumber}`
    const descriptions: Record<CommentaryContext['kind'], string> = {
      dot: 'cannot find a run',
      single: 'nudges a single',
      double: 'runs hard for two',
      triple: 'pushes hard for three',
      four: 'cracks a boundary',
      six: 'sends it over the rope',
      wicket: 'is beaten and the stumps are disturbed',
      wide: 'strays down the leg side; wide called',
      'no-ball': 'oversteps; no-ball called',
    }
    return `${delivery}: ${context.batterName} ${descriptions[context.kind]} against ${context.bowlerName}.`
  }
}
