"use client";
import { hasRealEmail, shownEmail, STAFF_LINK_SIZES } from "../lib/workers";
import { useCallback, useEffect, useRef, useState, useMemo } from "react";
import { LINK_LABEL_MAX, SOCIAL_KEYS, SOCIAL_LABEL, normalizeSocial, socialDisplay, type Social } from "../lib/social";
import { SocialIcon } from "../lib/social-icon";
import { fillNearText, NEAR_TAG_NAMES, nearPhase, type NearTag } from "../lib/near-text";
import { israelNow } from "../lib/birthday";
import { formatAppt, formatTime, israelTime } from "../lib/appointment";
import { ClinicCalendar, minutesLabel } from "../components/clinic-calendar";
import { BooksPanel, LibraryDesk, LibraryStation, LoanSettings, LoansOut, ReadersPanel } from "../components/library";
import { HoldsPanel, LibraryHome, LibraryReports, QuickReturn, StockPanel } from "../components/my-library";
import { LibraryBrand } from "../components/library-brand";
import { GiftPanel } from "../components/gift-panel";
import { BookingDesk } from "../components/booking-desk";
import { VetDesk, VetFile } from "../components/vet";
import { ClinicCare } from "../components/clinic-care";
import { SimpleSettingsPanel, SimpleStation } from "../components/simple-station";
import { EventsPanel } from "../components/events-panel";
import { isSimple, simpleFace, type SimpleProgram } from "../lib/programs";
import { ageOn, ilDay, israelDate as israelDay, type Loan } from "../lib/library";
import { parseServices } from "../lib/calendar";
import {
  Activity, AlertTriangle, Trash2, Cake, Check, Copy, CreditCard, Download, Gift, LayoutDashboard, Link2, LogOut, Minus, Plus, QrCode,
  ChevronRight, History, Palette, RefreshCw, RotateCcw, ScanLine, Search, Settings, Share2, Store, UserPlus, Users, UserRound, X,
  Phone, MapPin, Megaphone, BarChart3, CalendarDays, CalendarCheck, BookOpen, PawPrint, Clock, ListOrdered, Undo2, Library, Bookmark, ClipboardCheck, Settings2,
  MoreHorizontal, type LucideIcon,
  PartyPopper,
  MessageSquareHeart,
} from "lucide-react";
import { arabicProgram, type Design } from "../lib/design";
import { averageReward, earnFor, formatMoney, parseAmount, pctLabel } from "../lib/cashback.ts";
import { CardEditor, type Editor as EditorData } from "../components/card-editor";
import jsQR from "jsqr";
import { errorText, useLang } from "../lib/i18n";
import type { SiteLang } from "../lib/i18n-types";
import { copyText, post, whatsappLink } from "../lib/api";
import { LangSwitch } from "../components/lang-switch";
import { InstallApp } from "../components/install-app";
import { Num } from "../components/loyalty-card";
import { QrImage } from "../components/qr";
import { BirthdayFields } from "../components/birthday-fields";
import { birthdayFromParts, formatBirthday } from "../lib/birthday";
import { AWAY_DAYS, daysSince, isAway, STAMPS_AT_ONCE } from "../lib/visits";
import { OPEN_DEFAULT, parseOpenHours, type OpenHours } from "../lib/open-hours";
import { weekChange } from "../lib/weekly";
import { Brand } from "../components/brand";
import { programFields } from "../lib/program-fields";

type Role = "owner" | "staff";
type Business = { id: string; name: string; reward: string; target: number; color: string; join_code: string | null; staff_adjust?: number; reward_mode?: "bank" | "block"; reward_expiry_days?: number; birthdays?: number; social?: Social; program?: "stamps" | "cashback" | "average" | "appointments" | "library" | SimpleProgram; cashback_bp?: number; cashback_min?: number; currency?: string; avg_cap?: number; pos_only?: number; near_text?: string | null; near_text_evening?: string | null; near_morning_from?: number; near_evening_from?: number; referral_stamps?: number; report_email?: number; appt_extra?: "none" | "stamps" | "points" | "cashback"; appt_points?: number; work_hours?: string | null; open_hours?: string | null; appt_slot?: number; services?: string | null; loan_days?: number; loan_ext_days?: number; loan_max_ext?: number;
  pass_size?: number; pass_days?: number; club_pct?: number; service_months?: number; coupon_until?: string | null; booking_on?: number; booking_key?: string | null; vet_on?: number; gift_text?: string | null;
  /** Perkly Clinic or Perkly Vet (null: neither). */
  suite?: string | null };
type CardState = { id: string; name: string; stamps: number; target: number; rewardReady: boolean; rewards?: number; nextExpiry?: string | null; phone?: string; balance?: number; roundTotal?: number; rewardValue?: number | null; apptAt?: string | null; loans?: Loan[];
  passLeft?: number; passUntil?: string | null; dueDate?: string | null; dueLabel?: string | null; couponUsed?: string | null; monthCount?: number; lastName?: string | null; birthDate?: string | null };
type Data = {
  me: { name: string; email: string };
  /** Perkly (a platform admin): manages the card, settings and team of any business. */
  manage?: boolean;
  /** The owner may edit the card design (Perkly turned it on for this business). */
  canDesign?: boolean;
  /** Whether the signed-in user is a member of the open business (false when Perkly opened it from the control center). */
  ownsBusiness?: boolean;
  breakdown?: { staff: BreakdownRow[]; branches: BreakdownRow[] };
  access?: { ok: true; free?: { limit: number; used: number }; library?: { until: string | null; endsSoon: boolean; overdue: boolean } } | { ok: false; code: "business_suspended" | "subscription_required" | "library_frozen" | "library_ended" };
  setup?: { until: string } | null;
  birthdays?: { id: string; name: string; date: string; inDays: number; greeted?: boolean }[];
  /** Birthday greetings: none, automatic, or sent by the staff from today's list. */
  greet?: "off" | "auto" | "approve";
  /** A greeting can be sent by hand from a customer row, any day (greetings are on in the design). */
  greetAny?: boolean;
  googleWallet?: boolean;
  system?: { maintenance: boolean; maintenanceMessage: string; announcement: string; signupsOpen?: boolean };
  memberships: { business: string; role: Role; businessName: string; branch: string | null }[];
  branches?: { id: string; name: string; address?: string | null }[];
  myBranch?: string | null;
  branchFilter?: string;
  perBranch?: { branch: string | null; branch_name: string | null; stamps: number; redemptions: number }[];
  role: Role | null;
  business: Business | null;
  design?: Design;
  editor?: EditorData;
  range?: number | "all";
  customers?: CustomerRow[];
  events?: EventRow[];
  stats?: { customers: number; new_customers: number; rewards_ready: number; stamps: number; redemptions: number; open_balance?: number };
  /** Last day, week and month against the same length before it. */
  summary?: Record<Period, Record<string, number>>;
  team?: TeamRow[];
  invites?: InviteRow[];
  alerts?: { type: "customer" | "staff" | "staffFix"; name: string; count: number }[];
  myRecent?: EventRow[];
};
/** One customer in the list (see GET /api/loyalty). */
type CustomerRow = {
  id: string; name: string; phone: string; stamps: number; target: number; balance: number; appt_at?: string | null; created: string; source: string;
  pass_left?: number; pass_until?: string | null; due_date?: string | null; due_label?: string | null; coupon_used?: string | null;
  consent_marketing: number; birthday: string | null; has_link: boolean; rewards: number; last_visit: string | null;
};
/** One entry of the activity history (several entries can be grouped into one). */
type EventRow = {
  id?: string; kind: string; delta: number; amount?: number | null; balance_after?: number | null; created: string; actor_role?: string;
  stamps_after?: number | null; note?: string | null; customer: string; actor_name?: string | null; branch_name?: string | null;
  rewards_earned?: number; count?: number;
  /** When grouped: the time of the first entry in the group. */
  firstCreated?: string;
};
type TeamRow = { id: string; name: string; email: string; role: Role; created: string; revoked: string | null; branch: string | null; brought: number };
type InviteRow = { id: string; label: string | null; role: Role; created: string; expires: string; branch: string | null; max_uses?: number; uses?: number };
/** The dashboard's translate function. */
type T = (key: string, vars?: Record<string, string | number>) => string;
/** A dashboard action: the reply's data, or null when it failed (the error is shown already). */
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- each action answers with its own shape
type Call = (b: Record<string, unknown>) => Promise<any>;

type Modal =
  | { type: "customer" }
  | { type: "staffLink" }
  | { type: "business" }
  | { type: "link"; url: string; title: string; note?: string; book?: CardState }
  | { type: "correct"; customer: CustomerRow | CardState }
  | { type: "remove"; customer: CustomerRow | CardState }
  | { type: "phone"; customer: CustomerRow | CardState }
  | { type: "greet"; customer: CustomerRow };

