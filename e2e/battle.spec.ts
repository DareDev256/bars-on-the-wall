/** Two rapper browsers and one crowd phone share a battle, on a real Convex backend. */
import { expect, test, type Browser, type Page } from "@playwright/test";
import { statSync } from "node:fs";

const RED = [
  "I paste my name where trains run late",
  "You tape yours up on a garden gate",
  "My glue sets hard and my ink stays loud",
  "Your ink ran off when it saw the crowd",
];
const BLUE = "one two\nthree four\nfive six\nseven eight";
const PHONE = { width: 390, height: 844 };
const DESK = { width: 1280, height: 800 };

// Set SHOTS=1 to write the pictures used in docs/screenshots.
const shot = async (page: Page, name: string, settle = true) => {
  if (!process.env.SHOTS) return;
  if (settle) await page.waitForTimeout(500);
  await page.screenshot({ path: `docs/screenshots/2026-12-31_battle-${name}.png` });
};

/** Nothing on the page is wider than the screen. */
const fits = async (page: Page) =>
  expect(await page.evaluate(() => (document.querySelector("main")?.scrollWidth ?? 1e9) - innerWidth)).toBeLessThanOrEqual(0);

const errors: string[] = [];
async function open(browser: Browser, viewport: { width: number; height: number }, more = {}) {
  const page = await (await browser.newContext({ viewport, acceptDownloads: true, ...more })).newPage();
  page.on("pageerror", (e) => errors.push(e.message));
  return page;
}

/** The transcriber and its token, played by a stand-in, so no key or live service is used. */
async function standInMic(page: Page, heard: string[]) {
  await page.routeWebSocket(/\/api\/[^/]+\/sync/, (ws) => {
    const server = ws.connectToServer();
    server.onMessage((m) =>
      ws.send(
        String(m)
          .replace('"micReady":false', '"micReady":true')
          .replace('"ok":false,"reason":"no-key"', '"ok":true,"token":"stand-in","keyterms":[]'),
      ),
    );
  });
  await page.routeWebSocket(/assemblyai/, (ws) => {
    ws.onMessage(() => {});
    ws.send(JSON.stringify({ type: "Begin", id: "stand-in", configuration: { model: "assemblyai-stt-3-7-realtime" } }));
    setTimeout(() => {
      const words = heard.map((text, i) => ({ text, start: 3700 + i * 130, end: 3800 + i * 130 }));
      ws.send(JSON.stringify({ type: "Turn", turn_order: 0, words }));
    }, 5300);
  });
  await page.route(/ingest\..*sentry\.io/, (r) => r.abort());
}

async function callBattle(page: Page, name: string, beat = "Lights Out") {
  await page.goto("/");
  await page.getByRole("button", { name: "Start a battle" }).click();
  await page.getByLabel("Your name on the poster").fill(name);
  await page.getByRole("radio", { name: beat }).click();
  await page.getByRole("button", { name: "Put my name up" }).click();
  await page.waitForURL(/\/b\/[a-z0-9]{12}$/);
  const rival = await page.getByTestId("rival-link").inputValue();
  const crowd = await page.getByTestId("crowd-link").inputValue();
  expect(crowd).not.toContain("rival");
  return { rival, crowd };
}

async function takeCorner(page: Page, link: string, name: string) {
  await page.goto(link);
  await page.getByLabel("Your name on the poster").fill(name);
  await page.getByRole("button", { name: "Take the blue corner" }).click();
  // The key leaves the address bar as soon as it is used.
  await expect(page).toHaveURL(/\/b\/[a-z0-9]{12}$/);
}

async function openTyping(page: Page) {
  const box = page.getByLabel("Four bars, one per line");
  const link = page.getByRole("button", { name: "No mic? Type it" });
  await expect(box.or(link)).toBeVisible();
  if (!(await box.isVisible())) await link.click();
  return box;
}

test.afterEach(() => {
  expect(errors.splice(0)).toEqual([]);
});

test("watch the sample battle: two verses, votes, one paste-over", async ({ page }) => {
  await page.setViewportSize(DESK);
  await page.goto("/");
  await expect(page.getByRole("button", { name: "Watch a battle" })).toBeVisible();
  await page.waitForTimeout(500);
  await shot(page, "landing");
  const began = Date.now();
  await page.getByRole("button", { name: "Watch a battle" }).click();
  await expect(page.getByRole("status")).toContainText("Night Fox goes first");
  await expect(page.getByRole("status")).toContainText("answers on the same beat", { timeout: 15_000 });
  await page.waitForTimeout(3500);
  await shot(page, "sample-second-verse");
  await expect(page.getByTestId("votes-b")).toHaveText("7", { timeout: 15_000 });
  await expect(page.getByTestId("votes-a")).toHaveText("4");
  await expect(page.getByRole("status")).toContainText("Night Fox gets pasted over");
  await page.waitForTimeout(350);
  await shot(page, "sample-paste-over-moving", false);
  await expect(page.getByRole("button", { name: "Run it back" })).toBeVisible();
  const seconds = (Date.now() - began) / 1000;
  expect(seconds).toBeGreaterThan(15);
  expect(seconds).toBeLessThan(28);
  await shot(page, "sample-end");
});

test("the sample battle on a phone", async ({ browser }) => {
  const page = await open(browser, PHONE);
  await page.goto("/");
  await expect(page.getByRole("button", { name: "Watch a battle" })).toBeVisible();
  await page.waitForTimeout(500);
  await shot(page, "390-landing");
  await page.getByRole("button", { name: "Watch a battle" }).click();
  await page.waitForTimeout(6000);
  await shot(page, "390-sample");
  await expect(page.getByRole("button", { name: "Run it back" })).toBeVisible({ timeout: 30_000 });
  await fits(page);
  await shot(page, "390-sample-end");
});

