import type { ButtonHTMLAttributes, ReactNode, Ref } from "react";
import type { PixelIconName } from "../icons/pixel-icons";
import styles from "./Button.module.css";
import { PixelIcon } from "./PixelIcon";

export type ButtonVariant = "primary" | "secondary" | "ghost" | "danger" | "shell";
export type ButtonSize = "sm" | "md";

interface ButtonProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, "children"> {
  readonly variant?: ButtonVariant;
  readonly size?: ButtonSize;
  readonly icon?: PixelIconName | undefined;
  /**
   * The text of the button. With `iconOnly` it is not shown but still names the button, so a
   * button is never left without a name.
   */
  readonly children: ReactNode;
  readonly iconOnly?: boolean;
  readonly ref?: Ref<HTMLButtonElement>;
}

const ICON_SIZE: Readonly<Record<ButtonSize, number>> = { sm: 12, md: 16 };

/** A button with pixel corners. `type` defaults to "button" so it never submits a form by accident. */
export function Button({
  variant = "secondary",
  size = "md",
  icon,
  iconOnly = false,
  children,
  className,
  type = "button",
  ref,
  ...rest
}: ButtonProps) {
  const classNames = [
    styles["button"],
    styles[size],
    styles[variant],
    iconOnly ? styles["iconOnly"] : undefined,
    className,
  ]
    .filter((name) => name !== undefined)
    .join(" ");

  return (
    <button ref={ref} type={type} className={classNames} {...rest}>
      {icon === undefined ? null : <PixelIcon name={icon} size={ICON_SIZE[size]} />}
      {iconOnly ? <span className={styles["visuallyHidden"]}>{children}</span> : children}
    </button>
  );
}
