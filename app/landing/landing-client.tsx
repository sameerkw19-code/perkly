"use client";
/* eslint-disable @next/next/no-html-link-for-pages -- plain links on purpose: client-side navigation breaks on this server */
import { useCallback, useEffect, useId, useRef, useState } from "react";
import { COPY, hrefs, type Lang, copyFor, kitOffered } from "./content";
import { LAUNCH, YEARLY_SOLD } from "../../lib/pricing";
import type { Currency } from "../../lib/pricing";
import { useRegion } from "../../components/region-context";
import { Icon } from "./visuals";
import { ExampleCard } from "./example-card";

/** Remember the language for the app pages (login, sign-up), which read this key. */
function rememberLang(lang: Lang) {
  try {
    localStorage.setItem("perkly-language", lang);
  } catch {}
}

/** Hebrew, Arabic, English: links to this page in each language (`path`: the page, e.g. "/start"). */
export function PageLangs({ lang, path, label }: { lang: Lang; path: string; label: string }) {
  if (useRegion().intl) return null;
  const href = (l: Lang) => (l === "he" ? path : `${path}?lang=${l}`);
  return (
    <span className="lp-langs page-langs" role="group" aria-label={label}>
      {(["he", "ar", "en"] as const).map((l) => (
        <a key={l} href={href(l)} lang={l} hrefLang={l} aria-current={lang === l ? "true" : undefined} onClick={() => rememberLang(l)}>
          {l === "he" ? "עברית" : l === "ar" ? "العربية" : "English"}
        </a>
      ))}
    </span>
  );
}

export function Logo({ label }: { label: string }) {
  return (
    <span className="lp-logo" role="img" aria-label={label}>
      <span className="lp-logo-mark" aria-hidden="true"><Icon name="gift" size={21} stroke={2.2} /></span>
      <span className="lp-logo-word" aria-hidden="true">Perkly</span>
    </span>
  );
}

export function SiteNav({ lang }: { lang: Lang }) {
  const c = COPY[lang].nav;
  const h = hrefs(lang);
  const [open, setOpen] = useState(false);
  const menuId = useId();
  const buttonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
        buttonRef.current?.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  const links = [
    { href: "#products", label: c.products },
    { href: "#how", label: c.how },
    { href: "#examples", label: c.examples },
    { href: "#pricing", label: c.pricing },
    { href: "#faq", label: c.faq },
  ];
  // Abroad the site is English only, so there is no language to switch to.
  const intl = useRegion().intl;
  const langLinks = intl ? null : (
    <span className="lp-langs" role="group" aria-label={c.lang}>
      <a href="/" lang="he" hrefLang="he" aria-current={lang === "he" ? "true" : undefined} onClick={() => rememberLang("he")}>עברית</a>
      <a href="/ar" lang="ar" hrefLang="ar" aria-current={lang === "ar" ? "true" : undefined} onClick={() => rememberLang("ar")}>العربية</a>
      <a href="/en" lang="en" hrefLang="en" aria-current={lang === "en" ? "true" : undefined} onClick={() => rememberLang("en")}>English</a>
    </span>
  );

  return (
    <header className="lp-header">
      <div className="lp-wrap lp-header-row">
        <a href={h.home} className="lp-home-link"><Logo label={c.home} /></a>
        <nav aria-label="Perkly" className="lp-nav-desktop">
          {links.map((l) => (
            <a key={l.href} href={l.href}>{l.label}</a>
          ))}
        </nav>
        <div className="lp-header-actions">
          <span className="lp-only-desktop">{langLinks}</span>
          <a href={h.login} className="lp-login lp-only-desktop">{c.login}</a>
          <a href={h.signup} className="lp-btn lp-btn-dark lp-btn-sm">{c.cta}</a>
          <button
            ref={buttonRef}
            type="button"
            className="lp-menu-btn"
            aria-expanded={open}
            aria-controls={menuId}
            aria-label={open ? c.close : c.menu}
            onClick={() => setOpen((v) => !v)}
          >
            <Icon name={open ? "x" : "menu"} size={22} />
          </button>
        </div>
      </div>
      <div id={menuId} className="lp-mobile-menu" hidden={!open}>
        <nav aria-label="Perkly" className="lp-wrap">
          {links.map((l) => (
            <a key={l.href} href={l.href} onClick={() => setOpen(false)}>{l.label}</a>
          ))}
          <a href={h.login} onClick={() => setOpen(false)}>{c.login}</a>
          {langLinks}
        </nav>
      </div>
    </header>
  );
}

