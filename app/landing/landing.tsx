import { env } from "cloudflare:workers";
import { commitConfigured } from "../../lib/server/polar";
// Public marketing page (Hebrew at "/", Arabic at "/ar"). Copy lives in content.ts.
import "./landing.css";
import "./home-theme.css";
import { ProductsCarousel } from "./products-carousel";
import { COPY, copyFor, hrefs, waLink, WHATSAPP_DISPLAY, type Lang } from "./content";
import type { Currency } from "../../lib/pricing";
import { DemoPanel, ExamplesPicker, Logo, PricingPlans, SiteNav, TiltStage } from "./landing-client";
import { SocialRow, Testimonials } from "./landing-parts";
import { LINKS_PATH } from "../../lib/perkly-social";
import { CafeLogo, Icon, QrArt } from "./visuals";
import { ExampleCard } from "./example-card";
import SiteAnalytics from "../../components/site-analytics";

const STEP_ICONS = ["palette", "qr", "stamp"];
const FIT_ICONS: Record<string, string> = { cafe: "coffee", barber: "scissors", pizza: "pizza" };
const JOURNEY_ICONS = ["qr", "smartphone", "stamp", "gift"];
const START_ICONS = ["message", "ticket", "palette", "qr"];

function Check() {
  return <Icon name="check" size={18} stroke={2.6} className="lp-check" />;
}

/** An amount in the visitor's currency, for the pictures (shekels in Israel, dollars abroad). */
function money(n: number, currency: Currency) {
  return currency === "ILS" ? `${n.toLocaleString("en-US", { minimumFractionDigits: n % 1 ? 2 : 0 })} ₪` : `$${n}`;
}

function HeroScene({ lang, currency, price }: { lang: Lang; currency: Currency; price?: { value: string; per: string; lead: string } }) {
  const c = COPY[lang];
  const w = c.hero.wallet;
  const [cafe, barber] = c.examples.list;
  const ils = currency === "ILS";
  return (
    <div className="lp-hero-visual" role="img" aria-label={c.hero.sceneLabel}>
      <TiltStage className="lp-scene">
        <div className="lp-stage" aria-hidden="true">
          <div className="lp-glow" />
          <div className="lp-float lp-back lp-back-1">
            <ExampleCard k="barber" lang={lang} name={barber.name} rewardLine={c.examples.rewardLine(barber.target, barber.reward)} target={barber.target} filled={barber.filled} size="sm" showName={false} />
          </div>
          {/* The phone's wallet: other passes stacked at the top, RAZI's balance card open in front. */}
          <div className="lp-phone">
            <div className="lp-phone-screen lp-wallet">
              <div className="lp-wl-head"><b>{w.title}</b><span>+</span></div>
              <div className="lp-wl-stack">
                <div className="lp-wl-strip lp-wl-strip-cafe"><b>{cafe.name}</b><span className="lp-num">{w.stamps}</span></div>
                <div className="lp-wl-strip lp-wl-strip-gift"><b>{w.gift}</b><span className="lp-num" dir="ltr">{money(ils ? 200 : 50, currency)}</span></div>
                <div className="lp-wl-pass">
                  <div className="lp-wl-row">
                    <span className="lp-wl-brand"><i>R</i><b dir="ltr">RAZI</b></span>
                    <span className="lp-wl-field lp-wl-end"><small>{w.member}</small><b>{w.memberName}</b></span>
                  </div>
                  <div className="lp-wl-primary"><small>{w.balance}</small><b className="lp-num" dir="ltr">{money(ils ? 248.5 : 64.5, currency)}</b></div>
                  <div className="lp-wl-row lp-wl-sub"><span>{w.back}</span></div>
                  <div className="lp-wl-code"><QrArt size={78} /><span>{w.scan}</span></div>
                </div>
              </div>
            </div>
          </div>
          {/* A gift card, as given to someone, in front of the phone. */}
          <div className="lp-front-gift">
            <div className="lp-giftcard">
              <span className="lp-gc-ribbon-v" /><span className="lp-gc-ribbon-h" />
              <span className="lp-gc-bow"><i /><i /></span>
              <div className="lp-gc-top"><b dir="ltr">RAZI</b><span dir="ltr">GIFT CARD</span></div>
              <div className="lp-gc-amount lp-num" dir="ltr">{money(ils ? 200 : 50, currency)}</div>
              <div className="lp-gc-foot"><span>{w.giftTo}</span><span>{w.giftFrom}</span></div>
            </div>
          </div>
          <div className="lp-floor-shadow" />
        </div>
      </TiltStage>
      {/* The price, on the picture too (decorative: the same price is written out in the text beside it). */}
      {price && (
        <span className="lp-price-sticker" aria-hidden="true">
          <small>{price.lead}</small>
          <b>{price.value}</b>
          <small>{price.per}</small>
        </span>
      )}
    </div>
  );
}

