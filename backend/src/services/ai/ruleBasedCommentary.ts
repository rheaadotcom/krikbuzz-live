import type { CommentaryContext, CommentaryProvider } from './interfaces.js'

export class RuleBasedCommentary implements CommentaryProvider {
  generate(context: CommentaryContext): string {
    const delivery = `${context.overNumber - 1}.${context.ballNumber}`
    if (context.kind === 'wide' || context.kind === 'no-ball') {
      const call = context.kind === 'wide' ? 'Wide' : 'No-ball'
      return `${delivery}: ${call} from ${context.bowlerName} to ${context.batterName}. One extra.`
    }
    const descriptions = {
      dot: 'cannot find a run',
      single: 'nudges a single',
      double: 'runs hard for two',
      triple: 'pushes hard for three',
      four: 'cracks a boundary',
      six: 'sends it over the rope',
      wicket: 'is beaten and the stumps are disturbed',
    }
    return `${delivery}: ${context.batterName} ${descriptions[context.kind]} against ${context.bowlerName}.`
  }
}
