"use client";
import { useState, useSyncExternalStore } from "react";
import { errorText, useLang } from "../../../lib/i18n";
import { post } from "../../../lib/api";
import { LangSwitch } from "../../../components/lang-switch";
import { LoyaltyCard } from "../../../components/loyalty-card";
import { formatMoney, pctLabel } from "../../../lib/cashback.ts";
import { BirthdayFields } from "../../../components/birthday-fields";
import { birthdayFromParts } from "../../../lib/birthday";

import type { Design } from "../../../lib/design";
import { textsFor } from "../../../lib/design";
import { Brand } from "../../../components/brand";

type Business = { name: string; target: number; design: Design; birthdays: boolean; /** An Arabic club (library, events): its card's language, the page starts in it. */ arabic?: string | null; /** The events club: its own title and line. */ events?: boolean; cashback?: { bp: number; min: number; currency: "ILS" | "USD" } | null; average?: boolean; appointments?: boolean; library?: boolean; face?: { label: string; value: string; sub: string } };

// The card link is kept on this phone after joining, so a customer who left before keeping it can get back.
// Browser storage can be missing (private mode, blocked): then this simply finds nothing.
const cardKey = (code: string) => `perkly-card:${code}`;
function savedCard(code: string): string {
  try { return localStorage.getItem(cardKey(code)) ?? ""; } catch { return ""; }
}
const noSubscribe = () => () => {};

export default function JoinForm({ code, business, invite = null }: { code: string; business: Business | null; invite?: { ref: string; stamps: number } | null }) {
  // A library's readers, and an events club's members, may join in Arabic too (an Arabic card starts in Arabic).
  const { lang, setLang, t, dir, langs } = useLang(business?.library || business?.arabic ? ["ar"] : [], business?.arabic === "ar" ? "ar" : null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  // Empty on the server and during hydration, then whatever this phone kept.
  const myCard = useSyncExternalStore(noSubscribe, () => savedCard(code), () => "");

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    const form = new FormData(e.currentTarget);
    setBusy(true);
    setError("");
    const result = await post("/api/join", {
      code,
      ...(business?.library
        ? { firstName: form.get("firstName"), lastName: form.get("lastName"), birthDate: form.get("birthDate") }
        : { name: form.get("name") }),
      phone: form.get("phone"),
      terms: form.get("terms") === "on",
      marketing: form.get("marketing") === "on",
      birthday: business?.birthdays && !business.library ? birthdayFromParts(form.get("bday"), form.get("bmonth")) : "",
      ...(invite ? { ref: invite.ref } : {}),
    });
    if (result.ok) {
      try { localStorage.setItem(cardKey(code), String(result.data.cardPath).replace(/\?.*$/, "")); } catch {}
      window.location.replace(result.data.cardPath);
      return;
    }
    setError(errorText(lang, result.code));
    setBusy(false);
  }

  return (
    <div className="auth-page" dir={dir}>
      <header className="auth-top">
        <Brand />
        <LangSwitch lang={lang} setLang={setLang} langs={langs} />
      </header>
      <main id="main" className="page-main">
      {!business ? (
        <div className="auth-card panel"><h1>{t("err_join_invalid")}</h1></div>
      ) : (
        <form className="auth-card panel" onSubmit={submit}>
          <h1>{t(business.events ? "joinTitleEvents" : "joinTitle", { b: textsFor(business.design, lang).title || business.name })}</h1>
          <p className="muted">{t(business.events ? "joinIntroEvents" : "joinIntro")}</p>
          {invite && <p className="join-invited" role="note">🎁 {t("joinInvited", { n: invite.stamps })}</p>}
          {myCard && (
            <div className="join-have-card">
              <span>{t("joinHaveCard")}</span>
              <a className="btn primary small" href={myCard}>{t("joinOpenCard")}</a>
            </div>
          )}
          <LoyaltyCard design={business.design} lang={lang} stamps={0} target={business.target} t={t} average={business.average ? {} : undefined} appointment={business.appointments ? { text: null } : undefined} library={business.library ? { next: null, count: 0 } : undefined} face={business.face}
            balance={business.cashback ? { text: formatMoney(0, business.cashback.currency, lang), pct: pctLabel(business.cashback.bp), min: business.cashback.min > 0 ? formatMoney(business.cashback.min, business.cashback.currency, lang) : undefined } : undefined} />
          {business.library ? (
            <>
              <div className="form-row-2">
                <label>{t("readerFirst")}<input name="firstName" required maxLength={40} autoComplete="given-name" /></label>
                <label>{t("readerLast")}<input name="lastName" required maxLength={40} autoComplete="family-name" /></label>
              </div>
              <label>{t("phone")}<input name="phone" type="tel" required maxLength={20} autoComplete="tel" dir="ltr" placeholder={t("phoneHint")} /></label>
              <label>{t("readerBirth")}<input name="birthDate" type="date" required min="1900-01-01" autoComplete="bday" /></label>
            </>
          ) : (
            <>
              <label>{t("name")}<input name="name" required maxLength={80} autoComplete="name" /></label>
              <label>{t("phone")}<input name="phone" type="tel" required maxLength={20} autoComplete="tel" dir="ltr" placeholder={t("phoneHint")} /></label>
              {business.birthdays && <BirthdayFields t={t} />}
            </>
          )}
          <label className="check"><input type="checkbox" name="terms" required /> <span>{t("terms")}</span></label>
          <p className="form-hint legal-links"><a href="/terms" target="_blank" rel="noreferrer">{t("termsLink")}</a> · <a href="/privacy" target="_blank" rel="noreferrer">{t("privacyLink")}</a></p>
          <label className="check"><input type="checkbox" name="marketing" /> <span>{t("marketing")}</span></label>
          {error && <p className="form-error" role="alert">{error}</p>}
          <button className="btn primary wide" disabled={busy}>{busy ? t("loading") : t("getCard")}</button>
          <p className="form-hint">{t("phoneNotVerified")}</p>
        </form>
      )}
      </main>
    </div>
  );
}
