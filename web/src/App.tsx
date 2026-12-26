import { useEffect, useMemo, useState } from "react";
import { CalendarRange, Gauge, GitCompareArrows, History } from "lucide-react";
import { AboutDialog } from "./components/AboutDialog.tsx";
import {
  ComparisonPage,
  defaultChoices,
  type Choice,
} from "./components/ComparisonPage.tsx";
import { HistoryPage } from "./components/HistoryPage.tsx";
import { PhoneBar } from "./components/PhoneBar.tsx";
import { SessionDashboard } from "./components/SessionDashboard.tsx";
import { SettingsDialog } from "./components/SettingsDialog.tsx";
import { Sidebar } from "./components/Sidebar.tsx";
import { TrackDialog } from "./components/TrackDialog.tsx";
import { WeekendDialog } from "./components/WeekendDialog.tsx";
import { WeekendOverview } from "./components/WeekendOverview.tsx";
import { Welcome } from "./components/Welcome.tsx";
import { BUILT_IN_TRACKS } from "./data/built-in-tracks.ts";
import { freshness } from "./lib/freshness.ts";
import type { HistoryPeriod } from "./lib/history-source.ts";
import { isNativeApp, onNativeBack } from "./lib/native.ts";
import { fetchZone } from "./lib/rain-map.ts";
import {
  planFromType,
  sessionTimes,
  STANDARD_TYPE,
  weekendEnd,
  weekendStart,
  type WeekendPlan,
} from "./lib/sessions.ts";
import { centreOf } from "./lib/sources.ts";
import { combinePeriod, rainSign } from "./lib/stats.ts";
import {
  loadPlans,
  loadUserTracksBeside,
  loadWeekendTypes,
  readText,
  savePlan,
  saveUserTracks,
  saveWeekendTypes,
  SELECTED_TRACK_KEY,
  WELCOMED_KEY,
  writeText,
  type WeekendTypes,
} from "./lib/storage.ts";
import type { Track } from "./lib/types.ts";
import { useForecast, useOnline } from "./lib/use-data.ts";
import { weatherMood } from "./lib/weather-mood.ts";
import { isZone, trackZone } from "./lib/zone.ts";

export const PAGES = [
  {
    id: "overview",
    label: "Weekend overview",
    short: "Weekend",
    icon: CalendarRange,
  },
  { id: "session", label: "Session dashboard", short: "Session", icon: Gauge },
  { id: "history", label: "History", short: "History", icon: History },
  {
    id: "comparison",
    label: "Track comparison",
    short: "Compare",
    icon: GitCompareArrows,
  },
] as const;
export type PageId = (typeof PAGES)[number]["id"];

type DialogId = "add-track" | "edit-track" | "weekend" | "settings" | "about";

function useNow(): number {
  // Wake an idle page once a minute. A refresh after the computer wakes
  // needs the current time even if the next tick has not run yet.
  const [, tick] = useState(0);
  useEffect(() => {
    const timer = setInterval(() => tick((minute) => minute + 1), 60_000);
    return () => clearInterval(timer);
  }, []);
  return Date.now();
}

