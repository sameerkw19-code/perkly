import { AdminHeader } from "../admin-header";
import { requireAdminPage } from "../../../lib/server/admin";
import NewBusinessForm from "./new-business-form";
import ImportBusiness from "./import-business";
import { isProduct } from "../../../lib/products";

export const dynamic = "force-dynamic";
export const metadata = { robots: { index: false }, title: "Perkly · בניית עסק חדש" };

// Perkly builds a business for a client: the details and the starting card here, then the design screen.
// The business starts under the admin's account, with a free setup period; the client takes it over with an owner link.
export default async function NewBusinessPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requireAdminPage();
  const asked = (await searchParams).program;
  // From a product page in the control center: that product is already picked.
  const program = typeof asked === "string" && isProduct(asked) ? asked : undefined;
  return (
    <div className="admin" dir="rtl">
      <AdminHeader active={program ? `/admin/p/${program}` : "/admin"} />
      <main id="main" tabIndex={-1}>
        <h1>בניית עסק חדש</h1>
        <p className="muted">ממלאים את פרטי העסק, ומשם עוברים ישר לעיצוב הכרטיס. כשהכרטיס מוכן, שולחים לבעל העסק קישור אישי מדף העסק, והוא פותח חשבון ומקבל את העסק.</p>
        <NewBusinessForm startProgram={program} />
        <ImportBusiness />
      </main>
    </div>
  );
}
