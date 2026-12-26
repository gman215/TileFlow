import { AiError } from '../../api/ai';

/** What a failed AI call says. The features word an unanswered call and an unusable answer their own way. */
export function aiErrorText(err: unknown, say: { upstream: string; other: string; network?: string }): string {
  if (!(err instanceof AiError)) return say.other;
  switch (err.code) {
    case 'rate_limited':
      return err.retryAfterSeconds ? `Too many requests — try again in ${err.retryAfterSeconds}s.` : 'Too many requests. Try again shortly.';
    case 'upstream':
      return say.upstream;
    case 'network':
      return say.network ?? 'Could not reach the server. Check your connection and try again.';
    case 'config':
      return 'AI features are not configured on this deployment.';
    default:
      return say.other;
  }
}
