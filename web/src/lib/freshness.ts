// How old a forecast on screen may be before the page says so, or stops
// drawing conclusions from it. Both limits are choices of this app.

import { HOUR } from "./windows.ts";

export type Freshness = "fresh" | "stale" | "expired";

/** Up to this old a forecast is shown as it is. */
export const FRESH_FOR = 3 * HOUR;
/** Older than this it gives no rain alert and no sun or rain sign. */
export const USABLE_FOR = 12 * HOUR;
/** A computer's clock may be corrected a little after a forecast was fetched. */
const CLOCK_SLACK = HOUR / 12;

export function freshness(fetchedAt: number, now: number): Freshness {
  const age = now - fetchedAt;
  // Not a time, or well in the future: do not trust it.
  if (!Number.isFinite(age) || age < -CLOCK_SLACK) return "expired";
  if (age <= FRESH_FOR) return "fresh";
  return age <= USABLE_FOR ? "stale" : "expired";
}
