"use client";
import { useEffect, useState } from "react";
import { KeyRound, LogIn, MailCheck, UserPlus } from "lucide-react";
import { errorText, useLang } from "../../lib/i18n";
import { post } from "../../lib/api";
import { LangSwitch } from "../../components/lang-switch";
import { LibraryBrand, LibraryLogo } from "../../components/library-brand";
import { Brand } from "../../components/brand";
import { rememberWorkerPhone, rememberedWorkerPhone } from "../../components/install-app";

export default function AuthForm({ needsCode, mailReady = false, next = "/", initialMode = "login", library = false, travel = false, workshops = false, evently = false, suite }: { needsCode: boolean; mailReady?: boolean; next?: string; initialMode?: "login" | "signup"; /** My Library's sign-in: its own name, Arabic too, no sign-up. */ library?: boolean; /** Perkly Travel's sign-in: its logo, no sign-up. */ travel?: boolean; /** Perkly Workshops' sign-in: its logo, no sign-up. */ workshops?: boolean; /** Evently's sign-in: its logo, no sign-up. */ evently?: boolean; /** Perkly Clinic's or Perkly Vet's sign-in: its logo, no sign-up (then the business dashboard). */ suite?: "clinic" | "vet" }) {
  const { lang, setLang, t, dir, langs } = useLang(library ? ["ar"] : []);
  const suiteName = suite === "vet" ? "Perkly Vet" : "Perkly Clinic";
  const brand = library ? <LibraryBrand t={t} /> : suite ? (
    // eslint-disable-next-line @next/next/no-img-element -- a static logo
    <a className="trv-brand" href={`/${suite}`}><img src={`/${suite}/logo-960.png`} alt={suiteName} width={75} height={26} /></a>
  ) : evently ? (
    // eslint-disable-next-line @next/next/no-img-element -- a static logo
    <a className="trv-brand" href="/evently"><img src="/evently/logo-960.png" alt="Evently" width={96} height={30} /></a>
  ) : workshops ? (
    // eslint-disable-next-line @next/next/no-img-element -- a static logo
    <a className="trv-brand" href="/workshops"><img src="/workshops/logo-960.png" alt="Perkly Workshops" width={86} height={26} /></a>
  ) : travel ? (
    // eslint-disable-next-line @next/next/no-img-element -- a static logo
    <a className="trv-brand" href="/travel"><img src="/travel/logo-960.png" alt="Perkly Travel" width={180} height={26} /></a>
  ) : <Brand href="/" />;
  const workshopsHint = lang === "en" ? "Perkly opens your account. Not with us yet? See perkly.shop/workshops" : lang === "ar" ? "تفتح Perkly حسابكم. لستم معنا بعد؟ perkly.shop/workshops" : "את החשבון פותחים ב־Perkly. עוד לא איתנו? perkly.shop/workshops";
  const eventlyHint = lang === "en" ? "Perkly opens your account. Not with us yet? See perkly.shop/evently" : lang === "ar" ? "تفتح Perkly حسابكم. لستم معنا بعد؟ perkly.shop/evently" : "את החשבון פותחים ב־Perkly. עוד לא איתנו? perkly.shop/evently";
  const suiteHint = lang === "en" ? `Perkly opens your account. Not with us yet? See perkly.shop/${suite}` : lang === "ar" ? `تفتح Perkly حسابكم. لستم معنا بعد؟ perkly.shop/${suite}` : `את החשבון פותחים ב־Perkly. עוד לא איתנו? perkly.shop/${suite}`;
  const travelHint = lang === "en" ? "Perkly opens your agency's account. Not with us yet? See perkly.shop/travel" : lang === "ar" ? "تفتح Perkly حساب الوكالة. لستم معنا بعد؟ perkly.shop/travel" : "את החשבון של הסוכנות פותחים ב־Perkly. עוד לא איתנו? perkly.shop/travel";
  const [mode, setMode] = useState<"login" | "signup" | "forgot" | "worker">(initialMode);
  // A worker's own phone remembers their number: the sign-in opens on phone + date of birth.
  const [savedPhone, setSavedPhone] = useState("");
  useEffect(() => {
    const p = rememberedWorkerPhone();
    if (!p) return;
    // Read from this browser after mount (not available on the server).
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setSavedPhone(p);
    if (initialMode === "login") setMode("worker");
  }, [initialMode]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [info, setInfo] = useState("");
  // Set when the password was right and a code was emailed (second sign-in step).
  const [step, setStep] = useState<{ challenge: string; sentTo: string } | null>(null);

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    const form = new FormData(e.currentTarget);
    setBusy(true);
    setError("");
    const result = await post("/api/auth", {
      action: mode,
      name: form.get("name"),
      email: form.get("email"),
      password: form.get("password"),
      signupCode: form.get("signupCode") || undefined,
    });
    if (result.ok && result.data?.code) {
      setStep({ challenge: result.data.challenge, sentTo: result.data.sentTo });
      setBusy(false);
      return;
    }
    if (result.ok) {
      window.location.href = next;
      return;
    }
    setError(errorText(lang, result.code));
    setBusy(false);
  }

  async function submitCode(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy || !step) return;
    const form = new FormData(e.currentTarget);
    setBusy(true);
    setError("");
    const result = await post("/api/auth", { action: "verify_code", challenge: step.challenge, code: form.get("code"), remember: form.get("remember") === "on" });
    if (result.ok) {
      window.location.href = next;
      return;
    }
    setError(errorText(lang, result.code));
    setBusy(false);
  }

  async function resend() {
    if (busy || !step) return;
    setBusy(true);
    setError("");
    setInfo("");
    const result = await post("/api/auth", { action: "resend_code", challenge: step.challenge });
    if (result.ok) setInfo(t("codeResent"));
    else setError(errorText(lang, result.code));
    setBusy(false);
  }

  async function submitWorker(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError("");
    const form = new FormData(e.currentTarget);
    const phone = String(form.get("phone") ?? "");
    const result = await post("/api/auth", { action: "worker_login", phone, birthDate: form.get("birthDate") });
    if (result.ok) {
      rememberWorkerPhone(phone);
      window.location.href = (library ? "/library" : travel ? "/travel" : workshops ? "/workshops" : evently ? "/evently" : "/") + "?business=" + encodeURIComponent(result.data.business);
      return;
    }
    setError(errorText(lang, result.code));
    setBusy(false);
  }

  async function submitForgot(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    const form = new FormData(e.currentTarget);
    setBusy(true);
    setError("");
    const result = await post("/api/auth", { action: "forgot_password", email: form.get("email") });
    if (result.ok) setInfo(t("forgotSent"));
    else setError(errorText(lang, result.code));
    setBusy(false);
  }

  if (step) {
    return (
      <div className={"auth-page" + (library ? " mylib-auth" : "")} dir={dir}>
        <header className="auth-top">
          {brand}
          <LangSwitch lang={lang} setLang={setLang} langs={langs} />
        </header>
        <main id="main" className="page-main">
        <form key="code-step" className="auth-card panel" onSubmit={submitCode}>
          <span className="modal-icon"><MailCheck /></span>
          <h1>{t("codeTitle")}</h1>
          <p className="form-hint">{t("codeHint", { email: "\u2066" + step.sentTo + "\u2069" })}</p>
          <label>{t("codeLabel")}
            <input key="code" defaultValue="" name="code" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} required dir="ltr" autoFocus className="code-input" />
          </label>
          <label className="check"><input type="checkbox" name="remember" defaultChecked /><span>{t("codeRemember")}</span></label>
          {error && <p className="form-error" role="alert">{error}</p>}
          {info && <p className="form-hint" role="status">{info}</p>}
          <button className="btn primary wide" disabled={busy}>{busy ? t("loading") : t("codeSubmit")}</button>
          <button type="button" className="text-btn" onClick={resend} disabled={busy}>{t("codeResend")}</button>
          <button type="button" className="text-btn" onClick={() => { setStep(null); setError(""); setInfo(""); }}>{t("codeBack")}</button>
        </form>
        </main>
      </div>
    );
  }

  if (mode === "forgot") {
    return (
      <div className={"auth-page" + (library ? " mylib-auth" : "")} dir={dir}>
        <header className="auth-top">
          {brand}
          <LangSwitch lang={lang} setLang={setLang} langs={langs} />
        </header>
        <main id="main" className="page-main">
        <form key="forgot-step" className="auth-card panel" onSubmit={submitForgot}>
          <span className="modal-icon"><KeyRound /></span>
          <h1>{t("forgotTitle")}</h1>
          <p className="form-hint">{t("forgotHint")}</p>
          {library
            ? <label>{t("libEmailOrCode")}<input name="email" type="text" required maxLength={200} autoComplete="username" dir="ltr" autoCapitalize="none" autoFocus /></label>
            : <label>{t("email")}<input name="email" type="email" required maxLength={200} autoComplete="email" dir="ltr" autoFocus /></label>}
          {error && <p className="form-error" role="alert">{error}</p>}
          {info && <p className="form-hint" role="status">{info}</p>}
          <button className="btn primary wide" disabled={busy || !!info}>{busy ? t("loading") : t("forgotSubmit")}</button>
          <button type="button" className="text-btn" onClick={() => { setMode("login"); setError(""); setInfo(""); }}>{t("codeBack")}</button>
        </form>
        </main>
      </div>
    );
  }

  // At the counter: a worker signs in with their personal code instead of email and password.
  if (mode === "worker") {
    return (
      <div className={"auth-page" + (library ? " mylib-auth" : "")} dir={dir}>
        <header className="auth-top">
          {brand}
          <LangSwitch lang={lang} setLang={setLang} langs={langs} />
        </header>
        <main id="main" className="page-main">
        <form key="worker-step" className="auth-card panel" onSubmit={submitWorker}>
          <span className="modal-icon"><KeyRound /></span>
          <h1>{t("workerSignIn")}</h1>
          <p className="muted">{t("workerSignInHint")}</p>
          <label>{t("phone")}<input name="phone" type="tel" required maxLength={20} autoComplete="tel" dir="ltr" defaultValue={savedPhone} autoFocus={!savedPhone} /></label>
          <label>{t("birthDate")}<input name="birthDate" type="password" required inputMode="numeric" maxLength={10} placeholder={t("birthDatePh")} dir="ltr" className="code-input" autoComplete="off" autoFocus={!!savedPhone} /></label>
          {error && <p className="form-error" role="alert">{error}</p>}
          <button className="btn primary wide" disabled={busy}>{busy ? t("loading") : t("signIn")}</button>
          <button type="button" className="text-btn" onClick={() => { setMode("login"); setError(""); }}>{t("workerUseEmail")}</button>
        </form>
        </main>
      </div>
    );
  }

  return (
    <div className={"auth-page" + (library ? " mylib-auth" : "")} dir={dir}>
      <header className="auth-top">
        {brand}
        <LangSwitch lang={lang} setLang={setLang} langs={langs} />
      </header>
      <main id="main" className="page-main">
      <form className="auth-card panel" onSubmit={submit}>
        {/* eslint-disable-next-line @next/next/no-img-element -- a static logo */}
        {library ? <LibraryLogo size={190} /> : suite ? <img className="trv-auth-logo" src={`/${suite}/logo-960.png`} alt={suiteName} width={240} height={83} /> : evently ? <img className="trv-auth-logo" src="/evently/logo-960.png" alt="Evently" width={240} height={76} /> : workshops ? <img className="trv-auth-logo" src="/workshops/logo-960.png" alt="Perkly Workshops" width={240} height={73} /> : travel ? <img className="trv-auth-logo" src="/travel/logo-960.png" alt="Perkly Travel" width={260} height={37} /> : <span className="modal-icon">{mode === "login" ? <LogIn /> : <UserPlus />}</span>}
        <h1>{mode === "login" ? (library ? t("libSignIn") : t("signIn")) : t("signUp")}</h1>
        {mode === "signup" && (
          <label>{t("yourName")}<input name="name" required maxLength={80} autoComplete="name" /></label>
        )}
        {library ? (
          <label>{t("libEmailOrCode")}<input name="email" type="text" required maxLength={200} autoComplete="username" dir="ltr" autoCapitalize="none" spellCheck={false} />
            <small className="form-hint">{t("libCodeHint")}</small></label>
        ) : <label>{t("email")}<input name="email" type="email" required maxLength={200} autoComplete="email" dir="ltr" /></label>}
        <label>
          {t("password")}
          <input name="password" type="password" required minLength={8} maxLength={200} autoComplete={mode === "login" ? "current-password" : "new-password"} dir="ltr" />
          {mode === "signup" && <small className="form-hint">{t("passwordHint")}</small>}
        </label>
        {mode === "signup" && needsCode && (
          <label>{t("signupCode")}<input name="signupCode" required maxLength={100} dir="ltr" /><small className="form-hint">{t("signupCodeHint")}</small></label>
        )}
        {mode === "signup" && (
          <p className="form-hint legal-links">{t("legalAgreeSignup")} <a href="/terms" target="_blank" rel="noreferrer">{t("termsLink")}</a> · <a href="/privacy" target="_blank" rel="noreferrer">{t("privacyLink")}</a></p>
        )}
        {error && <p className="form-error" role="alert">{error}</p>}
        <button className="btn primary wide" disabled={busy}>{busy ? t("loading") : mode === "login" ? t("signIn") : t("signUp")}</button>
        {mode === "login" ? (
          library ? <p className="form-hint">{t("libLoginHint")}</p> : suite ? <p className="form-hint">{suiteHint}</p> : evently ? <p className="form-hint">{eventlyHint}</p> : workshops ? <p className="form-hint">{workshopsHint}</p> : travel ? <p className="form-hint">{travelHint}</p> : <a className="text-btn" href="/start">{t("noAccount")}</a>
        ) : (
          <button type="button" className="text-btn" onClick={() => { setMode("login"); setError(""); }}>{t("haveAccount")}</button>
        )}
        {mode === "login" && <button type="button" className="btn soft wide" onClick={() => { setMode("worker"); setError(""); }}><KeyRound size={16} />{t("workerSignIn")}</button>}
        <p className="form-hint">{t("staffNoAccount")}</p>
        {mode === "login" && (mailReady
          ? <button type="button" className="text-btn" onClick={() => { setMode("forgot"); setError(""); }}>{t("forgotLink")}</button>
          : <p className="form-hint">{t("noPasswordReset")}</p>)}
      </form>
      </main>
    </div>
  );
}
