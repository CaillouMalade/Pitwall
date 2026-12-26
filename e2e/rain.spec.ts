import {
  expect,
  openPage,
  selectTrack,
  setWeekend,
  test,
  TEST_TIME,
  type Services,
} from "./fixtures";

// Rain that may arrive, the hours around a session, and forecasts that are old
// or incomplete. In the invented forecast the rain starts at 13:00 at the track
// on Wednesday 18 November, and 5 of the 9 centres have it.

const MINUTE = 60_000;
// A race that starts dry, an hour before the rain.
const RACE = [{ name: "Race", day: 0, time: "12:00", minutes: 180 }];

/** Every rain value of Open-Meteo's models, through `edit`. */
function changeRain(
  services: Services,
  edit: (value: number, time: string) => number | null,
  firstHour?: number,
) {
  services.change = (url, data) => {
    if (
      url.hostname !== "api.open-meteo.com" ||
      url.searchParams.has("minutely_15")
    )
      return data;
    const { hourly } = data as { hourly?: Record<string, unknown[]> };
    if (!hourly) return data;
    if (firstHour !== undefined)
      hourly.time = hourly.time.map((_, i) =>
        new Date(firstHour + i * 60 * MINUTE).toISOString().slice(0, 16),
      );
    for (const key of Object.keys(hourly))
      if (key.startsWith("precipitation_"))
        hourly[key] = hourly[key].map((value, i) =>
          edit(value as number, hourly.time[i] as string),
        );
    return data;
  };
}

/** Only Open-Meteo's 8 centres answer, so that a test controls all the rain. */
function onlyOpenMeteo(services: Services) {
  for (const host of ["api.met.no", "api.brightsky.dev", "opendataapi.dmi.dk"])
    services.down.add(host);
}

test("a late dry answer cannot replace a newer forecast after switching tracks", async ({
  page,
  services,
}) => {
  onlyOpenMeteo(services);
  changeRain(services, () => 0);
  const dry = services.change!;
  let release!: () => void;
  const pending = new Promise<void>((resolve) => (release = resolve));
  services.change = async (url, data) => {
    if (url.searchParams.has("models")) await pending;
    return dry(url, data);
  };
  await page.goto("/");
  await expect.poll(() => services.requests).toContain("api.open-meteo.com");

  changeRain(services, () => null);
  await selectTrack(page, "Monza");
  const tiles = page.getByRole("list", { name: "Sessions at a glance" });
  await expect(tiles.getByText("No rain value")).toHaveCount(5);
  await expect(page.locator(".rain-alert")).toHaveCount(0);

  // Simulate resuming after the 10-minute cache interval with the old
  // request still pending. Moving the wall clock leaves its timer alone.
  await page.clock.setFixedTime(new Date(TEST_TIME.getTime() + 11 * MINUTE));
  changeRain(services, () => 1);
  await selectTrack(page, "Red Bull Ring");
  await expect(tiles.getByText("8 of 8 expect rain")).toHaveCount(5);
  const late = page.waitForResponse((response) =>
    new URL(response.url()).searchParams.has("models"),
  );
  release();
  await (await late).finished();
  await expect(page.locator(".rain-alert")).toContainText(
    "Rain expected in FP1",
  );

  // The next offline visit must still see the newer wet forecast.
  services.offline = true;
  await page.reload();
  await expect(page.getByText(/Showing the forecast from/)).toBeVisible();
  await expect(page.locator(".rain-alert")).toContainText(
    "Rain expected in FP1",
  );
  await page.getByRole("button", { name: "Open FP1" }).click();
  await expect(
    page.getByRole("region", { name: "Rain outlook" }).getByRole("status"),
  ).toHaveText("Rain expected");
  await expect(
    page
      .getByRole("region", { name: "Strategy timeline" })
      .getByRole("row", { name: /Centres expecting rain/ })
      .getByRole("cell"),
  ).toHaveText(Array(7).fill("8 of 8"));
});

