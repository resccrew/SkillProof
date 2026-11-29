// Queues anti-fraud events client-side and hands them out in batches
// (server caps /api/session/events/ at 100 events per call).

export type FraudEvent = { type: string; ts: string; payload?: Record<string, unknown> };

export class EventBatcher {
  private queue: FraudEvent[] = [];

  constructor(private readonly maxPerFlush = 100) {}

  push(event: FraudEvent): void {
    this.queue.push(event);
  }

  get size(): number {
    return this.queue.length;
  }

  isEmpty(): boolean {
    return this.queue.length === 0;
  }

  /** Removes and returns up to maxPerFlush queued events, oldest first. */
  takeBatch(): FraudEvent[] {
    const batch = this.queue.slice(0, this.maxPerFlush);
    this.queue = this.queue.slice(this.maxPerFlush);
    return batch;
  }
}

/** Runs `flush` on a fixed interval; returns a stop function. */
export function scheduleFlush(flush: () => void, intervalMs: number): () => void {
  const id = setInterval(flush, intervalMs);
  return () => clearInterval(id);
}

/** Runs `flush` once right before the page unloads; returns a cleanup function. */
export function attachUnloadFlush(flush: () => void): () => void {
  const handler = () => flush();
  window.addEventListener("beforeunload", handler);
  window.addEventListener("pagehide", handler);
  return () => {
    window.removeEventListener("beforeunload", handler);
    window.removeEventListener("pagehide", handler);
  };
}
