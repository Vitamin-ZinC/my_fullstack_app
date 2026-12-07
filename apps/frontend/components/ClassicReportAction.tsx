import type { ReportActionSection, ReportSectionAction, UiLocale } from "@levelup/contracts";
import styles from "./ClassicReportAction.module.css";

const guidance: Record<UiLocale, Record<ReportActionSection, [string, string, string]>> = {
  ru: {
    ikigai: ["Если опираться только на интерес, можно упустить, кому нужен результат.", "Выберите одну зону карты. Спросите у одного человека, какую его задачу вы могли бы решить.", "Сформулировать, кому и чем вы можете помочь."],
    summary: ["Если пытаться проверить все выводы сразу, будет трудно понять, какой шаг помог.", "Выберите один вывод и проверьте его на небольшой рабочей задаче на этой неделе.", "Решить, стоит ли развивать выбранное направление."],
    voice: ["Единичная запись может зависеть от темы, микрофона и условий.", "Запишите минутное объяснение знакомой темы. Попросите слушателя назвать основной тезис.", "Понять, что в вашей подаче помогает донести мысль."],
    face: ["По одному кадру нельзя судить о том, как проходит живое общение.", "Сделайте два кадра с разным освещением и проверьте, где лучше видно лицо.", "Выбрать подходящие условия для видеовстреч."],
    roles: ["Знакомое название роли не гарантирует, что вам подойдут повседневные задачи.", "Откройте три вакансии одной роли в нужном регионе и отметьте повторяющиеся задачи.", "Выбрать одну реальную задачу для пробы."],
    risks: ["Список рисков не помогает, если непонятно, какой из них требует внимания первым.", "Выберите один риск. Запишите ранний признак и действие на случай, если он проявится.", "Заметить препятствие раньше и знать, как на него отреагировать."],
    plan: ["Если не выделить время на первый шаг, план останется намерением.", "Выберите первое действие из маршрута и поставьте 15 минут в календарь на ближайшие два дня.", "Начать работу и получить первый видимый результат на этой неделе."],
    review: ["Без сравнения с исходной точкой трудно понять, что изменилось.", "Зафиксируйте, что у вас есть сегодня. Через 30 дней сравните это с результатом и обратной связью.", "Решить на основе выполненных шагов, что продолжить, а что изменить."]
  },
  en: {
    ikigai: ["Focusing only on what interests you can hide the question of who needs the result.", "Choose one zone in the map. Ask one person which problem you could help them solve.", "Describe whom you can help and what you can offer."],
    summary: ["Testing every conclusion at once makes it hard to tell which step helped.", "Pick one conclusion and test it on a small work task this week.", "Decide whether the direction is worth pursuing."],
    voice: ["A single recording can be influenced by the topic, microphone and room.", "Record a one-minute explanation. Ask a listener to restate your main point.", "Identify one delivery choice that makes your message clearer."],
    face: ["One still photo does not show how a live conversation goes.", "Try two camera setups with different lighting and check which makes your face easier to see.", "Choose a practical camera setup for video calls."],
    roles: ["A familiar job title does not guarantee that you will enjoy its everyday tasks.", "Read three openings for one role in your region and note which tasks recur.", "Choose one real task to try."],
    risks: ["A list of risks is hard to use without a clear starting point.", "Pick one risk. Write down an early warning sign and what you will do if you notice it.", "Spot one obstacle sooner and know how to respond."],
    plan: ["The plan can stay an intention unless you set aside time for the first step.", "Pick your first action and block 15 minutes within the next two days.", "Get started and make one visible piece of progress this week."],
    review: ["Without a starting point, it is hard to judge what changed.", "Record what you have today. In 30 days, compare it with your result and the feedback you received.", "Decide what to keep or change based on what you actually did."]
  }
};

export function ClassicReportAction({ value, section, locale }: { value?: ReportSectionAction; section: ReportActionSection; locale: UiLocale }) {
  const [risk, action, goal] = value ? [value.risk, value.action, value.goal] : guidance[locale][section];
  const labels = locale === "en" ? ["Practical risk", "Next step", "Goal"] : ["Практический риск", "Следующий шаг", "Цель"];
  return <dl className={styles.actions} data-testid={`report-action-${section}`}>
    {[risk, action, goal].map((item, index) => <div key={labels[index]}>
      <dt>{labels[index]}</dt><dd>{item}</dd>
    </div>)}
  </dl>;
}
