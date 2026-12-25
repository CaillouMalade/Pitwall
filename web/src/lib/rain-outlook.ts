// When rain may arrive in a session, from the forecasts that are already loaded.
// It makes no request, and it says nothing about the track surface: no source
// here measures whether a track is wet. docs/METHOD.md explains the limits.

import { formatClock, formatWeekday } from "./format.ts";
import type { Freshness } from "./freshness.ts";
import { hourlyRainFor } from "./sources.ts";
import {
  centreRain,
  hoursOf,
  MIN_FOR_RANGE,
  RAIN_THRESHOLD_MM,
  rainByCentre,
  rainSign,
  rainVotes,
  type RainVotes,
} from "./stats.ts";
import type { ForecastPoint } from "./types.ts";
import { HOUR, windowStart } from "./windows.ts";
import { localDay, zoneName, zoneOffset } from "./zone.ts";

/** "expect" and "watch" raise an alert; "none" is a forecast of no rain. */
export type RainLevel = "expect" | "watch" | "none" | "unknown";

/** Fewer centres than this support neither "no rain" nor a time. */
export const MIN_CENTRES = MIN_FOR_RANGE;
/** From this share of the centres, rain is expected rather than possible. */
const EXPECT_SHARE = 2 / 3;
/** Starts further apart than this are no useful time. */
export const MAX_ARRIVAL_SPAN = 4 * HOUR;
/** How far back "before" looks. */
export const RECENT_HOURS = 3;

export function rainLevel(votes: RainVotes): RainLevel {
  if (votes.rainVoters < MIN_CENTRES)
    return votes.rainVotes > 0 ? "watch" : "unknown";
  const sign = rainSign(votes);
  if (sign === "rain")
    return votes.rainVotes / votes.rainVoters >= EXPECT_SHARE
      ? "expect"
      : "watch";
  return sign === "dry" ? "none" : "unknown";
}

/** From the start of the earliest first wet hour to the end of the latest. */
export interface ArrivalWindow {
  from: number;
  to: number;
  /** How many centres it rests on. */
  centres: number;
}

/**
 * When the rain may start between `start` and `end`, or null when the forecasts
 * do not support a time. A centre gives a time only from sources whose own
 * steps are an hour long, and only when the hour before is known to be dry.
 */
export function arrivalWindow(
  points: readonly ForecastPoint[],
  start: number,
  end: number,
  fetchedAt: number,
  centre: (source: string) => string,
): ArrivalWindow | null {
  const wet = new Set(
    centreRain(points, start, end, centre)
      .filter((row) => row.verdict === "wet")
      .map((row) => row.centre),
  );
  const hourly = rainByCentre(
    points.filter(
      (point) =>
        point.time + HOUR <= fetchedAt + hourlyRainFor(point.source) * HOUR,
    ),
    centre,
  );
  const starts: number[] = [];
  for (const [name, rain] of hourly) {
    if (!wet.has(name)) continue;
    const first = hoursOf(start, end).find(
      (time) => (rain.get(time) ?? 0) >= RAIN_THRESHOLD_MM,
    );
    if (first === undefined) continue;
    const before = rain.get(first - HOUR);
    if (before !== undefined && before < RAIN_THRESHOLD_MM) starts.push(first);
  }
  if (starts.length < MIN_CENTRES || starts.length * 2 < wet.size) return null;
  const from = Math.min(...starts);
  const to = Math.max(...starts) + HOUR;
  return to - from > MAX_ARRIVAL_SPAN
    ? null
    : { from, to, centres: starts.length };
}

/** What was forecast for the hours before the session, or before now. */
export type RecentRain = "rain" | "none" | "unclear";

export function recentRain(
  points: readonly ForecastPoint[],
  before: number,
  centre: (source: string) => string,
): RecentRain {
  const centres = [...rainByCentre(points, centre).values()];
  const hours = Array.from(
    { length: RECENT_HOURS },
    (_, i) => before - (RECENT_HOURS - i) * HOUR,
  ).map((time) => {
    const known = centres
      .map((rain) => rain.get(time))
      .filter((rain) => rain !== undefined);
    return {
      known: known.length,
      wet: known.filter((rain) => rain >= RAIN_THRESHOLD_MM).length,
    };
  });
  if (hours.some(({ known, wet }) => known >= MIN_CENTRES && wet * 2 >= known))
    return "rain";
  return hours.every(({ known, wet }) => known >= MIN_CENTRES && wet === 0)
    ? "none"
    : "unclear";
}

