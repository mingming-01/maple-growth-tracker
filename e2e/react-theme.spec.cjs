const { test, expect } = require("@playwright/test");

async function installFixtures(page) {
  const character = {
    characterName: "테마검증",
    ocid: "theme-boundary-test-ocid",
    character_image: null,
    worldName: "크로아",
    job: "아크메이지(불,독)",
    guildName: "테스트",
    level: 280,
    experience: 123456789,
    experienceRate: "35.600",
    currentCombatPower: "887338916",
    bestCombatPower: 887338916,
    bestCombatPowerObservedAt: "2026-11-10T09:30:00+09:00",
    ranking: 12345,
    worldRanking: 6789,
    jobWorldRanking: 123,
    jobRanking: 456,
    rankingDataStatus: "available"
  };
  const history = [
    { date: "2026-11-04", level: 280, experience: 1000, experienceRate: "35.100", experienceChange: null, recordStatus: "available" },
    { date: "2026-11-05", level: 280, experience: 1200, experienceRate: "35.300", experienceChange: 200, experienceRateChange: 0.2, recordStatus: "available" },
    { date: "2026-11-06", level: 280, experience: 1400, experienceRate: "35.600", experienceChange: 200, experienceRateChange: 0.3, recordStatus: "available" }
  ];

  await page.route(/\/api\/character(?:-profile)?\?/, route => route.fulfill({
    status: 200, contentType: "application/json", body: JSON.stringify(character)
  }));
  await page.route("**/api/history?*", route => route.fulfill({
    status: 200,
    contentType: "application/json",
    body: JSON.stringify({
      history,
      historyStatus: "complete",
      metrics: {
        observedChangeDays: 2,
        recordedDays: 3,
        latestDailyGrowth: 200,
        averageDailyGrowth: 200,
        sevenDayGrowth: 400,
        rankingChange: null,
        levelProgress: { currentRate: 35.6, remainingRate: 64.4, dailyProgressRate: 0.25 },
        growthComparison: { direction: "stable", earlierAverage: 200, recentAverage: 200 },
        levelUps: [],
        timeline: [
          { type: "latest", date: "2026-11-06", title: "최근 정상 기록", description: "Lv. 280 · 경험치 1,400", priority: 3 }
        ],
        prediction: null
      },
      periodSummary: {
        startDate: "2026-10-31",
        endDate: "2026-11-06",
        expectedSnapshots: 7,
        availableDays: 3,
        coveragePercent: 42.9,
        confirmedChangeDays: 2,
        averageGrowth: 200,
        growth: 400,
        notReadyDays: 0,
        notCollectedDays: 4,
        unavailableDays: 0,
        levelUpCount: 0,
        levelUpDates: []
      },
      historyStorage: { backend: "postgres", status: "saved" }
    })
  }));
  await page.route("**/api/character-details?*", route => route.fulfill({
    status: 200,
    contentType: "application/json",
    body: JSON.stringify({ section: "stats", status: "available", sources: [] })
  }));
  await page.route("**/api/history/archive?*", async route => {
    const url = new URL(route.request().url());
    const days = Number(url.searchParams.get("days") || 30);
    const endDate = url.searchParams.get("end") || "2026-11-06";
    const collecting = url.searchParams.get("collect") === "1";
    const offset = Number(url.searchParams.get("offset") || 0);
    const limit = Number(url.searchParams.get("limit") || days);
    const [year, month, day] = endDate.split("-").map(Number);
    const endUtc = Date.UTC(year, month - 1, day);
    const records = Array.from({ length: days }, (_, index) => ({
      date: new Date(endUtc - (days - index - 1) * 86400000).toISOString().slice(0, 10),
      ranking: 5000 - index,
      level: 280,
      experience: 1000000 + index * 1000,
      experienceChange: index === 0 ? null : 1000,
      recordStatus: "available",
      levelUp: false
    }));
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        ocid: character.ocid,
        days,
        startDate: records[0].date,
        endDate: records[records.length - 1].date,
        history: records,
        availableDays: days,
        notReadyDays: 0,
        notCollectedDays: 0,
        metrics: {
          observedChangeDays: Math.max(0, days - 1),
          recordedDays: days,
          latestDailyGrowth: 1000,
          averageDailyGrowth: 1000,
          sevenDayGrowth: 7000,
          rankingChange: 1,
          levelProgress: { currentRate: 35.6, remainingRate: 64.4, dailyProgressRate: 0.25 },
          growthComparison: { direction: "stable", earlierAverage: 1000, recentAverage: 1000 },
          levelUps: [],
          timeline: [
            { type: "latest", date: records[records.length - 1].date, title: "최근 정상 기록", description: "Lv. 280 · 경험치 기록", priority: 3 }
          ],
          prediction: null
        },
        periodSummary: {
          startDate: records[0].date,
          endDate: records[records.length - 1].date,
          expectedSnapshots: days,
          availableDays: days,
          coveragePercent: 100,
          confirmedChangeDays: Math.max(0, days - 1),
          averageGrowth: 1000,
          growth: Math.max(0, days - 1) * 1000,
          notReadyDays: 0,
          notCollectedDays: 0,
          unavailableDays: 0,
          bestDailyGrowth: days > 1 ? 1000 : null,
          bestDailyGrowthDate: days > 1 ? records[1].date : null,
          growthDays: Math.max(0, days - 1),
          zeroGrowthDays: 0,
          negativeGrowthDays: 0,
          levelUpCount: 0,
          levelUpDates: [],
          rankingChange: 1
        },
        collection: collecting ? {
          offset,
          limit,
          checkedDays: limit,
          savedRecords: limit,
          availableRecords: limit,
          noDataRecords: 0,
          remainingDays: Math.max(0, days - offset - limit)
        } : null,
        storageBackend: "postgres",
        persistentStorage: true
      })
    });
  });
  return character;
}

