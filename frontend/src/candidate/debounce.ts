// Debounces the autosave PUT to /api/session/answers/{id}/ (800ms per docs/API.md).

export type Debounced<Args extends unknown[]> = {
  call: (...args: Args) => void;
  /** Runs the latest pending call immediately, if any. */
  flush: () => void;
  cancel: () => void;
};

export function debounce<Args extends unknown[]>(fn: (...args: Args) => void, delayMs: number): Debounced<Args> {
  let timer: ReturnType<typeof setTimeout> | null = null;
  let pendingArgs: Args | null = null;

  function call(...args: Args): void {
    pendingArgs = args;
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => {
      timer = null;
      const args2 = pendingArgs;
      pendingArgs = null;
      if (args2) fn(...args2);
    }, delayMs);
  }

  function flush(): void {
    if (timer) clearTimeout(timer);
    timer = null;
    const args = pendingArgs;
    pendingArgs = null;
    if (args) fn(...args);
  }

  function cancel(): void {
    if (timer) clearTimeout(timer);
    timer = null;
    pendingArgs = null;
  }

  return { call, flush, cancel };
}
