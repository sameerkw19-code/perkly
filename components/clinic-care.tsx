"use client";

// Perkly Clinic and Perkly Vet: what clients get after a visit (a review request with the clinic's link) and, at a vet,
// after a vaccine or treatment's date passed without it being given. The owner's settings, with a preview of each message.

import { useEffect, useState } from "react";
import { BellRing, Star } from "lucide-react";
import { post } from "../lib/api";
import { errorText } from "../lib/i18n";
import type { SiteLang } from "../lib/i18n-types";
import { recallText, reviewText, REVIEW_HOURS } from "../lib/clinic";

type T = (key: string, vars?: Record<string, string | number>) => string;
type Data = {
  suite: string | null; vet: boolean;
  review: { on: boolean; url: string; hours: number; sent30: number; consent: number; clients: number };
  recall: { on: boolean };
};

export function ClinicCare({ businessId, businessName, t, lang, notify }: { businessId: string; businessName: string; t: T; lang: string; notify: (s: string, bad?: boolean) => void }) {
  const [data, setData] = useState<Data | null>(null);
  const [reviewOn, setReviewOn] = useState(false);
  const [url, setUrl] = useState("");
  const [hours, setHours] = useState(3);
  const [recallOn, setRecallOn] = useState(false);
  const [busy, setBusy] = useState(false);
  // The preview's missed date: a week ago (taken once).
  const [sampleDue] = useState(() => new Date(Date.now() - 7 * 86_400_000).toISOString().slice(0, 10));
  const fill = (d: Data) => {
    setData(d);
    setReviewOn(d.review.on);
    setUrl(d.review.url);
    setHours(d.review.hours);
    setRecallOn(d.recall.on);
  };
  useEffect(() => {
    post<Data>("/api/clinic", { business: businessId, action: "get" }).then((r) => (r.ok ? fill(r.data) : notify(errorText(lang as SiteLang, r.code), true)));
  }, [businessId, lang, notify]);

  if (!data) return <div className="empty compact">…</div>;
  const hourName = (n: number) => (n === 1 ? t("care_hour1") : n === 2 ? t("care_hour2") : n === 24 ? t("care_hour24") : t("care_hours", { n }));

  return (
    <form className="clinic-care" onSubmit={async (e) => {
      e.preventDefault();
      if (busy) return;
      setBusy(true);
      const r = await post<Data>("/api/clinic", { business: businessId, action: "save", reviewOn, reviewUrl: url.trim(), reviewHours: hours, recallOn });
      setBusy(false);
      if (r.ok) { fill(r.data); notify(t("care_saved")); } else notify(errorText(lang as SiteLang, r.code), true);
    }}>
      <div className="page-head"><div><h1>{t("care")}</h1><p className="muted">{t("care_intro")}</p></div></div>

      <section className="panel bkd-form" aria-labelledby="care-review">
        <h2 id="care-review"><Star size={18} aria-hidden="true" /> {t("care_review")}</h2>
        <label className="check"><input type="checkbox" checked={reviewOn} onChange={(e) => setReviewOn(e.target.checked)} /> <span>{t("care_reviewOn")}</span></label>
        <label>{t("care_reviewUrl")}
          <input type="url" dir="ltr" inputMode="url" maxLength={300} placeholder="https://g.page/r/..." value={url} required={reviewOn} onChange={(e) => setUrl(e.target.value)} />
        </label>
        <p className="form-hint">{t("care_reviewUrlHint")}</p>
        <label>{t("care_reviewHours")}
          <select value={hours} onChange={(e) => setHours(Number(e.target.value))}>
            {REVIEW_HOURS.map((h) => <option key={h} value={h}>{hourName(h)}</option>)}
          </select>
        </label>
        <p className="form-hint">{t("care_reviewRules", { consent: data.review.consent, clients: data.review.clients })}</p>
        <div className="care-preview"><b>{t("care_preview")}</b> <span>{reviewText(lang, businessName, url.trim() || "https://g.page/r/…")}</span></div>
        <p className="muted small">{t("care_reviewSent", { n: data.review.sent30 })}</p>
      </section>

      {data.vet && (
        <section className="panel bkd-form" aria-labelledby="care-recall">
          <h2 id="care-recall"><BellRing size={18} aria-hidden="true" /> {t("care_recall")}</h2>
          <label className="check"><input type="checkbox" checked={recallOn} onChange={(e) => setRecallOn(e.target.checked)} /> <span>{t("care_recallOn")}</span></label>
          <p className="form-hint">{t("care_recallRules")}</p>
          <div className="care-preview"><b>{t("care_preview")}</b> <span>{recallText("o7", lang, businessName, t("care_samplePet"), t("care_sampleWhat"), sampleDue, sampleDue)}</span></div>
        </section>
      )}

      <button className="btn primary" disabled={busy}>{t("save")}</button>
    </form>
  );
}
