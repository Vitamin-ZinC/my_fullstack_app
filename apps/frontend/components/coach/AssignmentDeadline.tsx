import { CalendarDays } from "lucide-react";
import { getFormatLocale, uiText } from "@/lib/locale";

export default function AssignmentDeadline({ dueAt }: { dueAt?: string | null }) {
  if (!dueAt) return null;
  const date = new Date(dueAt);
  if (!Number.isFinite(date.getTime())) return null;
  const label = new Intl.DateTimeFormat(getFormatLocale(), { dateStyle: "medium", timeZone: "UTC" }).format(date);
  return <small><CalendarDays size={14} aria-hidden="true" />{" "}
    <time dateTime={date.toISOString().slice(0, 10)}>{uiText("Выполнить до {v0}", { v0: label })}</time>
  </small>;
}
