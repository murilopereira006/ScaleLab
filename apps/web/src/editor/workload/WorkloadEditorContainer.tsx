import {
  createChangeWorkloadProfileKindCommand,
  createCreateWorkloadCommand,
  createSetClassMixCommand,
  createSetSeedCommand,
  createUpdateWorkloadCommand,
  createUpdateWorkloadProfileCommand,
  validateWorkloadDraft,
  type WorkloadProfileKind,
} from "@scalelab/application";
import { MAX_SEED, type WorkloadProfile } from "@scalelab/domain";
import { translateIssue, useI18n } from "../../i18n";
import { selectDraft, selectExecute, useDocumentStore } from "../state/document-store";
import { WorkloadEditor, type ProfileParameterView, type WorkloadView } from "./WorkloadEditor";

const PROFILE_KINDS: readonly WorkloadProfileKind[] = ["constant", "ramp", "spike", "burst"];

function isProfileKind(value: string): value is WorkloadProfileKind {
  return PROFILE_KINDS.some((kind) => kind === value);
}

const rate = (key: string, value: number): ProfileParameterView => ({
  key,
  label: key,
  unit: "requests/s",
  value,
});
const milliseconds = (key: string, value: number): ProfileParameterView => ({
  key,
  label: key,
  unit: "ms",
  value,
});

/** Parameters of a profile. The `label` is the key; the container translates it. */
function describeParameters(profile: WorkloadProfile): readonly ProfileParameterView[] {
  switch (profile.kind) {
    case "constant":
      return [rate("requestsPerSecond", profile.requestsPerSecond)];
    case "ramp":
      return [
        rate("startRequestsPerSecond", profile.startRequestsPerSecond),
        rate("endRequestsPerSecond", profile.endRequestsPerSecond),
      ];
    case "spike":
      return [
        rate("baseRequestsPerSecond", profile.baseRequestsPerSecond),
        rate("peakRequestsPerSecond", profile.peakRequestsPerSecond),
        milliseconds("spikeStartMs", profile.spikeStartMs),
        milliseconds("spikeDurationMs", profile.spikeDurationMs),
      ];
    case "burst":
      return [
        rate("baseRequestsPerSecond", profile.baseRequestsPerSecond),
        rate("burstRequestsPerSecond", profile.burstRequestsPerSecond),
        milliseconds("burstPeriodMs", profile.burstPeriodMs),
        milliseconds("burstDurationMs", profile.burstDurationMs),
      ];
  }
}

export function WorkloadEditorContainer() {
  const i18n = useI18n();
  const { t } = i18n;
  const draft = useDocumentStore(selectDraft);
  const execute = useDocumentStore(selectExecute);
  const { workload } = draft;

  const view: WorkloadView | null =
    workload === null
      ? null
      : {
          profileKind: workload.profile.kind,
          profileKindOptions: PROFILE_KINDS.map((kind) => ({
            value: kind,
            label: t(`workload.shape.${kind}`),
          })),
          parameters: describeParameters(workload.profile).map((parameter) => ({
            ...parameter,
            label: i18n.tOr(`workload.param.${parameter.key}`, parameter.key),
          })),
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
          issues: validateWorkloadDraft(workload).map((issue) => translateIssue(issue, i18n)),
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
