import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { createRequire } from "node:module";
import { mkdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { createServer } from "vite";

const require = createRequire(import.meta.url);
const { chromium } = require(process.env.FARM_PAWS_PLAYWRIGHT_PATH || "playwright");
let server, browser, baseUrl;

before(async () => {
  baseUrl = process.env.FARM_PAWS_BROWSER_URL;
  if (!baseUrl) {
    server = await createServer({
      root: fileURLToPath(new URL("../../", import.meta.url)), configFile: false, logLevel: "silent",
      cacheDir: fileURLToPath(new URL("../../../.tmp/controls-vite", import.meta.url)),
      server: { host: "127.0.0.1", port: 5173, strictPort: true }
    });
    await server.listen();
    baseUrl = server.resolvedUrls.local[0];
    console.log(JSON.stringify({ pid: process.pid, baseUrl, startedAt: new Date().toISOString() }));
  }
  browser = await chromium.launch({ headless: true, ...(process.env.FARM_PAWS_CHROME_PATH
    ? { executablePath: process.env.FARM_PAWS_CHROME_PATH } : { channel: "chrome" }) });
});

after(async () => {
  await browser?.close();
  await server?.close();
});

async function gamePage(t, game, { finishResponse = { ok: true, xpReward: 0 } } = {}) {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  t.after(() => context.close());
  const page = await context.newPage();
  const requests = { starts: 0, finishes: 0 };
  const finishPayloads = [];
  await page.clock.install();
  await page.route("https://telegram.org/**", route => route.fulfill({ contentType: "application/javascript", body: "" }));
  await page.route("**/api/farm-paws/start", route => {
    requests.starts++;
    return route.fulfill({ json: { ok: true, runId: "controls-qa", lang: "ru", dailyLimit: 5, dailyStarts: 1 } });
  });
  await page.route("**/api/farm-paws/finish", route => {
    requests.finishes++;
    finishPayloads.push(route.request().postDataJSON());
    return route.fulfill({ json: finishResponse });
  });
  await page.addInitScript(() => {
    Math.random = () => 0;
    window.Telegram = { WebApp: { initData: "controls-qa", ready() {}, expand() {}, setHeaderColor() {},
      setBackgroundColor() {}, disableVerticalSwipes() {}, enableClosingConfirmation() {}, disableClosingConfirmation() {} } };
    window.__tetrisCells = [];
    window.__pointerLog = [];
    for (const name of ["pointerdown", "pointerup", "pointercancel"]) {
      window.addEventListener(name, event => window.__pointerLog.push({
        type: name, id: event.pointerId, trusted: event.isTrusted,
        action: event.target.closest?.("[data-tetris-control]")?.dataset.tetrisControl
      }));
    }
    const clear = CanvasRenderingContext2D.prototype.clearRect;
    const fill = CanvasRenderingContext2D.prototype.fillRect;
    CanvasRenderingContext2D.prototype.clearRect = function (...args) {
      if (this.canvas.hasAttribute("data-tetris-board")) window.__tetrisCells = [];
      return clear.apply(this, args);
    };
    CanvasRenderingContext2D.prototype.fillRect = function (...args) {
      if (this.canvas.hasAttribute("data-tetris-board") &&
          ["#79c7ad", "#6f9bd1", "#e99061", "#f7cf72", "#9bc75d", "#ad8bd4", "#d783a5"].includes(this.fillStyle)) {
        window.__tetrisCells.push({ x: args[0], y: args[1] });
      }
      return fill.apply(this, args);
    };
  });
  await page.goto(baseUrl);
  await page.locator(`[data-action='open-${game}']`).click();
  await page.locator(game === "tetris" ? "[data-tetris-action='primary']" : "[data-action='start']").click();
  await page.waitForSelector(game === "tetris" ? "[data-tetris-screen][data-phase='playing']" : ".status-line");
  await page.clock.pauseAt(new Date(await page.evaluate(() => Date.now()) + 100));
  return { page, context, requests, finishPayloads };
}

test("Match 3 keeps the confirmed best score on the game picker after reopening", { timeout: 30_000 }, async t => {
  const vector = JSON.parse(await readFile(new URL("../match3Vector.json", import.meta.url), "utf8"));
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, reducedMotion: "reduce"
  });
  t.after(() => context.close());
  const page = await context.newPage();
  let starts = 0;
  await page.route("https://telegram.org/**", route => route.fulfill({ contentType: "application/javascript", body: "" }));
  await page.route("**/api/farm-paws/start", route => {
    starts++;
    return route.fulfill({ json: { ok: true, runId: "match3-record-qa", seed: vector.seed,
      lang: "ru", dailyLimit: 5, dailyStarts: 1, bestScore: 18 } });
  });
  await page.route("**/api/farm-paws/finish", route => route.fulfill({
    json: { ok: true, bestScore: 30, xpReward: 45 }
  }));
  await page.addInitScript(() => {
    window.Telegram = { WebApp: { initData: "match3-record-qa" } };
  });

  await page.goto(baseUrl);
  const card = page.locator("[data-action='open-match3']");
  const meta = card.locator(".game-choice-meta");
  assert.match(await meta.textContent(), /Лучший результат: 0$/u);
  await card.click();
  await page.locator("[data-match3-start]").click();
  await page.waitForFunction(() => window.localStorage.getItem("farm-paws-match3-best-score-v1") === "18");

  for (const [from, to] of vector.moves) {
    await page.locator(`[data-match3-cell="${from}"][aria-disabled="false"]`).click();
    await page.locator(`[data-match3-cell="${to}"][aria-disabled="false"]`).click();
  }
  await page.getByText("Питомец получил +45 XP", { exact: true }).waitFor();
  await page.locator("[data-match3-back]").click();
  assert.match(await meta.textContent(), /Лучший результат: 30$/u);

  await page.reload();
  assert.match(await meta.textContent(), /Лучший результат: 30$/u);
  assert.equal(starts, 1);
});

