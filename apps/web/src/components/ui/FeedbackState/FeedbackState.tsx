import { useId, type ReactNode } from "react";

import "./FeedbackState.scss";

export type FeedbackKind = "loading" | "empty" | "error";
export type FeedbackHeadingLevel = 2 | 3 | 4 | 5 | 6;

export type FeedbackStateProps = {
  action?: ReactNode;
  className?: string;
  headingLevel?: FeedbackHeadingLevel;
  message: string;
  state: FeedbackKind;
  title: string;
};

export function FeedbackState({
  action,
  className,
  headingLevel = 2,
  message,
  state,
  title,
}: FeedbackStateProps) {
  const titleId = useId();
  const Heading = `h${headingLevel}` as const;
  const isError = state === "error";
  const isLoading = state === "loading";
  const classes = ["hs-feedback-state", `hs-feedback-state--${state}`, className]
    .filter(Boolean)
    .join(" ");

  return (
    <div
      aria-busy={isLoading || undefined}
      aria-labelledby={titleId}
      aria-live={isError ? "assertive" : "polite"}
      className={classes}
      role={isError ? "alert" : "status"}
    >
      {isLoading && (
        <span aria-hidden="true" className="hs-feedback-state__spinner" />
      )}
      <Heading className="hs-feedback-state__title" id={titleId}>
        {title}
      </Heading>
      <p className="hs-feedback-state__message">{message}</p>
      {action && <div className="hs-feedback-state__action">{action}</div>}
    </div>
  );
}
