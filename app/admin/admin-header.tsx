import { PartyPopper } from "lucide-react";
import { SignOut } from "./sign-out";
import { Brand } from "../../components/brand";

const TABS = [
  { href: "/admin", label: "סקירה" },
  { href: "/admin/leads", label: "פניות" },
  { href: "/admin/users", label: "משתמשים" },
  { href: "/admin/billing", label: "מנויים וכסף" },
  { href: "/admin/settings", label: "הגדרות מערכת" },
];

/** The products, each with its logo and a short line on what it is for (the events club has no logo of its own). */
const PRODUCTS = [
  { key: "library", name: "ספריות", line: "השאלות, ספרים וכרטיס קורא", logo: "/library/mark.png" },
  { key: "travel", name: "Perkly Travel", line: "תיק לקוח, טיסות וכרטיס נסיעה", logo: "/travel/mark.png" },
  { key: "workshops", name: "Workshops", line: "חוגים: קבוצות, נוכחות ותשלומים", logo: "/workshops/mark.png" },
  { key: "evently", name: "Evently", line: "אירועים, מפת אולם וכרטיסים", logo: "/evently/mark.png" },
  { key: "clinic", name: "Perkly Clinic", line: "תורים, תזכורות וביקורות", logo: "/clinic/mark.png" },
  { key: "vet", name: "Perkly Vet", line: "תיק חיה, חיסונים ותזכורות", logo: "/vet/mark.png" },
  { key: "events", name: "מועדון אירועים", line: "אירועים לחברים והזמנת מקומות", logo: null },
];

/**
 * Top bar of the platform control center: the sections, and below them the products (logo, name and what it is for),
 * each leading to its page. Separate from the site: no link back to it.
 */
export function AdminHeader({ active }: { active: string }) {
  return (
    <header className="admin-top">
      <a className="skip-link" href="#main">דילוג לתוכן</a>
      <Brand />
      <span className="pill">מרכז שליטה</span>
      <nav className="admin-nav" aria-label="מרכז שליטה">
        {TABS.map((t) => (
          <a key={t.href} href={t.href} aria-current={active === t.href ? "page" : undefined}>{t.label}</a>
        ))}
      </nav>
      <SignOut />
      <nav className="admin-products" aria-label="מוצרים">
        {PRODUCTS.map((p) => {
          const href = `/admin/p/${p.key}`;
          return (
            <a key={p.key} href={href} aria-current={active === href ? "page" : undefined}>
              {p.logo
                // eslint-disable-next-line @next/next/no-img-element -- a static logo
                ? <img src={p.logo} alt="" width={34} height={34} />
                : <span className="admin-prod-icon" aria-hidden="true"><PartyPopper size={18} /></span>}
              <span><b>{p.name}</b><small>{p.line}</small></span>
            </a>
          );
        })}
      </nav>
    </header>
  );
}
