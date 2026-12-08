import Link from "next/link";
import { ArrowDown, ArrowUpRight, Printer } from "lucide-react";
import type { AlmaJobReport as Report, UiLocale } from "@levelup/contracts";
import { IkigaiPremiumMap } from "@/components/IkigaiPremiumMap";
import styles from "./AlmaJobReport.module.css";

export function almaJobBenefits(locale: UiLocale) {
  return locale === "en"
    ? ["5 established roles: why each is worth exploring and what to try first", "Voice and photo observations, when available, and your Ikigai map", "Key risks and how to handle them", "A 30-day plan for one role"]
    : ["5 реальных профессий: почему их стоит проверить и с чего начать", "Наблюдения по голосу и фото, если доступны, и персональная карта Икигай", "Главные риски и как с ними работать", "План на 30 дней для одной профессии"];
}

export function AlmaJobReport({ report, locale, navigatorHref, children }: {
  report: Report; locale: UiLocale; navigatorHref: string; children?: React.ReactNode;
}) {
  const en = locale === "en";
  const labels = en
    ? { title: "Career roadmap", print: "Save PDF", path: "Your first direction", roles: "Five roles to explore", risks: "Key risks", plan: "30-day plan",
        reasoning: "Why now", action: "Actions", outcome: "Outcome", week: "Week", days: "Days", min: "min", check: "First check",
        speech: "From your story", exploratory: "A direction to test", decision: "Day 30 decision", next: "Open Navigator",
        note: "These roles are based on your story. Try them in practice before making a decision." }
    : { title: "Карьерный маршрут", print: "Сохранить PDF", path: "С чего начать", roles: "Пять профессий для проверки", risks: "Главные риски", plan: "План на 30 дней",
        reasoning: "Зачем", action: "Действия", outcome: "Результат", week: "Неделя", days: "Дни", min: "мин", check: "Первый шаг",
        speech: "Из вашего рассказа", exploratory: "Гипотеза для проверки", decision: "Решение на 30-й день", next: "Открыть Навигатор",
        note: "Роли предложены на основе вашего рассказа. Проверьте их на практике." };
  const ranges = ["1–7", "8–14", "15–21", "22–30"];
  const mapTitle = en ? "Your Ikigai map" : "Ваша карта Икигай";
  const mediaTitle = en ? "Voice and photo" : "Разбор голоса и фото";
  const showMedia = report.promptRevision >= 2 || Boolean(report.recording || report.portrait);

  return <article className={styles.report} data-testid="alma-job-report">
    <header className={styles.header}>
      <div className={styles.top}>
        <p className={styles.brand}>ORKEN.LIFE <span /> ALMA JOB</p>
        <button type="button" className={styles.printButton} data-testid="save-report-pdf-button" onClick={() => requestAnimationFrame(() => window.print())}>
          <Printer size={16} aria-hidden="true" /> {labels.print}
        </button>
      </div>
      <h1>{labels.title}</h1>
      <nav className={styles.nav} aria-label={labels.title}>
        {showMedia && <a href="#pilot-media">{mediaTitle} <ArrowDown size={14} aria-hidden="true" /></a>}
        <a href="#pilot-ikigai">{mapTitle} <ArrowDown size={14} aria-hidden="true" /></a>
        <a href="#pilot-roles">{labels.roles} <ArrowDown size={14} aria-hidden="true" /></a>
        <a href="#pilot-risks">{labels.risks} <ArrowDown size={14} aria-hidden="true" /></a>
        <a href="#pilot-plan">{labels.plan} <ArrowDown size={14} aria-hidden="true" /></a>
      </nav>
    </header>
    {children}

    {showMedia && <section className={`${styles.section} ${styles.presentation}`} aria-labelledby="pilot-media">
      <h2 id="pilot-media">{mediaTitle}</h2>
      {report.recording || report.portrait ? <div className={styles.mediaGrid}>
        {report.recording && <PilotRecording value={report.recording} locale={locale} />}
        {report.portrait && <PilotPortrait value={report.portrait} locale={locale} />}
      </div> : <p className={styles.tag}>{en ? "There are no reliable recording measurements or photo observations to include." : "Нет надёжных измерений записи или наблюдений по кадру, которые можно включить в отчёт."}</p>}
    </section>}

    <section className={`${styles.section} ${styles.ikigai}`} aria-labelledby="pilot-ikigai">
      <h2 id="pilot-ikigai">{mapTitle}</h2>
      <div className={styles.mapLayout}>
        <div className={styles.diagram} aria-hidden="true"><IkigaiPremiumMap allActive showPanel={false} /></div>
        <dl className={styles.zones}>
          <div><dt>{en ? "What interests you" : "Что вам интересно"}</dt><dd>{report.ikigai.interests}</dd></div>
          <div><dt>{en ? "What you can build on" : "Что вы уже умеете"}</dt><dd>{report.ikigai.capabilities}</dd></div>
          <div><dt>{en ? "Who could benefit" : "Кому это может быть полезно"}</dt><dd>{report.ikigai.value}</dd></div>
          <div><dt>{en ? "What could be paid work" : "За какую задачу могут платить"}</dt><dd>{report.ikigai.income}</dd></div>
        </dl>
      </div>
      <p className={styles.intersection}><strong>{en ? "At the intersection" : "На пересечении"}</strong> {report.ikigai.intersection}</p>
    </section>

    <section className={styles.section} aria-labelledby="pilot-roles">
      <h2 id="pilot-roles">{labels.roles}</h2>
      <div className={styles.recommendation}>
        <p className={styles.kicker}>{labels.path}</p>
        <h3>{report.profession}</h3>
        <p>{report.summary}</p>
        <p className={styles.note}>{labels.note}</p>
      </div>
      <ol className={styles.roles}>
        {report.roles.map((role, index) => {
          const detail = report.roleDetails?.find(item => item.roleId === role.roleId);
          return <li className={styles.role} key={role.roleId}>
            <span className={styles.ordinal} aria-hidden="true">{String(index + 1).padStart(2, "0")}</span>
            <div className={styles.roleBody}>
              <h3>{role.title}</h3>
              {role.quote
                ? <div className={styles.quote}><span>{labels.speech}</span><q>{role.quote}</q></div>
                : <p className={styles.tag}>{labels.exploratory}</p>}
              <p>{role.why}</p>
              <p className={styles.check}><strong>{labels.check}</strong> {role.firstCheck}</p>
              {detail && <dl className={styles.roleDetails} data-testid="pilot-role-details">
                <div><dt>{en ? "Typical task" : "Типичная задача"}</dt><dd>{detail.typicalTask}</dd></div>
                <div><dt>{en ? "What to verify" : "Что проверить в себе"}</dt><dd>{detail.gap}</dd></div>
                <div><dt>{en ? "What counts as success" : "Признак успеха"}</dt><dd>{detail.checkOutcome}</dd></div>
              </dl>}
            </div>
          </li>;
        })}
      </ol>
    </section>

    <section className={styles.section} aria-labelledby="pilot-risks">
      <h2 id="pilot-risks">{labels.risks}</h2>
      <ul className={styles.risks}>
        {report.risks.map(risk => <li key={risk.risk}>
          <h3>{risk.risk}</h3>
          <p>{risk.consequence}</p>
          <p><strong>{en ? "How to handle it" : "Что сделать"}</strong> {risk.response}</p>
        </li>)}
      </ul>
    </section>

    <section className={styles.section} aria-labelledby="pilot-plan">
      <h2 id="pilot-plan">{labels.plan}</h2>
      {report.plan && <div className={styles.planFocus} data-testid="pilot-plan-focus">
        <h3>{en ? "Focus" : "Фокус"}: {report.roles.find(role => role.roleId === report.plan?.roleId)?.title ?? report.profession}</h3>
        <p><strong>{en ? "By day 30" : "К 30-му дню"}</strong> {report.plan.deliverable}</p>
      </div>}
      <table className={styles.plan} aria-labelledby="pilot-plan">
        <thead><tr>{[labels.week, labels.action, labels.reasoning, labels.outcome].map(label => <th scope="col" key={label}>{label}</th>)}</tr></thead>
        <tbody>
          {report.weeks.map((week, index) => <tr key={ranges[index]}>
            <th scope="row"><strong>{labels.week} {index + 1}</strong><span>{labels.days} {ranges[index]}</span></th>
            <td><span className={styles.mobileLabel}>{labels.action}</span><ul>
              {week.actions.map(action => <li key={action.task}>{action.task} <span className={styles.duration}>{action.minutes} {labels.min}</span></li>)}
            </ul></td>
            <td><span className={styles.mobileLabel}>{labels.reasoning}</span>{week.reason}</td>
            <td><span className={styles.mobileLabel}>{labels.outcome}</span>{week.outcome}</td>
          </tr>)}
        </tbody>
      </table>
      <div className={styles.decision}>
        <h3>{labels.decision}</h3>
        <p>{report.final_insight}</p>
      </div>
    </section>
    <div className={styles.footer}>
      <Link href={navigatorHref}>{labels.next} <ArrowUpRight size={17} aria-hidden="true" /></Link>
    </div>
  </article>;
}

