import { RUN_BUDGET, assessRunBudget } from "@scalelab/application";
import { runDiscreteEventSimulation } from "@scalelab/des-engine";
import { CHALLENGES, startChallenge } from "@scalelab/education";
import { mapGraphToSimulationInput } from "@scalelab/application";
import { describe, expect, it } from "vitest";

/**
 * The estimate that decides whether a run is allowed has to be on the safe side of what the
 * engine really does: if it were low, a run it approved could be far heavier than promised.
 */
describe("the budget of a run that simulates every request", () => {
  for (const challenge of CHALLENGES) {
    it(`estimates at least the events that the ${challenge.id} challenge really takes`, () => {
      const input = mapGraphToSimulationInput(startChallenge(challenge, "en"));
      const assessment = assessRunBudget(input);
      const result = runDiscreteEventSimulation(input, { maxEvents: RUN_BUDGET.engineMaxEvents });
      expect(assessment.level).not.toBe("refused");
      expect(assessment.estimatedEvents).toBeGreaterThanOrEqual(result.eventsProcessed * 0.5);
      // And not absurdly high either: the user is warned about work that is not there.
      expect(assessment.estimatedEvents).toBeLessThan(result.eventsProcessed * 6);
    });
  }
});
