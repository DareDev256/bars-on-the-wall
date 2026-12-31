/**
 * What a rapper meets when the mic path breaks. The transcriber is played by a
 * stand-in inside the browser, so this needs no key and no live service.
 */
import { expect, test, type Page, type WebSocketRoute } from "@playwright/test";

const HEARD = "cold paste on the brick and my name in the rain".split(" ");
const TYPED = "one two\nthree four\nfive six\nseven eight";

const say = (ws: WebSocketRoute, message: unknown) => ws.send(JSON.stringify(message));

/** Hears one line early in bar one, then lets the test decide what breaks. */
function hearsOneLine(then: (ws: WebSocketRoute) => void) {
  return (ws: WebSocketRoute) => {
    ws.onMessage(() => {});
    say(ws, { type: "Begin", id: "stand-in", configuration: { model: "assemblyai-stt-3-7-realtime" } });
    setTimeout(() => {
      const words = HEARD.map((text, i) => ({ text, start: 3700 + i * 130, end: 3800 + i * 130 }));
      say(ws, { type: "Turn", turn_order: 0, words });
    }, 5300);
    setTimeout(() => then(ws), 6300);
  };
}

async function wall(page: Page, transcriber: (ws: WebSocketRoute) => void = () => {}) {
  const net = { up: true, refuseStart: false, holdPass: false, wires: new Set<WebSocketRoute>() };
  await page.routeWebSocket(/\/api\/[^/]+\/sync/, (ws) => {
    if (!net.up) return void ws.close();
    net.wires.add(ws);
    const server = ws.connectToServer();
    server.onMessage((m) => {
      if (!net.up) return;
      ws.send(
        String(m)
          .replace('"micReady":false', '"micReady":true')
          .replace('"ok":false,"reason":"no-key"', '"ok":true,"token":"stand-in","keyterms":[]'),
      );
    });
    ws.onMessage((m) => {
      if (!net.up) return;
      const { type, udfPath, requestId } = JSON.parse(String(m)) as { type: string; udfPath?: string; requestId?: number };
      if (net.refuseStart && type === "Mutation" && /^turns(\.js)?:start$/.test(udfPath ?? "")) {
        const errorData = { code: "rate-limited", message: "Slow down. Try again in 9 seconds." };
        return say(ws, { type: "MutationResponse", requestId, success: false, result: "refused", errorData, logLines: [] });
      }
      if (net.holdPass && type === "Action") return;
      server.send(m);
    });
  });
  await page.routeWebSocket(/assemblyai/, transcriber);
  // Run against the live site (E2E_BASE_URL), a pretend failure must not raise a real alert.
  await page.route(/ingest\..*sentry\.io/, (r) => r.abort());
  await page.goto("/");
  await page.getByRole("button", { name: "Take the wall" }).click();
  await page.waitForURL(/\/r\/[a-z0-9]{12}$/);
  await expect(page.getByRole("button", { name: "Rap it" })).toBeVisible({ timeout: 20_000 });
  return net;
}

const box = (page: Page) => page.getByLabel("Four bars, one per line");
/** Every word that was heard is in the box. Which bar a word fell in depends on the machine. */
const boxHoldsWhatWasHeard = (page: Page) =>
  expect.poll(async () => (await box(page).inputValue()).split(/\s+/).join(" ")).toBe(HEARD.join(" "));
const goesOn = async (page: Page) => {
  await page.getByRole("button", { name: "Drop it on the beat" }).click();
  await expect(page.getByText(/Count in|Pasting your bars/)).toBeVisible({ timeout: 30_000 });
};

