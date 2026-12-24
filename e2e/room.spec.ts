import { expect, test, type Page } from "@playwright/test";
import { statSync } from "node:fs";

const BARS = [
  "Cold paste on the brick and my name in the rain",
  "Let it drip let it stick leave a stain on the train",
  "Got a pocket full of static and a habit of chalk",
  "Flip a crack in the pavement to a map when I walk",
];

const errors: string[] = [];
const watch = (page: Page) => page.on("pageerror", (e) => errors.push(e.message));

async function openTyping(page: Page) {
  const box = page.getByLabel("Four bars, one per line");
  const link = page.getByRole("button", { name: "No mic? Type it" });
  await expect(box.or(link)).toBeVisible();
  if (!(await box.isVisible())) await link.click();
  return box;
}

test("watch the sample without signing in or using a mic", async ({ page }) => {
  watch(page);
  await page.goto("/");
  await expect(page.getByTestId("poster-text")).toContainText("Cold paste on the brick");
  await page.getByRole("button", { name: "Watch a turn" }).click();
  await expect(page.getByRole("button", { name: "Stop" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Watch a turn" })).toBeVisible({ timeout: 25_000 });
  await expect(page.getByTestId("poster-text")).toContainText("rhymes across");
  expect(errors).toEqual([]);
});

test("two browsers share a wall: typed turn, live words, reaction, export, pass", async ({ browser }) => {
  const host = await (await browser.newContext({ acceptDownloads: true })).newPage();
  const guest = await (await browser.newContext({ viewport: { width: 390, height: 844 } })).newPage();
  watch(host);
  watch(guest);

  await host.goto("/");
  await host.getByRole("button", { name: "Take the wall" }).click();
  await host.waitForURL(/\/r\/[a-z0-9]{12}$/);
  await guest.goto(host.url());
  await guest.getByLabel("Your name on the wall").fill("Second Voice");
  await guest.getByRole("button", { name: "Get on the wall" }).click();
  await expect(host.getByTestId("player")).toHaveCount(2);

  await (await openTyping(host)).fill(BARS.join("\n"));
  await host.getByRole("button", { name: "Drop it on the beat" }).click();

  // Words arrive on the other screen while the turn is still running.
  await expect(guest.getByTestId("poster-text")).toContainText("Cold paste", { timeout: 15_000 });
  await expect(guest.locator("main")).toHaveAttribute("data-state", "rapping");
  await expect(guest.getByTestId("poster-text")).not.toContainText("when I walk");
  await expect(guest.getByTestId("poster")).toBeVisible();

  await guest.getByRole("button", { name: /^FIRE/ }).click();
  await expect(host.getByTestId("stamp")).toHaveText("FIRE");

  await expect(host.locator("main")).toHaveAttribute("data-state", "inked", { timeout: 30_000 });
  await expect(guest.getByTestId("poster-text")).toContainText("when I walk");
  await expect(guest.getByTestId("poster-text")).toContainText("rhymes across");

  const download = host.waitForEvent("download");
  await host.getByRole("button", { name: "Save the poster" }).click();
  const file = await download;
  expect(file.suggestedFilename()).toBe("bars-on-the-wall-turn-1.png");
  expect(statSync(await file.path()).size).toBeGreaterThan(200_000);

  await host.getByRole("button", { name: "Pass the mic" }).click();
  await expect(guest.getByText("Your turn. Answer that.")).toBeVisible();

  // The answer, tapped in by hand.
  await (await openTyping(guest)).fill("one two\nthree four\nfive six\nseven eight");
  await guest.getByRole("button", { name: "Tap it in" }).click();
  const pad = guest.locator(".tap");
  await expect(pad).toHaveText("one");
  await guest.waitForTimeout(3600);
  for (let i = 0; i < 4; i++) {
    await pad.dispatchEvent("pointerdown");
    await guest.waitForTimeout(300);
  }
  await expect(host.getByTestId("poster-text")).toContainText("one two", { timeout: 10_000 });
  await guest.getByRole("button", { name: "End my turn" }).click();
  await expect(host.locator("main")).toHaveAttribute("data-state", "inked");
  expect(errors).toEqual([]);
});
