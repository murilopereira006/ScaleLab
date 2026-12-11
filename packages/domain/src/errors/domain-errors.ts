export interface DomainErrorOptions {
  /** The underlying failure, preserved so it can be inspected or logged. */
  readonly cause?: unknown;
}

/** Base class for every error the ScaleLab domain raises on purpose. */
export abstract class DomainError extends Error {
  abstract readonly category: "validation" | "infrastructure" | "execution";
  abstract readonly code: string;

  constructor(message: string, options: DomainErrorOptions = {}) {
    super(message, options.cause === undefined ? undefined : { cause: options.cause });
    this.name = new.target.name;
  }
}

/** Values a message about an issue refers to, so interfaces can translate it. */
export type ValidationIssueParameters = Readonly<Record<string, string | number>>;

export interface ValidationIssue {
  /** Machine readable identifier, stable across releases. */
  readonly code: string;
  readonly message: string;
  /** Location of the problem, for example `["nodes", 2, "config"]`. */
  readonly path: readonly (string | number)[];
  /** Names and values used in `message`. Together with `code` they allow translating it. */
  readonly params?: ValidationIssueParameters;
}

/** The data handed to the domain is invalid. The user can fix it. */
export class ValidationError extends DomainError {
  readonly category = "validation";
  readonly code = "VALIDATION_FAILED";
  readonly issues: readonly ValidationIssue[];

  constructor(message: string, issues: readonly ValidationIssue[], options?: DomainErrorOptions) {
    super(message, options);
    this.issues = issues;
  }
}

/** A dependency outside the domain failed, such as storage. */
export class InfrastructureError extends DomainError {
  readonly category = "infrastructure";
  readonly code: string;

  constructor(code: string, message: string, options?: DomainErrorOptions) {
    super(message, options);
    this.code = code;
  }
}

/** A simulation could not run or complete, for example when it exceeds its resource budget. */
export class ExecutionError extends DomainError {
  readonly category = "execution";
  readonly code: string;

  constructor(code: string, message: string, options?: DomainErrorOptions) {
    super(message, options);
    this.code = code;
  }
}
