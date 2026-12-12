import { ValidationError } from "@scalelab/application";
import type { Challenge } from "./challenge";

/** The challenges ScaleLab knows, in the order they are offered. */
export class ChallengeRegistry {
  private readonly challenges = new Map<string, Challenge>();

  register(challenge: Challenge): void {
    if (this.challenges.has(challenge.id)) {
      throw new ValidationError(`Challenge "${challenge.id}" is already registered`, [
        {
          code: "DUPLICATE_ID",
          message: `Challenge "${challenge.id}" is already registered`,
          path: ["challenges", challenge.id],
        },
      ]);
    }
    this.challenges.set(challenge.id, challenge);
  }

  get(id: string): Challenge | undefined {
    return this.challenges.get(id);
  }

  list(): readonly Challenge[] {
    return [...this.challenges.values()];
  }
}
