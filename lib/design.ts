// Card design: shared by the editor (browser) and the server (validation before save/publish).
// A design only changes how a card looks. It never touches stamps, targets or eligibility.

/**
 * Languages a loyalty card can be shown in. The business picks its own list (Design.langs).
 * A language the business did not pick never appears on its card, editor or pass.
 */
export const CARD_LANGS = ["he", "ar", "en", "ru", "de", "fr"] as const;
export type Lang = (typeof CARD_LANGS)[number];

/**
 * Card languages offered in the editor: Hebrew, Arabic and English. Russian, German and French are kept in the code
 * and come back by adding them here. A language that is already on a card stays selectable until it is switched off.
 */
export const OFFERED_CARD_LANGS: Lang[] = ["he", "ar", "en"];
/** The library card and the events club also offer Arabic (their members and staff may read Arabic only). */
export const LIBRARY_CARD_LANGS: Lang[] = ["he", "ar", "en"];
/** Card types whose card, join page, messages and dashboard are in Arabic too. */
export function arabicProgram(program: string | null | undefined): boolean {
  return program === "library" || program === "events";
}

/** Right-to-left card languages. */
export function isRtl(l: Lang): boolean {
  return l === "he" || l === "ar";
}

/** Each card language written in its own script, for pickers. */
export const CARD_LANG_NAME: Record<Lang, string> = {
  he: "עברית", ar: "العربية", en: "English", ru: "Русский", de: "Deutsch", fr: "Français",
};

/** BCP-47 locale for dates on a card in this language. */
export const CARD_LOCALE: Record<Lang, string> = {
  he: "he-IL", ar: "ar", en: "en-GB", ru: "ru-RU", de: "de-DE", fr: "fr-FR",
};


export const STAMP_ICONS = [
  "coffee", "bean", "pizza", "burger", "hotdog", "icecream", "mojito", "beer", "shot", "cocktail", "sandwich",
  "croissant", "cake", "utensils", "scissors", "chair", "bag", "sparkle", "heart", "star",
  "laser", "leg", "zap", "feather",
] as const;
export type PresetIcon = (typeof STAMP_ICONS)[number];
/**
 * 3D stamp pictures, served from /stamps3d. A subscription feature.
 * From Fluent Emoji 3D (MIT, see public/stamps3d/LICENSE-fluentui-emoji.txt), except "coffeebean", drawn for Perkly.
 */
export const STAMP_3D = [
  "coffee", "coffeebean", "tea", "beer", "cocktail", "tropical", "bubbletea", "cup", "wine",
  "pizza", "burger", "sandwich", "taco", "fries", "sushi", "hotdog", "plate", "falafel",
  "croissant", "cake", "shortcake", "donut", "icecream", "cookie", "cupcake", "bagel",
  "scissors", "nails", "lipstick", "barber", "sparkles", "bouquet",
  "bags", "gift", "star", "heart", "glowstar", "crown", "gem", "paws",
] as const;
export type Stamp3D = `3d-${(typeof STAMP_3D)[number]}`;
export type StampIcon = PresetIcon | Stamp3D | "logo" | "image";

export function is3d(icon: string): icon is Stamp3D {
  return icon.startsWith("3d-") && (STAMP_3D as readonly string[]).includes(icon.slice(3));
}

/** The 3D picture for a stamp, or its faded version for a stamp not collected yet. */
export function stamp3dUrl(icon: Stamp3D, empty = false): string {
  return `/stamps3d/${icon.slice(3)}${empty ? "-empty" : ""}.png`;
}

/** The icon table in the editor: categories, each with flat icons and 3D pictures. */
export const ICON_GROUPS: { id: "drinks" | "food" | "sweets" | "beauty" | "laser" | "general"; flat: PresetIcon[]; d3: Stamp3D[] }[] = [
  { id: "drinks", flat: ["coffee", "bean", "mojito", "beer", "shot", "cocktail"], d3: ["3d-coffee", "3d-coffeebean", "3d-tea", "3d-beer", "3d-cocktail", "3d-tropical", "3d-bubbletea", "3d-cup", "3d-wine"] },
  { id: "food", flat: ["pizza", "burger", "hotdog", "sandwich", "utensils"], d3: ["3d-pizza", "3d-burger", "3d-sandwich", "3d-taco", "3d-fries", "3d-sushi", "3d-hotdog", "3d-plate", "3d-falafel"] },
  { id: "sweets", flat: ["croissant", "cake", "icecream"], d3: ["3d-croissant", "3d-cake", "3d-shortcake", "3d-donut", "3d-icecream", "3d-cookie", "3d-cupcake", "3d-bagel"] },
  { id: "beauty", flat: ["scissors", "chair", "sparkle"], d3: ["3d-scissors", "3d-nails", "3d-lipstick", "3d-barber", "3d-sparkles", "3d-bouquet"] },
  { id: "laser", flat: ["laser", "leg", "zap", "feather"], d3: [] },
  { id: "general", flat: ["bag", "heart", "star"], d3: ["3d-bags", "3d-gift", "3d-star", "3d-heart", "3d-glowstar", "3d-crown", "3d-gem", "3d-paws"] },
];
export type Layout = "gradient" | "solid" | "photo";
export type Texts = {
  title: string; subtitle: string; reward: string; gift: string; promo: string;
  /** Wallet notification after a stamp, and when a reward is reached. Empty: the default wording. */
  notify: string; notifyReward: string;
  /** Welcome message after joining, and the birthday greeting. Empty: the default wording. */
  welcome: string; birthday: string;
  /** "We miss you" to a customer who hasn't visited for MISS_YOU_DAYS. Empty: the default wording. */
  missYou: string;
  /** After a purchase on a balance card: thanks, what was earned and the balance. Empty: the default wording. */
  purchase: string;
};

