import { useRef, type HTMLAttributes, type MouseEvent, type ReactNode } from "react";

interface SpotlightCardProps extends HTMLAttributes<HTMLDivElement> {
  children: ReactNode;
}

export const SpotlightCard = ({
  children,
  className = "",
  onMouseMove,
  ...rest
}: SpotlightCardProps) => {
  const ref = useRef<HTMLDivElement>(null);

  const handleMove = (event: MouseEvent<HTMLDivElement>) => {
    const node = ref.current;
    if (node) {
      const rect = node.getBoundingClientRect();
      node.style.setProperty("--spot-x", `${event.clientX - rect.left}px`);
      node.style.setProperty("--spot-y", `${event.clientY - rect.top}px`);
    }
    onMouseMove?.(event);
  };

  return (
    <div
      className={`hs-spotlight ${className}`}
      onMouseMove={handleMove}
      ref={ref}
      {...rest}
    >
      {children}
    </div>
  );
};
