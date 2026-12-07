"use client";

// A gift from the owner on a balance or points card: an amount (or points) they choose, and the message the customer
// gets in their wallet. The wording is kept for the next gift; {name}, {amount} and {business} are filled in.

import { useState } from "react";
import { Gift, Send, X } from "lucide-react";
import { post } from "../lib/api";
import { errorText } from "../lib/i18n";
import type { SiteLang } from "../lib/i18n-types";
import { formatMoney, parseAmount } from "../lib/cashback";
import { GIFT_POINTS_MAX, GIFT_TEXT_MAX, giftDefault, giftMessage, pointsText } from "../lib/gift";

type T = (key: string, vars?: Record<string, string | number>) => string;
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- the station's card state, passed through
type Card = Record<string, any> & { id: string; name: string };

export function GiftPanel({ business, customer, points, currency, t, lang, branch, notify, onCard }: {
  business: { id: string; name: string; gift_text?: string | null };
  customer: Card;
  /** Points (the appointments card's points) instead of money. */
  points: boolean;
  currency: "ILS" | "USD";
  t: T; lang: string; branch?: string;
  notify: (s: string, bad?: boolean) => void;
  onCard: (card: Card, message: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [value, setValue] = useState("");
  const [text, setText] = useState(business.gift_text || giftDefault(lang));
  const [ask, setAsk] = useState(false);
  const [busy, setBusy] = useState(false);
  // A retry after a network error reuses the request id, so the gift is never given twice.
  const [pending, setPending] = useState<{ key: string; id: string } | null>(null);

  const n = points ? (/^\d{1,4}$/.test(value.trim()) ? Number(value.trim()) : null) : null;
  const okPoints = n !== null && n >= 1 && n <= GIFT_POINTS_MAX;
  const amount = points ? null : parseAmount(value);
  const ready = points ? okPoints : !!amount;
  const shown = points ? (okPoints ? pointsText(n!, lang) : "") : amount ? formatMoney(amount, currency, lang) : "";
  // The customer's card shows the business's card title; here the business name stands in for it.
  const preview = ready ? giftMessage(text, { name: customer.name, amount: shown, business: business.name }, lang) : "";

  function reset() {
    setOpen(false); setValue(""); setAsk(false); setPending(null);
  }

  async function give() {
    if (!ready || busy) return;
    if (!ask) { setAsk(true); return; }
    const key = `${customer.id}:${value}:${text}`;
    const requestId = pending?.key === key ? pending.id : crypto.randomUUID();
    setPending({ key, id: requestId });
    setBusy(true);
    const r = await post("/api/loyalty", {
      action: "gift", business: business.id, customer: customer.id, requestId, branch,
      ...(points ? { count: n } : { amount: value }),
      message: text.trim() === giftDefault(lang) ? "" : text,
    });
    setBusy(false);
    if (r.ok) {
      onCard(r.data.card as Card, r.data.replayed ? t("replayed") : t("giftGiven", { amount: shown, name: customer.name }));
      reset();
    } else if (r.network) {
      setAsk(false);
      notify(t("err_network"), true);
    } else {
      setPending(null); setAsk(false);
      if (r.data?.card) onCard(r.data.card as Card, "");
      notify(errorText(lang as SiteLang, r.code), true);
    }
  }

  if (!open) {
    return (
      <button type="button" className="btn soft small gift-open" onClick={() => setOpen(true)}>
        <Gift size={14} />{t("giftOpen")}
      </button>
    );
  }
  return (
    <div className="fix-panel gift-panel" role="group" aria-label={t("giftTitle")}>
      <div className="gift-head">
        <h3><Gift size={16} /> {t("giftTitle")}</h3>
        <button type="button" className="icon-btn" aria-label={t("cancel")} onClick={reset}><X size={16} /></button>
      </div>
      <p className="form-hint">{t(points ? "giftHintPoints" : "giftHint", { name: customer.name })}</p>
      <label className="cb-amount">
        <span className="sr-only">{t(points ? "giftPoints" : "giftAmount")}</span>
        <input inputMode={points ? "numeric" : "decimal"} autoComplete="off" dir="ltr" placeholder={points ? "100" : "50"} value={value}
          onChange={(e) => { setValue(e.target.value); setAsk(false); }} aria-label={t(points ? "giftPoints" : "giftAmount")} />
        <span aria-hidden="true">{points ? t("giftPointsUnit") : currency === "USD" ? "$" : "₪"}</span>
      </label>
      <label className="fix-reason gift-text">{t("giftMessage")}
        <textarea rows={2} maxLength={GIFT_TEXT_MAX} value={text} onChange={(e) => { setText(e.target.value); setAsk(false); }} />
      </label>
      <small className="form-hint">{t("giftWords")}</small>
      {preview && <p className="gift-preview"><bdi>{preview}</bdi></p>}
      <div className="form-actions">
        <button type="button" className={"btn " + (ask ? "lime" : "primary")} disabled={busy || !ready} onClick={give}>
          <Send size={14} />{busy ? t("sending") : ask ? t("giftConfirm", { amount: shown, name: customer.name }) : t("giftSend")}
        </button>
        <button type="button" className="btn soft" onClick={reset}>{t("cancel")}</button>
      </div>
    </div>
  );
}