/** Gentle tilt toward the mouse on desktop. Off on touch screens and with reduced motion. */
export function TiltStage({ children, className }: { children: React.ReactNode; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const fine = window.matchMedia("(pointer: fine) and (min-width: 960px)");
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
    let frame = 0;
    let target = { x: 0, y: 0 };
    const apply = () => {
      frame = 0;
      el.style.setProperty("--tilt-x", `${target.y * -5}deg`);
      el.style.setProperty("--tilt-y", `${target.x * 7}deg`);
    };
    const onMove = (e: PointerEvent) => {
      if (!fine.matches || reduced.matches) return;
      const r = el.getBoundingClientRect();
      if (e.clientY < r.top - 200 || e.clientY > r.bottom + 200) return;
      target = {
        x: Math.max(-1, Math.min(1, (e.clientX - (r.left + r.width / 2)) / (r.width / 2 + 200))),
        y: Math.max(-1, Math.min(1, (e.clientY - (r.top + r.height / 2)) / (r.height / 2 + 200))),
      };
      if (!frame) frame = requestAnimationFrame(apply);
    };
    const onLeave = () => {
      target = { x: 0, y: 0 };
      if (!frame) frame = requestAnimationFrame(apply);
    };
    window.addEventListener("pointermove", onMove, { passive: true });
    document.addEventListener("pointerleave", onLeave);
    return () => {
      window.removeEventListener("pointermove", onMove);
      document.removeEventListener("pointerleave", onLeave);
      if (frame) cancelAnimationFrame(frame);
    };
  }, []);
  return (
    <div ref={ref} className={className}>
      {children}
    </div>
  );
}

const START = 7;
const TARGET = 10;

function StampDemo({ lang }: { lang: Lang }) {
  const c = COPY[lang];
  const d = c.demo;
  const ex = c.examples.list[0];
  const [count, setCount] = useState(START);
  const [press, setPress] = useState(0);
  const [toast, setToast] = useState(false);
  const [live, setLive] = useState("");
  const full = count >= TARGET;
  const toastTimer = useRef<number | undefined>(undefined);

  useEffect(() => () => window.clearTimeout(toastTimer.current), []);

  function add() {
    if (full) return;
    const next = count + 1;
    setCount(next);
    setPress((p) => p + 1);
    setToast(true);
    setLive(next >= TARGET ? d.liveReady : d.live(next, TARGET));
    window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(false), 1400);
  }
  function reset() {
    setCount(START);
    setToast(false);
    setLive(d.liveReset);
  }

  return (
    <div className="lp-demo">
      <div className="lp-demo-top">
        <span className="lp-chip lp-chip-yellow">{d.badge}</span>
      </div>
      <div className="lp-demo-card">
        <ExampleCard k="cafe" lang={lang} name={ex.name} rewardLine={c.examples.rewardLine(TARGET, ex.reward)} target={TARGET} filled={count} pressKey={press} />
        <span className={`lp-toast${toast ? " is-on" : ""}`} aria-hidden="true">
          <Icon name="check" size={16} stroke={3} /> {d.added}
        </span>
      </div>
      {full ? (
        <div className="lp-demo-ready">
          <strong>{d.readyTitle}</strong>
          <span>{d.readyText}</span>
          <button type="button" className="lp-btn lp-btn-dark" onClick={reset}>{d.reset}</button>
        </div>
      ) : (
        <div className="lp-demo-actions">
          <span className="lp-demo-intro">{d.intro}</span>
          <button type="button" className="lp-btn lp-btn-dark lp-btn-wide" onClick={add}>
            <Icon name="plus" size={18} stroke={3} className="lp-yellow-icon" /> {d.add}
          </button>
        </div>
      )}
      <p className="lp-sr-only" role="status" aria-live="polite">{live}</p>
    </div>
  );
}