test("two rappers and a crowd phone: verses, live words, votes, paste-over, poster", async ({ browser }) => {
  test.setTimeout(150_000);
  const red = await open(browser, DESK);
  const blue = await open(browser, PHONE);
  const fan = await open(browser, PHONE, { hasTouch: true, isMobile: true });

  const { rival, crowd } = await callBattle(red, "Night Fox");
  await expect(red.getByRole("img", { name: "QR code for the crowd view" })).toBeVisible();
  await shot(red, "waiting");
  await fan.goto(crowd);
  await expect(fan.getByText("Waiting for a rival")).toBeVisible();
  await expect(fan.getByRole("button", { name: "Take the blue corner" })).toHaveCount(0);

  await blue.goto(rival);
  await expect(blue.getByText("Night Fox called you out.")).toBeVisible();
  await shot(blue, "390-called-out");
  await takeCorner(blue, rival, "Brick Heron");
  await expect(blue.getByText("Night Fox has the mic")).toBeVisible();
  await expect(blue.getByRole("button", { name: "Drop it on the beat" })).toHaveCount(0);

  // Red types.
  await (await openTyping(red)).fill(RED.join("\n"));
  await shot(red, "your-verse");
  await red.getByRole("button", { name: "Drop it on the beat" }).click();
  await expect(fan.getByTestId("big-words")).toContainText("trains", { timeout: 15_000 });
  await expect(fan.locator("main")).toHaveAttribute("data-state", "first");
  await expect(fan.getByRole("button", { name: /Night Fox/ })).toBeDisabled();
  await shot(fan, "390-crowd-live-words");
  await shot(red, "first-verse");

  // The turn passes by itself. Blue taps.
  await expect(blue.getByText("Answer Night Fox.")).toBeVisible({ timeout: 20_000 });
  await expect(red.getByRole("button", { name: "Drop it on the beat" })).toHaveCount(0);
  await (await openTyping(blue)).fill(BLUE);
  await blue.getByRole("button", { name: "Tap it in" }).click();
  await expect(blue.locator(".tap")).toHaveText("one");
  await blue.waitForTimeout(2800);
  for (let i = 0; i < 8; i++) {
    await blue.locator(".tap").dispatchEvent("pointerdown");
    await blue.waitForTimeout(260);
    if (i === 4) await shot(blue, "390-tapping", false);
  }
  await expect(red.getByTestId("corner-b").getByTestId("poster-text")).toContainText("seven eight", { timeout: 10_000 });

  // The vote opens, for the crowd only.
  await expect(fan.locator("main")).toHaveAttribute("data-state", "voting", { timeout: 20_000 });
  await expect(red.getByRole("button", { name: /^Vote/ })).toHaveCount(0);
  await fan.getByRole("button", { name: /Night Fox/ }).click();
  await expect(red.getByTestId("votes-a")).toHaveText("1");
  await fan.getByRole("button", { name: /Brick Heron/ }).click();
  await expect(red.getByTestId("votes-a")).toHaveText("0");
  await expect(red.getByTestId("votes-b")).toHaveText("1");
  await expect(fan.getByRole("button", { name: /Brick Heron/ })).toHaveAttribute("aria-pressed", "true");
  await fits(fan);
  await shot(fan, "390-crowd-voted");
  await shot(red, "voting");

  await expect(fan.getByRole("status")).toContainText("Brick Heron takes the wall, 1 to 0", { timeout: 45_000 });
  await fan.waitForTimeout(3000);
  await shot(fan, "390-crowd-result");
  await shot(red, "result");
  await fits(fan);
  await fits(blue);
  await shot(blue, "390-rapper-result");

  // A share sheet cannot be driven here, so take the file path a computer takes.
  const saved = red.waitForEvent("download");
  await red.getByRole("button", { name: "Save the poster" }).click();
  const file = await saved;
  expect(file.suggestedFilename()).toBe("battle-night.png");
  expect(statSync(await file.path()).size).toBeGreaterThan(300_000);
  if (process.env.SHOTS) await file.saveAs("docs/screenshots/2026-12-31_battle-saved-poster.png");

  // Whoever opens the link later finds the finished wall, still.
  const late = await open(browser, DESK, { reducedMotion: "reduce" });
  await late.goto(crowd);
  await expect(late.getByRole("status")).toContainText("takes the wall");
});

test("a mic verse works in a battle, and no votes is a tie", async ({ browser }) => {
  test.setTimeout(150_000);
  const red = await open(browser, DESK);
  const blue = await open(browser, DESK);
  await standInMic(red, "cold paste on the brick and my name in the rain".split(" "));
  const { rival } = await callBattle(red, "Night Fox", "Subway Grit");
  await takeCorner(blue, rival, "Brick Heron");
  await red.getByRole("button", { name: "Rap it" }).click();
  await expect(red.getByText("Rap. We are listening.")).toBeVisible({ timeout: 10_000 });
  await expect(blue.getByTestId("corner-a").getByTestId("poster-text")).toContainText("cold paste", { timeout: 15_000 });
  // Red's four bars at 88 BPM have to run out first.
  await expect(blue.getByText("Answer Night Fox.")).toBeVisible({ timeout: 25_000 });
  await (await openTyping(blue)).fill(BLUE);
  await blue.getByRole("button", { name: "Drop it on the beat" }).click();
  await expect(red.getByRole("status")).toContainText("left to vote", { timeout: 25_000 });
  await expect(red.getByRole("status")).toContainText("Both posters stay up", { timeout: 45_000 });
  await shot(red, "tie");
});
