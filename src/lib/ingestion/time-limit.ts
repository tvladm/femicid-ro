import { createContext, Script } from "node:vm";

/**
 * A page, feed or sitemap can be written so that reading it takes minutes.
 * Timers cannot interrupt a running loop or regular expression, so one such
 * page would hold the whole run until the hosting platform stops it. Node's
 * vm module can interrupt it, also inside functions defined out here.
 */
export class TimeLimitError extends Error {
  constructor() {
    super("Conținutul este prea complicat și nu a putut fi citit la timp.");
    this.name = "TimeLimitError";
  }
}

const sandbox: { run: (() => unknown) | null } = { run: null };
const context = createContext(sandbox);
const call = new Script("run()");

/** Runs synchronous work for at most `ms` milliseconds; throws TimeLimitError after that. */
export function withTimeLimit<T>(ms: number, run: () => T): T {
  sandbox.run = run;
  try {
    return call.runInContext(context, { timeout: ms }) as T;
  } catch (error) {
    if ((error as { code?: unknown } | null)?.code === "ERR_SCRIPT_EXECUTION_TIMEOUT") throw new TimeLimitError();
    throw error;
  } finally {
    sandbox.run = null;
  }
}
