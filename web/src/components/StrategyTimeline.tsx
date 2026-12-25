import { memo, useMemo, useRef } from "react";
import { formatClock, formatWeekday } from "../lib/format.ts";
import { arrivalText, type RainOutlook } from "../lib/rain-outlook.ts";
import type { Session } from "../lib/sessions.ts";
import { useFormat } from "../lib/settings.tsx";
import { rainSign } from "../lib/stats.ts";
import {
  arrivalRuns,
  planRuns,
  type Run,
  type StrategyHour,
} from "../lib/strategy.ts";
import { HOUR } from "../lib/windows.ts";
import { localDay, zoneName, zoneOffset } from "../lib/zone.ts";
import { Card } from "./ui.tsx";

function RunCells({ runs, className }: { runs: Run[]; className: string }) {
  return runs.map((run, i) => (
    <td
      key={i}
      colSpan={run.hours}
      className={run.label ? className : undefined}
    >
      {run.label && <span>{run.label}</span>}
    </td>
  ));
}

/**
 * The hours around the session, side by side: plan, rain, temperature and wind.
 * Choosing an hour moves the maps' timeline. It is kept from drawing again while
 * the maps play, so everything it gets must stay the same between two hours.
 */
export const StrategyTimeline = memo(function StrategyTimeline({
  hours,
  sessions,
  outlook,
  expired,
  selected,
  first,
  last,
  onSelect,
  zone,
}: {
  hours: readonly StrategyHour[];
  sessions: readonly Session[];
  /** Null once the session is over. */
  outlook: RainOutlook | null;
  /** The forecast is too old: only the plan is shown. */
  expired: boolean;
  /** The hour the maps are on. */
  selected: number;
  /** The first and the last moment the maps can show. */
  first: number;
  last: number;
  onSelect: (hour: number) => void;
  zone: string;
}) {
  const format = useFormat();
  const row = useRef<HTMLTableRowElement>(null);
  const plan = useMemo(() => planRuns(hours, sessions), [hours, sessions]);
  const onMaps = hours
    .map((hour) => hour.time)
    .filter((time) => time + HOUR > first && time <= last);
  // One stop for the Tab key; the arrow keys move between the hours.
  const stop = onMaps.includes(selected) ? selected : onMaps[0];
  const clocksChange =
    zoneOffset(hours[0].time, zone) !== zoneOffset(hours.at(-1)!.time, zone);
  const move = (event: React.KeyboardEvent, time: number) => {
    const index = onMaps.indexOf(time);
    const next = {
      ArrowLeft: onMaps[index - 1],
      ArrowRight: onMaps[index + 1],
      Home: onMaps[0],
      End: onMaps.at(-1),
    }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    onSelect(next);
    row.current
      ?.querySelector<HTMLButtonElement>(`button[data-hour="${next}"]`)
      ?.focus();
  };
  const arrival = outlook ? arrivalText(outlook, zone) : null;

  return (
    <Card
      title="Strategy timeline"
      className={`strategy ${outlook?.freshness === "stale" ? "stale" : ""}`}
      aside={
        <span className="muted">
          Forecast by the hour, {zoneName(hours[0].time, zone)}
        </span>
      }
    >
      <div className="table-wrap">
        <table className="strategy-table">
          <thead>
            <tr ref={row}>
              <th scope="col">Hour</th>
              {hours.map(({ time }, i) => {
                const newDay =
                  i === 0 ||
                  localDay(time, zone) !== localDay(hours[i - 1].time, zone);
                const label = `${formatClock(time, zone)}${clocksChange ? ` ${zoneName(time, zone)}` : ""}`;
                return (
                  <th key={time} scope="col">
                    {newDay && (
                      <span className="strategy-day">
                        {formatWeekday(time, zone)}{" "}
                      </span>
                    )}
                    {onMaps.includes(time) ? (
                      <button
                        type="button"
                        data-hour={time}
                        aria-pressed={time === selected}
                        aria-label={`${label}, show on the maps`}
                        tabIndex={time === stop ? 0 : -1}
                        onClick={() => onSelect(time)}
                        onKeyDown={(event) => move(event, time)}
                      >
                        {label}
                      </button>
                    ) : (
                      <span className="strategy-hour">{label}</span>
                    )}
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            <tr>
              <th scope="row">Plan</th>
              <RunCells runs={plan} className="strategy-plan" />
            </tr>
            {!expired && (
              <>
                <tr>
                  <th scope="row">Centres expecting rain</th>
                  {hours.map(({ time, window }) => (
                    <td
                      key={time}
                      className={rainSign(window) === "rain" ? "wet" : ""}
                    >
                      {window.rainVoters
                        ? `${window.rainVotes} of ${window.rainVoters}`
                        : "–"}
                    </td>
                  ))}
                </tr>
                {outlook && arrival && (
                  <tr>
                    <th scope="row">Rain start</th>
                    {outlook.arrival ? (
                      <RunCells
                        runs={arrivalRuns(hours, outlook.arrival)}
                        className="strategy-rain"
                      />
                    ) : (
                      <td colSpan={hours.length} className="strategy-note">
                        <span>{arrival}</span>
                      </td>
                    )}
                  </tr>
                )}
                <tr>
                  <th scope="row">Temperature</th>
                  {hours.map(({ time, window }) => (
                    <td key={time}>
                      {format.temperature(window.temperature.value)}
                    </td>
                  ))}
                </tr>
                <tr>
                  <th scope="row">Wind</th>
                  {hours.map(({ time, window, windShift }) => (
                    <td key={time}>
                      {window.direction ? `${window.direction.sector} ` : ""}
                      {format.wind(window.wind.value)}
                      {windShift && (
                        <span className="strategy-shift">Wind shift</span>
                      )}
                    </td>
                  ))}
                </tr>
              </>
            )}
          </tbody>
        </table>
      </div>
      {expired && (
        <p className="card-foot muted">
          The forecast is too old to show next to the plan.
        </p>
      )}
    </Card>
  );
});
