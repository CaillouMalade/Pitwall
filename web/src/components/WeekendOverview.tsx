import { useMemo } from "react";
import {
  CircleQuestionMark,
  CloudRain,
  Sun,
  Thermometer,
  Wind,
} from "lucide-react";
import {
  formatClock,
  formatDay,
  formatDayTime,
  formatNumber,
  formatWeekday,
} from "../lib/format.ts";
import { BUILT_IN_TRACKS } from "../data/built-in-tracks.ts";
import { agreementText, rainText } from "../lib/dashboard.ts";
import { freshness, type Freshness } from "../lib/freshness.ts";
import { rainOutlook } from "../lib/rain-outlook.ts";
import {
  combineForecasts,
  combinePeriod,
  confidence,
  rainSign,
} from "../lib/stats.ts";
import { centreOf } from "../lib/sources.ts";
import type { Session } from "../lib/sessions.ts";
import { useFormat } from "../lib/settings.tsx";
import { formatCoordinates } from "../lib/tracks.ts";
import type { ForecastPoint, Track } from "../lib/types.ts";
import type { ForecastState } from "../lib/use-data.ts";
import { bandClass } from "../lib/weather-mood.ts";
import { useOutlineLookup, useTrackShape } from "../lib/use-outline.ts";
import { trackZone, zoneName } from "../lib/zone.ts";
import {
  ChartGroup,
  RainChart,
  TemperatureChart,
  WindChart,
} from "./ForecastCharts.tsx";
import { CircuitMap } from "./Maps.tsx";
import { AgeNotice, RainAlert } from "./RainOutlook.tsx";
import { SourcesCard } from "./SourcesCard.tsx";
import { NorthMark, TrackMap } from "./TrackMap.tsx";
import {
  Card,
  ConfidenceBadge,
  Empty,
  Loading,
  Notice,
  PageHeader,
  RefreshButton,
  Warnings,
} from "./ui.tsx";

export function trackSubtitle(track: Track): string {
  return track.country || formatCoordinates(track);
}

/** The circuit's layout, with what helps to read it: start, direction, north, length. */
function TrackCard({ track }: { track: Track }) {
  const shape = useTrackShape(track);
  const lookup = useOutlineLookup(track);
  // A built-in circuit OpenStreetMap has no whole lap of: it never asks.
  if (!shape && BUILT_IN_TRACKS.some((item) => item.id === track.id))
    return (
      <Card className="track-card" title="Circuit">
        <div className="outline-ask">
          <p>
            OpenStreetMap does not have the whole lap of this street circuit
            yet, so there is no outline to draw.
          </p>
        </div>
      </Card>
    );
  if (!shape)
    return (
      <Card className="track-card" title="Circuit">
        <div className="outline-ask">
          <p>
            {lookup.state === "empty"
              ? "OpenStreetMap has no racetrack at this place."
              : lookup.state === "failed"
                ? lookup.message
                : "There is no outline for this track yet."}
          </p>
          {(lookup.state === "none" || lookup.state === "failed") && (
            <button type="button" className="button" onClick={lookup.lookup}>
              Get the outline from OpenStreetMap
            </button>
          )}
          {lookup.state === "loading" && (
            <p className="muted" role="status">
              Asking OpenStreetMap…
            </p>
          )}
          <p className="muted">
            One request to OpenStreetMap's Overpass service, with this track's
            coordinates. The answer is kept on this computer.
          </p>
        </div>
      </Card>
    );
  const outline = shape.outline;
  return (
    <Card className="track-card" title="Circuit">
      <TrackMap
        shape={shape}
        label={`Layout of ${track.name}`}
        width={460}
        height={230}
        margin={24}
        detail
      >
        {({ width }) => <NorthMark x={width - 22} y={26} />}
      </TrackMap>
      <p className="track-facts muted">
        {outline ? (
          <>
            <span>{formatNumber(outline.length / 1000, 2)} km</span>
            <span>{outline.clockwise ? "Clockwise" : "Anticlockwise"}</span>
            <span className="pit-key">
              <i aria-hidden="true" /> Pit straight
            </span>
          </>
        ) : (
          <span>Racetrack lines from OpenStreetMap near this place</span>
        )}
      </p>
    </Card>
  );
}

function SessionTiles({
  track,
  sessions,
  points,
  age,
  now,
  onSession,
}: {
  track: Track;
  sessions: Session[];
  points: readonly ForecastPoint[];
  age: Freshness;
  now: number;
  onSession: (index: number) => void;
}) {
  const format = useFormat();
  const zone = trackZone(track);
  return (
    <ul className="session-tiles" aria-label="Sessions at a glance">
      {sessions.map((session, index) => {
        const combined = combinePeriod(
          points,
          session.start,
          session.end,
          (source) => centreOf(source, track),
        );
        const grades = confidence(combined);
        const over = session.end <= now;
        const known = combined.sources > 0 && !over;
        // A sun only when the forecasts are recent and complete enough for it.
        const sign = age === "expired" ? "unknown" : rainSign(combined);
        const wet = sign === "rain";
        return (
          <li key={session.name}>
            <button
              type="button"
              className={`session-tile ${wet && known ? "wet" : ""} ${over ? "over" : ""}`}
              onClick={() => onSession(index)}
              title={`Open ${session.name}`}
            >
              <span className="tile-head">
                <span className="tile-name">{session.name}</span>
                <span className="tile-time">
                  {formatWeekday(session.start, zone)}{" "}
                  {formatClock(session.start, zone)}
                </span>
              </span>
              {known ? (
                <>
                  <span className="tile-main">
                    {wet ? (
                      <CloudRain size={20} aria-hidden="true" />
                    ) : sign === "dry" ? (
                      <Sun size={20} aria-hidden="true" />
                    ) : (
                      <CircleQuestionMark
                        className="unknown"
                        size={20}
                        role="img"
                        aria-label="Rain not known"
                      />
                    )}
                    <span className={bandClass(combined.temperature.value)}>
                      {format.temperature(combined.temperature.value)}
                    </span>
                  </span>
                  <span className="tile-rows">
                    <span>
                      <CloudRain size={12} aria-hidden="true" />
                      {age === "expired"
                        ? "Forecast too old"
                        : rainText(combined)}
                    </span>
                    <span>
                      <Wind size={12} aria-hidden="true" />
                      {format.wind(combined.wind.value)}
                      {combined.direction
                        ? ` from ${combined.direction.sector}`
                        : ""}
                    </span>
                  </span>
                  {age !== "expired" && (
                    <ConfidenceBadge
                      level={grades.overall}
                      text={agreementText(grades)}
                    />
                  )}
                </>
              ) : (
                <span className="tile-empty">
                  <Thermometer size={14} aria-hidden="true" />
                  {over ? "Over" : "No forecast yet"}
                </span>
              )}
            </button>
          </li>
        );
      })}
    </ul>
  );
}

