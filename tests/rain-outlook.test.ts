// Rain that is missing, partly missing or really 0.0 mm, when it may arrive, and
// the timeline around a session. All forecasts here are invented.

import assert from "node:assert/strict";
import { test } from "node:test";
import { rainText, rainVerdict } from "../web/src/lib/dashboard.ts";
import { freshness, FRESH_FOR, USABLE_FOR } from "../web/src/lib/freshness.ts";
import {
  arrivalText,
  arrivalWindow,
  betweenText,
  isAlert,
  levelText,
  rainLevel,
  rainOutlook,
  recentRain,
  recentText,
  votesText,
} from "../web/src/lib/rain-outlook.ts";
import { centreOf, hourlyRainFor, SOURCES } from "../web/src/lib/sources.ts";
import {
  centreRain,
  combinePeriod,
  confidence,
  rainGrade,
  rainSign,
  rainVotes,
  type RainVotes,
} from "../web/src/lib/stats.ts";
import {
  arrivalRuns,
  isWindShift,
  planRuns,
  strategyHours,
} from "../web/src/lib/strategy.ts";
import type { ForecastPoint } from "../web/src/lib/types.ts";
import { ELAPSED_HOURS, withElapsedHours } from "../web/src/lib/windows.ts";
import { utc } from "./helpers.ts";

const HOUR = 3_600_000;
const START = utc(2026, 11, 20, 13);
const FETCHED = utc(2026, 11, 20, 6);
// Six centres whose rain comes in steps of an hour.
const HOURLY = [
  "noaa-gfs",
  "dwd-icon",
  "ukmo",
  "meteofrance",
  "met-norway",
  "dmi-harmonie",
];
const SESSION = { name: "Race", start: START, end: START + 3 * HOUR };

/** One source's rain per hour, from `from`; undefined leaves the hour out. */
const rain = (
  source: string,
  values: (number | null | undefined)[],
  from = START,
): ForecastPoint[] =>
  values.flatMap((value, i) =>
    value === undefined
      ? []
      : [
          {
            source,
            time: from + i * HOUR,
            temperature: 12,
            windSpeed: 4,
            windDeg: 225,
            rain: value,
          },
        ],
  );
const votes = (wet: number, of: number, incomplete = 0): RainVotes => ({
  rainVotes: wet,
  rainVoters: of,
  rainIncomplete: incomplete,
});
const outlook = (
  points: ForecastPoint[],
  now = FETCHED,
  fetchedAt = FETCHED,
  session = SESSION,
) =>
  rainOutlook(
    points,
    session,
    now,
    fetchedAt,
    freshness(fetchedAt, now),
    centreOf,
  );

// Missing, partial and real zeros

test("a centre that misses an hour is incomplete, not dry", () => {
  const points = [
    ...rain("noaa-gfs", [0, 0, 0]),
    ...rain("dwd-icon", [0, null, 0]),
    ...rain("ukmo", [undefined, 0, 0]),
    ...rain("jma", [null, null, null]),
    // One known wet hour is enough, whatever is missing.
    ...rain("cma-grapes", [null, 0.2, null]),
  ];
  const rows = centreRain(points, START, SESSION.end);
  assert.deepEqual(
    rows.map((row) => [row.centre, row.verdict]),
    [
      ["NOAA", "dry"],
      ["DWD", "incomplete"],
      ["Met Office", "incomplete"],
      ["CMA", "wet"],
    ],
  );
  assert.deepEqual(rainVotes(rows), votes(1, 4, 2));
});

test("two feeds of a centre fill each other's gaps, and share one vote", () => {
  const points = [
    ...rain("ecmwf-ifs", [0, null, 0]),
    ...rain("ecmwf-aifs", [null, 0, 0]),
  ];
  assert.deepEqual(rainVotes(centreRain(points, START, SESSION.end)), {
    ...votes(0, 1),
  });
});

test("a real 0.0 mm everywhere is dry", () => {
  const points = HOURLY.flatMap((source) => rain(source, [0, 0, 0]));
  const combined = combinePeriod(points, START, SESSION.end);
  assert.equal(combined.rain.value, 0);
  assert.equal(rainSign(combined), "dry");
  assert.equal(confidence(combined).rain, "high");
  assert.equal(
    rainVerdict(combined),
    "Dry: none of the 6 forecasting centres expects rain.",
  );
  assert.equal(rainText(combined), "0 of 6 expect rain");
});

