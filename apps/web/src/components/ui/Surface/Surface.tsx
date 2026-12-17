import type { HTMLAttributes, ReactNode } from "react";

import "./Surface.scss";

export type SurfaceElement = "article" | "aside" | "div" | "section";
export type SurfaceElevation = "none" | "raised" | "overlay";

export type SurfaceProps = HTMLAttributes<HTMLElement> & {
  as?: SurfaceElement;
  children: ReactNode;
  elevation?: SurfaceElevation;
};

export function Surface({
  as: Component = "div",
  children,
  className,
  elevation = "none",
  ...surfaceProps
}: SurfaceProps) {
  const classes = ["hs-surface", `hs-surface--${elevation}`, className]
    .filter(Boolean)
    .join(" ");

  return (
    <Component {...surfaceProps} className={classes}>
      {children}
    </Component>
  );
}