/** Fonts a business can pick. All are free Google Fonts; "system" needs no download. */
export const FONTS = {
  system: { family: "Arial, 'Helvetica Neue', sans-serif", google: null, label: "Arial" },
  rubik: { family: "'Rubik', Arial, sans-serif", google: "Rubik:wght@400;500;700", label: "Rubik" },
  heebo: { family: "'Heebo', Arial, sans-serif", google: "Heebo:wght@400;500;700", label: "Heebo" },
  assistant: { family: "'Assistant', Arial, sans-serif", google: "Assistant:wght@400;600;800", label: "Assistant" },
  varela: { family: "'Varela Round', Arial, sans-serif", google: "Varela+Round", label: "Varela Round" },
  secular: { family: "'Secular One', Arial, sans-serif", google: "Secular+One", label: "Secular One" },
  frank: { family: "'Frank Ruhl Libre', Georgia, serif", google: "Frank+Ruhl+Libre:wght@400;500;700", label: "Frank Ruhl" },
  amatic: { family: "'Amatic SC', Arial, sans-serif", google: "Amatic+SC:wght@400;700", label: "Amatic" },
  cairo: { family: "'Cairo', Arial, sans-serif", google: "Cairo:wght@400;600;700", label: "Cairo" },
} as const;
export type FontId = keyof typeof FONTS;
export const GRADIENT_DIRS = ["down", "diag", "side", "radial"] as const;
export type GradientDir = (typeof GRADIENT_DIRS)[number];
export type Size = "s" | "m" | "l";

/** Free-form look settings. Changing them never affects stamps or rewards. */
export type CardLook = {
  /** Second gradient color. */
  bg2: string;
  dir: GradientDir;
  /** How strongly the background color covers a photo background, 0–90 (%). */
  overlay: number;
  font: FontId;
  text: Size;
  stamps: Size;
  /**
   * "classic": the usual look. "bright": filled stamps bright, empty ones dark. "icon": no circles, only the icon,
   * collected in the stamps color and empty in the text color (e.g. black and white on a red card). The last two are
   * subscription features.
   */
  stampStyle: "classic" | "bright" | "icon";
  /** How progress is shown: a row of stamps, or a pizza that gains a slice per stamp (subscription, up to 12 stamps). */
  progress: "stamps" | "pizza";
  /** Logo height on the web card, 60–200 (% of the normal size). */
  logoSize: number;
  /** "none": the logo as it is; "circle" / "square": on a white badge (good for logos with a white background). */
  logoFrame: LogoFrame;
  /** Show the card name next to the logo. */
  logoName: boolean;
};
export const LOGO_FRAMES = ["none", "circle", "square"] as const;
export type LogoFrame = (typeof LOGO_FRAMES)[number];

export function fontHref(font: FontId): string | null {
  const g = FONTS[font]?.google;
  return g ? `https://fonts.googleapis.com/css2?family=${g}&display=swap` : null;
}

/** Which scripts each font draws. Arial (system) has both Hebrew and Arabic on phones and computers. */
export const FONT_SCRIPTS: Record<FontId, { he: boolean; ar: boolean; cyr: boolean }> = {
  system: { he: true, ar: true, cyr: true }, rubik: { he: true, ar: true, cyr: true }, heebo: { he: true, ar: false, cyr: false },
  assistant: { he: true, ar: false, cyr: false }, varela: { he: true, ar: false, cyr: false }, secular: { he: true, ar: false, cyr: false },
  frank: { he: true, ar: false, cyr: false }, amatic: { he: true, ar: false, cyr: false }, cairo: { he: false, ar: true, cyr: false },
};

/**
 * A font for the card text in this language. If the chosen font has no Hebrew or no Arabic,
 * a matching font is added after it (Rubik for Hebrew, Cairo for Arabic), so letters never fall
 * back to a random system font and the card keeps a designed look in right-to-left languages.
 */
export function cardFont(font: FontId, lang: Lang): { family: string; extra: FontId | null } {
  const f = FONTS[font] ?? FONTS.system;
  const scripts = FONT_SCRIPTS[font] ?? FONT_SCRIPTS.system;
  const extra: FontId | null =
    lang === "ar" && !scripts.ar ? "cairo" : lang === "he" && !scripts.he ? "rubik" : lang === "ru" && !scripts.cyr ? "rubik" : null;
  if (!extra) return { family: f.family, extra: null };
  const [first, ...rest] = f.family.split(",");
  return { family: [first, FONTS[extra].family.split(",")[0], ...rest].join(",").replace(/,\s*/g, ", "), extra };
}

export type Design = {
  v: 1;
  layout: Layout;
  colors: { bg: string; fg: string; stamp: string };
  /** emptyImage: optional second picture for a stamp not earned yet (for example an outline). */
  stamp: { icon: StampIcon; image: string | null; emptyImage?: string | null };
  logo: string | null;
  hero: string | null;
  /** Wallet banner (Google Wallet hero image, Apple strip later). Falls back to the background image. */
  walletHero: string | null;
  /**
   * "image": the wallet banner is walletHero (or the background image).
   * "stamps": a banner drawn with the stamps, one picture per stamp count (subscription feature).
   */
  walletBanner: "image" | "stamps";
  /** Optional top-down photo of the business's own pizza for the pizza progress (otherwise a drawn pizza). */
  progressImage: string | null;
  /** For "stamps": picture ids for 0, 1, … target stamps, made by the editor when publishing. */
  walletStamps: string[];
  /** Apple Wallet strip: the stamp grid for 0, 1, … target stamps, made by the editor when publishing (every plan). */
  appleStamps: string[];
  /** Wallet logos made by the editor when publishing: the logo without its white background, trimmed
   *  (Apple Wallet), and the same centred in a square (Google Wallet's round logo). Null without a logo. */
  walletLogo?: string | null;
  googleLogo?: string | null;
  /** The square icon next to the card's phone notifications (Apple Wallet) and the round logo of the Google Wallet pass.
   *  Optional: without it the logo is used. */
  notifyIcon?: string | null;
  /** A phone notification (Google Wallet) after each stamp and when a reward is reached. Off unless the business turns it on. */
  walletNotify: boolean;
  /** A welcome notification right after the customer saves the card to Google Wallet. */
  walletWelcome: boolean;
  /** A birthday greeting on the customer's birthday (Apple and Google Wallet). */
  walletBirthday: boolean;
  /** The greeting waits for the staff: today's birthdays are listed for them, and they send each one. Else automatic. */
  birthdayApprove: boolean;
  /** On the customer's birthday, a reward is added to the card (valid BIRTHDAY_GIFT_DAYS days). */
  birthdayGift: boolean;
  /** "We miss you" to a customer who hasn't visited for MISS_YOU_DAYS (Apple and Google Wallet). Off unless turned on. */
  walletMissYou: boolean;
  /** After each purchase on a balance card: "thanks, you earned X for your next purchase" (Apple and Google Wallet). Off unless turned on. */
  walletPurchase: boolean;
  /** Languages the card is shown in, in card order. Set by the business; a language not listed never appears. */
  langs: Lang[];
  texts: Record<Lang, Texts>;
  showCustomerName: boolean;
  /** Show the card name on the card (web, Apple Wallet without a logo, Google Wallet's text block). Google still shows it as the program name at the top. */
  showTitle: boolean;
  look: CardLook;
};

