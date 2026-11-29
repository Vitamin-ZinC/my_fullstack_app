export const bundleOfferQuery = "?offer=bundle";

export function withSelectedBundle(path: string) {
  if (typeof window === "undefined") return path;
  return new URLSearchParams(window.location.search).get("offer") === "bundle" ? path + bundleOfferQuery : path;
}

export function bundleBenefits(months: number, repeats: number, en: boolean) {
  const monthWord = new Intl.PluralRules(en ? "en" : "ru").select(months);
  const navigator = en
    ? `${months} ${monthWord === "one" ? "month" : "months"} of Navigator access`
    : `Навигатор на ${months} ${monthWord === "one" ? "месяц" : monthWord === "few" ? "месяца" : "месяцев"}`;
  const benefits = [en ? "Full diagnostic report" : "Полный отчёт по диагностике", navigator];
  if (repeats > 0) {
    const repeatWord = new Intl.PluralRules("ru").select(repeats);
    benefits.push(en
      ? (repeats === 1 ? "A free repeat diagnostic" : `${repeats} free repeat diagnostics`)
      : (repeats === 1 ? "Повторная диагностика в подарок" : `${repeats} ${repeatWord === "one" ? "повторная диагностика" : repeatWord === "few" ? "повторные диагностики" : "повторных диагностик"} в подарок`));
  }
  return benefits;
}
