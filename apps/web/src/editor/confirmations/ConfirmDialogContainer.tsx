import { selectPendingConfirmation, useUiStore } from "../state/ui-store";
import { ConfirmDialog } from "./ConfirmDialog";

export function ConfirmDialogContainer() {
  const confirmation = useUiStore(selectPendingConfirmation);
  const confirmPending = useUiStore((state) => state.confirmPending);
  const cancelConfirmation = useUiStore((state) => state.cancelConfirmation);

  if (confirmation === null) {
    return null;
  }
  return (
    <ConfirmDialog
      confirmation={confirmation}
      onConfirm={confirmPending}
      onCancel={cancelConfirmation}
    />
  );
}