/** `mode="library"`: My Library (/library), the library's own screens; the main dashboard otherwise. */
export default function Dashboard({ mode }: { mode?: "library" } = {}) {
  const libMode = mode === "library";
  // The library's dashboard can also be in Arabic (the rest of the site is Hebrew and English for now).
  const [extraLangs, setExtraLangs] = useState<SiteLang[]>([]);
  const [preferLang, setPreferLang] = useState<SiteLang | null>(null);
  const { lang, setLang, t, dir, langs } = useLang(extraLangs, preferLang);
  const [data, setData] = useState<Data | null>(null);
  const [loadError, setLoadError] = useState("");
  const [businessId, setBusinessId] = useState<string | null>(null);
  const [days] = useState<string>("30");
  const [branchView, setBranchView] = useState<string>("");
  const [view, setView] = useState(libMode ? "lib_home" : "overview");
  const [moreOpen, setMoreOpen] = useState(false);
  // "/#design" opens the card editor (link from the sign-up flow); the admin control center links to every screen.
  // Opened from the admin's build steps: a link back to them on every screen.
  const [fromAdmin, setFromAdmin] = useState(false);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- read once from the browser after hydration (the server can't see it)
    if (new URLSearchParams(window.location.search).get("from") === "admin") setFromAdmin(true);
    const h = window.location.hash.slice(1);
    if (h === "design" || h === "settings" || h === "team" || h === "customers" || h === "station" || h === "calendar" || (libMode && h.startsWith("lib_"))) setView(h);
  }, []);
  const [modal, setModal] = useState<Modal | null>(null);
  const [toast, setToast] = useState<{ text: string; bad?: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  const [online, setOnline] = useState(true);
  // Pop-up windows work from the keyboard: focus moves in, Tab stays inside, Escape closes, focus returns.
  const dialogRef = useRef<HTMLElement>(null);
  const busyRef = useRef(false);
  useEffect(() => { busyRef.current = busy; }, [busy]);
  const modalKey = modal ? modal.type : null;
  useEffect(() => {
    if (!modalKey) return;
    const before = document.activeElement as HTMLElement | null;
    const el = dialogRef.current;
    const focusables = () =>
      Array.from(el?.querySelectorAll<HTMLElement>('a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])') ?? [])
        .filter((x) => x.offsetParent !== null);
    if (el) {
      const title = el.querySelector("h2")?.textContent;
      if (title) el.setAttribute("aria-label", title);
      if (!el.contains(document.activeElement)) (focusables().find((x) => !x.classList.contains("close")) ?? el).focus();
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        if (!busyRef.current) setModal(null);
      } else if (e.key === "Tab") {
        const list = focusables();
        if (!list.length) return;
        const first = list[0], last = list[list.length - 1];
        if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
        else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
      }
    };
    document.addEventListener("keydown", onKey);
    return () => { document.removeEventListener("keydown", onKey); before?.focus?.(); };
  }, [modalKey]);
  const [query, setQuery] = useState("");
  // Customer list: everyone, or only customers who have not come back in AWAY_DAYS.
  const [awayOnly, setAwayOnly] = useState(false);
  const [stationPick, setStationPick] = useState<CardState | null>(null);

  const notify = (text: string, bad = false) => setToast({ text, bad });
  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), 4500);
    return () => clearTimeout(timer);
  }, [toast]);

  // Removed customers, loaded only when the owner opens the list (they can be restored).
  const [showRemoved, setShowRemoved] = useState(false);
  const [removed, setRemoved] = useState<{ id: string; name: string; phone: string; stamps: number; target: number; archived: string }[] | null>(null);

  useEffect(() => {
    const update = () => setOnline(navigator.onLine);
    update();
    window.addEventListener("online", update);
    window.addEventListener("offline", update);
    return () => {
      window.removeEventListener("online", update);
      window.removeEventListener("offline", update);
    };
  }, []);

  useEffect(() => {
    const fromUrl = new URLSearchParams(window.location.search).get("business");
    let saved: string | null = null;
    try { saved = localStorage.getItem(libMode ? "perkly-library" : "perkly-business"); } catch {}
    // eslint-disable-next-line react-hooks/set-state-in-effect -- read once from the browser after hydration (the server can't see it)
    setBusinessId(fromUrl || saved || "");
  }, []);

  const load = useCallback(async () => {
    if (businessId === null) return;
    try {
      const params = new URLSearchParams();
      if (businessId) params.set("business", businessId);
      params.set("days", days);
      if (branchView) params.set("branch", branchView);
      if (libMode) params.set("mode", "library");
      // Perkly opening a business from the control center (a workshops business opens here only that way).
      if (new URLSearchParams(window.location.search).get("from") === "admin") params.set("from", "admin");
      const r = await fetch("/api/loyalty?" + params, { credentials: "same-origin" });
      if (r.status === 401) { window.location.href = libMode ? "/library/login" : "/login"; return; }
      if (!r.ok) throw new Error();
      const next: Data & { redirect?: string } = await r.json();
      // A library opens in My Library.
      if (next.redirect) { window.location.replace(next.redirect); return; }
      setData(next);
      setLoadError("");
      if (next.business && next.business.id !== businessId) setBusinessId(next.business.id);
      // Staff: the station, or (clinics) the calendar when that's where they are.
      if (next.role === "staff" && libMode) setView((v) => (v === "lib_home" || v === "lib_reports" || v === "lib_settings" ? "station" : v));
      else if (next.role === "staff") setView((v) => ((v === "calendar" && next.business?.program === "appointments") || (v === "books" && next.business?.program === "library") || (v === "booking" && next.business?.booking_on) || (v === "pets" && next.business?.vet_on) ? v : "station"));
    } catch {
      setLoadError(t("err_network"));
    }
  }, [businessId, days, branchView]); // eslint-disable-line react-hooks/exhaustive-deps

  // eslint-disable-next-line react-hooks/set-state-in-effect -- loading the data when what's asked for changes
  useEffect(() => { load(); }, [load]);
  // While the dashboard is open (for example on a tablet at the counter), check every 30 seconds whether
  // someone joined: say so, and refresh the overview or the customer list if that is what's on screen.
  const viewRef = useRef(view);
  useEffect(() => { viewRef.current = view; }, [view]);
  const activeBusiness = data?.business?.id;
  useEffect(() => {
    if (!activeBusiness) return;
    let since = "";
    let stopped = false;
    async function check() {
      if (document.visibilityState !== "visible") return;
      try {
        const r = await fetch(`/api/loyalty?business=${encodeURIComponent(activeBusiness!)}&joinedSince=${encodeURIComponent(since)}`, { credentials: "same-origin" });
        if (!r.ok || stopped) return;
        const d: { joined: { id: string; name: string }[]; next: string } = await r.json();
        const first = !since;
        since = d.next;
        if (first || !d.joined.length) return;
        notify(d.joined.length === 1 ? t("joinedOne", { name: d.joined[0].name }) : t("joinedMany", { n: d.joined.length }));
        if (viewRef.current === "overview" || viewRef.current === "customers") load();
      } catch {}
    }
    check();
    const timer = setInterval(check, 30_000);
    const onVisible = () => { if (document.visibilityState === "visible") check(); };
    document.addEventListener("visibilitychange", onVisible);
    return () => { stopped = true; clearInterval(timer); document.removeEventListener("visibilitychange", onVisible); };
  }, [activeBusiness]); // eslint-disable-line react-hooks/exhaustive-deps

  async function loadRemoved() {
    const r = await call({ action: "removed_customers" });
    if (r) setRemoved(r.customers);
  }

  useEffect(() => {
    if (businessId) try { localStorage.setItem(libMode ? "perkly-library" : "perkly-business", businessId); } catch {}
  }, [businessId]);

  async function call(body: Record<string, unknown>) {
    if (!data?.business) return null;
    setBusy(true);
    const result = await post("/api/loyalty", { business: data.business.id, ...body });
    setBusy(false);
    if (!result.ok) {
      notify(errorText(lang, result.code), true);
      if (result.code === "signin") window.location.assign("/login");
      return null;
    }
    return result.data;
  }

  async function signOut() {
    await post("/api/auth", { action: "logout" });
    window.location.href = "/login";
  }


  const role = data?.role;
  const b = data?.business;
  // The library and the events club: their dashboard can also be in Arabic.
  const libraryArabic = arabicProgram(b?.program);
  const cardFirstLang = data?.design?.langs?.[0];
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- follows the business picked
    setExtraLangs(libraryArabic ? ["ar"] : []);
    // An Arabic card (an events club in Arabic): its staff start in Arabic, until someone picks another language.
    setPreferLang(cardFirstLang === "ar" ? "ar" : null);
  }, [libraryArabic, cardFirstLang]);
  const isOwner = role === "owner";
  // Owners: reports, customers and the staff station. The card design, settings and team are managed by
  // Perkly (a platform admin), who sees those screens too.
  const manage = !!data?.manage;
  // Online booking (switched on by Perkly) replaces the appointments card's own calendar.
  const booking = !!b?.booking_on;
  const sideNav: [LucideIcon, string][] = [
    ...(booking ? [[CalendarCheck, "booking"]] as [LucideIcon, string][] : b?.program === "appointments" ? [[CalendarDays, "calendar"]] as [LucideIcon, string][] : b?.program === "library" ? [[BookOpen, "books"]] as [LucideIcon, string][] : []),
    // The events card: the company's events and their bookings.
    ...(b?.program === "events" ? [[PartyPopper, "events"]] as [LucideIcon, string][] : []),
    // The vet's pet file (switched on by Perkly): what's due soon, and each client's animals.
    ...(b?.vet_on ? [[PawPrint, "pets"]] as [LucideIcon, string][] : []),
  ];
  const nav: [LucideIcon, string][] = isOwner
    ? [[LayoutDashboard, "overview"], ...sideNav, ...(booking && b?.program === "library" ? [[BookOpen, "books"]] as typeof sideNav : []),
       // Perkly Clinic and Perkly Vet: the review request after a visit and the vet's reminders after a missed date.
       ...(b?.suite || b?.vet_on ? [[MessageSquareHeart, "care"]] as typeof sideNav : []), [Users, "customers"], [ScanLine, "station"],
       ...(manage ? [[Palette, "design"], [Users, "team"], [Settings, "settings"]] as typeof nav : data?.canDesign ? [[Palette, "design"]] as typeof nav : [])]
    // Staff: the station, and for clinics the calendar (to book; the settings stay with the owner).
    : [[ScanLine, "station"], ...sideNav, ...(booking && b?.program === "library" ? [[BookOpen, "books"]] as typeof sideNav : [])];

  // My Library: the library's own screens (the desk first for staff; Perkly's design, team and settings when managing).
  const libNav: [LucideIcon, string][] = isOwner
    ? [[LayoutDashboard, "lib_home"], [ScanLine, "station"], [Undo2, "lib_return"], [BookOpen, "lib_loans"], [Library, "lib_books"], [Users, "lib_readers"], [Bookmark, "lib_holds"],
       [BarChart3, "lib_reports"], [ClipboardCheck, "lib_stock"], [Settings2, "lib_settings"],
       ...(manage ? [[Palette, "design"], [UserPlus, "team"], [Settings, "settings"]] as [LucideIcon, string][] : data?.canDesign ? [[Palette, "design"]] as [LucideIcon, string][] : [])]
    : [[ScanLine, "station"], [Undo2, "lib_return"], [BookOpen, "lib_loans"], [Library, "lib_books"], [Users, "lib_readers"], [Bookmark, "lib_holds"], [ClipboardCheck, "lib_stock"]];
  const shownNav = libMode ? libNav : nav;
  // My Library has many screens: on a phone the bottom bar shows the first few and "More" opens the rest.
  const PHONE_NAV = 4;
  const phoneMore = libMode && shownNav.length > PHONE_NAV + 1;
  const extraOn = phoneMore && shownNav.slice(PHONE_NAV).some(([, key]) => key === view);
  const openView = (key: string) => { setView(key); setQuery(""); setMoreOpen(false); load(); };
  /** A screen's name: the desk is the library's lending desk in My Library. */
  const viewName = (key: string) => (libMode && key === "station" ? t("lib_station") : t(key));
  const openReaderCard = async (id: string) => {
    const r = await call({ action: "reader_card", customer: id });
    if (r?.card) { setStationPick(r.card as CardState); setView("station"); }
  };

  // ---------- Loading / empty states ----------
  if (!data) {
    return (
      <div className="center-page" dir={dir}>
        {loadError ? (
          <div className="empty">{loadError}<button className="btn primary" onClick={load}>{t("retry")}</button></div>
        ) : (
          <div className="empty"><RefreshCw className="spin" />{t("loading")}</div>
        )}
      </div>
    );
  }

  if (!b) {
    return (
      <div className="center-page" dir={dir}>
        <div className="onboarding">
          <div className="auth-top"><Brand /><LangSwitch lang={lang} setLang={setLang} langs={langs} /></div>
          <span className="welcome-icon"><Store size={38} /></span>
          <h2>{t("welcome")}</h2>
          <p>{t("welcomeHint")}</p>
          <BusinessForm t={t} busy={busy} onSubmit={async (values) => {
            setBusy(true);
            const r = await post("/api/loyalty", { action: "create_business", ...values });
            setBusy(false);
            if (r.ok) { setBusinessId(r.data.id); load(); } else notify(errorText(lang, r.code), true);
          }} submitLabel={t("createBusiness")} />
          <p className="form-hint">{t("noAccess")}</p>
          <button className="text-btn center" onClick={signOut}><LogOut size={15} />{t("signOut")}</button>
        </div>
        {toast && <div className={"toast" + (toast.bad ? " bad" : "")} role="status">{toast.text}</div>}
      </div>
    );
  }

  const customers = data.customers ?? [];
  const away = customers.filter((c) => isAway(c.last_visit, c.created));
  const listed = awayOnly ? away : customers;
  const filtered = listed.filter((c) => (c.name + " " + c.phone).toLowerCase().includes(query.toLowerCase()) || c.phone.replace(/\D/g, "").includes(query.replace(/\D/g, "") || "\u0000"));

  function exportCSV() {
    const safe = (s: unknown) => '"' + String(s ?? "").replace(/^[=+@\-\t\r]/, "'$&").replaceAll('"', '""') + '"';
    const withBirthday = b?.birthdays !== 0;
    // The balance card exports the balance (in major units) instead of the stamps.
    const cash = b?.program === "cashback";
    const rows = [["Name", "Phone", ...(cash ? ["Balance"] : ["Stamps", "Target"]), ...(withBirthday ? ["Birthday (DD/MM)"] : []), "Marketing consent", "Joined", "Source", "Last visit"],
      ...listed.map((c) => [c.name, c.phone, ...(cash ? [((c.balance ?? 0) / 100).toFixed(2)] : [c.stamps, c.target]), ...(withBirthday ? [formatBirthday(c.birthday)] : []), c.consent_marketing ? "yes" : "no", c.created, c.source, c.last_visit ?? ""])];
    const csv = "﻿" + rows.map((r) => r.map(safe).join(",")).join("\r\n");
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `perkly-${b!.name.replace(/[^\p{L}\p{N}]+/gu, "-")}-customers.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className={"app" + (shownNav.length < 2 ? " single-view" : "") + (view === "station" ? " on-station" : "") + (libMode ? " mylib" : "")} dir={dir}>
      <a className="skip-link" href="#main">{t("skipToContent")}</a>
      <aside className="sidebar">
        {libMode ? <LibraryBrand t={t} /> : <Brand />}
        <div className="workspace">
          <span className="mini-logo" style={{ background: b.color, color: "white" }}>{b.name.charAt(0)}</span>
          <div><strong>{b.name}</strong><small>{isOwner ? t("roleOwner") : t("roleStaff")}</small></div>
        </div>
        <nav style={{ "--nav-count": phoneMore ? PHONE_NAV + 1 : shownNav.length } as React.CSSProperties}>
          {shownNav.map(([Icon, key], i) => (
            <button key={key} className={"nav-item" + (view === key ? " selected" : "") + (phoneMore && i >= PHONE_NAV ? " nav-extra" : "")} onClick={() => openView(key)}>
              <Icon size={18} /><span className="nav-long">{viewName(key)}</span><span className="nav-short">{t((libMode ? "navShortLib_" : "navShort_") + key)}</span>{view === key && <span className="nav-dot" />}
            </button>
          ))}
          {/* The phone's bottom bar has room for a few screens: the rest open from "More". */}
          {phoneMore && (
            <button type="button" className={"nav-item nav-more" + (moreOpen || extraOn ? " selected" : "")} aria-expanded={moreOpen} onClick={() => setMoreOpen(!moreOpen)}>
              <MoreHorizontal size={18} /><span className="nav-short">{t("navMore")}</span>
            </button>
          )}
        </nav>
        {phoneMore && moreOpen && (
          <>
            <button type="button" className="nav-sheet-backdrop" aria-label={t("close")} onClick={() => setMoreOpen(false)} />
            <div className="nav-sheet" role="dialog" aria-label={t("navMore")}>
              {shownNav.slice(PHONE_NAV).map(([Icon, key]) => (
                <button key={key} type="button" className={"nav-item" + (view === key ? " selected" : "")} onClick={() => openView(key)}>
                  <Icon size={20} /><span>{viewName(key)}</span>
                </button>
              ))}
            </div>
          </>
        )}
        <div className="side-bottom">
          <div className="profile"><span>{data.me.name.charAt(0)}</span><div><strong>{data.me.name}</strong><small dir="ltr">{shownEmail(data.me.email)}</small></div></div>
          {isOwner && manage && !libMode && <a className="text-btn" href={`/billing?b=${encodeURIComponent(b.id)}`}><CreditCard size={15} />{t("billingLink")}</a>}
          <button className="text-btn" onClick={signOut}><LogOut size={15} />{t("signOut")}</button>
          <a className="text-btn" href="/account"><UserRound size={15} />{t("accountTitle")}</a>
        </div>
      </aside>

      <div className="shell">
        <header className="topbar">
          <div className="breadcrumb">
            {/* On a phone the bottom bar has no room for My Library's name: its mark sits here. */}
            {/* eslint-disable-next-line @next/next/no-img-element -- a small static mark */}
            {libMode && <img className="mylib-top-mark" src="/library/mark.png" alt={t("myLibrary")} width={28} height={28} />}
            {b.name}<span>/</span>{viewName(view)}
          </div>
          <div className="top-actions">
            {data.memberships.length > 1 && (
              <select aria-label={t("choose")} value={b.id} onChange={(e) => { setBusinessId(e.target.value); setStationPick(null); }}>
                {data.memberships.map((m) => <option key={m.business} value={m.business}>{m.businessName}</option>)}
              </select>
            )}
            <LangSwitch lang={lang} setLang={setLang} langs={langs} />
            {isOwner && !libMode && <a className="icon-btn mobile-only" href="/billing" aria-label={t("billingLink")} title={t("billingLink")}><CreditCard size={16} /></a>}
            <button className="icon-btn mobile-only" aria-label={t("signOut")} title={t("signOut")} onClick={signOut}><LogOut size={16} /></button>
          </div>
        </header>
        {!online && <div className="offline-bar" role="alert">{t("offline")}</div>}
        {data.system?.maintenance && (
          <div className="access-bar" role="alert"><AlertTriangle size={16} /><span>{data.system.maintenanceMessage || t("maintenanceBanner")}</span></div>
        )}
        {!!data.system?.announcement && (
          <div className="announce-bar" role="status"><span>{data.system.announcement}</span></div>
        )}
        {data.access && !data.access.ok && (
          <div className="access-bar" role="alert">
            <AlertTriangle size={16} />
            <span>{t(data.access.code === "business_suspended" ? "accessSuspended" : data.access.code === "library_frozen" ? "libAccessFrozen" : data.access.code === "library_ended" ? "libAccessEnded" : "accessNoSub")}</span>
            {isOwner && data.access.code === "subscription_required" && <a className="btn primary small" href={`/start?b=${encodeURIComponent(b.id)}`}>{t("activateSub")}</a>}
          </div>
        )}
        {data.access?.ok && data.setup && isOwner && !manage && !libMode && (
          <div className="access-bar setup-bar" role="status">
            <span>{t("setupBanner", { date: new Date(data.setup.until).toLocaleDateString(lang === "he" ? "he-IL" : lang === "ar" ? "ar" : "en-GB", { timeZone: "Asia/Jerusalem" }) })}</span>
            <a className="btn primary small" href={`/start?b=${encodeURIComponent(b.id)}`}>{t("activateSub")}</a>
          </div>
        )}
        {data.access?.ok && data.access.free && isOwner && !libMode && (
          <div className="access-bar free-bar" role="status">
            <span>{t("freeBanner", { used: data.access.free.used, limit: data.access.free.limit })}</span>
            <a className="btn primary small" href={`/start?b=${encodeURIComponent(b.id)}`}>{t("activateSub")}</a>
          </div>
        )}
        {!!data.birthdays?.length && (
          <div className="birthday-bar" role="status">
            <Cake size={16} />
            <span>{t("birthdaysTitle")}</span>
            <ul>
              {data.birthdays.map((x) => (
                <li key={x.id}>
                  <b>{x.name}</b> · {x.inDays === 0 ? t("bdayToday") : x.inDays === 1 ? t("bdayTomorrow") : <Num>{x.date}</Num>}
                  {x.inDays === 0 && data.greet !== "off" && (x.greeted
                    ? <span className="bday-sent"><Check size={13} />{t("bdaySent")}</span>
                    : data.greet === "approve"
                      ? <button type="button" className="btn soft small bday-send" disabled={busy} onClick={async () => {
                          const r = await call({ action: "birthday_greet", customer: x.id });
                          if (r) { notify(r.already ? t("bdayAlready") : t("bdaySentTo", { name: x.name })); load(); }
                        }}><Cake size={13} />{t("bdaySend")}</button>
                      : <span className="bday-sent muted">{t("bdayAuto")}</span>)}
                </li>
              ))}
            </ul>
          </div>
        )}

        <main id="main" tabIndex={-1}>
          {(view === "customers" || view === "team" || view === "settings") && <h1 className="sr-only">{t(view)}</h1>}
          {(fromAdmin || (manage && data.ownsBusiness === false)) && (
            <div className="away-bar manage-bar" role="status"><Settings size={16} /><span>{t("managingAs", { b: b.name })}</span>
              <a className="btn soft small" href={`/admin/b/${encodeURIComponent(b.id)}`}>← חזרה לבניית העסק</a></div>
          )}
          {view === "overview" && isOwner && away.length > 0 && (
            <div className="away-bar" role="status">
              <Users size={16} />
              <span>{t("awayBar", { n: away.length, d: AWAY_DAYS })}</span>
              <button type="button" className="btn soft small" onClick={() => { setView("customers"); setQuery(""); setAwayOnly(true); }}>{t("awayShow")}</button>
            </div>
          )}
          {view === "overview" && isOwner && (
            <>
              <div className="page-head">
                <div><h1>{t("repTitle")}</h1><p className="muted">{t(b.program === "cashback" ? "repSubtitleCb" : b.program === "appointments" ? "repSubtitleAppt" : b.program === "library" ? "repSubtitleLib" : isSimple(b.program) ? "repSubtitleSimple" : "repSubtitle")}</p></div>
                <div className="head-actions">
                  {(data.branches?.length ?? 0) > 1 && (
                    <select aria-label={t("branch")} value={branchView} onChange={(e) => setBranchView(e.target.value)}>
                      <option value="">{t("allBranches")}</option>
                      {(data.branches ?? []).map((br) => <option key={br.id} value={br.id}>{br.name}</option>)}
                    </select>
                  )}
                  <button className="btn primary" onClick={() => { setView("station"); setQuery(""); }}><ScanLine size={18} />{t("station")}</button>
                  <button className="btn soft" onClick={() => setModal({ type: "customer" })}><Plus size={18} />{t("newCustomer")}</button>
                  <button className="btn soft" onClick={() => setModal({ type: "staffLink" })}><UserPlus size={18} />{t("staffLinkButton")}</button>
                  {(isOwner || manage) && <a className="btn soft" href={`/special?b=${encodeURIComponent(b.id)}`}><Megaphone size={18} />{t("spOpen")}</a>}
                  <a className="btn soft" href={`/report?b=${encodeURIComponent(b.id)}`}><BarChart3 size={18} />{t("rpOpen")}</a>
                  <a className="btn soft" href={`/report/activity?b=${encodeURIComponent(b.id)}`}><ListOrdered size={18} />{t("acOpen")}</a>
                </div>
              </div>
              {b.program === "appointments" && <TodayAppts customers={customers} t={t} />}
              {data.summary && <Summary summary={data.summary} totals={{ customers: data.stats!.customers, ready: data.stats!.rewards_ready, openBalance: data.stats!.open_balance }} breakdown={data.breakdown} hasBranches={(data.branches?.length ?? 0) > 1} t={t}
                money={b.program === "cashback" || b.program === "average" ? (n) => formatMoney(n, b.currency === "USD" ? "USD" : "ILS", lang) : undefined} average={b.program === "average"} appts={b.program === "appointments" || b.program === "library" || isSimple(b.program)} />}
              {!!data.alerts?.length && <Alerts alerts={data.alerts} t={t} />}
              <section className="overview-grid">
                <div className="panel card-panel join-panel">
                  <div className="section-head"><h2><QrCode size={18} /> {t("joinQr")}</h2></div>
                  {b.join_code ? (
                    <>
                      <QrImage text={`${window.location.origin}/join/${b.join_code}`} size={180} label={t("joinQr")} />
                      <p className="muted">{t("joinQrHint")}</p>
                      <LinkBox url={`${window.location.origin}/join/${b.join_code}`} t={t} notify={notify} />
                      <a className="btn soft small" href={`/poster?b=${encodeURIComponent(b.id)}`}><QrCode size={14} />{t("posterLink")}</a>
                    </>
                  ) : (
                    <>
                      <p className="muted">{t(data.access && !data.access.ok && data.access.code === "business_suspended" ? "accessSuspended" : "joinLocked")}</p>
                      {data.access && !data.access.ok && data.access.code === "subscription_required" && <a className="btn primary small" href={`/start?b=${encodeURIComponent(b.id)}`}>{t("activateSub")}</a>}
                    </>
                  )}
                  <p className="form-hint">{t("managedByPerkly")}</p>
                </div>
                <div className="panel activity-panel">
                  <div className="section-head"><h2>{t("history")}</h2></div>
                  <EventList events={data.events ?? []} t={t} lang={lang} currency={b.currency} />
                </div>
              </section>
            </>
          )}

          {view === "customers" && isOwner && (
            <section className="panel customer-panel">
              <div className="section-head">
                <h2>{t("all")} <span className="count"><Num>{customers.length}</Num></span></h2>
                <div className="table-tools">
                  <label className="search"><Search size={17} /><input value={query} placeholder={t("search")} onChange={(e) => setQuery(e.target.value)} /></label>
                  <button className="btn soft small" onClick={exportCSV} disabled={!customers.length}><Download size={15} />{t("export")}</button>
                  <button className="btn primary small" onClick={() => setModal({ type: "customer" })}><Plus size={15} />{t("newCustomer")}</button>
                </div>
              </div>
              <div className="seg away-filter" role="group" aria-label={t("lastVisitCol")}>
                <button type="button" aria-pressed={!awayOnly} onClick={() => setAwayOnly(false)}>{t("all")} <Num>{customers.length}</Num></button>
                <button type="button" aria-pressed={awayOnly} onClick={() => setAwayOnly(true)}>{t("awayFilter", { n: AWAY_DAYS })} <Num>{away.length}</Num></button>
              </div>
              {awayOnly && <p className="form-hint">{t("awayHint", { n: AWAY_DAYS })}</p>}
              {!filtered.length ? (
                <div className="empty compact">{awayOnly ? t("awayNone", { n: AWAY_DAYS }) : t("noCustomer")}</div>
              ) : (
                <div className="table-wrap">
                  <table>
                    <thead><tr><th>{t("name")}</th><th>{t("phone")}</th><th>{b.program === "appointments" ? t("apptWord") : t("balance")}</th><th>{t("lastVisitCol")}</th>{b.birthdays !== 0 && <th>{t("birthdayCol")}</th>}<th>{t("marketingCol")}</th><th>{t("actions")}</th></tr></thead>
                    <tbody>
                      {filtered.map((c) => (
                        <tr key={c.id}>
                          <td><span className="customer-avatar">{c.name.charAt(0)}</span><strong>{c.name}</strong></td>
                          <td dir="ltr" className="start">{c.phone}</td>
                          <td>
                            {isSimple(b.program) ? <bdi>{simpleFace(b.program, c, { club_pct: b.club_pct, coupon_until: b.coupon_until, reward: b.reward }, lang, (m) => formatMoney(m, b.currency === "USD" ? "USD" : "ILS", lang)).value}</bdi>
                            : b.program === "library" ? "—"
                            : b.program === "appointments" ? <bdi>{c.appt_at ? formatAppt(c.appt_at, lang) : "—"}</bdi>
                            : b.program === "cashback" ? <Num>{formatMoney(c.balance ?? 0, b.currency === "USD" ? "USD" : "ILS", lang)}</Num> : (
                            <div className="progress-cell">
                              <span className="progress-track"><i style={{ width: Math.min(100, (c.stamps / c.target) * 100) + "%" }} /></span>
                              <Num>{c.stamps}/{c.target}</Num>
                              {c.rewards > 0 && <span className="pill ready-pill"><Gift size={11} /> <Num>{c.rewards}</Num></span>}
                            </div>
                            )}
                          </td>
                          <td><LastVisit iso={c.last_visit} t={t} /></td>
                          {b.birthdays !== 0 && <td><Num>{formatBirthday(c.birthday) || "—"}</Num></td>}
                          <td>{c.consent_marketing ? t("yes") : t("no")}</td>
                          <td>
                            <div className="row-actions">
                              <button className="btn soft small" onClick={() => { setStationPick({ id: c.id, name: c.name, stamps: c.stamps, target: c.target, rewards: c.rewards, rewardReady: c.rewards > 0, phone: c.phone, apptAt: c.appt_at ?? null }); setView("station"); }}>
                                <ScanLine size={14} />{t("station")}
                              </button>
                              <button className="icon-btn" title={t("newLink")} aria-label={t("newLink")} disabled={busy} onClick={async () => {
                                if (!confirm(t("newLinkConfirm"))) return;
                                const r = await call({ action: "new_card_link", customer: c.id });
                                if (r) setModal({ type: "link", url: r.cardUrl, title: c.name });
                              }}><Link2 size={16} /></button>
                              <button className="icon-btn" title={t("correct")} aria-label={t("correct")} onClick={() => setModal({ type: "correct", customer: c })}><Activity size={16} /></button>
                              {data.greetAny && <button className="icon-btn" title={t("bdaySend")} aria-label={`${t("bdaySend")}: ${c.name}`} onClick={() => setModal({ type: "greet", customer: c })}><Cake size={16} /></button>}
                              <button className="icon-btn" title={t("editPhone")} aria-label={`${t("editPhone")}: ${c.name}`} onClick={() => setModal({ type: "phone", customer: c })}><Phone size={16} /></button>
                              <button className="icon-btn danger-icon" title={t("archiveCustomer")} aria-label={`${t("archiveCustomer")}: ${c.name}`} onClick={() => setModal({ type: "remove", customer: c })}><Trash2 size={16} /></button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
              <div className="removed-block">
                <button type="button" className="btn soft small" aria-expanded={showRemoved} disabled={busy} onClick={() => {
                  const open = !showRemoved;
                  setShowRemoved(open);
                  if (open) loadRemoved();
                }}><History size={15} />{t("removedShow")}{removed && <Num>{` (${removed.length})`}</Num>}</button>
                {showRemoved && (
                  <div className="removed-list">
                    <p className="form-hint">{t("removedHint")}</p>
                    {removed === null ? null : !removed.length ? (
                      <div className="empty compact">{t("removedNone")}</div>
                    ) : (
                      <ul>
                        {removed.map((c) => (
                          <li key={c.id}>
                            <span className="removed-who">
                              <strong>{c.name}</strong>
                              <span dir="ltr">{c.phone}</span>
                              <Num>{c.stamps}/{c.target}</Num>
                              <span className="form-hint">{t("removedOn", { d: new Date(c.archived).toLocaleDateString(lang === "he" ? "he-IL" : lang === "ar" ? "ar" : "en-GB", { timeZone: "Asia/Jerusalem" }) })}</span>
                            </span>
                            <button type="button" className="btn primary small" disabled={busy} onClick={async () => {
                              const r = await call({ action: "restore_customer", customer: c.id });
                              if (!r) return;
                              setRemoved((list) => (list ?? []).filter((x) => x.id !== c.id));
                              load();
                              notify(t("restoredOk"));
                              setModal({ type: "link", url: r.cardUrl, title: c.name, note: t("restoredLink") });
                            }}><RotateCcw size={14} />{t("restore")}</button>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                )}
              </div>
              <p className="form-hint">{t("privacy")}</p>
            </section>
          )}

          {libMode && b.program === "library" && (
            <>
              {view === "lib_home" && isOwner && <LibraryHome t={t} lang={lang} call={call} go={(v) => setView(v)} newReader={() => setModal({ type: "customer" })} openReader={openReaderCard} />}
              {view === "lib_return" && <QuickReturn t={t} lang={lang} call={call} notify={notify} />}
              {view === "lib_loans" && <LoansOut t={t} lang={lang} call={call} />}
              {view === "lib_books" && <BooksPanel owner={isOwner} t={t} lang={lang} call={call} />}
              {view === "lib_readers" && <ReadersPanel owner={isOwner} t={t} lang={lang} call={call} openReader={openReaderCard} />}
              {view === "lib_holds" && <HoldsPanel t={t} lang={lang} call={call} openReader={openReaderCard} />}
              {view === "lib_reports" && isOwner && <LibraryReports t={t} lang={lang} call={call} openReader={openReaderCard} />}
              {view === "lib_stock" && <StockPanel t={t} call={call} owner={isOwner} />}
              {view === "lib_settings" && isOwner && <LoanSettings business={b} t={t} call={call} reload={load} />}
            </>
          )}
          {view === "station" && (
            <Station key={b.id + ":" + (stationPick?.id ?? "")} business={b} design={data.design!} branches={data.branches ?? []} myBranch={isOwner ? null : data.myBranch ?? null} canFix={isOwner || !!b.staff_adjust} owner={isOwner} t={t} lang={lang} initial={stationPick} onDone={() => load()} notify={notify}
              onRegister={() => setModal({ type: "customer" })} onStaffLink={isOwner ? () => setModal({ type: "staffLink" }) : undefined} myRecent={data.myRecent} />
          )}

          {view === "design" && isOwner && (manage || data.canDesign) && data.editor && (
            <>
              <div className="page-head"><div><h1>{t("design")}</h1><p className="muted">{t("designNoBalance")}</p></div></div>
              <CardEditor key={b.id + ":" + data.editor.publishedVersion} businessId={b.id} target={b.target} editor={data.editor} t={t} lang={lang} notify={notify} reload={load}
                paid={!!data.access?.ok && !data.access.free} upgradeHref={`/start?b=${encodeURIComponent(b.id)}`} specialDays={isOwner || manage}
                cashback={b.program === "cashback" ? { bp: b.cashback_bp ?? 200, currency: b.currency === "USD" ? "USD" : "ILS" } : null} average={b.program === "average"} appointments={b.program === "appointments"} library={b.program === "library"} simple={isSimple(b.program) ? { program: b.program, settings: { club_pct: b.club_pct, coupon_until: b.coupon_until, reward: b.reward } } : undefined} currency={b.currency === "USD" ? "USD" : "ILS"} program={b.program} balanceMessages={b.program === "cashback" || (b.program === "appointments" && b.appt_extra === "cashback")} apptExtra={b.appt_extra} />
            </>
          )}

          {/* The clinic's calendar: owners (and Perkly) only. */}
          {view === "care" && isOwner && (b.suite || b.vet_on) ? <ClinicCare businessId={b.id} businessName={b.name} t={t} lang={lang} notify={notify} /> : null}

          {view === "pets" && b.vet_on ? <VetDesk businessId={b.id} owner={isOwner} t={t} lang={lang} notify={notify} /> : null}

          {view === "booking" && b.booking_on ? (
            <BookingDesk business={b} owner={isOwner} t={t} lang={lang} notify={notify}
              onNewCard={(url, name, when) => setModal({ type: "link", url, title: name, note: t("calNewBooked", { when }) })} />
          ) : null}

          {view === "calendar" && b.program === "appointments" && !b.booking_on && (
            <ClinicCalendar business={b} owner={isOwner} t={t} lang={lang} busy={busy} call={call} reload={load} notify={notify}
              onNewCard={(url, name, when) => setModal({ type: "link", url, title: name, note: t("calNewBooked", { when }) })} />
          )}

          {/* The events card: events, bookings, payment and check-in. */}
          {view === "events" && b.program === "events" && (
            <EventsPanel key={"ev" + b.id} owner={isOwner} t={t} lang={lang} call={call} notify={notify} />
          )}

          {/* The library: every book out now (late first); the owner also sets the loan rules. */}
          {view === "books" && b.program === "library" && (
            <LibraryDesk business={b} owner={isOwner} t={t} lang={lang} call={call} reload={load}
              openReader={async (id) => { const r = await call({ action: "reader_card", customer: id }); if (r?.card) { setStationPick(r.card as CardState); setView("station"); } }} />
          )}

          {view === "team" && isOwner && manage && (
            <Team data={data} t={t} lang={lang} busy={busy} call={call} reload={load}
              showLink={(url) => setModal({ type: "link", url, title: t("inviteStaff") })} />
          )}

          {view === "settings" && isOwner && manage && (
            <div className="settings-grid">
              {isSimple(b.program) && <SimpleSettingsPanel key={"smp" + b.id} business={b} t={t} call={call} reload={load} />}
              <section className="panel">
                <div className="section-head"><h2>{t("settings")}</h2></div>
                <BusinessForm key={b.id} t={t} busy={busy} initial={b} submitLabel={t("save")} onInvalid={(m) => notify(m, true)} onSubmit={async (values) => {
                  const r = await call({ action: "update_business", ...values });
                  if (r) { notify(t("saved")); load(); }
                }} />
                {programFields(b.program, b.appt_extra).target && <p className="form-hint">{t("targetNote")}</p>}
              </section>
              <section className="panel join-panel">
                <div className="section-head"><h2><QrCode size={18} /> {t("joinQr")}</h2></div>
                {b.join_code ? (
                  <>
                    <QrImage text={`${window.location.origin}/join/${b.join_code}`} size={200} label={t("joinQr")} />
                    <p className="muted">{t("joinQrHint")}</p>
                    <LinkBox url={`${window.location.origin}/join/${b.join_code}`} t={t} notify={notify} />
                    <a className="btn soft small" href={`/poster?b=${encodeURIComponent(b.id)}`}><QrCode size={14} />{t("posterLink")}</a>
                    <button className="btn soft small" disabled={busy} onClick={async () => {
                      if (!confirm(t("newJoinConfirm"))) return;
                      if (await call({ action: "new_join_code" })) load();
                    }}><RefreshCw size={14} />{t("newJoinCode")}</button>
                  </>
                ) : (
                  <>
                    <p className="muted">{t(data.access && !data.access.ok && data.access.code === "business_suspended" ? "accessSuspended" : "joinLocked")}</p>
                    {data.access && !data.access.ok && data.access.code === "subscription_required" && <a className="btn primary small" href={`/start?b=${encodeURIComponent(b.id)}`}>{t("activateSub")}</a>}
                  </>
                )}
              </section>
              <Branches branches={data.branches ?? []} t={t} busy={busy} call={call} reload={load} />
              <OpenHoursPanel business={b} t={t} busy={busy} call={call} reload={load} notify={notify} />
              <NearText business={b} t={t} lang={lang} busy={busy} call={call} reload={load} />
              {programFields(b.program, b.appt_extra).referral && <Referral business={b} t={t} busy={busy} call={call} reload={load} />}
              <section className="panel">
                <button className="btn soft" onClick={() => setModal({ type: "business" })}><Store size={16} />{t("newBusiness")}</button>
              </section>
            </div>
          )}

          <footer><span>Perkly <span className="muted">Small card. Big connection.</span></span><span>v1.0</span></footer>
        </main>
      </div>

      {modal && (
        <div className="modal-overlay" onClick={() => !busy && setModal(null)}>
          <section className="modal" role="dialog" aria-modal="true" ref={dialogRef} tabIndex={-1} onClick={(e) => e.stopPropagation()}>
            <button className="close" aria-label={t("close")} onClick={() => setModal(null)}><X size={22} /></button>

            {modal.type === "customer" && (
              <form onSubmit={async (e) => {
                e.preventDefault();
                const form = new FormData(e.currentTarget);
                const reader = b.program === "library";
                const fullName = reader ? `${String(form.get("firstName")).trim()} ${String(form.get("lastName")).trim()}` : String(form.get("name"));
                const r = await call(reader
                  ? { action: "register_customer", firstName: form.get("firstName"), lastName: form.get("lastName"), phone: form.get("phone"), birthDate: form.get("birthDate") }
                  : { action: "register_customer", name: form.get("name"), phone: form.get("phone"), birthday: birthdayFromParts(form.get("bday"), form.get("bmonth")) });
                if (r) {
                  load();
                  // Clinics: straight on to booking the new customer's appointment.
                  const book = b.program === "appointments"
                    ? { id: r.id as string, name: String(form.get("name")), stamps: 0, target: b.target, rewards: 0, rewardReady: false, phone: String(form.get("phone")), apptAt: null }
                    : undefined;
                  setModal({ type: "link", url: r.cardUrl, title: fullName, book });
                }
              }}>
                <span className="modal-icon"><Plus /></span>
                <h2>{b.program === "library" ? t("readerNew") : t("newCustomer")}</h2>
                {b.program === "library" ? (
                  <>
                    <div className="form-row-2">
                      <label>{t("readerFirst")}<input name="firstName" required maxLength={40} autoFocus /></label>
                      <label>{t("readerLast")}<input name="lastName" required maxLength={40} /></label>
                    </div>
                    <label>{t("phone")}<input name="phone" type="tel" required maxLength={20} dir="ltr" placeholder={t("phoneHint")} /></label>
                    <label>{t("readerBirth")}<input name="birthDate" type="date" required min="1900-01-01" max={todayIsrael()} /></label>
                  </>
                ) : (
                  <>
                    <label>{t("name")}<input name="name" required maxLength={80} autoFocus /></label>
                    <label>{t("phone")}<input name="phone" type="tel" required maxLength={20} dir="ltr" placeholder={t("phoneHint")} /></label>
                    {b.birthdays !== 0 && <BirthdayFields t={t} hint={false} />}
                  </>
                )}
                <p className="form-hint">{t("privacy")} {t("phoneNotVerified")}</p>
                <div className="form-actions">
                  <button className="btn primary" disabled={busy}>{t("save")}</button>
                  <button type="button" className="btn soft" onClick={() => setModal(null)}>{t("cancel")}</button>
                </div>
              </form>
            )}

            {modal.type === "staffLink" && (
              <form onSubmit={async (e) => {
                e.preventDefault();
                const form = new FormData(e.currentTarget);
                const count = Number(form.get("count")) || 1;
                const r = await call({ action: "staff_link", label: form.get("label") || "", branch: form.get("branch") || undefined, count });
                if (r) { setModal({ type: "link", url: r.inviteUrl, title: t("staffLinkTitle"), note: count > 1 ? t("staffTeamLinkNote", { n: count }) : t("staffLinkNote") }); load(); }
              }}>
                <span className="modal-icon"><UserPlus /></span>
                <h2>{t("staffLinkTitle")}</h2>
                <p className="form-hint">{t("staffLinkIntro")}</p>
                <label>{t("staffLinkCount")}
                  <select name="count" defaultValue="1">
                    {STAFF_LINK_SIZES.map((n) => <option key={n} value={n}>{n === 1 ? t("staffLinkOne") : t("staffLinkMany", { n })}</option>)}
                  </select>
                </label>
                <label>{t("staffLinkName")}<input name="label" maxLength={60} autoFocus /></label>
                {(data.branches?.length ?? 0) > 1 && (
                  <label>{t("staffBranch")}
                    <select name="branch" required defaultValue="">
                      <option value="" disabled>{t("chooseBranch")}</option>
                      {data.branches!.map((br) => <option key={br.id} value={br.id}>{br.name}{br.address ? ` · ${br.address}` : ""}</option>)}
                    </select>
                  </label>
                )}
                <div className="form-actions">
                  <button className="btn primary" disabled={busy}><Share2 size={16} />{t("staffLinkCreate")}</button>
                  <button type="button" className="btn soft" onClick={() => setModal(null)}>{t("cancel")}</button>
                </div>
              </form>
            )}

            {modal.type === "link" && (
              <div>
                <span className="modal-icon"><Share2 /></span>
                <h2>{modal.title}</h2>
                <p>{modal.note ?? (modal.url.includes("/invite/") ? t("inviteCreated") : t("customerCreated"))}</p>
                <LinkBox url={modal.url} t={t} notify={notify} />
                {!modal.url.includes("/invite/") && <p className="form-hint">{t("cardLinkHint")}</p>}
                {modal.book && (
                  <button type="button" className="btn primary sx-wide" onClick={() => { setStationPick(modal.book!); setModal(null); setView("station"); }}>
                    <CalendarDays size={18} />{t("calBookNow")}
                  </button>
                )}
              </div>
            )}

            {modal.type === "correct" && (
              <form onSubmit={async (e) => {
                e.preventDefault();
                const form = new FormData(e.currentTarget);
                const delta = Number(form.get("count")) - modal.customer.stamps;
                if (!delta) { setModal(null); return; }
                const r = await call({ action: "adjust", customer: modal.customer.id, delta, from: modal.customer.stamps, note: form.get("note"), branch: form.get("branch") || undefined, requestId: crypto.randomUUID() });
                if (r) { notify(t("saved")); load(); setModal(null); }
              }}>
                <span className="modal-icon"><Activity /></span>
                <h2>{t("correctTitle")}</h2>
                <p><strong>{modal.customer.name}</strong> · <Num>{modal.customer.stamps}/{modal.customer.target}</Num></p>
                <label>{t("correctCount")}<input name="count" type="number" min={0} max={modal.customer.target} required defaultValue={modal.customer.stamps} dir="ltr" /></label>
                <label>{t("reason")}<input name="note" required maxLength={200} /></label>
                {!!data.branches?.length && (
                  <label>{t("branch")}
                    <select name="branch" required defaultValue="">
                      <option value="" disabled>{t("chooseBranch")}</option>
                      {data.branches.map((br) => <option key={br.id} value={br.id}>{br.name}</option>)}
                    </select>
                  </label>
                )}
                <p className="form-hint">{t("correctHint")}</p>
                <div className="form-actions">
                  <button className="btn primary" disabled={busy}>{t("save")}</button>
                  <button type="button" className="btn soft" onClick={() => setModal(null)}>{t("cancel")}</button>
                </div>
              </form>
            )}

            {modal.type === "phone" && (
              <form onSubmit={async (e) => {
                e.preventDefault();
                const form = new FormData(e.currentTarget);
                const r = await call({ action: "update_customer_phone", customer: modal.customer.id, phone: form.get("customerPhone") });
                if (r) { notify(t("customerPhoneSaved", { phone: `\u2066${r.phone}\u2069` })); load(); setModal(null); }
              }}>
                <span className="modal-icon"><Phone /></span>
                <h2>{t("editPhone")}</h2>
                <p><strong>{modal.customer.name}</strong> · <span dir="ltr">{modal.customer.phone}</span></p>
                <label>{t("newPhone")}<input id="customerPhone" name="customerPhone" type="tel" required maxLength={20} autoComplete="off" dir="ltr" autoFocus /></label>
                <div className="form-actions">
                  <button className="btn primary" disabled={busy}>{busy ? t("sending") : t("save")}</button>
                  <button type="button" className="btn soft" onClick={() => setModal(null)}>{t("cancel")}</button>
                </div>
              </form>
            )}

            {modal.type === "greet" && (
              <div>
                <span className="modal-icon"><Cake /></span>
                <h2>{t("bdayManualTitle")}</h2>
                <p><strong>{modal.customer.name}</strong>{modal.customer.birthday ? <> · <Num>{formatBirthday(modal.customer.birthday)}</Num></> : null}</p>
                <p className="form-hint">{t("bdayManualHint")}</p>
                <div className="form-actions">
                  <button className="btn primary" disabled={busy} onClick={async () => {
                    const r = await call({ action: "birthday_greet", customer: modal.customer.id, any: true });
                    if (!r) return;
                    notify(r.noWallet ? t("bdayNoWallet", { name: modal.customer.name }) : r.already ? t("bdayAlready") : t("bdaySentTo", { name: modal.customer.name }));
                    load(); setModal(null);
                  }}><Cake size={15} />{busy ? t("sending") : t("bdaySend")}</button>
                  <button type="button" className="btn soft" onClick={() => setModal(null)}>{t("cancel")}</button>
                </div>
              </div>
            )}

            {modal.type === "remove" && (
              <div>
                <span className="modal-icon danger"><Trash2 /></span>
                <h2>{t("removeTitle")}</h2>
                <p><strong>{modal.customer.name}</strong> · <span dir="ltr">{modal.customer.phone}</span> · <Num>{modal.customer.stamps}/{modal.customer.target}</Num></p>
                <p className="form-hint">{t("removeHint")}</p>
                <div className="form-actions">
                  <button className="btn danger" disabled={busy} onClick={async () => {
                    const r = await call({ action: "archive_customer", customer: modal.customer.id });
                    if (r) { notify(t("archivedOk")); load(); setModal(null); setRemoved(null); setShowRemoved(false); }
                  }}><Trash2 size={15} />{t("archiveCustomer")}</button>
                  <button type="button" className="btn soft" onClick={() => setModal(null)}>{t("cancel")}</button>
                </div>
                <button type="button" className="text-btn danger-text" disabled={busy} onClick={async () => {
                  if (!window.confirm(t("eraseConfirm", { name: modal.customer.name }))) return;
                  const r = await call({ action: "archive_customer", customer: modal.customer.id, erase: true });
                  if (r) { notify(t("erasedOk")); load(); setModal(null); setRemoved(null); setShowRemoved(false); }
                }}>{t("eraseCustomer")}</button>
              </div>
            )}

            {modal.type === "business" && (
              <div>
                <span className="modal-icon"><Store /></span>
                <h2>{t("newBusiness")}</h2>
                <BusinessForm t={t} busy={busy} submitLabel={t("createBusiness")} onSubmit={async (values) => {
                  setBusy(true);
                  const r = await post("/api/loyalty", { action: "create_business", ...values });
                  setBusy(false);
                  if (r.ok) { setModal(null); setBusinessId(r.data.id); setView("overview"); } else notify(errorText(lang, r.code), true);
                }} />
              </div>
            )}
          </section>
        </div>
      )}
      {toast && <div className={"toast" + (toast.bad ? " bad" : "")} role="status">{toast.text}</div>}
    </div>
  );
}

// ---------- Pieces ----------

function Stat({ icon: Icon, color, label, value, note }: { icon: LucideIcon; color: string; label: string; value: number; note: string }) {
  return (
    <article className="stat">
      <div><span className={"stat-icon " + color}><Icon size={18} /></span><span className="stat-label">{label}</span></div>
      <strong><Num>{value}</Num></strong>
      <small>{note}</small>
    </article>
  );
}

/**
 * Consecutive actions of the same kind on the same customer (within 15 minutes) become one line,
 * so three quick stamps read "+3" instead of three identical rows.
 */
function groupEvents(events: EventRow[]): EventRow[] {
  const out: EventRow[] = [];
  for (const e of events) {
    const last = out[out.length - 1];
    const close = last && Math.abs(Date.parse(last.firstCreated ?? last.created) - Date.parse(e.created)) < 15 * 60_000;
    if (last && close && last.kind === e.kind && last.customer === e.customer && e.kind === "stamp" && !e.note && !last.note && last.branch_name === e.branch_name) {
      last.delta += e.delta;
      last.rewards_earned = (last.rewards_earned ?? 0) + (e.rewards_earned ?? 0);
      last.firstCreated = e.created;
      continue;
    }
    out.push({ ...e, firstCreated: e.created });
  }
  return out;
}

/** Today in Israel, "YYYY-MM-DD" (read in handlers and render of forms that open on demand). */
function todayIsrael(): string {
  return israelDay(new Date());
}

function EventList({ events, t, lang, currency = "ILS" }: { events: EventRow[]; t: T; lang: string; currency?: string }) {
  const fmt = (minor: number) => formatMoney(Math.abs(minor), currency === "USD" ? "USD" : "ILS", lang);
  // Balance card entries: the purchase and what it added, the amount used, or a correction.
  const money = (e: { kind: string; amount?: number | null; delta: number }) =>
    e.kind === "earn" ? t("evEarn", { amount: fmt(e.amount ?? 0), earned: fmt(e.delta) })
    : e.kind === "spend" ? t("evSpend", { amount: fmt(e.amount ?? -e.delta) })
    : e.kind === "gift" ? t("evGift", { amount: "+" + fmt(e.delta) })
    : t("evBalanceFix", { delta: (e.delta < 0 ? "−" : "+") + fmt(e.delta) });
  if (!events.length) return <div className="activity-empty"><Activity /><p>{t("empty")}</p></div>;
  const locale = lang === "he" ? "he-IL" : lang === "ar" ? "ar" : "en-GB";
  return (
    <div>
      {groupEvents(events).slice(0, 8).map((e, i) => (
        <div className="activity-row" key={e.id ?? i}>
          <span className={"activity-icon" + (e.kind === "redeem" || e.kind === "spend" ? " reward-icon" : "")}>{e.kind === "redeem" || e.kind === "spend" || e.kind === "gift" ? <Gift size={16} /> : e.kind === "adjust" || e.kind === "balance_adjust" ? <Activity size={16} /> : e.kind === "appt" || e.kind === "appt_cancel" ? <CalendarDays size={16} /> : e.kind === "visit" ? <Check size={16} /> : <Plus size={16} />}</span>
          <div>
            <strong>{e.customer}</strong>
            <small>
              {e.kind === "earn" || e.kind === "spend" || e.kind === "balance_adjust" || (e.kind === "gift" && e.amount) ? <Num>{money(e)}</Num>
                // The appointments card: what happened, and for a new appointment its day and time.
                : e.kind === "appt" || e.kind === "appt_cancel" || e.kind === "visit" || e.kind === "loan" || e.kind === "return" || e.kind === "renew" || ((e.delta ?? 0) === 0 && e.kind !== "stamp" && e.kind !== "redeem") ? <>{t("ev_" + e.kind)}{e.kind === "appt" && e.note ? <> · <bdi>{formatAppt(e.note, lang)}</bdi></> : null}</>
                : <>{t("ev_" + e.kind)} <Num>{e.delta > 0 ? "+" + e.delta : e.delta}</Num></>}
              {e.actor_name ? " · " + t("by", { name: e.actor_name }) : ""}
              {e.branch_name ? " · " + e.branch_name : ""}
              {e.rewards_earned ? " · 🎁 " + t("rewardEarnedEv") + (e.rewards_earned > 1 ? " ×" + e.rewards_earned : "") : ""}
              {e.note && e.kind !== "appt" && e.kind !== "gift" ? " · " + e.note : ""}
            </small>
          </div>
          <time dateTime={e.created}>{new Date(e.created).toLocaleString(locale, { dateStyle: "short", timeStyle: "short" })}</time>
        </div>
      ))}
    </div>
  );
}

function LinkBox({ url, t, notify }: { url: string; t: T; notify: (s: string, bad?: boolean) => void }) {
  return (
    <div className="link-box">
      <input readOnly value={url} dir="ltr" onFocus={(e) => e.currentTarget.select()} aria-label="Link" />
      <div className="row-actions">
        <button type="button" className="btn soft small" onClick={async () => notify((await copyText(url)) ? t("copied") : t("err_generic"))}><Copy size={14} />{t("copy")}</button>
        <a className="btn soft small" href={whatsappLink(url)} target="_blank" rel="noreferrer" title={t("whatsapp")}><Share2 size={14} />{t("whatsapp")}</a>
      </div>
    </div>
  );
}

const SOCIAL_PLACEHOLDER: Record<string, string> = {
  instagram: "@your.business", tiktok: "@your.business", facebook: "facebook.com/yourbusiness",
  whatsapp: "050-123-4567", website: "yourbusiness.co.il", waze: "https://waze.com/ul/...",
};

function BusinessForm({ t, busy, initial, submitLabel, onSubmit, onInvalid }: {
  t: T; busy: boolean; initial?: Business; submitLabel: string;
  onSubmit: (v: { name: string; reward: string; target: number; color: string; staffAdjust?: boolean; birthdays?: boolean; rewardMode?: string; rewardExpiryDays?: number; social?: Social; program?: string; cashbackBp?: number; cashbackMin?: number; avgCap?: number }) => void;
  onInvalid?: (message: string) => void;
}) {
  // The kind of card picked in the form (stamps, balance or average can be switched here; the others are fixed):
  // only the fields that kind uses are shown. Hidden fields keep their saved values.
  const [prog, setProg] = useState<string>(initial?.program ?? "stamps");
  const fields = programFields(initial ? prog : "stamps", initial?.appt_extra);
  return (
    <form className="stack-form" onChange={(e) => {
      const el = e.target as unknown as HTMLInputElement;
      if (el.name === "program") setProg(el.value);
    }} onSubmit={(e) => {
      e.preventDefault();
      const form = e.currentTarget;
      const f = new FormData(form);
      let social: Social | undefined;
      if (initial) {
        // Same check as the server, so the owner sees which field to fix before saving.
        const checked = normalizeSocial({ ...Object.fromEntries(SOCIAL_KEYS.map((k) => [k, String(f.get("social_" + k) ?? "")])), linkLabel: String(f.get("social_linkLabel") ?? "") });
        if (!checked.ok) {
          (form.elements.namedItem("social_" + checked.field) as HTMLInputElement | null)?.focus();
          onInvalid?.(t("socialBadField", { field: checked.field === "link" ? t("socialLinkShort") : checked.field === "website" ? t("socialWebsite") : SOCIAL_LABEL[checked.field] }));
          return;
        }
        social = checked.value;
      }
      onSubmit({
        name: String(f.get("name")), reward: String(f.get("reward") ?? initial?.reward ?? ""), target: Number(f.get("target") ?? initial?.target), color: String(f.get("color")),
        ...(initial ? {
          staffAdjust: f.get("staffAdjust") === "on", birthdays: f.get("birthdays") === "on", social,
          // Fields the card doesn't use aren't in the form: their saved values are sent back unchanged.
          rewardMode: String(f.get("rewardMode") ?? initial.reward_mode ?? "bank"), rewardExpiryDays: Number(f.get("rewardExpiryDays") ?? initial.reward_expiry_days ?? 0),
          // Only stamps, balance and average can be switched here; any other card keeps its kind.
          program: fields.chooser ? String(f.get("program") || "stamps") : initial.program,
          cashbackBp: f.has("cashbackPct") ? Math.round(Number(f.get("cashbackPct")) * 100) : initial.cashback_bp,
          cashbackMin: f.has("cashbackMin") ? Math.round(Number(f.get("cashbackMin") || 0) * 100) : initial.cashback_min,
          avgCap: f.has("avgCap") ? Math.round(Number(f.get("avgCap") || 0) * 100) : initial.avg_cap,
        } : {}),
      });
    }}>
      <label>{t("businessName")}<input name="name" required maxLength={80} defaultValue={initial?.name} /></label>
      {fields.reward && <label>{t("rewardText")}<input name="reward" required maxLength={160} defaultValue={initial?.reward ?? ""} /></label>}
      <div className="form-row">
        {fields.target && <label>{t("target")}<input name="target" type="number" min={2} max={prog === "average" ? 50 : 30} required defaultValue={initial?.target ?? 9} /></label>}
        <label>{t("color")}<input name="color" type="color" defaultValue={initial?.color ?? "#7558E8"} /></label>
      </div>
      {initial && (
        <>
          {fields.chooser && (
            <fieldset className="mode-set">
              <legend>{t("programLabel")}</legend>
              <label className="check"><input type="radio" name="program" value="stamps" defaultChecked={prog === "stamps"} /><span>{t("programStamps")}</span></label>
              <label className="check"><input type="radio" name="program" value="cashback" defaultChecked={prog === "cashback"} /><span>{t("programCashback")}</span></label>
              <label className="check"><input type="radio" name="program" value="average" defaultChecked={prog === "average"} /><span>{t("programAverage")}</span></label>
              {prog === "cashback" && (
                <div className="form-row">
                  <label>{t("cashbackPct")}<input name="cashbackPct" type="number" inputMode="decimal" min={0.1} max={50} step={0.1} required dir="ltr" defaultValue={(initial.cashback_bp ?? 200) / 100} /></label>
                  <label>{t("cashbackMin")}<input name="cashbackMin" type="number" inputMode="decimal" min={0} step={0.01} dir="ltr" defaultValue={(initial.cashback_min ?? 0) / 100} /></label>
                </div>
              )}
              {prog === "average" && <label>{t("avgCap")}<input name="avgCap" type="number" inputMode="decimal" min={0} step={0.01} dir="ltr" defaultValue={(initial.avg_cap ?? 0) / 100} /></label>}
              <small className="form-hint">{t(prog === "cashback" ? "programHintCb" : prog === "average" ? "programHintAvg" : "programHintStamps")}</small>
            </fieldset>
          )}
          {fields.rewardMode && (
            <fieldset className="mode-set">
              <legend>{t("rewardModeLabel")}</legend>
              <label className="check"><input type="radio" name="rewardMode" value="bank" defaultChecked={initial.reward_mode !== "block"} /><span>{t("modeBank")}</span></label>
              <label className="check"><input type="radio" name="rewardMode" value="block" defaultChecked={initial.reward_mode === "block"} /><span>{t("modeBlock")}</span></label>
              <small className="form-hint">{t("modeSwitchNote")}</small>
            </fieldset>
          )}
          {fields.expiry && (
            <label>{t("expiryLabel")}
              <select name="rewardExpiryDays" defaultValue={String(initial.reward_expiry_days ?? 0)}>
                <option value="0">{t("expiryNone")}</option>
                {[30, 60, 90, 180, 365].map((d) => <option key={d} value={d}>{t("expiryDays", { n: d })}</option>)}
              </select>
              <small className="form-hint">{t("expiryNote")}</small>
            </label>
          )}
          <label className="check"><input type="checkbox" name="staffAdjust" defaultChecked={!!initial.staff_adjust} /><span>{t(prog === "cashback" ? "staffAdjustSettingCb" : "staffAdjustSetting")}</span></label>
          <label className="check"><input type="checkbox" name="birthdays" defaultChecked={initial.birthdays !== 0} /><span>{t("birthdaysSetting")}</span></label>
          <small className="form-hint">{t("birthdaysSettingHint")}</small>
          <fieldset className="mode-set social-set">
            <legend>{t("socialTitle")}</legend>
            <small className="form-hint">{t("socialHint")}</small>
            {/* The business's own page (a landing page, a menu, online orders): a button on the card and a link in the wallet pass. */}
            <div className="social-link-own">
              <strong className="social-field-name"><SocialIcon name="link" size={16} />{t("socialLink")}</strong>
              <small className="form-hint">{t("socialLinkHint")}</small>
              <label className="social-field">
                <span className="social-field-name">{t("socialLinkUrl")}</span>
                <input name="social_link" dir="ltr" maxLength={300} autoComplete="off" spellCheck={false} inputMode="url" placeholder="https://..."
                  defaultValue={initial.social?.link ?? ""} />
              </label>
              <label className="social-field">
                <span className="social-field-name">{t("socialLinkLabel")}</span>
                <input name="social_linkLabel" maxLength={LINK_LABEL_MAX} autoComplete="off" placeholder={t("socialLinkLabelPh")}
                  defaultValue={initial.social?.linkLabel ?? ""} />
              </label>
            </div>
            {/* The rest is optional: icons on the web card only. Folded unless one is filled in. */}
            <details className="social-more" open={SOCIAL_KEYS.some((k) => k !== "link" && initial.social?.[k])}>
              <summary>{t("socialMore")}</summary>
              {SOCIAL_KEYS.filter((k) => k !== "link").map((k) => (
                <label key={k} className="social-field">
                  <span className="social-field-name"><SocialIcon name={k} size={16} />{k === "website" ? t("socialWebsite") : SOCIAL_LABEL[k]}</span>
                  <input name={"social_" + k} dir="ltr" maxLength={300} autoComplete="off" spellCheck={false}
                    inputMode={k === "whatsapp" ? "tel" : "url"} placeholder={SOCIAL_PLACEHOLDER[k]}
                    defaultValue={initial.social?.[k] ? socialDisplay(k, initial.social[k]!) : ""} />
                </label>
              ))}
            </details>
          </fieldset>
        </>
      )}
      <button className="btn primary" disabled={busy}>{submitLabel}</button>
    </form>
  );
}

// ---------- Staff station: scan or search, then confirm. The server is the source of truth. ----------

function Station({ business, branches, myBranch, canFix, owner, t, lang, initial, onDone, notify, onRegister, onStaffLink, myRecent }: {
  business: Business; design?: Design; branches: { id: string; name: string }[]; myBranch: string | null; canFix: boolean; owner: boolean; t: T; lang: SiteLang; initial: CardState | null; onDone: () => void;
  notify: (s: string, bad?: boolean) => void; onRegister: () => void; onStaffLink?: () => void; myRecent?: EventRow[];
}) {
  const [selected, setSelected] = useState<CardState | null>(initial);
  const [petsOpen, setPetsOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<CardState[]>([]);
  // Results belong to a search of 2 characters or more; a shorter query shows none.
  const shown = query.trim().length < 2 ? [] : results;
  const [scanning, setScanning] = useState(false);
  const [busy, setBusy] = useState(false);
  const [qty, setQty] = useState(1);
  const [fixing, setFixing] = useState<{ value: number; note: string } | null>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  // The branch this device works at (remembered per business on this device).
  const [branch, setBranch] = useState<string>("");
  useEffect(() => {
    let saved = "";
    try { saved = localStorage.getItem("perkly-branch:" + business.id) || ""; } catch {}
    // eslint-disable-next-line react-hooks/set-state-in-effect -- read once from the browser after hydration (the server can't see it)
    setBranch(branches.some((x) => x.id === saved) ? saved : "");
  }, [business.id, branches]);
  function pickBranch(id: string) {
    setBranch(id);
    try { localStorage.setItem("perkly-branch:" + business.id, id); } catch {}
  }
  // Kept after a network failure so a retry reuses the same request id and can never count twice.
  const [pending, setPending] = useState<{ kind: string; customer: string; requestId: string } | null>(null);
  const [redeemAsk, setRedeemAsk] = useState(false);
  const [archiveAsk, setArchiveAsk] = useState(false);
  // The station works in steps, like a till: find the customer → their card → add stamps → done.
  // "done" says what happened, then returns to the start by itself for the next customer.
  const [step, setStep] = useState<"customer" | "stamp" | "done">("customer");
  const [result, setResult] = useState<{ text: string; reward: boolean } | null>(null);
  const [countdown, setCountdown] = useState(0);
  const DONE_SECONDS = 4;
  // The balance card (cashback): the purchase amount, the amount to use, and the balance correction.
  const cashback = business.program === "cashback";
  const currency = business.currency === "USD" ? "USD" : "ILS";
  const bp = business.cashback_bp ?? 200;
  const minUse = business.cashback_min ?? 0;
  const fmt = (minor: number) => formatMoney(minor, currency, lang);
  /** The owner's gift on a balance or points card. */
  const giftPanel = (points: boolean) => owner && selected ? (
    <GiftPanel key={selected.id} business={business} customer={selected} points={points} currency={currency} t={t} lang={lang}
      branch={myBranch ? undefined : branch || undefined} notify={notify}
      onCard={(card, message) => { setSelected((cur) => (cur ? { ...cur, ...card } : cur)); if (message) notify(message); onDone(); }} />
  ) : null;
  const [buyText, setBuyText] = useState("");
  const [useText, setUseText] = useState("");
  const [useAsk, setUseAsk] = useState(false);
  const [balanceFix, setBalanceFix] = useState<{ value: string; note: string } | null>(null);
  // The "average" card: buy N, the next one free at the average of those purchases.
  const average = business.program === "average";
  // The appointments card (clinics): the next appointment instead of stamps, and the customer's arrival.
  const appts = business.program === "appointments";
  // The library card: books on loan, return dates and extensions instead of stamps.
  const library = business.program === "library";
  // The six simpler cards (pass, gift, club, service, coupon, classes): their own controls.
  const simple = isSimple(business.program);
  // What the appointments card adds (the owner's choice): a gift punch card, points per visit, or a balance.
  const apptExtra = appts ? (business.appt_extra ?? "none") : "none";
  const [apptDate, setApptDate] = useState("");
  const [apptTime, setApptTime] = useState("");
  const [apptCancelAsk, setApptCancelAsk] = useState(false);
  // The clinic's services, the one picked, and the free times on the picked day for its length.
  const services = useMemo(() => parseServices(business.services), [business.services]);
  const [apptSvc, setApptSvc] = useState<string | null>(null);
  const apptSvcObj = services.find((sv) => sv.id === apptSvc) ?? null;
  const apptMin = apptSvcObj?.min ?? business.appt_slot ?? 30;
  const [freeTimes, setFreeTimes] = useState<string[] | null>(null);
  const [freeClosed, setFreeClosed] = useState(false);
  async function loadFree(date: string, minutes: number) {
    setFreeTimes(null);
    const r = await post("/api/loyalty", { action: "appt_free", business: business.id, date, minutes, except: selected?.id });
    setFreeClosed(r.ok ? !!r.data.closed : false);
    setFreeTimes(r.ok ? (r.data.times as string[]) : []);
  }
  function pickApptDate(date: string) {
    setApptDate(date);
    setApptTime("");
    loadFree(date, apptMin);
  }
  // Connected to the cashier: cards change only through the cashier; here staff see the card (owners can still correct).
  const posOnly = !!business.pos_only;
  const mayFix = canFix && (!posOnly || owner);
  const [avgText, setAvgText] = useState("");
  // Showing a new customer: reset the quantity and clear the search.
  function choose(c: CardState) {
    setSelected(c);
    setBuyText(""); setUseText(""); setUseAsk(false); setBalanceFix(null); setAvgText("");
    setStep("customer");
    setPending(null);
    setQty(1);
    setFixing(null);
    setResult(null);
    setQuery("");
    setResults([]);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }
  /** Ready for the next customer: back to the start, the search box focused. */
  function next() {
    setSelected(null); setPending(null); setFixing(null); setResult(null); setStep("customer"); setQty(1);
    setApptDate(""); setApptTime(""); setApptCancelAsk(false); setApptSvc(null); setFreeTimes(null);
    window.scrollTo({ top: 0, behavior: "smooth" });
    setTimeout(() => searchRef.current?.focus(), 50);
  }
  // The countdown starts when the done screen is shown (in act), and ticks down to the next customer.
  const nextRef = useRef(next);
  useEffect(() => { nextRef.current = next; });
  useEffect(() => {
    if (step !== "done") return;
    const tick = setInterval(() => setCountdown((n) => Math.max(0, n - 1)), 1000);
    const back = setTimeout(() => nextRef.current(), DONE_SECONDS * 1000);
    return () => { clearInterval(tick); clearTimeout(back); };
  }, [step]);
  const video = useRef<HTMLVideoElement>(null);
  const stream = useRef<MediaStream | null>(null);

  const stop = useCallback(() => {
    stream.current?.getTracks().forEach((track) => track.stop());
    stream.current = null;
    setScanning(false);
  }, []);
  useEffect(() => stop, [stop]);

  async function lookup(body: Record<string, unknown>) {
    const r = await post("/api/loyalty", { action: "lookup", business: business.id, ...body });
    if (!r.ok) { notify(errorText(lang, r.code), true); return []; }
    return r.data.results as CardState[];
  }

  useEffect(() => {
    const q = query.trim();
    if (q.length < 2) return; // shorter queries show nothing (see `shown` below)
    const timer = setTimeout(async () => setResults(await lookup({ query: q })), 300);
    return () => clearTimeout(timer);
  }, [query]); // eslint-disable-line react-hooks/exhaustive-deps

  async function start() {
    if (!navigator.mediaDevices?.getUserMedia) { notify(t("cameraError"), true); return; }
    try {
      stream.current = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" }, audio: false });
      setScanning(true);
    } catch {
      stop();
      notify(t("cameraError"), true);
    }
  }

  useEffect(() => {
    if (!scanning) return;
    const v = video.current;
    if (v && stream.current) { v.srcObject = stream.current; v.play().catch(() => {}); }
    const canvas = document.createElement("canvas");
    const timer = setInterval(async () => {
      const el = video.current;
      if (!el || el.readyState < 2) return;
      canvas.width = el.videoWidth;
      canvas.height = el.videoHeight;
      const ctx = canvas.getContext("2d", { willReadFrequently: true });
      if (!ctx) return;
      ctx.drawImage(el, 0, 0);
      const frame = ctx.getImageData(0, 0, canvas.width, canvas.height);
      const code = jsQR(frame.data, frame.width, frame.height);
      if (code?.data) {
        stop();
        const found = await lookup({ scan: code.data });
        if (found[0]) choose(found[0]);
      }
    }, 400);
    return () => clearInterval(timer);
  }, [scanning]); // eslint-disable-line react-hooks/exhaustive-deps

  // A different customer: close the confirmations that were open for the previous one (adjusted while rendering).
  const [askedFor, setAskedFor] = useState(selected?.id);
  if (askedFor !== selected?.id) { setAskedFor(selected?.id); setRedeemAsk(false); setArchiveAsk(false); }

  async function archiveCustomer(erase = false) {
    if (!selected || busy) return;
    if (!archiveAsk) { setArchiveAsk(true); return; }
    if (erase && !window.confirm(t("eraseConfirm", { name: selected.name }))) return;
    setArchiveAsk(false);
    setBusy(true);
    const r = await post("/api/loyalty", { action: "archive_customer", business: business.id, customer: selected.id, erase });
    setBusy(false);
    if (r.ok) {
      notify(t("archivedOk"));
      next();
      onDone();
    } else {
      notify(errorText(lang, r.code), true);
    }
  }

  /** The appointments card: set or cancel the next appointment, or record that the customer came in. Same safe retry as stamps. */
  async function actAppt(kind: "appt_set" | "appt_clear" | "visit") {
    if (!selected || busy) return;
    if (branches.length > 1 && !myBranch && !branch) { notify(t("err_branch_required"), true); return; }
    if (kind === "appt_clear" && !apptCancelAsk) { setApptCancelAsk(true); return; }
    setApptCancelAsk(false);
    if (kind === "appt_set" && (!apptDate || !apptTime)) { notify(t("apptPick"), true); return; }
    const key = kind + ":" + apptDate + ":" + apptTime;
    const requestId = pending && pending.kind === key && pending.customer === selected.id ? pending.requestId : crypto.randomUUID();
    setPending({ kind: key, customer: selected.id, requestId });
    setBusy(true);
    const r = await post("/api/loyalty", { action: kind, business: business.id, customer: selected.id, requestId, date: apptDate, time: apptTime, ...(apptSvc ? { service: apptSvc } : { minutes: apptMin }), branch: myBranch ? undefined : branch || undefined });
    setBusy(false);
    if (r.ok) {
      setPending(null);
      const card = r.data.card as CardState;
      setSelected({ ...selected, ...card });
      const text = r.data.replayed ? t("replayed")
        : kind === "appt_set" ? t("apptSetDone", { when: formatAppt(card.apptAt!, lang) })
        : kind === "appt_clear" ? t("apptClearDone")
        : t("apptVisitDone");
      // A punch card or points that just reached the reward.
      const earned = (r.data.earned as number | undefined) ?? 0;
      setResult({ text: earned ? `${text} · 🎁 ${t("rewardEarnedEv")}` : text, reward: earned > 0 });
      setCountdown(DONE_SECONDS);
      setStep("done");
      onDone();
    } else if (r.network) {
      notify(t("err_network"), true);
    } else {
      setPending(null);
      notify(errorText(lang, r.code), true);
    }
  }

  async function act(kind: "stamp" | "redeem", one = false, purchase?: number) {
    if (!selected || busy) return;
    if (branches.length > 1 && !myBranch && !branch) { notify(t("err_branch_required"), true); return; }
    // Two taps instead of a browser confirm() box: some phones and home-screen apps block confirm() silently.
    if (kind === "redeem" && !redeemAsk) { setRedeemAsk(true); return; }
    setRedeemAsk(false);
    // `one`: a single stamp straight from the customer screen, whatever the quantity screen was left on.
    const amount = one ? 1 : qty;
    const key = kind + ":" + (kind === "stamp" ? amount : "") + (purchase ? ":" + purchase : "");
    const requestId = pending && pending.kind === key && pending.customer === selected.id ? pending.requestId : crypto.randomUUID();
    setPending({ kind: key, customer: selected.id, requestId });
    setBusy(true);
    const count = kind === "stamp" ? amount : undefined;
    const r = await post("/api/loyalty", { action: kind, business: business.id, customer: selected.id, requestId, count: average ? undefined : count, amount: purchase, branch: myBranch ? undefined : branch || undefined });
    setBusy(false);
    if (r.ok) {
      setPending(null);
      setSelected({ ...selected, ...r.data.card });
      setQty(1);
      const earned = r.data.earned as number | undefined;
      setAvgText("");
      const value = r.data.rewardValue as number | null | undefined;
      const message = r.data.replayed ? t("replayed")
        : average && kind === "redeem" && value != null ? t("avgRedeemed", { amount: fmt(value) })
        : average && earned && value != null ? t("avgEarned", { amount: fmt(value) })
        : average && kind === "stamp" ? t("avgRecorded", { amount: fmt(purchase ?? 0) })
        : earned ? (earned === 1 ? t("earnedSaved") : t("earnedSavedN", { n: earned }))
        : kind === "stamp" ? (count === 1 ? t("stampOk") : t("stampsOk", { n: count! })) : t("redeemOk");
      // An invited friend's first visit: the "bring a friend" bonus was added too.
      const bonus = r.data.referralBonus as number | undefined;
      setResult({ text: bonus ? `${message} · 🎁 ${t("referralBonusDone", { n: bonus })}` : message, reward: !!earned || kind === "redeem" || !!bonus });
      setCountdown(DONE_SECONDS);
      setStep("done");
      onDone();
    } else if (r.network) {
      notify(t("err_network"), true); // outcome unknown: keep the request id for a safe retry
    } else {
      setPending(null);
      if (r.data?.card) setSelected({ ...selected, ...r.data.card });
      notify(errorText(lang, r.code), true);
    }
  }

  /** Balance card: a purchase adds the percentage back; a use takes from the balance. Same safe retry as stamps. */
  async function actBalance(kind: "purchase" | "spend", amount: number) {
    if (!selected || busy) return;
    if (branches.length > 1 && !myBranch && !branch) { notify(t("err_branch_required"), true); return; }
    if (kind === "spend" && !useAsk) { setUseAsk(true); return; }
    setUseAsk(false);
    const key = kind + ":" + amount;
    const requestId = pending && pending.kind === key && pending.customer === selected.id ? pending.requestId : crypto.randomUUID();
    setPending({ kind: key, customer: selected.id, requestId });
    setBusy(true);
    const r = await post("/api/loyalty", { action: kind, business: business.id, customer: selected.id, requestId, amount, branch: myBranch ? undefined : branch || undefined });
    setBusy(false);
    if (r.ok) {
      setPending(null);
      setSelected({ ...selected, ...r.data.card });
      setBuyText(""); setUseText("");
      const text = r.data.replayed ? t("replayed")
        : kind === "purchase" ? t("cbEarned", { earned: fmt(r.data.earned), amount: fmt(amount) })
        : t("cbUsed", { amount: fmt(amount) });
      setResult({ text, reward: kind === "spend" });
      setCountdown(DONE_SECONDS);
      setStep("done");
      onDone();
    } else if (r.network) {
      notify(t("err_network"), true);
    } else {
      setPending(null);
      if (r.data?.card) setSelected({ ...selected, ...r.data.card });
      notify(errorText(lang, r.code), true);
    }
  }

  async function saveBalanceFix() {
    if (!selected || !balanceFix || busy) return;
    const target = balanceFix.value.trim() === "0" ? 0 : parseAmount(balanceFix.value);
    if (target === null) { notify(t("err_bad_amount"), true); return; }
    const delta = target - (selected.balance ?? 0);
    if (!delta) { setBalanceFix(null); return; }
    if (branches.length > 1 && !myBranch && !branch) { notify(t("err_branch_required"), true); return; }
    setBusy(true);
    const r = await post("/api/loyalty", { action: "adjust_balance", business: business.id, customer: selected.id, delta, note: balanceFix.note, requestId: crypto.randomUUID(), branch: myBranch ? undefined : branch || undefined });
    setBusy(false);
    if (r.ok) { setSelected({ ...selected, ...r.data.card }); setBalanceFix(null); notify(t("fixSaved")); onDone(); }
    else { if (r.data?.card) setSelected({ ...selected, ...r.data.card }); notify(r.network ? t("err_network") : errorText(lang, r.code), true); }
  }

  const retrying = pending && selected && pending.customer === selected.id;
  const remaining = selected ? Math.max(0, selected.target - selected.stamps) : 0;

  async function saveFix() {
    if (!selected || !fixing || busy) return;
    const delta = fixing.value - selected.stamps;
    if (!delta) { setFixing(null); return; }
    if (branches.length > 1 && !myBranch && !branch) { notify(t("err_branch_required"), true); return; }
    setBusy(true);
    const r = await post("/api/loyalty", {
      action: "adjust", business: business.id, customer: selected.id, delta, from: selected.stamps, note: fixing.note,
      requestId: crypto.randomUUID(), branch: myBranch ? undefined : branch || undefined,
    });
    setBusy(false);
    if (r.ok) { setSelected({ ...selected, ...r.data.card }); setFixing(null); setQty(1); notify(t("fixSaved")); onDone(); }
    else { if (r.data?.card) setSelected({ ...selected, ...r.data.card }); notify(r.network ? t("err_network") : errorText(lang, r.code), true); }
  }
  const fixedBranch = myBranch ? branches.find((x) => x.id === myBranch) : null;

  const hour = new Date().getHours();
  const greeting = hour >= 5 && hour < 12 ? t("sxMorning") : hour >= 12 && hour < 17 ? t("sxAfternoon") : hour >= 17 && hour < 22 ? t("sxEvening") : t("sxNight");
  const full = !!selected && selected.stamps >= selected.target; // "block" mode: redeem before stamping again
  const maxQty = business.reward_mode === "bank" ? STAMPS_AT_ONCE : Math.min(STAMPS_AT_ONCE, remaining);
  const onlyBranch = branches.length === 1 ? branches[0] : null;
  const branchControl = fixedBranch || onlyBranch ? <span className="pill branch-pill">{t("workingAt", { b: (fixedBranch ?? onlyBranch)!.name })}</span>
    : branches.length > 1 && (
      <select aria-label={t("branch")} value={branch} onChange={(e) => pickBranch(e.target.value)} className={branch ? "" : "needs-choice"}>
        <option value="">{t("chooseBranch")}</option>
        {branches.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
      </select>
    );
  const who = selected && (
    <>
      <div className="sx-who">
        <span className="st-avatar big" aria-hidden="true">{selected.name.charAt(0)}</span>
        <div className="sx-who-text">
          <strong>{selected.name}</strong>
          {selected.phone && <small dir="ltr">{selected.phone}</small>}
          {library && selected.birthDate && <small>{t("readerBornShort", { date: ilDay(`${selected.birthDate}T12:00:00Z`), age: ageOn(selected.birthDate, todayIsrael()) })}</small>}
        </div>
        {/* The vet's pet file for this client (when Perkly switched it on). */}
        {business.vet_on ? <button className={"btn small " + (petsOpen ? "primary" : "soft")} aria-expanded={petsOpen} onClick={() => setPetsOpen(!petsOpen)}><PawPrint size={16} />{t("vet_file")}</button> : null}
        <button className="icon-btn" aria-label={t("close")} title={t("close")} onClick={next}><X size={18} /></button>
      </div>
      {business.vet_on && petsOpen ? <div className="sx-box"><VetFile businessId={business.id} customer={{ id: selected.id, name: selected.name }} t={t} lang={lang} notify={notify} /></div> : null}
    </>
  );
  const redeemButton = (
    <button className="btn lime big sx-wide" disabled={busy} onClick={() => act("redeem")}>
      <Gift size={18} />{busy ? t("sending") : retrying && pending?.kind.startsWith("redeem") ? t("retry") : redeemAsk ? t("redeemAgain")
        : average && selected?.rewardValue != null ? t("avgRedeem", { amount: fmt(selected.rewardValue) }) : t("redeem")}
    </button>
  );

  return (
    <div className="sx">
      {/* 1. Find the customer */}
      {!selected && (
        <section className="sx-screen" aria-labelledby="sx-find">
          <div className="sx-top">
            <span className="sx-greeting">{greeting}</span>
            {branchControl}
          </div>
          <h1 id="sx-find" className="sx-title">{t("sxFind")}</h1>
          {scanning ? (
            <div className="video-wrap sx-video">
              <video ref={video} muted playsInline /><div className="scan-frame" />
              <p className="st-video-hint">{t("stPointCamera")}</p>
              <button className="btn soft sx-wide" onClick={stop}><X size={18} />{t("stop")}</button>
            </div>
          ) : (
            <button className="btn primary big sx-wide sx-scan" onClick={start}><ScanLine size={20} />{t("sxScan")}</button>
          )}
          <div className="sx-or" aria-hidden="true"><span>{t("sxOr")}</span></div>
          <form className="sx-search" role="search" onSubmit={async (e) => {
            e.preventDefault();
            const q = query.trim();
            if (q.length < 2) { searchRef.current?.focus(); return; }
            const found = shown.length ? shown : await lookup({ query: q });
            if (found.length === 1) choose(found[0]); else setResults(found);
          }}>
            <label className="search st-search">
              <Search size={18} />
              <input ref={searchRef} value={query} placeholder={t("sxSearchPh")} aria-label={t("sxSearchPh")} enterKeyHint="search" autoComplete="off"
                onChange={(e) => setQuery(e.target.value)} />
              {query && <button type="button" className="st-clear" aria-label={t("close")} onClick={() => { setQuery(""); searchRef.current?.focus(); }}><X size={16} /></button>}
            </label>
          </form>
          {(shown.length > 0 || query.trim().length >= 2) && (
            <div className="staff-results" role="listbox" aria-label={t("search")}>
              {shown.map((c) => {
                const ready = (c.rewards ?? 0) > 0 || c.stamps >= c.target;
                return (
                  <button key={c.id} role="option" aria-selected={false} className="customer-result" onClick={() => choose(c)}>
                    <span className="st-avatar" aria-hidden="true">{c.name.charAt(0)}</span>
                    <span className="st-result-who"><strong>{c.name}</strong><small dir="ltr">{c.phone}</small></span>
                    {appts ? (
                      <span className="st-result-count"><CalendarDays size={14} /><bdi>{c.apptAt ? formatAppt(c.apptAt, lang, false) : "—"}</bdi></span>
                    ) : cashback ? (
                      <span className="st-result-count"><Num>{fmt(c.balance ?? 0)}</Num></span>
                    ) : (
                    <span className="st-result-count">
                      {ready && <span className="pill ready-pill"><Gift size={11} /></span>}
                      <span className="st-mini-track" aria-hidden="true"><i style={{ width: Math.min(100, (c.stamps / c.target) * 100) + "%" }} /></span>
                      <Num>{c.stamps}/{c.target}</Num>
                    </span>
                    )}
                  </button>
                );
              })}
              {query.trim().length >= 2 && !shown.length && <p className="form-hint st-none">{t("noCustomer")}</p>}
            </div>
          )}
          <button className="btn primary big sx-wide sx-register" onClick={onRegister}><UserPlus size={18} />{t("sxRegister")}</button>
          {onStaffLink && <button className="btn soft sx-wide" onClick={onStaffLink}><Share2 size={16} />{t("staffLinkButton")}</button>}
          <InstallApp t={t} />
          {!!myRecent?.length && (
            <div className="sx-recent">
              <h2>{t("myRecent")}</h2>
              <EventList events={myRecent} t={t} lang={lang} currency={business.currency} />
            </div>
          )}
        </section>
      )}

      {/* 2. The customer's card */}
      {/* 2b. The balance card: record a purchase, use the balance */}
      {selected && cashback && step === "customer" && (() => {
        const balance = selected.balance ?? 0;
        const buy = parseAmount(buyText);
        const use = parseAmount(useText);
        const canUse = balance > 0 && balance >= minUse;
        return (
          <section className="sx-screen" aria-label={selected.name}>
            {who}
            <div className="sx-chips">
              <span className="sx-chip"><Num>{fmt(balance)}</Num> {t("cbBalanceLabel")}</span>
              <span className="sx-chip">{t("cbBackChip", { pct: pctLabel(bp) })}</span>
              {branchControl}
            </div>
            {posOnly && <p className="pos-note" role="note">{t("posOnlyNote")}</p>}
            {!posOnly && <>
            <form className="sx-box" onSubmit={(e) => { e.preventDefault(); if (buy) actBalance("purchase", buy); }}>
              <div className="sx-box-head">
                <span className="sx-box-icon" aria-hidden="true"><Plus size={18} /></span>
                <strong>{t("cbPurchase")}</strong>
              </div>
              <label className="cb-amount">
                <span className="sr-only">{t("cbPurchaseAmount")}</span>
                <input id="cbBuy" inputMode="decimal" autoComplete="off" dir="ltr" placeholder={t("cbAmountPh")} value={buyText}
                  aria-describedby="cbBuyHint" onChange={(e) => { setBuyText(e.target.value); setPending(null); }} />
                <span aria-hidden="true">{currency === "USD" ? "$" : "₪"}</span>
              </label>
              <small id="cbBuyHint" className="form-hint">{buy ? t("cbWillEarn", { earned: fmt(earnFor(buy, bp)) }) : t("cbPurchaseHint", { pct: pctLabel(bp) })}</small>
              <button className="btn primary big sx-wide" disabled={busy || !buy}>
                <Check size={18} />{busy ? t("sending") : retrying && pending?.kind.startsWith("purchase") ? t("retry") : t("cbRecord")}
              </button>
            </form>
            <form className="sx-box" onSubmit={(e) => { e.preventDefault(); if (use) actBalance("spend", use); }}>
              <div className="sx-box-head">
                <span className="sx-box-icon" aria-hidden="true"><Gift size={18} /></span>
                <strong>{t("cbUse")}</strong>
              </div>
              {canUse ? (
                <>
                  <div className="cb-use-row">
                    <label className="cb-amount">
                      <span className="sr-only">{t("cbUseAmount")}</span>
                      <input id="cbUse" inputMode="decimal" autoComplete="off" dir="ltr" placeholder={t("cbAmountPh")} value={useText}
                        onChange={(e) => { setUseText(e.target.value); setUseAsk(false); setPending(null); }} />
                      <span aria-hidden="true">{currency === "USD" ? "$" : "₪"}</span>
                    </label>
                    <button type="button" className="btn soft" onClick={() => { setUseText((balance / 100).toFixed(2).replace(/\.00$/, "")); setUseAsk(false); }}>{t("cbAll")}</button>
                  </div>
                  {use !== null && use > balance && <small className="form-error" role="alert">{t("err_not_enough_balance")}</small>}
                  <button className="btn lime big sx-wide" disabled={busy || !use || use > balance}>
                    <Gift size={18} />{busy ? t("sending") : useAsk ? t("cbUseAgain", { amount: fmt(use ?? 0) }) : t("cbUseConfirm")}
                  </button>
                </>
              ) : (
                <small className="form-hint">{balance <= 0 ? t("cbNoBalance") : t("cbMinHint", { min: fmt(minUse) })}</small>
              )}
            </form>
            </>}
            {!balanceFix && giftPanel(false)}
            {balanceFix ? (
              <div className="fix-panel">
                <h3>{t("cbFixTitle")}</h3>
                <label className="cb-amount">
                  <span className="sr-only">{t("cbFixValue")}</span>
                  <input id="cbFix" inputMode="decimal" autoComplete="off" dir="ltr" value={balanceFix.value} onChange={(e) => setBalanceFix({ ...balanceFix, value: e.target.value })} />
                  <span aria-hidden="true">{currency === "USD" ? "$" : "₪"}</span>
                </label>
                <label className="fix-reason">{t("reason")}
                  <input id="cbFixNote" value={balanceFix.note} maxLength={200} onChange={(e) => setBalanceFix({ ...balanceFix, note: e.target.value })} />
                </label>
                <p className="form-hint">{t("cbFixHint")}</p>
                <div className="form-actions">
                  <button className="btn primary" disabled={busy || !balanceFix.note.trim()} onClick={saveBalanceFix}>{busy ? t("sending") : t("saveFix")}</button>
                  <button className="btn soft" onClick={() => setBalanceFix(null)}>{t("cancel")}</button>
                </div>
              </div>
            ) : (mayFix || owner) && (
              <div className="row-actions center-row st-more">
                {mayFix && <button className="btn soft small" onClick={() => setBalanceFix({ value: (balance / 100).toFixed(2).replace(/\.00$/, ""), note: "" })}><Activity size={14} />{t("cbFixTitle")}</button>}
                {owner && <button className="text-btn" style={{ color: "#b4413a" }} disabled={busy} onClick={() => archiveCustomer(false)}>{archiveAsk ? t("archiveAgain") : t("archiveCustomer")}</button>}
                {owner && archiveAsk && <button className="text-btn" style={{ color: "#b4413a" }} disabled={busy} onClick={() => archiveCustomer(true)}>{t("eraseCustomer")}</button>}
              </div>
            )}
            <div className="sx-bar">
              <button className="btn soft" onClick={next}><ChevronRight size={16} className="sx-back" />{t("sxBack")}</button>
            </div>
          </section>
        );
      })()}

      {/* 2c. The appointments card: the next appointment, the arrival, and setting the next one */}
      {selected && appts && step === "customer" && (() => {
        // The appointment they came for: one within the next 12 hours (or just past).
        const arriving = !!selected.apptAt && msUntil(selected.apptAt) < 12 * 3_600_000;
        return (
          <section className="sx-screen" aria-label={selected.name}>
            {who}
            {branchControl && <div className="sx-chips">{branchControl}</div>}
            <div className="sx-box">
              <div className="sx-box-head">
                <span className="sx-box-icon appt" aria-hidden="true"><CalendarDays size={18} /></span>
                <strong>{selected.apptAt ? <>{t("apptNextShort")} <bdi>{formatAppt(selected.apptAt, lang)}</bdi></> : t("apptNone")}</strong>
              </div>
              <button className={"btn big sx-wide " + (arriving ? "primary" : "soft")} disabled={busy} onClick={() => actAppt("visit")}>
                <Check size={18} />{busy && pending?.kind.startsWith("visit") ? t("sending") : arriving ? t("apptArrived") : t("apptVisitNoAppt")}
                {apptExtra === "stamps" ? <small className="sx-plus">{t("apptPlusStamp")}</small> : apptExtra === "points" ? <small className="sx-plus">{t("apptPlusPoints", { n: business.appt_points ?? 10 })}</small> : null}
              </button>
            </div>
            {/* The add-on: progress and a reward to use, or the balance (a payment adds to it, a use takes from it). */}
            {(apptExtra === "stamps" || apptExtra === "points") && (
              <div className="sx-box appt-extra">
                <div className="sx-box-head">
                  <span className="sx-box-icon" aria-hidden="true"><Gift size={18} /></span>
                  <strong>
                    {apptExtra === "points" ? t("apptPointsOf", { s: selected.stamps, t: selected.target }) : t("apptVisitsOf", { s: selected.stamps, t: selected.target })}
                    {" · "}{business.reward}
                  </strong>
                </div>
                <div className="sx-avgbar" aria-hidden="true"><i style={{ width: `${Math.min(100, (selected.stamps / selected.target) * 100)}%` }} /></div>
                {!!selected.rewards && redeemButton}
                {apptExtra === "points" && giftPanel(true)}
              </div>
            )}
            {apptExtra === "cashback" && (() => {
              const pay = parseAmount(buyText);
              const use = parseAmount(useText);
              const balanceNow = selected.balance ?? 0;
              return (
                <div className="sx-box appt-extra">
                  <div className="sx-box-head">
                    <span className="sx-box-icon" aria-hidden="true"><Gift size={18} /></span>
                    <strong>{t("cbBalanceNow", { balance: fmt(balanceNow) })}</strong>
                  </div>
                  <form className="appt-pay" onSubmit={(e) => { e.preventDefault(); if (pay) actBalance("purchase", pay).then(() => setBuyText("")); }}>
                    <label className="cb-amount">
                      <span className="sr-only">{t("apptPayAmount")}</span>
                      <input inputMode="decimal" autoComplete="off" dir="ltr" placeholder={t("apptPayAmount")} value={buyText} onChange={(e) => { setBuyText(e.target.value); setPending(null); }} />
                      <span aria-hidden="true">{currency === "USD" ? "$" : "₪"}</span>
                    </label>
                    <button className="btn soft" disabled={busy || !pay}>{t("apptPayRecord")}{pay ? <small className="sx-plus">+{fmt(Math.round((pay * bp) / 10_000))}</small> : null}</button>
                  </form>
                  {balanceNow > 0 && balanceNow >= minUse && (
                    <form className="appt-pay" onSubmit={(e) => { e.preventDefault(); if (use) actBalance("spend", use).then(() => setUseText("")); }}>
                      <label className="cb-amount">
                        <span className="sr-only">{t("cbUseAmount")}</span>
                        <input inputMode="decimal" autoComplete="off" dir="ltr" placeholder={t("cbUseAmount")} value={useText} onChange={(e) => { setUseText(e.target.value); setUseAsk(false); setPending(null); }} />
                        <span aria-hidden="true">{currency === "USD" ? "$" : "₪"}</span>
                      </label>
                      <button className="btn lime" disabled={busy || !use || use > balanceNow}>{useAsk ? t("cbUseAgain", { amount: fmt(use ?? 0) }) : t("cbUse")}</button>
                    </form>
                  )}
                  {giftPanel(false)}
                </div>
              );
            })()}
            <h2 className="sx-label">{selected.apptAt ? t("apptChange") : t("apptSetNext")}</h2>
            <form className="appt-form" onSubmit={(e) => { e.preventDefault(); actAppt("appt_set"); }}>
              {/* 1. The service (sets the length), 2. the day, 3. a free time that fits. */}
              {services.length > 0 && (
                <div className="appt-step">
                  <span className="appt-step-label">{t("svcPick")}</span>
                  <div className="svc-chips" role="group" aria-label={t("svcPick")}>
                    {services.map((sv) => (
                      <button key={sv.id} type="button" className="svc-chip" aria-pressed={apptSvc === sv.id} onClick={() => { setApptSvc(sv.id); if (apptDate) loadFree(apptDate, sv.min); }}>
                        {sv.name}<small>{minutesLabel(sv.min, t)}</small>
                      </button>
                    ))}
                  </div>
                </div>
              )}
              <div className="appt-step">
                <span className="appt-step-label">{t("apptDate")}</span>
                <div className="appt-quick" role="group" aria-label={t("apptQuick")}>
                  {[0, 1, 7, 14, 28].map((d) => (
                    <button key={d} type="button" className="chip" aria-pressed={apptDate === dayPlus(d)} onClick={() => pickApptDate(dayPlus(d))}>
                      {t(d === 0 ? "calToday" : d === 1 ? "apptTomorrow" : d === 7 ? "apptIn1w" : d === 14 ? "apptIn2w" : "apptIn4w")}
                    </button>
                  ))}
                  <label className="chip appt-other-date">
                    <span>{apptDate && ![0, 1, 7, 14, 28].some((d) => dayPlus(d) === apptDate) ? apptPreviewDate(apptDate, lang) : t("apptOtherDate")}</span>
                    <input type="date" value={apptDate} min={dayPlus(0)} aria-label={t("apptOtherDate")} onChange={(e) => e.target.value && pickApptDate(e.target.value)} />
                  </label>
                </div>
              </div>
              {apptDate && (
                <div className="appt-step">
                  <span className="appt-step-label">{t("apptTime")}{apptMin ? <small> · {minutesLabel(apptMin, t)}</small> : null}</span>
                  {freeTimes === null ? <p className="form-hint">{t("sending")}</p>
                    : freeClosed ? <p className="form-hint">{t("calClosed")}</p>
                    : freeTimes.length === 0 ? <p className="form-hint">{t("apptNoFree")}</p>
                    : (
                      <div className="time-chips" role="group" aria-label={t("apptTime")}>
                        {freeTimes.map((hm) => (
                          <button key={hm} type="button" className="time-chip" aria-pressed={apptTime === hm} onClick={() => setApptTime(hm)}><bdi>{hm}</bdi></button>
                        ))}
                      </div>
                    )}
                  <label className="appt-other-time">{t("apptOtherTime")}<input type="time" step={300} value={apptTime} onChange={(e) => setApptTime(e.target.value)} /></label>
                </div>
              )}
              {apptDate && apptTime && <p className="appt-summary" aria-live="polite">{apptSvcObj ? <b>{apptSvcObj.name} · </b> : null}{t("apptRemindersFor", { when: apptPreview(apptDate, apptTime, lang) })}</p>}
              <button className="btn primary big sx-wide" disabled={busy || !apptDate || !apptTime}>
                <CalendarDays size={18} />{busy && pending?.kind.startsWith("appt_set") ? t("sending") : selected.apptAt ? t("apptSaveChange") : t("apptSave")}
              </button>
            </form>
            {selected.apptAt && (
              apptCancelAsk ? (
                <div className="sp-confirm" role="group" aria-label={t("apptCancel")}>
                  <p>{t("apptCancelAsk")}</p>
                  <div className="form-actions">
                    <button type="button" className="btn primary small" disabled={busy} onClick={() => actAppt("appt_clear")}>{t("apptCancelYes")}</button>
                    <button type="button" className="btn soft small" onClick={() => setApptCancelAsk(false)}>{t("cancel")}</button>
                  </div>
                </div>
              ) : (
                <button type="button" className="text-btn appt-cancel" onClick={() => actAppt("appt_clear")}>{t("apptCancel")}</button>
              )
            )}
            <div className="sx-bar">
              <button className="btn soft" onClick={next}><ChevronRight size={16} className="sx-back" />{t("sxBack")}</button>
            </div>
          </section>
        );
      })()}

      {/* 2d. The library card: the reader's books (return, extend) and lending a new one */}
      {selected && library && step === "customer" && (
        <section className="sx-screen" aria-label={selected.name}>
          {who}
          {branchControl && <div className="sx-chips">{branchControl}</div>}
          <LibraryStation business={business} customer={selected} t={t} lang={lang} branch={myBranch ? undefined : branch || undefined} notify={notify} owner={owner}
            openReader={async (id) => { const r = await post("/api/loyalty", { action: "reader_card", business: business.id, customer: id }); if (r.ok) setSelected(r.data.card as CardState); }}
            onCard={(card, message) => { setSelected({ ...selected, ...card }); if (message) notify(message); onDone(); }} />
          <div className="sx-bar">
            <button className="btn soft" onClick={next}><ChevronRight size={16} className="sx-back" />{t("sxBack")}</button>
          </div>
        </section>
      )}

      {/* 2e. The six simpler cards: pass, gift, club, service, coupon, classes */}
      {selected && simple && step === "customer" && (
        <section className="sx-screen" aria-label={selected.name}>
          {who}
          {branchControl && <div className="sx-chips">{branchControl}</div>}
          <SimpleStation key={selected.id} business={business} customer={selected} t={t} lang={lang} branch={myBranch ? undefined : branch || undefined} notify={notify}
            onCard={(card, message) => { setSelected({ ...selected, ...card }); if (message) notify(message); onDone(); }} />
          {business.program === "gift" && <div className="center-row">{giftPanel(false)}</div>}
          <div className="sx-bar">
            <button className="btn soft" onClick={next}><ChevronRight size={16} className="sx-back" />{t("sxBack")}</button>
          </div>
        </section>
      )}

      {selected && !cashback && !appts && !library && !simple && step === "customer" && (
        <section className="sx-screen" aria-label={selected.name}>
          {who}
          <div className="sx-chips">
            <span className="sx-chip"><Num>{selected.stamps}/{selected.target}</Num> {average ? t("avgPurchasesLabel") : t("sxStampsLabel")}</span>
            {!!selected.rewards && <span className="sx-chip ready"><Gift size={12} />{selected.rewards === 1 ? t("sxRewardsChip1") : t("sxRewardsChip", { n: selected.rewards })}</span>}
            {branchControl}
          </div>
          <div className="sx-box">
            <div className="sx-box-head">
              <span className="sx-box-icon" aria-hidden="true"><Gift size={18} /></span>
              <strong>{selected.rewards ? (selected.rewards === 1 ? t("sxRewardReady1") : t("sxRewardReadyN", { n: selected.rewards })) : full ? t("sxRewardReady1") : average ? t("avgMore", { k: remaining }) : t("sxMoreTo", { k: remaining, reward: business.reward })}</strong>
            </div>
            {!!selected.rewards && selected.nextExpiry && <small className="form-hint">{t("expiresOnShort", { d: new Date(selected.nextExpiry).toLocaleDateString(lang === "he" ? "he-IL" : lang === "ar" ? "ar" : "en-GB", { timeZone: "Asia/Jerusalem" }) })}</small>}
            {posOnly && <p className="pos-note" role="note">{t("posOnlyNote")}</p>}
            {!posOnly && (!!selected.rewards || full) && redeemButton}
            {!posOnly && !full && !average && (
              <button className={"btn big sx-wide " + (selected.rewards ? "soft" : "primary")} disabled={busy} onClick={() => act("stamp", true)}>
                <Plus size={18} />{busy ? t("sending") : retrying && pending?.kind.startsWith("stamp") ? t("retry") : t("sxOneStamp")}
              </button>
            )}
            {!posOnly && average && (() => {
              const amount = parseAmount(avgText);
              const total = (selected.roundTotal ?? 0) + (amount ?? 0);
              const n = selected.stamps + (amount ? 1 : 0);
              const willFill = !!amount && n >= selected.target;
              return (
                <form className="avg-form" onSubmit={(e) => { e.preventDefault(); if (amount) act("stamp", true, amount); }}>
                  <label className="cb-amount">
                    <span className="sr-only">{t("cbPurchaseAmount")}</span>
                    <input id="avgBuy" inputMode="decimal" autoComplete="off" dir="ltr" placeholder={t("cbAmountPh")} value={avgText}
                      onChange={(e) => { setAvgText(e.target.value); setPending(null); }} />
                    <span aria-hidden="true">{currency === "USD" ? "$" : "₪"}</span>
                  </label>
                  <small className="form-hint">
                    {willFill ? t("avgWillFill", { amount: fmt(averageReward(total, selected.target, business.avg_cap ?? 0)) })
                      : selected.stamps > 0 ? t("avgSoFar", { amount: fmt(averageReward(selected.roundTotal ?? 0, selected.stamps, business.avg_cap ?? 0)) })
                      : t("avgHint", { n: selected.target })}
                  </small>
                  <button className={"btn big sx-wide " + (selected.rewards ? "soft" : "primary")} disabled={busy || !amount}>
                    <Plus size={18} />{busy ? t("sending") : retrying && pending?.kind.startsWith("stamp") ? t("retry") : t("cbRecord")}
                  </button>
                </form>
              );
            })()}
            {full && <small className="form-hint">{t("sxFullFirst")}</small>}
          </div>
          <h2 className="sx-label">{t("sxPunchCards")}</h2>
          <div className="sx-punch">
            <div className="sx-punch-row">
              <strong>{business.reward}</strong>
              <span>{t("sxOf", { s: selected.stamps, t: selected.target })}</span>
            </div>
            <small>{full ? t("sxUnlocked") : average ? t("avgMore", { k: remaining }) : t("sxMore", { k: remaining })}</small>
            {average ? (
              // The average card: one bar (a round can be up to 50 purchases).
              <div className="sx-avgbar" aria-hidden="true"><i style={{ width: `${(Math.min(selected.stamps, selected.target) / selected.target) * 100}%` }} /></div>
            ) : (
              <div className="sx-segments" aria-hidden="true">
                {Array.from({ length: selected.target }, (_, i) => <i key={i} className={i < selected.stamps ? "on" : ""} />)}
              </div>
            )}
          </div>
          {fixing ? (
            <div className="fix-panel">
              <h3>{t("fixTitle")}</h3>
              <span className="qty-label">{t("correctCount")}</span>
              <Stepper value={fixing.value} min={Math.max(0, canFixMin(selected.stamps))} max={Math.min(business.reward_mode === "bank" ? selected.target - 1 : selected.target, canFixMax(selected.stamps, selected.target))}
                onChange={(v) => setFixing({ ...fixing, value: v })} label={t("correctCount")} />
              <label className="fix-reason">{t("reason")}
                <input value={fixing.note} maxLength={200} onChange={(e) => setFixing({ ...fixing, note: e.target.value })} />
              </label>
              <p className="form-hint">{t("fixHint")}</p>
              <div className="form-actions">
                <button className="btn primary" disabled={busy || !fixing.note.trim() || fixing.value === selected.stamps} onClick={saveFix}>{busy ? t("sending") : t("saveFix")}</button>
                <button className="btn soft" onClick={() => setFixing(null)}>{t("cancel")}</button>
              </div>
            </div>
          ) : (mayFix || owner) && (
            <div className="row-actions center-row st-more">
              {mayFix && <button className="btn soft small" onClick={() => setFixing({ value: selected.stamps, note: "" })}><Activity size={14} />{t("fixCount")}</button>}
              {owner && <button className="text-btn" style={{ color: "#b4413a" }} disabled={busy} onClick={() => archiveCustomer(false)}>{archiveAsk ? t("archiveAgain") : t("archiveCustomer")}</button>}
              {owner && archiveAsk && <button className="text-btn" style={{ color: "#b4413a" }} disabled={busy} onClick={() => archiveCustomer(true)}>{t("eraseCustomer")}</button>}
            </div>
          )}
          <div className="sx-bar">
            <button className="btn soft" onClick={next}><ChevronRight size={16} className="sx-back" />{t("sxBack")}</button>
            {!average && !posOnly && <button className="btn soft" disabled={full || busy} onClick={() => setStep("stamp")}>{t("sxManyStamps")}<ChevronRight size={16} className="sx-fwd" /></button>}
          </div>
        </section>
      )}

      {/* 3. Add stamps */}
      {selected && !cashback && !appts && step === "stamp" && (
        <section className="sx-screen" aria-label={t("sxAddStamps")}>
          {who}
          <h2 className="sx-label">{t("sxPunchCards")}</h2>
          <div className="sx-item">
            <div className="sx-item-row">
              <span className="sx-box-icon" aria-hidden="true"><Gift size={18} /></span>
              <strong>{business.reward}</strong>
              <Stepper value={qty} min={1} max={Math.max(1, maxQty)} onChange={setQty} label={t("qtyLabel")} />
            </div>
            <small>{remaining - qty > 0 ? t("sxToUnlock", { k: remaining - qty }) : t("sxUnlocked")}</small>
            <div className="sx-dots" aria-hidden="true">
              {Array.from({ length: selected.target }, (_, i) => (
                <i key={i} className={i < selected.stamps ? "on" : i < selected.stamps + qty ? "new" : ""} />
              ))}
            </div>
          </div>
          <div className="sx-bar">
            <button className="btn soft" onClick={() => setStep("customer")}><ChevronRight size={16} className="sx-back" />{t("sxBack")}</button>
            <button className="btn primary" disabled={busy} onClick={() => act("stamp")}>
              {busy ? t("sending") : retrying ? t("retry") : qty === 1 ? t("addStamp") : t("addStamps", { n: qty })}<Check size={16} />
            </button>
          </div>
        </section>
      )}

      {/* 4. Done: says what happened, then back to the start by itself */}
      {selected && step === "done" && result && (
        <section className="sx-screen sx-done" role="status" aria-live="polite">
          <span className={"sx-done-icon" + (result.reward ? " reward" : "")}>{result.reward ? <Gift size={34} /> : <Check size={34} />}</span>
          <h2>{result.text}</h2>
          {appts ? (
            <p className="muted">{selected.name}{selected.apptAt && !result.text.includes(formatAppt(selected.apptAt, lang)) ? <> · {t("apptNextShort")} <bdi>{formatAppt(selected.apptAt, lang)}</bdi></> : null}</p>
          ) : cashback ? (
            <p className="muted">{selected.name} · {t("cbBalanceNow", { balance: fmt(selected.balance ?? 0) })}</p>
          ) : (
            <>
              <p className="muted">{selected.name} · <bdi>{t("sxOf", { s: selected.stamps, t: selected.target })}</bdi></p>
              <div className="sx-box sx-done-box">
                <strong>{selected.rewards ? (selected.rewards === 1 ? t("sxRewardReady1") : t("sxRewardReadyN", { n: selected.rewards })) : t("sxToUnlock", { k: remaining })}</strong>
              </div>
            </>
          )}
          <button className="btn primary big sx-wide" onClick={next}>{t("nextCustomer")}<ChevronRight size={16} className="sx-fwd" /></button>
          <div className="sx-countdown" aria-hidden="true"><i style={{ animationDuration: DONE_SECONDS + "s" }} /></div>
          <small className="form-hint">{t("sxReturning", { s: countdown })}</small>
          <button className="text-btn sx-again" onClick={() => setStep("customer")}>{t("sxBackTo", { name: selected.name })}</button>
        </section>
      )}
    </div>
  );
}

// ---------- Team: invite staff, revoke access ----------

function Team({ data, t, lang, busy, call, reload, showLink }: {
  data: Data; t: T; lang: string; busy: boolean; call: Call; reload: () => void; showLink: (url: string) => void;
}) {
  const locale = lang === "he" ? "he-IL" : lang === "ar" ? "ar" : "en-GB";
  return (
    <div className="settings-grid">
      <section className="panel">
        <div className="section-head"><h2>{t("team")}</h2></div>
        <p className="form-hint">{t("teamHint")}</p>
        <div className="table-wrap">
          <table>
            <tbody>
              {(data.team ?? []).map((m) => (
                <tr key={m.id}>
                  <td><strong>{m.name}</strong><br />{hasRealEmail(m.email) ? <small dir="ltr">{m.email}</small> : <small>{t("noEmailWorker")}</small>}</td>
                  <td>
                    <span className="pill">{m.role === "owner" ? t("roleOwner") : t("roleStaff")}</span>
                    <div className="muted" style={{ fontSize: 13, marginTop: 4 }}>{t("broughtCustomers")}: {m.brought ?? 0}</div>
                    {m.role === "staff" && !m.revoked && !!data.branches?.length && (
                      <select className="inline-select" aria-label={t("staffBranch")} value={m.branch ?? ""} disabled={busy}
                        onChange={async (e) => { if (await call({ action: "set_member_branch", user: m.id, branch: e.target.value || null })) reload(); }}>
                        <option value="">{t("anyBranch")}</option>
                        {data.branches.map((br) => <option key={br.id} value={br.id}>{br.name}</option>)}
                      </select>
                    )}
                  </td>
                  <td>
                    {m.revoked ? <span className="muted">{t("revokedOn")}</span> : m.role === "staff" ? (
                      <button className="btn soft small danger" disabled={busy} onClick={async () => {
                        if (!confirm(t("revokeConfirm", { name: m.name }))) return;
                        if (await call({ action: "revoke_member", user: m.id })) reload();
                      }}>{t("revoke")}</button>
                    ) : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
      <section className="panel">
        <div className="section-head"><h2>{t("inviteStaff")}</h2></div>
        <form className="stack-form" onSubmit={async (e) => {
          e.preventDefault();
          const form = e.currentTarget;
          const f = new FormData(form);
          const r = await call({ action: "invite_staff", label: f.get("label"), email: f.get("email"), branch: f.get("branch") || null });
          if (r) { form.reset(); reload(); showLink(r.inviteUrl); }
        }}>
          <label>{t("inviteLabel")}<input name="label" required maxLength={60} /></label>
          <label>{t("inviteEmail")}<input name="email" type="email" required maxLength={200} dir="ltr" autoComplete="off" /><small className="form-hint">{t("inviteEmailHint")}</small></label>
          {!!data.branches?.length && (
            <label>{t("staffBranch")}
              <select name="branch" defaultValue="">
                <option value="">{t("anyBranch")}</option>
                {data.branches.map((br) => <option key={br.id} value={br.id}>{br.name}</option>)}
              </select>
            </label>
          )}
          <button className="btn primary" disabled={busy}><Plus size={16} />{t("inviteStaff")}</button>
        </form>
        {!!data.invites?.length && (
          <>
            <h3 className="sub-head">{t("pendingInvites")}</h3>
            {data.invites.map((i) => (
              <div className="invite-row" key={i.id}>
                <span><strong>{i.label}</strong><small>{t("expiresOn", { d: new Date(i.expires).toLocaleDateString(locale) })}{(i.max_uses ?? 1) > 1 ? ` · ${t("inviteUses", { u: i.uses ?? 0, n: i.max_uses! })}` : ""}</small></span>
                <button className="btn soft small" disabled={busy} onClick={async () => { if (await call({ action: "revoke_invite", invite: i.id })) reload(); }}>{t("cancelInvite")}</button>
              </div>
            ))}
          </>
        )}
      </section>
    </div>
  );
}

// ---------- Branches (owner) ----------

function Branches({ branches, t, busy, call, reload }: {
  branches: { id: string; name: string; address?: string | null; lat?: number | null; lng?: number | null }[]; t: T; busy: boolean; call: Call; reload: () => void;
}) {
  const [editing, setEditing] = useState<string | null>(null);
  return (
    <section className="panel">
      <div className="section-head"><h2><Store size={18} /> {t("branches")}</h2></div>
      <p className="form-hint">{t("branchHint")}</p>
      {!branches.length && <p className="muted">{t("noBranches")}</p>}
      {branches.map((br) => (
        <div className="invite-row" key={br.id}>
          {editing === br.id ? (
            <form className="inline-form" onSubmit={async (e) => {
              e.preventDefault();
              const f = new FormData(e.currentTarget);
              if (await call({ action: "rename_branch", branch: br.id, name: f.get("name"), address: f.get("address"), location: f.get("location") ?? "" })) { setEditing(null); reload(); }
            }}>
              <input name="name" defaultValue={br.name} required maxLength={60} autoFocus aria-label={t("branchName")} />
              <input name="address" defaultValue={br.address ?? ""} maxLength={160} placeholder={t("branchAddress")} aria-label={t("branchAddress")} />
              <label className="branch-place">{t("branchPlace")}
                <input name="location" id={`place-${br.id}`} dir="ltr" maxLength={2000} inputMode="url" autoComplete="off" placeholder="Google Maps / Waze"
                  defaultValue={br.lat != null && br.lng != null ? `${br.lat}, ${br.lng}` : ""} />
                <small className="form-hint">{t("branchPlaceHint")}</small>
              </label>
              <HereButton input={`place-${br.id}`} t={t} />
              <button className="btn primary small" disabled={busy}>{t("save")}</button>
              <button type="button" className="btn soft small" onClick={() => setEditing(null)}>{t("cancel")}</button>
            </form>
          ) : (
            <>
              <span><strong>{br.name}</strong><small className={br.address ? "" : "form-error"}>{br.address || t("branchNoAddress")}</small>
                <small className={br.lat != null ? "branch-on-map" : "muted"}>{br.lat != null ? <>📍 {t("branchOnMap")}</> : t("branchNoPlace")}</small></span>
              <div className="row-actions">
                <button className="btn soft small" onClick={() => setEditing(br.id)}>{t("branchEditPlace")}</button>
                <button className="btn soft small danger" disabled={busy} onClick={async () => {
                  if (!confirm(t("archiveConfirm", { b: br.name }))) return;
                  if (await call({ action: "archive_branch", branch: br.id })) reload();
                }}>{t("archive")}</button>
              </div>
            </>
          )}
        </div>
      ))}
      <form className="inline-form" style={{ marginTop: 14 }} onSubmit={async (e) => {
        e.preventDefault();
        const form = e.currentTarget;
        const f = new FormData(form);
        if (await call({ action: "create_branch", name: f.get("name"), address: f.get("address"), location: f.get("location") ?? "" })) { form.reset(); reload(); }
      }}>
        <input name="name" required maxLength={60} placeholder={t("branchName")} aria-label={t("branchName")} />
        <input name="address" required maxLength={160} placeholder={t("branchAddress")} aria-label={t("branchAddress")} />
        <input name="location" id="place-new" maxLength={2000} inputMode="url" autoComplete="off" placeholder={t("branchPlace")} aria-label={t("branchPlace")} />
        <HereButton input="place-new" t={t} />
        <button className="btn primary small" disabled={busy}><Plus size={14} />{t("addBranch")}</button>
      </form>
    </section>
  );
}

/**
 * "I'm at the business now": the phone's own location into the place field, with how accurate it is and a
 * map link to check it. Best from a phone standing inside the business (a computer's location is rough).
 */
function HereButton({ input, t }: { input: string; t: T }) {
  const [state, setState] = useState<{ kind: "busy" | "ok" | "error"; text: string; map?: string } | null>(null);
  const locate = () => {
    if (!("geolocation" in navigator)) { setState({ kind: "error", text: t("hereUnsupported") }); return; }
    setState({ kind: "busy", text: t("hereLooking") });
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = pos.coords.latitude.toFixed(6);
        const lng = pos.coords.longitude.toFixed(6);
        const field = document.getElementById(input) as HTMLInputElement | null;
        if (field) field.value = `${lat}, ${lng}`;
        const meters = Math.round(pos.coords.accuracy);
        setState({
          kind: meters > 100 ? "error" : "ok",
          text: meters > 100 ? t("hereRough", { m: meters }) : t("hereDone", { m: meters }),
          map: `https://www.google.com/maps?q=${lat},${lng}`,
        });
      },
      (err) => setState({ kind: "error", text: t(err.code === err.PERMISSION_DENIED ? "hereDenied" : err.code === err.TIMEOUT ? "hereTimeout" : "hereUnavailable") }),
      { enableHighAccuracy: true, timeout: 20_000, maximumAge: 0 },
    );
  };
  return (
    <div className="here">
      <button type="button" className="btn soft small" onClick={locate} disabled={state?.kind === "busy"}><MapPin size={14} />{t("hereButton")}</button>
      {state && (
        <small className={state.kind === "error" ? "form-error" : "form-hint"} role="status">
          {state.text}{state.map && <> · <a href={state.map} target="_blank" rel="noopener noreferrer">{t("hereCheck")}</a></>}
        </small>
      )}
    </div>
  );
}

