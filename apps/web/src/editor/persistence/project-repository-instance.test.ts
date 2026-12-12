import { InfrastructureError } from "@scalelab/application";
import { describe, expect, it } from "vitest";
import { defaultProjectRepository } from "./project-repository-instance";

describe("the default repository", () => {
  it("loads the IndexedDB adapter on first use, and reports its failure as a storage error", async () => {
    // jsdom has no IndexedDB: the call reaches the real adapter, which says so as it should.
    await expect(defaultProjectRepository.load()).rejects.toBeInstanceOf(InfrastructureError);
    await expect(defaultProjectRepository.clear()).rejects.toBeInstanceOf(InfrastructureError);
  });
});