function VideoDemo({ lang }: { lang: Lang }) {
  const v = COPY[lang].video;
  const [playing, setPlaying] = useState(false);
  const [failed, setFailed] = useState(false);
  return (
    <figure className="lp-video">
      <div className="lp-video-frame">
        {playing && !failed ? (
          <video
            src="/videos/perkly-promo.mp4"
            poster="/videos/perkly-promo-poster.jpg"
            width={540}
            height={960}
            controls
            autoPlay
            muted
            playsInline
            onError={() => setFailed(true)}
          />
        ) : (
          <button type="button" className="lp-video-poster" onClick={() => setPlaying(true)} aria-label={v.play} disabled={failed}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/videos/perkly-promo-poster.jpg" alt="" width={540} height={960} />
            {!failed ? <span className="lp-play" aria-hidden="true"><Icon name="play" size={28} stroke={0} style={{ fill: "currentColor" }} /></span> : null}
          </button>
        )}
      </div>
      <figcaption>{failed ? v.error : v.caption}</figcaption>
    </figure>
  );
}

/** "Try it" stamp demo and the 20-second video, as tabs. */
export function DemoPanel({ lang }: { lang: Lang }) {
  const t = COPY[lang].how.tabs;
  const [tab, setTab] = useState<"try" | "video">("try");
  const base = useId();
  const tabs = [
    { id: "try" as const, label: t.try },
    { id: "video" as const, label: t.video },
  ];
  const onKey = (e: React.KeyboardEvent) => {
    if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
    e.preventDefault();
    const next = tab === "try" ? "video" : "try";
    setTab(next);
    document.getElementById(`${base}-${next}-tab`)?.focus();
  };
  return (
    <div className="lp-demo-panel" id="demo">
      <div className="lp-tabs" role="tablist" aria-label={t.label} onKeyDown={onKey}>
        {tabs.map((x) => (
          <button
            key={x.id}
            id={`${base}-${x.id}-tab`}
            type="button"
            role="tab"
            aria-selected={tab === x.id}
            aria-controls={`${base}-${x.id}-panel`}
            tabIndex={tab === x.id ? 0 : -1}
            onClick={() => setTab(x.id)}
          >
            <Icon name={x.id === "try" ? "stamp" : "play"} size={16} /> {x.label}
          </button>
        ))}
      </div>
      <div id={`${base}-try-panel`} role="tabpanel" aria-labelledby={`${base}-try-tab`} hidden={tab !== "try"}>
        <StampDemo lang={lang} />
      </div>
      <div id={`${base}-video-panel`} role="tabpanel" aria-labelledby={`${base}-video-tab`} hidden={tab !== "video"}>
        {tab === "video" ? <VideoDemo lang={lang} /> : null}
      </div>
    </div>
  );
}

