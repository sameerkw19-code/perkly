// Run: npm test
import { test } from "node:test";
import * as crm from "../lib/travel-crm.ts";
import * as evt from "../lib/evently.ts";
import * as clinic from "../lib/clinic.ts";
import { productOf, isSuiteProduct, PRODUCTS } from "../lib/products.ts";
import assert from "node:assert/strict";
import { validMonthDay, parseBirthday, birthdayFromParts, formatBirthday, upcomingKeys } from "../lib/birthday.ts";
import { cleanLibraryCode, libraryAccess, libraryAlertDue } from "../lib/library-contract.ts";
import { guessExtraColumns } from "../lib/sheet-read.ts";
import { guessColumns, readCsv, readXlsxParts } from "../lib/sheet-read.ts";
import { readSheetFile } from "../lib/sheet-file.ts";
import { readFileSync as readFileSyncX } from "node:fs";
import { ageOn, cleanBookNo, dueLoanStage as dueStage, loanReminder as libReminder, loanStageTimes as stageTimes, parseBookLines, parseRemind, passedLoanStages as passedStages, validBirthDate, validRemind } from "../lib/library.ts";
import { cleanGiftText, giftDefault, giftMessage, pointsText } from "../lib/gift.ts";
import { kindKey, quickRange, reportRange, toCsv, MAX_DAYS } from "../lib/activity-report.ts";
import { sanitizeDesign, defaultDesign, designChecks, FONTS, cardLang, textsFor, sanitizeLangs, walletStampPicture, assetIds, is3d, ICON_GROUPS, STAMP_ICONS, STAMP_3D } from "../lib/design.ts";
import { businessAccess, freeLimitReached, hasPaidDesign, TRIAL_DAYS, YEARLY_PRICE_ILS, MONTHLY_PRICE_ILS, planOf, monthlyValue, paidMonthly } from "../lib/server/billing.ts";
import { existsSync, readFileSync } from "node:fs";
import { PRICES, fillPrices, withPrices, asCurrency, yearlySaving } from "../lib/pricing.ts";
import { regionFrom } from "../lib/server/region.ts";
import { lookFields } from "../lib/wallet-look.ts";
import { usesPizza, slicePath, slicesPath, PIZZA_MAX } from "../lib/pizza.ts";
import * as wa from "../lib/whatsapp.ts";
import * as oh from "../lib/open-hours.ts";
import * as cm from "../lib/commitment.ts";

// ---- Birthdays ----

test("birthday: only real day and month, no year", () => {
  for (const ok of ["01-01", "02-29", "04-30", "12-31"]) assert.ok(validMonthDay(ok), ok);
  for (const bad of ["02-30", "04-31", "13-01", "00-10", "1-1", "2024-01-01", "ab-cd", ""]) assert.ok(!validMonthDay(bad), bad);
});

test("birthday: optional in requests, invalid is reported", () => {
  assert.equal(parseBirthday(undefined), null);
  assert.equal(parseBirthday(""), null);
  assert.equal(parseBirthday("03-15"), "03-15");
  assert.equal(parseBirthday("03-32"), "invalid");
  assert.equal(parseBirthday({}), "invalid");
});

test("birthday: form parts and display", () => {
  assert.equal(birthdayFromParts("5", "3"), "03-05");
  assert.equal(birthdayFromParts("", "3"), "");
  assert.equal(birthdayFromParts(null, "3"), "");
  assert.equal(formatBirthday("03-05"), "05/03");
  assert.equal(formatBirthday(null), "");
});

test("birthday: next 7 days use Israel time and cross the year", () => {
  // 23:30 UTC on Dec 30 is already Dec 31 in Israel.
  const keys = upcomingKeys(new Date("2026-12-30T23:30:00Z"));
  assert.equal(keys.get("12-31"), 0);
  assert.equal(keys.get("01-01"), 1);
  assert.equal(keys.size, 7);
  assert.equal(keys.has("12-30"), false);
});

test("birthday: Feb 29 is celebrated on Feb 28 in a non-leap year", () => {
  const keys = upcomingKeys(new Date("2027-02-27T10:00:00Z"));
  assert.equal(keys.get("02-28"), 1);
  assert.equal(keys.get("02-29"), 1);
  const leap = upcomingKeys(new Date("2028-02-27T10:00:00Z"));
  assert.equal(leap.get("02-29"), 2);
});

// ---- Card look ----

const base = defaultDesign({ name: "Cafe", reward: "Free coffee", color: "#1E1B2E" });