export const LIMITS = { title: 40, subtitle: 40, reward: 80, gift: 14, promo: 60, notify: 120, notifyReward: 120, welcome: 120, birthday: 120, missYou: 120, purchase: 120 };
/** Days without a visit before the "we miss you" message. */
export const MISS_YOU_DAYS = 30;
export const BIRTHDAY_GIFT_DAYS = 7;
/** Longest special-day message a business can schedule. */
export const SPECIAL_MAX_TEXT = 160;
export const WALLET_LIMITS = { title: 24, reward: 36 };
export const IMAGE_MIN = { logo: 660, hero: 800, stamp: 120, wallet: 1032, icon: 660 };

export const PALETTES: Record<string, { bg: string; fg: string; stamp: string }> = {
  charcoal: { bg: "#1E1B2E", fg: "#FFFFFF", stamp: "#D9F493" },
  noir: { bg: "#000000", fg: "#FFFFFF", stamp: "#F5F5F5" },
  espresso: { bg: "#3A2A22", fg: "#F6EEE6", stamp: "#E8B66B" },
  night: { bg: "#14213D", fg: "#FFFFFF", stamp: "#FCA311" },
  tomato: { bg: "#8E1B12", fg: "#FFF4E6", stamp: "#FFC94A" },
  sage: { bg: "#E6EEE4", fg: "#1F3A2E", stamp: "#2F6B4F" },
  blush: { bg: "#FFE6EE", fg: "#4E1028", stamp: "#C2255C" },
  paper: { bg: "#FFFFFF", fg: "#1C1A29", stamp: "#7558E8" },
};

/** Ready-made gradients: background, second color, text, stamp. */
export const GRADIENTS: Record<string, { bg: string; bg2: string; fg: string; stamp: string }> = {
  forest: { bg: "#0E8A4F", bg2: "#043F2B", fg: "#FFFFFF", stamp: "#F4BF34" },
  ocean: { bg: "#1E5BD8", bg2: "#0B1F4D", fg: "#FFFFFF", stamp: "#7FE3FF" },
  sunset: { bg: "#FF7A59", bg2: "#B3264B", fg: "#FFFFFF", stamp: "#FFE08A" },
  berry: { bg: "#8E2DE2", bg2: "#3A0CA3", fg: "#FFFFFF", stamp: "#F9C6FF" },
  coffee: { bg: "#8A5A3C", bg2: "#2B1A12", fg: "#FFF4E8", stamp: "#E8B66B" },
  gold: { bg: "#2A2A2A", bg2: "#0D0D0D", fg: "#F5E6C4", stamp: "#D4A84B" },
  mint: { bg: "#D4FC79", bg2: "#96E6A1", fg: "#16351F", stamp: "#1F6B3A" },
  peach: { bg: "#FFE3D1", bg2: "#FFB6A3", fg: "#4A1E12", stamp: "#C2410C" },
};

const HEX = /^#[0-9a-fA-F]{6}$/;

/** Mixes a color toward black (amount 0..1). Used for a default second gradient color. */
export function darken(hex: string, amount = 0.35): string {
  const h = hex.replace("#", "");
  const c = [0, 2, 4].map((i) => Math.round(parseInt(h.slice(i, i + 2), 16) * (1 - amount)));
  return "#" + c.map((v) => v.toString(16).padStart(2, "0")).join("").toUpperCase();
}

export function defaultLook(bg: string): CardLook {
  return { bg2: darken(HEX.test(bg) ? bg : "#1E1B2E"), dir: "diag", overlay: 55, font: "system", text: "m", stamps: "m", stampStyle: "classic", progress: "stamps", logoSize: 100, logoFrame: "none", logoName: false };
}
const ASSET_ID = /^[0-9a-f-]{36}$/;

const GIFT: Record<Lang, string> = { he: "מתנה", ar: "مجاناً", en: "FREE", ru: "Подарок", de: "GRATIS", fr: "OFFERT" };

/**
 * Card languages in card order, without duplicates, and only the ones offered for now (OFFERED_CARD_LANGS).
 * A missing list means an older design: Hebrew, Arabic and English, which then leaves Hebrew and English.
 * Other languages stay in the stored texts and come back when they are offered again.
 */
// `library` is kept for older callers: every card type now offers Arabic when it is picked.
// eslint-disable-next-line @typescript-eslint/no-unused-vars
export function sanitizeLangs(input: unknown, library = false): Lang[] {
  // An old design without a list shows Hebrew and English: Arabic is never added to a card by itself.
  const picked = input === undefined || input === null ? ["he", "en"] : Array.isArray(input) ? input : [];
  const offered = OFFERED_CARD_LANGS;
  const langs = CARD_LANGS.filter((l) => picked.includes(l) && offered.includes(l));
  return langs.length ? langs : ["he"];
}

/** The language a card is shown in: the wanted one if the business picked it, otherwise its first language. */
export function cardLang(d: Design, wanted?: string | null): Lang {
  const langs: Lang[] = d.langs?.length ? d.langs : ["he"];
  return langs.find((l) => l === wanted) ?? langs[0];
}

/** `lang`: the card's language (English for businesses abroad). */
export function defaultDesign(b: { name: string; reward: string; color: string }, lang: Lang = "he"): Design {
  const t = (l: Lang): Texts => ({ title: b.name.slice(0, LIMITS.title), subtitle: "", reward: b.reward.slice(0, LIMITS.reward), gift: GIFT[l], promo: "", notify: "", notifyReward: "", welcome: "", birthday: "", missYou: "", purchase: "" });
  return {
    v: 1,
    layout: "gradient",
    colors: { bg: HEX.test(b.color) ? b.color : "#1E1B2E", fg: "#FFFFFF", stamp: "#D9F493" },
    stamp: { icon: "coffee", image: null },
    logo: null,
    hero: null,
    walletHero: null,
    walletBanner: "image",
    walletStamps: [],
    appleStamps: [],
    walletNotify: false,
    walletWelcome: false,
    walletBirthday: false,
    birthdayApprove: false,
    birthdayGift: false,
    walletMissYou: false,
    walletPurchase: false,
    progressImage: null,
    langs: [lang],
    texts: Object.fromEntries(CARD_LANGS.map((l) => [l, t(l)])) as Record<Lang, Texts>,
    showCustomerName: true,
    showTitle: true,
    look: defaultLook(HEX.test(b.color) ? b.color : "#1E1B2E"),
  };
}

