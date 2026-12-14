const { test, expect } = require("@playwright/test");
const base = process.env.E2E_APP_BASE || "http://localhost:3000";

function fixture(dense = false) {
  const report = {
    formatVersion: 3,
    promptRevision: 3,
    occupationLocale: "ru",
    profession: "Графический дизайнер",
    summary: "Начните с небольшого дизайн-брифа: он покажет, нравится ли вам превращать визуальный интерес в решение задачи для клиента. Через месяц у вас будет один кейс для портфолио и аргументы за или против этого направления.",
    ikigai: {
      interests: "Вы рисуете акварелью и готовы попробовать другой визуальный формат.",
      capabilities: "Опыт сравнения ассортимента и подготовки отчётов пригодится, чтобы объяснять свои решения.",
      value: "Зрителю выставки нужно сразу понять тему события, время и место.",
      income: "Проверьте, покупают ли локальные выставки пакет из афиши и макета для соцсетей.",
      intersection: "Попробуйте с помощью живописи и ясной подачи сделать афишу для небольшой выставки и показать её организатору."
    },
    roles: [
      { roleId: "27-1024.00", title: "Графический дизайнер", quote: "Я люблю рисовать акварелью", why: "Интерес к живописи можно проверить в прикладной задаче: превратить тему выставки в афишу с ясной композицией. Это возможность оценить сам процесс работы по брифу.", firstCheck: "Сделайте две афиши для одной выставки и попросите зрителя назвать, что он понял за пять секунд." },
      { roleId: "13-1161.00", title: "Аналитик рынка", quote: "Я сравниваю ассортимент магазинов", why: "Сравнение ассортимента похоже на задачу анализа конкурентов. Здесь важно не только заметить отличия, но и объяснить, что они означают для выбора покупателя.", firstCheck: "Сравните три магазина по ассортименту и оформите один вывод в таблице." },
      { roleId: "15-2051.01", title: "BI-аналитик", quote: "Я готовлю отчёты по продажам", why: "Работа с отчётами даёт отправную точку для проверки роли: здесь нужно превратить данные в понятный ответ на вопрос команды.", firstCheck: "Соберите на открытых данных график и ответьте на один вопрос о динамике продаж." },
      { roleId: "13-1082.00", title: "Специалист по управлению проектами", quote: null, why: "Проверьте, нравится ли вам разбивать цель на этапы, согласовывать зависимости и договариваться о сроках с несколькими людьми.", firstCheck: "Составьте план условной выставки с тремя этапами и назначьте ответственного за каждый." },
      { roleId: "13-1023.00", title: "Специалист по закупкам", quote: "Я сравниваю ассортимент магазинов", why: "Сравнение предложений может оказаться интересным и со стороны закупок: задача здесь в том, чтобы выбрать поставщика и обосновать решение.", firstCheck: "Сопоставьте три предложения поставщиков по цене, срокам и условиям возврата." }
    ],
    roleDetails: [
      { roleId: "27-1024.00", typicalTask: "Сделать афишу, по которой посетитель сразу узнает тему и дату выставки.", gap: "Проверьте, нравится ли вам работать по заданным ограничениям и менять макет после правок.", tradeoff: "Если правки клиента мешают получать удовольствие от работы, дизайн по брифу может увлекать меньше, чем свободное рисование.", checkOutcome: "Два зрителя без подсказки находят тему и дату выставки." },
      { roleId: "13-1161.00", typicalTask: "Сравнить предложения конкурентов и объяснить владельцу магазина, чего не хватает в его ассортименте.", gap: "Проверьте, готовы ли вы сверять выводы с фактами, а не только с личным впечатлением.", tradeoff: "Если у магазинов разные названия товаров, сравнение без единого списка категорий может ввести в заблуждение.", checkOutcome: "Другой человек может найти в таблице исходные данные для вашего вывода." }
    ],
    plan: { roleId: "27-1024.00", deliverable: "Один оформленный кейс с афишей, замечаниями зрителей и правками для портфолио." },
    portrait: { framing: "head_and_shoulders", lighting: "shadow", visibility: "clear" },
    recording: { speechRateWpm: 124, medianPauseMs: 650, pitchRangeSemitones: 6.2 },
    risks: [
      { risk: "Выбрать роль по любимому занятию, а не по формату работы", consequence: "В работе будет больше правок и обсуждения требований, чем в свободной живописи.", response: "Сделайте афишу по чужому брифу и внесите одну правку после разговора со зрителем." },
      { risk: "Потратить время на обучение до проверки вакансий", consequence: "Курс может не покрыть требования начинающих позиций.", response: "Отметьте повторяющиеся требования в трёх вакансиях и выберите только один навык для самостоятельной практики." }
    ],
    weeks: [
      { actions: [{ task: "Сохраните три вакансии дизайнера и выпишите повторяющиеся задачи.", minutes: 25 }], reason: "Сначала нужно понять, какую задачу работодатели действительно предлагают новичкам.", outcome: "Список из трёх требований, одно из которых проверит первый кейс." },
      { actions: [{ task: "Сделайте две версии афиши для одной выставки.", minutes: 60 }], reason: "Работа по одному брифу покажет, нравится ли вам искать варианты под ограничения.", outcome: "Две версии афиши и объяснение, за счёт чего одна из них лучше решает задачу." },
      { actions: [{ task: "Покажите афишу зрителю и внесите одну правку.", minutes: 35 }], reason: "Замечание зрителя поможет проверить, заметили ли самое важное без ваших пояснений.", outcome: "Обновлённая афиша и короткая запись о том, что изменилось после проверки." },
      { actions: [{ task: "Соберите процесс работы в кейс и выберите вакансию для отклика.", minutes: 45 }], reason: "По готовому кейсу проще понять, что показать работодателю и какой навык стоит доработать.", outcome: "Оформленный кейс и один отклик либо обоснованное решение проверить другую роль." }
    ],
    final_insight: "Продолжайте с дизайном, если вам понравилось дорабатывать решение по обратной связи, а кейс отвечает минимум двум требованиям вакансии."
  };
  if (dense) {
    report.formatVersion = 4;
    report.promptRevision = 6;
    report.recording.loudnessRangeDb = 4.7;
    report.portrait.careerCues = ["art_materials"];
    report.roles.forEach(role => {
      role.quote = null;
      role.why += " Сравните условия работы в разных организациях.";
      role.firstCheck += " Запишите результат и одну вещь для доработки.";
    });
    report.roleDetails.push(
      { roleId: "15-2051.01", typicalTask: "Объяснить менеджеру резкий спад продаж по данным за неделю.", gap: "Проверьте, нравится ли вам искать расхождения в исходных данных.", tradeoff: "Неполные данные могут привести к ложному выводу о причинах спада.", checkOutcome: "Из графика понятно, в каком сегменте начался спад." },
      { roleId: "13-1082.00", typicalTask: "Согласовать общий план открытия с площадкой и подрядчиками.", gap: "Проверьте, готовы ли вы согласовывать задачи, у которых разные владельцы.", tradeoff: "Задержка со стороны площадки может сорвать сроки следующих этапов.", checkOutcome: "У каждого этапа есть срок, ответственный и зависимость от предыдущих работ." },
      { roleId: "13-1023.00", typicalTask: "Подобрать поставщика для магазина с учётом условий доставки и возврата.", gap: "Проверьте, интересно ли вам выяснять скрытые издержки и обсуждать условия.", tradeoff: "Низкая цена может обернуться дорогим возвратом или простоем без запасов.", checkOutcome: "По таблице понятно, какое предложение выгоднее с учётом доставки и возврата." }
    );
    report.risks.push({ risk: "Слишком широкий поиск", consequence: "Будет трудно сравнить результаты разных проб.", response: "Сначала завершите один кейс, затем сравните результат с другой ролью." });
    report.weeks.forEach((week, index) => {
      week.actions.push({ task: ["Отметьте требования, которые пока не можете показать.", "Зафиксируйте логику выбранного варианта.", "Запишите правку, которая повлияла на результат.", "Сверьте кейс с требованиями выбранной вакансии."][index], minutes: 15 });
    });
  }
  report.career_action = report.weeks.map(week => week.outcome).join("\n");
  return report;
}

