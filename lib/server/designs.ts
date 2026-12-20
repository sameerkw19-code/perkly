import { arabicProgram, assetIds, cardLang, defaultDesign, noticeOn, noticeText, sanitizeDesign, textsFor, walletStampPicture, type AssetMeta, type Design, type Lang, type StampNotice } from "../design";
import { parseSocial, passLinks } from "../social";

/** Google Wallet language tags for each card language. */
export const GOOGLE_TAG: Record<Lang, string> = { he: "he", ar: "ar", en: "en-US", ru: "ru", de: "de", fr: "fr" };

/** Heading of the pass text block when the business hides the card name. */
const REWARD_LABEL: Record<Lang, string> = { he: "ההטבה", ar: "المكافأة", en: "Reward", ru: "Награда", de: "Prämie", fr: "Récompense" };

type BusinessLike = { id: string; name: string; reward: string; color: string };

export async function publishedDesign(db: D1Database, businessId: string): Promise<{ design: Design; version: number; published: string } | null> {
  const row = await db
    .prepare(
      `SELECT d.data, d.version, d.published, (SELECT program FROM businesses WHERE id = d.business) AS program
       FROM card_designs d WHERE d.business = ? ORDER BY d.version DESC LIMIT 1`,
    )
    .bind(businessId)
    .first<{ data: string; version: number; published: string; program: string | null }>();
  if (!row) return null;
  const design = sanitizeDesign(JSON.parse(row.data), arabicProgram(row.program));
  return design ? { design, version: row.version, published: row.published } : null;
}

/** What customers see: the latest published design, or a default built from the business settings. */
export async function liveDesign(db: D1Database, business: BusinessLike): Promise<Design> {
  return (await publishedDesign(db, business.id))?.design ?? defaultDesign(business);
}

export async function assetMeta(db: D1Database, businessId: string, ids: string[]): Promise<AssetMeta[]> {
  if (!ids.length) return [];
  const rows = await db
    .prepare(`SELECT id, width, height FROM assets WHERE business = ? AND id IN (${ids.map(() => "?").join(",")})`)
    .bind(businessId, ...ids)
    .all<AssetMeta>();
  return rows.results;
}

/** True when every image in the design belongs to this business. */
export async function ownsAssets(db: D1Database, businessId: string, design: Design): Promise<boolean> {
  const ids = [...new Set(assetIds(design))];
  return (await assetMeta(db, businessId, ids)).length === ids.length;
}

/**
 * The business's look on its Google Wallet pass: name, reward and banner image.
 * Google Wallet doesn't take WebP, so only a JPEG or PNG background image becomes the banner.
 */
/** A phone notification for the pass, in the card's first language and the business's other languages. */
export type PassNotice = { header: string; body: string; language: string; translations: { language: string; header: string; body: string }[] };

/**
 * `card`: the customer's stamps and target, for the stamp banner (one picture per stamp count).
 * `card.notice`: what just happened, when the business turned on wallet notifications.
 */
/** Where the business's open branches are on the map (Apple and Google Wallet take 10 at most). */
export async function businessPlaces(db: D1Database, businessId: string): Promise<{ lat: number; lng: number; name: string }[]> {
  const rows = await db
    .prepare("SELECT lat, lng, name FROM branches WHERE business = ? AND archived IS NULL AND lat IS NOT NULL AND lng IS NOT NULL ORDER BY created LIMIT 10")
    .bind(businessId)
    .all<{ lat: number; lng: number; name: string }>();
  return rows.results;
}

/** `purchase`: a purchase on a balance card, for its "thanks, you earned X" notification (no stamp banner). */
export async function passLook(db: D1Database, business: BusinessLike, origin: string, card?: { stamps: number; target: number; notice?: StampNotice }, purchase?: StampNotice) {
  const design = await liveDesign(db, business);
  const first = cardLang(design);
  const text = textsFor(design, first);
  let heroUrl: string | null = null;
  // The wallet banner if the business made one, otherwise its background image.
  const banner = design.walletHero ?? design.hero;
  // Stamp banner: the picture made for this many stamps (the editor makes them as JPEG when publishing).
  const stampPicture = card ? walletStampPicture(design, card.stamps, card.target) : null;
  if (stampPicture) heroUrl = `${origin}/api/asset/${stampPicture}`;
  else if (banner) {
    const row = await db.prepare("SELECT mime FROM assets WHERE id = ? AND business = ?").bind(banner, business.id).first<{ mime: string }>();
    if (row && (row.mime === "image/jpeg" || row.mime === "image/png")) heroUrl = `${origin}/api/asset/${banner}`;
  }
  // The other languages the business picked, for phones that use them.
  const translations = design.langs.filter((l) => l !== first).map((l) => {
    const t = textsFor(design, l);
    return { language: GOOGLE_TAG[l], title: (t.title || business.name).slice(0, 60), ...(design.showTitle ? {} : { header: REWARD_LABEL[l] }), reward: (t.reward || business.reward).slice(0, 120), promo: t.promo.slice(0, 120) };
  });
  // The business's own Wallet class needs its logo as PNG or JPEG (not WebP).
  let classLook: { name: string; color: string; logoUrl: string } | null = null;
  // The wallet version of the logo (white background removed, centred in a square) when the editor made one.
  // The notification icon, when the business uploaded one, is made for exactly this round spot.
  const logoId = design.notifyIcon ?? design.googleLogo ?? design.logo;
  if (logoId) {
    const logo = await db.prepare("SELECT mime FROM assets WHERE id = ? AND business = ?").bind(logoId, business.id).first<{ mime: string }>();
    if (logo && (logo.mime === "image/png" || logo.mime === "image/jpeg")) {
      classLook = { name: (text.title || business.name).slice(0, 60), color: design.colors.bg, logoUrl: `${origin}/api/asset/${logoId}` };
    }
  }
  let notice: PassNotice | null = null;
  const happened = card?.notice ?? purchase;
  if (happened && noticeOn(design, happened.kind)) {
    const forLang = (l: Lang) => {
      const t = textsFor(design, l);
      const title = (t.title || business.name).slice(0, 60);
      return { header: title, body: noticeText({ ...t, title, reward: t.reward || business.reward }, l, happened) };
    };
    notice = {
      ...forLang(first),
      language: GOOGLE_TAG[first],
      translations: design.langs.filter((l) => l !== first).map((l) => ({ language: GOOGLE_TAG[l], ...forLang(l) })),
    };
  }
  return {
    title: (text.title || business.name).slice(0, 60),
    ...(design.showTitle ? {} : { header: REWARD_LABEL[first] }),
    reward: (text.reward || business.reward).slice(0, 120),
    promo: text.promo.slice(0, 120),
    notice,
    heroUrl,
    language: GOOGLE_TAG[first],
    translations,
    classLook,
    // Google shows the pass on the phone near these places.
    places: (await businessPlaces(db, business.id)).map(({ lat, lng }) => ({ lat, lng })),
    // The business's links (a landing page, the website, social accounts): opened from the pass.
    links: passLinks(parseSocial((await db.prepare("SELECT social FROM businesses WHERE id = ?").bind(business.id).first<{ social: string | null }>())?.social), first)
      .map(({ label, url }) => ({ label, url })),
  };
}
