import { ChallengeRegistry } from "./challenge-registry";
import { blackFridayChallenge } from "./black-friday";
import { homeBlogChallenge } from "./home-blog";
import { tasksApiChallenge } from "./tasks-api";
import { urlShortenerChallenge } from "./url-shortener";

/** The challenges that come with ScaleLab, easiest first. */
export const CHALLENGES = [
  homeBlogChallenge,
  urlShortenerChallenge,
  tasksApiChallenge,
  blackFridayChallenge,
] as const;

/** A registry with every challenge that comes with ScaleLab. */
export function createChallengeRegistry(): ChallengeRegistry {
  const registry = new ChallengeRegistry();
  for (const challenge of CHALLENGES) {
    registry.register(challenge);
  }
  return registry;
}