for (const dense of [false, true]) {
  test(`Career roadmap fits mobile and exports a complete PDF (${dense ? "V4, five detailed roles" : "V3"})`, async ({ page }, info) => {
    const report = fixture(dense);
    await page.route("**/api/**", route => {
      const request = route.request();
      const path = new URL(request.url()).pathname;
      const headers = { "access-control-allow-origin": base, "access-control-allow-credentials": "true", "access-control-allow-headers": "content-type,x-locale", "access-control-allow-methods": "GET,OPTIONS" };
      if (request.method() === "OPTIONS") return route.fulfill({ status: 204, headers });
      return route.fulfill({ headers, json: path.endsWith("/report/full") ? { reportFull: report, reportLanguage: "ru" }
        : path.endsWith("/traffic/config") ? { enabled: dense } : {} });
    });
    await page.setViewportSize({ width: 360, height: 900 });
    await page.goto(base + "/report/pilot-fixture/full?lang=ru");
    const pilot = page.getByTestId(dense ? "premium-roadmap-report" : "alma-job-report");
    await expect(pilot.getByRole("heading", { name: "Карьерный маршрут" })).toBeVisible();
    if (dense) await expect(pilot).not.toContainText("ALMA JOB");
    else await expect(pilot).toContainText("ALMA JOB");
    await expect(pilot.locator("#pilot-roles ~ ol > li")).toHaveCount(5);
    await expect(pilot.getByTestId("pilot-role-details")).toHaveCount(dense ? 5 : 2);
    await expect(pilot.locator("#pilot-roles ~ ol > li:nth-child(n+3) [data-testid='pilot-role-details']")).toHaveCount(dense ? 3 : 0);
    await expect(pilot.getByRole("heading", { name: "Ваша карта Икигай" })).toBeVisible();
    const zones = pilot.getByRole("group", { name: "Зоны Икигай" });
    const details = pilot.getByTestId("pilot-ikigai-detail");
    await expect(details.getByText(report.ikigai.intersection)).toBeVisible();
    await zones.getByRole("button", { name: "Страсть" }).press("Enter");
    await expect(zones.getByRole("button", { name: "Страсть" })).toHaveAttribute("aria-pressed", "true");
    await expect(details.getByText(report.ikigai.interests)).toBeVisible();
    await expect(details.getByText(report.ikigai.intersection)).toBeHidden();
    await pilot.getByTestId("ikigai-hotspot-profession").click();
    await expect(details.getByText(report.ikigai.capabilities)).toBeVisible();
    expect((await pilot.getByTestId("ikigai-map-svg").boundingBox()).width).toBeGreaterThan(240);
    await expect(pilot.getByRole("heading", { name: "Как звучит запись" })).toBeVisible();
    await expect(pilot.getByRole("heading", { name: "Как лицо выглядит в кадре" })).toBeVisible();
    await expect(pilot.getByText("Часть лица в тени", { exact: true })).toBeVisible();
    await expect(pilot.getByText("художественные материалы", { exact: true })).toHaveCount(dense ? 1 : 0);
    await expect(pilot.getByText("124 слов/мин", { exact: true })).toBeVisible();
    await expect(pilot.getByText("0,65 с", { exact: true })).toBeVisible();
    await expect(pilot.getByText("Перепад громкости", { exact: true })).toHaveCount(dense ? 1 : 0);
    await expect(pilot.getByText("Практический риск", { exact: true })).toHaveCount(dense ? 5 : 2);
    await expect(pilot.getByText("Почему стоит проверить", { exact: true })).toHaveCount(dense ? 5 : 4);
    await expect(pilot.getByText("Из вашего рассказа", { exact: true })).toHaveCount(dense ? 0 : 4);
    await expect(pilot.getByTestId("pilot-plan-focus")).toContainText("Графический дизайнер");
    const sectionIds = await pilot.locator("section > h2").evaluateAll(nodes => nodes.map(node => node.id));
    expect(sectionIds).toEqual(["pilot-media", "pilot-ikigai", "pilot-roles", "pilot-risks", "pilot-plan"]);
    await expect(pilot.locator("#pilot-risks + ul > li")).toHaveCount(dense ? 3 : 2);
    await expect(pilot.getByRole("table").locator("tbody tr")).toHaveCount(4);
    await expect(pilot.getByText("Дни 22–30")).toBeVisible();
    await expect(pilot.getByText("Я люблю рисовать акварелью")).toHaveCount(dense ? 0 : 1);
    await expect(pilot.getByRole("link", { name: "Открыть Навигатор" })).toHaveAttribute("href", "/habits?from=ikigai&analysisId=pilot-fixture");
    await expect(pilot.getByText(/O\*NET|\d+%/)).toHaveCount(0);
    await page.evaluate(() => { window.print = () => { window.printRequested = true; }; });
    await page.getByTestId("save-report-pdf-button").click();
    await expect.poll(() => page.evaluate(() => window.printRequested)).toBe(true);
    for (const width of [360, 768, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width + 1);
      if (!dense && width !== 768) await page.screenshot({ fullPage: true, path: info.outputPath(`pilot-${width}.png`) });
    }
    if (dense) await page.setViewportSize({ width: 360, height: 900 });
    if (dense) await expect(page.getByRole("region", { name: "Настройки аналитики" })).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    await page.emulateMedia({ media: "print" });
    await expect(zones).toBeHidden();
    await expect(details.getByText(report.ikigai.intersection)).toBeVisible();
    await expect(details.getByText(report.ikigai.income)).toBeVisible();
    await expect(pilot.getByText("художественные материалы", { exact: true })).toHaveCount(dense ? 1 : 0);
    await expect(page.getByTestId("save-report-pdf-button")).toBeHidden();
    await expect(pilot.getByRole("link", { name: "Открыть Навигатор" })).toBeHidden();
    await expect(page.getByRole("region", { name: "Настройки аналитики" })).toBeHidden();
    const pdf = await page.pdf({ path: info.outputPath(dense ? "alma-job-dense.pdf" : "alma-job-demo.pdf"),
      preferCSSPageSize: true, printBackground: true });
    const pageCount = pdf.toString("latin1").match(/\/Type\s*\/Page\b/g)?.length;
    expect(pageCount).toBeGreaterThanOrEqual(2);
    expect(pageCount).toBeLessThanOrEqual(dense ? 4 : 3);
  });
}

