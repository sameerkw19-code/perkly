// The products that have their own screens and their own page in the control center: libraries, Perkly Travel,
// Perkly Workshops and Evently; and the events club card, which has a page but no screens of its own. Imports with
// .ts, so tests can load it.

export type ProductKey = "library" | "travel" | "workshops" | "evently" | "events";

export type Product = {
  key: ProductKey;
  /** The control center tab and page title. */
  name: string;
  /** One line under the title. */
  line: string;
  /** What one business of this product is called, and many of them. */
  unit: string;
  plural: string;
  /** The button that builds a new one. */
  newLabel: string;
  /** What its customers are called. */
  people: string;
  /** The product's own sign-in page, for the people who work in it. */
  login: string | null;
};

export const PRODUCTS: Record<ProductKey, Product> = {
  library: { key: "library", name: "ספריות", line: "Perkly for Libraries: הספרייה שלי, השאלות, ספרים, קוראים ותזכורות. ספריות משלמות מחוץ לאתר, לפי חוזה.", unit: "ספרייה", plural: "ספריות", newLabel: "ספרייה חדשה", people: "קוראים", login: "/library/login" },
  travel: { key: "travel", name: "Perkly Travel", line: "סוכנויות תיירות: כרטיס נסיעה בארנק לכל נוסע, קבצי כרטיסייה, תזכורות והודעות לקבוצה.", unit: "סוכנות", plural: "סוכנויות", newLabel: "סוכנות חדשה", people: "נוסעים", login: "/travel/login" },
  workshops: { key: "workshops", name: "Perkly Workshops", line: "חוגים, סדנאות וצהרונים: קבוצות עם לוח מפגשים, משתתפים, נוכחות, תשלומים, תזכורות והודעות לקבוצה.", unit: "עסק", plural: "עסקים", newLabel: "עסק חדש ב־Workshops", people: "משתתפים", login: "/workshops/login" },
  evently: { key: "evently", name: "Evently", line: "מארגני אירועים, מסיבות והופעות: אירועים, מפת אולם עם מקומות ממוספרים, דף מכירה, הזמנות ותשלומים, כרטיס בארנק וסריקה בכניסה.", unit: "מארגן", plural: "מארגנים", newLabel: "מארגן חדש ב־Evently", people: "כרטיסים", login: "/evently/login" },
  events: { key: "events", name: "מועדון אירועים", line: "עסקים עם כרטיס מועדון אירועים בלוח העסק: אירועים לחברים, הזמנות מקומות ורשימות המתנה.", unit: "עסק", plural: "עסקים", newLabel: "עסק חדש עם אירועים", people: "חברים", login: null },
};

export const PRODUCT_KEYS = Object.keys(PRODUCTS) as ProductKey[];

export function isProduct(program: string | null | undefined): program is ProductKey {
  return !!program && Object.hasOwn(PRODUCTS, program);
}

/**
 * Where Perkly (a platform admin) manages a business from the inside: the product's own screens for a library or an
 * agency, the business dashboard for everything else. The pages check the admin; `business` picks the business.
 */
export function deskHref(program: string, business: string, hash = ""): string {
  const b = encodeURIComponent(business);
  if (program === "library") return `/library?business=${b}${hash}`;
  if (program === "travel") return `/travel?business=${b}${hash}`;
  // The card's design is in the dashboard, which a workshops business opens only from the control center.
  if (program === "workshops") return hash === "#design" ? `/?business=${b}&from=admin${hash}` : `/workshops?business=${b}${hash}`;
  if (program === "evently") return `/evently?business=${b}${hash}`;
  return `/?business=${b}&from=admin${hash}`;
}
