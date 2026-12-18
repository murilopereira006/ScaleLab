import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import type { PixelIconName } from "../icons/pixel-icons";
import { Button, type ButtonVariant } from "./Button";
import styles from "./Popover.module.css";

interface PopoverProps {
  /** Text of the trigger; with `iconOnly` it names the button without being shown. */
  readonly label: string;
  readonly icon?: PixelIconName;
  readonly iconOnly?: boolean;
  readonly variant?: ButtonVariant;
  /** Which edge of the trigger the panel lines up with. */
  readonly align?: "start" | "end";
  /** Accessible name of the trigger when it must say more than its visible text. */
  readonly accessibleLabel?: string;
  /** Content of the panel. Receives `close` to shut it after an action. */
  readonly children: (close: () => void) => ReactNode;
  readonly className?: string;
}

/**
 * A button that opens a panel under it. The panel closes with Escape (focus goes back to the
 * button), on a click outside, or when an action in it calls `close`.
 */
export function Popover({
  label,
  icon,
  iconOnly = false,
  variant = "ghost",
  align = "start",
  accessibleLabel,
  children,
  className,
}: PopoverProps) {
  const [isOpen, setIsOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelId = useId();

  useEffect(() => {
    if (!isOpen) {
      return undefined;
    }
    function handlePointerDown(event: PointerEvent) {
      if (event.target instanceof Node && rootRef.current?.contains(event.target) !== true) {
        setIsOpen(false);
      }
    }
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setIsOpen(false);
        triggerRef.current?.focus();
      }
    }
    document.addEventListener("pointerdown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [isOpen]);

  const close = () => {
    setIsOpen(false);
  };

  return (
    <div ref={rootRef} className={[styles["root"], className].filter(Boolean).join(" ")}>
      <Button
        ref={triggerRef}
        variant={variant}
        icon={icon}
        iconOnly={iconOnly}
        aria-label={accessibleLabel}
        aria-expanded={isOpen}
        aria-controls={panelId}
        onClick={() => {
          setIsOpen((open) => !open);
        }}
      >
        {label}
      </Button>
      {isOpen ? (
        <div id={panelId} className={`${styles["panel"]} ${styles[align]}`}>
          <div className={styles["frame"]}>{children(close)}</div>
        </div>
      ) : null}
    </div>
  );
}