/** Pick a business type and see a large example card. Swipe on phones. */
export function ExamplesPicker({ lang }: { lang: Lang }) {
  const c = COPY[lang].examples;
  const rtl = COPY[lang].dir === "rtl";
  const list = c.list;
  const [i, setI] = useState(0);
  const start = useRef<number | null>(null);
  const go = useCallback((n: number) => setI((n + list.length) % list.length), [list.length]);
  const ex = list[i];

  return (
    <div className="lp-examples">
      <div className="lp-example-chips" role="group" aria-label={c.pick}>
        {list.map((x, n) => (
          <button key={x.key} type="button" aria-pressed={n === i} onClick={() => setI(n)}>
            <Icon name={x.key === "cafe" ? "coffee" : x.key === "barber" ? "scissors" : x.key === "pizza" ? "pizza" : x.key === "icecream" ? "icecream" : x.key === "studio" ? "star" : "cake"} size={17} />
            {x.kind}
          </button>
        ))}
      </div>
      <div
        className="lp-example-stage"
        onPointerDown={(e) => {
          if (e.pointerType !== "mouse") start.current = e.clientX;
        }}
        onPointerUp={(e) => {
          if (start.current === null) return;
          const dx = e.clientX - start.current;
          start.current = null;
          if (Math.abs(dx) < 40) return;
          // Swipe toward the reading direction's end to move forward.
          go((rtl ? dx > 0 : dx < 0) ? i + 1 : i - 1);
        }}
      >
        <div className="lp-example-card" key={ex.key}>
          <ExampleCard k={ex.key} lang={lang} name={ex.name} rewardLine={c.rewardLine(ex.target, ex.reward)} target={ex.target} filled={ex.filled} />
        </div>
      </div>
      <div className="lp-example-controls">
        <button type="button" className="lp-round-btn" onClick={() => go(i - 1)} aria-label={c.prev}><Icon name={rtl ? "chevronRight" : "chevronLeft"} size={20} /></button>
        <span className="lp-example-pos" aria-live="polite">{ex.kind} · {c.position(i + 1, list.length)}</span>
        <button type="button" className="lp-round-btn" onClick={() => go(i + 1)} aria-label={c.next}><Icon name={rtl ? "chevronLeft" : "chevronRight"} size={20} /></button>
      </div>
    </div>
  );
}

/** The launch code with a copy button. */
function LaunchOffer({ text }: { text: { tag: string; text: string; copy: string; copied: string } }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="lp-launch" role="note">
      <span className="lp-chip lp-chip-yellow">{text.tag}</span>
      <p>{text.text}</p>
      <button type="button" className="lp-launch-code" dir="ltr" onClick={async () => {
        try { await navigator.clipboard.writeText(LAUNCH.code); setCopied(true); setTimeout(() => setCopied(false), 2000); } catch {}
      }} aria-label={`${text.copy}: ${LAUNCH.code}`}>
        <strong>{LAUNCH.code}</strong><span>{copied ? text.copied : text.copy}</span>
      </button>
    </div>
  );
}

/**
 * Pricing cards with a monthly / yearly switch. The free plan and the subscription live here;
 * the counter kit card is rendered on the server and passed in as `children` (it reacts to the
 * switch through the `data-cycle` attribute on the wrapper).
 */
