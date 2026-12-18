import { useId, type ElementType, type ReactNode } from "react";

interface WorkspaceRegionProps {
  /** Landmark element that wraps the region. */
  readonly as: Extract<ElementType, "aside" | "main" | "section">;
  readonly title: string;
  /** Hides the title visually while keeping it available to assistive technology. */
  readonly isTitleVisuallyHidden?: boolean;
  readonly className?: string;
  readonly children?: ReactNode;
}

export function WorkspaceRegion({
  as: Element,
  title,
  isTitleVisuallyHidden = false,
  className = "",
  children,
}: WorkspaceRegionProps) {
  const titleId = useId();
  const titleClassName = isTitleVisuallyHidden
    ? "sr-only"
    : "label-mono px-4 pt-4 pb-3 text-content-muted";

  return (
    <Element aria-labelledby={titleId} className={className}>
      <h2 id={titleId} className={titleClassName}>
        {title}
      </h2>
      {children}
    </Element>
  );
}