test("Memory banks each completed bonus and submits only the preserved score after a later loss", { timeout: 120_000 }, async t => {
  const { page, requests, finishPayloads } = await gamePage(t, "farm-paws", {
    finishResponse: { ok: true, xpReward: 30, bestScore: 38 }
  });
  await page.evaluate(() => {
    window.__memoryRoute = [];
    let previousCell = null;
    new MutationObserver(() => {
      const active = document.querySelector(".plot-button.is-active[data-cell]");
      const cell = active ? Number(active.getAttribute("data-cell")) : null;
      if (cell !== null && cell !== previousCell) window.__memoryRoute.push(cell);
      previousCell = cell;
    }).observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ["class"] });
  });
  const showRoute = async () => {
    await page.evaluate(() => { window.__memoryRoute = []; });
    const briefing = page.locator("[data-action='start-briefed-round']");
    if (await briefing.count()) await briefing.click();
    await page.clock.runFor(6000);
    await page.waitForSelector("[data-cell]:not([disabled])");
    const route = await page.evaluate(() => window.__memoryRoute);
    assert.ok(route.length > 0, "the route is read from the actual displayed cells");
    return await page.locator(".field-mode-chip").getAttribute("data-mode") === "reverse" ? route.reverse() : route;
  };
  for (let round = 1; round <= 7; round++) {
    for (const cell of await showRoute()) await page.locator(`[data-cell='${cell}']`).click();
    if (round < 7) await page.clock.runFor(900);
  }
  assert.equal(await page.locator(".score-pill > span").innerText(), "31");
  assert.match(await page.locator(".risk-panel [data-memory-secured]").innerText(), /\b31\b/u);
  assert.match(await page.locator(".risk-panel [data-memory-next-goal]").innerText(), /\+7.*38/su);
  assert.deepEqual(requests, { starts: 1, finishes: 0 });
  await page.locator("[data-action='risk']").click();
  for (const cell of await showRoute()) await page.locator(`[data-cell='${cell}']`).click();
  assert.equal(await page.locator(".score-pill > span").innerText(), "38");
  assert.match(await page.locator(".risk-panel [data-memory-secured]").innerText(), /\b38\b/u);
  assert.match(await page.locator(".risk-panel [data-memory-next-goal]").innerText(), /\+8.*46/su);
  assert.equal(await page.evaluate(() => localStorage.getItem("farm-paws-best-score-v2")), "38");
  assert.deepEqual(requests, { starts: 1, finishes: 0 });
  const artifacts = process.env.FARM_PAWS_BROWSER_ARTIFACTS;
  if (artifacts) {
    await mkdir(artifacts, { recursive: true });
    await page.screenshot({ path: join(artifacts, "memory-choice-38-target-46.png"), fullPage: true });
  }
  await page.locator("[data-action='risk']").click();
  const route = await showRoute();
  assert.match(await page.locator(".bonus-progress [data-memory-next-goal]").innerText(), /\+8.*46/su);
  await page.locator(`[data-cell='${route[0]}']`).click();
  assert.equal(await page.locator(".score-pill > span").innerText(), "39");
  assert.match(await page.locator(".bonus-progress [data-memory-secured]").innerText(), /\b38\b/u);
  assert.match(await page.locator(".bonus-progress [data-memory-at-risk]").innerText(), /\+1\b/u);
  assert.equal(await page.evaluate(() => localStorage.getItem("farm-paws-best-score-v2")), "38",
    "a partial bonus does not raise the record");
  const wrongCell = (route[1] + 1) % 9;
  for (let mistake = 0; mistake < 3; mistake++) await page.locator(`[data-cell='${wrongCell}']`).click();
  await page.locator(".reward-line", { hasText: "+30 XP" }).waitFor();
  assert.match(await page.locator("[data-memory-result-score]").innerText(), /\b38\b/u);
  assert.match(await page.locator("[data-memory-completed-bonus]").innerText(), /\b1\b/u);
  assert.match(await page.locator(".result-panel").innerText(), /38.*сохран|сохран.*38/isu);
  assert.match(await page.locator(".result-panel").innerText(), /Лучший результат: 38/u);
  assert.equal(await page.evaluate(() => localStorage.getItem("farm-paws-best-score-v2")), "38");
  assert.deepEqual(requests, { starts: 1, finishes: 1 });
  assert.equal(finishPayloads[0].game, "farm_paws");
  assert.equal(finishPayloads[0].runId, "controls-qa");
  assert.equal(finishPayloads[0].score, 38);
  assert.equal(finishPayloads[0].round, 9); assert.equal(finishPayloads[0].hpLeft, 0);
  await page.clock.runFor(2000);
  assert.equal(requests.finishes, 1, "completed bonus checkpoints grant no extra finish or reward");
  if (artifacts) await page.screenshot({ path: join(artifacts, "memory-failed-next-bonus-preserved-38.png"), fullPage: true });
});