/** "Bring a friend": how many stamps each side gets on the invited friend's first visit (0 = off). */
function Referral({ business, t, busy, call, reload }: { business: Business; t: T; busy: boolean; call: Call; reload: () => void }) {
  const [saved, setSaved] = useState(false);
  const stamps = business.program === "stamps" || !business.program;
  const value = business.referral_stamps ?? 0;
  return (
    <section className="panel">
      <div className="section-head"><h2><Gift size={18} /> {t("referralTitle")}</h2></div>
      <p className="form-hint">{t("referralHint")}</p>
      {!stamps ? <p className="muted">{t("referralStampsOnly")}</p> : (
        <label className="sr-only" htmlFor="referral-stamps">{t("referralTitle")}</label>
      )}
      {stamps && (
        <select id="referral-stamps" value={value} disabled={busy} onChange={async (e) => {
          setSaved(false);
          if (await call({ action: "set_referral", stamps: Number(e.target.value) })) { setSaved(true); reload(); }
        }}>
          <option value={0}>{t("referralOff")}</option>
          <option value={1}>{t("referralOne")}</option>
          <option value={2}>{t("referralStamps", { n: 2 })}</option>
          <option value={3}>{t("referralStamps", { n: 3 })}</option>
        </select>
      )}
      {saved && <p className="form-hint" role="status">{t("referralSaved")}</p>}
    </section>
  );
}

