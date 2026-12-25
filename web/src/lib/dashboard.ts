// Small helpers for the Weekend overview and Session dashboard pages.

import {
  centreOf,
  PROVIDER_LABELS,
  sourceLabel,
  sourceProvider,
} from "./sources.ts";
import {
  MIN_FOR_RANGE,
  rainSign,
  type CombinedWindow,
  type Confidence,
  type Estimate,
  type RainVotes,
} from "./stats.ts";
import type { ForecastPoint } from "./types.ts";
import { compassSector, type Sector } from "./wind.ts";
import { windowStart } from "./windows.ts";

/**
 * How far the centres are apart, as text: the 80% range from 3 centres, both
 * values with 2, and a plain statement with 1. `show` converts and rounds.
 * The screen calls it "Range"; docs/METHOD.md says which range it is.
 */
export function rangeText(
  value: Estimate,
  unit: string,
  show: (value: number) => string,
): string {
  const { values } = value;
  if (values.length === 0) return "No value";
  if (values.length === 1) return "One source";
  if (
    values.length < MIN_FOR_RANGE ||
    value.low === null ||
    value.high === null
  )
    return `${show(values[0])} and ${show(values[1])} ${unit}`;
  return `Range ${show(value.low)} to ${show(value.high)} ${unit}`;
}

const MEASURES = ["rain", "temperature", "wind"] as const;

/**
 * The overall grade with what it is about: "Forecasts disagree on temperature".
 * A dry session with a wide temperature range would otherwise just read "disagree".
 */
export function agreementText(
  grades: Record<(typeof MEASURES)[number] | "overall", Confidence>,
): string {
  const { overall } = grades;
  if (overall === "unknown") return "Too few forecasts";
  if (overall === "high") return "Forecasts agree";
  const apart = MEASURES.filter((measure) => grades[measure] === overall);
  const about = apart.length === MEASURES.length ? "" : apart.join(" and ");
  if (overall === "low")
    return about ? `Forecasts disagree on ${about}` : "Forecasts disagree";
  return about ? `Some spread in ${about}` : "Some spread";
}

/** "3 of 9 expect rain", and how many of the 9 miss some hours. */
export function rainText(window: RainVotes): string {
  if (window.rainVoters === 0) return "No rain value";
  const votes = `${window.rainVotes} of ${window.rainVoters} expect rain`;
  return window.rainIncomplete
    ? `${votes}, ${window.rainIncomplete} incomplete`
    : votes;
}

/** The headline of a session: what the centres' votes on rain add up to. */
export function rainVerdict(window: RainVotes): string {
  const { rainVotes: wet, rainVoters: of, rainIncomplete: incomplete } = window;
  if (of === 0) return "No forecast gives rain for this session yet.";
  const missing = incomplete
    ? ` ${incomplete} do${incomplete === 1 ? "es" : ""} not cover every hour.`
    : "";
  const count = `${wet} of ${of} centres expect${wet === 1 ? "s" : ""}`;
  switch (rainSign(window)) {
    case "rain":
      if (wet === of) return `Wet: all ${of} forecasting centres expect rain.`;
      return wet / of >= 2 / 3
        ? `Rain is likely: ${count} it.${missing}`
        : `Could go either way: ${count} rain.${missing}`;
    case "dry":
      return wet === 0 && !incomplete
        ? `Dry: none of the ${of} forecasting centres expects rain.`
        : `Probably dry: ${count} rain.${missing}`;
    default:
      return `Too little rain data to call: ${count} rain.${missing}`;
  }
}

/** "14 sources from 9 centres" */
export function sourcesText(window: CombinedWindow): string {
  const sources = `${window.sources} source${window.sources === 1 ? "" : "s"}`;
  return window.centres === window.sources
    ? sources
    : `${sources} from ${window.centres} centre${window.centres === 1 ? "" : "s"}`;
}

/** The message to show instead of a forecast, or null when there is one to show. */
export function sessionMessage(
  sessionEnd: number,
  now: number,
  rows: readonly unknown[],
): string | null {
  if (sessionEnd <= windowStart(now)) return "This session is over.";
  if (rows.length === 0) return "No forecast reaches this session yet.";
  return null;
}

export interface SourceRow {
  source: string;
  label: string;
  /** The service the app asked, when its name says more than the label. */
  via: string | null;
  temperature: number | null;
  rain: number | null;
  /** In m/s. */
  windSpeed: number | null;
  windFrom: Sector | null;
}

function via(source: string): string | null {
  const provider = sourceProvider(source);
  const name = provider ? PROVIDER_LABELS[provider] : null;
  // "DMI Harmonie" already names DMI; "DWD MOSMIX" does not name Bright Sky.
  return name && !sourceLabel(source).includes(name) ? name : null;
}

export interface CentreRows {
  centre: string;
  rows: SourceRow[];
}

/** The sources of one hour or session, grouped by centre in order of first appearance. */
export function sourceRows(
  rows: readonly ForecastPoint[],
  centre: (source: string) => string = centreOf,
): CentreRows[] {
  const groups = new Map<string, SourceRow[]>();
  for (const row of rows) {
    const name = centre(row.source);
    const group = groups.get(name) ?? [];
    group.push({
      source: row.source,
      label: sourceLabel(row.source),
      via: via(row.source),
      temperature: row.temperature,
      rain: row.rain,
      windSpeed: row.windSpeed,
      windFrom: row.windDeg === null ? null : compassSector(row.windDeg),
    });
    groups.set(name, group);
  }
  return [...groups.entries()].map(([name, group]) => ({
    centre: name,
    rows: group,
  }));
}