test("the last race and its alert continue into the new year at the track", async ({
  page,
  services,
}) => {
  onlyOpenMeteo(services);
  // Midnight in Austria is still 31 December in UTC. Rain is stamped at
  // the end of the hour, so the first wet value is stamped 00:00 UTC.
  await page.clock.install({ time: new Date("2026-12-31T22:50:00Z") });
  changeRain(
    services,
    (_, time) => (time >= "2027-01-01T00:00" ? 1 : 0),
    Date.UTC(2026, 11, 31),
  );
  await setWeekend(page, "2026-12-29", [
    { name: "Race", day: 2, time: "23:00", minutes: 180 },
  ]);
  await page.goto("/");
  const alert = page.locator(".rain-alert");
  await expect(alert).toContainText(
    "May start between Fri 00:00 and Fri 01:00",
  );
  await page.clock.fastForward(20 * MINUTE);
  await expect(alert).toContainText("May start between 00:00 and 01:00");
  await expect(alert).toContainText("Rain expected in Race Thu 23:00");
  await alert.getByRole("button", { name: "Open Race" }).click();
  const timeline = page.getByRole("region", { name: "Strategy timeline" });
  await expect(timeline.getByRole("columnheader").nth(5)).toHaveText(
    "Fri 00:00",
  );
  await expect(
    timeline
      .getByRole("row", { name: /Centres expecting rain/ })
      .getByRole("cell"),
  ).toHaveText(["–", "–", "–", "0 of 8", ...Array(5).fill("8 of 8")]);
});

test("the overview warns of the first session that may see rain", async ({
  page,
}) => {
  await page.goto("/");
  const alert = page.locator(".rain-alert");
  await expect(alert.getByRole("status")).toContainText(
    "Rain possible in FP2 Wed 14:00 · 5 of 9 centres expect rain, 4 dry",
  );
  await alert.getByRole("button", { name: "Open FP2" }).click();
  await expect(page.getByRole("tab", { name: /FP2/ })).toHaveAttribute(
    "aria-selected",
    "true",
  );
  const outlook = page.getByRole("region", { name: "Rain outlook" });
  await expect(outlook.getByRole("status")).toHaveText("Rain possible");
  // It already rains in the hour before FP2.
  await expect(
    outlook.getByText("Rain is forecast from the first hour of the session"),
  ).toBeVisible();
  await expect(outlook.getByText(/No measurement at the track/)).toBeVisible();

  // Closed, it stays closed, also after another page.
  await openPage(page, "Weekend overview");
  await alert.getByRole("button", { name: "Close the rain alert" }).click();
  await expect(alert).toHaveCount(0);
  await openPage(page, "Session dashboard");
  await openPage(page, "Weekend overview");
  await expect(
    page.getByRole("list", { name: "Sessions at a glance" }),
  ).toBeVisible();
  await expect(alert).toHaveCount(0);
});

test("a dry session has an outlook, but no alert", async ({ page }) => {
  await setWeekend(page, "2026-11-19", RACE);
  await page.goto("/");
  await expect(
    page.getByRole("list", { name: "Sessions at a glance" }),
  ).toBeVisible();
  await expect(page.locator(".rain-alert")).toHaveCount(0);
  await openPage(page, "Session dashboard");
  await expect(
    page.getByRole("region", { name: "Rain outlook" }).getByRole("status"),
  ).toHaveText("Most centres stay dry");
});

