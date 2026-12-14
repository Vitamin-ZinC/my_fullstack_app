const { test, expect } = require('@playwright/test');
const base = process.env.E2E_APP_BASE || 'http://localhost:3000';
const cors = { 'access-control-allow-origin': base, 'access-control-allow-credentials': 'true', 'access-control-allow-headers': 'content-type,x-session-id,x-guest-token,x-locale', 'access-control-allow-methods': 'GET,POST,OPTIONS' };
const freeReport = { profession: 'Research lead', summary: 'You described research projects and explaining complex ideas to others.', key_insight: 'Try a short research brief and ask one colleague for feedback on clarity.', ikigai_scores: { love: 70, good_at: 75, world_needs: 65, paid_for: 60 }, paid_report_teaser: 'SENTINEL duplicate five roles', paid_report_preview: ['SENTINEL duplicate five roles', 'SENTINEL duplicate five roles', 'SENTINEL duplicate five roles', '30-day plan'] };
const diagnosticValue = 'Your result: Clear presentation. What it means: Useful for explaining an idea. Recommendation: Test a short work presentation and ask for feedback.';
const fullReport = { ...freeReport, voice_analysis: { pace: diagnosticValue }, face_analysis: { communication: diagnosticValue }, top_roles: Array.from({ length: 5 }, (_, i) => ({ name: `Research direction ${i + 1}`, match: 85 - i * 5, why: 'Explore this practical direction through a small work experiment.', strengths: 'Explaining complex information.', risks: 'Validate the context before committing.', voiceEvidence: diagnosticValue, faceEvidence: diagnosticValue })), ikigai_zones: Object.fromEntries(['passion', 'mission', 'profession', 'vocation', 'ikigai'].map(id => [id, { title: id, insight: 'Your story connects research with practical explanations.', recommendation: 'Test one short project.' }])), career_action: 'Week 1: prepare a brief. Week 2: gather feedback. Week 3: test a second task. Week 4: review the outcome.', final_insight: 'Compare your experience with feedback from the practical experiments.' };
async function mockReports(page, { priceFails = false, bundleEnabled = false, acoustics, careerPath, fullOverrides = {} } = {}) {
  await page.route('**/api/**', async route => {
    const path = new URL(route.request().url()).pathname;
    if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
    if (path.endsWith('/payments/config')) return route.fulfill({ status: priceFails ? 503 : 200, headers: cors, json: priceFails ? { error: 'Unavailable' } : { priceLabel: '$7', starterBundle: { enabled: bundleEnabled, nameRu: 'Пакет ORKEN', nameEn: 'ORKEN bundle', eurLabel: '€12', navigatorMonths: 3, repeatDiagnostics: 1 } } });
    const body = path.endsWith('/report/free') ? { reportFree: freeReport } : path.endsWith('/report/full') ? { reportFull: { ...fullReport, ...fullOverrides, ...(acoustics ? { audio_analysis: acoustics } : {}), ...(careerPath ? { career_path: careerPath } : {}) } } : path.endsWith('/habits/config') ? { trialDays: 14, priceLabel: '$8' } : { locale: 'ru', value: null, enabled: false };
    return route.fulfill({ json: body, headers: cors });
  });
}