async function expectReadableText(page, selector) {
  const color = await page.locator(selector).first().evaluate(element => getComputedStyle(element).color);
  const channels = (color.match(/[0-9.]+/g) || []).map(Number);
  expect(channels.length, `${selector} should have a computed text color, got ${color}`).toBeGreaterThanOrEqual(3);
  const average = (channels[0] + channels[1] + channels[2]) / 3;
  expect(average, `${selector} should remain readable on a dark surface, got ${color}`).toBeGreaterThan(120);
}

async function expectDarkSurface(page, selector) {
  const locator = page.locator(selector).first();
  await expect(locator, `Expected surface ${selector} to be visible`).toBeVisible();
  const effectiveBackground = await locator.evaluate(element => {
    const layers = [];
    for (let node = element; node && node !== document.documentElement; node = node.parentElement) {
      const color = getComputedStyle(node).backgroundColor;
      const values = (color.match(/[0-9.]+/g) || []).map(Number);
      if (values.length < 3) continue;
      const alpha = color.startsWith("rgba(") ? values[3] : 1;
      if (alpha > 0) layers.push([values[0], values[1], values[2], alpha]);
    }
    let result = [11, 11, 20];
    for (const [red, green, blue, alpha] of layers.reverse()) {
      result = [
        red * alpha + result[0] * (1 - alpha),
        green * alpha + result[1] * (1 - alpha),
        blue * alpha + result[2] * (1 - alpha)
      ];
    }
    return result;
  });
  const average = effectiveBackground.reduce((sum, channel) => sum + channel, 0) / 3;
  expect(average, `${selector} should resolve to the dark React theme, got ${effectiveBackground.join(", ")}`).toBeLessThan(110);
}

