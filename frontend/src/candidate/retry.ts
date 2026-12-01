// Generic retry/backoff for the video upload PUT (docs/API.md "Frontend":
// "upload to upload_url with up to 3 retries (exponential backoff)"). Kept
// independent of fetch so it can be unit tested without real timers or a
// network: callers inject the attempt function and (in tests) a fake sleep.

export function backoffDelayMs(attempt: number, baseMs = 500, maxMs = 4000): number {
  return Math.min(maxMs, baseMs * 2 ** attempt);
}

export type Attempt = { ok: boolean; status?: number };
export type RetryResult = Attempt & { attempts: number };

export type RetryOptions = {
  maxRetries?: number;
  baseMs?: number;
  maxMs?: number;
  sleep?: (ms: number) => Promise<void>;
};

const realSleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

export async function withRetry(attempt: () => Promise<Attempt>, opts: RetryOptions = {}): Promise<RetryResult> {
  const maxRetries = opts.maxRetries ?? 3;
  const baseMs = opts.baseMs ?? 500;
  const maxMs = opts.maxMs ?? 4000;
  const sleep = opts.sleep ?? realSleep;

  let last: Attempt = { ok: false };
  for (let i = 0; i <= maxRetries; i++) {
    last = await attempt();
    if (last.ok) return { ...last, attempts: i + 1 };
    if (i < maxRetries) await sleep(backoffDelayMs(i, baseMs, maxMs));
  }
  return { ...last, attempts: maxRetries + 1 };
}
