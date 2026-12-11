import { QUERY_TYPES, type QueryType } from "@scalelab/domain";
import { useId, useState } from "react";
import { NumberField } from "../forms/NumberField";

export interface RequestStepView {
  readonly nodeId: string;
  readonly nodeName: string;
  readonly cpuTimeMs: number;
  readonly diskIops: number;
  readonly connectionHoldTimeMs: number;
  readonly queryType: QueryType | null;
  /** Only nodes with a SQL input port accept a query type. */
  readonly canIssueQueries: boolean;
  readonly issues: readonly string[];
}

export interface RequestClassView {
  readonly name: string;
  readonly clientTimeoutMs: number;
  readonly steps: readonly RequestStepView[];
  readonly issues: readonly string[];
}

export interface NodeOption {
  readonly id: string;
  readonly name: string;
}

export interface StepChange {
  readonly cpuTimeMs?: number;
  readonly diskIops?: number;
  readonly connectionHoldTimeMs?: number;
  readonly queryType?: QueryType | null;
}

interface RequestClassEditorProps {
  readonly classes: readonly { readonly id: string; readonly name: string }[];
  readonly selectedClassId: string | null;
  readonly selectedClass: RequestClassView | null;
  readonly nodeOptions: readonly NodeOption[];
  readonly onSelectClass: (classId: string) => void;
  readonly onAddClass: () => void;
  readonly onDeleteClass: () => void;
  readonly onRenameClass: (name: string) => void;
  readonly onTimeoutChange: (clientTimeoutMs: number) => void;
  readonly onAddStep: (nodeId: string) => void;
  readonly onStepChange: (stepIndex: number, change: StepChange) => void;
  readonly onMoveStep: (stepIndex: number, offset: -1 | 1) => void;
  readonly onRemoveStep: (stepIndex: number) => void;
}

const buttonClassName =
  "rounded-sm border border-border bg-surface px-2 py-1 text-content hover:bg-surface-sunken disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring";
const fieldClassName =
  "rounded-sm border border-border bg-surface px-2 py-1 text-content focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring";

function isQueryType(value: string): value is QueryType {
  return QUERY_TYPES.some((queryType) => queryType === value);
}

interface StepRowProps {
  readonly step: RequestStepView;
  readonly index: number;
  readonly stepCount: number;
  readonly onStepChange: RequestClassEditorProps["onStepChange"];
  readonly onMoveStep: RequestClassEditorProps["onMoveStep"];
  readonly onRemoveStep: RequestClassEditorProps["onRemoveStep"];
}

function StepRow({ step, index, stepCount, onStepChange, onMoveStep, onRemoveStep }: StepRowProps) {
  const queryId = useId();
  return (
    <li className="rounded-md border border-border bg-surface-raised p-3">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <h4 className="font-semibold text-content">
          Step {index + 1}: {step.nodeName}
        </h4>
        <div className="flex gap-1">
          <button
            type="button"
            className={buttonClassName}
            disabled={index === 0}
            aria-label={`Move step ${index + 1} up`}
            onClick={() => {
              onMoveStep(index, -1);
            }}
          >
            Up
          </button>
          <button
            type="button"
            className={buttonClassName}
            disabled={index === stepCount - 1}
            aria-label={`Move step ${index + 1} down`}
            onClick={() => {
              onMoveStep(index, 1);
            }}
          >
            Down
          </button>
          <button
            type="button"
            className={buttonClassName}
            aria-label={`Remove step ${index + 1}`}
            onClick={() => {
              onRemoveStep(index);
            }}
          >
            Remove
          </button>
        </div>
      </div>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <NumberField
          label={`CPU time, step ${index + 1}`}
          unit="ms"
          value={step.cpuTimeMs}
          minimum={0}
          onCommit={(cpuTimeMs) => {
            onStepChange(index, { cpuTimeMs });
          }}
        />
        <NumberField
          label={`Disk IOPS, step ${index + 1}`}
          unit="IOPS"
          value={step.diskIops}
          minimum={0}
          onCommit={(diskIops) => {
            onStepChange(index, { diskIops });
          }}
        />
        <NumberField
          label={`Connection hold time, step ${index + 1}`}
          unit="ms"
          value={step.connectionHoldTimeMs}
          minimum={0}
          onCommit={(connectionHoldTimeMs) => {
            onStepChange(index, { connectionHoldTimeMs });
          }}
        />
        {step.canIssueQueries ? (
          <div className="flex flex-col gap-1">
            <label htmlFor={queryId} className="text-content-muted">
              {`Query type, step ${index + 1}`}
            </label>
            <select
              id={queryId}
              className={fieldClassName}
              value={step.queryType ?? ""}
              onChange={(event) => {
                const { value } = event.target;
                onStepChange(index, { queryType: isQueryType(value) ? value : null });
              }}
            >
              <option value="">None</option>
              {QUERY_TYPES.map((queryType) => (
                <option key={queryType} value={queryType}>
                  {queryType}
                </option>
              ))}
            </select>
          </div>
        ) : null}
      </div>
      {step.issues.length === 0 ? null : (
        <ul className="mt-2 text-xs text-danger" aria-label={`Problems in step ${index + 1}`}>
          {step.issues.map((issue) => (
            <li key={issue}>{issue}</li>
          ))}
        </ul>
      )}
    </li>
  );
}

