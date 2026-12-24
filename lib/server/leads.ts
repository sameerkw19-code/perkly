// The lead center's list: every sign-up and every "talk to us" request, with filters. Read by /admin/leads and its CSV.
import { STAGE_LABEL, STATUSES, isStage, isStatus, type Stage } from "../leads";

export type LeadRow = {
  id: string; created: string; updated: string | null; source: string; business: string; contact: string; phone: string;
  email: string | null; kind: string | null; city: string | null; kit: number; note: string | null; lang: string;
  consent_marketing: number; consent_at: string | null; status: string; stage: string | null; program: string | null;
  card: string | null; notes: string | null; help_at: string | null; business_id: string | null; biz_name: string | null; sub: string | null;
};

export type LeadFilters = { q: string; source: "" | "start" | "contact" | "sms" | "travel" | "workshops" | "evently" | "clinic" | "vet"; status: string; stage: string; kind: string; from: string; to: string };

const DATE = /^\d{4}-\d{2}-\d{2}$/;

/** The filters from the page's address (anything unknown is ignored). */
export function leadFilters(params: URLSearchParams | Record<string, string | string[] | undefined>): LeadFilters {
  const get = (k: string) => {
    const v = params instanceof URLSearchParams ? params.get(k) : params[k];
    return (Array.isArray(v) ? v[0] : v ?? "").trim();
  };
  const source = get("source");
  const stage = get("stage");
  const status = get("status");
  return {
    q: get("q").slice(0, 80),
    source: source === "start" || source === "contact" || source === "sms" || source === "travel" || source === "workshops" || source === "evently" || source === "clinic" || source === "vet" ? source : "",
    status: isStatus(status) ? status : "",
    stage: isStage(stage) || stage === "paid" || stage === "help" || stage === "open" ? stage : "",
    kind: /^[a-z_]{2,20}$/.test(get("kind")) ? get("kind") : "",
    from: DATE.test(get("from")) ? get("from") : "",
    to: DATE.test(get("to")) ? get("to") : "",
  };
}

/** Paying: an active or trialing subscription on the business the sign-up created. */
export const isPaid = (r: Pick<LeadRow, "sub">) => r.sub === "active" || r.sub === "trialing";
/** Where the lead stopped, for people: paid, or the last finished step. */
/** Where a lead came from, for people. */
export const SOURCE_LABEL: Record<string, string> = { start: "הרשמה", contact: "דברו איתנו", sms: "קמפיין SMS", travel: "Perkly Travel", workshops: "Perkly Workshops", evently: "Evently", clinic: "Perkly Clinic", vet: "Perkly Vet" };
export function stageOf(r: Pick<LeadRow, "source" | "stage" | "sub" | "business_id">): { key: Stage | "paid" | "contact_form"; text: string } {
  if (r.source === "contact") return { key: "contact_form", text: "פנייה מהטופס" };
  if (r.business_id && isPaid(r)) return { key: "paid", text: STAGE_LABEL.paid };
  const s: Stage = r.business_id ? "business" : isStage(r.stage) ? r.stage : "contact";
  return { key: s, text: STAGE_LABEL[s] };
}

export async function listLeads(db: D1Database, f: LeadFilters, limit = 500): Promise<LeadRow[]> {
  const where: string[] = [];
  const args: unknown[] = [];
  if (f.source) { where.push("l.source = ?"); args.push(f.source); }
  if (f.status) { where.push("l.status = ?"); args.push(f.status); }
  if (f.kind) { where.push("l.kind = ?"); args.push(f.kind); }
  if (f.from) { where.push("l.created >= ?"); args.push(f.from); }
  if (f.to) { where.push("l.created < ?"); args.push(new Date(Date.parse(f.to) + 86_400_000).toISOString().slice(0, 10)); }
  if (f.q) {
    const like = "%" + f.q.replace(/[%_\\]/g, (m) => "\\" + m) + "%";
    const digits = f.q.replace(/\D/g, "");
    where.push("(l.contact LIKE ? ESCAPE '\\' OR l.business LIKE ? ESCAPE '\\' OR l.email LIKE ? ESCAPE '\\' OR l.notes LIKE ? ESCAPE '\\'" + (digits.length >= 3 ? " OR l.phone LIKE ?" : "") + ")");
    args.push(like, like, like, like);
    // A phone typed as 050-123… is stored as +97250123…: the digits after the leading 0 match.
    if (digits.length >= 3) args.push("%" + digits.replace(/^0/, "") + "%");
  }
  const paid = "s.status IN ('active', 'trialing')";
  if (f.stage === "paid") where.push(`l.business_id IS NOT NULL AND ${paid}`);
  else if (f.stage === "business") where.push(`l.business_id IS NOT NULL AND (s.status IS NULL OR NOT ${paid})`);
  else if (f.stage === "help") where.push("l.help_at IS NOT NULL");
  else if (f.stage === "open") where.push("l.source IN ('start', 'sms', 'travel', 'workshops', 'evently', 'clinic', 'vet') AND l.business_id IS NULL");
  else if (f.stage) { where.push("l.source IN ('start', 'sms', 'travel', 'workshops', 'evently', 'clinic', 'vet') AND l.business_id IS NULL AND COALESCE(l.stage, 'contact') = ?"); args.push(f.stage); }
  const sql = `SELECT l.id, l.created, l.updated, l.source, l.business, l.contact, l.phone, l.email, l.kind, l.city, l.kit, l.note, l.lang,
      l.consent_marketing, l.consent_at, l.status, l.stage, l.program, l.card, l.notes, l.help_at, l.business_id,
      b.name AS biz_name, s.status AS sub
    FROM leads l LEFT JOIN businesses b ON b.id = l.business_id LEFT JOIN subscriptions s ON s.business = l.business_id
    ${where.length ? "WHERE " + where.join(" AND ") : ""}
    ORDER BY COALESCE(l.updated, l.created) DESC LIMIT ${Math.max(1, Math.min(limit, 2000))}`;
  return (await db.prepare(sql).bind(...args).all<LeadRow>()).results;
}

/** How far the sign-ups since a date got: how many reached each step (a lead that went further counts in every step before). */
export async function funnel(db: D1Database, since: string) {
  const rows = (await db
    .prepare(
      `SELECT COALESCE(l.stage, 'contact') AS stage, l.business_id IS NOT NULL AS has_biz, s.status AS sub, l.help_at IS NOT NULL AS help
       FROM leads l LEFT JOIN subscriptions s ON s.business = l.business_id WHERE l.source IN ('start', 'sms', 'travel', 'workshops', 'evently', 'clinic', 'vet') AND l.created >= ?`,
    )
    .bind(since)
    .all<{ stage: string; has_biz: number; sub: string | null; help: number }>()).results;
  const order: (Stage | "paid")[] = ["contact", "kind", "card", "design", "account", "business", "paid"];
  const reached = (r: (typeof rows)[number]) =>
    r.has_biz && isPaid(r) ? 6 : r.has_biz ? 5 : Math.max(0, order.indexOf(isStage(r.stage) ? r.stage : "contact"));
  return {
    steps: order.map((k, i) => ({ key: k, label: STAGE_LABEL[k], n: rows.filter((r) => reached(r) >= i).length })),
    help: rows.filter((r) => r.help).length,
    total: rows.length,
  };
}

export { STATUSES };
