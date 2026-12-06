import { expect, test } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

const output = ".query-output";
const errorOutput = `${output} .output-error`;
const resultTable = `${output} .result-table`;
const actionOutput = `${output} .dialogue-output`;
const localOrigin = new URL(
  process.env.PLAYWRIGHT_BASE_URL ?? "http://127.0.0.1:5297/",
).origin;

async function submitSql(page, sql, { keyboard = false } = {}) {
  const editor = page.getByRole("textbox", { name: "SQL query editor" });
  await page.getByRole("button", { name: "Clear" }).click();
  await editor.click();
  const codeMirrorContent = page.locator(".cm-editor .cm-content");
  await codeMirrorContent.waitFor({ state: "visible" });
  await codeMirrorContent.focus();
  await expect.poll(() => codeMirrorContent.evaluate((element) =>
    document.activeElement === element)).toBe(true);
  await page.keyboard.type(sql);
  await expect(codeMirrorContent).toContainText(sql.split("\n")[0]);
  await page.waitForTimeout(50);
  const executionCompleted = page.evaluate(() => new Promise((resolve, reject) => {
    const button = document.querySelector(".execute-button");
    if (!(button instanceof HTMLButtonElement)) {
      reject(new Error("SQL execute button was not found."));
      return;
    }
    let sawDisabled = button.disabled;
    const observer = new MutationObserver(() => {
      if (button.disabled) sawDisabled = true;
      if (sawDisabled && !button.disabled) {
        clearTimeout(timeout);
        observer.disconnect();
        resolve();
      }
    });
    const timeout = setTimeout(() => {
      observer.disconnect();
      reject(new Error("SQL execution did not return to the ready state."));
    }, 15_000);
    observer.observe(button, { attributes: true, attributeFilter: ["disabled"] });
  }));
  if (keyboard) {
    await editor.press("Control+Enter");
  } else {
    await page.getByRole("button", { name: /Execute query/ }).click();
  }
  await executionCompleted;
}

async function runSelect(page, sql, expectedText) {
  await submitSql(page, sql);
  await expect(page.locator(resultTable)).toContainText(expectedText);
  return page.locator(resultTable).innerText();
}

async function firstResultRow(page) {
  return page.locator(`${resultTable} tbody tr`).first().locator("td").allTextContents();
}

async function runAction(page, action, targetId, expectedText) {
  await submitSql(
    page,
    `INSERT INTO player_actions (action_type, target_id)\nVALUES ('${action}', ${targetId});`,
  );
  await expect(page.locator(actionOutput)).toContainText(expectedText);
}

async function expectActionError(page, action, targetId, expectedText) {
  await submitSql(
    page,
    `INSERT INTO player_actions (action_type, target_id)\nVALUES ('${action}', ${targetId});`,
  );
  await expect(page.locator(errorOutput)).toContainText(expectedText);
}