function cleanText(v: unknown, max: number): string {
  return typeof v === "string" ? v.replace(/[\u0000-\u001f]/g, " ").trim().slice(0, max) : "";
}

/** Strict server-side cleanup. Returns null if the shape is wrong. Asset ownership is checked separately. */
/** `library`: the library card, which may also be in Arabic. */
export function sanitizeDesign(input: unknown, library = false): Design | null {
  if (!input || typeof input !== "object") return null;
  // Untrusted JSON: every field is checked below before use.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const d = input as any;
  const colors = d.colors ?? {};
  if (![colors.bg, colors.fg, colors.stamp].every((c) => typeof c === "string" && HEX.test(c))) return null;
  const icon = d.stamp?.icon;
  if (!(STAMP_ICONS as readonly string[]).includes(icon) && !(typeof icon === "string" && is3d(icon)) && icon !== "logo" && icon !== "image") return null;
  const asset = (v: unknown) => (typeof v === "string" && ASSET_ID.test(v) ? v : null);
  const texts = {} as Record<Lang, Texts>;
  for (const l of CARD_LANGS) {
    const t = d.texts?.[l] ?? {};
    texts[l] = {
      title: cleanText(t.title, LIMITS.title),
      subtitle: cleanText(t.subtitle, LIMITS.subtitle),
      reward: cleanText(t.reward, LIMITS.reward),
      gift: cleanText(t.gift, LIMITS.gift),
      promo: cleanText(t.promo, LIMITS.promo),
      notify: cleanText(t.notify, LIMITS.notify),
      notifyReward: cleanText(t.notifyReward, LIMITS.notifyReward),
      welcome: cleanText(t.welcome, LIMITS.welcome),
      birthday: cleanText(t.birthday, LIMITS.birthday),
      missYou: cleanText(t.missYou, LIMITS.missYou),
      purchase: cleanText(t.purchase, LIMITS.purchase),
    };
  }
  return {
    v: 1,
    layout: ["gradient", "solid", "photo"].includes(d.layout) ? d.layout : "gradient",
    colors: { bg: colors.bg.toUpperCase(), fg: colors.fg.toUpperCase(), stamp: colors.stamp.toUpperCase() },
    stamp: { icon, image: asset(d.stamp?.image), emptyImage: asset(d.stamp?.emptyImage) },
    logo: asset(d.logo),
    hero: asset(d.hero),
    walletHero: asset(d.walletHero),
    walletBanner: d.walletBanner === "stamps" ? "stamps" : "image",
    walletStamps: walletStampIds(d.walletStamps),
    appleStamps: walletStampIds(d.appleStamps),
    walletLogo: asset(d.walletLogo),
    googleLogo: asset(d.googleLogo),
    notifyIcon: asset(d.notifyIcon),
    walletNotify: d.walletNotify === true,
    walletWelcome: d.walletWelcome === true,
    walletBirthday: d.walletBirthday === true,
    birthdayApprove: d.birthdayApprove === true,
    birthdayGift: d.birthdayGift === true,
    walletMissYou: d.walletMissYou === true,
    walletPurchase: d.walletPurchase === true,
    progressImage: asset(d.progressImage),
    langs: sanitizeLangs(d.langs, library),
    texts,
    showCustomerName: d.showCustomerName !== false,
    showTitle: d.showTitle !== false,
    look: sanitizeLook(d.look, colors.bg.toUpperCase()),
  };
}

/** Older designs have no look: fill defaults. Unknown values fall back, never fail. */
function sanitizeLook(input: unknown, bg: string): CardLook {
  const base = defaultLook(bg);
  if (!input || typeof input !== "object") return base;
  // Untrusted JSON: every field is checked below before use.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const l = input as any;
  const size = (v: unknown, fb: Size): Size => (v === "s" || v === "m" || v === "l" ? v : fb);
  const overlay = Number(l.overlay);
  const logoSize = Number(l.logoSize);
  return {
    bg2: typeof l.bg2 === "string" && HEX.test(l.bg2) ? l.bg2.toUpperCase() : base.bg2,
    dir: (GRADIENT_DIRS as readonly string[]).includes(l.dir) ? l.dir : base.dir,
    overlay: Number.isFinite(overlay) ? Math.max(0, Math.min(90, Math.round(overlay / 5) * 5)) : base.overlay,
    font: typeof l.font === "string" && Object.prototype.hasOwnProperty.call(FONTS, l.font) ? (l.font as FontId) : base.font,
    text: size(l.text, base.text),
    stamps: size(l.stamps, base.stamps),
    stampStyle: l.stampStyle === "bright" || l.stampStyle === "icon" ? l.stampStyle : "classic",
    progress: l.progress === "pizza" ? "pizza" : "stamps",
    logoSize: Number.isFinite(logoSize) ? Math.max(60, Math.min(200, Math.round(logoSize / 10) * 10)) : base.logoSize,
    logoFrame: (LOGO_FRAMES as readonly string[]).includes(l.logoFrame) ? l.logoFrame : base.logoFrame,
    logoName: l.logoName === true,
  };
}

export function assetIds(d: Design): string[] {
  return [d.logo, d.hero, d.walletHero, d.stamp.image, d.stamp.emptyImage, d.progressImage, ...d.walletStamps, ...d.appleStamps, d.walletLogo, d.googleLogo, d.notifyIcon].filter((x): x is string => !!x);
}

/** Most stamps a card can have (see validTarget), so at most 31 banner pictures (0 to 30 stamps). */
export const MAX_WALLET_STAMPS = 31;

/** The stamp banner pictures, all or nothing: one bad id drops the whole set (the index is the stamp count). */
function walletStampIds(input: unknown): string[] {
  if (!Array.isArray(input) || input.length > MAX_WALLET_STAMPS) return [];
  const ok = input.every((v) => typeof v === "string" && ASSET_ID.test(v));
  return ok ? (input as string[]) : [];
}

