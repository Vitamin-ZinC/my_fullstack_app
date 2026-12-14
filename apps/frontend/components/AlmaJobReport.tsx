"use client";

import Link from "next/link";
import { ArrowDown, ArrowUpRight, Printer } from "lucide-react";
import { useId, useState } from "react";
import { ALMA_JOB_REPORT_VERSION, PREMIUM_SYNTHESIS_REVISION, type AlmaJobReport as Report, type UiLocale } from "@levelup/contracts";
import { IkigaiPremiumMap, type IkigaiZoneId } from "@/components/IkigaiPremiumMap";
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
  const pilot = report.formatVersion === ALMA_JOB_REPORT_VERSION;
  const synthesis = !pilot && report.promptRevision >= PREMIUM_SYNTHESIS_REVISION;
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

  return <article className={styles.report} data-testid={pilot ? "alma-job-report" : "premium-roadmap-report"}>
    <header className={styles.header}>
      <div className={styles.top}>
        <p className={styles.brand}>ORKEN.LIFE <span /> {pilot ? "ALMA JOB" : en ? "PREMIUM REPORT" : "ПОЛНЫЙ ОТЧЁТ"}</p>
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

    <PilotIkigai value={report.ikigai} locale={locale} title={mapTitle} />

    <section className={styles.section} aria-labelledby="pilot-roles">
      <h2 id="pilot-roles">{labels.roles}</h2>
      <div className={styles.recommendation}>
        <p className={styles.kicker}>{labels.path}</p>
        <h3>{report.profession}</h3>
        <p>{report.summary}</p>
        <p className={styles.note}>{synthesis ? (en ? "Treat these roles as starting points. Try the work before making a decision." : "Это варианты для проверки. Попробуйте рабочую задачу, прежде чем выбирать направление.") : labels.note}</p>
      </div>
      <ol className={styles.roles}>
        {report.roles.map((role, index) => {
          const detail = report.roleDetails?.find(item => item.roleId === role.roleId);
          return <li className={styles.role} key={role.roleId}>
            <span className={styles.ordinal} aria-hidden="true">{String(index + 1).padStart(2, "0")}</span>
            <div className={styles.roleBody}>
              <h3>{role.title}</h3>
              {!synthesis && (role.quote
                ? <div className={styles.quote}><span>{labels.speech}</span><q>{role.quote}</q></div>
                : <p className={styles.tag}>{labels.exploratory}</p>)}
              <p className={styles.reason}><strong>{synthesis || role.quote ? (en ? "Why explore it" : "Почему стоит проверить") : (en ? "What makes it worth a try" : "Что здесь стоит попробовать")}</strong> {role.why}</p>
              {detail && <dl className={styles.roleDetails} data-testid="pilot-role-details">
                <div><dt>{en ? "Typical task" : "Типичная задача"}</dt><dd>{detail.typicalTask}</dd></div>
                <div><dt>{en ? "What to verify" : "Что нужно проверить"}</dt><dd>{detail.gap}</dd></div>
                {detail.tradeoff && <div><dt>{en ? "Practical risk" : "Практический риск"}</dt><dd>{detail.tradeoff}</dd></div>}
                <div><dt>{en ? "What to try" : "Что попробовать"}</dt><dd>{role.firstCheck}</dd></div>
                <div><dt>{en ? "What counts as success" : "Признак успеха"}</dt><dd>{detail.checkOutcome}</dd></div>
              </dl>}
              {!detail && <p className={styles.check}><strong>{labels.check}</strong> {role.firstCheck}</p>}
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

function PilotIkigai({ value, locale, title }: { value: Report["ikigai"]; locale: UiLocale; title: string }) {
  const en = locale === "en";
  const [active, setActive] = useState<IkigaiZoneId>("ikigai");
  const panelId = useId();
  const zones: Array<{ id: IkigaiZoneId; label: string; title: string; text: string }> = [
    { id: "passion", label: en ? "Passion" : "Страсть", title: en ? "What interests you" : "Что вам интересно", text: value.interests },
    { id: "mission", label: en ? "Mission" : "Миссия", title: en ? "Who could benefit" : "Кому это может быть полезно", text: value.value },
    { id: "profession", label: en ? "Profession" : "Профессия", title: en ? "What you can build on" : "Что вы уже умеете", text: value.capabilities },
    { id: "vocation", label: en ? "Vocation" : "Призвание", title: en ? "What could be paid work" : "За какую задачу могут платить", text: value.income },
    { id: "ikigai", label: "Икигай", title: en ? "At the intersection" : "На пересечении", text: value.intersection }
  ];
  return <section className={`${styles.section} ${styles.ikigai}`} aria-labelledby="pilot-ikigai">
    <h2 id="pilot-ikigai">{title}</h2>
    <div className={styles.mapLayout}>
      <div className={styles.diagram}><IkigaiPremiumMap selection={{ zone: active, onChange: setActive }} showPanel={false} /></div>
      <div className={styles.mapDetails}>
        <div className={styles.zoneControls} role="group" aria-label={en ? "Ikigai zones" : "Зоны Икигай"}>
          {zones.map(zone => <button key={zone.id} type="button" aria-pressed={active === zone.id} aria-controls={panelId} onClick={() => setActive(zone.id)}>
            {en && zone.id === "ikigai" ? "Ikigai" : zone.label}
          </button>)}
        </div>
        <dl className={styles.zones} id={panelId} aria-live="polite" data-testid="pilot-ikigai-detail">
          {zones.map(zone => <div key={zone.id} className={active === zone.id ? styles.chosenZone : undefined}>
            <dt>{zone.title}</dt><dd>{zone.text}</dd>
          </div>)}
        </dl>
      </div>
    </div>
  </section>;
}

function PilotRecording({ value, locale }: { value: NonNullable<Report["recording"]>; locale: UiLocale }) {
  const en = locale === "en";
  const format = new Intl.NumberFormat(locale, { maximumFractionDigits: 2 }).format;
  const pitch = value.pitchRangeSemitones;
  const pitchUnit = en ? (pitch === 1 ? "semitone" : "semitones") :
    ({ one: "полутон", few: "полутона", many: "полутонов", other: "полутона" })[new Intl.PluralRules("ru").select(pitch ?? 0) as "one" | "few" | "many" | "other"];
  const items = [
    value.speechRateWpm !== undefined && {
      label: en ? "Speaking pace" : "Темп речи", value: `${format(value.speechRateWpm)} ${en ? "words/min" : "слов/мин"}`,
      meaning: en ? "Recognized words per minute of the recording, including pauses." : "Распознанные слова за минуту записи, включая паузы.",
      tip: en ? "Listen for any phrase that is hard to follow, then retell just that part more slowly." : "Послушайте, какую фразу трудно разобрать, и повторите только её медленнее."
    },
    value.medianPauseMs !== undefined && {
      label: en ? "Typical pause" : "Типичная пауза", value: `${format(value.medianPauseMs / 1000)} ${en ? "s" : "с"}`,
      meaning: en ? "The median length of detected pauses between stretches of speech." : "Половина пауз между фрагментами речи не длиннее этого значения.",
      tip: en ? "Pause after the main point of your introduction; check whether it stands out on playback." : "Сделайте паузу после главной мысли и проверьте, лучше ли она выделяется на записи."
    },
    pitch !== undefined && {
      label: en ? "Pitch range" : "Интонационный диапазон", value: `${format(pitch)} ${pitchUnit}`,
      meaning: en ? "How far the pitch rises and falls across most of the voiced recording." : "Разница между низкими и высокими нотами голоса без редких крайних значений.",
      tip: en ? "Emphasize one key word in a sentence and compare which version makes the point clearer." : "Выделите голосом одно ключевое слово и сравните, в какой версии мысль понятнее."
    },
    value.loudnessRangeDb !== undefined && {
      label: en ? "Volume variation" : "Перепад громкости", value: `${format(value.loudnessRangeDb)} ${en ? "dB" : "дБ"}`,
      meaning: en ? "The difference between quieter and louder speech in this recording, not an absolute volume." : "Разница между более тихими и громкими участками речи в этой записи.",
      tip: en ? "Keep the microphone at the same distance and check whether key phrases are equally easy to hear." : "Держите микрофон на одном расстоянии и проверьте, одинаково ли хорошо слышны ключевые фразы."
    }
  ];
  return <section aria-labelledby="pilot-recording">
    <h3 id="pilot-recording">{en ? "How the recording sounds" : "Как звучит запись"}</h3>
    <PilotObservations items={items.filter(item => item !== false)} locale={locale} />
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
  const cues = en
    ? { art_materials: "art materials", musical_instrument: "a musical instrument", recording_equipment: "recording equipment", presentation_materials: "presentation materials", workbench_tools: "workbench tools", sports_equipment: "sports equipment" }
    : { art_materials: "художественные материалы", musical_instrument: "музыкальный инструмент", recording_equipment: "оборудование для записи", presentation_materials: "материалы для презентации", workbench_tools: "рабочие инструменты", sports_equipment: "спортивный инвентарь" };
  const items = [
    value.framing && {
      label: en ? "Framing" : "Крупность кадра", value: framing[value.framing],
      ...(value.framing === "tight" || value.framing === "distant" ? {
        meaning: en ? "A square crop may cut off more of the face or make it hard to see." : "При квадратной обрезке лицо может оказаться слишком мелким или частично выйти из кадра.",
        tip: en ? "Compare with a head-and-shoulders crop at profile thumbnail size." : "Сравните с кадром по плечи в размере миниатюры профиля."
      } : {})
    },
    value.lighting && {
      label: en ? "Lighting" : "Освещение", value: lighting[value.lighting],
      ...(value.lighting !== "even" ? {
        meaning: en ? "The shadow can hide details when the photo is shown as a thumbnail." : "В тени детали лица могут потеряться, особенно на маленьком фото.",
        tip: en ? "Face a soft light source and compare both shots at thumbnail size." : "Повернитесь к мягкому источнику света и сравните оба кадра на миниатюре."
      } : {})
    },
    value.visibility && {
      label: en ? "Visibility" : "Видимость лица", value: visibility[value.visibility],
      ...(value.visibility === "partly_obscured" ? {
        tip: en ? "For a profile, try a frame in which the whole face is visible." : "Для профиля попробуйте кадр, в котором лицо видно целиком."
      } : {})
    },
    value.careerCues?.length ? {
      label: en ? "Objects in the frame" : "Предметы в кадре", value: value.careerCues.map(cue => cues[cue]).join(", ")
    } : null
  ];
  return <section aria-labelledby="pilot-portrait">
    <h3 id="pilot-portrait">{en ? "How the face appears in the frame" : "Как лицо выглядит в кадре"}</h3>
    <PilotObservations items={items.filter(item => item !== null)} locale={locale} />
  </section>;
}

function PilotObservations({ items, locale }: {
  items: Array<{ label: string; value: string; meaning?: string; tip?: string }>;
  locale: UiLocale;
}) {
  return <dl className={styles.observations}>
    {items.map(item => <div key={item.label}>
      <dt>{item.label}</dt>
      <dd>
        <strong>{item.value}</strong>
        {item.meaning && <p>{item.meaning}</p>}
        {item.tip && <p><b>{locale === "en" ? "Try:" : "Попробуйте:"}</b> {item.tip}</p>}
      </dd>
    </div>)}
  </dl>;
}
