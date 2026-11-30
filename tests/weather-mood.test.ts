import assert from "node:assert/strict";
import { test } from "node:test";
import {
  bandClass,
  temperatureBand,
  weatherMood,
} from "../web/src/lib/weather-mood.ts";

test("temperatures fall into cold, mild and hot", () => {
  assert.equal(temperatureBand(-3), "cold");
  assert.equal(temperatureBand(11.9), "cold");
  assert.equal(temperatureBand(12), "mild");
  assert.equal(temperatureBand(23.9), "mild");
  assert.equal(temperatureBand(24), "hot");
  assert.equal(bandClass(30), "band-hot");
  assert.equal(bandClass(null), undefined);
});

test("the weekend's mood follows its mean temperature and its rain", () => {
  assert.equal(weatherMood([]), null);
  assert.equal(weatherMood([{ temperature: null, wet: null }]), null);
  assert.deepEqual(
    weatherMood([
      { temperature: 8, wet: false },
      { temperature: 20, wet: false },
    ]),
    { band: "mild", sky: "sun" },
  );
  assert.deepEqual(
    weatherMood([
      { temperature: 5, wet: true },
      { temperature: 6, wet: false },
      { temperature: 7, wet: false },
    ]),
    { band: "cold", sky: "cloud" },
  );
  assert.deepEqual(
    weatherMood([
      { temperature: 28, wet: true },
      { temperature: 26, wet: null },
      { temperature: 27, wet: false },
    ]),
    { band: "hot", sky: "rain" },
  );
});
