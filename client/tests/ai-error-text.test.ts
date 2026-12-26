import { describe, expect, it } from 'vitest';
import { AiError } from '../src/api/ai';
import { aiErrorText } from '../src/components/AI/errorText';

const say = { upstream: 'no answer', other: 'unusable' };

describe('what a failed AI call says', () => {
  it.each([
    [new AiError('rate_limited', 'x', 429, 12), 'Too many requests — try again in 12s.'],
    [new AiError('rate_limited', 'x'), 'Too many requests. Try again shortly.'],
    [new AiError('upstream', 'x'), 'no answer'],
    [new AiError('network', 'x'), 'Could not reach the server. Check your connection and try again.'],
    [new AiError('config', 'x'), 'AI features are not configured on this deployment.'],
    [new AiError('internal', 'raw server text'), 'unusable'],
    [new Error('raw'), 'unusable'],
  ])('%s', (err, text) => expect(aiErrorText(err, say)).toBe(text));

  it('names its own server when it has a word for it', () => {
    expect(aiErrorText(new AiError('network', 'x'), { ...say, network: 'no assistant' })).toBe('no assistant');
  });
});