test('free report groups both paid offers before the Ikigai map', async ({ page }, info) => {
  await mockReports(page, { bundleEnabled: true });
  for (const lang of ['ru', 'en']) {
    await page.goto(base + '/report/offer-review/free?lang=' + lang);
    const offers = page.getByTestId('free-report-offers');
    const report = offers.getByTestId('open-pro-report-link');
    const bundle = offers.getByTestId('bundle-offer');
    await expect(report).toHaveAttribute('href', '/pay/offer-review');
    await expect(report).toContainText('$7');
    await expect(bundle).toContainText(lang === 'en' ? 'Full diagnostic report' : 'Полный отчёт по диагностике');
    await expect(bundle.getByRole('link')).toHaveAttribute('href', '/pay/offer-review?offer=bundle');
    await expect(bundle.getByRole('link')).toContainText('€12');
    for (const width of [360, 1024, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      expect((await offers.boundingBox()).y).toBeLessThan((await page.getByTestId('free-report-map').boundingBox()).y);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      if (lang === 'ru') await page.screenshot({ path: info.outputPath(`offers-${width}.png`), fullPage: true });
    }
  }
});

test('public premium report presents eight practical actions and market roles without fit percentages', async ({ page }) => {
  const ids = ['13-1111.00', '13-1161.00', '15-2051.01', '43-4051.00', '27-1024.00'];
  const names = ['Management Analyst', 'Market Research Analyst', 'Business Intelligence Analyst', 'Customer Service Representative', 'Graphic Designer'];
  await mockReports(page, { fullOverrides: {
    top_roles: fullReport.top_roles.map((role, i) => ({ ...role, name: names[i], sourceUrl: 'https://www.onetonline.org/link/summary/' + ids[i] })),
    section_actions: { summary: { risk: 'Testing too many options at once.', action: 'Test one role by Friday.', goal: 'Complete one test task.' } }
  } });
  for (const lang of ['ru', 'en']) {
    await page.goto(base + '/report/classic-market/full?lang=' + lang);
    await expect(page.locator('[data-testid^="report-action-"]')).toHaveCount(8);
    await expect(page.getByTestId('report-action-summary')).toContainText('Complete one test task.');
    await expect(page.locator('.role-card a[href^="https://www.onetonline.org/"]')).toHaveCount(5);
    expect((await page.locator('.role-card').allTextContents()).some(text => text.includes('%'))).toBe(false);
    await expect(page.getByTestId('activate-habits-link')).toHaveAttribute('href', '/habits?from=ikigai&analysisId=classic-market');
    await page.setViewportSize({ width: 360, height: 900 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  }
});

test('new classic premium keeps the classic sections and prints three targeted upgrades', async ({ page }, info) => {
  const ids = ['13-1111.00', '13-1161.00', '15-2051.01', '43-4051.00', '27-1024.00'];
  const names = ['Management Analyst', 'Market Research Analyst', 'Business Intelligence Analyst', 'Customer Service Representative', 'Graphic Designer'];
  const classicCareer = {
    roles: ids.map((roleId, i) => ({ roleId, title: names[i], why: `Reason to try role ${i + 1}.`, firstCheck: `Complete a test task for role ${i + 1}.` })),
    roleDetails: ids.map(roleId => ({ roleId, typicalTask: 'Produce a reliable work sample.', gap: 'Ask a colleague to verify the result.', tradeoff: 'A noisy source can change the conclusion.', checkOutcome: 'A colleague can reproduce the result.' })),
    risks: [{ risk: 'Comparing too many directions', consequence: 'The result stays unclear.', response: 'Test one role first.' }, { risk: 'Spending before testing', consequence: 'The course may not fit.', response: 'Complete a small task first.' }],
    plan: { roleId: ids[0], deliverable: 'One process improvement brief' },
    weeks: ['Collect notes', 'Draft a sample', 'Collect feedback', 'Decide what to do next'].map(outcome => ({
      actions: [{ task: 'Set aside a block to work on the brief.', minutes: 25 }], reason: 'Reduce uncertainty before the next step.', outcome
    }))
  };
  await mockReports(page, { fullOverrides: {
    top_roles: fullReport.top_roles.map((role, i) => ({ ...role, name: names[i], sourceUrl: 'https://www.onetonline.org/link/summary/' + ids[i] })),
    classic_career: classicCareer
  } });
  for (const lang of ['ru', 'en']) {
    await page.goto(base + '/report/classic-career/full?lang=' + lang);
    const report = page.getByTestId('full-report-page');
    await expect(report.locator('#section-0')).toBeVisible();
    await expect(report.locator('#section-2 .metric-card')).toHaveCount(1);
    await expect(report.locator('#section-3 .metric-card')).toHaveCount(1);
    await expect(report.getByTestId('classic-career-roles').locator('article')).toHaveCount(5);
    await expect(report.getByTestId('classic-career-risks').locator('li')).toHaveCount(2);
    const plan = report.getByTestId('classic-career-plan');
    await expect(plan.locator('tbody tr')).toHaveCount(4);
    await expect(plan).toContainText('One process improvement brief');
    await expect(plan).not.toContainText(fullReport.career_action);
    await expect(page.getByTestId('premium-roadmap-report')).toHaveCount(0);
    for (const width of [360, 768, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    }
    await page.setViewportSize({ width: 360, height: 900 });
    await page.emulateMedia({ media: 'print' });
    await expect(plan.locator('thead')).toBeVisible();
    await expect(report.locator('.report-toc')).toBeHidden();
    await expect(page.locator('.language-bar')).toBeHidden();
    await page.pdf({ path: info.outputPath(`classic-upgrades-${lang}.pdf`), format: 'A4', printBackground: true });
    await page.emulateMedia({ media: 'screen' });
  }
});

test('career report V2 separates catalog roles and future hypotheses, and prints without navigation', async ({ page }, info) => {
  const ids = ['13-1111.00', '13-1161.00', '15-2051.01'];
  const names = ['Management Analyst', 'Market Research Analyst', 'Business Intelligence Analyst'];
  const careerPath = {
    formatVersion: 2, promptRevision: 1, goal: 'Create a process improvement brief grounded in feedback.',
    rationale: 'Try a focused extension of your work with reports.', artifact: 'A brief and a feedback log',
    recommendedRoleId: ids[0],
    marketRoles: ids.map((roleId, index) => ({ roleId, title: names[index], sourceUrl: 'https://www.onetonline.org/link/summary/' + roleId,
      searchTerms: [names[index], 'Career analyst'], why: 'Your report writing experience can be applied to this type of work.',
      sampleDay: 'Review process notes and discuss what to improve.', skillsToCheck: ['Writing', 'Analysis', 'Interviewing'],
      experiment: 'Draft a two-page outline and show it to a colleague.' })),
    hypotheses: ['Workflow prototyper', 'Feedback scenario designer'].map(title => ({ title, baseRoleId: ids[0], opportunity: 'Try a small new working format.', experiment: 'Build a working example.', successCheck: 'Get one colleague to test it.' })),
    risks: ['Unclear scope', 'No external input', 'Unclear decision'].map(signal => ({ signal, impact: 'The brief may not be actionable.', action: 'Set a criterion with a colleague.', check: 'Record a criterion.' })),
    metrics: ['Drafts', 'Feedback conversations', 'Test cases'].map(label => ({ label, unit: 'count', day7: 0, day14: 1, day30: 2 })),
    weeks: ['Select a process', 'Create a draft', 'Review the draft', 'Publish the brief'].map(goal => ({
      goal, whyNow: 'Keep the goal small enough to test.', deliverable: 'Collect work in a brief.', doneWhen: 'A colleague has read the draft.',
      actions: [{ task: 'Draft a review question.', minutes: 15 }, { task: 'Work through an example.', minutes: 30 }]
    })),
    minimumAction: 'Note one improvement opportunity.', nextReview: 'Compare the first and last versions against feedback.'
  };
  await mockReports(page, { careerPath });
  for (const lang of ['ru', 'en']) {
    await page.goto(base + '/report/career/full?lang=' + lang);
    await expect(page.getByTestId('career-report-v2')).toBeVisible();
    await expect(page.locator('#career-roles article')).toHaveCount(3);
    await expect(page.locator('#career-roles article a[href^="https://www.onetonline.org/"]')).toHaveCount(3);
    await expect(page.locator('#career-ideas article')).toHaveCount(2);
    await expect(page.locator('#career-plan ol')).toHaveCount(4);
    await expect(page.locator('.role-card')).toHaveCount(0);
    for (const width of [360, 768, 1024, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    }
    await page.emulateMedia({ media: 'print' });
    await expect(page.locator('.report-toc')).toBeHidden();
    await expect(page.locator('.language-bar')).toBeHidden();
    await expect(page.locator('.report-map-section')).toBeHidden();
    await expect(page.getByTestId('save-report-pdf-button')).toBeHidden();
    await expect(page.locator('#career-plan')).toBeVisible();
    await page.pdf({ path: info.outputPath(`career-${lang}.pdf`), format: 'A4', margin: { top: '12mm', bottom: '12mm', left: '12mm', right: '12mm' }, printBackground: true });
    await page.emulateMedia({ media: 'screen' });
  }
});

test('diagnostic shell is full width with one scroll surface at all breakpoints', async ({ page }) => {
  await page.route('**/api/**', route => route.fulfill({ json: { priceLabel: '$3', locale: 'ru', value: null, enabled: false } }));
  for (const path of ['/flow/voice', '/flow/face', '/flow/analysis', '/report/layout/free', '/report/layout/full', '/pay/layout']) {
    await page.goto(base + path);
    for (const width of [360, 768, 1024, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      const layout = await page.locator('#app').evaluate(el => ({ width: el.getBoundingClientRect().width, viewport: innerWidth, scroll: document.documentElement.scrollWidth, mainOverflow: getComputedStyle(el.querySelector('main')).overflowY }));
      expect(Math.abs(layout.width - layout.viewport)).toBeLessThanOrEqual(1);
      expect(layout.scroll).toBeLessThanOrEqual(layout.viewport);
      expect(layout.mainOverflow).toBe('visible');
    }
  }
});

test('free and full reports retain personal content, show one premium promise and fit every viewport', async ({ page }, info) => {
  await mockReports(page);
  for (const lang of ['ru', 'en']) {
    await page.goto(base + '/report/visual/free?lang=' + lang);
    await expect(page.getByTestId('free-report-page')).toContainText(freeReport.profession);
    await expect(page.getByTestId('premium-benefits').locator('li')).toHaveCount(5);
    await expect(page.getByTestId('open-pro-report-link')).toContainText('$7');
    await expect(page.getByTestId('bundle-offer')).toHaveCount(0);
    await expect(page.getByTestId('free-report-page')).not.toContainText('SENTINEL');
    await expect(page.getByTestId('ikigai-zone-panel')).toHaveCount(0);
    for (const width of [360, 768, 1024, 1440, 1920]) {
      await page.setViewportSize({ width, height: 900 });
      await page.evaluate(async () => { scrollTo(0, 0); await document.fonts.ready; await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))); });
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      await page.screenshot({ path: info.outputPath(`free-${lang}-${width}.png`), fullPage: true, animations: 'disabled' });
    }
    await page.goto(base + '/report/visual/full?lang=' + lang);
    await expect(page.locator('.role-card')).toHaveCount(5);
    await expect(page.getByTestId('audio-signal-panel')).toHaveCount(0);
    await expect(page.getByTestId('full-report-page')).toContainText('Your story connects research');
    for (const width of [360, 768, 1024, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      await page.screenshot({ path: info.outputPath(`full-${lang}-${width}.png`), animations: 'disabled' });
    }
    await page.getByTestId('ikigai-hotspot-passion').click();
    await expect(page.getByTestId('ikigai-zone-panel').locator('h3')).toHaveText('passion');
  }
});

test('measured audio panel is localized, preserves unavailable intervals and fits all breakpoints', async ({ page }, info) => {
  const acoustics = {
    version: 'acoustics-v1', method: { vad: 'webrtc-vad', pitch: 'mcleod', frameMs: 20, pitchFrameMs: 64 },
    durationSeconds: 15, speechSeconds: 8, speechCoverage: 0.533,
    pauses: { status: 'limited', count: 1, medianMs: 5000, p90Ms: 5000, longestMs: 5000, perMinute: 4, leadingSilenceMs: 0, trailingSilenceMs: 2000, intervals: [{ startSeconds: 5, endSeconds: 10 }] },
    pitch: { status: 'limited', medianHz: 190, p10Hz: 160, p90Hz: 220, rangeSemitones: 5.5, reliableSeconds: 4, speechCoverage: 0.5, medianClarity: 0.97, rejectedJumpFrames: 0 },
    loudness: { status: 'limited', medianDbfs: -27, p10Dbfs: -32, p90Dbfs: -22, rangeDb: 10, clippingRatio: 0 },
    timeline: [
      { startSeconds: 0, endSeconds: 5, speechSeconds: 5, pitchMedianHz: 180, pitchRangeSemitones: 2, loudnessMedianDbfs: -25, pauseCount: 0, status: 'usable' },
      { startSeconds: 5, endSeconds: 10, speechSeconds: 0, pitchMedianHz: null, pitchRangeSemitones: null, loudnessMedianDbfs: null, pauseCount: 1, status: 'unavailable' },
      { startSeconds: 10, endSeconds: 15, speechSeconds: 3, pitchMedianHz: 210, pitchRangeSemitones: 3, loudnessMedianDbfs: -30, pauseCount: 0, status: 'usable' }
    ], warnings: ['short_speech']
  };
  await mockReports(page, { acoustics });
  for (const lang of ['ru', 'en']) {
    await page.goto(base + '/report/acoustic/full?lang=' + lang);
    const panel = page.getByTestId('audio-signal-panel');
    await expect(panel).toBeVisible();
    await expect(panel).toContainText(lang === 'en' ? 'Audio measurements' : 'Измерения аудиозаписи');
    await expect(panel).toContainText(lang === 'en' ? 'Limited data' : 'Ограниченные данные');
    await expect(panel.locator('figure')).toHaveCount(2);
    for (const width of [360, 768, 1024, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      await expect(panel.locator('.recharts-surface')).toHaveCount(2);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      expect(await panel.evaluate(element => [...element.querySelectorAll('h3,h4,dt,dd,small,figcaption')]
        .filter(item => item.scrollWidth > item.clientWidth + 1).map(item => item.textContent))).toEqual([]);
      await panel.screenshot({ path: info.outputPath(`audio-${lang}-${width}.png`), animations: 'disabled' });
    }
    await panel.locator('summary').click();
    await expect(panel.locator('tbody tr')).toHaveCount(3);
    await expect(panel.locator('tbody tr').nth(1)).toContainText(lang === 'en' ? 'Cannot measure reliably' : 'Не удалось надёжно измерить');
    await expect(panel.locator('tbody tr').nth(1)).not.toContainText('0 Hz');
  }
});

test('a pricing outage never displays the obsolete static price and can be retried', async ({ page }) => {
  await mockReports(page, { priceFails: true });
  await page.goto(base + '/pay/price?lang=en');
  await expect(page.getByTestId('checkout-button')).toBeDisabled();
  await expect(page.locator('.payment-price-card')).not.toContainText('$3');
  await expect(page.getByRole('button', { name: 'Retry loading the price' })).toBeVisible();
  await page.route('**/api/payments/config', route => route.fulfill({ headers: cors, json: { priceLabel: '$9' } }));
  await page.getByRole('button', { name: 'Retry loading the price' }).click();
  await expect(page.locator('.payment-price-card')).toContainText('$9');
  await expect(page.getByTestId('checkout-button')).toBeEnabled();
});

test('onboarding resumes an existing queued diagnostic without creating a second analysis', async ({ page }) => {
  await page.addInitScript(() => { sessionStorage.setItem('levelup_analysis_id', 'existing'); sessionStorage.setItem('levelup_audio_upload_url', 'https://example.invalid/audio'); sessionStorage.setItem('levelup_photo_upload_url', 'https://example.invalid/photo'); });
  await mockReports(page);
  await page.route('**/api/analyses/existing/status', route => route.fulfill({ headers: cors, json: { status: 'QUEUED', progress: 10 } }));
  await page.goto(base + '/flow/start?lang=en');
  await expect(page.getByRole('link', { name: 'Continue your unfinished analysis' })).toHaveAttribute('href', '/flow/analysis');
});

test('onboarding shows backend price, requests no devices and keeps consent separate in RU and EN', async ({ page }) => {
  const writes = [];
  await page.addInitScript(() => {
    navigator.mediaDevices.getUserMedia = async () => { throw new Error('Onboarding must not request devices'); };
  });
  await page.route('**/api/**', route => {
    if (route.request().method() === 'POST') writes.push(route.request().url());
    return route.fulfill({ json: { priceLabel: '$7', locale: 'ru', value: null, enabled: false } });
  });
  for (const lang of ['ru', 'en']) {
    await page.goto(base + '/flow/start?lang=' + lang);
    await expect(page.getByTestId('diagnostic-start-page')).toBeVisible();
    await expect(page.locator('.diagnostic-start-results h3')).toContainText('$7');
    await expect(page.locator('.diagnostic-start-steps li')).toHaveCount(3);
    await expect(page.locator('a[href="/privacy"]')).toBeVisible();
    const consent = page.getByTestId('diagnostic-consent-note');
    await expect(consent).toHaveText(lang === 'ru'
      ? 'Перед записью голоса и загрузкой фото потребуется отдельное согласие с Офертой и Политикой конфиденциальности.'
      : 'Separate consent to the Terms and Privacy Policy is required before recording audio and uploading a photo.');
    await expect(consent.getByRole('link')).toHaveCount(2);
    await expect(consent.locator('a[href="/offer"]')).toHaveText(lang === 'ru' ? 'Офертой' : 'Terms');
    await expect(consent.locator('a[href="/privacy"]')).toHaveText(lang === 'ru' ? 'Политикой конфиденциальности' : 'Privacy Policy');
    expect(writes).toEqual([]);
    await page.getByTestId('diagnostic-begin').click();
    await expect(page).toHaveURL(/\/flow\/voice/);
    await expect(page.getByTestId('voice-consent').locator('input')).not.toBeChecked();
    await expect(page.getByTestId('voice-record-button')).toBeDisabled();
  }
});

test('onboarding links legal names in admin-edited consent copy without appending duplicates', async ({ page }) => {
  const consentCopy = 'Согласие с Офертой и Политикой конфиденциальности нужно до загрузки.';
  await page.route('**/api/**', route => {
    const path = new URL(route.request().url()).pathname;
    return route.fulfill({ headers: cors, json: path.endsWith('/content/ru')
      ? { locale: 'ru', value: { flow: { start: { consent: consentCopy } } } }
      : { priceLabel: '$7', locale: 'ru', value: null, enabled: false } });
  });
  await page.goto(base + '/flow/start?lang=ru');
  const consent = page.getByTestId('diagnostic-consent-note');
  await expect(consent).toHaveText(consentCopy);
  await expect(consent.getByRole('link')).toHaveCount(2);
  for (const width of [360, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  }
});
