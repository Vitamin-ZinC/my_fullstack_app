import type { ClassicCareerSections, UiLocale } from "@levelup/contracts";
import styles from "./ClassicCareerSections.module.css";

type Props = { value: ClassicCareerSections; locale: UiLocale };

export function ClassicCareerRoles({ value, locale }: Props) {
  const labels = locale === "en"
    ? ["Why explore it", "Typical task", "What to verify", "Practical risk", "First test", "What counts as success"]
    : ["Почему стоит проверить", "Типичная задача", "Что нужно проверить", "Практический риск", "Первая проба", "Признак успеха"];
  return <div className="roles-grid" data-testid="classic-career-roles">
    {value.roles.map((role, index) => {
      const detail = value.roleDetails[index];
      return <article className="role-card" key={role.roleId}>
        <h3>{role.title}</h3>
        <dl className={styles.fields}>
          {[role.why, detail.typicalTask, detail.gap, detail.tradeoff, role.firstCheck, detail.checkOutcome].map((item, index) =>
            item && <div key={labels[index]}><dt>{labels[index]}</dt><dd>{item}</dd></div>)}
        </dl>
      </article>;
    })}
  </div>;
}

export function ClassicCareerRisks({ value, locale }: Props) {
  const en = locale === "en";
  return <ul className={styles.risks} data-testid="classic-career-risks">
    {value.risks.map(risk => <li className="role-card" key={risk.risk}>
      <h3>{risk.risk}</h3>
      <dl className={styles.fields}>
        <div><dt>{en ? "Why it matters" : "Почему это важно"}</dt><dd>{risk.consequence}</dd></div>
        <div><dt>{en ? "What to do" : "Что сделать"}</dt><dd>{risk.response}</dd></div>
      </dl>
    </li>)}
  </ul>;
}

const ranges = ["1–7", "8–14", "15–21", "22–30"];

export function ClassicCareerPlan({ value, locale }: Props) {
  const en = locale === "en";
  const labels = en ? ["Week", "Actions", "Why now", "Outcome"] : ["Неделя", "Действия", "Зачем", "Результат"];
  const role = value.roles.find(role => role.roleId === value.plan.roleId);
  return <div data-testid="classic-career-plan">
    <div className="highlight-box">
      {role && <p><strong>{en ? "Focus:" : "Фокус:"}</strong> {role.title}</p>}
      <p><strong>{en ? "By day 30:" : "К 30-му дню:"}</strong> {value.plan.deliverable}</p>
    </div>
    <table className={styles.plan} aria-labelledby="classic-career-plan-title">
      <thead><tr>{labels.map(label => <th key={label} scope="col">{label}</th>)}</tr></thead>
      <tbody>{value.weeks.map((week, index) => <tr key={ranges[index]}>
        <th scope="row">{labels[0]} {index + 1}<span>{en ? "Days" : "Дни"} {ranges[index]}</span></th>
        <td data-label={labels[1]}><ul>{week.actions.map(action => <li key={action.task}>{action.task} <strong>{action.minutes} {en ? "min" : "мин"}</strong></li>)}</ul></td>
        <td data-label={labels[2]}>{week.reason}</td>
        <td data-label={labels[3]}>{week.outcome}</td>
      </tr>)}</tbody>
    </table>
  </div>;
}
