const { test, expect } = require("@playwright/test");
const fs = require("node:fs");
const path = require("node:path");

const appBase = process.env.E2E_APP_BASE || "http://localhost:3000";
const screenshotDir = path.resolve("output/playwright/coach-platform");
const captureScreenshots = process.env.CAPTURE_COACHES_SCREENSHOTS === "1";
const corsHeaders = {
  "access-control-allow-origin": appBase,
  "access-control-allow-credentials": "true",
  "access-control-allow-headers": "content-type,x-session-id,x-guest-token,x-locale,x-partner-csrf",
  "access-control-allow-methods": "GET,POST,PATCH,PUT,OPTIONS"
};

async function fulfillJson(route, json, status = 200) {
  if (route.request().method() === "OPTIONS") return route.fulfill({ status: 204, headers: corsHeaders });
  return route.fulfill({ status, json, headers: corsHeaders });
}

function profile(overrides = {}) {
  return {
    id: "coach-1", partnerCorePartnerId: "partner-1", displayName: "Анна Орлова", slug: "anna-orlova",
    headline: "Карьерный коуч", bio: "Помогаю вернуть ясность и собрать план действий.", city: "Алматы",
    specializations: ["Карьера", "Лидерство"], languages: ["ru"], avatarUrl: null, coverImageUrl: null,
    status: "APPROVED", moderationNote: null, featured: true, acceptingOrders: true, calendlyConnected: true,
    createdAt: "2026-08-01T10:00:00.000Z", updatedAt: "2026-08-12T10:00:00.000Z", ...overrides
  };
}

function offer() {
  return {
    id: "offer-1", coachProfileId: "coach-1", type: "ONGOING_SUPPORT", paymentModel: "CLIENT_PAID",
    title: "Персональное ведение", description: "Еженедельная обратная связь и привычки.", amount: 12000,
    currency: "usd", status: "APPROVED", coachShareBps: 7000, platformShareBps: 3000,
    calendlyEventTypeUri: "https://api.calendly.com/event_types/1", calendlySchedulingUrl: "https://calendly.com/anna/session",
    moderationNote: null, createdAt: "2026-08-01T10:00:00.000Z", updatedAt: "2026-08-12T10:00:00.000Z"
  };
}

function workspace() {
  return {
    profile: profile(),
    plans: [{ id: "plan-5", code: "starter", name: "До 5 клиентов", description: "Для частной практики", includedClients: 5, amount: 3900, currency: "usd", customQuote: false }, { id: "plan-15", code: "practice", name: "До 15 клиентов", description: "Для устойчивой практики", includedClients: 15, amount: 10900, currency: "usd", customQuote: false }],
    subscription: { id: "sub-1", plan: { id: "plan-5", code: "starter", name: "До 5 клиентов", description: "Для частной практики", includedClients: 5, amount: 3900, currency: "usd", customQuote: false }, status: "ACTIVE", clientLimit: 5, coachPaidClients: 1, clientPaidClients: 1, availableSlots: 4, currentPeriodEnd: "2026-09-12T10:00:00.000Z", graceEndsAt: null, cancelAtPeriodEnd: false },
    clients: [{ relationshipId: "rel-1", userId: "user-1", email: "client@example.com", name: "Илья", avatarUrl: null, status: "ACTIVE", funding: "COACH_PAID", metricsConsent: true, journalConsent: false, accessEndsAt: null, lastCheckinAt: "2026-08-12T08:00:00.000Z", weeklyAverage: 6.7, latestEnergy: 6, latestClarity: 7, latestStability: 7, attentionReason: null }],
    serviceOffers: [offer()], counts: { coachPaidClients: 1, clientPaidClients: 1, attention: 0, openAssignments: 2 },
    integrations: { calendly: { connected: true, status: "ACTIVE" }, telegramBotUsername: "orken_bot" },
    scheduling: { provider: "ORKEN", timezone: "Europe/Moscow", slotDurationMinutes: 60, bufferBeforeMinutes: 0, bufferAfterMinutes: 15, minNoticeMinutes: 720, bookingHorizonDays: 30, active: true, availabilityRules: [1,2,3,4,5].map(weekday => ({ id: `rule-${weekday}`, weekday, startMinute: 540, endMinute: 1080, active: true })), availabilityExceptions: [], integrations: { google: { connected: false, status: "DISCONNECTED", calendarName: null }, calendly: { connected: true, status: "ACTIVE" } } },
    appointments: [],
    sites: [], sitePlans: [{ id: "site-1", code: "standard", name: "Стандартный сайт", setupAmount: 7500, monthlySupportAmount: 500, currency: "usd" }], rewards: [],
    commerce: { packagesEnabled: true, sitesEnabled: true, servicesEnabled: false }
  };
}