test("saved V3 opens without post-release fields or fabricated observations", async ({ page }) => {
  const { roleDetails, plan, portrait, recording, ...legacy } = fixture();
  await page.route("**/api/**", route => {
    const headers = { "access-control-allow-origin": base, "access-control-allow-credentials": "true", "access-control-allow-headers": "content-type,x-locale", "access-control-allow-methods": "GET,OPTIONS" };
    if (route.request().method() === "OPTIONS") return route.fulfill({ status: 204, headers });
    const path = new URL(route.request().url()).pathname;
    return route.fulfill({ headers, json: path.endsWith("/report/full") ? { reportFull: { ...legacy, promptRevision: 1 }, reportLanguage: "ru" } : {} });
  });
  await page.goto(base + "/report/legacy-pilot/full?lang=ru");
  await expect(page.getByTestId("alma-job-report").locator("#pilot-roles ~ ol > li")).toHaveCount(5);
  await expect(page.getByTestId("pilot-role-details")).toHaveCount(0);
  await expect(page.locator("#pilot-portrait")).toHaveCount(0);
  await expect(page.getByRole("table").locator("tbody tr")).toHaveCount(4);
});

test("V4 preview and checkout describe the same report; premium does not render for an unpaid analysis", async ({ page }) => {
  const headers = { "access-control-allow-origin": base, "access-control-allow-credentials": "true", "access-control-allow-headers": "content-type,x-locale", "access-control-allow-methods": "GET,OPTIONS" };
  await page.route("**/api/**", route => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    if (request.method() === "OPTIONS") return route.fulfill({ status: 204, headers });
    if (path.endsWith("/report/full")) return route.fulfill({ status: 402, headers, json: { error: "Payment required" } });
    const json = path.endsWith("/report/free") ? { reportFormatVersion: 4, reportFree: { profession: "Графический дизайнер", summary: "Первый шаг к портфолио." } }
      : path.endsWith("/status") ? { status: "DONE", reportFormatVersion: 4 }
      : path.endsWith("/payments/config") ? { priceLabel: "€5" } : {};
    return route.fulfill({ headers, json });
  });
  const benefit = "5 реальных профессий: почему их стоит проверить и с чего начать";
  await page.goto(base + "/report/pilot-fixture/free?lang=ru");
  await expect(page.getByTestId("premium-benefits").getByText(benefit)).toBeVisible();
  await page.getByTestId("open-pro-report-link").click();
  await expect(page.getByTestId("payment-page").getByText(benefit)).toBeVisible();
  await page.goto(base + "/report/pilot-fixture/full?lang=ru");
  await expect(page.locator('a[href="/pay/pilot-fixture"]')).toBeVisible();
  await expect(page.getByTestId("premium-roadmap-report")).toHaveCount(0);
});
