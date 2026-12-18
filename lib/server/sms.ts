// SMS through Pulseem (an Israeli provider). Service messages only (a flight change, a reminder about a trip),
// sent without the marketing unsubscribe link. Without PULSEEM_API_KEY nothing is sent.

export type SmsEnv = {
  PULSEEM_API_KEY?: string;
  /** The default sender name (3 to 11 letters or digits, as registered with Pulseem). */
  PULSEEM_FROM?: string;
  /** Local tests only: a stand-in for Pulseem's API. */
  PULSEEM_API_BASE?: string;
};

export function smsReady(env: SmsEnv): boolean {
  return !!env.PULSEEM_API_KEY;
}

/** An Israeli mobile as Pulseem wants it ("0521234567"), or an international number with +; null if not a mobile. */
export function smsNumber(phone: string | null | undefined): string | null {
  if (!phone) return null;
  const p = phone.replace(/[^\d+]/g, "");
  if (/^\+9725\d{8}$/.test(p)) return "0" + p.slice(4);
  if (/^9725\d{8}$/.test(p)) return "0" + p.slice(3);
  if (/^05\d{8}$/.test(p)) return p;
  if (/^\+\d{9,15}$/.test(p) && !p.startsWith("+972")) return p;
  return null;
}

export function cleanSender(v: unknown): string | null {
  return typeof v === "string" && /^[A-Za-z0-9]{3,11}$/.test(v.trim()) ? v.trim() : null;
}

/** Sends one text to one number. Returns null when sent, else the reason. */
export async function sendSms(env: SmsEnv, to: string, text: string, ref: string, from?: string | null): Promise<string | null> {
  if (!env.PULSEEM_API_KEY) return "not_configured";
  const sender = cleanSender(from) ?? cleanSender(env.PULSEEM_FROM) ?? "Perkly";
  const base = env.PULSEEM_API_BASE ?? "https://api.pulseem.com";
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), 12_000);
  try {
    const r = await fetch(`${base}/api/v1/SmsApi/SendSms`, {
      method: "POST",
      headers: { APIKEY: env.PULSEEM_API_KEY, "content-type": "application/json", accept: "application/json" },
      body: JSON.stringify({
        SendId: ref.slice(0, 60), IsAsync: false,
        SMSSendData: { FromNumber: sender, ToNumberList: [to], TextList: [text.slice(0, 600)], ReferenceList: [ref.slice(0, 60)], IsAutomaticUnsubscribeLink: false },
      }),
      signal: ctl.signal,
    });
    const body = (await r.json().catch(() => null)) as { status?: string; error?: string | null; success?: number; items?: { message?: string }[] } | null;
    if (r.ok && body && String(body.status).toUpperCase() === "SUCCESS" && (body.success ?? 1) > 0) return null;
    return (body?.items?.[0]?.message || body?.error || `http_${r.status}`).toString().slice(0, 80);
  } catch (e) {
    return String((e as Error)?.name === "AbortError" ? "timeout" : "network").slice(0, 80);
  } finally {
    clearTimeout(t);
  }
}
