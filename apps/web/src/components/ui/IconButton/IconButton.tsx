import { forwardRef, type ButtonHTMLAttributes, type ReactNode } from "react";

import "./IconButton.scss";

export type IconButtonSize = "sm" | "md" | "lg";

export type IconButtonProps = Omit<
  ButtonHTMLAttributes<HTMLButtonElement>,
  "aria-label" | "children"
> & {
  children: ReactNode;
  label: string;
  size?: IconButtonSize;
};

export const IconButton = forwardRef<HTMLButtonElement, IconButtonProps>(
  function IconButton(
    {
      children,
      className,
      label,
      size = "md",
      type = "button",
      ...buttonProps
    },
    ref,
  ) {
  const classes = ["hs-icon-button", `hs-icon-button--${size}`, className]
    .filter(Boolean)
    .join(" ");

  return (
    <button
      {...buttonProps}
      aria-label={label}
      className={classes}
      ref={ref}
      type={type}
    >
      <span aria-hidden="true" className="hs-icon-button__icon">
        {children}
      </span>
    </button>
  );
  },
);