test("rain that is missing never reads as dry", () => {
  // Every service lost the session's first hour.
  const partial = combinePeriod(
    HOURLY.flatMap((source) => rain(source, [undefined, 0, 0])),
    START,
    SESSION.end,
  );
  assert.equal(partial.rain.value, null);
  assert.equal(partial.rainVoters, 6);
  assert.equal(rainSign(partial), "unknown");
  assert.equal(confidence(partial).rain, "unknown");
  assert.equal(
    rainVerdict(partial),
    "Too little rain data to call: 0 of 6 centres expect rain. 6 do not cover every hour.",
  );
  assert.equal(rainText(partial), "0 of 6 expect rain, 6 incomplete");
  const none = combinePeriod(
    HOURLY.flatMap((source) => rain(source, [null, null, null])),
    START,
    SESSION.end,
  );
  assert.equal(none.sources, 6);
  assert.equal(rainSign(none), "unknown");
  assert.equal(rainText(none), "No rain value");
  assert.match(rainVerdict(none), /^No forecast gives rain/);
});

test("one blank total among dry centres does not hide a dry session", () => {
  const combined = combinePeriod(
    [
      ...HOURLY.slice(1).flatMap((source) => rain(source, [0, 0, 0])),
      ...rain(HOURLY[0], [0, 0, null]),
    ],
    START,
    SESSION.end,
  );
  assert.equal(rainSign(combined), "dry");
  assert.equal(
    rainVerdict(combined),
    "Probably dry: 0 of 6 centres expect rain. 1 does not cover every hour.",
  );
});

test("a 24-hour race: four centres that end after 4 hours do not outvote two wet ones", () => {
  const long = (wetAt: number) =>
    Array.from({ length: 24 }, (_, i) => (i === wetAt ? 1 : 0));
  const points = [
    ...rain("noaa-gfs", long(15)),
    ...rain("ecmwf-ifs", long(18)),
    ...["ukmo", "dwd-icon", "meteofrance", "dmi-harmonie"].flatMap((source) =>
      rain(source, [0, 0, 0, 0]),
    ),
  ];
  const combined = combinePeriod(points, START, START + 24 * HOUR);
  assert.deepEqual(
    [combined.rainVotes, combined.rainVoters, combined.rainIncomplete],
    [2, 6, 4],
  );
  assert.equal(rainSign(combined), "unknown");
  assert.equal(rainLevel(combined), "unknown");
  assert.equal(confidence(combined).rain, "unknown");
  assert.match(rainVerdict(combined), /^Too little rain data/);
});

test("signs, levels and grades at their limits", () => {
  assert.equal(rainSign(votes(0, 0)), "unknown");
  assert.equal(rainSign(votes(3, 9)), "dry");
  assert.equal(rainSign(votes(4, 9)), "rain");
  assert.equal(rainSign(votes(3, 9, 1)), "unknown");
  assert.equal(rainLevel(votes(6, 9)), "expect");
  assert.equal(rainLevel(votes(5, 9)), "watch");
  assert.equal(rainLevel(votes(0, 9)), "none");
  // Two centres can warn, but cannot promise a dry session.
  assert.equal(rainLevel(votes(1, 2)), "watch");
  assert.equal(rainLevel(votes(0, 2)), "unknown");
  assert.equal(rainGrade(votes(0, 2)), "medium");
  assert.equal(rainGrade(votes(0, 1)), "unknown");
  assert.equal(rainGrade(votes(9, 9)), "high");
  assert.equal(rainGrade(votes(5, 9)), "low");
  assert.equal(rainGrade(votes(3, 9, 3)), "low");
});

test("losing hours never turns a session dry, or raises its alert", () => {
  const rank = { none: 0, unknown: 0, watch: 1, expect: 2 };
  for (let wet = 0; wet <= 8; wet++)
    for (let incomplete = 0; wet + incomplete < 8; incomplete++) {
      const before = votes(wet, 8, incomplete);
      const after = votes(wet, 8, incomplete + 1);
      assert.ok(rank[rainLevel(after)] <= rank[rainLevel(before)]);
      if (rainSign(before) !== "dry") assert.notEqual(rainSign(after), "dry");
    }
});

