import type { HTMLAttributes, ReactNode } from "react";

import "./StatusBadge.scss";

export type UiStatus = "neutral" | "info" | "success" | "warning" | "danger";

export type StatusBadgeProps = Omit<
  HTMLAttributes<HTMLSpanElement>,
  "children"
> & {
  children: string;
  icon?: ReactNode;
  status?: UiStatus;
};

export function StatusBadge({
  children,
  className,
  icon,
  status = "neutral",
  ...badgeProps
}: StatusBadgeProps) {
  const classes = ["hs-status-badge", `hs-status-badge--${status}`, className]
    .filter(Boolean)
    .join(" ");

  return (
    <span {...badgeProps} className={classes}>
      {icon && (
        <span aria-hidden="true" className="hs-status-badge__icon">
          {icon}
        </span>
      )}
      <span>{children}</span>
    </span>
  );
}
