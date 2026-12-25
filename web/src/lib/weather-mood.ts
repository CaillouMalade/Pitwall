// What the weekend's weather looks like, for the colours around the figures:
// the glow behind the pages follows the temperature, and a faint sky over it
// shows sun, cloud or rain.

/** Cold below 12 °C, hot from 24 °C, mild between. */
export type TemperatureBand = "cold" | "mild" | "hot";

/**
 * Sun when every session is forecast dry, rain when most expect it, cloud in
 * between. A session whose rain is not known never counts as a dry one.
 */
export type Sky = "sun" | "cloud" | "rain";

export const COLD_BELOW = 12;
export const HOT_FROM = 24;

export function temperatureBand(celsius: number): TemperatureBand {
  if (celsius < COLD_BELOW) return "cold";
  if (celsius >= HOT_FROM) return "hot";
  return "mild";
}

export interface SessionWeather {
  temperature: number | null;
  /** True when enough centres expect rain; null when the forecasts do not say. */
  wet: boolean | null;
}

export interface WeatherMood {
  band: TemperatureBand;
  /** Null when no session expects rain but some are not known. */
  sky: Sky | null;
}

/** Null when no session has a forecast yet. */
export function weatherMood(
  sessions: readonly SessionWeather[],
): WeatherMood | null {
  const temperatures = sessions
    .map((item) => item.temperature)
    .filter((value): value is number => value !== null);
  if (temperatures.length === 0) return null;
  const mean =
    temperatures.reduce((sum, value) => sum + value, 0) / temperatures.length;
  const rain = sessions.filter((item) => item.wet !== null);
  const wet = rain.filter((item) => item.wet).length;
  const sky: Sky | null =
    wet > 0
      ? wet * 2 >= rain.length
        ? "rain"
        : "cloud"
      : rain.length === sessions.length
        ? "sun"
        : null;
  return { band: temperatureBand(mean), sky };
}

/** The class that colours a temperature by its band; none when unknown. */
export function bandClass(celsius: number | null): string | undefined {
  return celsius === null ? undefined : `band-${temperatureBand(celsius)}`;
}
