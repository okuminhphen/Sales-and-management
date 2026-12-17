import * as TooltipPrimitive from "@radix-ui/react-tooltip";
import type { ReactElement, ReactNode } from "react";

import "./Tooltip.scss";

export type TooltipSide = "top" | "right" | "bottom" | "left";
export type TooltipAlign = "start" | "center" | "end";

export type TooltipProps = {
  align?: TooltipAlign;
  children: ReactElement;
  content: ReactNode;
  delayDuration?: number;
  disableHoverableContent?: boolean;
  onOpenChange?: (open: boolean) => void;
  side?: TooltipSide;
  skipDelayDuration?: number;
};

export function Tooltip({
  align = "center",
  children,
  content,
  delayDuration = 400,
  disableHoverableContent,
  onOpenChange,
  side = "top",
  skipDelayDuration,
}: TooltipProps) {
  return (
    <TooltipPrimitive.Provider
      delayDuration={delayDuration}
      disableHoverableContent={disableHoverableContent}
      skipDelayDuration={skipDelayDuration ?? (delayDuration === 0 ? 0 : 300)}
    >
      <TooltipPrimitive.Root onOpenChange={onOpenChange}>
        <TooltipPrimitive.Trigger asChild>{children}</TooltipPrimitive.Trigger>
        <TooltipPrimitive.Portal>
          <TooltipPrimitive.Content
            align={align}
            className="hs-tooltip"
            collisionPadding={8}
            side={side}
            sideOffset={8}
          >
            {content}
            <TooltipPrimitive.Arrow className="hs-tooltip__arrow" />
          </TooltipPrimitive.Content>
        </TooltipPrimitive.Portal>
      </TooltipPrimitive.Root>
    </TooltipPrimitive.Provider>
  );
}