/** The appointments card: today's appointments by time, so the clinic sees the day at a glance. */
function TodayAppts({ customers, t }: { customers: CustomerRow[]; t: T }) {
  const today = dayPlus(0);
  const list = customers
    .filter((c) => c.appt_at && israelDate(c.appt_at) === today)
    .sort((a, b) => a.appt_at!.localeCompare(b.appt_at!));
  return (
    <section className="panel today-appts">
      <div className="section-head"><h2><CalendarDays size={18} /> {t("apptToday")}</h2></div>
      {!list.length ? <p className="form-hint">{t("apptTodayNone")}</p> : (
        <ul>
          {list.map((c) => (
            <li key={c.id}><b><bdi>{formatTime(c.appt_at!)}</bdi></b><span>{c.name}</span><small dir="ltr">{c.phone}</small></li>
          ))}
        </ul>
      )}
    </section>
  );
}

/** The Israel date ("2026-11-25") of a moment. */
function israelDate(iso: string): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jerusalem", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(iso));
}

/** The appointments card: today plus `days`, as an Israel date for <input type="date">. */
function dayPlus(days: number): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jerusalem", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(Date.now() + days * 86_400_000));
}

/** Milliseconds from now until `iso` (negative when past). */
function msUntil(iso: string): number {
  return Date.parse(iso) - Date.now();
}

