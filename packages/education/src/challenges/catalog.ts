import { ChallengeRegistry } from "./challenge-registry";
import { homeBlogChallenge } from "./home-blog";
import { urlShortenerChallenge } from "./url-shortener";

/** The challenges that come with ScaleLab, easiest first. */
export const CHALLENGES = [homeBlogChallenge, urlShortenerChallenge] as const;

/** A registry with every challenge that comes with ScaleLab. */
export function createChallengeRegistry(): ChallengeRegistry {
  const registry = new ChallengeRegistry();
  for (const challenge of CHALLENGES) {
    registry.register(challenge);
  }
  return registry;
}
