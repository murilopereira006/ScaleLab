import { useUiStore } from "../state/ui-store";
import { ShortcutsDialog } from "./ShortcutsDialog";

export function ShortcutsDialogContainer() {
  const isOpen = useUiStore((state) => state.isShortcutsOpen);
  const close = useUiStore((state) => state.closeShortcuts);
  return isOpen ? <ShortcutsDialog onClose={close} /> : null;
}
