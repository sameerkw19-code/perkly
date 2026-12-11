import { fail, json, str } from "../../../../lib/server/http";
import { adminLog, adminRequest } from "../../../../lib/server/admin-api";
import { SOURCE_LABEL, leadFilters, listLeads, stageOf } from "../../../../lib/server/leads";
import { KIND_LABEL, PROGRAM_LABEL, STATUS_LABEL, isStatus, toCsv } from "../../../../lib/leads";

export const dynamic = "force-dynamic";

// The lead center (platform admins only; everyone else gets the same 404 as a missing route).
// GET ?format=csv&<the page's filters> — the leads as a CSV file. Every export is written to admin_log.
export async function GET(request: Request) {
  const a = await adminRequest(request, { mutate: false });
  if ("error" in a) return a.error;
  const params = new URL(request.url).searchParams;
  if (params.get("format") !== "csv") return fail("bad_request", 400);
  const rows = await listLeads(a.db, leadFilters(params), 2000);
  await adminLog(a.db, a.user.email, null, "leads_export", `${rows.length} leads`).run();
  const csv = toCsv(
    ["נוצר", "עודכן", "מקור", "שם", "עסק", "טלפון", "אימייל", "תחום", "כרטיס", "שלב", "סטטוס", "ביקש עזרה", "מאשר דיוור", "שפה", "הערות"],
    rows.map((r) => [
      r.created, r.updated ?? "", SOURCE_LABEL[r.source] ?? r.source, r.contact, r.business, r.phone, r.email ?? "",
      r.kind ? KIND_LABEL[r.kind] ?? r.kind : "", r.program ? PROGRAM_LABEL[r.program] ?? r.program : "", stageOf(r).text,
      isStatus(r.status) ? STATUS_LABEL[r.status] : r.status, r.help_at ?? "", r.consent_marketing ? "כן" : "לא", r.lang,
      [r.notes, r.note].filter(Boolean).join(" | "),
    ]),
  );
  return new Response(csv, {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": `attachment; filename="perkly-leads-${new Date().toISOString().slice(0, 10)}.csv"`,
      "cache-control": "no-store",
    },
  });
}

// POST { id, status?, notes? } — Perkly's follow-up on one lead.
export async function POST(request: Request) {
  const a = await adminRequest(request, { mutate: true });
  if ("error" in a) return a.error;
  const { db, user, body } = a;
  const id = typeof body.id === "string" && /^[A-Za-z0-9-]{8,64}$/.test(body.id) ? body.id : null;
  if (!id) return fail("bad_request", 400);
  const status = body.status === undefined ? undefined : isStatus(body.status) ? body.status : null;
  if (status === null) return fail("bad_details", 400, "Unknown status");
  if (body.notes !== undefined && (typeof body.notes !== "string" || body.notes.length > 2000)) return fail("bad_details", 400, "Notes up to 2000 characters");
  // Empty notes clear them.
  const notes = body.notes === undefined ? undefined : str(body.notes, 2000);
  if (status === undefined && notes === undefined) return fail("bad_request", 400);
  const now = new Date().toISOString();
  const r = await db
    .prepare("UPDATE leads SET status = COALESCE(?, status), notes = CASE WHEN ? THEN ? ELSE notes END, updated = ? WHERE id = ?")
    .bind(status ?? null, notes !== undefined ? 1 : 0, notes ?? null, now, id)
    .run();
  if (!r.meta.changes) return fail("not_found", 404);
  await adminLog(db, user.email, null, "lead_update", `${id}${status ? ` status=${status}` : ""}${notes !== undefined ? " notes" : ""}`).run();
  return json({ ok: true, updated: now });
}
