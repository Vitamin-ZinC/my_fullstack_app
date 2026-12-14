"use client";
import { uiText, getFormatLocale, useUiLocale } from "@/lib/locale";


import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useState } from "react";
import type { HabitConfigResponse, IkigaiScores, PremiumReport, ReportFull } from "@levelup/contracts";
import { IkigaiPremiumMap } from "@/components/IkigaiPremiumMap";
import { AudioSignalPanel } from "@/components/AudioSignalPanel";
import { AlmaJobReport } from "@/components/AlmaJobReport";
import { CareerReportContent, CareerReportNavigation, CareerReportPrintMap } from "@/components/CareerReport";
import { ClassicReportAction } from "@/components/ClassicReportAction";
import { ClassicCareerPlan, ClassicCareerRisks, ClassicCareerRoles } from "@/components/ClassicCareerSections";
import careerStyles from "@/components/CareerReport.module.css";
import classicStyles from "@/components/ClassicCareerSections.module.css";
import { api, ApiRequestError, restoreSessionFromUrl } from "@/lib/api";
import { useSiteText } from "@/lib/useSiteText";

type DiagnosticMapKey = keyof Pick<IkigaiScores, "love" | "good_at" | "paid_for" | "world_needs">;

export default function FullReportPage() {
  const locale = useUiLocale();
  const siteText = useSiteText();
  const text = siteText.report.full;
  const { analysisId } = useParams<{ analysisId: string }>();
  const [premium, setPremium] = useState<PremiumReport | null>(null);
  const pilot = premium && "formatVersion" in premium ? premium : null;
  const report = premium && "top_roles" in premium ? premium : null;
  const careerPath = report?.career_path;
  const classicCareer = report?.classic_career;
  const marketRoles = report?.top_roles.every(role => Boolean(role.sourceUrl)) ?? false;
  const en = locale === "en";
  const [habitConfig, setHabitConfig] = useState<HabitConfigResponse | null>(null);
  const [error, setError] = useState("");
  const visibleToc = marketRoles && !careerPath ? text.toc.map((label, index) => index === 4 ? (en ? "Established roles" : "Реальные профессии") : label) : text.toc;
  const visibleSections = text.sections;

  useEffect(() => {
    restoreSessionFromUrl();
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const returningFromGate = new URLSearchParams(window.location.search).get("payment") === "processing";
    const deadline = Date.now() + 45_000;
    const loadReport = () => {
      api.getFullReport(analysisId)
        .then((result) => { if (!cancelled) setPremium(result.reportFull); })
        .catch((reason) => {
          if (cancelled) return;
          if (returningFromGate && reason instanceof ApiRequestError && reason.status === 402 && Date.now() < deadline) {
            timer = setTimeout(loadReport, 2000);
            return;
          }
          setError(reason instanceof Error ? reason.message : uiText("Не удалось загрузить отчет"));
        });
    };
    loadReport();
    api.habitConfig()
      .then((config) => setHabitConfig(config))
      .catch(() => setHabitConfig(null));
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [analysisId]);

  if (error) {
    return (
      <article className="stack">
        <div>
          <div className="eyebrow">{text.eyebrow}</div>
          <h1 className="ub">{text.needsPayment}</h1>
          <p className="muted">{error}</p>
        </div>
        <Link className="button" href={`/pay/${analysisId}`}>{text.pay}</Link>
      </article>
    );
  }

  if (pilot) return <AlmaJobReport report={pilot} locale={locale} navigatorHref={`/habits?from=ikigai&analysisId=${analysisId}`} />;

  return (
    <article className={`report-page stack${careerPath ? " " + careerStyles.printRoot : classicCareer ? " " + classicStyles.printRoot : ""}`} data-testid="full-report-page">
      <section className="report-hero">
        <div className="report-eyebrow">{text.eyebrow}</div>
        <h1 className="report-title">{careerPath ? (locale === "en" ? "Career roadmap" : "Карьерный маршрут") : text.title}</h1>
        {!careerPath && <p className="report-lead">{report?.profession ?? text.loading}</p>}
        {careerPath ? <CareerReportNavigation locale={locale} /> : <nav className="report-toc">
          {visibleToc.map((item, index) => (
            <a key={item} href={`#section-${index}`}>{item}</a>
          ))}
        </nav>}
      </section>

      {report && (
        <>
          {careerPath ? <>
            <CareerReportContent value={careerPath} locale={locale} />
            {report.audio_analysis && <section className="report-section">
              <h2>{locale === "en" ? "Recording measurements" : "Паспорт записи"}</h2>
              <AudioSignalPanel value={report.audio_analysis} />
            </section>}
            <section className="report-section report-map-section">
              <h2>{locale === "en" ? "Ikigai map" : "Карта Икигай"}</h2>
              <IkigaiPremiumMap zoneOverrides={report.ikigai_zones} />
            </section>
            <CareerReportPrintMap zones={report.ikigai_zones} locale={locale} />
          </> : <>
          <section id="section-0" className="report-section report-map-section">
            <h2>{visibleSections[0]}</h2>
            <p className="report-map-hint">{text.mapHint}</p>
            <IkigaiPremiumMap zoneOverrides={report.ikigai_zones} />
            <ClassicReportAction section="ikigai" value={report.section_actions?.ikigai} locale={locale} />
          </section>
          <section id="section-1" className="report-section">
            <h2>{visibleSections[1]}</h2>
            <p className="report-lead">{report.summary}</p>
            <ClassicReportAction section="summary" value={report.section_actions?.summary} locale={locale} />
          </section>
          <section id="section-2" className="report-section">
            <h2>{visibleSections[2]}</h2>
            <p className="report-section-note">{text.voiceIntro}</p>
            {report.audio_analysis && <AudioSignalPanel value={report.audio_analysis} />}
            <div className="metric-grid">
              {Object.entries(report.voice_analysis).map(([key, value]) => {
                const label = getMetricLabel(text.voiceLabels, key);
                return (
                  <div className="metric-card" key={key}>
                    <h3>{label}</h3>
                    <DiagnosticValue label={label} value={value} />
                  </div>
                );
              })}
            </div>
            <ClassicReportAction section="voice" value={report.section_actions?.voice} locale={locale} />
          </section>
          <section id="section-3" className="report-section">
            <h2>{visibleSections[3]}</h2>
            <p className="report-section-note">{text.faceIntro}</p>
            <div className="metric-grid">
              {Object.entries(report.face_analysis).filter(([key]) => key !== "thinkingType" && key !== "analytical").map(([key, value]) => {
                const label = getMetricLabel(text.faceLabels, key);
                return (
                  <div className="metric-card" key={key}>
                    <h3>{label}</h3>
                    <DiagnosticValue label={label} value={value} />
                  </div>
                );
              })}
            </div>
            <ClassicReportAction section="face" value={report.section_actions?.face} locale={locale} />
          </section>
          <section id="section-4" className="report-section">
            <h2>{marketRoles ? (en ? "Five established roles to explore" : "Пять реальных профессий для проверки") : visibleSections[4]}</h2>
            <p className="report-section-note">{marketRoles
              ? (en ? "The catalog confirms the occupation, not demand or personal fit." : "Справочник подтверждает существование профессии, но не спрос на неё и не вашу пригодность.")
              : text.rolesIntro}</p>
            {!marketRoles && <p className="report-section-note">{text.scoreMeaning}</p>}
            {classicCareer ? <ClassicCareerRoles value={classicCareer} locale={locale} /> : <>
            <div className="roles-grid">
              {report.top_roles.slice(0, 5).map((role) => (
                <div className="role-card" key={role.name}>
                  <div className="role-head">
                    <h3>{role.name}</h3>
                    {!role.sourceUrl && <span>{role.match}% {text.match}</span>}
                  </div>
                  <p>{role.why}</p>
                  {role.voiceEvidence && <div className="reason-item">{role.voiceEvidence}</div>}
                  {role.faceEvidence && <div className="reason-item">{role.faceEvidence}</div>}
                  {role.strengths && <div className="reason-item">{role.strengths}</div>}
                  <div className="reason-item">{role.risks}</div>
                  {role.sourceUrl && <a className="reason-item" href={role.sourceUrl} target="_blank" rel="noopener noreferrer">{en ? "O*NET occupation profile" : "Профиль профессии O*NET"}</a>}
                </div>
              ))}
            </div>
            <ClassicReportAction section="roles" value={report.section_actions?.roles} locale={locale} />
            </>}
          </section>
          <section id="section-5" className="report-section">
            <h2>{visibleSections[5]}</h2>
            <p className="report-section-note">{text.risksIntro}</p>
            {classicCareer ? <ClassicCareerRisks value={classicCareer} locale={locale} />
              : <ClassicReportAction section="risks" value={report.section_actions?.risks} locale={locale} />}
          </section>
          <section id="section-6" className="report-section">
            <h2 id={classicCareer ? "classic-career-plan-title" : undefined}>{visibleSections[6]}</h2>
            {classicCareer ? <ClassicCareerPlan value={classicCareer} locale={locale} /> : <>
            <div className="highlight-box">{report.career_action}</div>
            <ClassicReportAction section="plan" value={report.section_actions?.plan} locale={locale} />
            </>}
          </section>
          <section id="section-7" className="report-section">
            <h2>{visibleSections[7]}</h2>
            <p className="report-lead">{report.final_insight}</p>
            <ClassicReportAction section="review" value={report.section_actions?.review} locale={locale} />
          </section>
          </>}
          <section className="habit-bridge-card">
            {habitConfig && <div className="habit-bridge-kicker">
              {habitConfig.trialDays ? (en
                ? `Up to ${habitConfig.trialDays} days free, then ${habitConfig.priceLabel}/mo`
                : `До ${habitConfig.trialDays} дней бесплатно, затем ${habitConfig.priceLabel}/мес.`)
                : (en ? `${habitConfig.priceLabel}/mo` : `${habitConfig.priceLabel}/мес.`)}
            </div>}
            <h2 className="habit-bridge-title">{en ? "What comes after the report?" : "Что дальше после разбора?"}</h2>
            <p className="habit-bridge-text">{en
              ? "Pick one step from your report and track it in Navigator. Follow your progress, build a routine, and see what works for you."
              : "Выберите один шаг из отчёта и перенесите его в Навигатор. Отмечайте действия и наблюдайте, что помогает двигаться к цели."}</p>
            <Link
              className="button"
              data-testid="activate-habits-link"
              href={`/habits?from=ikigai&analysisId=${analysisId}`}
              onClick={() => storeHabitProfile(report, habitConfig)}
            >
              {en ? "Open Navigator" : "Открыть Навигатор"}
            </Link>
          </section>
          <div className="print-actions">
            <button className="button" data-testid="save-report-pdf-button" type="button" onClick={() => requestAnimationFrame(() => window.print())}>{text.savePdf}</button>
          </div>
        </>
      )}
    </article>
  );
}

function getMetricLabel(labels: Record<string, string>, key: string) {
  return labels[key] ?? key;
}

function formatDiagnosticValue(label: string, value: string) {
  const trimmed = value.trim();
  if (trimmed.length > 24 && trimmed.toLowerCase() !== label.toLowerCase()) return value;

  return uiText("По параметру \"{v0}\" для старых отчетов не было сохранено развернутое пояснение. Новые диагностики ORKEN.LIFE формируют здесь персональную интерпретацию: что сигнал может означать в работе, где он помогает, какой риск создает и какой шаг развития выбрать.", { v0: label });
}

function DiagnosticValue({ label, value }: { label: string; value: string }) {
  useUiLocale();
  const formatted = formatDiagnosticValue(label, value);
  const parts = splitDiagnosticParts(formatted);
  if (!parts) return <p>{formatted}</p>;

  return (
    <div className="diagnostic-parts">
      {parts.map((part) => (
        <p key={part.label}>
          <strong>{part.label}</strong>
          {part.text}
        </p>
      ))}
    </div>
  );
}

function splitDiagnosticParts(value: string) {
  const labels = [
    ["Ваш результат:", "Что это значит:", "Рекомендация:"],
    ["Your result:", "What it means:", "Recommendation:"]
  ].find(group => group.every(label => value.includes(label))) ?? [];
  if (!labels.length) return null;
  const indexes = labels.map((label) => ({ label, index: value.indexOf(label) }));
  if (indexes.some((item) => item.index === -1)) return null;

  return indexes.map((item, index) => {
    const start = item.index + item.label.length;
    const end = indexes[index + 1]?.index ?? value.length;
    return {
      label: uiText(item.label),
      text: value.slice(start, end).trim()
    };
  });
}

function storeHabitProfile(report: ReportFull, habitConfig: HabitConfigResponse | null) {
  if (typeof window === "undefined") return;

  const topRole = report.top_roles[0];
  const weakZone = weakestIkigaiZone(report.ikigai_scores);
  const profile = {
    source: "orken-life-full-report",
    weakZone,
    archetype: report.profession,
    topRole: report.career_path?.marketRoles.find(role => role.roleId === report.career_path?.recommendedRoleId)?.title || topRole?.name || report.profession,
    strengths: splitStrengths(topRole?.strengths || report.summary),
    faceInsight: topRole?.faceEvidence || report.face_analysis.communication,
    voiceInsight: topRole?.voiceEvidence || report.voice_analysis.communication,
    careerAction: report.career_path ? report.career_path.weeks.map(week => week.deliverable).join("\n") : report.career_action,
    finalInsight: report.final_insight,
    subscriptionPrice: habitConfig?.priceLabel ?? "$8"
  };

  window.localStorage.setItem("levelup_habit_profile", JSON.stringify(profile));
}

function weakestIkigaiZone(scores: IkigaiScores) {
  const zoneByScore: Record<DiagnosticMapKey, "passion" | "mission" | "profession" | "vocation"> = {
    love: "passion",
    world_needs: "mission",
    good_at: "profession",
    paid_for: "vocation"
  };
  const weakest = (Object.entries(scores) as Array<[DiagnosticMapKey, number]>)
    .sort((a, b) => a[1] - b[1])[0]?.[0] ?? "paid_for";
  return zoneByScore[weakest];
}

function splitStrengths(value: string) {
  const parts = value
    .split(/[,.]/)
    .map((item) => item.trim())
    .filter(Boolean)
    .slice(0, 4);
  return parts.length > 0 ? parts : [uiText("ясность"), uiText("структурирование"), uiText("практическая польза")];
}