test("Tetris keeps repeating the held control after a second finger releases rotate", async t => {
  const { page, context, requests } = await gamePage(t, "tetris");
  const cdp = await context.newCDPSession(page);
  const point = async (action, id) => {
    const box = await page.locator(`[data-tetris-control='${action}']`).boundingBox();
    return { x: box.x + box.width / 2, y: box.y + box.height / 2, id };
  };
  const down = await point("down", 1), rotate = await point("rotate", 2);
  const y = () => page.evaluate(() => Math.min(...window.__tetrisCells.map(cell => cell.y)));
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [down] });
  await page.clock.runFor(200);
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [down, rotate] });
  await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [rotate] });
  const release = await page.evaluate(() => window.__pointerLog.at(-1));
  assert.equal(release.type, "pointerup");
  assert.equal(release.action, "rotate");
  assert.equal(release.trusted, true);
  const heldY = await y();
  await page.clock.runFor(250);
  const continuedY = await y();
  assert.ok(continuedY > heldY, JSON.stringify({ heldY, continuedY,
    pointers: await page.evaluate(() => window.__pointerLog), cells: await page.evaluate(() => window.__tetrisCells) }));
  await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  const releasedY = await y();
  await page.clock.runFor(100);
  assert.equal(await y(), releasedY, "releasing the owner stops repetition");
  assert.deepEqual(requests, { starts: 1, finishes: 0 });
});

test("Memory game preserves keyboard focus after each answer", async t => {
  const { page, requests } = await gamePage(t, "farm-paws");
  await page.clock.runFor(4500);
  await page.locator("[data-cell='0']").focus();
  await page.keyboard.press("Space");
  assert.equal(await page.locator(".score-pill > span").innerText(), "1");
  assert.equal(await page.evaluate(() => document.activeElement.getAttribute("data-cell")), "0");
  await page.keyboard.press("Tab");
  await page.keyboard.press("Space");
  assert.equal(await page.locator(".score-pill > span").innerText(), "2");
  assert.equal(await page.evaluate(() => document.activeElement.getAttribute("data-cell")), "1");
  assert.deepEqual(requests, { starts: 1, finishes: 0 });
});

test("Memory game suspends the sequence in background and resumes the same attempt", async t => {
  const { page, requests } = await gamePage(t, "farm-paws");
  await page.clock.runFor(500);
  const active = await page.locator(".plot-button.is-active").getAttribute("data-cell");
  await page.evaluate(() => {
    Object.defineProperty(document, "hidden", { configurable: true, get: () => true });
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await page.clock.runFor(10000);
  assert.equal(await page.locator("[data-cell]:not([disabled])").count(), 0);
  assert.equal(await page.locator(".plot-button.is-active").getAttribute("data-cell"), active);
  await page.evaluate(() => {
    Object.defineProperty(document, "hidden", { configurable: true, get: () => false });
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await page.clock.runFor(4000);
  assert.equal(await page.locator("[data-cell]:not([disabled])").count(), 9);
  assert.equal(await page.locator(".score-pill > span").innerText(), "0");
  assert.equal(await page.locator(".heart-row > strong").innerText(), "❤️❤️❤️");
  assert.deepEqual(requests, { starts: 1, finishes: 0 });
});
