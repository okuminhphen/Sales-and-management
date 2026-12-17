import { forwardRef, type ButtonHTMLAttributes, type ReactNode } from "react";

import "./Button.scss";

export type ButtonVariant = "primary" | "secondary" | "ghost" | "danger";
export type ButtonSize = "sm" | "md" | "lg";

export type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  children: ReactNode;
  loading?: boolean;
  size?: ButtonSize;
  variant?: ButtonVariant;
};

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  {
    children,
    className,
    disabled = false,
    loading = false,
    size = "md",
    type = "button",
    variant = "primary",
    ...buttonProps
  },
  ref,
) {
  const classes = [
    "hs-button",
    `hs-button--${variant}`,
    `hs-button--${size}`,
    className,
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <button
      {...buttonProps}
      aria-busy={loading || undefined}
      className={classes}
      disabled={disabled || loading}
      ref={ref}
      type={type}
    >
      {loading && <span aria-hidden="true" className="hs-button__spinner" />}
      <span className="hs-button__label">{children}</span>
    </button>
  );
});
