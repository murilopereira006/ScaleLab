import { describe, expect, it } from "vitest";
import { DomainError, ExecutionError, InfrastructureError, ValidationError } from "./domain-errors";

describe("domain errors", () => {
  it("categorizes each error type", () => {
    expect(new ValidationError("invalid", []).category).toBe("validation");
    expect(new InfrastructureError("STORAGE_UNAVAILABLE", "no storage").category).toBe(
      "infrastructure",
    );
    expect(new ExecutionError("EVENT_BUDGET_EXCEEDED", "too many events").category).toBe(
      "execution",
    );
  });

  it("is an Error and a DomainError with its own class name", () => {
    const error = new ValidationError("invalid", []);

    expect(error).toBeInstanceOf(Error);
    expect(error).toBeInstanceOf(DomainError);
    expect(error.name).toBe("ValidationError");
  });

  it("preserves the original cause", () => {
    const cause = new Error("disk full");

    const error = new InfrastructureError("WRITE_FAILED", "could not save", { cause });

    expect(error.cause).toBe(cause);
  });

  it("carries the validation issues", () => {
    const issues = [{ code: "UNKNOWN_NODE", message: "Unknown node", path: ["edges", 0] }];

    const error = new ValidationError("invalid project", issues);

    expect(error.issues).toEqual(issues);
    expect(error.code).toBe("VALIDATION_FAILED");
  });

  it("leaves the cause undefined when none is given", () => {
    expect(new ExecutionError("X", "y").cause).toBeUndefined();
  });
});
