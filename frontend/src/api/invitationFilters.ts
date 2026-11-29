// Status-filter logic for the invitations screens, extracted so it is
// unit-testable independently of the page components and the ?status= query param.
import type { Invitation, InvitationStatus } from "./assessments";

/** Order shown in the status filter chips; "" means "all statuses". */
export const STATUS_FILTERS: (InvitationStatus | "")[] = [
  "",
  "invited",
  "started",
  "submitted",
  "interrupted",
  "expired",
];

/** Client-side guard: keeps only invitations matching `status` ("" = no filter). */
export function filterByStatus(items: Invitation[], status: InvitationStatus | ""): Invitation[] {
  if (!status) return items;
  return items.filter((item) => item.status === status);
}