/** The rain alert above the tiles, for the first session it concerns. */
function WeekendAlert({
  track,
  sessions,
  points,
  fetchedAt,
  now,
  onSession,
}: {
  track: Track;
  sessions: Session[];
  points: readonly ForecastPoint[];
  fetchedAt: number;
  now: number;
  onSession: (index: number) => void;
}) {
  const outlooks = useMemo(
    () =>
      sessions.map((session) => ({
        id: `${track.id}|${session.name}|${session.start}`,
        name: session.name,
        start: session.start,
        outlook: rainOutlook(
          points,
          session,
          now,
          fetchedAt,
          freshness(fetchedAt, now),
          (source) => centreOf(source, track),
        ),
      })),
    [track, sessions, points, fetchedAt, now],
  );
  return (
    <RainAlert
      sessions={outlooks}
      now={now}
      zone={trackZone(track)}
      onOpen={onSession}
    />
  );
}

export function WeekendOverview({
  track,
  forecast,
  sessions,
  start,
  end: calendarEnd,
  now,
  onSession,
}: {
  track: Track;
  forecast: ForecastState;
  sessions: Session[];
  /** Midnight at the track of the weekend's first day, and of the day after its last. */
  start: number;
  end: number;
  now: number;
  onSession: (index: number) => void;
}) {
  const { data, refresh, online } = forecast;
  // A race that started on the last day can still be running after midnight.
  const end = Math.max(calendarEnd, ...sessions.map((session) => session.end));
  const zone = trackZone(track);
  const retry = (
    <button type="button" className="button" onClick={refresh}>
      Try again
    </button>
  );

  let body;
  if (data.state === "loading")
    body = <Loading label="Fetching the forecasts" rows={3} />;
  else if (data.state === "failed")
    body = <Empty action={retry}>{data.message}</Empty>;
  else {
    const { points, failures, statuses, saved, fetchedAt } = data.value;
    const age = freshness(fetchedAt, now);
    // Include the full last session on the charts.
    const weekend = points.filter(
      (point) => point.time >= start && point.time < end,
    );
    const windows = combineForecasts(weekend, (source) =>
      centreOf(source, track),
    );
    const chart = {
      windows,
      sessions,
      from: start,
      to: end,
      zone,
      sync: "weekend",
    };
    body = (
      <>
        {saved ? (
          <Notice>
            {online ? "The weather services cannot be reached." : "Offline."}{" "}
            Showing the forecast from {formatDayTime(fetchedAt, zone)}.
          </Notice>
        ) : (
          <>
            <AgeNotice age={age} fetchedAt={fetchedAt} now={now} zone={zone} />
            <Warnings messages={failures} />
          </>
        )}
        {points.length === 0 ? (
          <Empty action={retry}>
            {online
              ? "No forecast could be loaded."
              : "Offline. No forecast is saved for this track yet."}
          </Empty>
        ) : windows.length === 0 || end <= now ? (
          // Past hours are kept for a while, so a weekend that has just ended
          // still has some.
          <Empty>
            {end <= now
              ? "This weekend is over."
              : "No forecast reaches this weekend yet."}
          </Empty>
        ) : (
          <>
            <WeekendAlert
              track={track}
              sessions={sessions}
              points={points}
              fetchedAt={fetchedAt}
              now={now}
              onSession={onSession}
            />
            <SessionTiles
              track={track}
              sessions={sessions}
              points={points}
              age={age}
              now={now}
              onSession={onSession}
            />
            <ChartGroup>
              <Card title="Rain and temperature">
                <div className="chart-stack">
                  <TemperatureChart {...chart} />
                  <RainChart {...chart} />
                </div>
              </Card>
              <Card title="Wind">
                <WindChart {...chart} />
              </Card>
            </ChartGroup>
          </>
        )}
        {!saved && statuses.length > 0 && <SourcesCard statuses={statuses} />}
      </>
    );
  }

  return (
    <>
      <div className="hero">
        <PageHeader
          eyebrow="Weekend overview"
          title={track.name}
          subtitle={
            <>
              {trackSubtitle(track)} · {formatDay(start, zone)} to{" "}
              {formatDay(end - 1, zone)} · times in {zoneName(start, zone)}
            </>
          }
        >
          <RefreshButton
            fetchedAt={
              data.state === "ready" ? data.value.fetchedAt : undefined
            }
            onRefresh={refresh}
            busy={data.state === "loading"}
            zone={zone}
          />
        </PageHeader>
        <TrackCard track={track} />
      </div>
      {body}
      <CircuitMap track={track} />
    </>
  );
}