test("React routes use the purple-dark theme while the legacy page keeps its stylesheet", async ({ page }) => {
  await installFixtures(page);
  await page.goto("/");
  await expect(page.locator('link[rel="stylesheet"][href="/static/style.css"]')).toHaveCount(0);
  await page.getByLabel("캐릭터명").fill("테마검증");
  await page.getByRole("button", { name: /캐릭터 조회/ }).click();
  await expect(page.getByRole("heading", { name: "테마검증" })).toBeVisible();

  const currentPowerCard = page.locator('[data-testid="profile-combat-power"]');
  const bestPowerCard = page.locator('[data-testid="profile-best-combat-power"]');
  await expect(currentPowerCard).toContainText("887,338,916");
  await expect(bestPowerCard).toContainText("최고 갱신 전투력");
  await expect(bestPowerCard).toContainText("887,338,916");
  await expect(bestPowerCard).toContainText("최고 갱신일");

  await page.locator('.mgt-nav a[href="#/growth"]').click();
  await expect(page.locator("#growth-summary .summary-card").first()).toBeVisible();
  await expectDarkSurface(page, "#growth-summary .summary-card");
  await expectReadableText(page, "#growth-summary .summary-value");
  await expectDarkSurface(page, "#growth-trend .chart-card");
  await expectDarkSurface(page, "#growth-trend .growth-timeline-section");
  await expectDarkSurface(page, "#growth-trend .growth-timeline-marker");
  await expectDarkSurface(page, "#growth-prediction .prediction-card");
  await expectDarkSurface(page, "#growth-prediction .growth-goal-card");

  // The pace paragraph only exists after a goal has been saved.
  const goalDate = new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10);
  await page.getByLabel("목표 날짜").fill(goalDate);
  await page.getByRole("button", { name: "목표 설정" }).click();
  await expect(page.locator("#growth-prediction .growth-goal-pace")).toBeVisible();

  const predictionLayout = page.locator("#growth-prediction .growth-prediction-layout");
  const desktopColumns = await predictionLayout.evaluate(element =>
    getComputedStyle(element).gridTemplateColumns.trim().split(/\s+/).length
  );
  expect(desktopColumns, "prediction and goal should sit in two desktop columns").toBe(2);
  const predictionColumns = await page.locator("#growth-prediction .prediction-grid").evaluate(element =>
    getComputedStyle(element).gridTemplateColumns.trim().split(/\s+/).length
  );
  expect(predictionColumns, "prediction metrics should use a two-by-two grid").toBe(2);
  await expect(page.locator("#growth-prediction .prediction-value").first()).toHaveCSS("white-space", "nowrap");
  const noMidWordBreakSelectors = [
    "#growth-prediction .prediction-label",
    "#growth-prediction .prediction-note",
    "#growth-prediction .growth-goal-heading h3",
    "#growth-prediction .growth-goal-heading p",
    "#growth-prediction .growth-goal-status",
    "#growth-prediction .growth-goal-pace",
    "#growth-prediction .growth-goal-storage-note",
    "#growth-prediction .growth-goal-notification span"
  ];
  for (const selector of noMidWordBreakSelectors) {
    await expect(page.locator(selector).first(), selector).toHaveCSS("word-break", "keep-all");
    await expect(page.locator(selector).first(), selector).toHaveCSS("overflow-wrap", "normal");
  }
  await expect(page.locator("#growth-prediction .growth-goal-heading h3")).toHaveCSS("white-space", "nowrap");
  await expect(page.locator("#growth-prediction .growth-goal-status")).toHaveCSS("white-space", "nowrap");

  await page.setViewportSize({ width: 390, height: 844 });
  const mobileColumns = await predictionLayout.evaluate(element =>
    getComputedStyle(element).gridTemplateColumns.trim().split(/\s+/).length
  );
  expect(mobileColumns, "prediction and goal should stack on mobile").toBe(1);
  const mobileOverflow = await page.locator("#growth-prediction").evaluate(element =>
    element.scrollWidth > element.clientWidth
  );
  expect(mobileOverflow, "prediction section should not overflow horizontally on mobile").toBe(false);

  await page.setViewportSize({ width: 320, height: 740 });
  const narrowMetricColumns = await page.locator("#growth-prediction .prediction-grid").evaluate(element =>
    getComputedStyle(element).gridTemplateColumns.trim().split(/\s+/).length
  );
  expect(narrowMetricColumns, "very narrow screens should use a single metric column").toBe(1);
  const narrowOverflow = await page.locator("#growth-prediction").evaluate(element =>
    element.scrollWidth > element.clientWidth
  );
  expect(narrowOverflow, "prediction section should not overflow at 320px").toBe(false);
  await page.setViewportSize({ width: 1280, height: 900 });

  await page.locator("#growth-trend .history-range-select").selectOption("30");
  await expect(page.locator(".period-summary-section")).toBeVisible();
  await expectDarkSurface(page, ".period-summary-section .period-summary-card");

  await page.locator('.mgt-nav a[href="#/analytics"]').click();
  await expectDarkSurface(page, "#analytics .ai-analysis-card");

  await page.locator('.mgt-nav a[href="#/history"]').click();
  await expect(page.locator("#history .history-table tbody tr")).toHaveCount(30);
  await expectDarkSurface(page, "#history .history-table thead th");
  await expectDarkSurface(page, "#history .history-table tbody td");
  await expectReadableText(page, "#history .history-table tbody td");

  await page.locator('.mgt-nav a[href="#/details"]').click();
  await expect(page.locator("#details .character-details-section")).toBeVisible();
  await expectDarkSurface(page, "#details .character-details-section");

  await page.locator('.mgt-nav a[href="#/comparison"]').click();
  await expectDarkSurface(page, "#comparison .comparison-card");

  await page.goto("/legacy/");
  await expect(page.locator('link[rel="stylesheet"][href="/static/style.css"]')).toHaveCount(1);
  await expect(page.locator("#searchForm")).toBeVisible();
});