test("a refresh during a session keeps the hours that have passed", () => {
  const now = START + 1.5 * HOUR;
  const earlier = rain("ukmo", [2, 0.5, 0, 0], START - HOUR);
  // The new answer starts at the current hour, and changed its mind about it.
  const fresh = rain("ukmo", [0.4, 0], START + HOUR);
  const points = withElapsedHours(fresh, earlier, now);
  assert.deepEqual(
    points.map((point) => [(point.time - START) / HOUR, point.rain]),
    [
      [-1, 2],
      [0, 0.5],
      [1, 0.4],
      [2, 0],
    ],
  );
  const combined = combinePeriod(points, START, SESSION.end);
  assert.ok(Math.abs(combined.rain.value! - 0.9) < 1e-9);
  assert.equal(combined.rainIncomplete, 0);
  // Without them the total was lost.
  assert.equal(combinePeriod(fresh, START, SESSION.end).rain.value, null);
  // Not for ever, and never an hour still to come.
  const old = rain("ukmo", [1], START - (ELAPSED_HOURS + 1) * HOUR);
  const ahead = rain("ukmo", [9], START + 5 * HOUR);
  assert.deepEqual(withElapsedHours([], [...old, ...ahead], START), []);
});

// How old a forecast is

test("freshness at its limits", () => {
  const now = START;
  assert.equal(freshness(now, now), "fresh");
  assert.equal(freshness(now - FRESH_FOR, now), "fresh");
  assert.equal(freshness(now - FRESH_FOR - 1, now), "stale");
  assert.equal(freshness(now - USABLE_FOR, now), "stale");
  assert.equal(freshness(now - USABLE_FOR - 1, now), "expired");
  assert.equal(freshness(now + 60_000, now), "fresh");
  assert.equal(freshness(now + HOUR, now), "expired");
  assert.equal(freshness(Number.NaN, now), "expired");
});

test("an ageing forecast warns less, one that is too old not at all", () => {
  const points = HOURLY.flatMap((source) =>
    rain(source, [0, 0, 1, 1], START - HOUR),
  );
  const fresh = outlook(points)!;
  assert.equal(fresh.level, "expect");
  assert.equal(levelText(fresh), "Rain expected");
  const stale = outlook(points, FETCHED + 4 * HOUR)!;
  assert.equal(stale.level, "watch");
  assert.equal(levelText(stale), "Rain possible");
  assert.ok(stale.arrival);
  const expired = outlook(points, FETCHED + 6 * HOUR, FETCHED - 7 * HOUR)!;
  assert.equal(expired.level, "unknown");
  assert.equal(expired.arrival, null);
  assert.equal(isAlert(expired), false);
  assert.equal(arrivalText(expired, "UTC"), null);
  assert.equal(levelText(expired), "Forecast too old for a rain alert");
});

// When rain may arrive

test("the arrival runs from the earliest start to the end of the latest", () => {
  const points = [
    ...rain("noaa-gfs", [0, 0.5, 0.5, 0.5], START - HOUR),
    ...rain("dwd-icon", [0, 0, 0.5, 0.5], START - HOUR),
    ...rain("ukmo", [0, 0, 0, 0.5], START - HOUR),
    ...rain("dmi-harmonie", [0, 0, 0, 0], START - HOUR),
  ];
  const result = outlook(points)!;
  assert.deepEqual(result.arrival, {
    from: START,
    to: START + 3 * HOUR,
    centres: 3,
  });
  assert.equal(result.level, "expect" /* 3 of 4 */);
  assert.equal(votesText(result.votes), "3 of 4 centres expect rain, 1 dry");
  // On the track's clock.
  assert.equal(
    arrivalText(result, "Europe/Brussels"),
    "May start between 14:00 and 17:00 (3 centres)",
  );
  assert.equal(
    arrivalText(result, "Asia/Kolkata"),
    "May start between 18:30 and 21:30 (3 centres)",
  );
});