/** "יום ג׳, 25.11" for a picked date. */
function apptPreviewDate(date: string, lang: string): string {
  return new Intl.DateTimeFormat(lang === "he" ? "he-IL" : lang === "ar" ? "ar" : "en-GB", { timeZone: "UTC", weekday: "short", day: "numeric", month: "numeric" }).format(new Date(`${date}T12:00:00Z`));
}

/** "יום ג׳, 25.11 · 10:30" for the date and time being picked, or the raw values when they don't make a time. */
function apptPreview(date: string, time: string, lang: string): string {
  const at = israelTime(date, time);
  return at ? formatAppt(at.toISOString(), lang) : `${date} ${time}`;
}

/** The hour in Israel now (outside render helpers, so components stay pure). */
function hourNow(): number {
  return israelNow().hour;
}

const HOURS = Array.from({ length: 24 }, (_, h) => h);

/** The business's own lock-screen line near a branch (Apple Wallet), with tags for the customer's numbers; optionally another line for the evening. */
function NearText({ business, t, lang, busy, call, reload }: { business: Business; t: T; lang: string; busy: boolean; call: Call; reload: () => void }) {
  const [text, setText] = useState(business.near_text ?? "");
  const [evening, setEvening] = useState(business.near_text_evening ?? "");
  const [byTime, setByTime] = useState(!!business.near_text_evening);
  const [morningFrom, setMorningFrom] = useState(business.near_morning_from ?? 6);
  const [eveningFrom, setEveningFrom] = useState(business.near_evening_from ?? 16);
  const [saved, setSaved] = useState(false);
  const ref = useRef<HTMLInputElement>(null);
  const eveRef = useRef<HTMLInputElement>(null);
  // Tags go into the field the owner was last typing in.
  const [target, setTarget] = useState<"main" | "evening">("main");
  const cash = business.program === "cashback";
  const tags: [NearTag, string][] = cash
    ? [["balance", "nearTagBalance"], ["business", "nearTagBusiness"]]
    : [["missing", "nearTagMissing"], ["reward", "nearTagReward"], ["business", "nearTagBusiness"]];
  const li = lang === "he" ? 0 : lang === "ar" ? 1 : 2;
  const add = (key: NearTag) => {
    const tag = NEAR_TAG_NAMES[key][li];
    const eve = byTime && target === "evening";
    const el = eve ? eveRef.current : ref.current;
    const cur = eve ? evening : text;
    const at = el?.selectionStart ?? cur.length;
    const next = (cur.slice(0, at) + `{${tag}}` + cur.slice(at)).slice(0, 120);
    if (eve) setEvening(next); else setText(next);
    setSaved(false);
    requestAnimationFrame(() => { el?.focus(); const pos = Math.min(next.length, at + tag.length + 2); el?.setSelectionRange(pos, pos); });
  };
  const fill = (v: string) => fillNearText(v, { missing: 3, reward: business.reward, business: business.name, balance: business.currency === "USD" ? "$20" : "₪20" });
  const eveningOut = byTime ? evening.trim() : "";
  const hoursBad = byTime && morningFrom >= eveningFrom;
  const unchanged = text.trim() === (business.near_text ?? "") && eveningOut === (business.near_text_evening ?? "")
    && morningFrom === (business.near_morning_from ?? 6) && eveningFrom === (business.near_evening_from ?? 16);
  const save = async (main: string, eve: string) => {
    if (await call({ action: "set_near_text", text: main, evening: eve, morningFrom, eveningFrom })) { setSaved(true); reload(); }
  };
  const nowWhich = business.near_text_evening ? t(nearPhase(hourNow(), business.near_morning_from ?? 6, business.near_evening_from ?? 16) === "evening" ? "nearEvening" : "nearMorning") : "";
  const hourSelect = (id: string, value: number, set: (h: number) => void) => (
    <select id={id} value={value} onChange={(e) => { set(Number(e.target.value)); setSaved(false); }}>
      {HOURS.map((h) => <option key={h} value={h}>{String(h).padStart(2, "0")}:00</option>)}
    </select>
  );
  return (
    <section className="panel near-text">
      <div className="section-head"><h2><MapPin size={18} /> {t("nearTitle")}</h2></div>
      <p className="form-hint">{t("nearHint")}</p>
      <form className="near-form" onSubmit={(e) => { e.preventDefault(); if (!hoursBad) save(text, eveningOut); }}>
        {byTime && (
          <div className="near-time">
            <label htmlFor="near-text">{t("nearMorning")}</label>
            <span className="near-from"><label htmlFor="near-morning-from">{t("nearFrom")}</label>{hourSelect("near-morning-from", morningFrom, setMorningFrom)}</span>
          </div>
        )}
        {!byTime && <label className="sr-only" htmlFor="near-text">{t("nearTitle")}</label>}
        <input id="near-text" ref={ref} value={text} maxLength={120} onFocus={() => setTarget("main")} onChange={(e) => { setText(e.target.value); setSaved(false); }} placeholder={t("nearPlaceholder")} />
        <p className="near-preview" aria-live="polite">{text.trim() ? <><b>{t("nearPreview")}</b> {fill(text)}</> : byTime ? t("nearEveningEmpty") : t("nearAutoNow")}</p>
        <label className="check-row">
          <input type="checkbox" checked={byTime} onChange={(e) => { setByTime(e.target.checked); setSaved(false); if (!e.target.checked) setTarget("main"); }} />
          <span>{t("nearByTime")}<small className="form-hint">{t("nearByTimeHint")}</small></span>
        </label>
        {byTime && (
          <>
            <div className="near-time">
              <label htmlFor="near-evening">{t("nearEvening")}</label>
              <span className="near-from"><label htmlFor="near-evening-from">{t("nearFrom")}</label>{hourSelect("near-evening-from", eveningFrom, setEveningFrom)}</span>
            </div>
            <input id="near-evening" ref={eveRef} value={evening} maxLength={120} onFocus={() => setTarget("evening")} onChange={(e) => { setEvening(e.target.value); setSaved(false); }} placeholder={t("nearEveningPlaceholder")} />
            {evening.trim() && <p className="near-preview" aria-live="polite"><b>{t("nearPreview")}</b> {fill(evening)}</p>}
            {hoursBad && <p className="form-hint form-error" role="alert">{t("nearHoursBad")}</p>}
          </>
        )}
        <div className="near-tags" role="group" aria-label={t("nearAdd")}>
          <span>{t("nearAdd")}</span>
          {tags.map(([tag, label]) => <button type="button" key={tag} className="chip" onClick={() => add(tag)}>{t(label)}</button>)}
        </div>
        <div className="admin-row">
          <button className="btn primary small" disabled={busy || unchanged || hoursBad || (byTime && !evening.trim())}>{t("save")}</button>
          {(business.near_text || business.near_text_evening) && <button type="button" className="btn soft small" disabled={busy} onClick={() => { setText(""); setEvening(""); setByTime(false); save("", ""); }}>{t("nearAuto")}</button>}
        </div>
        {nowWhich && <p className="form-hint">{t("nearNowShows", { which: nowWhich })}</p>}
        {saved && <p className="form-hint" role="status">{t("nearSaved")}</p>}
      </form>
    </section>
  );
}