function progress() {
  return {
    period: "days",
    points: Array.from({ length: 14 }, (_, index) => ({ date: `2026-08-${String(index + 1).padStart(2, "0")}`, energy: 5 + index % 3, clarity: 6 + index % 2, stability: 6, wellness: 6 })),
    averages: { energy: 6, clarity: 6.5, stability: 6, wellness: 6.2 }, habitCompletionPercent: 78, currentStreak: 6,
    correlations: [{ habitTitle: "Утренний фокус", metric: "clarity", differencePercent: 25, completedDays: 7, comparisonDays: 7, message: "В дни выполнения привычки «Утренний фокус» ясность была выше на 25%. Это наблюдаемая связь, а не доказанная причина." }]
  };
}

function clientDetail() {
  return {
    client: { ...workspace().clients[0], journalConsent: true },
    metrics: progress().points,
    insights: [{ id: "insight-1", enrollmentId: "enrollment-1", habitTitle: "Утренний фокус", text: "Сегодня получилось остановиться и выбрать главное.", source: "user", createdAt: "2026-08-12T08:30:00.000Z" }],
    messages: [{ id: "message-1", relationshipId: "rel-1", authorRole: "COACH", text: "Сохрани текущий ритм и обрати внимание на ясность после отдыха.", readAt: null, createdAt: "2026-08-12T09:00:00.000Z" }],
    assignments: [{ id: "assignment-1", relationshipId: "rel-1", title: "Зафиксировать приоритет", details: "Запиши один главный приоритет на неделю.", dueAt: null, status: "OPEN", completedAt: null, createdAt: "2026-08-12T09:10:00.000Z" }],
    habitAssignments: [],
    correlations: progress().correlations
  };
}

