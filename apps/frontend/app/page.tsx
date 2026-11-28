"use client";
import { StarterBundleOffer } from "@/components/StarterBundleOffer";
import { uiText, getFormatLocale, useUiLocale } from "@/lib/locale";


import { useEffect, useState } from "react";
import Link from "next/link";
import {
  Activity,
  ArrowRight,
  BriefcaseBusiness,
  Check,
  ChevronDown,
  Compass,
  FileText,
  Handshake,
  Globe2,
  Megaphone,
  LifeBuoy,
  Mail,
  Menu,
  ScanFace,
  ShieldCheck,
  Sparkles,
  UserCircle,
  UsersRound,
  X
} from "lucide-react";
import { api } from "@/lib/api";
import { SUPPORT_EMAIL } from "@/lib/legal";
import { useSiteText } from "@/lib/useSiteText";
import { LanguageSwitcher } from "@/components/LanguageSwitcher";
import { OrkenGuide } from "@/components/OrkenGuide";
import { LandingFaq } from "@/components/landing/LandingFaq";
import { LandingFooter } from "@/components/landing/LandingFooter";

function cabinetLinks() { return [
  { href: "/account", label: uiText("Кабинет пользователя"), Icon: UserCircle },
  { href: "/habits", label: uiText("Навигатор"), Icon: Compass },
  { href: "/coach", label: uiText("Кабинет коуча"), Icon: UsersRound },
  { href: "/partners", label: uiText("Кабинет партнёра"), Icon: Handshake }
] as const; }