test("no time when the forecasts do not support one", () => {
  const arrival = (points: ForecastPoint[], end = SESSION.end) =>
    arrivalWindow(points, START, end, FETCHED, centreOf);
  const at = (sources: string[], values: (number | null | undefined)[]) =>
    sources.flatMap((source) => rain(source, values, START - HOUR));
  const three = HOURLY.slice(0, 3);
  assert.ok(arrival(at(three, [0, 0, 1])));
  // Only two centres.
  assert.equal(arrival(at(three.slice(1), [0, 0, 1])), null);
  // The hour before is not known.
  assert.equal(arrival(at(three, [undefined, 1])), null);
  assert.equal(arrival(at(three, [0, null, 1])), null);
  // It is already raining.
  assert.equal(arrival(at(three, [1, 1, 1])), null);
  // Steps of 3 or 6 hours, or shared-out totals, cannot say the hour.
  assert.equal(
    arrival(at(["ecmwf-ifs", "nws", "jma", "eccc-gem"], [0, 0, 1])),
    null,
  );
  // More than half of the wet centres give no time.
  assert.equal(
    arrival([
      ...at(three, [0, 0, 1]),
      ...at(["ecmwf-ifs", "eccc-gem", "jma", "cma-grapes"], [0, 0, 1]),
    ]),
    null,
  );
  // Starts more than 4 hours apart.
  assert.equal(
    arrival(
      [
        ...at(["noaa-gfs"], [0, 1]),
        ...at(["dwd-icon"], [0, 0, 1]),
        ...at(["ukmo"], [0, 0, 0, 0, 0, 1]),
      ],
      START + 6 * HOUR,
    ),
    null,
  );
});

test("a centre's coarse feed votes, but only its hourly feed gives a time", () => {
  const points = [
    // ECMWF's own model spreads 3-hour steps; MET Norway's hours are its own.
    ...rain("ecmwf-ifs", [1, 1, 1, 1], START - HOUR),
    ...rain("met-norway", [0, 0, 1, 1], START - HOUR),
    ...rain("noaa-gfs", [0, 0, 1, 1], START - HOUR),
    ...rain("dwd-icon", [0, 0, 1, 1], START - HOUR),
  ];
  assert.deepEqual(
    arrivalWindow(points, START, SESSION.end, FETCHED, centreOf),
    { from: START + HOUR, to: START + 2 * HOUR, centres: 3 },
  );
});

test("a model gives no time beyond its own hourly steps", () => {
  assert.equal(hourlyRainFor("ecmwf-ifs"), 0);
  assert.equal(hourlyRainFor("nws"), 0);
  assert.equal(hourlyRainFor("something-new"), 0);
  for (const id of HOURLY) {
    assert.ok(SOURCES.some((source) => source.id === id));
    assert.ok(hourlyRainFor(id) > 0);
  }
  const points = ["noaa-gfs", "ukmo", "dwd-icon"].flatMap((source) =>
    rain(source, [0, 0, 1], START - HOUR),
  );
  const fetched = (hoursBefore: number) =>
    arrivalWindow(
      points,
      START,
      SESSION.end,
      START - hoursBefore * HOUR,
      centreOf,
    );
  assert.ok(fetched(24));
  // 3 days ahead the Met Office's steps are 3 hours.
  assert.equal(fetched(72), null);
});

test("rain from the first hour, and rain without a time", () => {
  const raining = outlook(
    HOURLY.flatMap((source) => rain(source, [1, 1, 1, 1], START - HOUR)),
  )!;
  assert.equal(raining.arrival, null);
  assert.equal(
    arrivalText(raining, "UTC"),
    "Rain is forecast from the first hour of the session",
  );
  const coarse = outlook(
    ["ecmwf-ifs", "jma", "eccc-gem"].flatMap((source) =>
      rain(source, [0, 0, 1, 1], START - HOUR),
    ),
  )!;
  assert.match(arrivalText(coarse, "UTC")!, /^Start time unclear/);
  const dry = outlook(HOURLY.flatMap((source) => rain(source, [0, 0, 0])))!;
  assert.equal(arrivalText(dry, "UTC"), null);
  assert.equal(levelText(dry), "Most centres stay dry");
});

test("a session under way looks at what is left of it, and ends", () => {
  // It rained in the first hour only.
  const points = HOURLY.flatMap((source) =>
    rain(source, [0, 1, 0, 0], START - HOUR),
  );
  const now = START + 1.2 * HOUR;
  const live = outlook(points, now, now)!;
  assert.equal(live.underWay, true);
  assert.equal(live.from, START + HOUR);
  assert.equal(live.level, "none");
  assert.equal(
    recentText({ ...live, recent: "rain" }),
    "Rain forecast in the 3 hours before now",
  );
  assert.equal(live.recent, "rain");
  // The whole session is still a wet one.
  assert.equal(rainSign(combinePeriod(points, START, SESSION.end)), "rain");
  assert.equal(outlook(points, SESSION.end, now), null);
  // It ends to the minute, also in the middle of an hour.
  const short = { ...SESSION, end: START + HOUR / 2 };
  assert.ok(outlook(points, START + HOUR / 4, now, short));
  assert.equal(outlook(points, START + HOUR / 2, now, short), null);
});

