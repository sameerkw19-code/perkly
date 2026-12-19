import { SignOut } from "./sign-out";
import { Brand } from "../../components/brand";

const TABS = [
  { href: "/admin", label: "סקירה" },
  { href: "/admin/p/library", label: "ספריות" },
  { href: "/admin/p/travel", label: "Perkly Travel" },
  { href: "/admin/p/workshops", label: "Workshops" },
  { href: "/admin/p/evently", label: "Evently" },
  { href: "/admin/p/clinic", label: "Clinic" },
  { href: "/admin/p/vet", label: "Vet" },
  { href: "/admin/p/events", label: "מועדון אירועים" },
  { href: "/admin/leads", label: "פניות" },
  { href: "/admin/users", label: "משתמשים" },
  { href: "/admin/billing", label: "מנויים וכסף" },
  { href: "/admin/settings", label: "הגדרות מערכת" },
];

/** Top bar of the platform control center, with section tabs. Separate from the site: no link back to it. */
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
    </header>
  );
}