export interface RainOutlook {
  /** The hours it is about: what is left of the session. */
  from: number;
  to: number;
  /** True once the session has started. */
  underWay: boolean;
  votes: RainVotes;
  level: RainLevel;
  arrival: ArrivalWindow | null;
  /** True when at least half of the wet centres have rain in the first hour. */
  fromStart: boolean;
  recent: RecentRain;
  freshness: Freshness;
  fetchedAt: number;
}

/** Null once the session is over. */
export function rainOutlook(
  points: readonly ForecastPoint[],
  session: { start: number; end: number },
  now: number,
  fetchedAt: number,
  age: Freshness,
  centre: (source: string) => string,
): RainOutlook | null {
  if (session.end <= now) return null;
  const from = Math.max(windowStart(session.start), windowStart(now));
  const to = session.end;
  const rows = centreRain(points, from, to, centre);
  const votes = rainVotes(rows);
  const level = rainLevel(votes);
  const wet = rows.filter((row) => row.verdict === "wet");
  return {
    from,
    to,
    underWay: session.start <= now,
    votes,
    // An older forecast can still warn, but no longer says that rain is
    // expected; one that is too old says nothing.
    level:
      age === "expired"
        ? "unknown"
        : age === "stale" && level === "expect"
          ? "watch"
          : level,
    arrival:
      age === "expired"
        ? null
        : arrivalWindow(points, from, to, fetchedAt, centre),
    fromStart:
      wet.length > 0 &&
      wet.filter((row) => row.firstWet === from).length * 2 >= wet.length,
    recent: recentRain(points, from, centre),
    freshness: age,
    fetchedAt,
  };
}

export const isAlert = (outlook: RainOutlook | null): outlook is RainOutlook =>
  outlook?.level === "expect" || outlook?.level === "watch";

// The words, kept here so that every screen says the same.

export function levelText(outlook: RainOutlook): string {
  if (outlook.freshness === "expired")
    return "Forecast too old for a rain alert";
  switch (outlook.level) {
    case "expect":
      return "Rain expected";
    case "watch":
      return "Rain possible";
    case "none":
      return "Most centres stay dry";
    default:
      return "Too little rain data to say";
  }
}

/** "6 of 9 centres expect rain, 2 dry, 1 incomplete" */
export function votesText(votes: RainVotes): string {
  const { rainVotes: wet, rainVoters: of, rainIncomplete: incomplete } = votes;
  if (of === 0) return "No centre gives rain for this session";
  return [
    `${wet} of ${of} centre${of === 1 ? "" : "s"} expect${wet === 1 ? "s" : ""} rain`,
    `${of - wet - incomplete} dry`,
    ...(incomplete ? [`${incomplete} incomplete`] : []),
  ].join(", ");
}

/**
 * "14:00 and 16:00" on the track's clock, with the day when it is not that of
 * `reference`, and the zone's name when the clocks change in between.
 */
export function betweenText(
  from: number,
  to: number,
  reference: number,
  zone: string,
): string {
  const changes = zoneOffset(from, zone) !== zoneOffset(to, zone);
  const show = (time: number) =>
    [
      ...(localDay(time, zone) === localDay(reference, zone)
        ? []
        : [formatWeekday(time, zone)]),
      formatClock(time, zone),
      ...(changes ? [zoneName(time, zone)] : []),
    ].join(" ");
  return `${show(from)} and ${show(to)}`;
}

/** When the rain may start, or why there is no time. Null without any rain. */
export function arrivalText(outlook: RainOutlook, zone: string): string | null {
  const { votes, arrival, fromStart, from, underWay, freshness } = outlook;
  if (votes.rainVotes === 0 || freshness === "expired") return null;
  if (arrival)
    return `May start between ${betweenText(arrival.from, arrival.to, from, zone)} (${arrival.centres} centres)`;
  if (fromStart)
    return underWay
      ? "Rain is forecast for the current hour"
      : "Rain is forecast from the first hour of the session";
  return "Start time unclear: the forecasts are too far apart or too coarse";
}

export function recentText(outlook: RainOutlook): string {
  const before = outlook.underWay
    ? `the ${RECENT_HOURS} hours before now`
    : `the ${RECENT_HOURS} hours before the start`;
  switch (outlook.recent) {
    case "rain":
      return `Rain forecast in ${before}`;
    case "none":
      return `No rain forecast in ${before}`;
    default:
      return `Not clear whether rain was forecast in ${before}`;
  }
}
