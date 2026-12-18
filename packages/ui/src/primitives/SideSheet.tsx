import { useEffect, useId, useRef, type ReactNode } from "react";
import { Button } from "./Button";
import styles from "./SideSheet.module.css";

interface SideSheetProps {
  readonly title: string;
  readonly closeLabel: string;
  readonly onClose: () => void;
  readonly children: ReactNode;
}

/**
 * Reference material over the right side of the work. It opens as a modal dialog, so focus stays
 * in it until it closes, with Escape or the close button.
 */
export function SideSheet({ title, closeLabel, onClose, children }: SideSheetProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useEffect(() => {
    const dialog = dialogRef.current;
    if (dialog === null || dialog.open) {
      return;
    }
    if (typeof dialog.showModal === "function") {
      dialog.showModal();
    } else {
      dialog.setAttribute("open", "");
    }
  }, []);

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      className={styles["sheet"]}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
    >
      <header className={styles["header"]}>
        <h2 id={titleId} className={styles["title"]}>
          {title}
        </h2>
        <Button variant="ghost" icon="close" iconOnly onClick={onClose}>
          {closeLabel}
        </Button>
      </header>
      <div className={styles["body"]}>{children}</div>
    </dialog>
  );
}