function KitScene({ lang }: { lang: Lang }) {
  const k = COPY[lang].pricing.kit;
  const name = COPY[lang].examples.list[0].name;
  return (
    <div className="lp-kit-scene" role="img" aria-label={k.sceneLabel}>
      <div className="lp-kit-room" aria-hidden="true">
        <div className="lp-kit-wall" />
        <div className="lp-kit-counter" />
        <div className="lp-kit-item lp-poster lp-poster-a">
          <span className="lp-poster-brand"><CafeLogo size={26} />{name}</span>
          <strong>{k.poster1}</strong>
          <span className="lp-poster-qr"><QrArt size={58} /></span>
          <span className="lp-poster-cta">{k.scan}</span>
        </div>
        <div className="lp-kit-item lp-poster lp-poster-b">
          <CafeLogo size={30} />
          <strong>{k.poster2}</strong>
          <span className="lp-poster-dots"><i /><i /><i /><i className="off" /><i className="off" /></span>
          <QrArt size={50} />
        </div>
        <div className="lp-kit-item lp-stand">
          <div className="lp-stand-face">
            <CafeLogo size={24} />
            <span>{k.stand}</span>
            <QrArt size={52} />
          </div>
          <div className="lp-stand-base" />
        </div>
      </div>
    </div>
  );
}