test("SQL-driven release acceptance journey, accessibility, and load timings", async ({ page, browser }, testInfo) => {
  const consoleErrors = [];
  const pageErrors = [];
  const failedLocalRequests = [];
  const metadata = {
    browser: testInfo.project.name,
    version: browser.version(),
    platform: process.platform,
    startedAt: new Date().toISOString(),
  };
  let axeResult;
  const loadMetrics = {};
  let interceptedWorkers = 0;

  page.on("console", (message) => {
    if (message.type() === "error") consoleErrors.push(message.text());
  });
  page.on("pageerror", (error) => pageErrors.push(error.message));
  page.on("requestfailed", (request) => {
    if (request.url().startsWith(`${localOrigin}/`)) {
      failedLocalRequests.push(`${request.method()} ${request.url()}: ${request.failure()?.errorText ?? "unknown error"}`);
    }
  });

  await page.route(/\/assets\/sqlWorker-[^/]+\.js(?:\?.*)?$/, async (route) => {
    interceptedWorkers += 1;
    if (interceptedWorkers === 1) {
      await route.fulfill({
        status: 200,
        contentType: "text/javascript",
        headers: { "cache-control": "no-store" },
        body: `self.addEventListener("message", (event) => {
          const { requestId, generation, type } = event.data ?? {};
          if (type === "initialize") self.postMessage({ requestId, generation, ok: true });
        });`,
      });
      return;
    }
    await route.continue();
  });

  const navigationStartedAt = Date.now();
  await page.goto("./");
  await expect(page.getByRole("heading", { name: "SQL Barangay" })).toBeVisible();
  await expect(page.getByRole("button", { name: /Execute query/ })).toBeEnabled();
  loadMetrics.interactiveMs = Date.now() - navigationStartedAt;
  await expect(page.locator(".phaser-mount canvas")).toHaveCount(1);
  loadMetrics.phaserCanvasMs = Date.now() - navigationStartedAt;
  loadMetrics.initialJs = await page.evaluate(() => performance.getEntriesByType("resource")
    .filter((entry) => entry.initiatorType === "script" && entry.name.includes("/assets/"))
    .reduce((total, entry) => total + entry.transferSize, 0));
  loadMetrics.heapUsedBytes = await page.evaluate(() => performance.memory?.usedJSHeapSize ?? null);
  await page.screenshot({ path: testInfo.outputPath("initial-viewport.png") });

  await page.keyboard.press("Tab");
  const focusedControl = await page.evaluate(() => ({
    tag: document.activeElement?.tagName,
    text: document.activeElement?.textContent?.trim(),
    focusVisible: document.activeElement?.matches(":focus-visible") ?? false,
  }));
  expect(focusedControl.text).toMatch(/Save/);
  expect(focusedControl.focusVisible).toBe(true);

  axeResult = await new AxeBuilder({ page }).analyze();
  await testInfo.attach("axe-initial.json", {
    body: Buffer.from(JSON.stringify(axeResult, null, 2)),
    contentType: "application/json",
  });

  await submitSql(page, "SELECT id, name FROM locations ORDER BY id;");
  await expect(page.locator(errorOutput)).toContainText(/timed out/i);
  expect(interceptedWorkers).toBe(1);
  await submitSql(
    page,
    "SELECT id, name FROM locations ORDER BY id;",
  );
  await expect(page.locator(resultTable)).toContainText("Riverside");
  expect(interceptedWorkers).toBeGreaterThanOrEqual(2);
  loadMetrics.workerRecoveryMs = Date.now() - navigationStartedAt;
  await submitSql(page, "SELECT FROM;", { keyboard: true });
  await expect(page.locator(errorOutput)).toContainText(/sql|syntax|statement/i);

  await runAction(page, "CHOOSE_BACKGROUND", 1, "background");
  await runSelect(page, "SELECT character_id, background_name FROM current_life;", "New Resident");
  const originalCharacterId = await page.locator(`${resultTable} tbody tr td`).first().innerText();

  await runAction(page, "TRAVEL", 2, "Sari-Sari Store");
  await runAction(page, "TALK", 1, "Maria");
  await runAction(page, "ACCEPT_QUEST", 1, "Missing Package");
  await runAction(page, "DIALOGUE", 1, "receipt");
  await runAction(page, "TRAVEL", 5, "Plaza");
  await runAction(page, "INVESTIGATE", 1, "Muddy Receipt");
  await runAction(page, "TALK", 5, "Jun");
  await runAction(page, "DIALOGUE", 4, "package");
  await runAction(page, "TRAVEL", 3, "Barangay Hall");
  await runAction(page, "TRAVEL", 4, "School");
  await runAction(page, "INVESTIGATE", 2, "package");
  await expect(page.locator(".quest-panel").filter({ hasText: "Help Aling Maria trace a package" })
    .locator(".quest-badge")).toHaveText("COMPLETED");

  await runAction(page, "TRAVEL", 3, "Barangay Hall");
  await runAction(page, "TRAVEL", 5, "Plaza");
  await runAction(page, "TRAVEL", 6, "Public Market");
  await runAction(page, "ACCEPT_JOB", 1, "Market Helper");
  await runSelect(page, "SELECT money, hunger, energy, minutes FROM player_status;", "money");
  const [moneyBeforeWork, hungerBeforeWork, energyBeforeWork, minutesBeforeWork] =
    (await firstResultRow(page)).map(Number);
  await runAction(page, "WORK", 1, "earned");
  await runSelect(page, "SELECT money, hunger, energy, minutes FROM player_status;", "money");
  const [moneyAfterWork, hungerAfterWork, energyAfterWork, minutesAfterWork] =
    (await firstResultRow(page)).map(Number);
  expect(moneyAfterWork).toBeGreaterThan(moneyBeforeWork);
  expect(hungerAfterWork).toBeGreaterThanOrEqual(hungerBeforeWork);
  expect(energyAfterWork).toBeLessThan(energyBeforeWork);
  expect(minutesAfterWork).toBeGreaterThan(minutesBeforeWork);
  await runAction(page, "TRAVEL", 5, "Plaza");
  await runAction(page, "TRAVEL", 2, "Sari-Sari Store");
  await runAction(page, "BUY_ITEM", 4, "Bread");
  await runAction(page, "SELL_ITEM", 4, "Bread");
  await runAction(page, "BUY_ITEM", 3, "Rice");
  await runAction(page, "TRAVEL", 1, "Player's House");
  await runAction(page, "COOK", 2, "Rice Meal");
  await runAction(page, "EAT_ITEM", 7, "Rice Meal");

  await runSelect(
    page,
    "SELECT day, minutes, hunger, energy, money FROM player_status;",
    "day",
  );
  const [dayBeforeSleepValue, minutesBeforeSleepValue, , energyBeforeSleepValue] = await firstResultRow(page);
  const dayBeforeSleep = Number(dayBeforeSleepValue);
  const minutesBeforeSleep = Number(minutesBeforeSleepValue);
  const energyBeforeSleep = Number(energyBeforeSleepValue);

  await runAction(page, "SLEEP", 1, "slept");
  await runSelect(page, "SELECT day, minutes, location_id FROM player_status;", "day");
  let [weatherDayValue, weatherMinutesValue, locationValue] = await firstResultRow(page);
  const weatherDayAfterSleep = Number(weatherDayValue);
  let weatherMinutes = Number(weatherMinutesValue);
  let locationId = Number(locationValue);
  let weatherDay = weatherDayAfterSleep;
  let travelCount = 0;
  while (weatherDay < 2 && travelCount < 40) {
    const destinationId = locationId === 1 ? 6 : 1;
    await runAction(page, "TRAVEL", destinationId, destinationId === 1 ? "Player's House" : "Public Market");
    locationId = destinationId;
    weatherMinutes += 20;
    if (weatherMinutes >= 1440) {
      weatherDay += Math.floor(weatherMinutes / 1440);
      weatherMinutes %= 1440;
    }
    travelCount += 1;
  }
  expect(weatherDay).toBe(2);

  await runSelect(page, "SELECT day, minutes, location_id FROM player_status;", "day");
  [weatherDayValue, weatherMinutesValue, locationValue] = await firstResultRow(page);
  weatherMinutes = Number(weatherMinutesValue);
  locationId = Number(locationValue);
  if (weatherMinutes >= 1260 || weatherMinutes < 360) {
    if (locationId !== 1) {
      await runAction(page, "TRAVEL", 1, "Player's House");
    }
    await runAction(page, "SLEEP", 1, "slept");
  }
  await runSelect(page, "SELECT day, minutes, location_id FROM player_status;", "day");
  [weatherDayValue, weatherMinutesValue, locationValue] = await firstResultRow(page);
  weatherMinutes = Number(weatherMinutesValue);
  locationId = Number(locationValue);

  if (locationId !== 6) {
    await runAction(page, "TRAVEL", 6, "Public Market");
  }
  await runAction(page, "WORK", 1, "earned");
  weatherMinutes += 120;

  for (let cycle = 0; weatherMinutes < 720 && cycle < 20; cycle += 1) {
    await runAction(page, "TRAVEL", 5, "Plaza");
    weatherMinutes += 20;
    if (weatherMinutes >= 720) break;
    await runAction(page, "TRAVEL", 6, "Public Market");
    weatherMinutes += 20;
  }
  expect(weatherMinutes).toBeGreaterThanOrEqual(720);

  await runAction(page, "TRAVEL", 1, "Player's House");
  await runAction(page, "TRAVEL", 11, "Riverside");
  await runSelect(page, "SELECT day, minutes, weather FROM player_status;", "weather");
  const [fishDay, fishMinutes, fishWeather] = await firstResultRow(page);
  expect(Number(fishDay)).toBe(2);
  expect(Number(fishMinutes)).toBeGreaterThanOrEqual(720);
  expect(fishWeather).toBe("Rainy");
  await expectActionError(page, "FISH", 11, /rain/i);
  const cookingHistory = await runSelect(page, "SELECT * FROM my_cooking_history;", "Rice Meal");
  expect(cookingHistory).toContain("Rice Meal");

  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.locator(".save-alert, .database-status").first()).toBeVisible();
  await expect(page.locator(".save-alert")).toHaveCount(0);
  await expect(page.locator(".database-status")).toContainText("All progress saved locally.");
  await page.reload();
  await expect(page.getByRole("heading", { name: "SQL Barangay" })).toBeVisible();
  await runSelect(page, "SELECT * FROM my_cooking_history;", "Rice Meal");
  await expect(page.locator(".quest-panel").filter({ hasText: "Help Aling Maria trace a package" })
    .locator(".quest-badge")).toHaveText("COMPLETED");
  await runAction(page, "TRAVEL", 1, "Player's House");
  await runAction(page, "TRAVEL", 2, "Sari-Sari Store");
  await runAction(page, "TALK", 1, "Maria");
  await runSelect(
    page,
    "SELECT id, prompt FROM dialogue_options WHERE option_key = 'MARIA_ERRAND';",
    "delivery",
  );
  const mariaErrandOptionId = Number(await page.locator(`${resultTable} tbody tr td`).first().innerText());
  await runAction(page, "DIALOGUE", mariaErrandOptionId, "bread");
  await runSelect(page, "SELECT * FROM available_errands;", "A Loaf");
  await runAction(page, "ACCEPT_ERRAND", 1, "Errand accepted");
  await runAction(page, "BUY_ITEM", 4, "Bread");
  await runAction(page, "TRAVEL", 1, "Player's House");
  await runAction(page, "TRAVEL", 13, "Residential Area");
  await runAction(page, "COMPLETE_ERRAND", 1, "Errand complete");
  await runAction(page, "TRAVEL", 1, "Player's House");
  await runAction(page, "TRAVEL", 2, "Sari-Sari Store");
  await runAction(page, "TRAVEL", 3, "Barangay Hall");
  await runAction(page, "TALK", 18, "Niko");

  await runAction(page, "START_MYSTERY", 3, "Investigation started");
  await runSelect(page, "SELECT status FROM mystery_status;", "ACTIVE");
  await page.setViewportSize({ width: 390, height: 844 });
  const mobileCanvasWidth = await page.locator(".phaser-mount canvas").evaluate((canvas) => canvas.clientWidth);
  const mobileDocumentWidth = await page.evaluate(() => document.documentElement.scrollWidth);
  expect(mobileCanvasWidth).toBeGreaterThan(0);
  expect(mobileDocumentWidth).toBeLessThanOrEqual(390);
  await page.setViewportSize({ width: 1440, height: 1000 });
  page.once("dialog", (dialog) => dialog.accept());
  await page.getByRole("button", { name: "New Life" }).click();
  await expect(page.locator(".database-status")).toContainText("New life started. Previous progress is archived.");
  await runSelect(page, "SELECT character_id FROM current_life;", "character_id");
  const newCharacterId = await page.locator(`${resultTable} tbody tr td`).first().innerText();
  expect(newCharacterId).not.toBe(originalCharacterId);
  await runSelect(page, "SELECT COUNT(*) AS quantity FROM inventory;", "0");
  await runSelect(page, "SELECT character_id FROM my_archived_lives;", originalCharacterId);
  await expect(page.locator(".phaser-mount canvas")).toHaveCount(1);
  loadMetrics.totalJourneyMs = Date.now() - navigationStartedAt;
  await page.screenshot({ path: testInfo.outputPath("final-viewport.png") });

  const localScriptBytes = await page.evaluate(() => performance.getEntriesByType("resource")
    .filter((entry) => entry.initiatorType === "script" && entry.name.includes("/assets/"))
    .reduce((total, entry) => total + entry.transferSize, 0));
  loadMetrics.scriptBytesAfterRefresh = localScriptBytes;
  await testInfo.attach("browser-metadata.json", {
    body: Buffer.from(JSON.stringify(metadata, null, 2)),
    contentType: "application/json",
  });
  await testInfo.attach("load-metrics.json", {
    body: Buffer.from(JSON.stringify(loadMetrics, null, 2)),
    contentType: "application/json",
  });
  await testInfo.attach("browser-console.json", {
    body: Buffer.from(JSON.stringify({ consoleErrors, pageErrors, failedLocalRequests }, null, 2)),
    contentType: "application/json",
  });
  await testInfo.attach("axe-summary.json", {
    body: Buffer.from(JSON.stringify({
      violations: axeResult.violations.map(({ id, impact, description, nodes }) => ({
        id,
        impact,
        description,
        count: nodes.length,
        targets: nodes.map((node) => node.target),
      })),
      passes: axeResult.passes.length,
      incomplete: axeResult.incomplete.map(({ id, impact, description }) => ({ id, impact, description })),
    }, null, 2)),
    contentType: "application/json",
  });

  expect(dayBeforeSleep).toBeGreaterThanOrEqual(1);
  expect(minutesBeforeSleep).toBeGreaterThan(0);
  expect(energyBeforeSleep).toBeGreaterThan(0);
  expect(newCharacterId).not.toBe("");
  expect(consoleErrors).toEqual([]);
  expect(pageErrors).toEqual([]);
  expect(failedLocalRequests).toEqual([]);
  expect(axeResult.violations.filter((violation) => ["critical", "serious"].includes(violation.impact)))
    .toEqual([]);
});
