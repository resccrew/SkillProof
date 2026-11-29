// Pure helpers for the server-driven countdown (see docs/API.md "Frontend flow").
// Time is always authoritative on the server; the client only interpolates
// between heartbeats/state reads using a wall-clock deadline.

export function formatClock(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const minutes = Math.floor(safe / 60);
  const seconds = safe % 60;
  return `${minutes}:${String(seconds).padStart(2, "0")}`;
}

export function deadlineFrom(timeLeftSeconds: number, now: number = Date.now()): number {
  return now + Math.max(0, timeLeftSeconds) * 1000;
}

export function secondsUntil(deadline: number, now: number = Date.now()): number {
  return Math.max(0, Math.ceil((deadline - now) / 1000));
}

export function progressPercent(answered: number, total: number): number {
  if (total <= 0) return 0;
  return Math.min(100, Math.max(0, Math.round((answered / total) * 100)));
}