export default function LandingPage() {
  useUiLocale();
  const text = useSiteText();
  const landing = text.landing.v2;
  const [reportPriceLabel, setReportPriceLabel] = useState("...");
  const [habitPriceLabel, setHabitPriceLabel] = useState("$8");
  const [habitTrialDays, setHabitTrialDays] = useState(14);

  useEffect(() => {
    let cancelled = false;

    api.getPaymentConfig()
      .then((config) => {
        if (!cancelled) setReportPriceLabel(config.priceLabel);
      })
      .catch(() => {
        if (!cancelled) setReportPriceLabel("...");
      });

    api.habitConfig()
      .then((config) => {
        if (!cancelled) {
          setHabitPriceLabel(config.priceLabel);
          setHabitTrialDays(config.trialDays);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setHabitPriceLabel("$8");
          setHabitTrialDays(14);
        }
      });

    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <div id="app" className="landing-shell landing-v2-shell">
      <LandingNav />
      <main className="screen landing-v2-screen">
        <section id="about" className="landing-v2-hero">
          <div className="landing-v2-hero-art" aria-label={uiText("Визуализация анализа лица")}>
            <img src="/assets/ai-face-hero.jpg" alt={uiText("Цифровая модель лица в неоновом интерфейсе ORKEN")} />
            <span className="landing-v2-scan-line" aria-hidden="true" />
          </div>
          <div className="landing-v2-container landing-v2-hero-grid">
            <div className="landing-v2-hero-copy">
              <p className="landing-v2-eyebrow">{landing.kicker}</p>
              <h1>
                {landing.titlePrefix}
                <span>{landing.titleAccent}</span>
              </h1>
              <p className="landing-v2-lead">{landing.heroCopy}</p>
              <div className="landing-v2-pains" aria-label={landing.problemListLabel}>
                {landing.problemItems.map((item) => (
                  <p key={item}>
                    <Sparkles size={17} strokeWidth={2.2} aria-hidden="true" />
                    <strong>{item}</strong>
                  </p>
                ))}
              </div>
              <div className="landing-v2-hero-actions">
                {landing.heroTools.map((tool, index) => (
                  <div className="landing-v2-action-row" key={tool.cta}>
                    <span>{tool.prefix} <strong>{tool.accent}</strong></span>
                    <Link
                      className="landing-v2-button"
                      data-testid={index === 0 ? "landing-start-primary" : undefined}
                      href={index === 0 ? "/flow/start" : "/habits"}
                    >
                      {tool.cta}
                      <ArrowRight size={17} aria-hidden="true" />
                    </Link>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </section>

        <section id="diagnostic" className="landing-v2-section">
          <div className="landing-v2-container">
            <div className="landing-v2-section-head">
              <p className="landing-v2-eyebrow"><Activity size={15} aria-hidden="true" /> {landing.productsTitle}</p>
              <h2>{landing.productsSubtitle}</h2>
              <p>{uiText("Начните с понимания текущего вектора или поддерживайте изменения ежедневно.")}</p>
            </div>
            <div className="landing-v2-product-grid">
              <ProductCard
                ctaHref="/flow/start"
                description={landing.diagnosisProduct.copy}
                Icon={ScanFace}
                items={landing.diagnosisProduct.items}
                price={landing.diagnosisProduct.price}
                priceNote={formatTemplate(landing.diagnosisProduct.fullReport, { price: reportPriceLabel })}
                title={landing.diagnosisProduct.title}
                cta={landing.diagnosisProduct.cta}
                tone="cyan"
              />
              <ProductCard
                ctaHref="/habits"
                description={landing.habitsProduct.copy}
                Icon={Compass}
                items={landing.habitsProduct.items}
                price={formatTemplate(landing.habitsProduct.price, { price: habitPriceLabel })}
                priceNote={habitTrialDays > 0 ? formatTemplate(landing.habitsProduct.trial, { days: habitTrialDays }) : ""}
                title={landing.habitsProduct.title}
                cta={landing.habitsProduct.cta}
                tone="violet"
                id="navigator"
              />
            </div>
          </div>
        </section>

        <div className="landing-v2-container"><StarterBundleOffer /></div>
        <section id="privacy-security" className="landing-v2-security">
          <span id="security" className="landing-security-anchor" aria-hidden="true" />
          <div className="landing-v2-container landing-v2-security-inner">
            <div className="landing-v2-security-copy">
              <p className="landing-v2-eyebrow"><ShieldCheck size={16} aria-hidden="true" /> {landing.security.eyebrow}</p>
              <h2>{landing.security.title}</h2>
              <p>{landing.security.copy}</p>
              <Link href="/privacy">
                {landing.security.link}
                <ArrowRight size={16} aria-hidden="true" />
              </Link>
            </div>
            <div className="landing-v2-security-grid">
              {landing.security.items.map((item) => (
                <div className="landing-v2-security-item" key={item}>
                  <span aria-hidden="true"><Check size={17} strokeWidth={2.5} /></span>
                  <strong>{item}</strong>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section id="coaches" className="landing-v2-band landing-v2-band-violet">
          <div className="landing-v2-container landing-v2-band-inner">
            <p className="landing-v2-eyebrow"><UsersRound size={15} aria-hidden="true" /> {landing.coaches.eyebrow}</p>
            <h2>{landing.coaches.title}</h2>
            <p className="landing-v2-band-copy">{landing.coaches.copy}</p>
            <div className="landing-v2-feature-grid">
              {landing.coaches.features.map((feature, index) => (
                <div key={feature}>
                  {index === 0 ? <UsersRound size={20} aria-hidden="true" /> : index === 1 ? <Activity size={20} aria-hidden="true" /> : <FileText size={20} aria-hidden="true" />}
                  <strong>{feature}</strong>
                </div>
              ))}
            </div>
            <Link className="landing-v2-button landing-v2-button-inline" href="/coach">
              {landing.coaches.cta}
              <ArrowRight size={17} aria-hidden="true" />
            </Link>
          </div>
        </section>

        <section id="partners" className="landing-v2-band landing-v2-band-gold">
          <div className="landing-v2-container landing-v2-band-inner">
            <p className="landing-v2-eyebrow"><Handshake size={15} aria-hidden="true" /> {landing.partners.eyebrow}</p>
            <h2>{landing.partners.title}</h2>
            <p className="landing-v2-band-copy">{landing.partners.copy}</p>
            <div className="landing-v2-partner-grid">
              {landing.partners.programs.map((program, index) => (
                <article key={program.title}>
                  {index === 0 ? <Handshake size={22} aria-hidden="true" /> : index === 1 ? <Globe2 size={22} aria-hidden="true" /> : index === 2 ? <BriefcaseBusiness size={22} aria-hidden="true" /> : <Megaphone size={22} aria-hidden="true" />}
                  <h3>{program.title}</h3>
                  <p>{program.copy}</p>
                </article>
              ))}
            </div>
            <p className="landing-v2-partner-note">{landing.partners.dualRegistration}</p>
            <Link className="landing-v2-button landing-v2-button-inline" href="/partners">
              {landing.partners.cta}
              <ArrowRight size={17} aria-hidden="true" />
            </Link>
          </div>
        </section>

        {landing.faq.enabled && <LandingFaq
          eyebrow={landing.faq.eyebrow}
          title={landing.faq.title}
          items={landing.faq.items.map(item => ({ ...item, answer: formatTemplate(item.answer, {
            reportPrice: reportPriceLabel,
            habitPrice: habitPriceLabel,
            trial: habitTrialDays > 0 ? formatTemplate(landing.faq.trial, { days: habitTrialDays }) : landing.faq.noTrial
          }) }))}
        />}
        <LandingFooter text={landing.footer} />
      </main>
      <OrkenGuide context="landing" scope="public" actions={[{ label: text.guide.diagnose, href: "/flow/start" }]} />
    </div>
  );
}

function LandingNav() {
  useUiLocale();
  const { landing: landingText } = useSiteText();
  const landing = landingText.v2;
  const supportEmail = landing.footer.supportEmail || SUPPORT_EMAIL;
  const [mobileOpen, setMobileOpen] = useState(false);
  const closeMobile = () => setMobileOpen(false);

  const sectionLinks = [
    ["#about", landing.menu.about],
    ["#diagnostic", landing.menu.diagnostics],
    ["#navigator", landing.menu.navigator],
    ["#coaches", landing.menu.coaches],
    ["#partners", landing.menu.partners]
  ] as const;

  return (
    <header className="landing-v2-nav">
      <div className="landing-v2-container landing-v2-nav-inner">
        <Link className="landing-v2-brand" href="#about" onClick={closeMobile}>
          <img src="/assets/orken-penguin-transparent.png" alt={uiText("Пингвин ORKEN")} />
          <span>ORKEN.LIFE</span>
        </Link>
        <div id="landing-navigation" className={`landing-v2-nav-panel${mobileOpen ? " is-open" : ""}`} data-orken-guide-blocker={mobileOpen ? "" : undefined}>
          <nav className="landing-v2-section-links" aria-label={uiText("Разделы сайта")}>
            {sectionLinks.map(([href, label]) => <a href={href} key={href} onClick={closeMobile}>{label}</a>)}
          </nav>
          <div className="landing-v2-nav-actions">
            <details className="landing-v2-dropdown" name="landing-nav-menu">
              <summary><LifeBuoy size={16} aria-hidden="true" /> {landing.menu.feedback} <ChevronDown size={14} aria-hidden="true" /></summary>
              <div className="landing-v2-dropdown-menu" role="menu">
                <Link href="/offer" role="menuitem" onClick={closeMobile}><FileText size={16} aria-hidden="true" /> {uiText(" Публичная оферта")}</Link>
                <Link href="/privacy" role="menuitem" onClick={closeMobile}><ShieldCheck size={16} aria-hidden="true" /> {uiText(" Политика конфиденциальности")}</Link>
                <a href={`mailto:${supportEmail}`} role="menuitem" onClick={closeMobile}><Mail size={16} aria-hidden="true" /> {uiText(" Написать в поддержку")}</a>
              </div>
            </details>
            <details className="landing-v2-dropdown" name="landing-nav-menu">
              <summary><UserCircle size={16} aria-hidden="true" /> {landing.menu.cabinet} <ChevronDown size={14} aria-hidden="true" /></summary>
              <div className="landing-v2-dropdown-menu" role="menu">
                {cabinetLinks().map(({ href, label, Icon }) => (
                  <Link href={href} role="menuitem" key={href} onClick={closeMobile}><Icon size={16} aria-hidden="true" /> {label}</Link>
                ))}
              </div>
            </details>
          </div>
        </div>
        <LanguageSwitcher />
        <button
          className="landing-v2-menu-button"
          type="button"
          aria-label={mobileOpen ? uiText("Закрыть меню") : uiText("Открыть меню")}
          aria-expanded={mobileOpen}
          aria-controls="landing-navigation"
          onClick={() => setMobileOpen((value) => !value)}
        >
          {mobileOpen ? <X size={21} aria-hidden="true" /> : <Menu size={21} aria-hidden="true" />}
        </button>
      </div>
    </header>
  );
}

function ProductCard(props: {
  Icon: typeof ScanFace;
  cta: string;
  ctaHref: string;
  description: string;
  id?: string;
  items: readonly string[];
  price: string;
  priceNote: string;
  title: string;
  tone: "cyan" | "violet";
}) {
  useUiLocale();
  const { Icon, cta, ctaHref, description, id, items, price, priceNote, title, tone } = props;

  return (
    <article id={id} className={`landing-v2-product landing-v2-product-${tone}`}>
      <span className="landing-v2-product-icon"><Icon size={24} strokeWidth={1.9} aria-hidden="true" /></span>
      <h3>{title}</h3>
      <p>{description}</p>
      <div className="landing-v2-checks">
        {items.map((item) => <span key={item}><Check size={15} strokeWidth={2.5} aria-hidden="true" /> {item}</span>)}
      </div>
      <div className="landing-v2-price">
        <strong>{price}</strong>
        {priceNote && <small>{priceNote}</small>}
      </div>
      <Link className="landing-v2-button" href={ctaHref}>{cta}<ArrowRight size={17} aria-hidden="true" /></Link>
    </article>
  );
}

function formatTemplate(template: string, values: Record<string, string | number>) {
  return Object.entries(values).reduce((result, [key, value]) => result.replaceAll(`{${key}}`, String(value)), template);
}