export function RequestClassEditor({
  classes,
  selectedClassId,
  selectedClass,
  nodeOptions,
  onSelectClass,
  onAddClass,
  onDeleteClass,
  onRenameClass,
  onTimeoutChange,
  onAddStep,
  onStepChange,
  onMoveStep,
  onRemoveStep,
}: RequestClassEditorProps) {
  const classSelectId = useId();
  const nameId = useId();
  const stepNodeId = useId();
  const [newStepNodeId, setNewStepNodeId] = useState("");

  return (
    <div className="flex flex-col gap-4 p-4 text-sm">
      <div className="flex flex-wrap items-end gap-3">
        {classes.length > 0 ? (
          <div className="flex flex-col gap-1">
            <label htmlFor={classSelectId} className="text-content-muted">
              Request class
            </label>
            <select
              id={classSelectId}
              className={fieldClassName}
              value={selectedClassId ?? ""}
              onChange={(event) => {
                onSelectClass(event.target.value);
              }}
            >
              {classes.map((requestClass) => (
                <option key={requestClass.id} value={requestClass.id}>
                  {requestClass.name}
                </option>
              ))}
            </select>
          </div>
        ) : null}
        <button type="button" className={buttonClassName} onClick={onAddClass}>
          Add request class
        </button>
        {selectedClass === null ? null : (
          <button type="button" className={buttonClassName} onClick={onDeleteClass}>
            Delete request class
          </button>
        )}
      </div>

      {selectedClass === null ? (
        <p className="text-content-muted">
          A request class describes one kind of request and the path it takes through your
          architecture. Add one to start.
        </p>
      ) : (
        <>
          <div className="grid gap-3 md:grid-cols-2">
            <div className="flex flex-col gap-1">
              <label htmlFor={nameId} className="text-content-muted">
                Class name
              </label>
              <input
                id={nameId}
                type="text"
                className={fieldClassName}
                value={selectedClass.name}
                onChange={(event) => {
                  if (event.target.value.trim() !== "") {
                    onRenameClass(event.target.value);
                  }
                }}
              />
            </div>
            <NumberField
              label="Client timeout"
              unit="ms"
              value={selectedClass.clientTimeoutMs}
              minimum={0}
              isMinimumExclusive
              onCommit={onTimeoutChange}
            />
          </div>

          {selectedClass.issues.length === 0 ? null : (
            <ul className="text-danger" aria-label="Problems in this request class">
              {selectedClass.issues.map((issue) => (
                <li key={issue}>{issue}</li>
              ))}
            </ul>
          )}

          <ol aria-label="Request path" className="flex flex-col gap-2">
            {selectedClass.steps.map((step, index) => (
              <StepRow
                // A step has no identity of its own, so its position is part of the key. Reordering
                // remounts the row, which only resets its transient input state.
                key={`${index}-${step.nodeId}`}
                step={step}
                index={index}
                stepCount={selectedClass.steps.length}
                onStepChange={onStepChange}
                onMoveStep={onMoveStep}
                onRemoveStep={onRemoveStep}
              />
            ))}
          </ol>

          <div className="flex flex-wrap items-end gap-3">
            <div className="flex flex-col gap-1">
              <label htmlFor={stepNodeId} className="text-content-muted">
                Add a step on
              </label>
              <select
                id={stepNodeId}
                className={fieldClassName}
                value={newStepNodeId}
                onChange={(event) => {
                  setNewStepNodeId(event.target.value);
                }}
              >
                <option value="" disabled>
                  Choose a component
                </option>
                {nodeOptions.map((option) => (
                  <option key={option.id} value={option.id}>
                    {option.name}
                  </option>
                ))}
              </select>
            </div>
            <button
              type="button"
              className={buttonClassName}
              disabled={newStepNodeId === ""}
              onClick={() => {
                onAddStep(newStepNodeId);
              }}
            >
              Add step
            </button>
          </div>
        </>
      )}
    </div>
  );
}