export default function App() {
  const [userTracks, setUserTracks] = useState<Track[]>(() =>
    loadUserTracksBeside(BUILT_IN_TRACKS),
  );
  const tracks = useMemo(
    () => [...BUILT_IN_TRACKS, ...userTracks],
    [userTracks],
  );
  const [selectedId, setSelectedId] = useState(
    () => readText(SELECTED_TRACK_KEY) ?? BUILT_IN_TRACKS[0].id,
  );
  const track = tracks.find((item) => item.id === selectedId) ?? tracks[0];
  const [plans, setPlans] = useState<Record<string, WeekendPlan>>(() =>
    loadPlans(),
  );
  const [weekendTypes, setWeekendTypes] = useState<WeekendTypes>(() =>
    loadWeekendTypes(),
  );
  const defaultType =
    weekendTypes.types.find((type) => type.id === weekendTypes.defaultId) ??
    STANDARD_TYPE;
  // A track without a weekend of its own follows the default type.
  const plan = useMemo(
    () => plans[track.id] ?? planFromType(defaultType),
    [plans, track.id, defaultType],
  );
  const zone = trackZone(track);
  // The page bar gets a frosted back once the page moves under it.
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => {
    const read = () => setScrolled(window.scrollY > 4);
    read();
    window.addEventListener("scroll", read, { passive: true });
    return () => window.removeEventListener("scroll", read);
  }, []);
  const [page, setPage] = useState<PageId>("overview");
  // The packaged phone app: a top bar and bottom tabs instead of the sidebar.
  const phone = isNativeApp();
  useEffect(() => {
    // The bottom tabs stay on screen, so each page opens from its top.
    if (phone) window.scrollTo(0, 0);
  }, [phone, page]);
  // Android back closes the topmost layer first, then returns to the overview.
  useEffect(
    () =>
      onNativeBack(() => {
        const dialog = document.querySelector("dialog[open]");
        if (dialog)
          dialog.dispatchEvent(new Event("cancel", { cancelable: true }));
        else if (document.querySelector(".phone-menu-list"))
          document.dispatchEvent(
            new KeyboardEvent("keydown", { key: "Escape" }),
          );
        else if (page !== "overview") setPage("overview");
        else return false;
        return true;
      }),
    [page],
  );
  const [sessionIndex, setSessionIndex] = useState(0);
  const [period, setPeriod] = useState<HistoryPeriod>(30);
  const [compared, setCompared] = useState<Choice[] | null>(null);
  const [dialog, setDialog] = useState<DialogId | null>(null);
  const [welcomed, setWelcomed] = useState(
    () => readText(WELCOMED_KEY) !== null,
  );
  const now = useNow();
  const start = weekendStart(now, plan, zone);
  const end = weekendEnd(now, plan, zone);
  // The sessions only move when the weekend's first day does: `start` stands
  // in for the current time here, which changes every minute.
  const sessions = useMemo(
    () => sessionTimes(start - 43_200_000, plan, zone),
    [start, plan, zone],
  );
  const session = Math.min(sessionIndex, sessions.length - 1);

  // A track the user added gets its time zone looked up once, when online.
  const online = useOnline();
  useEffect(() => {
    if (!online || isZone(track.timezone)) return;
    if (!userTracks.some((item) => item.id === track.id)) return;
    let active = true;
    fetchZone(track).then(
      (timezone) => {
        if (!active || !isZone(timezone)) return;
        setUserTracks((current) => {
          const next = current.map((item) =>
            item.id === track.id ? { ...item, timezone } : item,
          );
          try {
            return saveUserTracks(next);
          } catch {
            return next;
          }
        });
      },
      () => undefined,
    );
    return () => {
      active = false;
    };
    // The track's id and place are the identity here.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [track.id, track.latitude, track.longitude, track.timezone, online]);

  // The sky and the current page must follow the same refresh.
  const forecast = useForecast(
    track,
    page === "overview" || page === "session" ? page : null,
  );
  const age =
    forecast.data.state === "ready"
      ? freshness(forecast.data.value.fetchedAt, now)
      : null;
  // The weekend still to come sets the colours: its temperature and its sky.
  const mood = useMemo(() => {
    if (forecast.data.state !== "ready") return null;
    const { points } = forecast.data.value;
    const ahead = sessions.filter((item) => item.end > now);
    return weatherMood(
      (ahead.length > 0 ? ahead : sessions).map((item) => {
        const combined = combinePeriod(points, item.start, item.end, (source) =>
          centreOf(source, track),
        );
        const sign = age === "expired" ? "unknown" : rainSign(combined);
        return {
          temperature: combined.temperature.value,
          wet: sign === "unknown" ? null : sign === "rain",
        };
      }),
    );
  }, [forecast.data, sessions, age, now, track]);
  // Tracks that were deleted since drop out of the comparison.
  const chosen = (compared ?? defaultChoices(tracks, track)).filter((choice) =>
    tracks.some((item) => item.id === choice.id),
  );

  const selectTrack = (id: string) => {
    setSelectedId(id);
    writeText(SELECTED_TRACK_KEY, id);
  };
  const close = () => setDialog(null);

  const saveTrack = (saved: Track) => {
    const exists = userTracks.some((item) => item.id === saved.id);
    setUserTracks(
      saveUserTracks(
        exists
          ? userTracks.map((item) => (item.id === saved.id ? saved : item))
          : [...userTracks, saved],
      ),
    );
    selectTrack(saved.id);
    close();
  };

  const deleteTrack = (removed: Track) => {
    setUserTracks(
      saveUserTracks(userTracks.filter((item) => item.id !== removed.id)),
    );
    if (plans[removed.id]) setPlans(savePlan(removed.id, null));
    selectTrack(BUILT_IN_TRACKS[0].id);
    close();
  };

  return (
    <div
      className="app"
      data-mood={mood?.band ?? "calm"}
      data-sky={mood?.sky ?? undefined}
    >
      <div className="ambient" aria-hidden="true">
        <i />
        <i />
        <i />
        <div className="sky">
          <span className="sun" />
          <span className="cloud" />
          <span className="cloud" />
          <span className="rain" />
        </div>
      </div>
      <a className="skip-link" href="#content">
        Skip to content
      </a>
      {phone ? (
        <PhoneBar
          userTracks={userTracks}
          track={track}
          now={now}
          scrolled={scrolled}
          onSelect={selectTrack}
          onAddTrack={() => setDialog("add-track")}
          onEditTrack={() => setDialog("edit-track")}
          onEditWeekend={() => setDialog("weekend")}
          onSettings={() => setDialog("settings")}
          onAbout={() => setDialog("about")}
        />
      ) : (
        <Sidebar
          tracks={tracks}
          userTracks={userTracks}
          track={track}
          sessions={sessions}
          now={now}
          currentSession={page === "session" ? session : null}
          onSelect={selectTrack}
          onSession={(index) => {
            setSessionIndex(index);
            setPage("session");
          }}
          onAddTrack={() => setDialog("add-track")}
          onEditTrack={() => setDialog("edit-track")}
          onEditWeekend={() => setDialog("weekend")}
          onSettings={() => setDialog("settings")}
          onAbout={() => setDialog("about")}
        />
      )}
      <main className="main" id="content">
        <nav className={scrolled ? "tabs scrolled" : "tabs"} aria-label="Pages">
          {PAGES.map((item) => (
            <button
              key={item.id}
              type="button"
              className="tab"
              aria-label={item.label}
              aria-current={page === item.id ? "page" : undefined}
              onClick={() => setPage(item.id)}
            >
              <item.icon size={15} aria-hidden="true" />
              <span>{phone ? item.short : item.label}</span>
            </button>
          ))}
        </nav>
        <div className="page" key={`${page}-${track.id}`}>
          {page === "overview" && (
            <WeekendOverview
              track={track}
              forecast={forecast}
              sessions={sessions}
              start={start}
              end={end}
              now={now}
              onSession={(index) => {
                setSessionIndex(index);
                setPage("session");
              }}
            />
          )}
          {page === "session" && (
            <SessionDashboard
              track={track}
              forecast={forecast}
              sessions={sessions}
              index={session}
              onIndex={setSessionIndex}
              now={now}
            />
          )}
          {page === "history" && (
            <HistoryPage
              track={track}
              period={period}
              onPeriod={setPeriod}
              weekendStart={start}
              now={now}
            />
          )}
          {page === "comparison" && (
            <ComparisonPage
              tracks={tracks}
              chosen={chosen}
              onChosen={setCompared}
              period={period}
              onPeriod={setPeriod}
              now={now}
            />
          )}
        </div>
      </main>

      {!welcomed && (
        <Welcome
          tracks={tracks}
          track={track}
          onDone={(id) => {
            selectTrack(id);
            writeText(WELCOMED_KEY, "1");
            setWelcomed(true);
          }}
        />
      )}
      {dialog === "add-track" && (
        <TrackDialog tracks={tracks} onSave={saveTrack} onClose={close} />
      )}
      {dialog === "edit-track" && (
        <TrackDialog
          tracks={tracks}
          editing={track}
          onSave={saveTrack}
          onDelete={deleteTrack}
          onClose={close}
        />
      )}
      {dialog === "weekend" && (
        <WeekendDialog
          track={track}
          plan={plan}
          types={weekendTypes}
          onTypes={(next) => setWeekendTypes(saveWeekendTypes(next))}
          onSave={(next) => {
            setPlans(savePlan(track.id, next));
            setSessionIndex(0);
            close();
          }}
          onClose={close}
        />
      )}
      {dialog === "settings" && <SettingsDialog onClose={close} />}
      {dialog === "about" && <AboutDialog onClose={close} />}
    </div>
  );
}
