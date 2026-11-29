// Keeps the candidate session token in sessionStorage, keyed by the invite
// token from the URL, so a page reload can resume mid-test (docs/API.md:
// "Used for resume after a dropped connection").

const PREFIX = "skillproof.session.";

export function saveSessionToken(inviteToken: string, sessionToken: string): void {
  sessionStorage.setItem(PREFIX + inviteToken, sessionToken);
}

export function loadSessionToken(inviteToken: string): string | null {
  return sessionStorage.getItem(PREFIX + inviteToken);
}

export function clearSessionToken(inviteToken: string): void {
  sessionStorage.removeItem(PREFIX + inviteToken);
}