test("nothing breaks: a mic turn runs to its end and says nothing about trouble", async ({ page }) => {
  await wall(page, (ws) => {
    hearsOneLine(() => {})(ws);
    ws.onMessage((m) => {
      if (!String(m).includes("Terminate")) return;
      say(ws, { type: "Termination", session_duration_seconds: 15 });
      void ws.close({ code: 1000 });
    });
  });
  await page.getByRole("button", { name: "Rap it" }).click();
  await expect(page.getByText("We are listening")).toBeVisible({ timeout: 10_000 });
  await expect(page.locator("main")).toHaveAttribute("data-state", "inked", { timeout: 30_000 });
  await expect(page.getByTestId("poster-text")).toContainText("landed on the beat");
  await expect.poll(async () => (await page.getByTestId("poster-text").innerText()).replace(/\s+/g, "")).toContain(HEARD.join(""));
  await expect(page.getByRole("alert")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Rap it" })).toBeVisible();
});

test("the transcriber drops mid verse: it stops listening, keeps the words and hands them back", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await wall(page, hearsOneLine((ws) => void ws.close({ code: 4001, reason: "test" })));
  await page.getByRole("button", { name: "Rap it" }).click();
  await expect(page.getByRole("alert")).toContainText("The transcriber dropped out", { timeout: 20_000 });
  await expect(page.getByText("We are listening")).toHaveCount(0, { timeout: 3000 });
  await boxHoldsWhatWasHeard(page);
  // Each bar is its own line on the wall, so compare without the spaces.
  await expect.poll(async () => (await page.getByTestId("poster-text").innerText()).replace(/\s+/g, "")).toContain(HEARD.join(""));
  await page.screenshot({ path: "test-results/drop-mid-verse.png", fullPage: true });
  await goesOn(page);
});

test("the transcriber refuses at the door: told at once, free to type or try again", async ({ page }) => {
  await wall(page, (ws) => void ws.close({ code: 4008, reason: "busy" }));
  await page.getByRole("button", { name: "Rap it" }).click();
  await expect(page.getByRole("alert")).toContainText("Type your four bars", { timeout: 8000 });
  await expect(box(page)).toBeVisible({ timeout: 5000 });
  await expect(page.getByRole("button", { name: "Use the mic" })).toBeVisible();
  await box(page).fill(TYPED);
  await goesOn(page);
});

test("the mic pass never comes: it stops waiting instead of letting them rap to nobody", async ({ page }) => {
  const net = await wall(page);
  net.holdPass = true;
  await page.getByRole("button", { name: "Rap it" }).click();
  await expect(page.getByRole("alert")).toContainText("The transcriber did not answer", { timeout: 12_000 });
  await expect(box(page)).toBeVisible();
});

test("the network goes mid verse: the words are safe at once, and it carries on when it is back", async ({ page, context }) => {
  const net: Awaited<ReturnType<typeof wall>> = await wall(page, hearsOneLine(() => {
    net.up = false;
    void context.setOffline(true);
    for (const ws of net.wires) void ws.close();
    net.wires.clear();
  }));
  await page.getByRole("button", { name: "Rap it" }).click();
  await expect(page.getByRole("alert")).toContainText("Your connection dropped", { timeout: 25_000 });
  await boxHoldsWhatWasHeard(page);
  await page.screenshot({ path: "test-results/network-gone.png", fullPage: true });
  net.up = true;
  await context.setOffline(false);
  await goesOn(page);
});

test("the mic is refused: type instead, or ask again without a reload", async ({ page }) => {
  await page.addInitScript(() => {
    navigator.mediaDevices.getUserMedia = () => Promise.reject(new DOMException("no", "NotAllowedError"));
  });
  await wall(page);
  await page.getByRole("button", { name: "Rap it" }).click();
  await expect(page.getByRole("alert")).toContainText("No mic for us");
  await expect(box(page)).toBeVisible();
  await page.getByRole("button", { name: "Try the mic again" }).click();
  await expect(page.getByRole("button", { name: "Rap it" })).toBeVisible();
});

test("a mic prompt nobody answered does not block typed bars", async ({ page }) => {
  await page.addInitScript(() => {
    navigator.mediaDevices.getUserMedia = () => new Promise(() => {});
  });
  await wall(page);
  await page.getByRole("button", { name: "Rap it" }).click();
  await page.getByRole("button", { name: "No mic? Type it" }).click();
  await box(page).fill(TYPED);
  await goesOn(page);
});

test("typed lines stay in the box when the turn is refused", async ({ page }) => {
  const net = await wall(page);
  net.refuseStart = true;
  await page.getByRole("button", { name: "No mic? Type it" }).click();
  await box(page).fill(TYPED);
  await page.getByRole("button", { name: "Drop it on the beat" }).click();
  await expect(page.getByRole("alert")).toContainText("Slow down");
  await expect(box(page)).toHaveValue(TYPED);
});
