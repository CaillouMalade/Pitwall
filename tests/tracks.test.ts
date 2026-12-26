// Adding, editing and deleting tracks, and what is kept on the device.

import assert from "node:assert/strict";
import { test } from "node:test";
import {
  BUILT_IN_TRACKS,
  EUROPE_TRACKS,
  NORTH_AMERICA_TRACKS,
  trackGroups,
} from "../web/src/data/built-in-tracks.ts";
import {
  loadProvidersOff,
  loadSnapshot,
  loadUnits,
  loadPlans,
  loadUserTracks,
  loadUserTracksBeside,
  MAX_SNAPSHOTS,
  SELECTED_TRACK_KEY,
  SNAPSHOTS_KEY,
  saveProvidersOff,
  saveSnapshot,
  saveUnits,
  saveUserTracks,
  USER_TRACKS_KEY,
  WEEKENDS_KEY,
  type KeyValueStore,
} from "../web/src/lib/storage.ts";
import {
  checkTrack,
  createTrack,
  formatCoordinates,
  newTrackId,
  trackSlug,
  TrackInputError,
} from "../web/src/lib/tracks.ts";
import type { Track } from "../web/src/lib/types.ts";
import { memoryStore } from "./helpers.ts";

// The tests of tracks a user adds use the European list only, so that
// Sebring and Daytona can stand for tracks the user adds.
const GRADE1 = [...EUROPE_TRACKS];

// The built-in list

test("the 16 Grade 1 circuits", () => {
  assert.equal(GRADE1.length, 16);
  const monza = GRADE1[7];
  assert.equal(monza.id, "monza");
  assert.equal(monza.name, "Monza");
  assert.equal(typeof monza.latitude, "number");
  assert.equal(new Set(GRADE1.map((track) => track.id)).size, 16);
});