async function installApiMocks(page, options = {}) {
  let coachingActive = false;
  let journalConsent = false;
  const assignments = clientDetail().assignments;
  const messages = clientDetail().messages;
  const notifications = { expert: [], client: [] };
  const telegram = {
    expert: { configured: true, linked: Boolean(options.telegramLinked), enabled: Boolean(options.telegramLinked), username: options.telegramLinked ? "expert_alerts" : null },
    client: { configured: true, linked: Boolean(options.telegramLinked), enabled: Boolean(options.telegramLinked), username: options.telegramLinked ? "client_alerts" : null },
  };
  function notify(role, kind, assignment) {
    notifications[role].unshift({
      id: kind, kind, relationshipId: "rel-1", personName: role === "client" ? "Анна Орлова" : "Клиент",
      assignmentTitle: assignment?.title ?? null, dueAt: assignment?.dueAt ?? null,
      availableAt: "2027-01-14T00:00:00.000Z", readAt: null,
    });
  }
  let coachLoggedOut = false;
  let selectedPlanId = "plan-5";
  let journalConnected = true;
  const journalWaiters = new Set();
  const canReadJournal = () => !options.invitation || journalConsent;
  await page.route("**/api/**", async (route) => {
    const url = new URL(route.request().url());
    const method = route.request().method();
    if (method === "OPTIONS") return fulfillJson(route, {});
    if (url.pathname === "/api/auth/guest") return fulfillJson(route, { sessionId: "session-1", guestToken: "guest-1" }, 201);
    if (url.pathname === "/api/coach/telegram" || url.pathname === "/api/habits/coaching/telegram") {
      const state = telegram[url.pathname.startsWith("/api/coach/") ? "expert" : "client"];
      if (method === "PATCH") { state.enabled = route.request().postDataJSON().enabled; return fulfillJson(route, { ok: true }); }
      if (method === "DELETE") { Object.assign(state, { linked: false, enabled: false, username: null }); return fulfillJson(route, { ok: true }); }
      return fulfillJson(route, state);
    }
    if (url.pathname === "/api/coach/telegram/link-token") return fulfillJson(route, { configured: true, connectUrl: "https://t.me/test_bot?start=expert-test-token", expiresAt: "2027-01-15T00:00:00.000Z" });
    if (/^\/api\/(coach|habits\/coaching)\/notifications(?:\/read)?$/.test(url.pathname)) {
      const role = url.pathname.startsWith("/api/coach/") ? "expert" : "client";
      const items = notifications[role].filter(item => item.kind !== "DEADLINE_REMINDER" || assignments.some(task => task.id === "assigned-with-deadline" && task.status === "OPEN"));
      if (method === "POST") {
        const { id, all } = route.request().postDataJSON();
        items.filter(item => all || item.id === id).forEach(item => { item.readAt = new Date().toISOString(); });
        return fulfillJson(route, { ok: true });
      }
      return fulfillJson(route, { items, unreadCount: items.filter(item => !item.readAt).length });
    }
    if (url.pathname === "/api/coaches") return fulfillJson(route, { coaches: [{ ...profile(), services: [offer()], siteUrl: "https://anna-orlova.orken.life" }], filters: { cities: ["Алматы"], specializations: ["Карьера", "Лидерство"], languages: ["ru"] } });
    if (url.pathname === "/api/coach/workspace") {
      if (coachLoggedOut) return fulfillJson(route, { error: "Partner login required" }, 401);
      if (options.withoutSubscription) return fulfillJson(route, { ...workspace(), subscription: null, clients: [], counts: { coachPaidClients: 0, clientPaidClients: 0, attention: 0, openAssignments: 0 } });
      const value = workspace();
      if (options.invitation && !coachingActive) value.clients = [];
      const selectedPlan = value.plans.find((plan) => plan.id === selectedPlanId);
      if (selectedPlan) value.subscription = { ...value.subscription, plan: selectedPlan, clientLimit: selectedPlan.includedClients, availableSlots: selectedPlan.includedClients - value.subscription.coachPaidClients };
      return fulfillJson(route, value);
    }
    if (url.pathname.startsWith("/api/coach/subscription/checkout/") && method === "POST") return fulfillJson(route, { url: `${appBase}/coach?subscription_checkout=mock` });
    if (url.pathname.startsWith("/api/coach/subscription/change/") && method === "POST") {
      selectedPlanId = url.pathname.split("/").pop();
      return fulfillJson(route, { changed: true, nextChargeAt: "2026-09-12T10:00:00.000Z" });
    }
    if (url.pathname === "/api/coach/subscription/portal" && method === "POST") return fulfillJson(route, { url: `${appBase}/coach?billing=returned` });
    if (url.pathname === "/api/partners/portal/logout" && method === "POST") { coachLoggedOut = true; return fulfillJson(route, { ok: true }); }
    if (url.pathname === "/api/coach/invites" && method === "POST") return fulfillJson(route, { inviteId: "invite-1", connectUrl: `${appBase}/habits/coaching?coach_invite=invite-token`, expiresAt: "2026-08-27T10:00:00.000Z" }, 201);
    if (url.pathname === "/api/coach/clients/rel-1/journal-access") {
      if (journalConnected && url.searchParams.get("after") === (canReadJournal() ? "1" : "0")) {
        await new Promise(resolve => {
          const wake = () => { clearTimeout(timer); journalWaiters.delete(wake); resolve(); };
          const timer = setTimeout(wake, 3500);
          journalWaiters.add(wake);
        });
      }
      if (!journalConnected) return route.abort();
      return fulfillJson(route, { allowed: canReadJournal() });
    }
    if (url.pathname === "/api/coach/clients/rel-1" && method === "GET") {
      const detail = clientDetail();
      if (options.invitation && !journalConsent) { detail.client.journalConsent = false; detail.insights = []; }
      if (url.searchParams.get("journal") === "0") detail.insights = [];
      return fulfillJson(route, { ...detail, assignments, messages });
    }
    if (url.pathname === "/api/coach/clients/rel-1/messages" && method === "POST") {
      const message = { ...messages[0], id: "new-feedback", text: route.request().postDataJSON().text };
      messages.push(message);
      notify("client", "COACH_FEEDBACK");
      return fulfillJson(route, { message }, 201);
    }
    if (url.pathname === "/api/coach/clients/rel-1/assignments" && method === "POST") {
      const body = route.request().postDataJSON();
      expect(body.dueAt).toBe("2027-01-15T00:00:00.000Z");
      const assignment = { ...assignments[0], ...body, id: "assigned-with-deadline" };
      assignments.push(assignment);
      notify("client", "ASSIGNMENT_CREATED", assignment);
      notify("client", "DEADLINE_REMINDER", assignment);
      return fulfillJson(route, { assignment }, 201);
    }
    if (url.pathname === "/api/habits/coaching/invitations/accept" && method === "POST") {
      const body = route.request().postDataJSON();
      expect(body.metricsConsent).toBe(true);
      coachingActive = true;
      journalConsent = body.journalConsent;
      return fulfillJson(route, { relationshipId: "rel-1", status: "ACTIVE" }, 201);
    }
    if (url.pathname === "/api/habits/coaching/rel-1/messages" && method === "POST") {
      const message = { ...messages[0], id: "client-reply", authorRole: "CLIENT", text: route.request().postDataJSON().text };
      messages.push(message);
      notify("expert", "CLIENT_REPLY");
      return fulfillJson(route, { message }, 201);
    }
    if (url.pathname === "/api/habits/coaching/assignments/assigned-with-deadline/complete" && method === "POST") {
      const assignment = assignments.find(item => item.id === "assigned-with-deadline");
      assignment.status = "COMPLETED";
      notify("expert", "ASSIGNMENT_COMPLETED", assignment);
      return fulfillJson(route, { ok: true });
    }
    if (url.pathname === "/api/habits/progress") return fulfillJson(route, { ...progress(), period: url.searchParams.get("period") || "days" });
    if (url.pathname === "/api/habits/archive/search") return fulfillJson(route, { insights: [{ id: "insight-1", text: "Сегодня стало легче удерживать фокус", source: url.searchParams.get("author") === "coach" ? "coach_message" : "user", habitTitle: "Утренний фокус", createdAt: "2026-08-12T08:00:00.000Z" }], metrics: [{ date: "2026-08-12", energy: 6, clarity: 7, stability: 7, wellness: 6.7 }] });
    if (url.pathname === "/api/habits/coaching" && method === "GET") return fulfillJson(route, { relationships: options.invitation && !coachingActive ? [] : [{ coach: profile(), relationshipId: "rel-1", status: coachingActive ? "ACTIVE" : "PENDING", funding: "CLIENT_PAID", metricsConsent: coachingActive, journalConsent, accessEndsAt: "2026-09-12T10:00:00.000Z", messages, assignments, habitAssignments: [], rewards: [] }], orders: [{ id: "order-1", coachProfileId: "coach-1", coachName: "Анна Орлова", serviceTitle: "Персональное ведение", type: "ONGOING_SUPPORT", status: "ACTIVE", amount: 12000, currency: "usd", bookingDeadline: null, bookedAt: null }] });
    if (url.pathname === "/api/habits/coaching/rel-1/consent" && method === "PATCH") { coachingActive = route.request().postDataJSON().metricsConsent; journalConsent = route.request().postDataJSON().journalConsent; return fulfillJson(route, { relationshipId: "rel-1", status: coachingActive ? "ACTIVE" : "PENDING", metricsConsent: coachingActive, journalConsent }); }
    if (url.pathname === "/api/coach/attribution") return fulfillJson(route, { captured: true });
    return fulfillJson(route, { error: `Unmocked ${method} ${url.pathname}` }, 404);
  });
  return {
    journalEvent(allowed) {
      journalConnected = allowed !== null;
      if (allowed !== null) journalConsent = allowed;
      for (const wake of journalWaiters) wake();
    }
  };
}