test("the strategy timeline: when rain may start, and the maps' hour", async ({
  page,
}) => {
  await setWeekend(page, "2026-11-18", RACE);
  await page.goto("/");
  await openPage(page, "Session dashboard");
  await expect(
    page
      .getByRole("region", { name: "Rain outlook" })
      .getByText(/^May start between 13:00 and 14:00 \(\d centres\)$/),
  ).toBeVisible();

  const timeline = page.getByRole("region", { name: "Strategy timeline" });
  const row = (name: string) =>
    timeline
      .getByRole("row")
      .filter({ has: page.getByRole("rowheader", { name, exact: true }) });
  // 3 hours before the race, its 3 hours, 3 after.
  await expect(timeline.getByRole("columnheader")).toHaveCount(10);
  await expect(row("Plan").getByRole("cell", { name: "Race" })).toHaveAttribute(
    "colspan",
    "3",
  );
  await expect(row("Centres expecting rain").getByRole("cell")).toHaveText([
    ...Array(4).fill("0 of 9"),
    ...Array(5).fill("5 of 9"),
  ]);
  await expect(row("Rain start").getByText("May start")).toBeVisible();

  // An hour moves the maps, and the maps' slider moves the hour.
  const slider = page.getByRole("slider", { name: "Time shown on the maps" });
  const hour = (clock: string) =>
    timeline.getByRole("button", { name: `${clock}, show on the maps` });
  await expect(hour("12:00")).toHaveAttribute("aria-pressed", "true");
  await hour("13:00").click();
  await expect(slider).toHaveAttribute("aria-valuetext", "13:00");
  await page.keyboard.press("ArrowRight");
  await expect(hour("14:00")).toBeFocused();
  await expect(slider).toHaveAttribute("aria-valuetext", "14:00");
  await page.keyboard.press("Home");
  await expect(hour("11:00")).toHaveAttribute("aria-pressed", "true");
  await slider.focus();
  await page.keyboard.press("End");
  await expect(slider).toHaveAttribute("aria-valuetext", "16:00");
  await expect(hour("16:00")).toHaveAttribute("aria-pressed", "true");
  // The maps do not reach 3 hours before.
  await expect(hour("09:00")).toHaveCount(0);

  // Keep the name and start, but shorten the race past the selected hour.
  await page.getByRole("button", { name: "Edit sessions" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Session 1 length in minutes").fill("60");
  await dialog.getByRole("button", { name: "Save", exact: true }).click();
  await expect(timeline.getByRole("columnheader")).toHaveCount(8);
  await expect(hour("12:00")).toHaveAttribute("aria-pressed", "true");
  await expect(slider).toHaveAttribute("aria-valuetext", "12:00");
  await expect(row("Rain start")).toHaveCount(0);
});

test("a long timeline scrolls in its card, not the page", async ({ page }) => {
  await setWeekend(page, "2026-11-18", [
    { name: "24 hours", day: 0, time: "12:00", minutes: 24 * 60 },
  ]);
  await page.goto("/");
  await openPage(page, "Session dashboard");
  const timeline = page.getByRole("region", { name: "Strategy timeline" });
  await expect(timeline.getByRole("columnheader")).toHaveCount(31);
  const over = () =>
    page.evaluate(
      () =>
        document.documentElement.scrollWidth -
        document.documentElement.clientWidth,
    );
  expect(await over()).toBeLessThanOrEqual(0);
  // The names of the rows stay in view.
  const wrap = timeline.locator(".table-wrap");
  await wrap.scrollIntoViewIfNeeded();
  await wrap.evaluate((element) => (element.scrollLeft = 400));
  await expect(
    timeline.getByRole("rowheader", { name: "Temperature" }),
  ).toBeInViewport();
});

test("an open page lets its forecast age, without asking again", async ({
  page,
  services,
}) => {
  await page.clock.install({ time: TEST_TIME });
  await page.goto("/");
  const alert = page.locator(".rain-alert");
  await expect(alert).toContainText("Rain possible in FP2");
  const app = page.locator(".app");
  const forecastRequests = () =>
    services.requests.filter((host) => host === "api.open-meteo.com").length;
  const asked = forecastRequests();

  await page.clock.fastForward(4 * 60 * MINUTE);
  await expect(
    page.getByText(/^This forecast is from 10:20\. Refresh for a newer one/),
  ).toBeVisible();
  await expect(alert).toContainText("forecast from 10:20");

  // Too old: no alert, no sun and no figures it cannot stand for.
  await page.clock.fastForward(9 * 60 * MINUTE);
  await expect(
    page.getByText(/^This forecast is from 10:20 and too old to rely on/),
  ).toBeVisible();
  await expect(alert).toHaveCount(0);
  await expect(
    page.getByRole("img", { name: "Rain not known" }).first(),
  ).toBeVisible();
  await expect(app).not.toHaveAttribute("data-sky", /./);
  await expect(
    page.getByRole("list", { name: "Sessions at a glance" }),
  ).not.toContainText("expect rain");
  expect(forecastRequests()).toBe(asked);

  // Another page asks again; without a connection the old one is all there is.
  services.offline = true;
  await openPage(page, "Session dashboard");
  await expect(
    page.getByRole("region", { name: "Rain outlook" }).getByRole("status"),
  ).toHaveText("Forecast too old for a rain alert");
  const combined = page.getByRole("region", { name: "Combined" });
  await expect(combined).toContainText("Forecast too old for a rain verdict");
  await expect(combined).not.toContainText("expect rain");
  await expect(combined).not.toContainText("0.0 mm");
  const timeline = page.getByRole("region", { name: "Strategy timeline" });
  await expect(timeline.getByText("FP1")).toBeVisible();
  await expect(
    timeline.getByRole("rowheader", { name: "Centres expecting rain" }),
  ).toHaveCount(0);
});

test("missing rain is not a dry weekend", async ({ page, services }) => {
  onlyOpenMeteo(services);
  changeRain(services, () => 0);
  await page.goto("/");
  await expect(page.locator(".app")).toHaveAttribute("data-sky", "sun");
  // The refreshed forecast must also replace the sky behind the page.
  changeRain(services, () => null);
  await page.getByRole("button", { name: "Refresh forecasts" }).click();
  const tiles = page.getByRole("list", { name: "Sessions at a glance" });
  await expect(tiles.getByRole("button")).toHaveCount(5);
  await expect(tiles.getByRole("img", { name: "Rain not known" })).toHaveCount(
    5,
  );
  await expect(tiles.getByText("No rain value")).toHaveCount(5);
  await expect(page.locator(".app")).not.toHaveAttribute("data-sky", /./);
  await openPage(page, "Session dashboard");
  await expect(
    page.getByText("No forecast gives rain for this session yet."),
  ).toBeVisible();
  await expect(
    page.getByRole("region", { name: "Rain outlook" }).getByRole("status"),
  ).toHaveText("Too little rain data to say");
  await expect(
    page
      .getByRole("region", { name: "Strategy timeline" })
      .getByRole("row", { name: /Centres expecting rain/ })
      .getByRole("cell"),
  ).toHaveText(Array(7).fill("–"));
});

test("when a wet session ends, its sky clears if the next session is unknown", async ({
  page,
  services,
}) => {
  onlyOpenMeteo(services);
  await page.clock.install({ time: new Date("2026-11-17T22:56:00Z") });
  await setWeekend(page, "2026-11-17", [
    { name: "Practice", day: 0, time: "23:00", minutes: 60 },
    { name: "Race", day: 1, time: "01:00", minutes: 60 },
  ]);
  changeRain(services, (_, time) => (time === "2026-11-17T23:00" ? 1 : null));
  await page.goto("/");
  await expect(page.locator(".app")).toHaveAttribute("data-sky", "rain");
  await page.clock.fastForward(10 * MINUTE);
  await expect(page.locator(".rain-alert")).toHaveCount(0);
  await expect(page.getByText("No rain value")).toBeVisible();
  await expect(page.locator(".app")).not.toHaveAttribute("data-sky", /./);
});

test("rain missing for a part of the session is not dry either", async ({
  page,
  services,
}) => {
  onlyOpenMeteo(services);
  // The rain of 08:00 to 09:00 at the track is stamped 08:00 UTC.
  changeRain(services, (value, time) =>
    time === "2026-11-18T08:00" ? null : value,
  );
  await setWeekend(page, "2026-11-18", [
    { name: "FP1", day: 0, time: "08:00", minutes: 120 },
    { name: "FP2", day: 0, time: "10:00", minutes: 60 },
  ]);
  await page.goto("/");
  const tiles = page.getByRole("list", { name: "Sessions at a glance" });
  const first = tiles.getByRole("button", { name: /FP1/ });
  await expect(
    first.getByText(/^0 of 8 expect rain, 8 incomplete$/),
  ).toBeVisible();
  await expect(
    first.getByRole("img", { name: "Rain not known" }),
  ).toBeVisible();
  // The next session has every hour, all of them 0 mm: that one is dry.
  const second = tiles.getByRole("button", { name: /FP2/ });
  await expect(second.getByText("0 of 8 expect rain")).toBeVisible();
  await expect(second.getByRole("img")).toHaveCount(0);
});

test("a refresh during a session keeps the hours that have passed", async ({
  page,
}) => {
  await page.clock.setFixedTime(new Date("2026-11-18T07:50:00Z"));
  await setWeekend(page, "2026-11-18", RACE);
  await page.goto("/");
  await openPage(page, "Session dashboard");
  const combined = page.getByRole("region", { name: "Combined" });
  await expect(combined.getByText("5 of 9 expect rain").first()).toBeVisible();
  const total = combined.locator(".stat").filter({ hasText: "Rain" }).first();
  const before = await total.innerText();

  // 14:10 at the track: the answers now start at 14:00.
  await page.clock.setFixedTime(new Date("2026-11-18T13:10:00Z"));
  await page.getByRole("button", { name: "Refresh forecasts" }).click();
  await expect(page.getByText("Updated 14:10")).toBeVisible();
  await expect(combined.getByText(/incomplete/)).toHaveCount(0);
  await expect(total).toHaveText(before, { useInnerText: true });
  // Also after the app was closed in between.
  await page.reload();
  await openPage(page, "Session dashboard");
  await expect(combined.getByText("5 of 9 expect rain").first()).toBeVisible();
  await expect(combined.getByText(/incomplete/)).toHaveCount(0);
  await expect(
    page
      .getByRole("region", { name: "Rain outlook" })
      .getByText(/in what is left of the session/),
  ).toBeVisible();
});

test("history: a weekend after New Year has 20 past years", async ({
  page,
  services,
}) => {
  await setWeekend(page, "2027-01-01", RACE);
  await page.goto("/");
  await openPage(page, "History");
  const years = page.getByRole("region", { name: "Year by year" });
  await expect(years.getByRole("rowheader")).toHaveCount(20);
  await expect(years.getByRole("rowheader").first()).toHaveText("2025/26");
  await expect(years.getByRole("columnheader").nth(1)).toHaveText("30 Dec");
  expect(
    services.requests.filter((host) => host === "archive-api.open-meteo.com"),
  ).toHaveLength(20);
});