function PilotRecording({ value, locale }: { value: NonNullable<Report["recording"]>; locale: UiLocale }) {
  const en = locale === "en";
  const format = (number: number) => new Intl.NumberFormat(locale, { maximumFractionDigits: 1 }).format(number);
  const readings = [
    { label: en ? "Typical pause" : "Типичная пауза", value: value.medianPauseMs === undefined ? null : `${format(value.medianPauseMs / 1000)} ${en ? "s" : "с"}` },
    { label: en ? "Pitch range" : "Интонационный диапазон", value: value.pitchRangeSemitones === undefined ? null : `${format(value.pitchRangeSemitones)} ${en ? "semitones" : "полутонов"}` },
    { label: en ? "Volume variation" : "Перепад громкости", value: value.loudnessRangeDb === undefined ? null : `${format(value.loudnessRangeDb)} ${en ? "dB" : "дБ"}` }
  ].filter(reading => reading.value !== null);
  const practice = value.medianPauseMs !== undefined
    ? (en ? "Read a short introduction again, pausing between the key points. Compare what is easier to follow." : "Повторите короткую самопрезентацию с паузами между ключевыми мыслями и сравните, какую версию легче воспринимать.")
    : value.pitchRangeSemitones !== undefined
      ? (en ? "Try emphasizing one keyword per sentence when re-recording an introduction, then compare both takes." : "Запишите самопрезентацию ещё раз, выделяя одно важное слово в каждом предложении. Сравните, где мысль понятнее.")
      : (en ? "Keep the microphone at the same distance when you re-record, then check whether the key lines stay audible." : "При повторной записи держите микрофон на том же расстоянии и проверьте, одинаково ли слышны ключевые фразы.");
  return <section className={styles.recording} aria-labelledby="pilot-recording">
    <h3 id="pilot-recording">{en ? "How the recording sounds" : "Как звучит запись"}</h3>
    <dl>{readings.map(reading => <div key={reading.label}><dt>{reading.label}</dt><dd>{reading.value}</dd></div>)}</dl>
    <p>{practice}</p>
  </section>;
}

