import { isAxiosError } from "axios";
import { useEffect, useRef, useState } from "react";
import { designs, studioError, type DesignRequest, type DesignSession } from "../../services/storeStudio";

export const isRunning = (session: DesignSession | null | undefined): boolean =>
  session?.run?.status === "queued" || session?.run?.status === "running";

const firstWait = 1_000;
const longestWait = 5_000;

/** The proposals of one shop, kept by the server. Leaving the screen stops the questions and not the assistant. */
export function useDesignSession(storeId: string, first?: DesignSession) {
  /** Undefined while the server has not said whether a session is open. */
  const [session, setSession] = useState<DesignSession | null | undefined>(first);
  const [problem, setProblem] = useState<ReturnType<typeof studioError>>();
  const [busy, setBusy] = useState(false);
  const [lost, setLost] = useState(false);
  const life = useRef(new AbortController());
  const working = useRef(false);
  const intent = useRef<{ input: string; key: string } | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    life.current = controller;
    working.current = false;
    if (!first) designs.latest(storeId, controller.signal).then(
      (found) => { if (!controller.signal.aborted) setSession(found); },
      (cause: unknown) => { if (!controller.signal.aborted) { setProblem(studioError(cause)); setSession(null); } });
    return () => controller.abort();
  }, [storeId]);

  const sessionId = session?.sessionId;
  const runId = session?.run?.runId;
  const running = isRunning(session);
  useEffect(() => {
    if (!running || !sessionId) return;
    const controller = new AbortController();
    let wait = firstWait;
    let timer = window.setTimeout(look, wait);
    async function look() {
      try {
        const next = await designs.read(storeId, sessionId!, controller.signal);
        if (controller.signal.aborted) return;
        setLost(false);
        setSession(next);
        if (!isRunning(next)) return;
      } catch (cause) {
        if (controller.signal.aborted) return;
        const { code, message, details } = studioError(cause);
        const status = isAxiosError(cause) ? cause.response?.status : undefined;
        if (status === 401 || status === 403 || (code && ["SESSION_NOT_FOUND", "SESSION_CLOSED", "STORE_NOT_FOUND", "STORE_SUSPENDED", "UNAUTHENTICATED", "UNAUTHORIZED", "FORBIDDEN"].includes(code))) {
          setProblem({ code, message, details });
          setSession(null);
          return;
        }
        // The assistant works on without this page, so only the question is asked again.
        setLost(true);
      }
      wait = Math.min(longestWait, wait * 1.5);
      timer = window.setTimeout(look, wait);
    }
    return () => { controller.abort(); window.clearTimeout(timer); setLost(false); };
  }, [storeId, sessionId, runId, running]);

  async function run(work: (signal: AbortSignal) => Promise<DesignSession | null>): Promise<boolean> {
    if (working.current) return false;
    const { signal } = life.current;
    working.current = true;
    setBusy(true);
    setProblem(undefined);
    try {
      const next = await work(signal);
      if (signal.aborted) return false;
      setSession(next);
      return true;
    } catch (cause) {
      if (signal.aborted) return false;
      const refused = studioError(cause);
      setProblem(refused);
      if (refused.code === "SESSION_CLOSED" || refused.code === "SESSION_NOT_FOUND") setSession(null);
      return false;
    } finally {
      if (!signal.aborted) { working.current = false; setBusy(false); }
    }
  }
  /** The same request keeps its key, so sending it again after a lost answer starts one run. */
  const keyOf = (input: unknown): string => {
    const text = JSON.stringify(input);
    if (intent.current?.input !== text) intent.current = { input: text, key: crypto.randomUUID() };
    return intent.current.key;
  };

  return {
    session, problem, busy, lost, running,
    /** Opens a session on a saved version, or asks within the one that is open. */
    ask: (request: DesignRequest, expectedVersion: string, within?: string) => run(async (signal) => {
      const key = keyOf([request, expectedVersion, within, session?.candidates.length]);
      const id = within ? await designs.ask(storeId, within, request, key, signal)
        : await designs.open(storeId, { expectedVersion, description: request.kind === "options" ? request.description : request.instruction }, key, signal);
      const next = await designs.read(storeId, id, signal);
      intent.current = null;
      return next;
    }),
    cancel: () => run((signal) => designs.cancel(storeId, sessionId!, runId!, signal)),
    discard: () => run(async (signal) => { await designs.discard(storeId, sessionId!, signal); return null; }),
  };
}