/** The banner picture for a pass with this many stamps, or null when the set does not match the target. */
/** The Apple Wallet stamp grid picture for this many stamps, or null when the editor has not made the set. */
export function appleStampPicture(d: Design, stamps: number, target: number): string | null {
  if (d.appleStamps.length !== target + 1) return null;
  return d.appleStamps[Math.max(0, Math.min(target, stamps))] ?? null;
}

export function walletStampPicture(d: Design, stamps: number, target: number): string | null {
  if (d.walletBanner !== "stamps" || d.walletStamps.length !== target + 1) return null;
  return d.walletStamps[Math.max(0, Math.min(target, stamps))] ?? null;
}

// ---- Readability checks (WCAG contrast) ----
function rgb(hex: string) {
  const h = hex.replace("#", "");
  return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16));
}
function luminance(hex: string) {
  const [r, g, b] = rgb(hex).map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
export function contrast(a: string, b: string): number {
  const x = luminance(a), y = luminance(b);
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}
/** Black or white, whichever reads better on the given color. */
export function onColor(hex: string): string {
  return contrast(hex, "#111111") >= contrast(hex, "#FFFFFF") ? "#111111" : "#FFFFFF";
}

export type Check = { level: "ok" | "warn" | "bad" | "info"; key: string; vars?: Record<string, string | number> };
export type AssetMeta = { id: string; width: number; height: number };

/**
 * Checks shown in the editor. The server refuses to publish while any check is "bad".
 * `card`: what the kind of card uses (lib/program-fields.ts). A card without stamps skips the stamp checks, and one
 * without a reward (a balance card, a library) doesn't need the reward text.
 */
export function designChecks(d: Design, assets: AssetMeta[], card: { stamps?: boolean; reward?: boolean } = {}): Check[] {
  const usesStamps = card.stamps !== false;
  const usesReward = card.reward !== false;
  const out: Check[] = [];
  // With a gradient the text sits on both colors, so the weaker one counts.
  const backs = d.layout === "gradient" ? [d.colors.bg, d.look.bg2] : [d.colors.bg];
  const text = Math.min(...backs.map((b) => contrast(d.colors.fg, b)));
  out.push({ level: text >= 4.5 ? "ok" : text >= 3 ? "warn" : "bad", key: text >= 4.5 ? "chkTextOk" : text >= 3 ? "chkTextWarn" : "chkTextBad", vars: { r: text.toFixed(1) } });
  const stamp = Math.min(...backs.map((b) => contrast(d.colors.stamp, b)));
  if (usesStamps) out.push({ level: stamp >= 3 ? "ok" : stamp >= 1.6 ? "warn" : "bad", key: stamp >= 3 ? "chkStampOk" : "chkStampWarn", vars: { r: stamp.toFixed(1) } });

  const meta = (id: string | null) => (id ? assets.find((a) => a.id === id) : undefined);
  const logo = meta(d.logo);
  if (!d.logo) out.push({ level: "info", key: "chkNoLogo" });
  else if (!logo) out.push({ level: "bad", key: "chkMissingImage" });
  else {
    if (Math.min(logo.width, logo.height) < IMAGE_MIN.logo) out.push({ level: "warn", key: "chkLogoSmall", vars: { w: logo.width, h: logo.height } });
    if (Math.abs(logo.width - logo.height) > logo.width * 0.05) out.push({ level: "warn", key: "chkLogoSquare" });
    if (Math.min(logo.width, logo.height) >= IMAGE_MIN.logo && Math.abs(logo.width - logo.height) <= logo.width * 0.05) out.push({ level: "ok", key: "chkLogoOk" });
  }
  const hero = meta(d.hero);
  if (d.hero && !hero) out.push({ level: "bad", key: "chkMissingImage" });
  else if (hero) out.push(hero.width < IMAGE_MIN.hero ? { level: "warn", key: "chkHeroSmall", vars: { w: hero.width } } : { level: "ok", key: "chkHeroOk" });
  if (d.layout === "photo" && !d.hero) out.push({ level: "bad", key: "chkPhotoNeedsImage" });
  const wallet = meta(d.walletHero);
  if (d.walletHero && !wallet) out.push({ level: "bad", key: "chkMissingImage" });
  else if (wallet && wallet.width < IMAGE_MIN.wallet) out.push({ level: "warn", key: "chkWalletSmall", vars: { w: wallet.width } });
  if (usesStamps && d.stamp.icon === "logo" && !d.logo) out.push({ level: "bad", key: "chkStampLogoMissing" });
  if (usesStamps && d.stamp.icon === "image") {
    const img = meta(d.stamp.image);
    if (!img) out.push({ level: "bad", key: "chkStampImageMissing" });
    else if (Math.min(img.width, img.height) < IMAGE_MIN.stamp) out.push({ level: "warn", key: "chkStampImageSmall" });
  }

  // Only the languages the business picked are checked. Other languages are not shown anywhere.
  const langs = d.langs;
  const missing = langs.filter((l) => !d.texts[l].title || (usesReward && !d.texts[l].reward));
  if (missing.length) for (const l of missing) out.push({ level: "bad", key: "chkMissingText", vars: { l } });
  else out.push({ level: "ok", key: "chkAllLangs" });
  if (langs.some((l) => d.texts[l].title.length > WALLET_LIMITS.title || d.texts[l].reward.length > WALLET_LIMITS.reward)) {
    out.push({ level: "warn", key: "chkLongForWallet" });
  }
  // Texts in other languages that are still the Hebrew ones: customers who read that language see Hebrew.
  const HEBREW = /[\u0590-\u05FF]/;
  for (const l of langs.filter((x) => x !== "he")) {
    if (HEBREW.test(d.texts[l].reward) || HEBREW.test(d.texts[l].subtitle) || HEBREW.test(d.texts[l].gift)) out.push({ level: "warn", key: "chkNotTranslated", vars: { l } });
  }
  if (d.layout !== "solid" || d.look.font !== "system") out.push({ level: "info", key: "chkWalletLook" });
  return out;
}

export function textsFor(d: Design, lang: Lang): Texts {
  const l = cardLang(d, lang);
  const first = d.texts[d.langs[0]];
  const pick = (k: keyof Texts) => d.texts[l][k] || first[k];
  // Title and reward always show something; the subtitle and the optional message may stay empty
  // (an empty subtitle must not repeat the title). The message never falls back to another language.
  return {
    title: pick("title"),
    subtitle: pick("subtitle"),
    reward: pick("reward") || first.title,
    gift: pick("gift"),
    promo: d.texts[l].promo ?? "",
    notify: d.texts[l].notify ?? "",
    notifyReward: d.texts[l].notifyReward ?? "",
    welcome: d.texts[l].welcome ?? "",
    birthday: d.texts[l].birthday ?? "",
    missYou: d.texts[l].missYou ?? "",
    purchase: d.texts[l].purchase ?? "",
  };
}

/** What happened on the card (or what day it is), for the phone notification. */
export type StampNotice =
  | { kind: "stamp"; added: number; left: number; name: string }
  | { kind: "reward"; name: string }
  /** `program`: the kind of card, so the default wording fits it (a library, an appointment, a class...). */
  | { kind: "welcome"; name: string; program?: string }
  | { kind: "birthday"; name: string; gift: boolean }
  | { kind: "missyou"; name: string; program?: string }
  /** A message the business scheduled for a special day; `text` is its own wording. */
  | { kind: "special"; name: string; text: string }
  /** A purchase on a balance card: `earned` and `balance` are already written as money ("₪4.50"). */
  | { kind: "purchase"; name: string; earned: string; balance: string };

/** Whether the business turned on this kind of notification. Special days are always sent: the business scheduled them. */
export function noticeOn(d: Design, kind: StampNotice["kind"]): boolean {
  if (kind === "stamp" || kind === "reward") return d.walletNotify;
  if (kind === "welcome") return d.walletWelcome;
  if (kind === "birthday") return d.walletBirthday;
  if (kind === "missyou") return d.walletMissYou;
  if (kind === "purchase") return d.walletPurchase;
  return true;
}

const WELCOME_DEFAULTS: Record<Lang, string> = {
  he: "ברוכים הבאים ל{business}, {name}! כל קנייה מקרבת אותך ל: {reward}",
  ar: "أهلاً بك في {business}، {name}! كل شراء يقرّبك من: {reward}",
  en: "Welcome to {business}, {name}! Every visit brings you closer to: {reward}",
  ru: "Добро пожаловать в {business}, {name}! Каждая покупка приближает вас к: {reward}",
  de: "Willkommen bei {business}, {name}! Jeder Einkauf bringt dich näher zu: {reward}",
  fr: "Bienvenue chez {business}, {name} ! Chaque achat vous rapproche de : {reward}",
};
const BIRTHDAY_DEFAULTS: Record<Lang, { plain: string; gift: string }> = {
  he: { plain: "מזל טוב {name}! 🎂 כל הצוות של {business} מאחל לך יום הולדת שמח", gift: "מזל טוב {name}! 🎂 לכבוד יום ההולדת מחכה לך מתנה ב{business}: {reward}" },
  ar: { plain: "عيد ميلاد سعيد {name}! 🎂 فريق {business} يتمنى لك يوماً جميلاً", gift: "عيد ميلاد سعيد {name}! 🎂 بمناسبة عيد ميلادك تنتظرك هدية في {business}: {reward}" },
  en: { plain: "Happy birthday {name}! 🎂 Everyone at {business} wishes you a great day", gift: "Happy birthday {name}! 🎂 A birthday gift is waiting for you at {business}: {reward}" },
  ru: { plain: "С днём рождения, {name}! 🎂 Команда {business} поздравляет вас", gift: "С днём рождения, {name}! 🎂 Вас ждёт подарок в {business}: {reward}" },
  de: { plain: "Alles Gute zum Geburtstag, {name}! 🎂 Dein Team von {business}", gift: "Alles Gute zum Geburtstag, {name}! 🎂 Bei {business} wartet ein Geschenk auf dich: {reward}" },
  fr: { plain: "Joyeux anniversaire {name} ! 🎂 Toute l'équipe de {business} vous le souhaite", gift: "Joyeux anniversaire {name} ! 🎂 Un cadeau vous attend chez {business} : {reward}" },
};

const MISS_YOU_DEFAULTS: Record<Lang, string> = {
  he: "התגעגענו אליך {name}! 💜 מחכים לך ב{business}. כל ביקור מקרב אותך ל: {reward}",
  ar: "اشتقنا لك {name}! 💜 ننتظرك في {business}. كل زيارة تقرّبك من: {reward}",
  en: "We miss you, {name}! 💜 Come back to {business}: every visit brings you closer to {reward}",
  ru: "Мы скучаем, {name}! 💜 Ждём вас в {business}. Каждый визит приближает к: {reward}",
  de: "Wir vermissen dich, {name}! 💜 Komm wieder zu {business}: jeder Besuch bringt dich näher zu {reward}",
  fr: "Vous nous manquez, {name} ! 💜 Revenez chez {business} : chaque visite vous rapproche de {reward}",
};

/**
 * The welcome and "we miss you" wording for each kind of card (Hebrew, Arabic, English), when it isn't a stamps card:
 * a library speaks of books, an appointments card of the next appointment, a class of the next session. The stamps
 * wording ("every purchase brings you closer to...") stays for the stamps and average cards, and the other languages.
 */
type ByLang = { he: string; ar: string; en: string };
const PROGRAM_NOTICES: Record<string, { welcome: ByLang; missyou: ByLang }> = {
  cashback: {
    welcome: { he: "ברוכים הבאים ל{business}, {name}! מכל קנייה חוזר לך חלק ליתרה בכרטיס", ar: "أهلاً بك في {business}، {name}! من كل شراء يعود لك جزء إلى رصيد البطاقة", en: "Welcome to {business}, {name}! Part of every purchase comes back to your card's balance" },
    missyou: { he: "התגעגענו אליך {name}! 💜 היתרה שלך ב{business} מחכה לך", ar: "اشتقنا لك {name}! 💜 رصيدك في {business} بانتظارك", en: "We miss you, {name}! 💜 Your balance at {business} is waiting for you" },
  },
  appointments: {
    welcome: { he: "ברוכים הבאים ל{business}, {name}! התור הבא שלך יופיע בכרטיס, עם תזכורת לפני", ar: "أهلاً بك في {business}، {name}! سيظهر موعدك القادم في البطاقة، مع تذكير قبله", en: "Welcome to {business}, {name}! Your next appointment shows on the card, with a reminder before it" },
    missyou: { he: "התגעגענו אליך {name}! 💜 אולי הגיע הזמן לקבוע תור ב{business}?", ar: "اشتقنا لك {name}! 💜 ربما حان وقت حجز موعد في {business}؟", en: "We miss you, {name}! 💜 Time to book your next appointment at {business}?" },
  },
  library: {
    welcome: { he: "ברוכים הבאים ל{business}, {name}! 📚 הספרים שלך ותאריכי ההחזרה יופיעו בכרטיס", ar: "أهلاً بك في {business}، {name}! 📚 ستظهر كتبك ومواعيد إرجاعها في البطاقة", en: "Welcome to {business}, {name}! 📚 Your books and their return dates show on the card" },
    missyou: { he: "{name}, מזמן לא ביקרת ב{business} 📚 ספרים חדשים מחכים לך", ar: "{name}، لم تزرنا منذ مدة في {business} 📚 كتب جديدة بانتظارك", en: "{name}, it's been a while since your last visit to {business} 📚 New books are waiting for you" },
  },
  pass: {
    welcome: { he: "ברוכים הבאים ל{business}, {name}! הכניסות שנשארו לך בכרטיסייה יופיעו בכרטיס", ar: "أهلاً بك في {business}، {name}! ستظهر الدخولات المتبقية في البطاقة", en: "Welcome to {business}, {name}! The entries left on your pass show on the card" },
    missyou: { he: "התגעגענו אליך {name}! 💜 עוד יש לך כניסות בכרטיסייה של {business}", ar: "اشتقنا لك {name}! 💜 ما زالت لديك دخولات في بطاقة {business}", en: "We miss you, {name}! 💜 You still have entries on your {business} pass" },
  },
  entry: {
    welcome: { he: "ברוכים הבאים ל{business}, {name}! המנוי והכניסות שלך בכרטיס. מציגים אותו בכניסה", ar: "أهلاً بك في {business}، {name}! اشتراكك ودخولاتك في البطاقة. اعرضها عند الدخول", en: "Welcome to {business}, {name}! Your membership and entries are on the card. Show it at the entrance" },
    missyou: { he: "התגעגענו אליך {name}! 💜 מחכים לך ב{business}", ar: "اشتقنا لك {name}! 💜 ننتظرك في {business}", en: "We miss you, {name}! 💜 See you soon at {business}" },
  },
  gift: {
    welcome: { he: "{name}, כרטיס המתנה של {business} בארנק שלך 🎁 היתרה מופיעה בכרטיס", ar: "{name}، بطاقة هدية {business} في محفظتك 🎁 الرصيد يظهر في البطاقة", en: "{name}, your {business} gift card is in your wallet 🎁 The balance shows on the card" },
    missyou: { he: "{name}, כרטיס המתנה שלך ב{business} עוד מחכה לך 🎁", ar: "{name}، بطاقة هديتك في {business} ما زالت بانتظارك 🎁", en: "{name}, your {business} gift card is still waiting for you 🎁" },
  },
  club: {
    welcome: { he: "ברוכים הבאים למועדון של {business}, {name}! ההטבה שלך: {reward}", ar: "أهلاً بك في نادي {business}، {name}! ميزتك: {reward}", en: "Welcome to the {business} club, {name}! Your benefit: {reward}" },
    missyou: { he: "התגעגענו אליך {name}! 💜 ההטבה שלך ב{business} מחכה לך: {reward}", ar: "اشتقنا لك {name}! 💜 ميزتك في {business} بانتظارك: {reward}", en: "We miss you, {name}! 💜 Your benefit at {business} is waiting: {reward}" },
  },
  service: {
    welcome: { he: "ברוכים הבאים ל{business}, {name}! מועד הטיפול הבא יופיע בכרטיס, עם תזכורת לפני", ar: "أهلاً بك في {business}، {name}! سيظهر موعد الخدمة القادمة في البطاقة، مع تذكير قبله", en: "Welcome to {business}, {name}! Your next service date shows on the card, with a reminder before it" },
    missyou: { he: "{name}, מזמן לא ראינו אותך ב{business}. אולי הגיע הזמן לטיפול?", ar: "{name}، لم نرك منذ مدة في {business}. ربما حان وقت الخدمة؟", en: "{name}, we haven't seen you at {business} for a while. Time for a service?" },
  },
  coupon: {
    welcome: { he: "{name}, השובר של {business} בארנק שלך: {reward}", ar: "{name}، قسيمة {business} في محفظتك: {reward}", en: "{name}, your {business} coupon is in your wallet: {reward}" },
    missyou: { he: "{name}, השובר שלך ב{business} עוד מחכה לך: {reward}", ar: "{name}، قسيمتك في {business} ما زالت بانتظارك: {reward}", en: "{name}, your {business} coupon is still waiting: {reward}" },
  },
  events: {
    welcome: { he: "ברוכים הבאים למועדון האירועים של {business}, {name}! 🎉 האירועים הקרובים וההרשמה שלך בכרטיס", ar: "أهلاً بك في نادي فعاليات {business}، {name}! 🎉 الفعاليات القادمة وحجزك في البطاقة", en: "Welcome to the {business} events club, {name}! 🎉 Upcoming events and your booking are on the card" },
    missyou: { he: "{name}, יש אירועים חדשים ב{business} 🎉 מוזמנים להירשם מהכרטיס", ar: "{name}، هناك فعاليات جديدة في {business} 🎉 يمكنك الحجز من البطاقة", en: "{name}, there are new events at {business} 🎉 Book from your card" },
  },
  workshops: {
    welcome: { he: "ברוכים הבאים ל{business}, {name}! המפגש הבא, הנוכחות ומועד התשלום יופיעו בכרטיס", ar: "أهلاً بك في {business}، {name}! اللقاء القادم والحضور وموعد الدفع في البطاقة", en: "Welcome to {business}, {name}! The next session, attendance and payment date show on the card" },
    missyou: { he: "{name}, התגעגענו אליך ב{business}! 💜 נתראה במפגש הבא", ar: "{name}، اشتقنا لك في {business}! 💜 نراك في اللقاء القادم", en: "{name}, we miss you at {business}! 💜 See you at the next session" },
  },
  travel: {
    welcome: { he: "{name}, כרטיס הנסיעה מ{business} בארנק שלך ✈️ הטיסה, התאריכים והפרטים בכרטיס", ar: "{name}، بطاقة رحلتك من {business} في محفظتك ✈️ الرحلة والتواريخ والتفاصيل في البطاقة", en: "{name}, your trip card from {business} is in your wallet ✈️ The flight, dates and details are on the card" },
    missyou: { he: "{name}, נשמח לתכנן איתך את הנסיעה הבאה ב{business} ✈️", ar: "{name}، يسعدنا التخطيط لرحلتك القادمة مع {business} ✈️", en: "{name}, we'd love to plan your next trip at {business} ✈️" },
  },
};
// The class attendance card (before Perkly Workshops) speaks as Workshops.
PROGRAM_NOTICES.attendance = PROGRAM_NOTICES.workshops;

/** The default wording for welcome, birthday and "we miss you" messages (shown greyed out in the editor), for the kind of card. */
export function noticeDefault(lang: Lang, kind: "welcome" | "birthday" | "missyou", gift = false, program?: string | null): string {
  if (kind !== "birthday") {
    const own = program && (lang === "he" || lang === "ar" || lang === "en") ? PROGRAM_NOTICES[program]?.[kind] : undefined;
    if (own) return own[lang as "he" | "ar" | "en"];
  }
  if (kind === "missyou") return MISS_YOU_DEFAULTS[lang] ?? MISS_YOU_DEFAULTS.en;
  return kind === "welcome" ? (WELCOME_DEFAULTS[lang] ?? WELCOME_DEFAULTS.en) : (BIRTHDAY_DEFAULTS[lang] ?? BIRTHDAY_DEFAULTS.en)[gift ? "gift" : "plain"];
}

/** Default notification wording. {added}, {left}, {reward}, {business} and {name} are filled in. */
export const NOTICE_DEFAULTS: Record<Lang, { one: string; many: string; reward: string }> = {
  he: { one: "תודה שקנית ב{business}! נוספה לך חותמת, נשארו עוד {left} עד: {reward}", many: "תודה שקנית ב{business}! נוספו לך {added} חותמות, נשארו עוד {left} עד: {reward}", reward: "🎉 הגעת להטבה ב{business}: {reward}! אפשר לממש בביקור הבא" },
  ar: { one: "شكراً لشرائك من {business}! أُضيف لك ختم، باقٍ {left} حتى: {reward}", many: "شكراً لشرائك من {business}! أُضيفت لك {added} أختام، باقٍ {left} حتى: {reward}", reward: "🎉 حصلت على مكافأة من {business}: {reward}! استخدمها في زيارتك القادمة" },
  en: { one: "Thanks for visiting {business}! 1 stamp added, {left} more to: {reward}", many: "Thanks for visiting {business}! {added} stamps added, {left} more to: {reward}", reward: "🎉 You've earned a reward at {business}: {reward}! Redeem it on your next visit" },
  ru: { one: "Спасибо за покупку в {business}! Добавлен штамп, осталось {left} до: {reward}", many: "Спасибо за покупку в {business}! Добавлено штампов: {added}, осталось {left} до: {reward}", reward: "🎉 Награда в {business}: {reward}! Получите её при следующем визите" },
  de: { one: "Danke für deinen Einkauf bei {business}! Stempel hinzugefügt, noch {left} bis: {reward}", many: "Danke für deinen Einkauf bei {business}! {added} Stempel hinzugefügt, noch {left} bis: {reward}", reward: "🎉 Prämie bei {business}: {reward}! Einlösbar beim nächsten Besuch" },
  fr: { one: "Merci pour votre achat chez {business} ! Tampon ajouté, plus que {left} avant : {reward}", many: "Merci pour votre achat chez {business} ! {added} tampons ajoutés, plus que {left} avant : {reward}", reward: "🎉 Récompense chez {business} : {reward} ! À utiliser lors de votre prochaine visite" },
};

/** Default wording after a purchase on a balance card. {earned} and {balance} are filled in as money. */
export const PURCHASE_DEFAULTS: Record<Lang, string> = {
  he: "תודה שקנית ב{business}! צברת {earned} לקנייה הבאה. היתרה שלך: {balance}",
  ar: "شكراً لشرائك من {business}! جمعت {earned} للشراء القادم. رصيدك: {balance}",
  en: "Thanks for shopping at {business}! You earned {earned} for your next purchase. Your balance: {balance}",
  ru: "Спасибо за покупку в {business}! Вы накопили {earned} на следующую покупку. Баланс: {balance}",
  de: "Danke für deinen Einkauf bei {business}! Du hast {earned} für den nächsten Einkauf gesammelt. Guthaben: {balance}",
  fr: "Merci pour votre achat chez {business} ! Vous avez cumulé {earned} pour votre prochain achat. Solde : {balance}",
};

/** The notification text in one language: the business's own wording, or the default. */
export function noticeText(texts: Texts, lang: Lang, notice: StampNotice): string {
  const d = NOTICE_DEFAULTS[lang] ?? NOTICE_DEFAULTS.en;
  const template =
    notice.kind === "reward" ? texts.notifyReward || d.reward
    : notice.kind === "welcome" ? texts.welcome || noticeDefault(lang, "welcome", false, notice.program)
    : notice.kind === "birthday" ? texts.birthday || noticeDefault(lang, "birthday", notice.gift)
    : notice.kind === "missyou" ? texts.missYou || noticeDefault(lang, "missyou", false, notice.program)
    : notice.kind === "special" ? notice.text
    : notice.kind === "purchase" ? texts.purchase || (PURCHASE_DEFAULTS[lang] ?? PURCHASE_DEFAULTS.en)
    : texts.notify || (notice.added === 1 ? d.one : d.many);
  const name = notice.name.trim().split(/\s+/)[0] ?? "";
  const vars: Record<string, string> = {
    added: notice.kind === "stamp" ? String(notice.added) : "",
    left: notice.kind === "stamp" ? String(notice.left) : "0",
    reward: texts.reward,
    business: texts.title,
    name,
    earned: notice.kind === "purchase" ? notice.earned : "",
    balance: notice.kind === "purchase" ? notice.balance : "",
  };
  return template
    .replace(/\{(added|left|reward|business|name|earned|balance)\}/g, (_, k: string) => vars[k])
    .replace(/\s+([,،!.])/g, "$1")
    .replace(/([,،])(?=[!.])/g, "")
    .replace(/^[,،]\s*/, "")
    .replace(/\s{2,}/g, " ")
    .trim()
    .slice(0, 200);
}

export function assetUrl(id: string | null): string | null {
  return id ? `/api/asset/${id}` : null;
}