// Staff may correct by up to 5 at a time; the server enforces the same limit.
function canFixMin(current: number) { return current - 5; }
function canFixMax(current: number, target: number) { return Math.min(target, current + 5); }

/** Opening hours: messages to customers go out only while the business is open (no hours: every day 08:00-22:00). */
function OpenHoursPanel({ business, t, busy, call, reload, notify }: {
  business: Business; t: T; busy: boolean; call: Call; reload: () => void; notify: (s: string, bad?: boolean) => void;
}) {
  const saved = business.open_hours ? parseOpenHours(business.open_hours) : null;
  const [draft, setDraft] = useState<OpenHours>(saved ?? OPEN_DEFAULT);
  const bad = draft.some((d) => d && d[0] >= d[1]) || draft.every((d) => !d);
  const set = (i: number, v: [string, string] | null) => setDraft(draft.map((d, j) => (j === i ? v : d)));
  return (
    <section className="panel open-hours">
      <div className="section-head"><h2><Clock size={18} /> {t("ohTitle")}</h2></div>
      <p className="form-hint">{saved ? t("ohHint") : t("ohDefault")}</p>
      <div className="cal-hours">
        {draft.map((d, i) => (
          <div key={i} className="cal-hours-row">
            <label className="check-row"><input type="checkbox" checked={!!d} onChange={(e) => set(i, e.target.checked ? ["08:00", "22:00"] : null)} /><span>{t("wd_" + i)}</span></label>
            {d ? (
              <span className="cal-hours-times">
                <input type="time" step={300} value={d[0]} aria-label={`${t("wd_" + i)} ${t("calFrom")}`} onChange={(e) => set(i, [e.target.value, d[1]])} />
                <span aria-hidden="true">–</span>
                <input type="time" step={300} value={d[1]} aria-label={`${t("wd_" + i)} ${t("calTo")}`} onChange={(e) => set(i, [d[0], e.target.value])} />
              </span>
            ) : <span className="muted">{t("calClosedShort")}</span>}
          </div>
        ))}
      </div>
      {bad && <p className="form-error" role="alert">{t("ohBad")}</p>}
      <div className="row-actions">
        <button type="button" className="btn primary small" disabled={busy || bad} onClick={async () => {
          if (await call({ action: "set_open_hours", hours: draft })) { notify(t("saved")); reload(); }
        }}>{t("save")}</button>
        {saved && <button type="button" className="btn soft small" disabled={busy} onClick={async () => {
          if (await call({ action: "set_open_hours", hours: null })) { setDraft(OPEN_DEFAULT); notify(t("saved")); reload(); }
        }}>{t("ohReset")}</button>}
      </div>
    </section>
  );
}

