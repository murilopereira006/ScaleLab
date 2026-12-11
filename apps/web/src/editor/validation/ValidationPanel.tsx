export interface ValidationIssueView {
  readonly key: string;
  readonly message: string;
  /** Short name of what the problem is about, for example "Cache 1". */
  readonly subjectLabel: string | null;
  readonly isNavigable: boolean;
}

interface ValidationPanelProps {
  readonly issues: readonly ValidationIssueView[];
  readonly onGoToIssue: (key: string) => void;
}

export function ValidationPanel({ issues, onGoToIssue }: ValidationPanelProps) {
  if (issues.length === 0) {
    return (
      <p role="status" className="p-4 text-sm text-content-muted">
        No problems found. The project can be exported.
      </p>
    );
  }

  return (
    <div className="flex flex-col gap-3 p-4 text-sm">
      <p role="status" className="text-content-muted">
        {issues.length === 1 ? "1 thing to fix" : `${issues.length} things to fix`} before this
        project can be exported or simulated:
      </p>
      <ul aria-label="Validation problems" className="flex flex-col gap-2">
        {issues.map((issue) => (
          <li key={issue.key} className="rounded-md border border-border bg-surface-raised p-2">
            {issue.isNavigable ? (
              <button
                type="button"
                onClick={() => {
                  onGoToIssue(issue.key);
                }}
                className="w-full text-left text-content hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
              >
                {issue.subjectLabel === null ? null : (
                  <strong className="mr-1">{issue.subjectLabel}:</strong>
                )}
                {issue.message}
              </button>
            ) : (
              <p className="text-content">{issue.message}</p>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
