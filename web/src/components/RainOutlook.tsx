import { useState } from "react";
import { CloudRain, X } from "lucide-react";
import { formatClock, formatDayTime, formatWeekday } from "../lib/format.ts";
import type { Freshness } from "../lib/freshness.ts";
import {
  arrivalText,
  isAlert,
  levelText,
  recentText,
  votesText,
  type RainLevel,
  type RainOutlook,
} from "../lib/rain-outlook.ts";
import { rainGrade } from "../lib/stats.ts";
import { localDay } from "../lib/zone.ts";
import { Card, ConfidenceBadge, Notice } from "./ui.tsx";

/** "09:10", or "Mon 16 Nov, 21:40" when that was another day at the track. */
export function sinceText(fetchedAt: number, now: number, zone: string) {
  return localDay(fetchedAt, zone) === localDay(now, zone)
    ? formatClock(fetchedAt, zone)
    : formatDayTime(fetchedAt, zone);
}

/** Says that the forecast on screen is getting old; nothing while it is fresh. */
export function AgeNotice({
  age,
  fetchedAt,
  now,
  zone,
}: {
  age: Freshness;
  fetchedAt: number;
  now: number;
  zone: string;
}) {
  if (age === "fresh") return null;
  return (
    <Notice>
      This forecast is from {sinceText(fetchedAt, now, zone)}
      {age === "expired" ? " and too old to rely on" : ""}. Refresh for a newer
      one.
    </Notice>
  );
}

const TONE: Record<RainLevel, string> = {
  expect: "alert",
  watch: "alert",
  none: "",
  unknown: "",
};

/** When rain may arrive in a session, and what that rests on. */
export function RainOutlookCard({
  outlook,
  now,
  zone,
}: {
  outlook: RainOutlook;
  now: number;
  zone: string;
}) {
  const { votes, freshness } = outlook;
  const expired = freshness === "expired";
  const arrival = arrivalText(outlook, zone);
  return (
    <Card
      className={`rain-outlook ${TONE[outlook.level]}`}
      title="Rain outlook"
      aside={
        <span className={freshness === "fresh" ? "muted" : "aged"}>
          Forecast from {sinceText(outlook.fetchedAt, now, zone)}
        </span>
      }
    >
      <div className="outlook-head">
        {/* Announced when it changes; the clock alone does not change it. */}
        <p className="outlook-level" role="status">
          {levelText(outlook)}
        </p>
        {!expired && <ConfidenceBadge level={rainGrade(votes)} />}
      </div>
      {!expired && (
        <dl className="outlook-facts">
          <div>
            <dt>Forecast</dt>
            <dd>
              {votesText(votes)}
              {outlook.underWay ? " in what is left of the session" : ""}
              {arrival && <span className="outlook-arrival">{arrival}</span>}
            </dd>
          </div>
          <div>
            <dt>Inferred</dt>
            <dd>{recentText(outlook)}</dd>
          </div>
          <div>
            <dt>Observed</dt>
            <dd>
              No measurement at the track. The rain radar below shows echoes
              only.
            </dd>
          </div>
        </dl>
      )}
    </Card>
  );
}

// The alerts that were closed, by session, with the level they had: a change of
// level shows the alert again. Kept until the app closes.
const closed = new Map<string, RainLevel>();

export interface SessionOutlook {
  /** Unique for the track, the session and its start. */
  id: string;
  name: string;
  start: number;
  outlook: RainOutlook | null;
}

/** The first session still to come that may see rain, above the weekend. */
export function RainAlert({
  sessions,
  now,
  zone,
  onOpen,
}: {
  sessions: readonly SessionOutlook[];
  now: number;
  zone: string;
  onOpen: (index: number) => void;
}) {
  const [, setCloses] = useState(0);
  const index = sessions.findIndex(
    ({ id, outlook }) => isAlert(outlook) && closed.get(id) !== outlook.level,
  );
  const session = sessions[index];
  const outlook = session?.outlook;
  if (!session || !outlook)
    // Stays in the page, so that a screen reader hears the first alert too.
    return <div role="status" />;
  const arrival = arrivalText(outlook, zone);
  return (
    <div className="rain-alert">
      <CloudRain size={18} aria-hidden="true" />
      <div className="rain-alert-text" role="status">
        <strong>
          {levelText(outlook)} in {session.name}
        </strong>{" "}
        <span>
          {formatWeekday(session.start, zone)}{" "}
          {formatClock(session.start, zone)} · {votesText(outlook.votes)}
          {arrival ? ` · ${arrival}` : ""}
          {outlook.freshness === "stale"
            ? ` · forecast from ${sinceText(outlook.fetchedAt, now, zone)}`
            : ""}
        </span>
      </div>
      <button type="button" className="button" onClick={() => onOpen(index)}>
        Open {session.name}
      </button>
      <button
        type="button"
        className="icon-button"
        aria-label={`Close the rain alert for ${session.name}`}
        onClick={() => {
          closed.set(session.id, outlook.level);
          setCloses((count) => count + 1);
        }}
      >
        <X size={15} aria-hidden="true" />
      </button>
    </div>
  );
}
