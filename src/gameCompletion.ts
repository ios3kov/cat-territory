import { recordLevelCompletion } from './achievements';
import {
  recordAdaptiveResult,
  type AdaptiveResult,
} from './adaptiveDifficulty';
import { hasGameOwnership } from './gameOwnership';
import { completeLevel } from './progress';

// The browser lock serializes this synchronous transition across game tabs.
// Advancing progress makes replayed completion effects idempotent.
export function recordGameCompletion(
  input: AdaptiveResult & { levelIndex: number },
) {
  if (!hasGameOwnership()) return null;
  const progress = completeLevel(input.levelIndex);
  const achievements = progress.firstCompletion
    ? recordLevelCompletion(input)
    : [];
  if (progress.firstCompletion) recordAdaptiveResult(input);
  return { ...progress, achievements };
}
