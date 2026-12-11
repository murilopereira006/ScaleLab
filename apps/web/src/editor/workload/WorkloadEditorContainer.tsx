import {
  createChangeWorkloadProfileKindCommand,
  createCreateWorkloadCommand,
  createSetClassMixCommand,
  createSetSeedCommand,
  createUpdateWorkloadCommand,
  createUpdateWorkloadProfileCommand,
  type WorkloadProfileKind,
} from "@scalelab/application";
import { MAX_SEED, workloadSchema, type WorkloadProfile } from "@scalelab/domain";
import { selectDraft, selectExecute, useDocumentStore } from "../state/document-store";
import { WorkloadEditor, type ProfileParameterView, type WorkloadView } from "./WorkloadEditor";

const PROFILE_KIND_OPTIONS = [
  { value: "constant", label: "Constant" },
  { value: "ramp", label: "Ramp" },
  { value: "spike", label: "Spike" },
  { value: "burst", label: "Burst" },
] as const;

function isProfileKind(value: string): value is WorkloadProfileKind {
  return PROFILE_KIND_OPTIONS.some((option) => option.value === value);
}

const rate = (key: string, label: string, value: number): ProfileParameterView => ({
  key,
  label,
  unit: "requests/s",
  value,
});
const milliseconds = (key: string, label: string, value: number): ProfileParameterView => ({
  key,
  label,
  unit: "ms",
  value,
});

function describeParameters(profile: WorkloadProfile): readonly ProfileParameterView[] {
  switch (profile.kind) {
    case "constant":
      return [rate("requestsPerSecond", "Rate", profile.requestsPerSecond)];
    case "ramp":
      return [
        rate("startRequestsPerSecond", "Start rate", profile.startRequestsPerSecond),
        rate("endRequestsPerSecond", "End rate", profile.endRequestsPerSecond),
      ];
    case "spike":
      return [
        rate("baseRequestsPerSecond", "Base rate", profile.baseRequestsPerSecond),
        rate("peakRequestsPerSecond", "Peak rate", profile.peakRequestsPerSecond),
        milliseconds("spikeStartMs", "Spike start", profile.spikeStartMs),
        milliseconds("spikeDurationMs", "Spike duration", profile.spikeDurationMs),
      ];
    case "burst":
      return [
        rate("baseRequestsPerSecond", "Base rate", profile.baseRequestsPerSecond),
        rate("burstRequestsPerSecond", "Burst rate", profile.burstRequestsPerSecond),
        milliseconds("burstPeriodMs", "Burst period", profile.burstPeriodMs),
        milliseconds("burstDurationMs", "Burst duration", profile.burstDurationMs),
      ];
  }
}

export function WorkloadEditorContainer() {
  const draft = useDocumentStore(selectDraft);
  const execute = useDocumentStore(selectExecute);
  const { workload } = draft;

  const view: WorkloadView | null =
    workload === null
      ? null
      : {
          profileKind: workload.profile.kind,
          profileKindOptions: PROFILE_KIND_OPTIONS,
          parameters: describeParameters(workload.profile),
          durationMs: workload.durationMs,
          arrivalModel: workload.arrivalModel,
          mix: draft.requestClasses.map((requestClass) => {
            const share = workload.classMix.find(
              (entry) => entry.requestClassId === requestClass.id,
            );
            return {
              requestClassId: requestClass.id,
              name: requestClass.name,
              isIncluded: share !== undefined,
              weight: share?.weight ?? 1,
            };
          }),
          issues:
            workloadSchema.safeParse(workload).error?.issues.map((issue) => issue.message) ?? [],
        };

  return (
    <WorkloadEditor
      workload={view}
      seed={draft.seed}
      maxSeed={MAX_SEED}
      onCreateWorkload={() => {
        execute(createCreateWorkloadCommand());
      }}
      onProfileKindChange={(kind) => {
        if (isProfileKind(kind)) {
          execute(createChangeWorkloadProfileKindCommand(kind));
        }
      }}
      onParameterChange={(key, value) => {
        execute(createUpdateWorkloadProfileCommand({ [key]: value }));
      }}
      onDurationChange={(durationMs) => {
        execute(createUpdateWorkloadCommand({ durationMs }));
      }}
      onArrivalModelChange={(arrivalModel) => {
        execute(createUpdateWorkloadCommand({ arrivalModel }));
      }}
      onMixChange={(requestClassId, isIncluded, weight) => {
        if (workload === null) {
          return;
        }
        const others = workload.classMix.filter((entry) => entry.requestClassId !== requestClassId);
        execute(
          createSetClassMixCommand(isIncluded ? [...others, { requestClassId, weight }] : others),
        );
      }}
      onSeedChange={(seed) => {
        execute(createSetSeedCommand(seed));
      }}
    />
  );
}
