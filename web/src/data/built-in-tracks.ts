// The circuits that come with Pitwall, one point near the centre of each.
// Their ids are kept for good: weekends and choices are saved under them.

import type { Track } from "../lib/types.ts";

/** The 16 FIA Grade 1 circuits in EU countries, by country. */
export const EUROPE_TRACKS: readonly Track[] = [
  {
    id: "red-bull-ring",
    name: "Red Bull Ring",
    country: "Austria",
    latitude: 47.2197,
    longitude: 14.7647,
    timezone: "Europe/Vienna",
  },
  {
    id: "spa",
    name: "Spa-Francorchamps",
    country: "Belgium",
    latitude: 50.4372,
    longitude: 5.9714,
    timezone: "Europe/Brussels",
  },
  {
    id: "paul-ricard",
    name: "Paul Ricard",
    country: "France",
    latitude: 43.2506,
    longitude: 5.7917,
    timezone: "Europe/Paris",
  },
  {
    id: "magny-cours",
    name: "Magny-Cours",
    country: "France",
    latitude: 46.8642,
    longitude: 3.1636,
    timezone: "Europe/Paris",
  },
  {
    id: "hockenheim",
    name: "Hockenheimring",
    country: "Germany",
    latitude: 49.3278,
    longitude: 8.5656,
    timezone: "Europe/Berlin",
  },
  {
    id: "nurburgring",
    name: "Nürburgring GP",
    country: "Germany",
    latitude: 50.3356,
    longitude: 6.9475,
    timezone: "Europe/Berlin",
  },
  {
    id: "hungaroring",
    name: "Hungaroring",
    country: "Hungary",
    latitude: 47.5789,
    longitude: 19.2486,
    timezone: "Europe/Budapest",
  },
  {
    id: "monza",
    name: "Monza",
    country: "Italy",
    latitude: 45.6191,
    longitude: 9.2822,
    timezone: "Europe/Rome",
  },
  {
    id: "imola",
    name: "Imola",
    country: "Italy",
    latitude: 44.3439,
    longitude: 11.7167,
    timezone: "Europe/Rome",
  },
  {
    id: "mugello",
    name: "Mugello",
    country: "Italy",
    latitude: 43.9975,
    longitude: 11.3719,
    timezone: "Europe/Rome",
  },
  {
    id: "zandvoort",
    name: "Zandvoort",
    country: "Netherlands",
    latitude: 52.3888,
    longitude: 4.5409,
    timezone: "Europe/Amsterdam",
  },
  {
    id: "portimao",
    name: "Portimão",
    country: "Portugal",
    latitude: 37.2319,
    longitude: -8.6267,
    timezone: "Europe/Lisbon",
  },
  {
    id: "barcelona",
    name: "Barcelona-Catalunya",
    country: "Spain",
    latitude: 41.57,
    longitude: 2.2611,
    timezone: "Europe/Madrid",
  },
  {
    id: "alcaniz",
    name: "MotorLand Aragón",
    country: "Spain",
    latitude: 41.0786,
    longitude: -0.2033,
    timezone: "Europe/Madrid",
  },
  {
    id: "jerez",
    name: "Jerez",
    country: "Spain",
    latitude: 36.7083,
    longitude: -6.0342,
    timezone: "Europe/Madrid",
  },
  {
    id: "valencia",
    name: "Ricardo Tormo (Valencia)",
    country: "Spain",
    latitude: 39.4889,
    longitude: -0.6264,
    timezone: "Europe/Madrid",
  },
];

/**
 * The North American circuits of the IMSA WeatherTech and Michelin Pilot
 * Challenge calendars, with Lime Rock and Circuit of the Americas, by name.
 */
export const NORTH_AMERICA_TRACKS: readonly Track[] = [
  {
    id: "cota",
    name: "Circuit of the Americas",
    country: "United States",
    latitude: 30.1347,
    longitude: -97.634,
    timezone: "America/Chicago",
  },
  {
    id: "daytona",
    name: "Daytona",
    country: "United States",
    latitude: 29.1851,
    longitude: -81.0687,
    timezone: "America/New_York",
  },
  {
    id: "detroit",
    name: "Detroit",
    country: "United States",
    latitude: 42.3306,
    longitude: -83.0358,
    timezone: "America/Detroit",
  },
  {
    id: "indianapolis",
    name: "Indianapolis",
    country: "United States",
    latitude: 39.7947,
    longitude: -86.2349,
    timezone: "America/Indiana/Indianapolis",
  },
  {
    id: "laguna-seca",
    name: "Laguna Seca",
    country: "United States",
    latitude: 36.5843,
    longitude: -121.7534,
    timezone: "America/Los_Angeles",
  },
  {
    id: "lime-rock",
    name: "Lime Rock",
    country: "United States",
    latitude: 41.9276,
    longitude: -73.3834,
    timezone: "America/New_York",
  },
  {
    id: "long-beach",
    name: "Long Beach",
    country: "United States",
    latitude: 33.7649,
    longitude: -118.185,
    timezone: "America/Los_Angeles",
  },
  {
    id: "mid-ohio",
    name: "Mid-Ohio",
    country: "United States",
    latitude: 40.6892,
    longitude: -82.6361,
    timezone: "America/New_York",
  },
  {
    id: "mosport",
    name: "Mosport (CTMP)",
    country: "Canada",
    latitude: 44.0485,
    longitude: -78.6748,
    timezone: "America/Toronto",
  },
  {
    id: "road-america",
    name: "Road America",
    country: "United States",
    latitude: 43.7982,
    longitude: -87.9964,
    timezone: "America/Chicago",
  },
  {
    id: "road-atlanta",
    name: "Road Atlanta",
    country: "United States",
    latitude: 34.1435,
    longitude: -83.8145,
    timezone: "America/New_York",
  },
  {
    id: "sebring",
    name: "Sebring",
    country: "United States",
    latitude: 27.4528,
    longitude: -81.3522,
    timezone: "America/New_York",
  },
  {
    id: "vir",
    name: "VIR",
    country: "United States",
    latitude: 36.5604,
    longitude: -79.2075,
    timezone: "America/New_York",
  },
  {
    id: "watkins-glen",
    name: "Watkins Glen",
    country: "United States",
    latitude: 42.3364,
    longitude: -76.9247,
    timezone: "America/New_York",
  },
];

/** Every built-in circuit; the first is the one a new install opens on. */
export const BUILT_IN_TRACKS: readonly Track[] = [
  ...EUROPE_TRACKS,
  ...NORTH_AMERICA_TRACKS,
];

export interface TrackGroup {
  title: string;
  tracks: readonly Track[];
}

const EUROPE = new Set(EUROPE_TRACKS.map((track) => track.id));
const NORTH_AMERICA = new Set(NORTH_AMERICA_TRACKS.map((track) => track.id));

/**
 * A list of tracks as it is shown: Europe, North America, then the user's own,
 * each in the order given. Empty groups are left out.
 */
export function trackGroups(tracks: readonly Track[]): TrackGroup[] {
  const groups: TrackGroup[] = [
    { title: "Europe", tracks: tracks.filter(({ id }) => EUROPE.has(id)) },
    {
      title: "North America",
      tracks: tracks.filter(({ id }) => NORTH_AMERICA.has(id)),
    },
    {
      title: "Your tracks",
      tracks: tracks.filter(
        ({ id }) => !EUROPE.has(id) && !NORTH_AMERICA.has(id),
      ),
    },
  ];
  return groups.filter((group) => group.tracks.length > 0);
}