export function PricingPlans({ lang, currency = "ILS", commit: commitOn = false, children }: { lang: Lang; currency?: Currency; commit?: boolean; children?: React.ReactNode }) {
  const c = copyFor(lang, currency).pricing;
  const h = hrefs(lang);
  // The yearly plan isn't sold at the moment (YEARLY_SOLD); the counter kit card is for Israel. The one-year
  // commitment plan ({$c} a month) is offered where it is set up (Israel), and is the plan shown first there.
  const withYearly = YEARLY_SOLD && kitOffered(currency);
  const withCommit = commitOn && !withYearly;
  const [cycle, setCycle] = useState<"monthly" | "yearly" | "commit">(withCommit ? "commit" : "monthly");
  const yearly = withYearly && cycle === "yearly";
  const committed = withCommit && cycle === "commit";
  const join = (plan: string) => h.signup + (h.signup.includes("?") ? "&" : "?") + "plan=" + plan;
  return (
    <div className="lp-plans" data-cycle={yearly ? "yearly" : committed ? "commit" : "monthly"}>
      {/* Launch offer: Israel only (the code is in shekels), until the commitment plan gives the same price. */}
      {currency === "ILS" && !withCommit && <LaunchOffer text={c.launch} />}
      {withYearly && <div className="lp-cycle">
        <div className="lp-cycle-switch" role="group" aria-label={c.cycle.label}>
          {(["monthly", "yearly"] as const).map((k) => (
            <button key={k} type="button" aria-pressed={cycle === k} className={cycle === k ? "is-on" : ""} onClick={() => setCycle(k)}>
              {c.cycle[k]}
            </button>
          ))}
        </div>
        <span className="lp-cycle-save"><Icon name="gift" size={16} stroke={2.2} />{c.cycle.save}</span>
      </div>}
      {withCommit && <div className="lp-cycle">
        <div className="lp-cycle-switch" role="group" aria-label={c.cycle.label}>
          {(["commit", "monthly"] as const).map((k) => (
            <button key={k} type="button" aria-pressed={cycle === k} className={cycle === k ? "is-on" : ""} onClick={() => setCycle(k)}>
              {k === "commit" ? c.cycle.commit : c.cycle.noCommit}
            </button>
          ))}
        </div>
        <span className="lp-cycle-save"><Icon name="gift" size={16} stroke={2.2} />{c.cycle.commitSave}</span>
      </div>}
      <div className={kitOffered(currency) ? "lp-pricing lp-pricing-3" : "lp-pricing lp-pricing-3 lp-pricing-two"}>
        <article className="lp-price-card lp-plan" aria-labelledby="plan-free">
          <div className="lp-plan-head">
            <span className="lp-plan-icon lp-plan-icon-free" aria-hidden="true"><Icon name="stamp" size={20} stroke={2} /></span>
            <h3 id="plan-free" className="lp-price-name">{c.free.name}</h3>
          </div>
          <p className="lp-plan-desc">{c.free.desc}</p>
          <p className="lp-price"><strong>{c.free.price}</strong></p>
          <p className="lp-plan-sub">{c.free.sub}</p>
          <a href={h.signup} className="lp-btn lp-btn-ghost lp-btn-wide">{c.free.cta}</a>
          <ul className="lp-list lp-plan-list">
            {c.free.features.map((f) => <li key={f}><Icon name="check" size={18} stroke={2.6} />{f}</li>)}
          </ul>
        </article>
        <article className="lp-price-card lp-plan lp-plan-main" aria-labelledby="plan-sub">
          {(withYearly || committed) && <span className="lp-plan-badge">{c.yearly.badge}</span>}
          <div className="lp-plan-head">
            <span className="lp-plan-icon lp-plan-icon-main" aria-hidden="true"><Icon name="star" size={20} stroke={2} /></span>
            <h3 id="plan-sub" className="lp-price-name">{c.sub.name}</h3>
          </div>
          <p className="lp-plan-desc">{c.sub.desc}</p>
          {!yearly && <p className="lp-was-line"><span className="sr-only">{c.sub.wasLabel} </span><s>{committed ? c.sub.price : c.sub.was}</s></p>}
          <p className="lp-price" aria-live="polite">
            <strong>{yearly ? c.yearly.price : committed ? c.commit.price : c.sub.price}</strong><span>{yearly ? c.yearly.per : committed ? c.commit.per : c.sub.per}</span>
          </p>
          <p className="lp-plan-sub">{yearly ? c.yearly.sub : committed ? c.commit.sub : c.sub.monthlySub}</p>
          {/* The early-cancellation terms, before the button that leads to the checkout. */}
          {committed && <p className="lp-plan-cancel">{c.commit.cancel}</p>}
          <a href={yearly ? join("yearly") : committed ? join("commit") : withCommit ? join("monthly") : h.signup} className="lp-btn lp-btn-primary lp-btn-wide">{c.sub.cta}</a>
          <p className="lp-plan-trial">{c.sub.note}</p>
          <ul className="lp-list lp-plan-list">
            {c.sub.features.map((f) => <li key={f}><Icon name="check" size={18} stroke={2.6} />{f}</li>)}
          </ul>
        </article>
        {kitOffered(currency) && children}
      </div>
    </div>
  );
}
