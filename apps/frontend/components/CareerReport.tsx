import type { CareerReport as CareerPath, ReportFull, UiLocale } from "@levelup/contracts";
import styles from "./CareerReport.module.css";

const copy = {
  ru: {
    goal: "Цель на 30 дней", why: "Почему эта цель", start: "С чего начать", artifact: "Результат к 30-му дню",
    roles: "Роли, которые уже существуют", source: "Профиль профессии O*NET", aliases: "Запросы для поиска",
    skills: "Навыки для проверки", experiment: "Проверка за 14 дней", ideas: "Гипотезы будущего",
    ideaNote: "Это сценарии для экспериментов, а не названия подтверждённых вакансий.", basedOn: "Базовая роль",
    risk: "Что может помешать", signal: "Что проверить", impact: "Почему важно", action: "Что сделать", check: "Как проверить",
    plan: "Маршрут на 30 дней", week: "Неделя", done: "Готово, когда", minimum: "Если есть только 15 минут",
    checkpoints: "Контрольные точки", metric: "Показатель", baseline: "Точка отсчёта", measure: "Замерить в день 1",
    day: "День", review: "Повторная проверка на 30-й день", minutes: "мин",
    limits: "Роли и рекомендации предназначены для самостоятельной проверки. Справочник подтверждает существование роли, но не спрос на неё в вашем регионе."
  },
  en: {
    goal: "Your 30-day goal", why: "Why this goal", start: "Where to start", artifact: "What you will make by day 30",
    roles: "Established roles", source: "O*NET occupation profile", aliases: "Search terms",
    skills: "Skills to check", experiment: "14-day experiment", ideas: "Future career hypotheses",
    ideaNote: "These are ideas to test, not verified job titles.", basedOn: "Base role",
    risk: "What could get in the way", signal: "What to check", impact: "Why it matters", action: "What to do", check: "How to check",
    plan: "30-day roadmap", week: "Week", done: "Done when", minimum: "If you only have 15 minutes",
    checkpoints: "Progress checkpoints", metric: "Metric", baseline: "Baseline", measure: "Measure on day 1",
    day: "Day", review: "Day 30 review", minutes: "min",
    limits: "Treat these recommendations as ideas to test. The occupation catalog confirms that a role exists, not that it is in demand in your region."
  }
} as const;

export function CareerReportNavigation({ locale }: { locale: UiLocale }) {
  const t = copy[locale];
  return <nav className="report-toc" aria-label={locale === "en" ? "Report sections" : "Разделы отчёта"}>
    {([["goal", t.goal], ["roles", t.roles], ["ideas", t.ideas], ["risks", t.risk], ["plan", t.plan]] as const).map(([id, label]) =>
      <a key={id} href={`#career-${id}`}>{label}</a>)}
  </nav>;
}

export function CareerReportPrintMap({ zones, locale }: { zones: ReportFull["ikigai_zones"]; locale: UiLocale }) {
  if (!zones) return null;
  return <section className={styles.printMap}>
    <h2>{locale === "en" ? "Ikigai map" : "Карта Икигай"}</h2>
    <dl>{Object.values(zones).map((zone, index) => <div key={index}>
      <dt>{zone.title}</dt><dd>{zone.insight} {zone.recommendation}</dd>
    </div>)}</dl>
  </section>;
}

export function CareerReportContent({ value, locale }: { value: CareerPath; locale: UiLocale }) {
  const t = copy[locale];
  const titleOf = (id: string) => value.marketRoles.find(role => role.roleId === id)?.title;
  return <div className={styles.content} data-testid="career-report-v2">
    <section id="career-goal" className={styles.section}>
      <h2>{t.goal}</h2>
      <p className={styles.goal}>{value.goal}</p>
      <dl className={styles.fields}>
        <div><dt>{t.why}</dt><dd>{value.rationale}</dd></div>
        <div><dt>{t.start}</dt><dd>{titleOf(value.recommendedRoleId)}</dd></div>
        <div><dt>{t.artifact}</dt><dd>{value.artifact}</dd></div>
      </dl>
    </section>
    <section id="career-roles" className={styles.section}>
      <h2>{t.roles}</h2>
      <div className={styles.grid}>{value.marketRoles.map(role => <article className={styles.item} key={role.roleId}>
        <h3>{role.title}</h3>
        <p>{role.why}</p>
        <p>{role.sampleDay}</p>
        <dl className={styles.fields}>
          <div><dt>{t.aliases}</dt><dd>{role.searchTerms.join(" · ")}</dd></div>
          <div><dt>{t.skills}</dt><dd><ul>{role.skillsToCheck.map((skill, i) => <li key={i}>{skill}</li>)}</ul></dd></div>
          <div><dt>{t.experiment}</dt><dd>{role.experiment}</dd></div>
        </dl>
        <a href={role.sourceUrl} target="_blank" rel="noopener noreferrer">{t.source}</a>
      </article>)}</div>
    </section>
    <section id="career-ideas" className={styles.section}>
      <h2>{t.ideas}</h2>
      <p>{t.ideaNote}</p>
      <div className={styles.grid}>{value.hypotheses.map(role => <article className={styles.item} key={role.title}>
        <h3>{role.title}</h3><p><strong>{t.basedOn}:</strong> {titleOf(role.baseRoleId)}</p>
        <p>{role.opportunity}</p><p>{role.experiment}</p><p><strong>{t.check}:</strong> {role.successCheck}</p>
      </article>)}</div>
    </section>
    <section id="career-risks" className={styles.section}>
      <h2>{t.risk}</h2>
      <div className={styles.grid}>{value.risks.map((risk, index) => <article className={styles.item} key={risk.signal}>
        <h3>{index + 1}. {risk.signal}</h3>
        <dl className={styles.fields}>
          <div><dt>{t.impact}</dt><dd>{risk.impact}</dd></div>
          <div><dt>{t.action}</dt><dd>{risk.action}</dd></div>
          <div><dt>{t.check}</dt><dd>{risk.check}</dd></div>
        </dl>
      </article>)}</div>
    </section>
    <section id="career-plan" className={styles.section}>
      <h2>{t.plan}</h2>
      <div className={styles.grid}>{value.weeks.map((week, index) => <article className={styles.item} key={week.goal}>
        <h3>{t.week} {index + 1}: {week.goal}</h3>
        <p>{week.whyNow}</p>
        <ol>{week.actions.map((action, i) => <li key={i}>{action.task} <strong>({action.minutes} {t.minutes})</strong></li>)}</ol>
        <p>{week.deliverable}</p>
        <p><strong>{t.done}:</strong> {week.doneWhen}</p>
      </article>)}</div>
      <p><strong>{t.minimum}:</strong> {value.minimumAction}</p>
      <h3>{t.checkpoints}</h3>
      <div className={styles.grid}>{value.metrics.map(metric => <article className={styles.item} key={metric.label}>
        <h4>{metric.label} ({metric.unit})</h4>
        <dl className={styles.checkpoints}>
          <div><dt>{t.baseline}</dt><dd>{t.measure}</dd></div>
          <div><dt>{t.day} 7</dt><dd>{metric.day7}</dd></div>
          <div><dt>{t.day} 14</dt><dd>{metric.day14}</dd></div>
          <div><dt>{t.day} 30</dt><dd>{metric.day30}</dd></div>
        </dl>
      </article>)}</div>
      <p><strong>{t.review}:</strong> {value.nextReview}</p>
    </section>
    <p className={styles.note}>{t.limits}</p>
  </div>;
}