test.describe("coaching with a calendar deadline", () => {
  test.use({ timezoneId: "America/Los_Angeles", viewport: { width: 390, height: 844 } });

  test("accepted invitation unlocks communication and preserves the same due date on both sides", async ({ page }) => {
    const mock = await installApiMocks(page, { invitation: true });
    await page.goto(`${appBase}/coach`);
    await page.getByRole("button", { name: "Клиенты" }).first().click();
    await expect(page.getByRole("heading", { name: "Здесь появятся ваши клиенты" })).toBeVisible();
    await page.getByRole("button", { name: "Создать приглашение" }).click();
    const invite = page.locator('input[value*="coach_invite=invite-token"]');
    await expect(invite).toBeVisible();
    await page.goto(await invite.inputValue());
    await page.getByLabel(/Разрешить доступ к показателям/).check();
    await page.getByRole("button", { name: "Подключить коуча" }).click();
    await expect(page.getByText(/Коуч подключён/)).toBeVisible();

    await page.goto(`${appBase}/coach`);
    await page.getByRole("button", { name: "Клиенты" }).first().click();
    await page.getByRole("button", { name: "Открыть", exact: true }).click();
    await page.getByRole("button", { name: /Инсайты/ }).click();
    await expect(page.getByText(/Дневник закрыт/)).toBeVisible();
    await page.getByRole("button", { name: /Задания и привычки/ }).click();
    await page.getByLabel("Название задания").fill("Подготовить черновик");
    await page.getByLabel("Что нужно сделать").fill("Выбрать три ключевых тезиса");
    await page.getByLabel(/Срок выполнения/).fill("2027-01-15");
    await page.getByRole("button", { name: "Назначить задание" }).click();
    const coachTask = page.getByRole("article").filter({ hasText: "Подготовить черновик" });
    await expect(coachTask.locator("time")).toHaveAttribute("datetime", "2027-01-15");
    await expect(coachTask.locator("time")).toContainText("15");
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
    await page.getByRole("button", { name: /Обратная связь/ }).click();
    await page.getByLabel("Текст", { exact: true }).fill("Начните с первого тезиса");
    await page.getByRole("button", { name: "Отправить клиенту" }).click();
    await expect(page.getByText("Начните с первого тезиса")).toBeVisible();

    await page.goto(`${appBase}/habits/coaching`);
    const inbox = page.getByRole("region", { name: "Уведомления" });
    await page.getByRole("button", { name: "Уведомления: 3 непрочитанных" }).click();
    await expect(inbox.getByRole("button", { name: /Скоро срок выполнения/ })).toBeVisible();
    await expect(inbox.getByRole("button", { name: /Новое задание/ })).toBeVisible();
    const bounds = await inbox.boundingBox();
    expect(bounds.x).toBeGreaterThanOrEqual(0);
    expect(bounds.x + bounds.width).toBeLessThanOrEqual(390);
    await inbox.getByRole("button", { name: /Новая обратная связь/ }).click();
    await expect(page.getByRole("button", { name: "Уведомления: 2 непрочитанных" })).toBeVisible();
    await expect(page.getByText("Начните с первого тезиса")).toBeVisible();
    await page.getByPlaceholder("Ответить коучу").fill("Начну сегодня");
    await page.getByRole("button", { name: "Отправить ответ" }).click();
    await expect(page.getByText("Начну сегодня")).toBeVisible();
    const journalToggle = page.getByRole("checkbox", { name: "Дневник" });
    await journalToggle.click();
    await expect(journalToggle).toBeChecked();
    await page.getByRole("button", { name: /Задания и привычки/ }).click();
    const clientTask = page.getByRole("article").filter({ hasText: "Подготовить черновик" });
    await expect(clientTask.locator("time")).toHaveAttribute("datetime", "2027-01-15");
    await expect(clientTask.locator("time")).toContainText("15");
    await clientTask.getByRole("button", { name: "Отметить выполненным" }).click();
    await expect(clientTask.getByRole("button")).toHaveCount(0);
    await page.getByRole("button", { name: /Уведомления: .*непрочитанных/ }).click();
    await expect(inbox.getByRole("button", { name: /Скоро срок выполнения/ })).toHaveCount(0);
    await inbox.getByRole("button", { name: "Отметить все прочитанными" }).click();
    await expect(page.getByRole("button", { name: "Уведомления", exact: true })).toBeVisible();

    await page.goto(`${appBase}/coach`);
    await page.getByRole("button", { name: "Уведомления: 2 непрочитанных" }).click();
    await inbox.getByRole("button", { name: /Клиент ответил/ }).click();
    await expect(page.getByText("Начну сегодня")).toBeVisible();
    await page.getByRole("button", { name: "Уведомления: 1 непрочитанных" }).click();
    await inbox.getByRole("button", { name: /Задание выполнено/ }).click();
    await expect(coachTask.getByText("Выполнено", { exact: true })).toBeVisible();
    await page.getByRole("button", { name: /Инсайты/ }).click();
    await expect(page.getByText(/получилось остановиться/)).toBeVisible();
    await page.getByRole("button", { name: /Обратная связь/ }).click();
    await expect(page.getByText("Начну сегодня")).toBeVisible();
    await page.getByRole("button", { name: /Задания и привычки/ }).click();
    await expect(coachTask.getByText("Выполнено", { exact: true })).toBeVisible();

    await page.getByRole("button", { name: /Инсайты/ }).click();
    const insight = page.getByText(/получилось остановиться/);
    await expect(insight).toBeVisible();
    await mock.journalEvent(null);
    await expect(insight).toHaveCount(0);
    await mock.journalEvent(true);
    await expect(insight).toBeVisible();
    await mock.journalEvent(false);
    await expect(insight).toHaveCount(0);
    await expect(page.getByText(/Дневник закрыт/)).toBeVisible();
  });
});