/** − / + buttons around a number the staff can also type (kept within min and max). */
function Stepper({ value, min, max, onChange, label }: { value: number; min: number; max: number; onChange: (v: number) => void; label: string }) {
  // What is typed, until it is a number in range (an empty field while typing is fine).
  const [draft, setDraft] = useState<string | null>(null);
  const clamp = (n: number) => Math.min(max, Math.max(min, Math.round(n)));
  return (
    <div className="stepper" role="group" aria-label={label}>
      <button type="button" aria-label="−" disabled={value <= min} onClick={() => { setDraft(null); onChange(Math.max(min, value - 1)); }}><Minus size={18} /></button>
      <input type="text" inputMode="numeric" pattern="[0-9]*" dir="ltr" aria-label={label} value={draft ?? String(value)}
        onFocus={(e) => e.currentTarget.select()}
        onChange={(e) => {
          const v = e.target.value.replace(/\D/g, "").slice(0, 4);
          setDraft(v);
          if (v !== "" && Number(v) >= min && Number(v) <= max) onChange(Number(v));
        }}
        onBlur={() => { if (draft !== null) { onChange(clamp(draft === "" ? value : Number(draft))); setDraft(null); } }}
        onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); }} />
      <button type="button" aria-label="+" disabled={value >= max} onClick={() => { setDraft(null); onChange(Math.min(max, value + 1)); }}><Plus size={18} /></button>
    </div>
  );
}

