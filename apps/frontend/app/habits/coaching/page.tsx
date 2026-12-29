"use client";
import { uiText, getFormatLocale, useUiLocale } from "@/lib/locale";


import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { ArrowLeft, CalendarDays, Check, ClipboardCheck, Gift, MessageCircle, Send, ShieldCheck, UserRound, X } from "lucide-react";
import type { HabitCoachingHubResponse } from "@levelup/contracts";
import { api, ApiRequestError } from "@/lib/api";
import ConnectionPanel from "./ConnectionPanel";
import AssignmentDeadline from "@/components/coach/AssignmentDeadline";
import CoachingNotifications, { type CoachingNotificationTarget } from "@/components/coach/CoachingNotifications";
import CoachingTelegramSettings from "@/components/coach/CoachingTelegramSettings";
import styles from "../client-tools.module.css";

type HubSection = "feedback" | "assignments";

export default function CoachingPage() {
  useUiLocale();
  return <Suspense fallback={<main className={styles.page}><div className={styles.empty}>{uiText("Загружаем связь с коучем...")}</div></main>}><CoachingContent /></Suspense>;
}

function CoachingContent() {
  useUiLocale();
  const search = useSearchParams();
  const inviteToken = search.get("coach_invite") || "";
  const candidateSlug = search.get("coach") || "";
  const requestedRelationship = search.get("relationship");
  const requestedSection = search.get("section");
  const [loginRequired, setLoginRequired] = useState(false);
  const [consentBusy, setConsentBusy] = useState(false);
  const [showInvite, setShowInvite] = useState(Boolean(inviteToken));
  const [data, setData] = useState<HabitCoachingHubResponse | null>(null);
  const [selected, setSelected] = useState(0);
  const [hubSection, setHubSection] = useState<HubSection>("feedback");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [metricsConsent, setMetricsConsent] = useState(false);
  const [journalConsent, setJournalConsent] = useState(false);
  const [accepting, setAccepting] = useState(false);
  const [booking, setBooking] = useState<{ orderId: string; timezone: string; slots: Array<{ startsAt: string; endsAt: string }> } | null>(null);
  const [bookingBusy, setBookingBusy] = useState(false);

  const load = () => api.habitCoaching().then(result => { setData(result); setLoginRequired(false); return result; }).catch((reason) => {
    if (reason instanceof ApiRequestError && reason.status === 401) { setData(null); setLoginRequired(true); setError(""); }
    else setError(reason instanceof Error ? reason.message : uiText("Не удалось загрузить Coaching Hub"));
  });
  useEffect(() => { void load(); }, []);
  useEffect(() => {
    const refresh = () => { if (document.visibilityState === "visible") void load(); };
    window.addEventListener("focus", refresh);
    const timer = window.setInterval(refresh, 60_000);
    return () => { window.removeEventListener("focus", refresh); window.clearInterval(timer); };
  }, []);
  useEffect(() => {
    const index = data?.relationships.findIndex(item => item.coach.slug === candidateSlug) ?? -1;
    if (index >= 0) setSelected(index);
  }, [candidateSlug, data?.relationships.length]);

  const requestedIndex = data?.relationships.findIndex(item => item.relationshipId === requestedRelationship) ?? -1;
  useEffect(() => {
    if (requestedIndex < 0) return;
    setSelected(requestedIndex);
    setHubSection(requestedSection === "assignments" ? "assignments" : "feedback");
  }, [requestedRelationship, requestedIndex, requestedSection]);

  const relationship = data?.relationships[selected];
  const coachOrders = (data?.orders ?? []).filter((order) => !relationship || order.coachProfileId === relationship.coach.id);

  async function openNotification(target: CoachingNotificationTarget) {
    const refreshed = await load();
    const index = refreshed?.relationships.findIndex(item => item.relationshipId === target.relationshipId) ?? -1;
    if (index < 0) {
      const reason = uiText("Не удалось открыть уведомление");
      setError(reason);
      throw new Error(reason);
    }
    setSelected(index);
    setHubSection(target.section);
  }

  async function updateConsent(metrics: boolean, journal: boolean) {
    if (!relationship || consentBusy) return;
    setConsentBusy(true); setError("");
    try { await api.updateCoachConsent(relationship.relationshipId, metrics, journal); await load(); }
    catch (reason) { setError(reason instanceof Error ? reason.message : uiText("Не удалось сохранить согласия")); }
    finally { setConsentBusy(false); }
  }

  async function acceptInvite() {
    if (!inviteToken || !metricsConsent || accepting) return;
    setAccepting(true); setError("");
    try {
      await api.acceptCoachInvite(inviteToken, journalConsent);
      setNotice(uiText("Коуч подключён. Доступ к дневнику можно изменить в любой момент."));
      setShowInvite(false);
      window.history.replaceState(null, "", "/habits/coaching");
      await load();
    } catch (reason) { setError(reason instanceof Error ? reason.message : uiText("Не удалось принять приглашение")); }
    finally { setAccepting(false); }
  }

  async function send() {
    if (!relationship || !message.trim()) return;
    await api.sendCoachMessage(relationship.relationshipId, message);
    setMessage("");
    await load();
  }

  async function openBooking(orderId: string) {
    try {
      const result = await api.coachBooking(orderId);
      if (result.externalUrl) {
        window.location.assign(result.externalUrl);
        return;
      }
      setBooking({ orderId, timezone: result.timezone, slots: result.slots });
    } catch (reason) { setError(reason instanceof Error ? reason.message : uiText("Не удалось открыть календарь")); }
  }

  async function bookSlot(startsAt: string) {
    if (!booking || bookingBusy) return;
    setBookingBusy(true); setError("");
    try {
      await api.bookCoachOrder(booking.orderId, startsAt);
      setNotice(uiText("Встреча добавлена в расписание. Детали доступны в этом разделе."));
      setBooking(null);
      await load();
    } catch (reason) { setError(reason instanceof Error ? reason.message : uiText("Не удалось записаться")); }
    finally { setBookingBusy(false); }
  }

  return <main className={styles.page}>
    <header className={styles.header}><Link className={styles.brand} href="/">ORKEN.LIFE</Link><div className={styles.headerActions}><Link href="/habits"><ArrowLeft size={17} /> {uiText(" Навигатор")}</Link>{data && <CoachingNotifications role="client" onOpen={openNotification} />}</div></header>
    <section className={styles.intro}><span className={styles.badge}><MessageCircle size={14} /> Coaching Hub</span><h1>{uiText("Мой коуч")}</h1><p>{uiText("Обратная связь, задания и привычки, назначенные специалистом. Доступ к дневнику управляется отдельно.")}</p></section>
    {error && <p className={styles.error}>{error}</p>}{notice && <p className={styles.notice}>{notice}</p>}
    {data && !showInvite && <CoachingTelegramSettings role="client" />}
    <ConnectionPanel slug={candidateSlug} inviteToken={inviteToken} requests={data?.connectionRequests ?? []} relationships={data?.relationships ?? []} loginRequired={loginRequired} onChanged={load}/>

    {booking && <section className={`${styles.panel} ${styles.stack}`}>
      <div className={styles.taskTop}><div><h2>{uiText("Выберите время")}</h2><p>{uiText("Часовой пояс коуча: ")}{booking.timezone}</p></div><button className={`${styles.button} ${styles.secondary}`} onClick={() => setBooking(null)}><X size={16} /> {uiText(" Закрыть")}</button></div>
      {booking.slots.length ? <div className={styles.actions}>{booking.slots.map((slot) => <button key={slot.startsAt} className={`${styles.button} ${styles.secondary}`} disabled={bookingBusy} onClick={() => bookSlot(slot.startsAt)}>{formatSlot(slot.startsAt, booking.timezone)}</button>)}</div> : <div className={styles.empty}>{uiText("Свободного времени в ближайшие дни нет. Напишите коучу в сообщениях.")}</div>}
    </section>}

    {showInvite && inviteToken && !loginRequired && <section className={`${styles.panel} ${styles.consentPanel}`}>
      <ShieldCheck size={30} /><div><h2>{uiText("Подключить коуча")}</h2><p>{uiText("Коуч увидит только данные Навигатора, на которые вы дадите согласие. Диагностика, фото, аудио и отчёты не передаются.")}</p></div>
      <label><input type="checkbox" checked={metricsConsent} onChange={(event) => setMetricsConsent(event.target.checked)} /> {uiText(" Разрешить доступ к показателям состояния и привычкам")}</label>
      <label><input type="checkbox" checked={journalConsent} onChange={(event) => setJournalConsent(event.target.checked)} /> {uiText(" Разрешить читать записи дневника и инсайты")}</label>
      <button className={styles.button} disabled={!metricsConsent || accepting} onClick={acceptInvite}>{accepting ? uiText("Подключаем...") : uiText("Подключить коуча")}</button>
    </section>}

    {data?.relationships.length ? <>
      <div className={styles.tabs}>{data.relationships.map((item, index) => <button key={item.relationshipId} className={selected === index ? styles.active : ""} onClick={() => { setSelected(index); setHubSection("feedback"); }}>{item.coach.displayName}</button>)}</div>
      {relationship && <>
        <section className={styles.panel}>
          <div className={styles.coachHead}><span className={styles.avatar}>{relationship.coach.avatarUrl ? <img src={relationship.coach.avatarUrl} alt="" /> : <UserRound />}</span><div><h2>{relationship.coach.displayName}</h2><p>{relationship.coach.headline || uiText("Персональное сопровождение в ORKEN")}</p></div><span className={styles.badge}>{relationshipStatus(relationship.status)}</span></div>
          <div className={styles.programMeta}><span>{relationship.funding === "COACH_PAID" ? uiText("Доступ оплачивает коуч") : uiText("Самостоятельная подписка")}</span><strong>{remainingLabel(relationship.accessEndsAt)}</strong></div>
          {relationship.status === "PENDING" && <p className={styles.notice}>{uiText("Подключение ожидает вашего согласия на доступ к данным. Дневник остаётся отдельным выбором.")}</p>}
          {relationship.status === "PENDING" && <Link href="/habits">{uiText("Открыть Навигатор")}</Link>}
          <div className={styles.actions}><label><input type="checkbox" disabled={consentBusy} checked={relationship.metricsConsent} onChange={event => void updateConsent(event.target.checked, relationship.journalConsent)} /> {uiText(" Метрики и привычки")}</label><label><input type="checkbox" disabled={consentBusy} checked={relationship.journalConsent} onChange={event => void updateConsent(relationship.metricsConsent, event.target.checked)} /> {uiText(" Дневник")}</label></div>
        </section>

        {coachOrders.length > 0 && <section className={`${styles.panel} ${styles.stack}`} style={{ marginTop: 18 }}><h2>{uiText("Оплаченные услуги")}</h2>{coachOrders.map((order) => <article className={styles.task} key={order.id}><div className={styles.taskTop}><div><span className={styles.badge}>{order.status}</span><h3>{order.serviceTitle}</h3><p>{money(order.amount, order.currency)}{order.bookingDeadline ? uiText(" · записаться до {v0}", { v0: formatDate(order.bookingDeadline) }) : ""}{order.scheduledFor ? ` · ${formatDate(order.scheduledFor)}` : ""}</p>{order.appointment?.meetingUrl && <a className={styles.button} href={order.appointment.meetingUrl} target="_blank" rel="noreferrer">{uiText("Открыть видеовстречу")}</a>}</div><CalendarDays /></div>{order.status === "AWAITING_BOOKING" && <button className={styles.button} onClick={() => openBooking(order.id)}>{uiText("Выбрать время")}</button>}</article>)}</section>}

        <nav className={styles.hubNav} aria-label={uiText("Разделы работы с коучем")}><button className={hubSection === "feedback" ? styles.active : ""} onClick={() => setHubSection("feedback")}><MessageCircle size={17} /> {uiText(" Обратная связь")}{relationship.messages.filter((item) => item.authorRole === "COACH").length > 0 && <b>{relationship.messages.filter((item) => item.authorRole === "COACH").length}</b>}</button><button className={hubSection === "assignments" ? styles.active : ""} onClick={() => setHubSection("assignments")}><ClipboardCheck size={17} /> {uiText(" Задания и привычки")}{relationship.assignments.filter((item) => item.status === "OPEN").length > 0 && <b>{relationship.assignments.filter((item) => item.status === "OPEN").length}</b>}</button></nav>

        {hubSection === "feedback" && <section className={`${styles.panel} ${styles.stack}`}><div className={styles.feedbackHead}><div><h2>{uiText("Обратная связь от коуча")}</h2><p>{uiText("Здесь сохраняются рекомендации коуча и ваши ответы.")}</p></div><MessageCircle size={24} /></div>{relationship.messages.length > 0 ? relationship.messages.map((item) => <article className={`${styles.message} ${item.authorRole === "CLIENT" ? styles.mine : styles.fromCoach}`} key={item.id}><strong>{item.authorRole === "CLIENT" ? uiText("Ваш ответ") : relationship.coach.displayName}</strong><p>{item.text}</p><small>{formatDate(item.createdAt)}</small></article>) : <div className={styles.empty}>{uiText("Коуч ещё не оставил обратную связь.")}</div>}<div className={styles.replyComposer}><input className={styles.input} value={message} onChange={(event) => setMessage(event.target.value)} placeholder={relationship.status === "ACTIVE" ? uiText("Ответить коучу") : uiText("Сначала подключите программу")} disabled={relationship.status !== "ACTIVE"} /><button className={styles.button} onClick={send} disabled={relationship.status !== "ACTIVE" || !message.trim()} aria-label={uiText("Отправить ответ")}><Send size={16} /> {uiText(" Отправить")}</button></div></section>}

        {hubSection === "assignments" && <div className={styles.grid}>
          <section className={`${styles.panel} ${styles.stack}`}>
            <h2>{uiText("Задания")}</h2>
            {relationship.assignments.length ? relationship.assignments.map(assignment => <article className={styles.task} key={assignment.id}>
              <div className={styles.taskTop}>
                <div><h3>{assignment.title}</h3><p>{assignment.details}</p><AssignmentDeadline dueAt={assignment.dueAt} /></div>
                {assignment.status === "COMPLETED" ? <Check aria-label={uiText("Выполнено")} /> : <ClipboardCheck aria-hidden="true" />}
              </div>
              {assignment.status === "OPEN" && <button className={styles.button} onClick={async () => { await api.completeCoachAssignment(assignment.id); await load(); }}>{uiText("Отметить выполненным")}</button>}
            </article>) : <div className={styles.empty}>{uiText("Активных заданий от коуча пока нет.")}</div>}
          </section>
          <section className={`${styles.panel} ${styles.stack}`}>
            <h2>{uiText("Привычки от коуча")}</h2>
            {relationship.habitAssignments.length ? relationship.habitAssignments.map(habit => <article className={styles.task} key={habit.id}>
              <span className={styles.badge}>{uiText("Назначено коучем")}</span><h3>{habit.title}</h3><p>{habit.practice}</p>
              {habit.status === "PROPOSED" && <div className={styles.actions}>
                <button className={styles.button} onClick={async () => { await api.decideCoachHabit(habit.id, "accept"); await load(); }}><Check size={15} /> {uiText(" Принять")}</button>
                <button className={`${styles.button} ${styles.secondary}`} onClick={async () => { await api.decideCoachHabit(habit.id, "decline"); await load(); }}><X size={15} /> {uiText(" Не сейчас")}</button>
              </div>}
            </article>) : <div className={styles.empty}>{uiText("Коуч пока не назначил отдельную привычку.")}</div>}
          </section>
        </div>}

        {relationship.rewards.length > 0 && <section className={`${styles.panel} ${styles.stack}`} style={{ marginTop: 18 }}><h2><Gift size={19} /> {uiText(" Награды коуча")}</h2>{relationship.rewards.map((reward) => <article className={styles.reward} key={reward.id}><div><h3>{reward.title}</h3><p>{reward.description}</p></div><strong>{reward.pointsCost} Points</strong><button className={styles.button} onClick={async () => { try { await api.redeemCoachReward(reward.id, relationship.relationshipId, crypto.randomUUID()); setNotice(uiText("Награда получена")); } catch (reason) { setError(reason instanceof Error ? reason.message : uiText("Не удалось получить награду")); } }}>{uiText("Получить")}</button></article>)}</section>}
      </>}
    </> : !showInvite && !loginRequired && !candidateSlug && <section className={styles.panel}><ShieldCheck /><h2>{uiText("Коуч пока не подключён")}</h2><p>{uiText("Вы можете выбрать специалиста в каталоге или продолжать пользоваться Навигатором самостоятельно.")}</p><Link className={styles.button} href="/coaches">{uiText("Открыть каталог коучей")}</Link></section>}
  </main>;
}

function formatDate(value: string) { return new Intl.DateTimeFormat(getFormatLocale(), { dateStyle: "medium", timeStyle: "short" }).format(new Date(value)); }
function formatSlot(value: string, timezone: string) { return new Intl.DateTimeFormat(getFormatLocale(), { timeZone: timezone, weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }).format(new Date(value)); }
function money(amount: number, currency: string) { return new Intl.NumberFormat(getFormatLocale(), { style: "currency", currency: currency.toUpperCase(), maximumFractionDigits: 0 }).format(amount / 100); }
function relationshipStatus(status: string) { return ({ ACTIVE: uiText("Активная программа"), PAUSED: uiText("Доступ приостановлен"), PENDING: uiText("Ожидает подключения") } as Record<string, string>)[status] || status; }
function remainingLabel(value?: string | null) { if (!value) return uiText("Без заданной даты окончания"); const days = Math.max(0, Math.ceil((new Date(value).getTime() - Date.now()) / 86_400_000)); return uiText("Осталось {v0} дн.", { v0: days }); }