test("the 14 North American circuits, after the European ones", () => {
  assert.equal(NORTH_AMERICA_TRACKS.length, 14);
  assert.deepEqual(BUILT_IN_TRACKS, [
    ...EUROPE_TRACKS,
    ...NORTH_AMERICA_TRACKS,
  ]);
  // A new install still opens on the same circuit.
  assert.equal(BUILT_IN_TRACKS[0].id, "red-bull-ring");
  assert.equal(new Set(BUILT_IN_TRACKS.map((track) => track.id)).size, 30);
  // By name, as they are listed.
  const names = NORTH_AMERICA_TRACKS.map((track) => track.name);
  assert.deepEqual(
    names,
    [...names].sort((a, b) => a.localeCompare(b)),
  );
  for (const track of NORTH_AMERICA_TRACKS) {
    // North America, west of the Atlantic and south of the Arctic.
    assert.ok(track.latitude > 25 && track.latitude < 50, track.id);
    assert.ok(track.longitude > -125 && track.longitude < -65, track.id);
    assert.match(track.timezone ?? "", /^America\//, track.id);
    assert.ok(["United States", "Canada"].includes(track.country), track.id);
  }
  const mosport = NORTH_AMERICA_TRACKS.find((track) => track.id === "mosport");
  assert.equal(mosport?.country, "Canada");
  assert.equal(mosport?.timezone, "America/Toronto");
});

/** A track as a user adds it, at Sebring. */
const ADDED: Track = {
  id: "sebring",
  name: "Sebring",
  country: "",
  latitude: 27.4547,
  longitude: -81.3483,
};

test("the list is shown by region, then the user's own tracks", () => {
  const mine: Track = { ...ADDED, id: "my-track", name: "My track" };
  const groups = trackGroups([...BUILT_IN_TRACKS, mine]);
  assert.deepEqual(
    groups.map((group) => [group.title, group.tracks.length]),
    [
      ["Europe", 16],
      ["North America", 14],
      ["Your tracks", 1],
    ],
  );
  assert.deepEqual(
    trackGroups(BUILT_IN_TRACKS).map((group) => group.title),
    ["Europe", "North America"],
  );
});

// A track the user added before 3.0.0-preview.5 under the id of a circuit
// that is now built in.

test("a user's track under a new built-in id moves, with its weekend", () => {
  const store = memoryStore();
  saveUserTracks(
    [
      { ...ADDED },
      { ...ADDED, id: "cota", name: "COTA (mine)" },
      { ...ADDED, id: "nogaro", name: "Nogaro" },
    ],
    store,
  );
  store.setItem(
    WEEKENDS_KEY,
    JSON.stringify({ sebring: "kept as it is", nogaro: "kept as well" }),
  );
  store.setItem(SELECTED_TRACK_KEY, "sebring");
  const tracks = loadUserTracksBeside(BUILT_IN_TRACKS, store);
  assert.deepEqual(
    tracks.map((track) => [track.id, track.name]),
    [
      ["sebring-2", "Sebring"],
      ["cota-2", "COTA (mine)"],
      ["nogaro", "Nogaro"],
    ],
  );
  // The weekend and the open track follow the track; nothing else moves.
  const weekends = JSON.parse(store.getItem(WEEKENDS_KEY)!);
  assert.deepEqual(Object.keys(weekends).sort(), ["nogaro", "sebring-2"]);
  assert.equal(weekends["sebring-2"], "kept as it is");
  assert.equal(store.getItem(SELECTED_TRACK_KEY), "sebring-2");
  assert.deepEqual(loadUserTracks(store), tracks);
  // Once moved, it stays: a second start changes nothing.
  assert.deepEqual(loadUserTracksBeside(BUILT_IN_TRACKS, store), tracks);
});

test("tracks without a clash are left as they are", () => {
  const store = memoryStore();
  // Two tracks under one id of the user's own are left as they were.
  saveUserTracks(
    [
      { ...ADDED, id: "my-sebring" },
      { ...ADDED, id: "my-sebring", name: "Again" },
    ],
    store,
  );
  store.setItem(SELECTED_TRACK_KEY, "monza");
  const writes: string[] = [];
  const watched: KeyValueStore = {
    getItem: (key) => store.getItem(key),
    setItem: (key, value) => {
      writes.push(key);
      store.setItem(key, value);
    },
  };
  assert.deepEqual(
    loadUserTracksBeside(BUILT_IN_TRACKS, watched).map((track) => track.id),
    ["my-sebring", "my-sebring"],
  );
  assert.deepEqual(writes, []);
  assert.equal(store.getItem(SELECTED_TRACK_KEY), "monza");
  assert.deepEqual(loadPlans(store), {});
});

// The checks, one message each

function errorFor(
  name: string,
  latitude: string,
  longitude: string,
  tracks: readonly Track[] = GRADE1,
  editingId?: string,
): string | null {
  try {
    checkTrack(name, latitude, longitude, tracks, editingId);
  } catch (error) {
    assert.ok(error instanceof TrackInputError);
    return error.message;
  }
  return null;
}

test("empty name", () => {
  assert.equal(
    errorFor("   ", "45.62", "9.28"),
    "Please enter a name for the track.",
  );
});

test("name too long", () => {
  assert.equal(
    errorFor("x".repeat(61), "45.62", "9.28"),
    "A track name has at most 60 characters.",
  );
  assert.equal(errorFor("x".repeat(60), "45.62", "9.28"), null);
});

test("name already used, any case", () => {
  assert.equal(
    errorFor("monza", "45.62", "9.28"),
    "A track called Monza is already in the list.",
  );
});

test("latitude not a number", () => {
  assert.equal(
    errorFor("Test", "north", "9.28"),
    "Latitude must be a number, for example 50.43.",
  );
  assert.equal(
    errorFor("Test", "12abc", "9.28"),
    "Latitude must be a number, for example 50.43.",
  );
});

test("latitude out of range", () => {
  assert.equal(
    errorFor("Test", "95", "9.28"),
    "Latitude must be between -90 and 90.",
  );
});

test("latitude nan is rejected", () => {
  assert.equal(
    errorFor("Test", "nan", "9.28"),
    "Latitude must be between -90 and 90.",
  );
  assert.equal(
    errorFor("Test", "Infinity", "9.28"),
    "Latitude must be between -90 and 90.",
  );
});

test("longitude not a number", () => {
  assert.equal(
    errorFor("Test", "45.62", ""),
    "Longitude must be a number, for example 5.97.",
  );
});

test("longitude out of range", () => {
  assert.equal(
    errorFor("Test", "45.62", "-200"),
    "Longitude must be between -180 and 180.",
  );
});

test("the first problem is the one reported", () => {
  assert.equal(
    errorFor("", "north", "east"),
    "Please enter a name for the track.",
  );
  try {
    checkTrack("Test", "north", "east", GRADE1);
    assert.fail("should have thrown");
  } catch (error) {
    assert.equal((error as TrackInputError).field, "latitude");
  }
});

// Any place on Earth

test("a track anywhere is accepted, with no circuit nearby", () => {
  // Madrid city centre, Sebring and Phillip Island: none is near a Grade 1 circuit.
  assert.equal(errorFor("Madrid", "40.4168", "-3.7038"), null);
  assert.equal(errorFor("Sebring", "27.4547", "-81.3483"), null);
  assert.equal(errorFor("Phillip Island", "-38.5", "145.23"), null);
  assert.equal(errorFor("Poles", "-90", "180"), null);
});

test("name and coordinates are tidied", () => {
  assert.deepEqual(
    checkTrack("  Circuit   de  Nevers ", " 46.86", "3.16 ", GRADE1),
    {
      name: "Circuit de Nevers",
      latitude: 46.86,
      longitude: 3.16,
    },
  );
  // A decimal comma, an explicit sign and an exponent are all numbers.
  assert.deepEqual(checkTrack("Comma", "46,86", "-3,16", GRADE1), {
    name: "Comma",
    latitude: 46.86,
    longitude: -3.16,
  });
  assert.equal(checkTrack("Sign", "+4.5e1", ".5", GRADE1).latitude, 45);
});

test("a new track gets an id of its own and no country", () => {
  const input = checkTrack("Sebring", "27.4547", "-81.3483", GRADE1);
  assert.deepEqual(createTrack(input, GRADE1), {
    id: "sebring",
    name: "Sebring",
    country: "",
    latitude: 27.4547,
    longitude: -81.3483,
  });
});

test("ids: slugs, and a number when the slug is taken", () => {
  assert.equal(trackSlug("Circuit de Nevers"), "circuit-de-nevers");
  assert.equal(
    trackSlug("Nürburgring  Nordschleife!"),
    "nurburgring-nordschleife",
  );
  assert.equal(trackSlug("鈴鹿"), "track");
  // "Spa" is a new name, but the built-in Spa-Francorchamps has the id "spa".
  assert.equal(newTrackId("Spa", GRADE1), "spa-2");
  const more = [...GRADE1, { ...GRADE1[1], id: "spa-2", name: "Spa" }];
  assert.equal(newTrackId("SPA!", more), "spa-3");
  assert.equal(newTrackId("Sebring", GRADE1), "sebring");
});

// Editing

const SEBRING: Track = {
  id: "sebring",
  name: "Sebring",
  country: "",
  latitude: 27.4547,
  longitude: -81.3483,
};

test("an edited track may keep its own name", () => {
  const tracks = [...GRADE1, SEBRING];
  assert.equal(
    errorFor("Sebring", "27.45", "-81.35", tracks),
    "A track called Sebring is already in the list.",
  );
  assert.equal(errorFor("Sebring", "27.45", "-81.35", tracks, "sebring"), null);
  assert.equal(
    errorFor("sebring raceway", "27.45", "-81.35", tracks, "sebring"),
    null,
  );
});

test("an edited track may not take another track's name", () => {
  assert.equal(
    errorFor("Monza", "27.45", "-81.35", [...GRADE1, SEBRING], "sebring"),
    "A track called Monza is already in the list.",
  );
});

test("an edit is checked like a new track", () => {
  assert.equal(
    errorFor("Sebring", "127", "-81.35", [...GRADE1, SEBRING], "sebring"),
    "Latitude must be between -90 and 90.",
  );
});

test("coordinates as text", () => {
  assert.equal(formatCoordinates(SEBRING), "27.4547° N, 81.3483° W");
  assert.equal(
    formatCoordinates({ latitude: -38.5, longitude: 145.23 }),
    "38.5000° S, 145.2300° E",
  );
});

// Saved tracks

test("no saved tracks is an empty list, and so is unreadable data", () => {
  const store = memoryStore();
  assert.deepEqual(loadUserTracks(store), []);
  store.setItem(USER_TRACKS_KEY, "{not json");
  assert.deepEqual(loadUserTracks(store), []);
  store.setItem(USER_TRACKS_KEY, JSON.stringify([{ id: 1 }, null]));
  assert.deepEqual(loadUserTracks(store), []);
  // A saved track with coordinates off the Earth is dropped, the others kept.
  store.setItem(
    USER_TRACKS_KEY,
    JSON.stringify([{ ...SEBRING, latitude: 127 }, SEBRING]),
  );
  assert.deepEqual(loadUserTracks(store), [SEBRING]);
});

test("add, edit and delete a saved track", () => {
  const store = memoryStore();
  const daytona = createTrack(
    checkTrack("Daytona", "29.185", "-81.0705", [...GRADE1, SEBRING]),
    [...GRADE1, SEBRING],
  );
  saveUserTracks([SEBRING, daytona], store);
  assert.deepEqual(
    loadUserTracks(store).map((track) => track.name),
    ["Sebring", "Daytona"],
  );

  // Edit: new name and place, same id.
  const edited = {
    ...SEBRING,
    ...checkTrack(
      "Sebring Raceway",
      "27.455",
      "-81.349",
      [...GRADE1, ...loadUserTracks(store)],
      SEBRING.id,
    ),
  };
  saveUserTracks(
    loadUserTracks(store).map((track) =>
      track.id === edited.id ? edited : track,
    ),
    store,
  );
  assert.deepEqual(loadUserTracks(store)[0], {
    id: "sebring",
    name: "Sebring Raceway",
    country: "",
    latitude: 27.455,
    longitude: -81.349,
  });

  // Delete.
  saveUserTracks(
    loadUserTracks(store).filter((track) => track.id !== "sebring"),
    store,
  );
  assert.deepEqual(
    loadUserTracks(store).map((track) => track.id),
    ["daytona"],
  );
  assert.equal([...GRADE1, ...loadUserTracks(store)].length, 17);
});

test("a store that refuses writes gives a clear message", () => {
  const store: KeyValueStore = {
    getItem: () => null,
    setItem: () => {
      throw new Error("QuotaExceededError");
    },
  };
  assert.throws(
    () => saveUserTracks([SEBRING], store),
    /Could not save on this device/,
  );
});

// Preferences

test("units are kept, and anything unreadable falls back", () => {
  const store = memoryStore();
  const fallback = { temperature: "c", wind: "kmh" } as const;
  assert.deepEqual(loadUnits(fallback, store), fallback);
  saveUnits({ temperature: "f", wind: "mph" }, store);
  assert.deepEqual(loadUnits(fallback, store), {
    temperature: "f",
    wind: "mph",
  });
  store.setItem("pitwall-units", JSON.stringify({ temperature: "k" }));
  assert.deepEqual(loadUnits(fallback, store), fallback);
});

test("the services turned off are kept, unknown ones dropped", () => {
  const store = memoryStore();
  // Before any choice: the one service that is off by default.
  assert.deepEqual(loadProvidersOff(store), ["geosphere"]);
  saveProvidersOff([], store);
  assert.deepEqual(loadProvidersOff(store), []);
  saveProvidersOff(["nws", "fmi"], store);
  assert.deepEqual(loadProvidersOff(store), ["nws", "fmi"]);
  store.setItem("pitwall-sources-off", JSON.stringify(["nws", "gone", 3]));
  assert.deepEqual(loadProvidersOff(store), ["nws"]);
});

test("a saved hour without a rain field cannot vote for dry weather", () => {
  const store = memoryStore();
  const hour = {
    source: "noaa-gfs",
    temperature: 9,
    windSpeed: 4,
    windDeg: 225,
  };
  store.setItem(
    SNAPSHOTS_KEY,
    JSON.stringify({
      "45.62,9.28": {
        at: 1000,
        points: [
          { ...hour, time: 0 },
          null,
          { ...hour, time: 3_600_000, rain: 0 },
        ],
      },
    }),
  );
  assert.deepEqual(
    loadSnapshot("45.62,9.28", store)!.points.map((point) => point.rain),
    [null, 0],
  );
});

test("the last forecast of a place is kept, for a few places", () => {
  const store = memoryStore();
  const point = {
    source: "ecmwf-ifs",
    time: 0,
    temperature: 9,
    windSpeed: 4,
    windDeg: 225,
    rain: 0,
  };
  assert.equal(loadSnapshot("45.62,9.28", store), null);
  saveSnapshot("45.62,9.28", { at: 1000, points: [point] }, store);
  assert.deepEqual(loadSnapshot("45.62,9.28", store), {
    at: 1000,
    points: [point],
  });
  // Only the most recent places are kept.
  for (let place = 1; place <= MAX_SNAPSHOTS; place++)
    saveSnapshot(`${place},0`, { at: 1000 + place, points: [] }, store);
  assert.equal(loadSnapshot("45.62,9.28", store), null);
  assert.equal(loadSnapshot("1,0", store)!.at, 1001);
  store.setItem("pitwall-forecasts", "not json");
  assert.equal(loadSnapshot("1,0", store), null);
});