/** Time since the customer's last stamp or reward use. Over 30 days it is marked, so owners can bring them back. */
function LastVisit({ iso, t }: { iso: string | null | undefined; t: (k: string, v?: Record<string, string | number>) => string }) {
  if (!iso) return <span className="muted">{t("lvNever")}</span>;
  const d = daysSince(iso);
  const text = d === 0 ? t("lvToday") : d === 1 ? t("lvYesterday") : d < 60 ? t("lvDays", { n: d }) : t("lvMonths", { n: Math.floor(d / 30) });
  return <span className={d > AWAY_DAYS ? "last-visit away" : "last-visit"} title={new Date(iso).toLocaleDateString()}>{text}</span>;
}

type Period = "day" | "week" | "month";
const SUMMARY_ROWS = [
  ["stamps", "sumStamps"],
  ["visitors", "sumVisitors"],
  ["returning", "sumReturning"],
  ["redeemed", "sumRedeemed"],
  ["joined", "sumJoined"],
] as const;
/** The balance card's summary: purchases and their total, the credit given and the balance used (money in minor units). */
const CASHBACK_ROWS: readonly (readonly [string, string, boolean])[] = [
  ["purchases", "sumPurchases", false],
  ["sales", "sumSales", true],
  ["credit", "sumCredit", true],
  ["used", "sumUsed", true],
  ["returning", "sumReturning", false],
  ["joined", "sumJoined", false],
];
/** The "average" card's summary: purchases (stamps) and their total, free purchases and what they were worth. */
/** The appointments card: visits, returning and new customers (no stamps or rewards). */
const APPT_ROWS: readonly (readonly [string, string, boolean])[] = [
  ["visitors", "sumVisitors", false],
  ["returning", "sumReturning", false],
  ["joined", "sumJoined", false],
];

const AVERAGE_ROWS: readonly (readonly [string, string, boolean])[] = [
  ["stamps", "sumPurchases", false],
  ["sales", "sumSales", true],
  ["redeemed", "sumRedeemed", false],
  ["given", "sumGiven", true],
  ["returning", "sumReturning", false],
  ["joined", "sumJoined", false],
];

/** Unusual activity, calm: the first three, the rest one click away. */
function Alerts({ alerts, t }: { alerts: { type: "customer" | "staff" | "staffFix"; name: string; count: number }[]; t: (k: string, v?: Record<string, string | number>) => string }) {
  const [all, setAll] = useState(false);
  const text = (a: (typeof alerts)[number]) => t(a.type === "customer" ? "alertCustomer" : a.type === "staffFix" ? "alertStaffFix" : "alertStaff", { name: a.name, n: a.count });
  const shown = all ? alerts : alerts.slice(0, 3);
  return (
    <section className="alert-panel" role="status">
      <strong><AlertTriangle size={16} />{t("alerts")} <span className="count"><Num>{alerts.length}</Num></span></strong>
      <ul>{shown.map((a, i) => <li key={i}>{text(a)}</li>)}</ul>
      {alerts.length > 3 && (
        <button type="button" className="text-btn" onClick={() => setAll(!all)}>{all ? t("showLess") : t("showAll", { n: alerts.length })}</button>
      )}
    </section>
  );
}

/** Summary for the owner: this day, week or month against the one before. */
type BreakdownRow = { id: string | null; name: string | null } & Record<string, number | string | null>;
function Summary({ summary, totals, breakdown, hasBranches, t, money, average = false, appts = false }: {
  summary: Record<Period, Record<string, number>>; totals: { customers: number; ready: number; openBalance?: number };
  breakdown?: { staff: BreakdownRow[]; branches: BreakdownRow[] }; hasBranches?: boolean;
  t: (k: string, v?: Record<string, string | number>) => string;
  /** Set for the balance and "average" cards: formats an amount in minor units. */
  money?: (minor: number) => string;
  /** The "average" card: stamp counts plus purchase totals and the value of free purchases. */
  average?: boolean;
  /** The appointments card: visits and customers only. */
  appts?: boolean;
}) {
  const [period, setPeriod] = useState<Period>("week");
  const cash = !!money && !average;
  // The two columns of the per-staff and per-branch tables: stamps and rewards, or purchases and their total.
  const [colA, colB] = cash ? ["purchases_", "sales_"] : ["stamps_", "redeemed_"];
  const rows = (list: BreakdownRow[] | undefined) =>
    (list ?? []).filter((r) => Number(r[colA + period]) || Number(r[colB + period]))
      .sort((a, b) => Number(b[colA + period]) - Number(a[colA + period]));
  const table = (title: string, column: string, list: BreakdownRow[], fallback: string) => (
    <div className="report-table">
      <h3>{title}</h3>
      {!list.length ? <p className="form-hint">{t("repNone")}</p> : (
        <div className="table-wrap">
          <table>
            <thead><tr><th>{column}</th><th>{t(cash ? "sumPurchases" : "sumStamps")}</th><th>{t(cash ? "sumSales" : "sumRedeemed")}</th></tr></thead>
            <tbody>
              {list.map((r, i) => (
                <tr key={String(r.id ?? i)}><td><strong>{r.name || fallback}</strong></td><td><Num>{Number(r[colA + period])}</Num></td><td><Num>{cash ? money!(Number(r[colB + period])) : Number(r[colB + period])}</Num></td></tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
  const s = summary[period];
  return (
    <section className="panel summary-panel">
      <div className="section-head">
        <h2>{t("sumTitle")}</h2>
        <div className="seg" role="group" aria-label={t("sumTitle")}>
          {(["day", "week", "month"] as Period[]).map((p) => (
            <button key={p} type="button" aria-pressed={period === p} onClick={() => setPeriod(p)}>{t("sum_" + p)}</button>
          ))}
        </div>
      </div>
      <p className="summary-totals">
        <span><Users size={15} /><Num>{totals.customers}</Num> {t("statCustomers")}</span>
        {appts ? null : cash
          ? <span><Gift size={15} /><Num>{money!(totals.openBalance ?? 0)}</Num> {t("statOpenBalance")}</span>
          : <span><Gift size={15} /><Num>{totals.ready}</Num> {t("statReady")}</span>}
      </p>
      <p className="form-hint">{t("sumNote_" + period)}</p>
      <div className="summary-grid">
        {(appts ? APPT_ROWS : cash ? CASHBACK_ROWS : average ? AVERAGE_ROWS : SUMMARY_ROWS.map(([k, l]) => [k, l, false] as const)).map(([key, label, isMoney]) => {
          const now = Number(s?.[key + "_now"] ?? 0), prev = Number(s?.[key + "_prev"] ?? 0);
          const show = (n: number) => (isMoney ? money!(n) : n);
          const c = weekChange(now, prev);
          return (
            <article key={key} className="summary-item">
              <span className="stat-label">{t(label)}</span>
              <strong><Num>{show(now)}</Num></strong>
              <small>
                <span className={"change " + c.dir}>
                  {c.dir === "up" ? "▲" : c.dir === "down" ? "▼" : "•"}{" "}
                  <Num>{c.pct !== null ? `${c.diff > 0 ? "+" : ""}${c.pct}%` : isMoney ? (c.diff === 0 ? "0" : (c.diff > 0 ? "+" : "−") + money!(Math.abs(c.diff))) : c.diff > 0 ? `+${c.diff}` : c.diff === 0 ? "0" : String(c.diff)}</Num>
                </span>{" "}
                {t("sumBefore", { n: String(show(prev)) })}
              </small>
            </article>
          );
        })}
      </div>
      {breakdown && !appts && (
        <div className="report-tables">
          {table(t("repByStaff"), t("repStaffCol"), rows(breakdown.staff), t("repUnknown"))}
          {hasBranches && table(t("repByBranch"), t("branch"), rows(breakdown.branches), t("noBranch"))}
        </div>
      )}
    </section>
  );
}
