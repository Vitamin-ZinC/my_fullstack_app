const { test, expect } = require("@playwright/test");
const base = process.env.E2E_APP_BASE || "http://localhost:3000";

test("leading-hyphen referral clicks retry with the same key and display Core counters", async ({ page }) => {
  const headers = {
    "access-control-allow-origin": base,
    "access-control-allow-credentials": "true",
    "access-control-allow-headers": "content-type,x-locale",
    "access-control-allow-methods": "GET,POST,OPTIONS"
  };
  const sent = [];
  const partner = { partnerCorePartnerId: "test-partner", displayName: "QA Partner", status: "APPROVED" };
  const link = { code: "-ORKEN", channel: "Telegram", url: base + "/?ref=-ORKEN", status: "active", clicks: "7" };
  await page.route("**/api/**", async route => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    if (request.method() === "OPTIONS") return route.fulfill({ status: 204, headers });
    if (path === "/api/partners/referral-click") {
      sent.push(request.postDataJSON());
      return route.fulfill({ status: sent.length === 1 ? 503 : 204, headers });
    }
    const payload = {
      "/api/partners/portal/me": { partner },
      "/api/partners/portal/dashboard": { partner, metrics: { clicks: 7, signups: 0 }, offers: [], referralLinks: [link], registrations: [], payments: [], payouts: {} },
      "/api/partners/portal/ledger": { ledger: [] },
      "/api/partners/portal/payouts": { payouts: {} }
    }[path] ?? { enabled: false, value: null };
    return route.fulfill({ headers, json: payload });
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(base + "/?ref=-orken&lang=ru&utm_source=affiliate&utm_medium=referral");
  await expect.poll(() => sent.map(event => event.code)).toEqual(["-ORKEN", "-ORKEN"]);
  expect(sent[1].clickId).toBe(sent[0].clickId);
  expect(new URL(page.url()).searchParams.has("ref")).toBe(false);
  await page.goto(base + "/partners?lang=ru");
  await page.getByRole("button", { name: "Результаты", exact: true }).click();
  await expect(page.locator(".partner-funnel strong").first()).toHaveText("7");
  await expect(page.locator(".partner-funnel strong").nth(1)).toHaveText("0");
  await page.getByRole("button", { name: "Мои ссылки", exact: true }).click();
  await expect(page.locator(".partner-row").filter({ hasText: "Telegram" })).toContainText("Переходы по ссылкам: 7");
});