test("the hours before: rain, none, or not clear", () => {
  const before = (values: (number | null)[], sources = HOURLY) =>
    recentRain(
      sources.flatMap((source) => rain(source, values, START - 3 * HOUR)),
      START,
      centreOf,
    );
  assert.equal(before([0, 0, 0]), "none");
  assert.equal(before([0, 1, 0]), "rain");
  assert.equal(before([0, null, 0]), "unclear");
  assert.equal(before([0, 0, 0], HOURLY.slice(0, 2)), "unclear");
  assert.equal(recentRain([], START, centreOf), "unclear");
});

test("a period names its days, and its zones when the clocks change", () => {
  const zone = "Europe/Brussels";
  // Over midnight.
  const late = utc(2026, 11, 20, 22);
  assert.equal(
    betweenText(late, late + 2 * HOUR, late, zone),
    "23:00 and Sat 01:00",
  );
  // 25 October 2026: 02:00 to 03:00 happens twice.
  const autumn = utc(2026, 10, 25, 0);
  assert.equal(
    betweenText(autumn, autumn + HOUR, autumn, zone),
    "02:00 CEST and 02:00 CET",
  );
  // 14 March 2027 in New York: 01:00 is followed by 03:00.
  const spring = utc(2027, 3, 14, 6);
  assert.match(
    betweenText(spring, spring + HOUR, spring, "America/New_York"),
    /^01:00 \S+ and 03:00 \S+$/,
  );
});

// The timeline

test("the timeline has every hour, with or without a forecast", () => {
  const session = { start: START + HOUR / 2, end: START + 1.75 * HOUR };
  const hours = strategyHours(
    HOURLY.flatMap((source) => rain(source, [0, 1])),
    session,
    centreOf,
  );
  // 3 hours before the hour it starts in, 3 after the hour it ends in.
  assert.equal(hours[0].time, START - 3 * HOUR);
  assert.equal(hours.at(-1)!.time, START + 4 * HOUR);
  assert.equal(hours.length, 8);
  // No forecast is no value, not 0 mm.
  assert.equal(hours[0].window.rain.value, null);
  assert.equal(hours[0].window.rainVoters, 0);
  assert.equal(hours[3].window.rain.value, 0);
  assert.equal(hours[4].window.rainVotes, 6);
  // A 24-hour race.
  assert.equal(
    strategyHours([], { start: START, end: START + 24 * HOUR }, centreOf)
      .length,
    30,
  );
});

test("the plan and the arrival as wide cells", () => {
  const hours = Array.from({ length: 5 }, (_, i) => ({
    time: START + i * HOUR,
  }));
  assert.deepEqual(
    planRuns(hours, [
      { name: "FP1", start: START + HOUR, end: START + 2.5 * HOUR },
      { name: "FP2", start: START + 2.5 * HOUR, end: START + 4 * HOUR },
    ]),
    [
      { label: "", hours: 1 },
      { label: "FP1", hours: 1 },
      { label: "FP1 / FP2", hours: 1 },
      { label: "FP2", hours: 1 },
      { label: "", hours: 1 },
    ],
  );
  assert.deepEqual(
    arrivalRuns(hours, {
      from: START + HOUR,
      to: START + 3 * HOUR,
      centres: 3,
    }),
    [
      { label: "", hours: 1 },
      { label: "May start", hours: 2 },
      { label: "", hours: 2 },
    ],
  );
});

test("a wind shift needs 90° and most of three centres on both sides", () => {
  const vote = (
    sector: "N" | "NW" | "W" | "SW" | "E",
    agreeing = 3,
    of = 3,
  ) => ({
    sector,
    agreeing,
    of,
  });
  assert.equal(isWindShift(vote("SW"), vote("NW")), true);
  assert.equal(isWindShift(vote("N"), vote("W")), true);
  assert.equal(isWindShift(vote("NW"), vote("N")), false);
  assert.equal(isWindShift(vote("SW"), vote("SW")), false);
  assert.equal(isWindShift(vote("SW", 1), vote("NW")), false);
  assert.equal(isWindShift(vote("SW", 2, 2), vote("NW", 2, 2)), false);
  assert.equal(isWindShift(null, vote("E")), false);
});