function DashboardMock({ lang }: { lang: Lang }) {
  const m = COPY[lang].manage;
  const name = COPY[lang].examples.list[0].name;
  return (
    <div className="lp-dash" role="img" aria-label={`${m.demoLabel}: ${m.stats.map((s) => `${s.label} ${s.value}`).join(", ")}`}>
      <div aria-hidden="true">
        <div className="lp-dash-top">
          <span className="lp-dash-name"><CafeLogo size={28} />{name}</span>
          <span className="lp-chip lp-chip-yellow">{m.demoLabel}</span>
        </div>
        <div className="lp-dash-range">
          {m.range.map((r, i) => (
            <span key={r} className={i === 1 ? "is-on" : ""}>{r}</span>
          ))}
        </div>
        <div className="lp-dash-stats">
          {m.stats.map((s) => (
            <div key={s.label}>
              <span>{s.label}</span>
              <strong>{s.value}</strong>
            </div>
          ))}
        </div>
        <div className="lp-dash-alert"><Icon name="alert" size={18} />{m.alert}</div>
        <div className="lp-dash-cols">
          <div>
            <span className="lp-dash-sub">{m.staffTitle}</span>
            {m.staff.map((s) => (
              <div key={s.name} className="lp-dash-row"><span className="lp-avatar">{s.name.slice(0, 1)}</span><span><strong>{s.name}</strong> · {s.detail}</span></div>
            ))}
          </div>
          <div>
            <span className="lp-dash-sub">{m.recentTitle}</span>
            {m.recent.map((r) => (
              <div key={r.text} className="lp-dash-row lp-dash-row-split"><span>{r.text}</span><span className="lp-muted">{r.time}</span></div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

/** `currency`: the visitor's market (shekels in Israel, dollars abroad). */
export default function Landing({ lang, currency = "ILS" }: { lang: Lang; currency?: Currency }) {
  const c = copyFor(lang, currency);
  const h = hrefs(lang);
  // The one-year commitment (99 a month in Israel) is the price shown large, where it is sold.
  const commit = commitConfigured(env, currency);
  return (
    <div className="lp lp-home" lang={lang} dir={c.dir}>
      <SiteAnalytics />
      <a href="#main" className="lp-skip">{c.nav.skip}</a>
      <SiteNav lang={lang} />

      <main id="main" className="lp-main">
        {/* Hero */}
        <section className="lp-hero" aria-labelledby="hero-title">
          <div className="lp-wrap lp-hero-grid">
            <div className="lp-hero-text">
              <span className="lp-chip">{c.hero.badge}</span>
              <h1 id="hero-title" className="lp-h1">
                {c.hero.title.endsWith(c.hero.titleAccent)
                  ? <>{c.hero.title.slice(0, -c.hero.titleAccent.length)}<span className="lp-h1-accent">{c.hero.titleAccent}</span></>
                  : c.hero.title}
              </h1>
              <p className="lp-lead">{c.hero.text}</p>
              <div className="lp-hero-ctas">
                <a href={h.signup} className="lp-btn lp-btn-primary lp-btn-lg">{c.hero.cta}<Icon name={c.dir === "rtl" ? "arrowLeft" : "arrowRight"} size={20} stroke={2.4} /></a>
                <a href="#how" className="lp-btn lp-btn-ghost lp-btn-lg">{c.hero.demo}</a>
              </div>
              {commit ? (
                <div className="lp-hero-bigprice">
                  <p className="lp-bigprice-row"><strong className="lp-num">{c.hero.bigPrice}</strong><span><b>{c.hero.bigPer}</b>{c.hero.bigNote}</span></p>
                  <p className="lp-hero-price"><span>{c.hero.orMonthly}</span><span aria-hidden="true">·</span><span>{c.hero.priceNote}</span></p>
                </div>
              ) : (
                <p className="lp-hero-price"><strong>{c.hero.price}</strong><span aria-hidden="true">·</span><span>{c.hero.priceNote}</span></p>
              )}
              <ul className="lp-hero-points">
                {c.hero.points.map((p) => (
                  <li key={p}><Check />{p}</li>
                ))}
              </ul>
            </div>
            <HeroScene lang={lang} currency={currency} price={commit ? { value: c.hero.bigPrice, per: c.hero.stickerPer, lead: c.hero.sticker } : undefined} />
          </div>
        </section>

        {/* How to start: the four steps of sign-up, one row on wide screens and one column on a phone */}
        <section id="start" className="lp-section lp-section-tight" aria-labelledby="start-title">
          <div className="lp-wrap">
            <span className="lp-eyebrow">{c.start.eyebrow}</span>
            <h2 id="start-title" className="lp-h2">{c.start.title}</h2>
            <ol className="lp-journey lp-startsteps">
              {c.start.steps.map((j, i) => (
                <li key={j.title}>
                  <span className="lp-journey-num" aria-hidden="true">{i + 1}</span>
                  <span className="lp-step-icon" aria-hidden="true"><Icon name={START_ICONS[i]} size={22} /></span>
                  <strong>{j.title}</strong>
                  <span>{j.text}</span>
                </li>
              ))}
            </ol>
            <div className="lp-start-cta">
              <a href={h.signup} className="lp-btn lp-btn-primary lp-btn-lg">{c.start.cta}<Icon name={c.dir === "rtl" ? "arrowLeft" : "arrowRight"} size={20} stroke={2.4} /></a>
              <a href={waLink(c.trust.waText)} className="lp-start-help" target="_blank" rel="noopener noreferrer"><Icon name="message" size={18} />{c.start.help}</a>
            </div>
          </div>
        </section>

        {/* Every kind of card, drawn like Apple Wallet passes, in a sideways carousel */}
        <section id="products" className="lp-section" aria-labelledby="products-title">
          <div className="lp-wrap">
            <span className="lp-eyebrow">{c.products.eyebrow}</span>
            <h2 id="products-title" className="lp-h2">{c.products.title}</h2>
            <p className="lp-body lp-products-intro">{c.products.text}</p>
            <ProductsCarousel items={c.products.items} rtl={lang !== "en"}
              labels={{ forLabel: c.products.forLabel, memberLabel: c.products.memberLabel, member: c.products.member, prev: c.products.prev, next: c.products.next, scrollHint: c.products.scrollHint }} />
          </div>
        </section>

        {/* How it works + live demo */}
        <section id="how" className="lp-section lp-tint" aria-labelledby="how-title">
          <div className="lp-wrap">
            <span className="lp-eyebrow">{c.how.eyebrow}</span>
            <h2 id="how-title" className="lp-h2">{c.how.title}</h2>
            <div className="lp-how-grid">
              <div className="lp-how-steps">
                <ol className="lp-steps">
                  {c.how.steps.map((s, i) => (
                    <li key={s.title}>
                      <span className="lp-step-icon" aria-hidden="true"><Icon name={STEP_ICONS[i]} size={22} /></span>
                      <span className="lp-step-text">
                        <strong><span className="lp-step-num">{i + 1}.</span> {s.title}</strong>
                        <span>{s.text}</span>
                      </span>
                    </li>
                  ))}
                </ol>
                <div className="lp-rule">
                  <strong>{c.how.ruleTitle}</strong>
                  <p>{c.how.rule}</p>
                </div>
              </div>
              <DemoPanel lang={lang} />
            </div>
          </div>
        </section>

        {/* Examples */}
        <section id="examples" className="lp-section" aria-labelledby="examples-title">
          <div className="lp-wrap lp-split">
            <div className="lp-split-text">
              <span className="lp-eyebrow">{c.examples.eyebrow}</span>
              <h2 id="examples-title" className="lp-h2">{c.examples.title}</h2>
              <p className="lp-body">{c.examples.text}</p>
              <p className="lp-small lp-muted">{c.examples.note}</p>
            </div>
            <ExamplesPicker lang={lang} />
          </div>
          <div className="lp-wrap">
            <h3 className="lp-h3 lp-fit-title">{c.fit.title}</h3>
            <ul className="lp-fit">
              {c.fit.items.map((f) => (
                <li key={f.key}>
                  <span className="lp-step-icon" aria-hidden="true"><Icon name={FIT_ICONS[f.key]} size={22} /></span>
                  <strong>{f.title}</strong>
                  <span>{f.text}</span>
                </li>
              ))}
            </ul>
          </div>
        </section>

        {/* The customer's side */}
        <section className="lp-section lp-surface" aria-labelledby="journey-title">
          <div className="lp-wrap">
            <span className="lp-eyebrow">{c.journey.eyebrow}</span>
            <h2 id="journey-title" className="lp-h2">{c.journey.title}</h2>
            <ol className="lp-journey">
              {c.journey.steps.map((j, i) => (
                <li key={j.title}>
                  <span className="lp-journey-num" aria-hidden="true">{i + 1}</span>
                  <span className="lp-step-icon" aria-hidden="true"><Icon name={JOURNEY_ICONS[i]} size={22} /></span>
                  <strong>{j.title}</strong>
                  <span>{j.text}</span>
                </li>
              ))}
            </ol>
          </div>
        </section>

        {/* Owner dashboard */}
        <section className="lp-section lp-dark" aria-labelledby="manage-title">
          <div className="lp-wrap lp-split lp-split-wide">
            <div className="lp-split-text">
              <span className="lp-eyebrow lp-eyebrow-yellow">{c.manage.eyebrow}</span>
              <h2 id="manage-title" className="lp-h2">{c.manage.title}</h2>
              <p className="lp-body">{c.manage.text}</p>
              <ul className="lp-list">
                {c.manage.points.map((p) => (
                  <li key={p}><Check />{p}</li>
                ))}
              </ul>
              <h3 className="lp-h3"><Icon name="shield" size={20} />{c.manage.controlsTitle}</h3>
              <ul className="lp-list">
                {c.manage.controls.map((p) => (
                  <li key={p}><Check />{p}</li>
                ))}
              </ul>
            </div>
            <DashboardMock lang={lang} />
          </div>
        </section>

        <Testimonials lang={lang} />

        {/* Trust: honest pilot status and a personal call */}
        <section className="lp-section lp-section-tight" aria-labelledby="trust-title">
          <div className="lp-wrap">
            <div className="lp-trust">
              <div>
                <h2 id="trust-title" className="lp-h3 lp-trust-title">{c.trust.title}</h2>
                <p className="lp-body">{c.trust.text}</p>
              </div>
              <a href={waLink(c.trust.waText)} className="lp-btn lp-btn-dark" target="_blank" rel="noopener noreferrer">
                <Icon name="message" size={18} />{c.trust.cta}
              </a>
            </div>
          </div>
        </section>

        {/* Pricing */}
        <section id="pricing" className="lp-section lp-tint" aria-labelledby="pricing-title">
          <div className="lp-wrap">
            <span className="lp-eyebrow">{c.pricing.eyebrow}</span>
            <h2 id="pricing-title" className="lp-h2">{c.pricing.title}</h2>
            <PricingPlans lang={lang} currency={currency} commit={commit}>
              <article className="lp-price-card lp-price-kit" aria-labelledby="plan-kit">
                <KitScene lang={lang} />
                <div className="lp-kit-body">
                  <span className="lp-chip lp-chip-yellow lp-kit-tag">{c.pricing.kit.tag}</span>
                  <h3 id="plan-kit" className="lp-price-name">{c.pricing.kit.name}</h3>
                  <p className="lp-was-line"><span className="sr-only">{c.pricing.kit.wasLabel} </span><s>{c.pricing.kit.was}</s></p>
                  <p className="lp-price"><strong>{c.pricing.kit.price}</strong><span>{c.pricing.kit.per}</span></p>
                  <ul className="lp-list">
                    {c.pricing.kit.items.map((f) => (
                      <li key={f}><Check />{f}</li>
                    ))}
                  </ul>
                  <p className="lp-price-note">{c.pricing.kit.noSub}</p>
                  <a href={waLink(c.pricing.kit.waText)} className="lp-btn lp-btn-dark lp-btn-wide" target="_blank" rel="noopener noreferrer">
                    <Icon name="message" size={18} />{c.pricing.kit.cta}
                  </a>
                </div>
              </article>
            </PricingPlans>
          </div>
        </section>

        {/* FAQ */}
        <section id="faq" className="lp-section" aria-labelledby="faq-title">
          <div className="lp-wrap lp-faq-wrap">
            <span className="lp-eyebrow">{c.faq.eyebrow}</span>
            <h2 id="faq-title" className="lp-h2">{c.faq.title}</h2>
            <div className="lp-faq">
              {c.faq.items.map((f) => (
                <details key={f.q}>
                  <summary>{f.q}<Icon name="plus" size={18} className="lp-faq-icon" /></summary>
                  <p>{f.a}</p>
                </details>
              ))}
            </div>
          </div>
        </section>

        {/* Final call to action */}
        <section className="lp-section lp-section-tight" aria-labelledby="final-title">
          <div className="lp-wrap">
            <div className="lp-final">
              <h2 id="final-title" className="lp-h2">{c.final.title}</h2>
              <p className="lp-lead">{c.final.text}</p>
              <div className="lp-final-ctas">
                <a href={h.signup} className="lp-btn lp-btn-light lp-btn-lg">{c.final.cta}</a>
                <a href={waLink(c.trust.waText)} className="lp-final-support" target="_blank" rel="noopener noreferrer">
                  <Icon name="message" size={18} />{c.final.support} <bdi className="lp-num">{WHATSAPP_DISPLAY}</bdi>
                </a>
              </div>
            </div>
          </div>
        </section>
      </main>

      <footer className="lp-footer">
        <div className="lp-wrap lp-footer-grid">
          <div className="lp-footer-brand">
            <Logo label="Perkly" />
            <span>{c.footer.tagline}</span>
            <a href={waLink(c.trust.waText)} target="_blank" rel="noopener noreferrer">{c.footer.support}&nbsp;<bdi className="lp-num">{WHATSAPP_DISPLAY}</bdi></a>
            <SocialRow lang={lang} />
          </div>
          <nav aria-label={c.footer.nav} className="lp-footer-links">
            <a href={h.terms}>{c.footer.terms}</a>
            <a href={h.privacy}>{c.footer.privacy}</a>
            <a href={h.accessibility}>{c.footer.accessibility}</a>
            <a href={h.login}>{c.footer.login}</a>
            <a href={h.contact}>{c.footer.contact}</a>
            <a href={LINKS_PATH[lang]}>{c.footer.links}</a>
          </nav>
          <span className="lp-footer-rights">{c.footer.rights}</span>
        </div>
      </footer>
    </div>
  );
}
