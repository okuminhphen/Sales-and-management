const ACTIVITY_EVENTS = ["pointerdown", "keydown", "wheel", "touchstart"] as const;

let lastActivityAt = Date.now();
let listening = false;

const recordActivity = () => {
  lastActivityAt = Date.now();
};

const attach = () => {
  if (listening || typeof window === "undefined") return;
  listening = true;
  for (const eventName of ACTIVITY_EVENTS) {
    window.addEventListener(eventName, recordActivity, { passive: true });
  }
};

attach();

export const lastUserActivityAt = (): number => lastActivityAt;
export const idleDurationMs = (now = Date.now()): number => Math.max(0, now - lastActivityAt);
export const resetUserActivity = (now = Date.now()): void => {
  lastActivityAt = now;
};