async function assertResponsive(page, url, heading, widths) {
  for (const width of widths) {
    await page.setViewportSize({ width, height: width <= 768 ? 900 : 820 });
    await page.goto(`${appBase}${url}`);
    await expect(page.getByRole("heading", { name: heading })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    if (captureScreenshots) {
      fs.mkdirSync(screenshotDir, { recursive: true });
      await page.screenshot({ path: path.join(screenshotDir, `${url.replaceAll("/", "-").slice(1)}-${width}.png`), fullPage: true });
    }
  }
}

test("coach catalog and workspace are responsive and actionable", async ({ page }) => {
  await installApiMocks(page);
  await assertResponsive(page, "/coaches", "Выберите коуча для личного сопровождения", [360, 768, 1024, 1440]);
  await expect(page.getByRole("link", { name: /Посмотреть профиль/ })).toBeVisible();

  await assertResponsive(page, "/coach", "Рабочий обзор", [360, 768, 1024, 1440]);
  await expect(page.getByRole("heading", { name: "Кабинет готов к работе" })).toBeVisible();
  await page.getByRole("button", { name: "Пакет" }).first().click();
  await expect(page.getByText("Текущий пакет: До 5 клиентов")).toBeVisible();
  await expect(page.getByText(/1 из 5 мест занято/)).toBeVisible();
  await page.getByRole("button", { name: "Расписание" }).first().click();
  await expect(page.getByRole("heading", { name: "Встроенное расписание ORKEN" })).toBeVisible();
  await expect(page.getByText("Google Calendar", { exact: true })).toHaveCount(0);
  await expect(page.getByText("Calendly", { exact: true })).toHaveCount(0);
  await page.getByRole("button", { name: "Клиенты" }).first().click();
  await page.getByLabel("Кто оплачивает доступ").selectOption("CLIENT_PAID");
  await page.getByRole("button", { name: "Создать приглашение" }).click();
  await expect(page.locator('input[value*="coach_invite=invite-token"]')).toBeVisible();
  await page.getByRole("button", { name: "Открыть" }).click();
  await expect(page.getByRole("heading", { name: "Прогресс внутреннего состояния" })).toBeVisible();
  await expect(page.locator(".recharts-line-curve")).toHaveCount(3);
  await page.getByRole("button", { name: /Инсайты/ }).click();
  await expect(page.getByText(/получилось остановиться/)).toBeVisible();
  await page.getByRole("button", { name: /Обратная связь/ }).click();
  await expect(page.getByRole("heading", { name: "Новая обратная связь" })).toBeVisible();
  for (const width of [360, 1440]) {
    await page.setViewportSize({ width, height: width === 360 ? 900 : 900 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    if (captureScreenshots) await page.screenshot({ path: path.join(screenshotDir, `coach-scheduling-${width}.png`), fullPage: true });
  }
});

test("coach registers directly in the production cabinet", async ({ page }) => {
  let authenticated = false;
  await page.route("**/api/**", async (route) => {
    const url = new URL(route.request().url());
    if (route.request().method() === "OPTIONS") return fulfillJson(route, {});
    if (url.pathname === "/api/coach/workspace") {
      return authenticated
        ? fulfillJson(route, { ...workspace(), profile: profile({ status: "PENDING_REVIEW" }), subscription: null, clients: [], counts: { coachPaidClients: 0, clientPaidClients: 0, attention: 0, openAssignments: 0 } })
        : fulfillJson(route, { error: "Partner login required" }, 401);
    }
    if (url.pathname === "/api/partners/portal/register" && route.request().method() === "POST") {
      const body = route.request().postDataJSON();
      expect(body).toMatchObject({ email: "coach@example.com", displayName: "Анна Орлова", accountName: "Анна Орлова", accountType: "individual" });
      expect(body.password).toHaveLength(12);
      authenticated = true;
      return fulfillJson(route, { partner: { partnerCorePartnerId: "partner-new", status: "PENDING_REVIEW", displayName: "Анна Орлова", email: body.email }, expiresAt: "2026-10-01T00:00:00.000Z" }, 201);
    }
    return fulfillJson(route, { error: `Unmocked ${route.request().method()} ${url.pathname}` }, 404);
  });

  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`${appBase}/coach`);
  await expect(page.getByRole("heading", { name: "Вход для коуча" })).toBeVisible();
  await page.getByLabel("Email").fill("coach@example.com");
  await page.getByRole("button", { name: "Забыли пароль?" }).click();
  await expect(page.getByRole("heading", { name: "Восстановление доступа" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Написать в поддержку" })).toHaveAttribute("href", /mailto:orken\.eco@gmail\.com/);
  if (captureScreenshots) {
    fs.mkdirSync(screenshotDir, { recursive: true });
    await page.screenshot({ path: path.join(screenshotDir, "coach-password-recovery-390.png"), fullPage: true });
  }
  await page.getByRole("button", { name: "Зарегистрироваться" }).click();
  await page.getByLabel("Имя и фамилия").fill("Анна Орлова");
  await page.getByLabel("Email").fill("coach@example.com");
  await page.locator('input[type="password"]').first().fill("StrongPass12");
  await page.getByLabel("Повторите пароль").fill("StrongPass12");
  await page.getByLabel(/Принимаю/).check();
  await page.getByRole("button", { name: "Создать кабинет" }).click();
  await expect(page.getByRole("heading", { name: "Рабочий обзор" })).toBeVisible();
  await expect(page.getByText("Публичный профиль и продажи станут доступны после модерации.")).toBeVisible();
});

test("coach can change package, open Stripe billing, and log out", async ({ page }) => {
  await installApiMocks(page);
  await page.goto(`${appBase}/coach`);
  await page.getByRole("button", { name: "Пакет" }).first().click();
  await expect(page.getByRole("button", { name: "Карта, счета и отмена" })).toBeEnabled();
  if (captureScreenshots) {
    fs.mkdirSync(screenshotDir, { recursive: true });
    await page.setViewportSize({ width: 360, height: 900 });
    await page.screenshot({ path: path.join(screenshotDir, "coach-subscription-360.png"), fullPage: true });
  }

  page.once("dialog", (dialog) => dialog.accept());
  await page.getByRole("button", { name: "Перейти на пакет" }).click();
  await expect(page.getByRole("heading", { name: "Текущий пакет: До 15 клиентов" })).toBeVisible();
  await expect(page.getByText(/Новый лимит уже доступен/)).toBeVisible();

  await page.getByRole("button", { name: "Карта, счета и отмена" }).click();
  await expect(page.getByText(/Настройки оплаты обновлены/)).toBeVisible();
  await page.getByRole("button", { name: "Выйти" }).click();
  await expect(page.getByRole("heading", { name: "Вход для коуча" })).toBeVisible();
});

test("client progress, archive, and explicit coach consent work on target widths", async ({ page }) => {
  await installApiMocks(page);
  await assertResponsive(page, "/habits/progress", "Мой прогресс", [360, 768, 1024, 1440]);
  await expect(page.locator(".recharts-line-curve")).toHaveCount(3);
  await expect(page.getByText(/ясность была выше на 25%/)).toBeVisible();

  await assertResponsive(page, "/habits/archive", "Мои записи", [360, 768, 1024, 1440]);
  await page.getByLabel("Автор").selectOption("coach");
  await page.getByRole("button", { name: "Найти" }).click();
  await expect(page.getByText(/Коуч · Утренний фокус/)).toBeVisible();

  await assertResponsive(page, "/habits/coaching", "Мой коуч", [360, 768, 1024, 1440]);
  await expect(page.getByRole("heading", { name: "Обратная связь от коуча" })).toBeVisible();
  await expect(page.getByText(/Сохрани текущий ритм/)).toBeVisible();
  await expect(page.getByText(/доступ коучу ещё не открыт/)).toBeVisible();
  await page.getByText("Метрики и привычки", { exact: true }).click();
  await expect(page.getByText("Программа оплачена, но доступ коучу ещё не открыт")).toHaveCount(0);
  await expect(page.getByPlaceholder("Ответить коучу")).toBeEnabled();
});

test("coach without a package can invite a self-paying client and open package checkout", async ({ page }) => {
  await installApiMocks(page, { withoutSubscription: true });
  await page.goto(`${appBase}/coach`);
  await page.getByRole("button", { name: "Клиенты" }).first().click();
  await expect(page.getByText("Пакет клиентов не подключён")).toBeVisible();
  await expect(page.getByLabel("Кто оплачивает доступ")).toHaveValue("CLIENT_PAID");
  expect(await page.getByLabel("Кто оплачивает доступ").locator("option[value=COACH_PAID]").evaluate((option) => option.disabled)).toBe(true);
  await page.getByRole("button", { name: "Создать приглашение" }).click();
  await expect(page.locator('input[value*="coach_invite=invite-token"]')).toBeVisible();
  await page.getByRole("button", { name: "Выбрать пакет" }).click();
  await expect(page.getByRole("button", { name: "Подключить пакет" }).first()).toBeEnabled();
  await page.getByRole("button", { name: "Подключить пакет" }).first().click();
  await expect(page).toHaveURL(/subscription_checkout=mock/);
});

test("Telegram notification controls are separate and scoped to the expert and client", async ({ page }) => {
  await installApiMocks(page, { telegramLinked: true });
  await page.goto(`${appBase}/coach`);
  await page.getByRole("button", { name: "Telegram", exact: true }).first().click();
  const expert = page.getByRole("region", { name: "Уведомления в Telegram" });
  await expect(expert.getByText("@expert_alerts")).toBeVisible();
  const expertToggle = expert.getByRole("checkbox");
  await expect(expertToggle).toBeChecked();
  await expertToggle.click();
  await expect(expertToggle).not.toBeChecked();

  await page.goto(`${appBase}/habits/coaching`);
  const client = page.getByRole("region", { name: "Уведомления в Telegram" });
  await expect(client.getByText("@client_alerts")).toBeVisible();
  const clientToggle = client.getByRole("checkbox");
  await expect(clientToggle).toBeChecked();
  await clientToggle.click();
  await expect(clientToggle).not.toBeChecked();
  await expect(client.getByRole("button", { name: "Отвязать Telegram" })).toHaveCount(0);

  await page.goto(`${appBase}/coach`);
  await page.getByRole("button", { name: "Telegram", exact: true }).first().click();
  await expert.getByRole("button", { name: "Отвязать Telegram" }).click();
  await expect(expert.getByRole("button", { name: "Подключить Telegram" })).toBeVisible();
  await page.route("https://t.me/test_bot?start=expert-test-token", route => route.fulfill({ status: 200, body: "Telegram QA" }));
  await expert.getByRole("button", { name: "Подключить Telegram" }).click();
  await expect(page).toHaveURL("https://t.me/test_bot?start=expert-test-token");
});
