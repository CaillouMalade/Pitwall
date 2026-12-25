// The hours around a session as columns: the plan, then what the forecasts say
// for each hour. It only arranges what is known; it never advises a stop, tyres
// or a set-up.

import type { ArrivalWindow } from "./rain-outlook.ts";
import type { Session } from "./sessions.ts";
import { combineWindow, type CombinedWindow } from "./stats.ts";
import type { ForecastPoint } from "./types.ts";
import { COMPASS_SECTORS, type DirectionVote } from "./wind.ts";
import { HOUR, windowStart } from "./windows.ts";

/** How far the timeline reaches on either side of the session. */
export const TIMELINE_BUFFER = 3 * HOUR;

export interface StrategyHour {
  time: number;
  window: CombinedWindow;
  /** Inferred: the main direction turned by 90° or more since the hour before. */
  windShift: boolean;
}

/** Neighbouring hours that say the same, as one wide cell. */
export interface Run {
  label: string;
  hours: number;
}

/** Enough centres, and most of them in the same sector. */
const clear = (vote: DirectionVote | null): vote is DirectionVote =>
  vote !== null && vote.of >= 3 && vote.agreeing / vote.of >= 2 / 3;

export function isWindShift(
  before: DirectionVote | null,
  after: DirectionVote | null,
): boolean {
  if (!clear(before) || !clear(after)) return false;
  const apart = Math.abs(
    COMPASS_SECTORS.indexOf(before.sector) -
      COMPASS_SECTORS.indexOf(after.sector),
  );
  // Two of the eight sectors are 90°; NW and N are neighbours.
  return Math.min(apart, 8 - apart) >= 2;
}

/** Every hour from 3 hours before the session to 3 after, also without a value. */
export function strategyHours(
  points: readonly ForecastPoint[],
  session: Pick<Session, "start" | "end">,
  centre: (source: string) => string,
): StrategyHour[] {
  const from = windowStart(session.start) - TIMELINE_BUFFER;
  const to = Math.ceil(session.end / HOUR) * HOUR + TIMELINE_BUFFER;
  const rows = new Map<number, ForecastPoint[]>();
  for (const point of points) {
    if (point.time < from || point.time >= to) continue;
    rows.set(point.time, [...(rows.get(point.time) ?? []), point]);
  }
  const hours: StrategyHour[] = [];
  for (let time = from; time < to; time += HOUR) {
    const window = combineWindow(time, rows.get(time) ?? [], centre);
    hours.push({
      time,
      window,
      windShift: isWindShift(
        hours.at(-1)?.window.direction ?? null,
        window.direction,
      ),
    });
  }
  return hours;
}

function runs(labels: readonly string[]): Run[] {
  const result: Run[] = [];
  for (const label of labels) {
    const last = result.at(-1);
    if (last?.label === label) last.hours++;
    else result.push({ label, hours: 1 });
  }
  return result;
}

/** The sessions that touch each hour; "" where there is none. */
export function planRuns(
  hours: readonly { time: number }[],
  sessions: readonly Session[],
): Run[] {
  return runs(
    hours.map(({ time }) =>
      sessions
        .filter((item) => item.start < time + HOUR && item.end > time)
        .map((item) => item.name)
        .join(" / "),
    ),
  );
}

/** The hours in which the rain may start. */
export function arrivalRuns(
  hours: readonly { time: number }[],
  arrival: ArrivalWindow,
): Run[] {
  return runs(
    hours.map(({ time }) =>
      time >= arrival.from && time < arrival.to ? "May start" : "",
    ),
  );
}