function PilotPortrait({ value, locale }: { value: NonNullable<Report["portrait"]>; locale: UiLocale }) {
  const en = locale === "en";
  const framing = en ? { head_and_shoulders: "Head and shoulders in frame", tight: "Tight crop around the face", distant: "The face is small in the frame" }
    : { head_and_shoulders: "Голова и плечи в кадре", tight: "Кадр плотно обрезан вокруг лица", distant: "Лицо занимает небольшую часть кадра" };
  const lighting = en ? { even: "The face is evenly lit", shadow: "Part of the face is in shadow", backlit: "Bright light behind the face" }
    : { even: "Лицо освещено равномерно", shadow: "Часть лица в тени", backlit: "Яркий свет находится за лицом" };
  const visibility = en ? { clear: "The face is clearly visible", partly_obscured: "Part of the face is obscured" }
    : { clear: "Лицо хорошо видно", partly_obscured: "Часть лица закрыта" };
  const observations = [value.framing && framing[value.framing], value.lighting && lighting[value.lighting], value.visibility && visibility[value.visibility]].filter(item => item !== null);
  const advice = value.visibility === "partly_obscured"
    ? (en ? "For a profile photo, try a frame in which the whole face is visible." : "Для профиля попробуйте кадр, в котором лицо видно целиком.")
    : value.lighting === "shadow" || value.lighting === "backlit"
      ? (en ? "Try facing a soft light source and see whether the portrait reads more clearly at thumbnail size." : "Повернитесь к мягкому источнику света и сравните, насколько лучше читается лицо на миниатюре.")
      : value.framing === "tight" || value.framing === "distant"
        ? (en ? "Compare this with a head-and-shoulders crop at thumbnail size." : "Сравните этот снимок с кадром по плечи в размере миниатюры.")
        : (en ? "If you use this portrait in a profile, check that it remains clear when cropped to a small square." : "Если используете фото в профиле, проверьте, хорошо ли читается лицо после обрезки до небольшого квадрата.");
  return <section className={styles.portrait} aria-labelledby="pilot-portrait">
    <h3 id="pilot-portrait">{en ? "How the face appears in the frame" : "Как лицо выглядит в кадре"}</h3>
    <ul>{observations.map(item => <li key={item}>{item}</li>)}</ul>
    <p>{advice}</p>
  </section>;
}
