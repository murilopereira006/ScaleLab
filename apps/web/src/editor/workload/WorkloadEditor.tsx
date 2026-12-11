import { ARRIVAL_MODELS, type ArrivalModel } from "@scalelab/domain";
import { useId } from "react";
import { NumberField } from "../forms/NumberField";

export interface ProfileParameterView {
  readonly key: string;
  readonly label: string;
  readonly unit: string;
  readonly value: number;
}

export interface MixEntryView {
  readonly requestClassId: string;
  readonly name: string;
  readonly isIncluded: boolean;
  readonly weight: number;
}

export interface WorkloadView {
  readonly profileKind: string;
  readonly profileKindOptions: readonly { readonly value: string; readonly label: string }[];
  readonly parameters: readonly ProfileParameterView[];
  readonly durationMs: number;
  readonly arrivalModel: ArrivalModel;
  readonly mix: readonly MixEntryView[];
  readonly issues: readonly string[];
}

interface WorkloadEditorProps {
  /** `null` when the project has no workload yet. */
  readonly workload: WorkloadView | null;
  readonly seed: number;
  readonly maxSeed: number;
  readonly onCreateWorkload: () => void;
  readonly onProfileKindChange: (kind: string) => void;
  readonly onParameterChange: (key: string, value: number) => void;
  readonly onDurationChange: (durationMs: number) => void;
  readonly onArrivalModelChange: (arrivalModel: ArrivalModel) => void;
  readonly onMixChange: (requestClassId: string, isIncluded: boolean, weight: number) => void;
  readonly onSeedChange: (seed: number) => void;
}

const buttonClassName =
  "rounded-sm border border-border bg-surface px-2 py-1 text-content hover:bg-surface-sunken focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring";
const fieldClassName =
  "rounded-sm border border-border bg-surface px-2 py-1 text-content focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring";

const ARRIVAL_MODEL_LABELS: Readonly<Record<ArrivalModel, string>> = {
  poisson: "Poisson (random arrivals)",
  deterministic: "Deterministic (evenly spaced)",
};

function isArrivalModel(value: string): value is ArrivalModel {
  return ARRIVAL_MODELS.some((model) => model === value);
}

export function WorkloadEditor({
  workload,
  seed,
  maxSeed,
  onCreateWorkload,
  onProfileKindChange,
  onParameterChange,
  onDurationChange,
  onArrivalModelChange,
  onMixChange,
  onSeedChange,
}: WorkloadEditorProps) {
  const kindId = useId();
  const arrivalId = useId();

  return (
    <div className="flex flex-col gap-4 p-4 text-sm">
      {workload === null ? (
        <div className="flex flex-col items-start gap-2">
          <p className="text-content-muted">
            The workload describes how much traffic reaches the architecture and which request
            classes it is made of.
          </p>
          <button type="button" className={buttonClassName} onClick={onCreateWorkload}>
            Create workload
          </button>
        </div>
      ) : (
        <>
          {workload.issues.length === 0 ? null : (
            <ul className="text-danger" aria-label="Problems in the workload">
              {workload.issues.map((issue) => (
                <li key={issue}>{issue}</li>
              ))}
            </ul>
          )}

          <div className="grid gap-3 md:grid-cols-3">
            <div className="flex flex-col gap-1">
              <label htmlFor={kindId} className="text-content-muted">
                Load shape
              </label>
              <select
                id={kindId}
                className={fieldClassName}
                value={workload.profileKind}
                onChange={(event) => {
                  onProfileKindChange(event.target.value);
                }}
              >
                {workload.profileKindOptions.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </div>
            {workload.parameters.map((parameter) => (
              <NumberField
                key={parameter.key}
                label={parameter.label}
                unit={parameter.unit}
                value={parameter.value}
                minimum={0}
                onCommit={(value) => {
                  onParameterChange(parameter.key, value);
                }}
              />
            ))}
          </div>

          <div className="grid gap-3 md:grid-cols-3">
            <NumberField
              label="Duration"
              unit="ms"
              value={workload.durationMs}
              minimum={0}
              isMinimumExclusive
              onCommit={onDurationChange}
            />
            <div className="flex flex-col gap-1">
              <label htmlFor={arrivalId} className="text-content-muted">
                Arrival model
              </label>
              <select
                id={arrivalId}
                className={fieldClassName}
                value={workload.arrivalModel}
                onChange={(event) => {
                  if (isArrivalModel(event.target.value)) {
                    onArrivalModelChange(event.target.value);
                  }
                }}
              >
                {ARRIVAL_MODELS.map((model) => (
                  <option key={model} value={model}>
                    {ARRIVAL_MODEL_LABELS[model]}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <fieldset className="flex flex-col gap-2">
            <legend className="mb-1 text-content-muted">Request mix (relative weights)</legend>
            {workload.mix.length === 0 ? (
              <p className="text-content-muted">Add a request class to build the mix.</p>
            ) : (
              workload.mix.map((entry) => (
                <div key={entry.requestClassId} className="flex flex-wrap items-end gap-3">
                  <label className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={entry.isIncluded}
                      onChange={(event) => {
                        onMixChange(entry.requestClassId, event.target.checked, entry.weight);
                      }}
                    />
                    {entry.name}
                  </label>
                  {entry.isIncluded ? (
                    <NumberField
                      label={`Weight of ${entry.name}`}
                      value={entry.weight}
                      minimum={0}
                      isMinimumExclusive
                      onCommit={(weight) => {
                        onMixChange(entry.requestClassId, true, weight);
                      }}
                    />
                  ) : null}
                </div>
              ))
            )}
          </fieldset>
        </>
      )}

      <div className="max-w-xs">
        <NumberField
          label="Seed"
          value={seed}
          minimum={0}
          isInteger
          onCommit={(value) => {
            if (value <= maxSeed) {
              onSeedChange(value);
            }
          }}
        />
        <p className="mt-1 text-xs text-content-muted">
          The same seed and the same load always produce the same simulation.
        </p>
      </div>
    </div>
  );
}
