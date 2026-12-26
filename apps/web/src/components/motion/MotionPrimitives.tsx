import type { HTMLAttributes } from "react";

export const MotionReveal = ({ className = "", ...props }: HTMLAttributes<HTMLDivElement>) => (
  <div className={("hs-motion-reveal " + className).trim()} {...props} />
);

export const TextRoll = ({ text }: { text: string }) => (
  <span className="hs-text-roll">
    <span className="hs-text-roll__primary">{text}</span>
    <span aria-hidden="true" className="hs-text-roll__clone">
      {text}
    </span>
  </span>
);