test("design: older saved designs get default look settings", () => {
  const { look, ...old } = base;
  const d = sanitizeDesign(old);
  assert.ok(d);
  assert.equal(d.look.font, "system");
  assert.equal(d.look.dir, "diag");
  assert.equal(d.look.text, "m");
  assert.match(d.look.bg2, /^#[0-9A-F]{6}$/);
});

test("design: unknown or unsafe look values fall back, never pass through", () => {
  const d = sanitizeDesign({
    ...base,
    look: { bg2: "red;background:url(x)", dir: "sideways", overlay: 500, font: "constructor", text: "xl", stamps: "<b>" },
  });
  assert.ok(d);
  assert.match(d.look.bg2, /^#[0-9A-F]{6}$/);
  assert.equal(d.look.dir, "diag");
  assert.equal(d.look.overlay, 90);
  assert.equal(d.look.font, "system");
  assert.equal(d.look.text, "m");
  assert.equal(d.look.stamps, "m");
});

test("design: valid look values are kept", () => {
  const d = sanitizeDesign({ ...base, look: { bg2: "#00aa11", dir: "radial", overlay: 33, font: "rubik", text: "l", stamps: "s" } });
  assert.deepEqual(d.look, { bg2: "#00AA11", dir: "radial", overlay: 35, font: "rubik", text: "l", stamps: "s", stampStyle: "classic", progress: "stamps", logoSize: 100, logoFrame: "none", logoName: false });
  assert.ok(FONTS[d.look.font]);
});

test("design: stamp style is classic unless set to bright", () => {
  const bright = sanitizeDesign({ ...base, look: { ...base.look, stampStyle: "bright" } });
  assert.equal(bright.look.stampStyle, "bright");
  assert.equal(sanitizeDesign({ ...base, look: { ...base.look, stampStyle: "neon" } }).look.stampStyle, "classic");
});

test("design: gradient readability checks the weaker of the two colors", () => {
  // White text on dark-to-white gradient: fine on the first color, unreadable on the second.
  const d = { ...base, layout: "gradient", colors: { bg: "#111111", fg: "#FFFFFF", stamp: "#D9F493" }, look: { ...base.look, bg2: "#FFFFFF" } };
  const text = designChecks(d, []).find((c) => c.key.startsWith("chkText"));
  assert.equal(text.level, "bad");
  const solid = designChecks({ ...d, layout: "solid" }, []).find((c) => c.key.startsWith("chkText"));
  assert.equal(solid.level, "ok");
});

// ---- Access (subscription, suspension, free access) ----

function fakeDb(row, customers = 0) {
  return { prepare: (sql) => ({ bind: () => ({ first: async () => (sql.includes("COUNT(*)") ? { n: customers } : row) }) }) };
}
const NOW = "2026-10-24T12:00:00.000Z";

test("access: suspension blocks even with an active subscription or free access", async () => {
  const r = await businessAccess(fakeDb({ suspended: NOW, comp_until: "2027-01-01T00:00:00.000Z", status: "active" }), "b", NOW);
  assert.deepEqual(r, { ok: false, code: "business_suspended" });
});

test("access: free access allows without a subscription, until it ends", async () => {
  assert.deepEqual(await businessAccess(fakeDb({ suspended: null, comp_until: "2026-11-01T00:00:00.000Z", status: "canceled" }), "b", NOW), { ok: true });
  assert.deepEqual(
    await businessAccess(fakeDb({ suspended: null, comp_until: "2026-10-01T00:00:00.000Z", status: "canceled" }, 25), "b", NOW),
    { ok: false, code: "subscription_required" },
  );
});

test("access: subscription status, and pilot businesses without one", async () => {
  assert.deepEqual(await businessAccess(fakeDb({ suspended: null, comp_until: null, status: "active" }), "b", NOW), { ok: true });
  assert.deepEqual(await businessAccess(fakeDb({ suspended: null, comp_until: null, status: "trialing" }), "b", NOW), { ok: true });
  assert.deepEqual(await businessAccess(fakeDb({ suspended: null, comp_until: null, status: "past_due" }, 11), "b", NOW), { ok: false, code: "subscription_required" });
  assert.deepEqual(await businessAccess(fakeDb({ suspended: null, comp_until: null, status: null }), "b", NOW), { ok: true });
  assert.deepEqual(await businessAccess(fakeDb(null), "missing", NOW), { ok: false, code: "subscription_required" });
});

// ---- Platform settings ----
import { cleanSetting, saveSettings, DEFAULT_SETTINGS } from "../lib/server/settings.ts";

test("settings: values are validated by type", () => {
  assert.equal(cleanSetting("trialDays", 14), 14);
  for (const bad of [null, "", false, true, "14", -1, 366, 1.5]) assert.equal(cleanSetting("trialDays", bad), undefined, String(bad));
  assert.equal(cleanSetting("signupsOpen", false), false);
  assert.equal(cleanSetting("signupsOpen", "false"), undefined);
  assert.equal(cleanSetting("announcement", "  hi\u0007there  "), "hi there");
  assert.equal(cleanSetting("announcement", "x".repeat(500)).length, 300);
  assert.equal(DEFAULT_SETTINGS.signupsOpen, true);
});

test("settings: saving is all or nothing", async () => {
  const writes = [];
  const db = { prepare: () => ({ bind: (...a) => ({ a }) }), batch: async (s) => writes.push(...s) };
  assert.deepEqual(await saveSettings(db, { announcement: "ok", trialDays: null }, "a@b.c"), ["trialDays"]);
  assert.equal(writes.length, 0);
  assert.deepEqual(await saveSettings(db, { announcement: "ok", trialDays: 7 }, "a@b.c"), []);
  assert.equal(writes.length, 4); // two settings, each with a log entry
});

test("access: without a subscription, free up to 10 customers", async () => {
  const none = { suspended: null, comp_until: null, status: "none" };
  assert.deepEqual(await businessAccess(fakeDb(none, 0), "b", NOW), { ok: true, free: { limit: 10, used: 0 } });
  const at10 = await businessAccess(fakeDb(none, 10), "b", NOW);
  assert.deepEqual(at10, { ok: true, free: { limit: 10, used: 10 } });
  assert.equal(freeLimitReached(at10), true);
  assert.equal(freeLimitReached(await businessAccess(fakeDb(none, 9), "b", NOW)), false);
  assert.deepEqual(await businessAccess(fakeDb(none, 11), "b", NOW), { ok: false, code: "subscription_required" });
  // Paying, trialing and pre-billing businesses have no limit.
  for (const status of ["active", "trialing", null]) {
    assert.deepEqual(await businessAccess(fakeDb({ ...none, status }, 500), "b", NOW), { ok: true });
  }
});

test("design extras: logo and images only with a subscription, trial or free access", async () => {
  const none = { suspended: null, comp_until: null, status: "none" };
  assert.equal(hasPaidDesign(await businessAccess(fakeDb(none, 3), "b", NOW)), false);
  assert.equal(hasPaidDesign(await businessAccess(fakeDb(none, 11), "b", NOW)), false);
  for (const status of ["active", "trialing", null]) {
    assert.equal(hasPaidDesign(await businessAccess(fakeDb({ ...none, status }), "b", NOW)), true, String(status));
  }
  assert.equal(hasPaidDesign(await businessAccess(fakeDb({ ...none, comp_until: "2027-01-01T00:00:00.000Z" }), "b", NOW)), true);
  assert.equal(hasPaidDesign(await businessAccess(fakeDb({ ...none, status: "active", suspended: NOW }), "b", NOW)), false);
});

test("google wallet: each pass carries the business name, banner and Powered by Perkly", () => {
  const look = { title: "קפה רון", reward: "קפה חינם", heroUrl: "https://perkly.shop/api/asset/x" };
  const o = lookFields(look);
  assert.equal(o.heroImage.sourceUri.uri, look.heroUrl);
  assert.deepEqual(o.textModulesData, [{ id: "business", header: "קפה רון", body: "קפה חינם" }]);
  assert.equal(o.linksModuleData.uris[0].description, "Powered by Perkly");
  assert.equal(lookFields({ ...look, heroUrl: null }).heroImage, undefined);
});

test("design: logo size, frame and wallet banner are validated", () => {
  const base = defaultDesign({ name: "Cafe", reward: "Coffee", color: "#123456" });
  assert.equal(base.look.logoSize, 100);
  assert.equal(base.look.logoFrame, "none");
  assert.equal(base.walletHero, null);
  const d = sanitizeDesign({ ...base, walletHero: "../etc", look: { ...base.look, logoSize: 999, logoFrame: "star", logoName: "yes" } });
  assert.equal(d.look.logoSize, 200);
  assert.equal(d.look.logoFrame, "none");
  assert.equal(d.look.logoName, false);
  assert.equal(d.walletHero, null);
  const ok = sanitizeDesign({ ...base, look: { ...base.look, logoSize: 143, logoFrame: "circle", logoName: true } });
  assert.deepEqual([ok.look.logoSize, ok.look.logoFrame, ok.look.logoName], [140, "circle", true]);
});

// ---- Card languages: only the languages a business picks appear anywhere ----

const plainDesign = () => JSON.parse(JSON.stringify(defaultDesign({ name: "Cafe", reward: "Coffee", color: "#1E1B2E" })));

test("card languages: a new card is Hebrew only, and only Hebrew is checked", () => {
  const d = plainDesign();
  assert.deepEqual(d.langs, ["he"]);
  const checks = designChecks(d, []);
  assert.equal(checks.some((c) => c.key === "chkMissingText"), false);
});

test("card languages: a picked language without its own text blocks publishing", () => {
  const d = plainDesign();
  d.langs = ["he", "ru"];
  d.texts.ru.reward = "";
  const bad = designChecks(d, []).filter((c) => c.key === "chkMissingText");
  assert.deepEqual(bad.map((c) => c.vars.l), ["ru"]);
  // Arabic was not picked, so its empty text does not matter.
  assert.equal(bad.some((c) => c.vars.l === "ar"), false);
});

test("card languages: old cards (no list) show Hebrew and English only for now", () => {
  const d = plainDesign();
  delete d.langs;
  assert.deepEqual(sanitizeLangs(d.langs), ["he", "en"]);
  assert.deepEqual(sanitizeDesign(d).langs, ["he", "en"]);
});

test("card languages: languages not offered yet never reach a card, but their texts stay stored", () => {
  const d = plainDesign();
  d.langs = ["ar", "he", "ru"];
  d.texts.ar.reward = "مكافأة";
  const clean = sanitizeDesign(d);
  assert.deepEqual(clean.langs, ["he", "ar"], "Arabic is offered for every card now; Russian isn't");
  assert.equal(clean.texts.ar.reward, "مكافأة");
});

test("card languages: sanitized in card order, unknown and repeated ones dropped, never empty", () => {
  const d = plainDesign();
  d.langs = ["en", "he", "xx", "he"];
  assert.deepEqual(sanitizeDesign(d).langs, ["he", "en"]);
  d.langs = [];
  assert.deepEqual(sanitizeDesign(d).langs, ["he"]);
});

test("card languages: a card shows a picked language, otherwise its first one", () => {
  const d = plainDesign();
  d.langs = ["he", "ru", "de"];
  assert.equal(cardLang(d, "ru"), "ru");
  assert.equal(cardLang(d, "ar"), "he");
  assert.equal(cardLang(d, undefined), "he");
  assert.equal(textsFor(d, "fr").title, "Cafe", "an unpicked language falls back to the first card language");
});

test("wallet pass: other picked languages get localized header and body", () => {
  const plain = lookFields({ title: "Cafe", reward: "Coffee", heroUrl: null, language: "he" });
  assert.equal(plain.textModulesData[0].localizedHeader, undefined);
  const multi = lookFields({
    title: "Cafe", reward: "Coffee", heroUrl: null, language: "he",
    translations: [{ language: "ru", title: "Кафе", reward: "Кофе" }],
  });
  assert.equal(multi.textModulesData[0].localizedHeader.translatedValues[0].language, "ru");
  assert.equal(multi.textModulesData[0].localizedBody.translatedValues[0].value, "Кофе");
});

// Optional customer message: a second text block on the pass, only when set.
test("pass: optional message adds a second text block only when set", () => {
  const base = { title: "Cafe", reward: "Free coffee", heroUrl: null };
  assert.equal(lookFields(base).textModulesData.length, 1);
  const withMsg = lookFields({ ...base, promo: "Double stamps on Friday" }).textModulesData;
  assert.equal(withMsg.length, 2);
  assert.equal(withMsg[1].body, "Double stamps on Friday");
});

// ---- Trial length: the checkout and every text say the same number of days ----

test("trial: 14 days at checkout and in all site texts", () => {
  assert.equal(TRIAL_DAYS, 14);
  const files = ["app/landing/content.ts", "app/start/start-flow.tsx", "app/contact/contact-form.tsx", "app/terms/page.tsx", "lib/i18n.ts", "app/billing/billing-view.tsx"];
  for (const f of files) {
    const text = readFileSync(new URL("../" + f, import.meta.url), "utf8");
    assert.doesNotMatch(text, /\b3 ימי ניסיון|3-day|3 days free|3 أيام تجربة|אחרי 3 ימים|الأيام الثلاثة/, f);
  }
  const copy = readFileSync(new URL("../app/landing/content.ts", import.meta.url), "utf8");
  for (const phrase of ["14 ימי ניסיון", "14-day free trial", "14 يوماً"]) assert.match(copy, new RegExp(phrase));
});

// ---- Yearly plan: 999 ILS a year, counter kit included ----

test("yearly plan: only the configured yearly product counts as yearly", () => {
  const env = { POLAR_PRODUCT_ID_YEARLY: "prod_year" };
  assert.equal(planOf("prod_year", env), "yearly");
  assert.equal(planOf("prod_month", env), "monthly");
  assert.equal(planOf(null, env), "monthly");
  assert.equal(planOf("prod_year", {}), "monthly", "no yearly product set");
  assert.equal(planOf("", { POLAR_PRODUCT_ID_YEARLY: "" }), "monthly");
});

test("yearly plan: a twelfth of the price per month in the admin estimate", () => {
  assert.equal(YEARLY_PRICE_ILS, 999);
  assert.equal(monthlyValue("monthly"), MONTHLY_PRICE_ILS);
  assert.equal(monthlyValue("yearly"), 999 / 12);
});

test("monthly only: 199 ₪ (was 300 ₪), no yearly plan anywhere it is sold", () => {
  const read = (f) => readFileSync(new URL("../" + f, import.meta.url), "utf8");
  const copy = read("app/landing/content.ts");
  // Prices are placeholders; the visitor's currency fills them (lib/pricing.ts).
  assert.ok(!/\d+ ?₪|₪\d+|(?<!\{)\$\d+/.test(copy), "no hard-coded price in the landing copy");
  assert.equal((copy.match(/was: "\{\$was\}"/g) || []).length, 3, "the struck-through price in he, ar and en");
  assert.doesNotMatch(copy, /a: "[^"]*\{\$y\}/, "no FAQ answer sells a yearly plan");
  assert.equal(PRICES.ILS.monthly, MONTHLY_PRICE_ILS);
  assert.equal(PRICES.ILS.monthly, 199);
  assert.equal(PRICES.ILS.was, 300);
  assert.equal(PRICES.ILS.kit, 299, "the counter kit");
  assert.match(read("app/terms/page.tsx"), /מנוי: 199 ₪ לחודש/);
  assert.doesNotMatch(read("app/terms/page.tsx"), /מנוי שנתי/);
  assert.match(read("lib/server/polar.ts"), /return YEARLY_SOLD && polarConfigured/);
  assert.match(read("lib/pricing.ts"), /export const YEARLY_SOLD = false;/);
  assert.ok(existsSync(new URL("../drizzle/0023_counter_kit.sql", import.meta.url)));
});

test("prices: shekels in Israel, dollars abroad, written the way each language reads", () => {
  assert.equal(fillPrices("{$m} / {$was} / {$k}", "ILS", "he"), "199 ₪ / 300 ₪ / 299 ₪");
  assert.equal(fillPrices("{$m}", "ILS", "en"), "₪199");
  assert.equal(fillPrices("{$m} / {$was} / {$0}", "USD", "he"), "$59 / $89 / $0");
  assert.deepEqual(withPrices({ a: ["{$m}"], b: { c: "{$was}" }, n: 3 }, "USD", "en"), { a: ["$59"], b: { c: "$89" }, n: 3 });
  assert.equal(asCurrency("USD"), "USD");
  assert.equal(asCurrency(null), "ILS");
  assert.equal(asCurrency("EUR"), "ILS");
  // The admin estimate counts dollars in shekels.
  assert.ok(monthlyValue("monthly", "USD") > 59);
});

test("region: Israel (or unknown) gets Hebrew and shekels, everyone else English and dollars", () => {
  const r = (c) => regionFrom(new Headers(c === undefined ? {} : { "cf-ipcountry": c }));
  for (const c of ["IL", "il", "XX", "", undefined]) assert.deepEqual(r(c), { israel: true, lang: "he", currency: "ILS" }, String(c));
  for (const c of ["US", "GB", "DE", "AE", "PS"]) assert.deepEqual(r(c), { israel: false, lang: "en", currency: "USD" }, c);
});

test("abroad: no Hebrew pages and no language switch", () => {
  const read = (f) => readFileSync(new URL("../" + f, import.meta.url), "utf8");
  // The legal pages: abroad always English (legalLang returns "en" outside Israel, whatever ?lang= asks).
  for (const f of ["app/terms/page.tsx", "app/privacy/page.tsx", "app/accessibility/page.tsx"]) assert.match(read(f), /legalLang\(israel, \(await searchParams\)\.lang\)/, f);
  assert.match(read("app/legal/legal-page.tsx"), /if \(!israel\) return "en";/);
  assert.match(read("components/lang-switch.tsx"), /useRegion\(\)\.intl\) return null/);
  assert.match(read("app/he/page.tsx"), /redirect\("\/en"\)/);
  assert.match(read("app/links/page.tsx"), /redirect\("\/en\/links"\)/);
  assert.equal(defaultDesign({ name: "Joe", reward: "Free coffee" }, "en").langs[0], "en");
});

// ---- Wallet stamp banner: one picture per stamp count ----

const ids = (n) => Array.from({ length: n }, (_, i) => `00000000-0000-0000-0000-${String(i).padStart(12, "0")}`);

test("wallet banner: stamp pictures are kept only as a full valid set", () => {
  const d = sanitizeDesign({ ...base, walletBanner: "stamps", walletStamps: ids(11) });
  assert.equal(d.walletBanner, "stamps");
  assert.equal(d.walletStamps.length, 11);
  assert.deepEqual(sanitizeDesign({ ...base, walletStamps: [...ids(3), "bad"] }).walletStamps, []);
  assert.deepEqual(sanitizeDesign({ ...base, walletStamps: ids(32) }).walletStamps, []);
  assert.equal(sanitizeDesign({ ...base, walletBanner: "video" }).walletBanner, "image");
  assert.ok(assetIds(d).includes(ids(11)[10]));
});

test("wallet banner: the picture matches the stamp count, and only when the set fits the target", () => {
  const d = sanitizeDesign({ ...base, walletBanner: "stamps", walletStamps: ids(11) });
  assert.equal(walletStampPicture(d, 3, 10), ids(11)[3]);
  assert.equal(walletStampPicture(d, 14, 10), ids(11)[10]);
  assert.equal(walletStampPicture(d, 3, 12), null);
  assert.equal(walletStampPicture({ ...d, walletBanner: "image" }, 3, 10), null);
});

// ---- Pizza progress ----

test("pizza: only when chosen and the card has 2 to 12 stamps", () => {
  const d = sanitizeDesign({ ...base, look: { ...base.look, progress: "pizza" } });
  assert.equal(d.look.progress, "pizza");
  assert.equal(usesPizza(d, 8), true);
  assert.equal(usesPizza(d, PIZZA_MAX + 1), false);
  assert.equal(usesPizza(sanitizeDesign({ ...base, look: { ...base.look, progress: "cake" } }), 8), false);
});

test("pizza: slices are wedges from the center, one per stamp", () => {
  const first = slicePath(100, 100, 84, 0, 4);
  assert.match(first, /^M100,100 L100\.00,16\.00 A84,84 0 0 1 184\.00,100\.00 Z$/);
  assert.equal(slicesPath(100, 100, 84, 3, 8).split("Z").length - 1, 3);
  assert.equal(slicesPath(100, 100, 84, 12, 8).split("Z").length - 1, 8);
});

// ---- Icon table and 3D stamps ----

test("icons: 3D stamps are accepted only from the list", () => {
  assert.equal(sanitizeDesign({ ...base, stamp: { icon: "3d-coffee", image: null } }).stamp.icon, "3d-coffee");
  assert.equal(sanitizeDesign({ ...base, stamp: { icon: "3d-rocket", image: null } }), null);
  assert.equal(is3d("3d-pizza"), true);
  assert.equal(is3d("pizza"), false);
});

test("icons: every regular and 3D icon is in exactly one category", () => {
  const flat = ICON_GROUPS.flatMap((g) => g.flat);
  const d3 = ICON_GROUPS.flatMap((g) => g.d3);
  assert.deepEqual([...flat].sort(), [...STAMP_ICONS].sort());
  assert.deepEqual([...d3].sort(), STAMP_3D.map((k) => "3d-" + k).sort());
});

test("icons: every 3D icon has its picture and a faded one", () => {
  for (const k of STAMP_3D) {
    for (const f of [`${k}.png`, `${k}-empty.png`]) assert.ok(existsSync(new URL(`../public/stamps3d/${f}`, import.meta.url)), f);
  }
});

test("texts: an empty subtitle stays empty and does not repeat the title", () => {
  const d = sanitizeDesign({ ...base, texts: { ...base.texts, he: { ...base.texts.he, subtitle: "" } } });
  assert.equal(textsFor(d, "he").subtitle, "");
  assert.equal(textsFor(d, "he").title, d.texts.he.title);
});


// ---- Last visit ----

import { daysSince, isAway } from "../lib/visits.ts";

test("last visit: counts calendar days, never negative", () => {
  const now = new Date(2026, 9, 29, 21, 0);
  assert.equal(daysSince(new Date(2026, 9, 29, 8, 0).toISOString(), now), 0);
  assert.equal(daysSince(new Date(2026, 9, 28, 23, 30).toISOString(), now), 1);
  assert.equal(daysSince(new Date(2026, 8, 29, 12, 0).toISOString(), now), 30);
  assert.equal(daysSince(new Date(2026, 9, 30, 9, 0).toISOString(), now), 0);
});

test("away: over 30 days since the last visit, or since joining with no visits", () => {
  const now = new Date(2026, 9, 29, 12, 0);
  const ago = (d) => new Date(now.getTime() - d * 86_400_000).toISOString();
  assert.equal(isAway(ago(31), ago(200), now), true);
  assert.equal(isAway(ago(10), ago(200), now), false);
  assert.equal(isAway(null, ago(45), now), true);
  assert.equal(isAway(null, ago(5), now), false);
});

// ---- Summary (day / week / month) ----

import { weekChange } from "../lib/weekly.ts";

test("summary: change against the period before", () => {
  assert.deepEqual(weekChange(12, 10), { diff: 2, pct: 20, dir: "up" });
  assert.deepEqual(weekChange(5, 10), { diff: -5, pct: -50, dir: "down" });
  assert.deepEqual(weekChange(3, 0), { diff: 3, pct: null, dir: "up" });
  assert.deepEqual(weekChange(0, 0), { diff: 0, pct: null, dir: "same" });
});

test("wallet notification: default and own wording, with the business and customer name", async () => {
  const { noticeText, defaultDesign, sanitizeDesign } = await import("../lib/design.ts");
  const d = defaultDesign({ name: "קפה רוני", reward: "קפה חינם", color: "#000000" });
  assert.equal(d.walletNotify, false, "off unless the business turns it on");
  const he = d.texts.he;
  assert.equal(noticeText(he, "he", { kind: "stamp", added: 1, left: 8, name: "דנה כהן" }), "תודה שקנית בקפה רוני! נוספה לך חותמת, נשארו עוד 8 עד: קפה חינם");
  assert.match(noticeText(he, "he", { kind: "stamp", added: 3, left: 6, name: "" }), /נוספו לך 3 חותמות/);
  assert.match(noticeText(he, "he", { kind: "reward", name: "" }), /הגעת להטבה בקפה רוני: קפה חינם/);
  const own = { ...he, notify: "{name}, תודה! עוד {left} ל{reward} ☕", notifyReward: "" };
  assert.equal(noticeText(own, "he", { kind: "stamp", added: 1, left: 2, name: "דנה כהן" }), "דנה, תודה! עוד 2 לקפה חינם ☕");
  const saved = sanitizeDesign({ ...d, walletNotify: true, texts: { ...d.texts, he: { ...he, notify: "x".repeat(500) } } });
  assert.equal(saved.walletNotify, true);
  assert.equal(saved.texts.he.notify.length, 120);
  assert.equal(sanitizeDesign({ ...d, walletNotify: "yes" }).walletNotify, false);
});

test("welcome, birthday and special-day wording", async () => {
  const { noticeText, defaultDesign, noticeOn } = await import("../lib/design.ts");
  const d = defaultDesign({ name: "קפה רוני", reward: "קפה חינם", color: "#000000" });
  const he = d.texts.he;
  assert.equal(noticeText(he, "he", { kind: "welcome", name: "דנה כהן" }), "ברוכים הבאים לקפה רוני, דנה! כל קנייה מקרבת אותך ל: קפה חינם");
  assert.equal(noticeText(he, "he", { kind: "welcome", name: "" }), "ברוכים הבאים לקפה רוני! כל קנייה מקרבת אותך ל: קפה חינם", "no dangling comma without a name");
  assert.match(noticeText(he, "he", { kind: "birthday", name: "דנה", gift: false }), /^מזל טוב דנה! 🎂 כל הצוות של קפה רוני/);
  assert.match(noticeText(he, "he", { kind: "birthday", name: "דנה", gift: true }), /מחכה לך מתנה בקפה רוני: קפה חינם/);
  assert.equal(noticeText({ ...he, birthday: "{name} יום הולדת שמח מ{business}" }, "he", { kind: "birthday", name: "דנה", gift: true }), "דנה יום הולדת שמח מקפה רוני");
  assert.equal(noticeText(he, "he", { kind: "special", name: "דנה", text: "חג שמח {name}! היום חותמת כפולה ב{business}" }), "חג שמח דנה! היום חותמת כפולה בקפה רוני");
  assert.equal(noticeOn(d, "welcome"), false);
  assert.equal(noticeOn({ ...d, walletBirthday: true }, "birthday"), true);
  assert.equal(noticeOn(d, "special"), true, "scheduled by the business");
});

test("birthday dates in Israel time, Feb 29 in other years", async () => {
  const { israelNow, birthdayKeys } = await import("../lib/birthday.ts");
  // 22:30 UTC on Mar 14 is already Mar 15 in Israel (UTC+2).
  const n = israelNow(new Date("2026-03-14T22:30:00Z"));
  assert.equal(n.md, "03-15");
  assert.equal(n.date, "2026-03-15");
  assert.equal(n.hour, 0);
  assert.deepEqual(birthdayKeys("02-28", 2026), ["02-28", "02-29"]);
  assert.deepEqual(birthdayKeys("02-28", 2028), ["02-28"]);
  assert.deepEqual(birthdayKeys("07-01", 2026), ["07-01"]);
});

// ---- Apple Wallet: zip, signature pieces and pass token ----

test("apple wallet: stored zip with correct CRC-32", async () => {
  const { zip, crc32 } = await import("../lib/server/apple-pass.ts");
  assert.equal(crc32(new TextEncoder().encode("123456789")), 0xcbf43926);
  const z = zip([{ name: "a.txt", data: new TextEncoder().encode("hi") }]);
  assert.equal(new DataView(z.buffer).getUint32(0, true), 0x04034b50, "local file header");
  assert.equal(new DataView(z.buffer).getUint32(z.length - 22, true), 0x06054b50, "end of central directory");
});

test("apple wallet: signer comes from the pass certificate (issuer = Apple WWDR G4)", async () => {
  const { issuerAndSerial, pemToDer, rgb } = await import("../lib/server/apple-pass.ts");
  const { PASS_CERT_PEM } = await import("../lib/server/apple-certs.ts");
  const ias = issuerAndSerial(pemToDer(PASS_CERT_PEM));
  const text = new TextDecoder("latin1").decode(ias);
  assert.ok(text.includes("Apple Worldwide Developer Relations"), "issuer name");
  assert.equal(ias[0], 0x30);
  assert.equal(rgb("#7558E8"), "rgb(117, 88, 232)");
  assert.equal(rgb("bad"), "rgb(30, 27, 46)");
});

test("apple wallet: off without the key; the pass token is stable per serial and checked exactly", async () => {
  const { appleConfig, passToken, validToken } = await import("../lib/server/apple-token.ts");
  assert.equal(appleConfig({}), null);
  assert.equal(appleConfig({ APPLE_PASS_KEY: "not a key" }), null);
  const cfg = appleConfig({ APPLE_PASS_KEY: "-----BEGIN PRIVATE KEY-----\nAAAA\n-----END PRIVATE KEY-----" });
  assert.equal(cfg.passTypeId, "pass.shop.perkly.loyalty");
  assert.equal(cfg.teamId, "MR969J2QHG");
  const t1 = await passToken(cfg, "customer-1");
  assert.equal(t1, await passToken(cfg, "customer-1"));
  assert.notEqual(t1, await passToken(cfg, "customer-2"));
  assert.ok(t1.length >= 16, "Apple needs at least 16 characters");
  assert.equal(await validToken(cfg, "customer-1", `ApplePass ${t1}`), true);
  assert.equal(await validToken(cfg, "customer-2", `ApplePass ${t1}`), false);
  assert.equal(await validToken(cfg, "customer-1", null), false);
  assert.equal(await validToken(cfg, "customer-1", t1), false, "needs the ApplePass scheme");
});

test("apple wallet: stamps and new designs ask iPhones to refresh the pass", () => {
  const read = (f) => readFileSync(new URL("../" + f, import.meta.url), "utf8");
  const loyalty = read("app/api/loyalty/route.ts");
  // Card actions (station and cashier API) live in one module.
  assert.match(read("lib/server/card-actions.ts"), /pushAppleCustomer\(db, fresh\.id\)/);
  assert.match(loyalty, /pushAppleBusiness\(db, business\.id\)/);
  const push = read("lib/server/apple-push.ts");
  assert.match(push, /apns-topic/);
  assert.match(push, /status === 410/, "devices Apple says are gone are removed");
  assert.ok(existsSync(new URL("../.github/workflows/apple-push-cert.yml", import.meta.url)));
});

// ---- Removed customers can come back; the open dashboard hears about new joins ----

test("restore: a removed customer gets their own number back", async () => {
  const { originalPhone } = await import("../lib/server/customers.ts");
  assert.equal(originalPhone("0501234567 (archived 1f4b6dfb-aaaa)"), "0501234567");
  assert.equal(originalPhone("0501234567"), "0501234567");
  const api = readFileSync(new URL("../app/api/loyalty/route.ts", import.meta.url), "utf8");
  assert.match(api, /case "restore_customer"[\s\S]*?ownerOnly\(\)[\s\S]*?erased IS NULL[\s\S]*?phone_exists[\s\S]*?releaseArchivedPhone[\s\S]*?archived = NULL/);
  assert.match(api, /case "removed_customers"[\s\S]*?ownerOnly\(\)/);
});

test("dashboard: checks for new joins every 30 seconds while visible", () => {
  const dash = readFileSync(new URL("../app/dashboard.tsx", import.meta.url), "utf8");
  assert.match(dash, /joinedSince=/);
  assert.match(dash, /setInterval\(check, 30_000\)/);
  assert.match(dash, /visibilityState !== "visible"/);
});

test("admin reset: business name and password, children deleted before customers", () => {
  const api = readFileSync(new URL("../app/api/admin/route.ts", import.meta.url), "utf8");
  const reset = api.slice(api.indexOf('case "reset_data"'), api.indexOf('case "restore"'));
  assert.match(reset, /confirm_mismatch/);
  assert.match(reset, /allow\(db, `reset-data:/);
  assert.match(reset, /verifyPassword\(password/);
  const order = ["apple_registrations", "wallet_outbox", "rewards", "events", "special_days", "customers"].map((t) => reset.indexOf(`DELETE FROM ${t} WHERE`));
  assert.ok(order.every((i) => i > 0), "every table is cleared");
  assert.deepEqual([...order].sort((a, b) => a - b), order, "customers last");
  assert.match(reset, /log\("reset_data"/);
  // Only platform admins: the owner's own API has no reset.
  assert.doesNotMatch(readFileSync(new URL("../app/api/loyalty/route.ts", import.meta.url), "utf8"), /reset_data/);
});

test("join again: an unused card starts over, a used one stays protected", () => {
  const api = readFileSync(new URL("../app/api/join/route.ts", import.meta.url), "utf8");
  const restart = api.slice(api.indexOf("const restart"));
  for (const guard of ["archived IS NULL", "stamps = 0", "google_wallet IS NULL", "FROM events WHERE customer", "FROM rewards WHERE customer", "FROM apple_registrations WHERE serial"]) assert.ok(restart.includes(guard), guard);
  assert.match(restart, /card_hash = \?3/);
  assert.match(api, /fail\("phone_exists", 409/);
  const form = readFileSync(new URL("../app/join/[code]/join-form.tsx", import.meta.url), "utf8");
  assert.match(form, /localStorage\.setItem\(cardKey\(code\)/);
  assert.match(form, /useSyncExternalStore\(noSubscribe, \(\) => savedCard\(code\), \(\) => ""\)/);
});

// ---- Perkly's own social accounts, one set per language ----

import { PERKLY_SOCIAL, LINKS_PATH } from "../lib/perkly-social.ts";
import { parseSocial } from "../lib/social.ts";

test("perkly social: every language has valid accounts and its own links page", () => {
  for (const lang of ["he", "ar", "en"]) {
    const s = PERKLY_SOCIAL[lang];
    assert.ok(s, lang);
    assert.deepEqual(parseSocial(JSON.stringify(s)), s, `${lang}: every account passes validation`);
    assert.ok(existsSync(new URL(`../app${LINKS_PATH[lang]}/page.tsx`, import.meta.url)), LINKS_PATH[lang]);
  }
});

test("polar: dollar businesses get the dollar product and the checkout names the currency", async () => {
  const { productsFor, yearlyConfigured } = await import("../lib/server/polar.ts");
  const env = { POLAR_ACCESS_TOKEN: "t", POLAR_WEBHOOK_SECRET: "s", POLAR_PRODUCT_ID: "ils-m", POLAR_PRODUCT_ID_YEARLY: "ils-y", POLAR_PRODUCT_ID_USD: "usd-m" };
  assert.deepEqual(productsFor(env, "USD"), { monthly: "usd-m", yearly: undefined, charge: "usd" });
  assert.deepEqual(productsFor(env, "ILS"), { monthly: "ils-m", yearly: "ils-y", commit: undefined, charge: "ils" });
  // No dollar product set: back to the shekel ones, charged in shekels.
  assert.equal(productsFor({ ...env, POLAR_PRODUCT_ID_USD: undefined }, "USD").charge, "ils");
  // No yearly dollar product yet: abroad, only monthly is offered.
  assert.equal(yearlyConfigured(env, "USD"), false);
  assert.equal(yearlyConfigured(env, "ILS"), false, "the yearly plan is not sold, even with a product set");
  assert.match(readFileSync(new URL("../lib/server/polar.ts", import.meta.url), "utf8"), /products\.charge === "usd" \? \{ currency: "usd" \}/);
  assert.match(readFileSync(new URL("../wrangler.jsonc", import.meta.url), "utf8"), /"POLAR_PRODUCT_ID_USD": "90ddc69e-5cad-4680-a63f-489ed5db2cfa"/);
});

test("abroad: no counter kit and no yearly plan on the landing page or the contact form", () => {
  const content = readFileSync(new URL("../app/landing/content.ts", import.meta.url), "utf8");
  assert.match(content, /export function kitOffered\(currency: Currency\): boolean \{\n  return currency === "ILS";/);
  assert.match(content, /kitOffered\(currency\) \? RAW\[lang\] : abroad\(RAW\[lang\], lang\)/);
  const abroadFaq = content.slice(content.indexOf("const ABROAD_FAQ"), content.indexOf("function abroad("));
  assert.match(abroadFaq, /"Do I need to buy equipment\?"/);
  assert.match(abroadFaq, /"How much does it cost\?"/);
  assert.doesNotMatch(abroadFaq.replace(/"[^"]*\?":/g, ""), /kit|yearly/i);
  // The questions they replace exist word for word in the English FAQ.
  for (const q of ["Do I need to buy equipment?", "How much does it cost?"]) assert.ok(content.includes(`{ q: "${q}"`), q);
  const plans = readFileSync(new URL("../app/landing/landing-client.tsx", import.meta.url), "utf8");
  assert.match(plans, /kitOffered\(currency\) && children/);
  assert.match(plans, /const withYearly = YEARLY_SOLD && kitOffered\(currency\)/);
  assert.match(plans, /\{withYearly && <div className="lp-cycle">/);
  assert.match(readFileSync(new URL("../app/contact/contact-form.tsx", import.meta.url), "utf8"), /!region\.intl && <label className="su-check su-kit">/);
});

test("staff station: find → card → stamps → done, back to the start by itself", () => {
  const dash = readFileSync(new URL("../app/dashboard.tsx", import.meta.url), "utf8");
  const station = dash.slice(dash.indexOf("function Station("), dash.indexOf("// ---------- Team"));
  for (const screen of ["1. Find the customer", "2. The customer's card", "3. Add stamps", "4. Done"]) assert.ok(station.includes(screen), screen);
  assert.match(station, /useState<"customer" \| "stamp" \| "done">/);
  assert.match(station, /setTimeout\(\(\) => nextRef\.current\(\), DONE_SECONDS \* 1000\)/);
  // The safe retry (same request id after a network failure) is still there.
  assert.match(station, /pending\.requestId : crypto\.randomUUID\(\)/);
  // A full card in "block" mode cannot be stamped before the reward is used.
  assert.match(station, /disabled=\{full \|\| busy\} onClick=\{\(\) => setStep\("stamp"\)\}/);
  // One stamp is one tap on the customer's card; it is offered only when the card is not full.
  assert.match(station, /\{!posOnly && !full && !average && \(\s*<button[^>]*onClick=\{\(\) => act\("stamp", true\)\}/);
  const i18n = readFileSync(new URL("../lib/i18n.ts", import.meta.url), "utf8");
  for (const k of ["sxFind", "sxScan", "sxRegister", "sxNoRewards", "sxAddStamps", "sxReturning"]) assert.match(i18n, new RegExp(`  ${k}: \\[`), k);
});

test("owners get reports, customers and the station; Perkly manages the rest", () => {
  const api = readFileSync(new URL("../app/api/loyalty/route.ts", import.meta.url), "utf8");
  for (const action of ["update_business", "invite_staff", "revoke_invite", "revoke_member", "create_branch", "rename_branch", "archive_branch", "set_member_branch", "new_join_code"]) {
    assert.match(api, new RegExp(`case "${action}": \\{\\n      const denied = adminOnly\\(\\);`), action);
  }
  // The design: Perkly, or the owner when Perkly turned it on for that business.
  for (const action of ["save_design", "publish_design"]) {
    assert.match(api, new RegExp(`case "${action}": \\{\\n      const denied = designOnly\\(\\);`), action);
  }
  assert.match(api, /admin \|\| \(role === "owner" && !!business\.owner_designs\)/);
  for (const action of ["register_customer", "archive_customer", "restore_customer", "removed_customers", "new_card_link"]) {
    assert.doesNotMatch(api, new RegExp(`case "${action}": \\{\\n      const denied = adminOnly\\(\\);`), action);
  }
  assert.match(api, /returning_now/);
  assert.match(api, /breakdown\("actor"\)/);
  for (const f of ["../app/api/asset/route.ts", "../app/api/asset/banners/route.ts"]) {
    assert.match(readFileSync(new URL(f, import.meta.url), "utf8"), /if \(!isPlatformAdmin\(user, env\) && !\(target\.owner_designs && \(await getRole\(db, user\.id, business\)\) === "owner"\)\) return fail\("admin_only"/);
  }
  // Messages to customers: the owner of the business, or Perkly for any business.
  assert.match(readFileSync(new URL("../app/api/special/route.ts", import.meta.url), "utf8"), /filter\(\(m\) => m\.role === "owner"\)[\s\S]*&& isPlatformAdmin\(user, env\)\)/);
  const dash = readFileSync(new URL("../app/dashboard.tsx", import.meta.url), "utf8");
  assert.match(dash, /\.\.\.\(manage \? \[\[Palette, "design"\], \[Users, "team"\], \[Settings, "settings"\]\]/);
  // The sign-up no longer saves a design itself: the server builds the starting card.
  assert.doesNotMatch(readFileSync(new URL("../app/start/start-flow.tsx", import.meta.url), "utf8"), /save_design|publish_design/);
});

test("counter sign-in: phone + date of birth, kept like a password, never for owners; branches carry an address", async () => {
  const { normalizeBirthDate } = await import("../lib/birth-date.ts");
  const now = new Date("2026-11-09T12:00:00Z");
  assert.equal(normalizeBirthDate("15031995", now), "15031995");
  assert.equal(normalizeBirthDate("15/3/1995", now), "15031995");
  assert.equal(normalizeBirthDate("31021995", now), null, "no such date");
  assert.equal(normalizeBirthDate("01012020", now), null, "too young to work");
  assert.equal(normalizeBirthDate("abc", now), null);
  const wl = readFileSync(new URL("../lib/server/worker-login.ts", import.meta.url), "utf8");
  assert.match(wl, /secret: await hashPassword\(birth\)/);
  const auth = readFileSync(new URL("../app/api/auth/route.ts", import.meta.url), "utf8");
  const login = auth.slice(auth.indexOf('case "worker_login"'), auth.indexOf('case "set_worker_login"'));
  assert.match(login, /limited\(db, phoneKey, 5, 900\)/);
  assert.match(login, /limited\(db, ipKey, 10, 900\)/);
  assert.match(login, /ownsAnyBusiness\(db, row\.id\)/);
  assert.match(login, /verifyPassword\(birth \?\? "", row\?\.worker_secret \?\? DUMMY_HASH\)/);
  const mig = readFileSync(new URL("../drizzle/0028_worker_phone_login.sql", import.meta.url), "utf8");
  assert.match(mig, /CREATE UNIQUE INDEX users_worker_phone/);
  assert.match(readFileSync(new URL("../drizzle/0027_worker_code_branches.sql", import.meta.url), "utf8"), /ALTER TABLE branches ADD COLUMN address TEXT/);
  assert.match(readFileSync(new URL("../public/manifest.webmanifest", import.meta.url), "utf8"), /"display": "standalone"/);
});

test("launch offer: New2026perkly, 99 ₪ for the first 20, Israel only", () => {
  assert.equal(fillPrices("{$launch}", "ILS", "he"), "99 ₪");
  const pricing = readFileSync(new URL("../lib/pricing.ts", import.meta.url), "utf8");
  assert.match(pricing, /LAUNCH = \{ code: "New2026perkly", price: 99, seats: 20 \}/);
  const plans = readFileSync(new URL("../app/landing/landing-client.tsx", import.meta.url), "utf8");
  // Shown until the one-year commitment plan (the same 99 ₪) is on offer.
  assert.match(plans, /currency === "ILS" && !withCommit && <LaunchOffer/);
  const copy = readFileSync(new URL("../app/landing/content.ts", import.meta.url), "utf8");
  assert.equal((copy.match(/launch: \{ tag: /g) || []).length, 3, "he, ar and en");
});

test("a Polar subscription linked by an admin keeps following its business in later webhooks", () => {
  const src = readFileSync(new URL("../app/api/billing/polar-webhook/route.ts", import.meta.url), "utf8");
  assert.match(src, /SELECT business FROM subscriptions WHERE external_subscription = \?/);
  const admin = readFileSync(new URL("../app/api/admin/route.ts", import.meta.url), "utf8");
  assert.match(admin, /case "polar_link":/);
});

// ---- Apple Wallet updates ----

test("apple wallet: the 'pass changed' query stays within D1's 8-term compound SELECT limit", () => {
  // Past bug: a 9th UNION made D1 refuse the query, and every iPhone's update request failed with 500.
  const src = readFileSync(new URL("../lib/server/apple-wallet.ts", import.meta.url), "utf8");
  const body = src.slice(src.indexOf("export async function passUpdated"), src.indexOf("const PASS_FORMAT"));
  const terms = (body.match(/UNION ALL/g) ?? []).length + 1;
  assert.ok(terms <= 8, `${terms} terms`);
});

// ---- Online booking ----
import * as booking from "../lib/booking.ts";

test("booking: a person's hours come from their special day, then the business's, then their week, then the business's week", () => {
  const week = [["09:00", "18:00"], ["09:00", "18:00"], ["09:00", "18:00"], ["09:00", "18:00"], ["09:00", "18:00"], ["09:00", "13:00"], null];
  const dana = { id: "d", hours: null };
  const avi = { id: "a", hours: JSON.stringify([null, ["12:00", "20:00"], null, null, null, null, null]) };
  // 2026-11-30 is a Monday.
  assert.deepEqual(booking.hoursOn("2026-11-30", dana, week, []), ["09:00", "18:00"]);
  assert.deepEqual(booking.hoursOn("2026-11-30", avi, week, []), ["12:00", "20:00"]);
  assert.equal(booking.hoursOn("2026-11-29", avi, week, []), null);
  const holiday = [{ staff: "", date: "2026-11-30", hours: null }];
  assert.equal(booking.hoursOn("2026-11-30", dana, week, holiday), null);
  // A person's own special day beats the business's holiday.
  assert.deepEqual(booking.hoursOn("2026-11-30", avi, week, [...holiday, { staff: "a", date: "2026-11-30", hours: '["10:00","12:00"]' }]), ["10:00", "12:00"]);
});

test("booking: free times skip busy ones, fit the length, and respect the notice", () => {
  const day = ["09:00", "12:00"];
  assert.deepEqual(booking.freeTimes(day, 30, 60, []), ["09:00", "09:30", "10:00", "10:30", "11:00"]);
  // Busy 10:00-10:45: nothing that overlaps it.
  assert.deepEqual(booking.freeTimes(day, 30, 60, [[600, 645]]), ["09:00", "11:00"]);
  assert.deepEqual(booking.freeTimes(day, 30, 30, [[600, 645]], 9 * 60 + 15), ["09:30", "11:00", "11:30"]);
  assert.deepEqual(booking.freeTimes(null, 30, 30, []), []);
  // Today: now + notice; tomorrow: free; a notice reaching into tomorrow carries over.
  assert.equal(booking.earliestOn("2026-11-30", "2026-11-30", 600, 60), 660);
  assert.equal(booking.earliestOn("2026-12-01", "2026-11-30", 600, 60), -1);
  assert.equal(booking.earliestOn("2026-12-01", "2026-11-30", 1380, 120), 60);
  assert.equal(booking.earliestOn("2026-11-29", "2026-11-30", 600, 60), null);
  assert.ok(booking.inWindow("2026-12-30", "2026-11-30", 30));
  assert.ok(!booking.inWindow("2026-12-31", "2026-11-30", 30));
});

test("booking: 'anyone' goes to the free person with the fewest appointments; services and changes are checked", () => {
  const free = new Map([["a", ["10:00", "10:30"]], ["b", ["10:00"]], ["c", ["11:00"]]]);
  assert.equal(booking.pickStaff("10:00", free, new Map([["a", 3], ["b", 1]]), ["a", "b", "c"]), "b");
  assert.equal(booking.pickStaff("10:30", free, new Map(), ["a", "b", "c"]), "a");
  assert.equal(booking.pickStaff("12:00", free, new Map(), ["a", "b", "c"]), null);
  assert.deepEqual(booking.unionTimes(free), ["10:00", "10:30", "11:00"]);
  const all = booking.parseBookServices(JSON.stringify([{ id: "cut", name: "תספורת", min: 30, price: 8000 }, { id: "dye", name: "צבע", min: 60 }, { id: "bad", name: "", min: 30 }]));
  assert.equal(all.length, 2);
  assert.deepEqual(booking.pickServices(all, ["dye", "cut"]), { list: all, minutes: 90, price: 8000 });
  assert.equal(booking.pickServices(all, ["nope"]), null);
  assert.equal(booking.pickServices(all, []), null);
  assert.ok(booking.staffServes({ services: null }, ["cut"]));
  assert.ok(!booking.staffServes({ services: '["dye"]' }, ["cut", "dye"]));
  const start = new Date(Date.UTC(2026, 11, 2, 10)).toISOString();
  assert.ok(booking.clientMayChange(start, Date.UTC(2026, 11, 1, 9), 24));
  assert.ok(!booking.clientMayChange(start, Date.UTC(2026, 11, 1, 11), 24));
  assert.deepEqual(booking.cleanRules({ days: 9999, notice: 30, auto: false }, { auto: true, days: 30, notice: 60, cancelHours: 24, prices: true }), { auto: false, days: 30, notice: 30, cancelHours: 24, prices: true });
});

test("booking is a switch: off by default, and every booking screen and API checks it", () => {
  const sql = readFileSync(new URL("../drizzle/0049_booking.sql", import.meta.url), "utf8");
  assert.match(sql, /booking_on INTEGER NOT NULL DEFAULT 0/);
  const pub = readFileSync(new URL("../lib/server/booking.ts", import.meta.url), "utf8");
  assert.match(pub, /booking_key = \? AND booking_on = 1/);
  const api = readFileSync(new URL("../app/api/booking/route.ts", import.meta.url), "utf8");
  assert.match(api, /!b\.booking_on\) return fail\("not_found", 404\)/);
  // The same time can't be taken twice: the insert checks for an overlap in the same statement.
  assert.match(pub, /WHERE NOT EXISTS \(SELECT 1 FROM bookings WHERE business = \?2 AND staff = \?4/);
});

// ---- The vet's pet file ----
import * as vet from "../lib/vet.ts";

test("vet: birth dates, ages, weights and the next due date", () => {
  assert.ok(vet.validBirth("2023-04-10") && vet.validBirth("2023-04"));
  for (const bad of ["2023-02-30", "1970-01-01", "2023-13", "10/4/2023", ""]) assert.ok(!vet.validBirth(bad), bad);
  assert.equal(vet.ageText("2023-09-15", "2026-11-26", "he"), "3 שנים וחודשיים");
  assert.equal(vet.ageText("2025-03", "2026-11-26", "he"), "שנה ו־8 חודשים");
  assert.equal(vet.ageText("2024-10-01", "2026-11-26", "he"), "שנתיים וחודש");
  assert.equal(vet.ageText("2025-03", "2026-11-26", "en"), "1 yr 8 mos");
  assert.equal(vet.ageText("2026-06-30", "2026-11-26", "he"), "4 חודשים");
  assert.equal(vet.ageText("2027-01-01", "2026-11-26", "he"), null);
  assert.equal(vet.parseKg("12,4"), 12400);
  assert.equal(vet.parseKg("0"), null);
  assert.equal(vet.parseKg("300"), null);
  assert.equal(vet.kgText(12400, "he"), "12.4 ק״ג");
  assert.equal(vet.nextDue("2026-01-31", 1), "2026-02-28");
  assert.equal(vet.nextDue("2026-01-10", 12), "2027-01-10");
  assert.equal(vet.nextDue(null, 12), null);
  assert.equal(vet.nextDue("2026-01-10", 12, "2026-05-01"), "2026-05-01");
});

test("vet: reminders a month, a week and the day before, never late, and never after the date", () => {
  const due = "2026-12-31";
  // 10:00 Israel (08:00 UTC in winter) a month before: the month reminder.
  assert.deepEqual(vet.careStageNow(due, [], new Date("2026-12-01T08:05:00Z")), { stage: "m30", skip: [] });
  // A due date set 3 days ahead: the month and week reminders already passed, so only "the day before" will come.
  assert.equal(vet.careStageNow("2026-12-04", [], new Date("2026-12-01T09:00:00Z")).stage, "d7");
  assert.deepEqual(vet.passedCareStages("2026-12-04", new Date("2026-12-01T09:00:00Z")), ["m30", "d7"]);
  assert.equal(vet.careStageNow(due, ["m30", "d7", "d1"], new Date("2026-12-30T09:00:00Z")), null);
  // Given just after midnight, a monthly treatment's "in a month" (10:00 that same day) is skipped, the week and day stay.
  assert.deepEqual(vet.passedCareStages("2026-12-27", new Date("2026-11-26T22:30:00Z"), "2026-11-27"), ["m30"]);
  assert.equal(vet.careStageNow(due, [], new Date("2027-01-02T09:00:00Z")), null);
  const msg = vet.careReminder("d7", "he", "מרפאת רקסי", "בונו", "חיסון כלבת", due);
  assert.match(msg, /בונו/);
  assert.match(msg, /31\.12/);
});

test("the vet file is a switch: off by default, and its API, booklet and reminders check it", () => {
  const sql = readFileSync(new URL("../drizzle/0050_vet.sql", import.meta.url), "utf8");
  assert.match(sql, /vet_on INTEGER NOT NULL DEFAULT 0/);
  assert.match(readFileSync(new URL("../app/api/vet/route.ts", import.meta.url), "utf8"), /!b\.vet_on\) return fail\("not_found", 404\)/);
  assert.match(readFileSync(new URL("../app/p/[key]/load.ts", import.meta.url), "utf8"), /b\.vet_on = 1/);
  assert.match(readFileSync(new URL("../lib/server/vet-reminders.ts", import.meta.url), "utf8"), /b\.vet_on = 1/);
});

test("admin income: what a subscription really pays (a discount shows), else the list price", () => {
  const orders = [
    { business: "hamdan", amount: 99, currency: "ILS", status: "paid" },
    { business: "hamdan", amount: 0, currency: "ILS", status: "paid" },
    { business: "yearly", amount: 1990, currency: "ILS", status: "paid" },
    { business: "failed", amount: 199, currency: "ILS", status: "failed" },
  ];
  assert.equal(paidMonthly("hamdan", "monthly", "ILS", orders), 99);
  assert.equal(paidMonthly("yearly", "yearly", "ILS", orders), 1990 / 12);
  assert.equal(paidMonthly("failed", "monthly", "ILS", orders), MONTHLY_PRICE_ILS);
  assert.equal(paidMonthly("new", "monthly", "ILS", []), MONTHLY_PRICE_ILS);
});

test("pages rendered on the server format dates without the browser's locale (no hydration mismatch)", () => {
  for (const f of ["../app/billing/billing-view.tsx", "../app/admin/b/[id]/admin-actions.tsx", "../app/admin/b/[id]/build-steps.tsx"]) {
    const src = readFileSync(new URL(f, import.meta.url), "utf8");
    assert.ok(!/toLocaleDateString\(/.test(src), f);
    assert.ok(!/typeof window === "undefined"/.test(src), f);
  }
});

test("vet record: microchip and batch numbers are cleaned and checked", () => {
  assert.equal(vet.cleanChip("985 112-000 123 456"), "985112000123456");
  assert.equal(vet.cleanChip("abc123"), "ABC123");
  assert.equal(vet.cleanChip(""), null);
  assert.equal(vet.cleanChip(null), null);
  assert.equal(vet.cleanChip("12"), undefined);
  assert.equal(vet.cleanChip("985#112"), undefined);
  assert.equal(vet.cleanLot(" A123/B-4.5 "), "A123/B-4.5");
  assert.equal(vet.cleanLot(""), null);
  assert.equal(vet.cleanLot("lot 12"), undefined);
  assert.equal(vet.cleanLot("x".repeat(31)), undefined);
});

test("vet record: the owner's booklet and certificate show only the history entries shared with them", () => {
  const load = readFileSync(new URL("../app/p/[key]/load.ts", import.meta.url), "utf8");
  assert.match(load, /petsOf\(db, row\.business_id, row\.id, true\)/);
  const server = readFileSync(new URL("../lib/server/vet.ts", import.meta.url), "utf8");
  assert.match(server, /sharedOnly \? "AND shared = 1" : ""/);
  // The booklet itself carries no name or phone; only the printable certificate does.
  assert.match(readFileSync(new URL("../app/p/[key]/page.tsx", import.meta.url), "utf8"), /data\.owner = \{ name: "", phone: "" \}/);
});

test("whatsapp: numbers, stop and start words, retries, and the template texts", () => {
  assert.equal(wa.waTo("+972501234567"), "972501234567");
  assert.equal(wa.waTo("0501234567"), null);
  assert.equal(wa.waFrom("972501234567"), "+972501234567");
  assert.equal(wa.waFrom("abc"), null);
  for (const w of ["STOP", "stop.", " הסר ", "הסרה", "إيقاف", "الغاء"]) assert.equal(wa.waCommand(w), "stop", w);
  for (const w of ["START", "הפעל", "تشغيل"]) assert.equal(wa.waCommand(w), "start", w);
  assert.equal(wa.waCommand("תודה, אגיע"), null);
  assert.equal(wa.waRetryAfter(400, 1), null);
  assert.equal(wa.waRetryAfter(429, 1), 5 * 60_000);
  assert.equal(wa.waRetryAfter(503, 3), null);
  assert.equal(wa.waLang("ru"), "en");
  // Meta refuses a template that starts or ends with a variable; every language has the same variables.
  for (const [name, langs] of Object.entries(wa.WA_TEMPLATE_TEXT)) {
    const vars = (b) => (b.match(/\{\{\d\}\}/g) ?? []).join();
    for (const [l, { body, footer }] of Object.entries(langs)) {
      assert.ok(!/^\{\{/.test(body) && !/\}\}$/.test(body.trim()), `${name}/${l} starts or ends with a variable`);
      assert.equal(vars(body), vars(langs.he.body), `${name}/${l} variables`);
      assert.ok(footer.length > 0 && footer.length <= 60, `${name}/${l} footer`);
    }
  }
});

test("opening hours: open or closed now, the next opening, and the default 08:00-22:00", () => {
  // Tuesday 1.12.2026: 12:00 Israel = 10:00Z (winter, UTC+2).
  const tue = (hm) => new Date(`2026-12-01T${hm}:00+02:00`);
  assert.equal(oh.isOpen(oh.OPEN_DEFAULT, tue("12:00")), true);
  assert.equal(oh.isOpen(oh.OPEN_DEFAULT, tue("07:59")), false);
  assert.equal(oh.isOpen(oh.OPEN_DEFAULT, tue("22:00")), false);
  assert.equal(oh.nextOpen(oh.OPEN_DEFAULT, tue("23:30")).toISOString(), new Date("2026-12-02T08:00:00+02:00").toISOString());
  assert.equal(oh.nextOpen(oh.OPEN_DEFAULT, tue("06:00")).toISOString(), new Date("2026-12-01T08:00:00+02:00").toISOString());
  assert.equal(oh.nextOpen(oh.OPEN_DEFAULT, tue("12:00")).toISOString(), tue("12:00").toISOString(), "open now: now");
  // Closed Tuesday to Thursday: from Tuesday noon, next is Friday 09:00.
  const h = [["09:00", "18:00"], ["09:00", "18:00"], null, null, null, ["09:00", "14:00"], null];
  assert.equal(oh.isOpen(h, tue("12:00")), false);
  assert.equal(oh.nextOpen(h, tue("12:00")).toISOString(), new Date("2026-12-04T09:00:00+02:00").toISOString());
  // Summer time (UTC+3).
  assert.equal(oh.isOpen(oh.OPEN_DEFAULT, new Date("2026-07-01T05:30:00Z")), true, "08:30 in July");
  assert.equal(oh.parseOpenHours("nonsense"), oh.OPEN_DEFAULT);
  assert.equal(oh.validOpenHours([null, null, null, null, null, null, null]), false, "at least one day open");
  assert.equal(oh.validOpenHours(h), true);
  assert.equal(oh.validOpenHours([["10:00", "09:00"], null, null, null, null, null, null]), false);
});

test("one-year commitment plan: 99 a month in shekels, its own Polar product, sold only where set", async () => {
  const { productsFor, commitConfigured } = await import("../lib/server/polar.ts");
  const env = { POLAR_ACCESS_TOKEN: "t", POLAR_PRODUCT_ID: "prod_month", POLAR_WEBHOOK_SECRET: "s", POLAR_PRODUCT_ID_COMMIT: "prod_commit", POLAR_PRODUCT_ID_USD: "prod_usd" };
  assert.equal(planOf("prod_commit", env), "commit");
  assert.equal(monthlyValue("commit"), 99);
  assert.equal(PRICES.ILS.commit, 99);
  assert.equal(PRICES.ILS.monthly, 199);
  assert.equal(fillPrices("{$m} או {$c} לחודש", "ILS", "he"), "199 ₪ או 99 ₪ לחודש");
  assert.equal(productsFor(env, "ILS").commit, "prod_commit");
  assert.equal(productsFor(env, "USD").commit, undefined, "abroad: no commitment plan");
  assert.equal(commitConfigured(env, "ILS"), true);
  assert.equal(commitConfigured(env, "USD"), false);
  assert.equal(commitConfigured({ ...env, POLAR_PRODUCT_ID_COMMIT: "" }, "ILS"), false, "not offered until the product is set");
});

test("commitment plan: an early cancellation keeps charging two more months, then ends by itself", () => {
  const start = "2026-01-15T10:00:00.000Z"; // first charge (after the trial)
  const st = (hold = null, ending = false) => ({ start, hold, ending });
  const sub = (cancel, periodEnd, status = "active") => ({ status, cancelAtPeriodEnd: cancel, periodEnd });
  // Cancelled on 20.3, period ends 15.4: held until 20.5 (two months).
  let r = cm.commitAction(sub(true, "2026-04-15T10:00:00.000Z"), st(), "2026-03-20T09:00:00.000Z");
  assert.deepEqual(r, { action: "uncancel", hold: "2026-05-20T09:00:00.000Z" });
  assert.equal(cm.endsOn("2026-04-15T10:00:00.000Z", r.hold), "2026-06-15T10:00:00.000Z", "two more charges (15.4 and 15.5), ends 15.6");
  // Our own uncancel comes back from Polar: still held, nothing to do.
  assert.equal(cm.commitAction(sub(false, "2026-04-15T10:00:00.000Z"), st(r.hold), "2026-03-20T09:01:00.000Z").action, "none");
  // Cancelling again keeps the first date.
  assert.deepEqual(cm.commitAction(sub(true, "2026-04-15T10:00:00.000Z"), st(r.hold), "2026-04-01T00:00:00.000Z"), { action: "uncancel", hold: r.hold });
  // Renewed on 15.4 (to 15.5): not yet. Renewed on 15.5 (to 15.6): covers 20.5, set to end.
  assert.equal(cm.commitAction(sub(false, "2026-05-15T10:00:00.000Z"), st(r.hold), "2026-04-15T10:01:00.000Z").action, "none");
  assert.equal(cm.commitAction(sub(false, "2026-06-15T10:00:00.000Z"), st(r.hold), "2026-05-15T10:01:00.000Z").action, "cancel");
  // Near the end of the year: only to the end of the 12 months (15.1.2027).
  r = cm.commitAction(sub(true, "2026-12-15T10:00:00.000Z"), st(), "2026-12-01T00:00:00.000Z");
  assert.deepEqual(r, { action: "uncancel", hold: "2027-01-15T10:00:00.000Z" });
  assert.equal(cm.commitAction(sub(true, "2027-01-15T10:00:00.000Z"), st(), "2026-12-20T00:00:00.000Z").action, "allow", "the period already reaches the end of the year");
  // In the free trial, or after the 12 months: cancelling is free.
  assert.equal(cm.commitAction(sub(true, "2026-01-15T10:00:00.000Z"), st(), "2026-01-05T00:00:00.000Z").action, "allow");
  assert.equal(cm.commitAction(sub(true, "2027-02-15T10:00:00.000Z"), st(), "2027-01-20T00:00:00.000Z").action, "allow");
  // Already set to end and the owner takes it back: it simply goes on.
  assert.deepEqual(cm.commitAction(sub(false, "2026-06-15T10:00:00.000Z"), st("2026-05-20T09:00:00.000Z", true), "2026-05-20T00:00:00.000Z"), { action: "release", hold: null });
  // Not active (past due, canceled): nothing.
  assert.equal(cm.commitAction(sub(true, "2026-04-15T10:00:00.000Z", "past_due"), st(), "2026-03-20T09:00:00.000Z").action, "none");
  assert.equal(cm.commitStart("2026-01-01T10:00:00.000Z", "2026-01-15T10:00:00.000Z"), "2026-01-15T10:00:00.000Z");
});

test("the commitment product is set for production", () => {
  assert.match(readFileSync(new URL("../wrangler.jsonc", import.meta.url), "utf8"), /"POLAR_PRODUCT_ID_COMMIT": "ca2cd651-b4a6-4c77-b2ec-224da7606083"/);
});

test("the counter kit is a gift with any paid plan in Israel, owed once after the first payment", async () => {
  const { kitIncluded, KIT_ELIGIBLE_SQL } = await import("../lib/pricing.ts");
  assert.equal(kitIncluded("commit"), true);
  assert.equal(kitIncluded("monthly"), true);
  assert.equal(kitIncluded(null), false);
  assert.equal(KIT_ELIGIBLE_SQL, "(kit_promised = 1 OR currency = 'ILS')", "in shekels (abroad: only if promised before)");
  const hook = readFileSync(new URL("../app/api/billing/polar-webhook/route.ts", import.meta.url), "utf8");
  assert.match(hook, /kitIncluded\(kitPlan\)/);
  assert.match(hook, /kit_due IS NULL AND \$\{KIT_ELIGIBLE_SQL\}/);
  const tz = readFileSync(new URL("../lib/server/tranzila.ts", import.meta.url), "utf8");
  assert.match(tz, /kit_due IS NULL AND \$\{KIT_ELIGIBLE_SQL\}/);
  // The migration, on a real database: a live commitment subscriber not yet owed a kit is marked; nobody else.
  const { DatabaseSync } = await import("node:sqlite");
  const { readdirSync } = await import("node:fs");
  const db = new DatabaseSync(":memory:");
  const dir = new URL("../drizzle/", import.meta.url);
  const files = readdirSync(dir).filter((f) => f.endsWith(".sql")).sort();
  const at = files.indexOf("0062_kit_promised.sql");
  assert.ok(at > 0);
  const run = (f) => db.exec(readFileSync(new URL(f, dir), "utf8").replaceAll("--> statement-breakpoint", ""));
  files.slice(0, at).forEach(run);
  const now = "2026-12-09T10:00:00.000Z";
  for (const id of ["trial", "paid", "owed", "monthly", "gone"]) db.prepare("INSERT INTO businesses(id, owner, name, reward, target, color, created) VALUES(?, 'u', ?, 'r', 5, '#000000', ?)").run(id, id, now);
  const sub = db.prepare("INSERT INTO subscriptions(business, status, plan, external_subscription, updated, commit_start) VALUES(?, ?, 'p', ?, ?, ?)");
  sub.run("trial", "trialing", "s1", now, "2026-12-20T10:00:00.000Z");
  sub.run("paid", "active", "s2", now, "2026-11-01T10:00:00.000Z");
  sub.run("owed", "active", "s3", now, "2026-10-01T10:00:00.000Z");
  sub.run("monthly", "active", "s4", now, null);
  sub.run("gone", "canceled", "s5", now, "2026-09-01T10:00:00.000Z");
  db.prepare("UPDATE businesses SET kit_due = ? WHERE id = 'owed'").run(now);
  run(files[at]);
  const promised = db.prepare("SELECT id FROM businesses WHERE kit_promised = 1 ORDER BY id").all().map((r) => r.id);
  assert.deepEqual(promised, ["paid", "trial"]);
});

test("Polar sells no physical items: the counter kit is Perkly's own gift, not part of a plan sold through Polar; the commitment's early cancellation is shown before checkout", () => {
  const read = (f) => readFileSync(new URL(f, import.meta.url), "utf8");
  const content = read("../app/landing/content.ts");
  const start = read("../app/start/start-flow.tsx");
  const billing = read("../app/billing/billing-view.tsx");
  const terms = read("../app/terms/page.tsx");
  for (const [name, text] of [["landing", content], ["sign-up", start], ["billing", billing], ["terms", terms]]) {
    assert.doesNotMatch(text, /ערכת (ה)?קופה כלולה|כלולה במנוי השנתי|counter kit (is )?included|طقم الصندوق مشمول/, name);
  }
  // The landing page's plan card: the cancellation terms sit before its button, in every language.
  assert.equal((content.match(/cancel: "/g) || []).length, 3);
  assert.match(read("../app/landing/landing-client.tsx"), /committed && <p className="lp-plan-cancel">\{c\.commit\.cancel\}<\/p>\}\n\s*<a href=/);
  assert.match(start, /בביטול לפני תום השנה ממשיכים לשלם עוד חודשיים/);
  assert.match(terms, /בביטול לפני תום 12 החודשים, החיוב החודשי נמשך עוד חודשיים/);
  assert.match(terms, /הערכה אינה חלק ממה שנמכר דרך Polar: Perkly נותנת ושולחת אותה ישירות/);
  assert.match(read("../app/terms/terms-en.tsx"), /keeps the monthly charge going for two more months/);
});

test("tranzila: request signing follows the docs (HMAC-SHA256 hex of the app key, keyed with secret + time + nonce)", async () => {
  const { authHeaders } = await import("../lib/tranzila.ts");
  const { createHmac } = await import("node:crypto");
  const h = await authHeaders("pubkey", "secretkey", 1_700_000_000_123, "abc");
  assert.equal(h["X-tranzila-api-request-time"], "1700000000");
  assert.equal(h["X-tranzila-api-nonce"], "abc");
  assert.equal(h["X-tranzila-api-app-key"], "pubkey");
  assert.equal(h["X-tranzila-api-access-token"], createHmac("sha256", "secretkey1700000000abc").update("pubkey").digest("hex"));
  const fresh = await authHeaders("pubkey", "secretkey");
  assert.equal(fresh["X-tranzila-api-nonce"].length, 80);
});

test("tranzila: the signed state can't be forged, changed or reused late", async () => {
  const { signState, readState } = await import("../lib/tranzila.ts");
  const now = Date.now();
  const s = { b: "biz1", p: "commit", m: "new", u: "u1", f: "billing", t: now };
  const v = await signState("sec", s);
  assert.deepEqual(await readState("sec", v, now), s);
  assert.equal(await readState("other", v, now), null);
  const [body, mac] = v.split(".");
  const forged = Buffer.from(JSON.stringify({ ...s, b: "biz2" })).toString("base64url");
  assert.equal(await readState("sec", `${forged}.${mac}`, now), null);
  assert.equal(await readState("sec", `${body}.${"0".repeat(32)}`, now), null);
  assert.equal(await readState("sec", v, now + 4 * 3600_000), null);
  assert.equal(await readState("sec", "", now), null);
});

test("tranzila: amounts, expiry, retries", async () => {
  const { chargeAmount, cardExpiry, cardExpired, nextTry, RETRY_DAYS, iframeParams } = await import("../lib/tranzila.ts");
  assert.equal(chargeAmount("monthly"), 199);
  assert.equal(chargeAmount("commit"), 99);
  assert.deepEqual(cardExpiry({ expmonth: "7", expyear: "28" }), { month: 7, year: 2028 });
  assert.deepEqual(cardExpiry({ expdate: "1129" }), { month: 11, year: 2029 });
  assert.equal(cardExpiry({ expmonth: "13", expyear: "28" }), null);
  assert.equal(cardExpired(11, 2026, new Date("2026-12-03")), true);
  assert.equal(cardExpired(12, 2026, new Date("2026-12-03")), false);
  const now = new Date("2026-12-03T10:00:00Z");
  assert.equal(nextTry(1, now), "2026-12-04T10:00:00.000Z");
  assert.equal(nextTry(3, now), "2026-12-10T10:00:00.000Z");
  assert.equal(nextTry(RETRY_DAYS.length + 1, now), null);
  const q = iframeParams({ plan: "commit", state: "st.x", origin: "https://perkly.shop", company: "קפה", contact: "דנה", email: "d@x.com" });
  assert.equal(q.tranmode, "N");
  assert.equal(q.sum, "99");
  assert.equal(q.hidesum, "1");
  assert.equal(q.notify_url_address, "https://perkly.shop/api/billing/tranzila/notify");
  assert.equal(q.pk, "st.x");
});

// Staff & customer report (/report/activity).
test("report range: whole Israel days, both ends included", () => {
  const r = reportRange("2026-12-01", "2026-12-31", new Date("2026-12-05T10:00:00Z"));
  assert.equal(r.from, "2026-12-01");
  assert.equal(r.to, "2026-12-31");
  // Winter: Israel is UTC+2, so the day starts at 22:00 UTC the evening before.
  assert.equal(r.start, "2026-11-30T22:00:00.000Z");
  assert.equal(r.end, "2026-12-31T22:00:00.000Z");
});

test("report range: summer time (UTC+3)", () => {
  const r = reportRange("2026-07-10", "2026-07-10");
  assert.equal(r.start, "2026-07-09T21:00:00.000Z");
  assert.equal(r.end, "2026-07-10T21:00:00.000Z");
});

test("report range: defaults to this month so far", () => {
  const r = reportRange(null, null, new Date("2026-12-05T23:30:00Z"));
  // 23:30 UTC on the 5th is already the 6th in Israel.
  assert.equal(r.from, "2026-12-01");
  assert.equal(r.to, "2026-12-06");
});

test("report range: refuses bad and too long ranges", () => {
  assert.equal(reportRange("2026-12-10", "2026-12-01"), null);
  assert.equal(reportRange("2025-01-01", "2026-12-31"), null);
  assert.ok(reportRange("2025-12-31", "2026-12-31"));
  assert.ok(MAX_DAYS >= 365);
  // Garbage falls back to the defaults rather than reaching the query.
  assert.ok(reportRange("'; DROP", "x", new Date("2026-12-05T10:00:00Z")));
});

test("quick ranges", () => {
  assert.deepEqual(quickRange("today", "2026-12-05"), { from: "2026-12-05", to: "2026-12-05" });
  // 5 Dec 2026 is a Saturday: the week started on Sunday 29 Nov.
  assert.deepEqual(quickRange("week", "2026-12-05"), { from: "2026-11-29", to: "2026-12-05" });
  assert.deepEqual(quickRange("week", "2026-11-29"), { from: "2026-11-29", to: "2026-11-29" });
  assert.deepEqual(quickRange("month", "2026-12-05"), { from: "2026-12-01", to: "2026-12-05" });
  assert.deepEqual(quickRange("last_month", "2026-12-05"), { from: "2026-11-01", to: "2026-11-30" });
  assert.deepEqual(quickRange("last_month", "2026-01-15"), { from: "2025-12-01", to: "2025-12-31" });
  assert.deepEqual(quickRange("last_month", "2028-03-31"), { from: "2028-02-01", to: "2028-02-29" });
});

test("action labels", () => {
  assert.equal(kindKey("stamp"), "ev_stamp");
  assert.equal(kindKey("balance_adjust"), "ev_balance_adjust");
  assert.equal(kindKey("something_new"), null);
});

test("CSV: BOM, quoting, no formulas", () => {
  const out = toCsv([["שם", "הערה"], ["דנה", 'אמרה "שלום", ותודה'], ["=HYPERLINK(1)", -3], ["+972", "@x"]]);
  assert.ok(out.startsWith("﻿"));
  const lines = out.slice(1).split("\r\n");
  assert.equal(lines[0], "שם,הערה");
  assert.equal(lines[1], 'דנה,"אמרה ""שלום"", ותודה"');
  assert.equal(lines[2], "'=HYPERLINK(1),-3");
  assert.equal(lines[3], "'+972,'@x");
});

// The library: reminder settings, book numbers, readers.
test("library reminders: the librarian's days and hours", () => {
  const cfg = parseRemind({ w: { on: true, days: 3, time: "16:30" }, d1: { on: false, time: "10:00" }, d0: { on: true, time: "08:00" } });
  const t = stageTimes("2026-12-10", cfg);
  assert.equal(new Date(t.w).toISOString(), "2026-12-07T14:30:00.000Z");
  assert.equal(t.d1, undefined);
  assert.equal(new Date(t.d0).toISOString(), "2026-12-10T06:00:00.000Z");
  // The day before is off: nothing then, and on the day the "d0" one.
  assert.equal(dueStage("2026-12-10", ["w"], new Date("2026-12-09T09:00:00Z"), cfg), null);
  assert.deepEqual(dueStage("2026-12-10", ["w"], new Date("2026-12-10T06:30:00Z"), cfg), { stage: "d0", skip: [] });
  // A new loan: a reminder already past is never sent late.
  assert.deepEqual(passedStages("2026-12-09", new Date("2026-12-07T15:00:00Z"), cfg), ["w"]);
});

test("library reminders: saved settings are checked, bad ones fall back", () => {
  assert.equal(parseRemind(null).w.days, 7);
  assert.equal(parseRemind("{bad json").d0.time, "09:00");
  assert.equal(parseRemind({ w: { days: 99 } }).w.days, 7);
  assert.equal(validRemind({ w: { on: true, days: 1, time: "10:00" }, d1: { on: true, time: "10:00" }, d0: { on: true, time: "09:00" } }), null);
  assert.equal(validRemind({ w: { on: true, days: 5, time: "03:00" }, d1: { on: true, time: "10:00" }, d0: { on: true, time: "09:00" } }), null);
  assert.ok(validRemind({ w: { on: false, days: 14, time: "21:30" }, d1: { on: true, time: "07:00" }, d0: { on: true, time: "09:00" } }));
});

test("library reminders: the early one says how many days", () => {
  assert.match(libReminder("w", "he", "ספרייה", ["דיונה"], "2026-12-10", false, 3), /בעוד 3 ימים/);
  assert.match(libReminder("w", "he", "ספרייה", ["דיונה"], "2026-12-10", false, 14), /בעוד שבועיים/);
  assert.match(libReminder("w", "ar", "مكتبة", ["كتاب"], "2026-12-10", false, 5), /بعد 5 أيام/);
  assert.match(libReminder("w", "en", "Library", ["Dune"], "2026-12-10", false), /in a week/);
});

test("library: book numbers and pasted lists", () => {
  assert.equal(cleanBookNo(" 124 "), "124");
  assert.equal(cleanBookNo("A-12/3"), "A-12/3");
  assert.equal(cleanBookNo("12 3"), "");
  assert.equal(cleanBookNo("-5"), "");
  assert.equal(cleanBookNo(17), "17");
  const r = parseBookLines("1, הנסיך הקטן\n2\tהארי פוטר\n\n3; Matilda\nbad line\n1, כפול\n4,");
  assert.deepEqual(r.books.map((b) => b.number), ["1", "2", "3"]);
  assert.equal(r.books[1].title, "הארי פוטר");
  assert.equal(r.bad, 2);
});

test("library: a reader's date of birth and age", () => {
  assert.ok(validBirthDate("2015-03-04", "2026-12-07"));
  assert.equal(validBirthDate("2027-01-01", "2026-12-07"), false);
  assert.equal(validBirthDate("1899-12-31", "2026-12-07"), false);
  assert.equal(validBirthDate("2015-02-30", "2026-12-07"), false);
  assert.equal(ageOn("2015-12-08", "2026-12-07"), 10);
  assert.equal(ageOn("2015-12-07", "2026-12-07"), 11);
});

// Reading the librarian's own spreadsheet (Excel .xlsx or CSV).
test("sheet: shared strings, inline strings, numbers, gaps and entities", () => {
  const shared = '<sst><si><t>מספר</t></si><si><t>שם</t></si><si><r><t>הנסיך </t></r><r><t>הקטן</t></r></si><si><t>A &amp; B</t></si></sst>';
  const sheet = '<worksheet><sheetData>'
    + '<row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>1</v></c></row>'
    + '<row r="2"><c r="A2"><v>12</v></c><c r="B2" t="s"><v>2</v></c></row>'
    + '<row r="3"><c r="A3"><v>13.0</v></c><c r="C3" t="inlineStr"><is><t>רחוק</t></is></c></row>'
    + '<row r="4"></row>'
    + '<row r="5"><c r="A5" t="str"><v>A-1</v></c><c r="B5" t="s"><v>3</v></c></row>'
    + '</sheetData></worksheet>';
  const rows = readXlsxParts({ shared, sheets: { "xl/worksheets/sheet1.xml": sheet } });
  assert.deepEqual(rows, [["מספר", "שם"], ["12", "הנסיך הקטן"], ["13", "", "רחוק"], ["A-1", "A & B"]]);
});

test("sheet: CSV with quotes, semicolons and Windows line ends", () => {
  assert.deepEqual(readCsv('\ufeffמספר;שם\r\n1;"ספר; עם ""מרכאות"""\r\n\r\n2;שני'), [["מספר", "שם"], ["1", 'ספר; עם "מרכאות"'], ["2", "שני"]]);
  assert.deepEqual(readCsv("1\tא\n2\tב"), [["1", "א"], ["2", "ב"]]);
});

test("sheet: finds the number and title columns", () => {
  assert.deepEqual(guessColumns([["הערות", "מספר ספר", "שם הספר", "מחבר"], ["", "1", "א", "ב"]]), { header: true, number: 1, title: 2 });
  assert.deepEqual(guessColumns([["Title", "No."], ["Dune", "5"]]), { header: true, number: 1, title: 0 });
  assert.deepEqual(guessColumns([["רقم", "اسم الكتاب"], ["1", "كتاب"]]), { header: true, number: 0, title: 1 });
  // No header words: the numbers column and the longest text.
  assert.deepEqual(guessColumns([["1", "x", "הנסיך הקטן"], ["2", "y", "מטילדה המופלאה"]]), { header: false, number: 0, title: 2 });
});

test("sheet: a real Excel file, its first sheet only", async (t) => {
  const path = "/tmp/claude-0/-home-claude/e4e4081a-c141-567e-afa0-2071b1669d71/scratchpad/xl/books.xlsx";
  if (!existsSync(path)) return t.skip("sample file not here");
  const rows = await readSheetFile(new File([readFileSyncX(path)], "books.xlsx"));
  assert.deepEqual(rows[0], ["הערות", "מספר ספר", "שם הספר", "מחבר"]);
  assert.deepEqual(rows[1].slice(1, 3), ["101", "הנסיך הקטן"]);
  assert.equal(rows[5][2], 'ספר עם "מרכאות" & סימנים');
  assert.equal(rows.length, 1 + 5 + 1200);
  await assert.rejects(readSheetFile(new File([new Uint8Array([0xd0, 0xcf, 0x11, 0xe0, 0, 0, 0, 0])], "old.xls")), /old_excel/);
  await assert.rejects(readSheetFile(new File(["hello"], "x.pdf")), /not_sheet/);
});

// My Library: the contract decides access (libraries pay outside the site).
test("library contract: open, ending soon, ended (freeze or continue), frozen", () => {
  const t = "2026-12-08";
  assert.deepEqual(libraryAccess({ lib_until: null, lib_after: "freeze", lib_frozen: null }, t), { ok: true, until: null, endsSoon: false, overdue: false });
  assert.deepEqual(libraryAccess({ lib_until: "2027-06-30", lib_after: "freeze", lib_frozen: null }, t), { ok: true, until: "2027-06-30", endsSoon: false, overdue: false });
  assert.equal(libraryAccess({ lib_until: "2026-12-20", lib_after: "freeze", lib_frozen: null }, t).endsSoon, true);
  // The last day itself is still open.
  assert.equal(libraryAccess({ lib_until: "2026-12-08", lib_after: "freeze", lib_frozen: null }, t).ok, true);
  assert.deepEqual(libraryAccess({ lib_until: "2026-12-07", lib_after: "freeze", lib_frozen: null }, t), { ok: false, code: "library_ended", until: "2026-12-07" });
  assert.deepEqual(libraryAccess({ lib_until: "2026-12-07", lib_after: "continue", lib_frozen: null }, t), { ok: true, until: "2026-12-07", endsSoon: false, overdue: true });
  assert.equal(libraryAccess({ lib_until: "2027-06-30", lib_after: "continue", lib_frozen: "2026-12-01T10:00:00Z" }, t).code, "library_frozen");
});

test("library contract: Perkly is told once per end date, 14 days before", () => {
  const t = "2026-12-08";
  assert.equal(libraryAlertDue({ lib_until: "2026-12-30", lib_alerted: null, lib_frozen: null }, t), false);
  assert.equal(libraryAlertDue({ lib_until: "2026-12-22", lib_alerted: null, lib_frozen: null }, t), true);
  assert.equal(libraryAlertDue({ lib_until: "2026-12-22", lib_alerted: "2026-12-22", lib_frozen: null }, t), false);
  // A new end date: told again.
  assert.equal(libraryAlertDue({ lib_until: "2026-12-20", lib_alerted: "2026-06-30", lib_frozen: null }, t), true);
  assert.equal(libraryAlertDue({ lib_until: "2026-12-10", lib_alerted: null, lib_frozen: "x" }, t), false);
});

test("sheet: optional book columns by their headers", () => {
  assert.deepEqual(guessExtraColumns(["מספר", "שם הספר", "מחבר", "קטגוריה", "מדף", "ISBN", "עותקים"], [0, 1]), { author: 2, category: 3, shelf: 4, isbn: 5, copies: 6 });
  assert.deepEqual(guessExtraColumns(["No.", "Title", "Genre"], [0, 1]), { author: -1, category: 2, shelf: -1, isbn: -1, copies: -1 });
});

test("library code: a postal code, upper case, 3-16 characters", () => {
  assert.equal(cleanLibraryCode(" 20190 "), "20190");
  assert.equal(cleanLibraryCode(20190), "20190");
  assert.equal(cleanLibraryCode("20190-b"), "20190-B");
  assert.equal(cleanLibraryCode("12"), "");
  assert.equal(cleanLibraryCode("a@b.com"), "");
  assert.equal(cleanLibraryCode("-123"), "");
});

// A gift from the owner on a balance or points card.
test("gift message: default wording, first name, the amount and the business", () => {
  assert.equal(giftMessage("", { name: "דנה כהן", amount: "50 ₪", business: "קפה ים" }, "he"), "🎁 דנה, קיבלת מתנה מקפה ים: 50 ₪!");
  assert.equal(giftMessage("", { name: "Dana", amount: "₪50", business: "Sea Cafe" }, "en"), "🎁 Dana, you got a gift from Sea Cafe: ₪50!");
  assert.ok(giftMessage("", { name: "رنا", amount: "50 ₪", business: "مقهى" }, "ar").includes("هدية"));
  assert.equal(giftDefault("ru"), giftDefault("en"));
});

test("gift message: the owner's own wording, and the amount added when it is missing", () => {
  assert.equal(giftMessage("{name}, הפתעה! {amount} מתנה ליום ההולדת", { name: "יוסי", amount: "100 נקודות", business: "x" }, "he"), "יוסי, הפתעה! 100 נקודות מתנה ליום ההולדת");
  assert.equal(giftMessage("תודה שאתם איתנו", { name: "יוסי", amount: "20 ₪", business: "x" }, "he"), "תודה שאתם איתנו (20 ₪)");
  // A missing name leaves no stray space before the comma.
  assert.equal(giftMessage("{name}, מתנה: {amount}", { name: "", amount: "5 ₪", business: "x" }, "he"), ", מתנה: 5 ₪".trim());
});

test("gift wording is cleaned and capped", () => {
  assert.equal(cleanGiftText("  שלום\n<b>עולם</b>  "), "שלום  b עולם /b".replace(/\s+/g, " "));
  assert.equal(cleanGiftText("x".repeat(500)).length, 200);
  assert.equal(cleanGiftText(5), "");
  assert.equal(pointsText(100, "he"), "100 נקודות");
  assert.equal(pointsText(1, "en"), "1 point");
});

test("events card: an event from the form, places, the waiting list in order, and the door", async () => {
  const { cleanEvent, cleanSeats, newStatus, promotions, doorVerdict, atTheDoor, eventFace, evMessage, remindDue } = await import("../lib/events.ts");
  const ok = cleanEvent({ title: "  أمسية   موسيقية ", date: "2026-12-24", time: "20:00", place: "قاعة جسور", seats: "120", price: "50 ₪", perBooking: "" });
  assert.equal(ok.ok, true);
  assert.equal(ok.event.title, "أمسية موسيقية");
  assert.equal(ok.event.seats, 120);
  assert.equal(ok.event.perBooking, 10);
  assert.equal(ok.startsAt, "2026-12-24T18:00:00.000Z");
  assert.equal(cleanEvent({ title: "", date: "2026-12-24", time: "20:00" }).code, "ev_title");
  assert.equal(cleanEvent({ title: "x", date: "2026-02-30", time: "20:00" }).code, "ev_when");
  assert.equal(cleanEvent({ title: "x", date: "2026-12-24", time: "20:00", seats: -3 }).code, "ev_seats");
  assert.equal(cleanEvent({ title: "x", date: "2026-12-24", time: "20:00", seats: "" }).event.seats, 0);
  assert.equal(cleanSeats(3, 10), 3);
  assert.equal(cleanSeats("4", 10), 4);
  assert.equal(cleanSeats(11, 10), null);
  assert.equal(cleanSeats(0, 10), null);
  // Where a booking goes.
  assert.equal(newStatus(10, 6, 4, true), "unpaid");
  assert.equal(newStatus(10, 6, 4, false), "confirmed");
  assert.equal(newStatus(10, 6, 4, true, true), "confirmed");
  assert.equal(newStatus(10, 7, 4, true), "waiting");
  assert.equal(newStatus(10, 2, 1, true, false, 1), "waiting", "someone already waits: no jumping the line");
  assert.equal(newStatus(0, 999, 5, false), "confirmed", "no limit");
  // The line keeps its order.
  const line = [{ id: "a", seats: 2 }, { id: "b", seats: 5 }, { id: "c", seats: 1 }];
  assert.deepEqual(promotions(10, 6, line), ["a"]);
  assert.deepEqual(promotions(10, 3, line), ["a", "b"]);
  assert.deepEqual(promotions(10, 2, line), ["a", "b", "c"]);
  assert.deepEqual(promotions(0, 50, line), ["a", "b", "c"]);
  // The door.
  assert.equal(doorVerdict({ status: "confirmed", entered: null }), "ok");
  assert.equal(doorVerdict({ status: "confirmed", entered: "2026-12-24T18:05:00Z" }), "entered");
  assert.equal(doorVerdict({ status: "unpaid", entered: null }), "unpaid");
  assert.equal(doorVerdict({ status: "waiting", entered: null }), "waiting");
  const at = "2026-12-24T18:00:00.000Z";
  assert.equal(atTheDoor(at, new Date("2026-12-24T09:00:00Z")), true);
  assert.equal(atTheDoor(at, new Date("2026-12-23T09:00:00Z")), false);
  assert.equal(atTheDoor(at, new Date("2026-12-25T01:00:00Z")), true);
  assert.equal(atTheDoor(at, new Date("2026-12-25T03:00:00Z")), false);
  // The card's face, in Arabic.
  assert.deepEqual(eventFace(null, "ar"), { label: "عضو النادي", value: "لا توجد فعالية محجوزة", sub: "الفعاليات القادمة في البطاقة" });
  const f = eventFace({ title: "أمسية موسيقية", at, seats: 3, status: "confirmed" }, "ar");
  assert.equal(f.label, "أمسية موسيقية");
  assert.match(f.value, /24\.12 · 20:00$/);
  assert.equal(f.sub, "3 مقاعد · أظهر الرمز عند المدخل");
  assert.equal(eventFace({ title: "x", at, seats: 1, status: "unpaid" }, "ar").sub, "بانتظار الدفع · مقعد واحد");
  assert.equal(eventFace({ title: "x", at, seats: 2, status: "waiting", place: 3 }, "ar").sub, "قائمة الانتظار، رقم 3");
  assert.match(evMessage("promoted", "ar", { biz: "جسور", title: "أمسية", at, priced: true }), /^جسور: تحرّر مكان! أمسية، .*24\.12 · 20:00\. الحجز بانتظار الدفع\.$/);
  assert.match(evMessage("remind", "ar", { biz: "جسور", title: "أمسية", at }), /^جسور: تذكير، أمسية غداً، /);
  assert.equal(remindDue(at, new Date("2026-12-23T19:00:00Z")), true);
  assert.equal(remindDue(at, new Date("2026-12-23T17:00:00Z")), false);
  assert.equal(remindDue(at, new Date("2026-12-24T18:30:00Z")), false);
});

test("events card: one of the card types, and its screens may be in Arabic", async () => {
  const { isSimple, simpleFace } = await import("../lib/programs.ts");
  const { arabicProgram, sanitizeLangs } = await import("../lib/design.ts");
  assert.equal(isSimple("events"), true);
  assert.equal(simpleFace("events", {}, {}, "ar", String).value, "لا توجد فعالية محجوزة");
  assert.equal(arabicProgram("events"), true);
  assert.equal(arabicProgram("club"), false);
  assert.deepEqual(sanitizeLangs(["ar"], true), ["ar"]);
  assert.deepEqual(sanitizeLangs(["ar"], false), ["ar"], "every card type may be in Arabic");
});

test("events card: a new event's announcement, in Arabic, one detail per line", async () => {
  const { announceText } = await import("../lib/events.ts");
  const text = announceText("ar", { biz: "جسور", title: "أمسية موسيقية", at: "2026-12-24T18:00:00.000Z", place: "قاعة جسور، الناصرة", price: "50 ₪", note: "عزف حي\nومشروبات خفيفة" });
  const lines = text.split("\n");
  assert.equal(lines[0], "جسور: فعالية جديدة! أمسية موسيقية");
  assert.match(lines[1], /^📅 .*، 24\.12 · 20:00$/);
  assert.equal(lines[2], "📍 قاعة جسور، الناصرة");
  assert.equal(lines[3], "🎟️ 50 ₪");
  assert.equal(lines[4], "عزف حي ومشروبات خفيفة");
  assert.equal(lines[5], "للحجز: من البطاقة.");
  // Without place, price or details: just the event and when.
  assert.equal(announceText("ar", { biz: "جسور", title: "ندوة", at: "2026-12-24T18:00:00.000Z" }).split("\n").length, 3);
  assert.ok(announceText("ar", { biz: "x", title: "y", at: "2026-12-24T18:00:00.000Z", note: "ا".repeat(500) }).split("\n")[2].length <= 220);
});

test("iPhone passes notice a booking or a card message (their change time moves)", () => {
  const read = (f) => readFileSync(new URL(f, import.meta.url), "utf8");
  const wallet = read("../lib/server/apple-wallet.ts");
  assert.match(wallet, /COALESCE\(lib_msg_at, ''\), COALESCE\(gift_at, ''\)/);
  assert.match(wallet, /lang === "ar" \? \{\} : \{ label: L\.customer \}/);
  const events = read("../lib/server/events.ts");
  assert.match(events, /export async function refreshCard[\s\S]{0,300}UPDATE customers SET appt_updated = \?/);
});

test("Arabic cards for everyone: the migration takes stale Arabic off old cards and drafts, not off library or events cards", async () => {
  const { DatabaseSync } = await import("node:sqlite");
  const { readdirSync } = await import("node:fs");
  const db = new DatabaseSync(":memory:");
  const dir = new URL("../drizzle/", import.meta.url);
  const files = readdirSync(dir).filter((f) => f.endsWith(".sql")).sort();
  const at = files.indexOf("0065_arabic_cards.sql");
  assert.ok(at > 0);
  const run = (f) => db.exec(readFileSync(new URL(f, dir), "utf8").replaceAll("--> statement-breakpoint", ""));
  files.slice(0, at).forEach(run);
  const now = "2026-12-10T10:00:00.000Z";
  const biz = db.prepare("INSERT INTO businesses(id, owner, name, reward, target, color, created, program, design_draft) VALUES(?, 'u', ?, 'r', 5, '#000000', ?, ?, ?)");
  biz.run("cafe", "cafe", now, "stamps", JSON.stringify({ langs: ["he", "ar", "en"], x: 1 }));
  biz.run("lib", "lib", now, "library", JSON.stringify({ langs: ["ar", "he"] }));
  biz.run("ev", "ev", now, "events", null);
  const card = db.prepare("INSERT INTO card_designs(id, business, version, data, published, published_by) VALUES(?, ?, ?, ?, ?, 'u')");
  card.run("d1", "cafe", 1, JSON.stringify({ langs: ["he", "ar", "en"], texts: { ar: { reward: "x" } } }), now);
  card.run("d2", "lib", 1, JSON.stringify({ langs: ["ar", "he"] }), now);
  card.run("d3", "ev", 1, JSON.stringify({ langs: ["ar"] }), now);
  card.run("d4", "cafe", 2, JSON.stringify({ texts: {} }), now);
  run(files[at]);
  const langs = (id) => JSON.parse(db.prepare("SELECT data FROM card_designs WHERE id = ?").get(id).data).langs;
  assert.deepEqual(langs("d1"), ["he", "en"]);
  assert.equal(JSON.parse(db.prepare("SELECT data FROM card_designs WHERE id = 'd1'").get().data).texts.ar.reward, "x", "the Arabic texts stay stored");
  assert.deepEqual(langs("d2"), ["ar", "he"]);
  assert.deepEqual(langs("d3"), ["ar"]);
  assert.equal(langs("d4"), undefined, "no list: untouched (shows Hebrew and English)");
  assert.deepEqual(JSON.parse(db.prepare("SELECT design_draft FROM businesses WHERE id = 'cafe'").get().design_draft), { langs: ["he", "en"], x: 1 });
  assert.deepEqual(JSON.parse(db.prepare("SELECT design_draft FROM businesses WHERE id = 'lib'").get().design_draft).langs, ["ar", "he"]);
});

test("Leads: a stage only moves forward, every type of business suits card types that exist, CSV cells are safe", async () => {
  const L = await import("../lib/leads.ts");
  assert.equal(L.laterStage(null, "kind"), "kind");
  assert.equal(L.laterStage("design", "kind"), "design", "going back does not undo a later step");
  assert.equal(L.laterStage("card", "account"), "account");
  assert.equal(L.laterStage("nonsense", "contact"), "contact");
  for (const t of L.TILES) {
    assert.ok(L.TILE[t].cards.length >= 1);
    for (const c of L.TILE[t].cards) assert.ok(L.isAnyProgram(c), `${t}: ${c}`);
  }
  assert.ok(!L.isSelfProgram("library") && L.isAnyProgram("library"), "a library starts with a call, not by itself");
  assert.ok(L.isSelfProgram("stamps") && !L.isSelfProgram("nope"));
  assert.equal(L.csvCell("=HYPERLINK(1)"), `"'=HYPERLINK(1)"`);
  assert.equal(L.csvCell('a "b"'), '"a ""b"""');
  assert.equal(L.csvCell(null), '""');
  assert.ok(L.toCsv(["a"], [["ב"]]).startsWith("﻿"));
});

test("Lead center migration: earlier sign-ups get their stage, nothing is lost", async () => {
  const { DatabaseSync } = await import("node:sqlite");
  const { readdirSync } = await import("node:fs");
  const db = new DatabaseSync(":memory:");
  const dir = new URL("../drizzle/", import.meta.url);
  const files = readdirSync(dir).filter((f) => f.endsWith(".sql")).sort();
  const at = files.indexOf("0066_lead_center.sql");
  assert.ok(at > 0);
  const run = (f) => db.exec(readFileSync(new URL(f, dir), "utf8").replaceAll("--> statement-breakpoint", ""));
  files.slice(0, at).forEach(run);
  const add = db.prepare("INSERT INTO leads(id, created, business, contact, phone, lang, source, business_id) VALUES(?, '2026-12-01', 'b', 'c', '+972501234567', 'he', ?, ?)");
  add.run("s1", "start", null);
  add.run("s2", "start", "biz1");
  add.run("c1", "contact", null);
  run(files[at]);
  const row = (id) => db.prepare("SELECT stage, status, notes, business FROM leads WHERE id = ?").get(id);
  assert.equal(row("s1").stage, "contact");
  assert.equal(row("s2").stage, "business");
  assert.equal(row("c1").stage, null, "a 'talk to us' request has no sign-up stage");
  assert.equal(row("c1").status, "new");
  assert.equal(row("s1").business, "b");
});

test("Entry card: a season lets the card's people in, prepaid entries count per person, guests use guest entries or pay", async () => {
  const P = await import("../lib/programs.ts");
  const today = "2026-07-01";
  const season = { due_date: "2026-09-30", pass_left: 0, guests_left: 1 };
  assert.deepEqual(P.entryVerdict(season, today, 3, 2), { ok: true, by: "season", useEntries: 0, useGuests: 1, payGuests: 1 });
  const ended = { due_date: "2026-06-30", pass_left: 0 };
  assert.equal(P.entryVerdict(ended, today, 1, 0).ok, false);
  assert.equal(P.entryVerdict(ended, today, 1, 0).reason, "not_valid");
  const punch = { pass_left: 2, pass_until: "2026-08-01" };
  assert.deepEqual(P.entryVerdict(punch, today, 2, 0), { ok: true, by: "entries", useEntries: 2, useGuests: 0, payGuests: 0 });
  assert.equal(P.entryVerdict(punch, today, 3, 0).reason, "not_enough");
  assert.equal(P.entryVerdict({ pass_left: 5, pass_until: "2026-06-01" }, today, 1, 0).reason, "not_valid", "expired entries don't count");
  assert.equal(P.entryVerdict(season, today, 0, 0).reason, "nobody");
  assert.equal(P.entryVerdict(ended, today, 0, 2).reason, "not_valid", "guests come in only with a valid card");
  const money = (m) => String(m);
  const now = new Date("2026-07-01T09:00:00Z");
  assert.deepEqual(P.simpleFace("entry", season, {}, "he", money, now), { label: "מנוי בתוקף עד", value: "30.9", sub: "1 כניסות אורח" });
  assert.equal(P.simpleFace("entry", punch, {}, "en", money, now).value, "2");
  assert.equal(P.simpleFace("entry", ended, {}, "he", money, now).sub, "המנוי הסתיים 30.6");
  assert.match(P.simpleReminder("entry", "d7", "he", "בריכת הכפר", "2026-09-30"), /המנוי בתוקף עד 30\.9\.2026/);
  assert.ok(P.isSimple("entry"));
});

test("Entry card migration: photos are kept apart from the public images, family members and guests on the card", () => {
  const sql = readFileSync(new URL("../drizzle/0067_entry_card.sql", import.meta.url), "utf8");
  assert.match(sql, /CREATE TABLE member_photos/);
  assert.match(sql, /CREATE TABLE entry_members/);
  assert.match(sql, /guests_left INTEGER NOT NULL DEFAULT 0/);
  // The public image route never serves member photos; the private one checks the team or the card's secret.
  const pub = readFileSync(new URL("../app/api/asset/[id]/route.ts", import.meta.url), "utf8");
  assert.doesNotMatch(pub, /member_photos/);
  const priv = readFileSync(new URL("../app/api/entry/photo/[id]/route.ts", import.meta.url), "utf8");
  assert.match(priv, /card_hash/);
  assert.match(priv, /getRole/);
  assert.match(priv, /private/);
});

// ---- Perkly Travel ----
import * as travel from "../lib/travel.ts";
import * as ws from "../lib/workshops.ts";

test("travel: a trip from the agency's form, and its problems", () => {
  const ok = travel.cleanTrip({ dest: " רומא ", out_date: "2026-12-20", out_time: "6:15", out_flight: "ly 385", out_from: "tlv", out_to: "FCO", ret_date: "2026-12-27", ret_time: "18:40", ret_flight: "LY386" });
  assert.equal(ok.ok, true);
  assert.equal(ok.trip.dest, "רומא");
  assert.equal(ok.trip.out_time, "06:15");
  assert.equal(ok.trip.out_flight, "LY 385");
  assert.equal(ok.trip.out_from, "TLV");
  assert.equal(ok.trip.ret_flight, "LY386");
  assert.deepEqual(travel.cleanTrip({ out_date: "2026-12-20" }), { ok: false, error: "dest_required" });
  assert.deepEqual(travel.cleanTrip({ dest: "x" }), { ok: false, error: "out_date_required" });
  assert.deepEqual(travel.cleanTrip({ dest: "x", out_date: "2026-12-20", ret_date: "2026-12-19" }), { ok: false, error: "ret_before_out" });
  assert.deepEqual(travel.cleanTrip({ dest: "x", out_date: "2026-12-20", out_from: "TLVX" }), { ok: false, error: "bad_out_from" });
  assert.deepEqual(travel.cleanTrip({ dest: "x", out_date: "2026-12-20", out_flight: "rome!" }), { ok: false, error: "bad_out_flight" });
  assert.deepEqual(travel.cleanTrip({ dest: "x", out_date: "2026-12-20", out_time: "25:00" }), { ok: false, error: "bad_out_time" });
  // No return date: the return fields are dropped.
  assert.equal(travel.cleanTrip({ dest: "x", out_date: "2026-12-20", ret_flight: "LY 1" }).trip.ret_flight, null);
});

test("travel: passengers need a name, an email is optional, at most 12", () => {
  assert.deepEqual(travel.cleanPassengers([{ name: "נועה לוי", email: " Noa@Ex.com " }, { name: "", email: "" }]), { ok: true, list: [{ name: "נועה לוי", email: "noa@ex.com" }] });
  assert.equal(travel.cleanPassengers([]).error, "passengers_required");
  assert.equal(travel.cleanPassengers([{ name: "", email: "a@b.co" }]).error, "passenger_name_required");
  assert.equal(travel.cleanPassengers([{ name: "a", email: "not-an-email" }]).error, "bad_email");
  assert.equal(travel.cleanPassengers(Array.from({ length: 13 }, (_, i) => ({ name: `p${i}` }))).error, "too_many_passengers");
});

const TRIP = { id: "t", ref: null, dest: "רומא", out_flight: "LY 385", out_from: "TLV", out_to: "FCO", out_date: "2026-12-20", out_time: "06:15",
  ret_flight: "LY 386", ret_from: "FCO", ret_to: "TLV", ret_date: "2026-12-27", ret_time: "18:40", hotel: null, notes: null, file: null };

test("travel: the card shows the outbound flight, then the flight back 3 hours after takeoff", () => {
  assert.equal(travel.currentLeg(TRIP, new Date("2026-12-19T10:00:00Z")).kind, "out");
  // 06:15 in Israel (winter, UTC+2) = 04:15Z; 3 hours later the card turns to the flight back.
  assert.equal(travel.currentLeg(TRIP, new Date("2026-12-20T07:00:00Z")).kind, "out");
  assert.equal(travel.currentLeg(TRIP, new Date("2026-12-20T07:20:00Z")).kind, "ret");
  const face = travel.travelFace(TRIP, "he", new Date("2026-12-19T10:00:00Z"));
  assert.deepEqual(face, { label: "טיסה הלוך", value: "20.12.2026 · 06:15", sub: "LY 385 · TLV → FCO" });
  assert.equal(travel.tripEnd(TRIP), "2026-12-27");
});

test("travel: when reminders go out", () => {
  const weekBefore = travel.reminderTime({ anchor: "out", days: -7, at: "10:00", hours: null }, TRIP);
  assert.equal(weekBefore.toISOString(), "2026-12-13T08:00:00.000Z");
  const threeHours = travel.reminderTime({ anchor: "out", days: null, at: null, hours: 3 }, TRIP);
  assert.equal(threeHours.toISOString(), "2026-12-20T01:15:00.000Z");
  const beforeReturn = travel.reminderTime({ anchor: "ret", days: -1, at: "10:00", hours: null }, TRIP);
  assert.equal(beforeReturn.toISOString(), "2026-12-26T08:00:00.000Z");
  assert.equal(travel.reminderTime({ anchor: "ret", days: -1, at: "10:00", hours: null }, { ...TRIP, ret_date: null }), null);
  assert.equal(travel.defaultReminders("he").length, 4);
  assert.equal(travel.cleanReminder({ anchor: "out", hours: 100, text: "x" }).error, "bad_hours");
  assert.equal(travel.cleanReminder({ anchor: "out", days: -1, at: "25:00", text: "x" }).error, "bad_at");
  assert.deepEqual(travel.cleanReminder({ anchor: "ret", days: 2, at: "9:30", text: " שלום ", email: true }), { ok: true, r: { anchor: "ret", days: 2, at: "09:30", hours: null, text: "שלום", email: 1, active: 1 } });
});

test("travel: a message's words for each passenger, and who is in a group", () => {
  const text = travel.fillTravelText("{name}, מחר טסים ל{dest}: טיסה {flight} ב־{time} ({date}). {agency}", { name: "נועה לוי", agency: "סוכנות שמש", t: TRIP });
  assert.equal(text, "נועה, מחר טסים לרומא: טיסה LY 385 ב־06:15 (20.12.2026). סוכנות שמש");
  assert.equal(travel.tripMatches(TRIP, {}), true);
  assert.equal(travel.tripMatches(TRIP, travel.cleanFilter({ flight: "ly386" })), true);
  assert.equal(travel.tripMatches(TRIP, travel.cleanFilter({ flight: "LY 999" })), false);
  assert.equal(travel.tripMatches(TRIP, travel.cleanFilter({ out_date: "2026-12-20", dest: " רומא" })), true);
  assert.equal(travel.tripMatches(TRIP, travel.cleanFilter({ ret_date: "2026-12-28" })), false);
  assert.deepEqual(travel.cleanFilter({ flight: "", out_date: "bad", dest: "  " }), {});
});

test("workshops: a group from the form, and its schedule", () => {
  assert.equal(ws.cleanGroup({ name: "", time: "17:00", start_date: "2026-12-13" }).error, "name_required");
  assert.equal(ws.cleanGroup({ name: "ג׳ודו", time: "7pm", start_date: "2026-12-13" }).error, "bad_time");
  assert.equal(ws.cleanGroup({ name: "ג׳ודו", time: "17:00", start_date: "2026-12-13", end_date: "2026-12-01" }).error, "end_before_start");
  const g = ws.cleanGroup({ name: " ג׳ודו  לילדים ", time: "9:30", start_date: "2026-12-13", days: [3, "0", 9, 3], sessions_total: "4" });
  assert.equal(g.ok, true);
  assert.equal(g.group.name, "ג׳ודו לילדים");
  assert.equal(g.group.time, "09:30");
  assert.equal(g.group.days, "0,3");
  // 2026-12-13 is a Sunday: Sundays and Wednesdays, four sessions.
  assert.deepEqual(ws.scheduleDates(g.group, "2027-02-01"), ["2026-12-13", "2026-12-16", "2026-12-20", "2026-12-23"]);
  assert.deepEqual(ws.scheduleDates({ ...g.group, sessions_total: null, end_date: "2026-12-21" }, "2027-02-01"), ["2026-12-13", "2026-12-16", "2026-12-20"]);
  assert.deepEqual(ws.scheduleDates({ ...g.group, days: "" }, "2027-02-01"), []);
  assert.equal(ws.scheduleLine({ days: "0,3", time: "17:00" }, "he"), "א׳, ד׳ · 17:00");
  assert.equal(ws.dayDate("2026-12-16", "he", "2026-12-11"), "יום ד׳ 16.12");
});

test("workshops: participants from the form", () => {
  assert.deepEqual(ws.cleanParticipants([{ name: "נועם", contact: "רונית", phone: "052-123-4567", email: " A@B.co " }, { name: "", contact: "" }]),
    { ok: true, list: [{ name: "נועם", contact: "רונית", phone: "0521234567", email: "a@b.co" }] });
  assert.equal(ws.cleanParticipants([{ contact: "אמא" }]).error, "participant_name_required");
  assert.equal(ws.cleanParticipants([{ name: "x", phone: "123" }]).error, "bad_phone");
  assert.equal(ws.cleanParticipants([{ name: "x", email: "no" }]).error, "bad_email");
});

test("workshops: the card's face", () => {
  const st = { group: "ג׳ודו לילדים", next: { date: "2026-12-16", time: "17:00", place: null }, held: 9, present: 8, left: 5, month: 3, due: "2027-01-01" };
  assert.deepEqual(ws.wsFace(st, "he", "2026-12-11"), { label: "ג׳ודו לילדים", value: "יום ד׳ 16.12 · 17:00", sub: "נוכחות 8 מתוך 9 · נשארו 5 מפגשים · תשלום הבא: 1.1.2027" });
  assert.equal(ws.wsFace({ ...st, left: 1, held: 0, due: null }, "he", "2026-12-11").sub, "נשאר מפגש אחד");
  assert.equal(ws.wsFace({ ...st, next: null, left: 0, due: null }, "en", "2026-12-11").value, "No session coming up");
  assert.deepEqual(ws.wsFace({ ...st, group: null }, "he", "2026-12-11"), { label: "שיעורים החודש", value: "3", sub: "תשלום הבא: 1.1.2027" });
});

test("workshops: reminders and messages", () => {
  const s = { date: "2026-12-16", time: "17:00" };
  assert.equal(ws.reminderTime({ days: -1, at: "18:00", hours: null }, s).toISOString(), "2026-12-15T16:00:00.000Z");
  assert.equal(ws.reminderTime({ days: null, at: null, hours: 2 }, s).toISOString(), "2026-12-16T13:00:00.000Z");
  assert.equal(ws.cleanReminder({ hours: 60, text: "x" }).error, "bad_hours");
  assert.equal(ws.cleanReminder({ days: 1, at: "10:00", text: "x" }).error, "bad_days");
  assert.equal(ws.defaultReminders("ar").length, 2);
  assert.equal(ws.fillWsText("{name}, תזכורת: מחר {group} ב־{time} ב{place}.", { name: "נועם לוי", business: "הדר", group: "ג׳ודו", date: "2026-12-16", time: "17:00", place: "אולם", lang: "he" }),
    "נועם, תזכורת: מחר ג׳ודו ב־17:00 באולם.");
  assert.equal(ws.cancelText("he", { name: "נועם לוי", group: "ג׳ודו", date: "2026-12-16", time: "17:00", today: "2026-12-11" }), "נועם, המפגש של ג׳ודו (יום ד׳ 16.12 17:00) בוטל.");
});

test("messages: the welcome and miss-you wording follows the kind of card", async () => {
  const { noticeText, noticeDefault, defaultDesign, textsFor } = await import("../lib/design.ts");
  const he = { ...textsFor(defaultDesign({ id: "b", name: "ספריית העיר", reward: "", color: "#333333" }), "he"), title: "ספריית העיר" };
  // A stamps card keeps the stamps wording; a library, an appointments card and a class get their own.
  assert.match(noticeText(he, "he", { kind: "welcome", name: "דנה כהן" }), /כל קנייה מקרבת/);
  assert.match(noticeText(he, "he", { kind: "welcome", name: "דנה כהן", program: "stamps" }), /כל קנייה מקרבת/);
  assert.equal(noticeText(he, "he", { kind: "welcome", name: "דנה כהן", program: "library" }), "ברוכים הבאים לספריית העיר, דנה! 📚 הספרים שלך ותאריכי ההחזרה יופיעו בכרטיס");
  assert.match(noticeText(he, "he", { kind: "missyou", name: "דנה", program: "appointments" }), /לקבוע תור/);
  assert.match(noticeText(he, "he", { kind: "missyou", name: "דנה", program: "workshops" }), /במפגש הבא/);
  assert.equal(noticeDefault("ar", "welcome", false, "attendance"), noticeDefault("ar", "welcome", false, "workshops"));
  assert.match(noticeDefault("en", "missyou", false, "events"), /new events/);
  // Russian has no own wording per card: the general one.
  assert.match(noticeDefault("ru", "welcome", false, "library"), /Добро пожаловать/);
  // Every kind of card has its own wording, except stamps and average.
  for (const p of ["cashback", "appointments", "library", "pass", "entry", "gift", "club", "service", "coupon", "events", "workshops", "attendance", "travel"]) {
    for (const k of ["welcome", "missyou"]) {
      for (const l of ["he", "ar", "en"]) assert.notEqual(noticeDefault(l, k, false, p), noticeDefault(l, k, false, "stamps"), `${p} ${k} ${l}`);
    }
  }
});

test("Evently: events, sections, rows, prices and the ticket's words", () => {
  const ok = evt.cleanEvent({ title: "  ערב  סטנדאפ ", date: "2026-12-24", time: "9:30", doors: "", hold_hours: "", max_per_order: 6 });
  assert.ok(ok.ok);
  assert.equal(ok.event.title, "ערב סטנדאפ");
  assert.equal(ok.event.time, "09:30");
  assert.equal(ok.event.doors, null);
  assert.equal(ok.event.hold_hours, 48);
  // 24.12.2026 09:30 in Israel is 07:30 UTC (winter time).
  assert.equal(ok.starts_at, "2026-12-24T07:30:00.000Z");
  for (const [p, code] of [[{ date: "2026-12-24", time: "21:00" }, "title_required"], [{ title: "x", time: "21:00" }, "date_required"], [{ title: "x", date: "2026-12-24", time: "24:00" }, "bad_time"],
    [{ title: "x", date: "2026-12-24", time: "21:00", doors: "8pm" }, "bad_doors"], [{ title: "x", date: "2026-12-24", time: "21:00", hold_hours: 0 }, "bad_hold"], [{ title: "x", date: "2026-12-24", time: "21:00", max_per_order: 51 }, "bad_max"]]) {
    assert.equal(evt.cleanEvent(p).error, code);
  }
  assert.equal(evt.parsePrice("120"), 12000);
  assert.equal(evt.parsePrice("₪ 80.5"), 8050);
  assert.equal(evt.parsePrice(""), 0);
  assert.equal(evt.parsePrice("-5"), null);
  assert.equal(evt.parsePrice("abc"), null);
  const seats = evt.cleanSection({ name: "אולם", kind: "seats", rows: 3, per_row: 4, price: "99", x: 90, w: 50 });
  assert.ok(seats.ok);
  assert.equal(seats.section.capacity, 12);
  assert.equal(seats.section.w, 10, "a section never runs off the map");
  assert.equal(evt.cleanSection({ name: "x", kind: "seats", rows: 40, per_row: 60 }).error, "too_many_seats");
  assert.equal(evt.cleanSection({ name: "x", kind: "ga", capacity: 0 }).error, "bad_capacity");
  assert.equal(evt.cleanSection({ name: "x", kind: "vip" }).error, "bad_kind");
  assert.deepEqual([0, 1, 25, 26, 27, 51, 52, 59].map((i) => evt.rowLabel(i, "A")), ["A", "B", "Z", "AA", "AB", "AZ", "BA", "BH"]);
  assert.equal(evt.rowLabel(4, "1"), "5");
  const grid = evt.seatGrid({ rows: 2, per_row: 3, row_start: "A" });
  assert.equal(grid.length, 6);
  assert.deepEqual(grid[4], { ri: 1, si: 1, row_label: "B", seat_no: 2 });
  assert.equal(evt.money(0, "he"), "חינם");
  assert.equal(evt.money(12050, "en"), "120.50 ₪");
  assert.equal(evt.ticketNumber(1), "1001");
  assert.equal(evt.whenText({ date: "2026-12-24", time: "21:00" }, "he"), "יום ה׳ 24.12.2026 · 21:00");
  assert.equal(evt.seatText("en", "Hall", { row_label: "C", seat_no: 7 }), "Hall · Row C · Seat 7");
  assert.equal(evt.seatText("he", "עמידה", null), "עמידה");
  const face = evt.ticketFace({ title: "ערב", date: "2026-12-24", time: "21:00" }, "עמידה", "reserved", "he");
  assert.equal(face.sub, "עמידה · ממתין לתשלום");
  for (const l of ["he", "ar", "en"]) assert.equal(Object.keys(evt.evWords(l)).length, Object.keys(evt.evWords("he")).length);
});

test("Travel client files: IDs, passports, flight numbers, money and the account", () => {
  assert.ok(crm.validIsraeliId("123456782"));
  assert.ok(crm.validIsraeliId("000000018"));
  assert.ok(!crm.validIsraeliId("123456789"));
  assert.ok(!crm.validIsraeliId("000000000"));
  assert.ok(!crm.validIsraeliId("12a456782"));
  const p = crm.cleanPerson({ relation: "child", name: "נועה", name_latin: "noa levi", id_number: "18", passport_no: "ab 12345", passport_country: "isr", passport_expiry: "2030-01-01" });
  assert.ok(p.ok);
  assert.equal(p.person.id_number, "000000018");
  assert.equal(p.person.passport_no, "AB12345");
  assert.equal(p.person.name_latin, "NOA LEVI");
  assert.equal(p.person.passport_country, "ISR");
  assert.ok(!("id_number" in crm.cleanPerson({ relation: "self", name: "דנה" }).person), "no ID field means: leave it as it is");
  assert.equal(crm.cleanPerson({ relation: "self", name: "דנה", id_number: "" }).person.id_number, null, "an empty ID clears it");
  assert.equal(crm.cleanPerson({ relation: "self", name: "דנה", id_number: "123456789" }).error, "bad_id");
  assert.equal(crm.cleanIdent("ly 381"), "LY381");
  assert.equal(crm.cleanIdent("W6-2812"), "W62812");
  assert.equal(crm.cleanIdent("LY0081"), "LY81");
  assert.equal(crm.cleanIdent("12 345"), null);
  assert.equal(crm.cleanIdent("nope"), null);
  assert.equal(crm.parseMoney("12,400.50"), 1240050);
  assert.equal(crm.parseMoney("₪ 900"), 90000);
  assert.equal(crm.parseMoney(""), null);
  assert.equal(crm.parseMoney("-5"), "bad");
  assert.equal(crm.passportWarning("2026-12-01", "2026-12-10", "2026-12-20"), "expired");
  assert.equal(crm.passportWarning("2027-05-01", "2026-12-10", "2026-12-20"), "short");
  assert.equal(crm.passportWarning("2027-07-01", "2026-12-10", "2026-12-20"), null);
  const acc = crm.balanceOf([{ kind: "charge", amount: 1000, voided: null }, { kind: "payment", amount: 400, voided: null }, { kind: "payment", amount: 300, voided: "x" }, { kind: "refund", amount: 100, voided: null }]);
  assert.deepEqual(acc, { charged: 1000, paid: 300, balance: 700 });
  assert.equal(crm.cleanLedger({ kind: "payment", amount: "0", date: "2026-12-01" }).error, "bad_amount");
  assert.equal(crm.cleanLedger({ kind: "charge", amount: "10", date: "2026-12-01", method: "cash" }).row.method, null, "a charge has no payment method");
});

test("Travel client files: reading flight data and telling what changed", () => {
  const aero = { flights: [{ fa_flight_id: "X1", status: "Scheduled", scheduled_out: "2026-12-19T05:40:00Z", estimated_out: "2026-12-19T06:30:00Z", scheduled_in: "2026-12-19T09:05:00Z",
    origin: { code_iata: "TLV", timezone: "Asia/Jerusalem" }, destination: { code_iata: "FCO", timezone: "Europe/Rome" }, gate_origin: "B7", terminal_origin: "3" }] };
  const s = crm.fromAeroApi(aero, "2026-12-19");
  assert.equal(s.dep_sched, "2026-12-19 07:40");
  assert.equal(s.dep_est, "2026-12-19 08:30");
  assert.equal(s.arr_sched, "2026-12-19 10:05");
  assert.equal(s.from, "TLV");
  assert.equal(crm.fromAeroApi(aero, "2026-12-20"), null, "another day's flight isn't this one");
  const adb = crm.fromAeroDataBox([{ status: "Delayed", departure: { airport: { iata: "TLV", timeZone: "Asia/Jerusalem" }, scheduledTime: { local: "2026-12-19 07:40+02:00", utc: "2026-12-19 05:40Z" }, revisedTime: { local: "2026-12-19 08:10+02:00", utc: "2026-12-19 06:10Z" }, gate: "C2" }, arrival: { airport: { iata: "FCO" } } }], "2026-12-19");
  assert.equal(adb.status, "delayed");
  assert.equal(adb.dep_est, "2026-12-19 08:10");
  assert.equal(adb.dep_utc, "2026-12-19T06:10:00.000Z");
  const avs = crm.fromAviationstack({ data: [{ flight_date: "2026-12-19", flight_status: "cancelled", departure: { iata: "TLV", scheduled: "2026-12-19T07:40:00+00:00" }, arrival: { iata: "FCO" } }] }, "2026-12-19");
  assert.equal(avs.status, "canceled");
  assert.equal(avs.dep_sched, "2026-12-19 07:40");
  const old = { status: "scheduled", dep_sched: "2026-12-19 07:40", dep_est: "2026-12-19 07:40", dep_gate: null, dep_terminal: "3" };
  const ch = crm.diffFlight(old, { ...s, status: "delayed" });
  assert.ok(ch.find((c) => c.kind === "dep_time" && c.tell && c.after === "2026-12-19 08:30"));
  assert.ok(ch.find((c) => c.kind === "dep_gate" && c.tell));
  assert.equal(crm.diffFlight(old, { ...s, dep_est: "2026-12-19 07:50", dep_gate: null }).find((c) => c.kind === "dep_time").tell, false, "a 10 minute move is kept, not told");
  const f = { ident: "LY381", to_code: "FCO", dep_date: "2026-12-19" };
  assert.equal(crm.changeText(ch.find((c) => c.kind === "dep_time"), f, "רומא", "he"), "LY381 לרומא: שעת היציאה השתנתה ל־08:30 (במקום 07:40).");
  assert.equal(crm.changeText({ kind: "status", before: "scheduled", after: "canceled", tell: true }, f, "רומא", "en"), "Flight LY381 to רומא is canceled. The agency will get back to you with a solution.");
  assert.equal(crm.changeText({ kind: "status", before: "scheduled", after: "departed", tell: true }, f, "רומא", "he"), "LY381: המריאה");
  assert.equal(crm.changeText({ kind: "status", before: "scheduled", after: "departed", tell: false }, f, "רומא", "he"), null);
  const now = new Date("2026-12-19T00:00:00Z");
  const base = { status: "scheduled", dep_utc: "2026-12-19T05:40:00Z", dep_date: "2026-12-19", dep_time: null, arr_utc: null, alert: false };
  assert.equal(crm.nextCheck(base, now).getTime() - now.getTime(), 10 * 60_000, "within 6 hours: every 10 minutes");
  assert.equal(crm.nextCheck({ ...base, alert: true }, now).getTime() - now.getTime(), 30 * 60_000, "with a push alert: every 30");
  assert.equal(crm.nextCheck({ ...base, dep_utc: "2026-12-30T05:40:00Z" }, now).getTime() - now.getTime(), 12 * 3_600_000);
  assert.equal(crm.nextCheck({ ...base, status: "arrived" }, now), null);
  assert.equal(crm.nextCheck({ ...base, status: "canceled" }, now), null);
});

test("Perkly Clinic and Perkly Vet: reminders after a missed date, review requests, products", () => {
  // Due 2027-01-01. Israel is UTC+2 in January: 10:00 is 08:00Z.
  const due = "2027-01-01";
  assert.equal(clinic.recallStageNow(due, [], new Date("2027-01-08T07:59:00Z")), null, "not before a week after, 10:00");
  assert.deepEqual(clinic.recallStageNow(due, [], new Date("2027-01-08T08:00:00Z")), { stage: "o7", skip: [] });
  assert.equal(clinic.recallStageNow(due, ["o7"], new Date("2027-01-15T08:00:00Z")), null, "the week reminder went out; three weeks not yet");
  assert.deepEqual(clinic.recallStageNow(due, ["o7"], new Date("2027-01-22T09:00:00Z")), { stage: "o21", skip: [] });
  assert.deepEqual(clinic.recallStageNow(due, [], new Date("2027-01-22T09:00:00Z")), { stage: "o21", skip: ["o7"] }, "a missed earlier one is marked, not sent");
  assert.deepEqual(clinic.recallStageNow(due, [], new Date("2027-01-26T09:00:00Z")), { stage: null, skip: ["o7", "o21"] }, "never more than three days late");
  assert.equal(clinic.recallStageNow(due, ["d7", "d1", "o7", "o21"], new Date("2027-02-10T09:00:00Z")), null);
  const w = clinic.recallWindow("2027-01-22");
  assert.ok(w.from <= "2027-01-01" && w.to >= "2027-01-01" && w.to === "2027-01-15");
  assert.match(clinic.recallText("o7", "he", "מרפאת השרון", "רקס", "חיסון כלבת", due), /^🐾 חיסון כלבת לרקס: המועד עבר \(1\.1(\.2027)?\)\. אפשר לקבוע תור במרפאת השרון$/);
  assert.ok(clinic.recallText("o21", "en", "Vet", "Rex", "rabies vaccine", due).startsWith("🐾 Last reminder: Rex's rabies vaccine"));
  assert.ok(clinic.recallText("o7", "ar", "عيادة", "ركس", "تطعيم", due).includes("فات الموعد"));

  const visit = "2027-01-10T08:00:00.000Z";
  assert.equal(clinic.reviewDue(visit, new Date("2027-01-10T10:59:00Z"), 3, null), false, "not before the hours set");
  assert.equal(clinic.reviewDue(visit, new Date("2027-01-10T11:00:00Z"), 3, null), true);
  assert.equal(clinic.reviewDue(visit, new Date("2027-01-12T08:01:00Z"), 3, null), false, "not after two days");
  assert.equal(clinic.reviewDue(visit, new Date("2027-01-10T11:00:00Z"), 3, "2026-12-01T00:00:00Z"), false, "asked within 120 days");
  assert.equal(clinic.reviewDue(visit, new Date("2027-01-10T11:00:00Z"), 3, "2026-09-01T00:00:00Z"), true);
  assert.equal(clinic.reviewDue("nonsense", new Date(), 3, null), false);
  assert.equal(clinic.reviewText("he", "קליניקת אור", "https://g.page/r/x/review"), "תודה שביקרתם בקליניקת אור! נשמח לשמוע איך היה: https://g.page/r/x/review");
  assert.equal(clinic.cleanReviewUrl(""), null);
  assert.equal(clinic.cleanReviewUrl("http://g.page/r/x"), undefined, "https only");
  assert.equal(clinic.cleanReviewUrl("javascript:alert(1)"), undefined);
  assert.equal(clinic.cleanReviewUrl("https://localhost/x"), undefined);
  assert.equal(clinic.cleanReviewUrl(" https://g.page/r/abc/review "), "https://g.page/r/abc/review");
  assert.equal(clinic.cleanReviewUrl("https://x.co/" + "a".repeat(300)), undefined);
  assert.ok(clinic.isSuite("vet") && clinic.isSuite("clinic") && !clinic.isSuite("appointments"));

  assert.equal(productOf({ program: "appointments", suite: "clinic" }), "clinic");
  assert.equal(productOf({ program: "service", suite: "vet" }), "vet");
  assert.equal(productOf({ program: "appointments", suite: null }), null);
  assert.equal(productOf({ program: "workshops" }), "workshops");
  assert.equal(productOf({ program: "vet" }), null, "a card program is never a suite");
  assert.ok(isSuiteProduct("clinic") && !isSuiteProduct("travel"));
  assert.equal(PRODUCTS.vet.login, "/vet/login");
});

test("purchase message on a balance card: thanks, what was earned and the balance", async () => {
  const { noticeText, noticeOn, defaultDesign, sanitizeDesign, PURCHASE_DEFAULTS } = await import("../lib/design.ts");
  const d = defaultDesign({ name: "סופר השכונה", reward: "", color: "#123456" });
  assert.equal(d.walletPurchase, false, "off until the owner turns it on");
  assert.equal(noticeOn(d, "purchase"), false);
  assert.equal(noticeOn(sanitizeDesign({ ...d, walletPurchase: true }), "purchase"), true);
  const he = { ...d.texts.he, title: "סופר השכונה" };
  const n = { kind: "purchase", name: "דנה כהן", earned: "₪4.50", balance: "₪31.50" };
  assert.equal(noticeText(he, "he", n), "תודה שקנית בסופר השכונה! צברת ₪4.50 לקנייה הבאה. היתרה שלך: ₪31.50");
  assert.match(noticeText({ ...d.texts.he, title: "Corner" }, "en", n), /You earned ₪4.50 for your next purchase\. Your balance: ₪31.50/);
  const own = sanitizeDesign({ ...d, texts: { ...d.texts, he: { ...d.texts.he, purchase: "{name}, תודה! +{earned} · יש לך {balance}" } } });
  assert.equal(noticeText(own.texts.he, "he", n), "דנה, תודה! +₪4.50 · יש לך ₪31.50");
  assert.equal(sanitizeDesign({ ...d, texts: { ...d.texts, he: { ...d.texts.he, purchase: "x".repeat(300) } } }).texts.he.purchase.length, 120);
  for (const l of ["he", "ar", "en", "ru", "de", "fr"]) assert.match(PURCHASE_DEFAULTS[l], /\{earned\}.*\{balance\}/);
});

test("each kind of card shows only its own settings", async () => {
  const { programFields } = await import("../lib/program-fields.ts");
  const cb = programFields("cashback");
  assert.deepEqual([cb.chooser, cb.stamps, cb.target, cb.reward, cb.giftLabel, cb.rewardMode, cb.expiry, cb.referral], [true, false, false, false, false, false, false, false]);
  const st = programFields("stamps");
  assert.ok(st.stamps && st.target && st.reward && st.rewardMode && st.expiry && st.referral);
  assert.deepEqual(programFields(undefined), st, "no program = stamps");
  const avg = programFields("average");
  assert.ok(avg.target && avg.expiry && avg.stamps && !avg.rewardMode && !avg.referral);
  const appt = programFields("appointments", "none");
  assert.ok(!appt.chooser && !appt.target && !appt.stamps && !appt.expiry);
  assert.ok(programFields("appointments", "stamps").stamps && programFields("appointments", "points").expiry && !programFields("appointments", "points").stamps);
  for (const p of ["library", "gift"]) assert.equal(programFields(p).reward, false, p);
  for (const p of ["club", "coupon", "pass"]) assert.ok(!programFields(p).chooser && !programFields(p).target && programFields(p).reward, p);
});

test("design checks follow the card: no stamp or reward checks on a balance card", async () => {
  const { designChecks, defaultDesign } = await import("../lib/design.ts");
  const d = defaultDesign({ name: "סופר", reward: "", color: "#123456" });
  d.texts.he.reward = "";
  d.stamp = { icon: "image", image: null };
  const stampCard = designChecks(d, []);
  assert.ok(stampCard.some((c) => c.key === "chkMissingText") && stampCard.some((c) => c.key === "chkStampImageMissing"), "a stamp card needs both");
  const balance = designChecks(d, [], { stamps: false, reward: false });
  assert.ok(!balance.some((c) => c.key.startsWith("chkStamp") || c.key === "chkMissingText"), JSON.stringify(balance.map((c) => c.key)));
});

test("Workshops: the team, classes with several groups, the week and who a message goes to", async () => {
  const { cleanStaff, cleanGroup, audienceOf, weekStart, endTime, staffWeek, STAFF_COLORS } = await import("../lib/workshops.ts");
  // A team member: a name is needed; a phone is checked; colors are given in turn.
  assert.deepEqual(cleanStaff({ name: "  " }), { ok: false, error: "staff_name_required" });
  assert.deepEqual(cleanStaff({ name: "דנה", phone: "12" }), { ok: false, error: "bad_phone" });
  const a = cleanStaff({ name: "דנה לוי", role: "מאמנת", phone: "052-123-4567" });
  assert.ok(a.ok && a.staff.color === STAFF_COLORS[0] && a.staff.phone === "0521234567" && a.staff.role === "מאמנת");
  const b = cleanStaff({ name: "יוסי" }, [STAFF_COLORS[0]]);
  assert.ok(b.ok && b.staff.color === STAFF_COLORS[1], "the next free color");
  assert.ok(cleanStaff({ name: "x", color: "#abcdef" }).staff.color === "#ABCDEF");
  // A group keeps its class and instructor.
  const g = cleanGroup({ name: "שחייה א׳ 17:00", course: "שחייה", staff: "st1", time: "17:00", start_date: "2026-12-20", days: [0] });
  assert.ok(g.ok && g.group.course === "שחייה" && g.group.staff === "st1");
  const g2 = cleanGroup({ name: "ציור", time: "16:00", start_date: "2026-12-20" });
  assert.ok(g2.ok && g2.group.course === null && g2.group.staff === null);
  // The audience of a message.
  assert.deepEqual(audienceOf({ to: "course", name: " שחייה " }), { kind: "course", name: "שחייה" });
  assert.deepEqual(audienceOf({ to: "staff", id: "st1" }), { kind: "staff", id: "st1" });
  assert.deepEqual(audienceOf({ group: "g1" }), { kind: "group", id: "g1" }, "the old screens send { group }");
  assert.deepEqual(audienceOf({ group: null }), { kind: "all" });
  assert.equal(audienceOf({ to: "course", name: "" }), null);
  assert.equal(audienceOf({ to: "nobody" }), null);
  // The week starts on Sunday; a session's end; an instructor's hours.
  assert.equal(weekStart("2026-12-22"), "2026-12-20");
  assert.equal(weekStart("2026-12-20"), "2026-12-20");
  assert.equal(weekStart("2026-12-26"), "2026-12-20");
  assert.equal(endTime("17:00", 90), "18:30");
  assert.equal(endTime("23:30", 90), "23:59");
  assert.deepEqual(staffWeek([{ days: "0,3", time: "17:00", minutes: 60 }, { days: "2", time: "18:00", minutes: 90 }]), { hours: 3.5, meetings: 3 });
});
