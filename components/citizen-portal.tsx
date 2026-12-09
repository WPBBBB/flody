"use client";

import { createContext, FormEvent, KeyboardEvent, useContext, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  ArrowLeft, Check, ChevronRight, Clock3, FileText, Home, LoaderCircle, LogOut, MapPin,
  Menu, Moon, Paperclip, Plus, ShieldCheck, Sun, Trash2, UserRound, X,
} from "lucide-react";
import { useTheme } from "@/components/theme-provider";
import { Brand } from "@/components/brand";
import { normalizeIraqiMobileNumber } from "@/lib/phone-format";
import { toEnglishDigits } from "@/lib/number-format";
import { uploadCaseFiles, UploadedCaseFile } from "@/lib/supabase/case-uploads";
import { CaseReceipt, CaseReceiptDownloadButton, type CaseReceiptData } from "@/components/case-receipt";

const governorates = ["بغداد", "البصرة", "نينوى", "أربيل", "النجف", "كربلاء", "الأنبار", "كركوك", "ديالى", "ذي قار", "بابل", "واسط", "ميسان", "المثنى", "القادسية", "صلاح الدين", "دهوك", "السليمانية"];

type CitizenProfile = { user_id: string; full_name: string; phone: string; governorate: string; district: string; created_at: string };
type CitizenContextValue = { profile: CitizenProfile; ready: boolean };
const CitizenContext = createContext<CitizenContextValue | null>(null);

async function readJson(response: Response) {
  const text = await response.text();
  let result: Record<string, any> = {};
  try { if (text) result = JSON.parse(text) as Record<string, any>; }
  catch { throw new Error(`تعذر قراءة استجابة الخادم (HTTP ${response.status}).`); }
  if (!response.ok) throw new Error(result.error ?? "تعذر إكمال العملية.");
  return result;
}

export function CitizenAccessPage() {
  const router = useRouter();
  const { theme, toggleTheme } = useTheme();
  const [step, setStep] = useState<"phone" | "signup" | "code">("phone");
  const [intent, setIntent] = useState<"login" | "signup">("login");
  const [phone, setPhone] = useState("");
  const [fullName, setFullName] = useState("");
  const [governorate, setGovernorate] = useState("");
  const [district, setDistrict] = useState("");
  const [challengeId, setChallengeId] = useState("");
  const [code, setCode] = useState(Array(6).fill(""));
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [rememberSession, setRememberSession] = useState(false);
  const codeRefs = useRef<Array<HTMLInputElement | null>>([]);

  function startSignup() {
    const formatted = normalizeIraqiMobileNumber(phone);
    if (formatted) setPhone(formatted);
    setError(""); setNotice(""); setStep("signup");
  }

  async function requestOtp(action: "login" | "signup", event?: FormEvent<HTMLFormElement>) {
    event?.preventDefault(); setError(""); setNotice(""); setBusy(true);
    const formattedPhone = normalizeIraqiMobileNumber(phone);
    if (formattedPhone) setPhone(formattedPhone);
    try {
      const response = await fetch("/api/citizen/auth/request-otp", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, phone: formattedPhone ?? toEnglishDigits(phone), full_name: fullName, governorate, district }),
      });
      const result = await readJson(response);
      setIntent(action); setChallengeId(result.challengeId); setCode(Array(6).fill(""));
      setNotice(result.message ?? "أرسلنا رمز التحقق إلى رقمك عبر واتساب."); setStep("code");
      window.setTimeout(() => codeRefs.current[0]?.focus(), 50);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "تعذر إرسال رمز التحقق.");
      if (action === "login" && /لا يوجد حساب|غير مرتبط/i.test(caught instanceof Error ? caught.message : "")) setNotice("يمكنك إنشاء حساب مواطن جديد بهذا الرقم.");
    } finally { setBusy(false); }
  }

  async function verifyOtp(value: string) {
    setBusy(true); setError("");
    try {
      const response = await fetch("/api/citizen/auth/verify-otp", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ challenge_id: challengeId, code: value, remember_session: rememberSession }) });
      await readJson(response);
      const next = new URLSearchParams(window.location.search).get("next");
      router.replace(next && /^\/citizen\/track\/[0-9a-f-]{36}$/i.test(next) ? next : "/citizen/dashboard");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "تعذر التحقق من الرمز.");
      setCode(Array(6).fill(""));
      window.setTimeout(() => codeRefs.current[0]?.focus(), 30);
    } finally { setBusy(false); }
  }

  function changeCode(index: number, raw: string) {
    if (busy) return;
    const digits = toEnglishDigits(raw).replace(/\D/g, "");
    const next = [...code];
    if (!digits) { next[index] = ""; setCode(next); setError(""); return; }
    for (let offset = 0; offset < digits.length && index + offset < 6; offset++) next[index + offset] = digits[offset];
    setCode(next); setError("");
    codeRefs.current[Math.min(index + digits.length, 5)]?.focus();
    if (next.every(Boolean)) void verifyOtp(next.join(""));
  }

  function codeKeyDown(index: number, event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "Backspace" && !code[index] && index > 0) codeRefs.current[index - 1]?.focus();
    if (event.key === "ArrowLeft" && index < 5) codeRefs.current[index + 1]?.focus();
    if (event.key === "ArrowRight" && index > 0) codeRefs.current[index - 1]?.focus();
  }

  function backToPhone() { setStep("phone"); setCode(Array(6).fill("")); setError(""); setNotice(""); }

  return <main className="citizen-access-page">
    <header className="welcome-header page-container citizen-access-header"><Link href="/" aria-label="الصفحة الرئيسية"><Brand /></Link><div className="welcome-header-actions"><button className="icon-button" onClick={toggleTheme} aria-label={theme === "light" ? "تفعيل الوضع الليلي" : "تفعيل الوضع النهاري"}>{theme === "light" ? <Moon size={18} /> : <Sun size={18} />}</button><Link href="/login" className="citizen-staff-login">دخول الموظفين</Link></div></header>
    <section className="citizen-access-content">
      {step === "phone" && <div className="panel citizen-auth-card">
        <div className="citizen-auth-heading"><span><UserRound size={20} /></span><h1>بوابة تقديم الطلبات</h1><p>أدخل رقم هاتفك للمتابعة إلى حساب المواطن.</p></div>
        <form className="citizen-auth-form" onSubmit={(event) => void requestOtp("login", event)}>
          <label htmlFor="citizen-phone">رقم الهاتف</label><input id="citizen-phone" className="citizen-form-input" type="tel" inputMode="tel" autoComplete="tel" dir="ltr" value={phone} onChange={(event) => setPhone(toEnglishDigits(event.target.value))} onBlur={() => { const formatted = normalizeIraqiMobileNumber(phone); if (formatted) setPhone(formatted); }} placeholder="078 0000 0000" autoFocus />
          <label className="remember-session-option"><input type="checkbox" checked={rememberSession} onChange={(event) => setRememberSession(event.target.checked)} /> <span>تذكّرني على هذا الجهاز</span></label>
          {error && <p className="citizen-message citizen-message-error" role="alert">{error}</p>}
          {notice && <p className="citizen-message citizen-message-info" role="status">{notice}</p>}
          <button type="submit" className="button button-primary citizen-submit" disabled={busy}>{busy && <LoaderCircle className="spin" size={16} />}{busy ? "جارٍ إرسال الرمز..." : <>متابعة <ArrowLeft size={16} /></>}</button>
        </form>
        <div className="citizen-auth-divider"><span>ليس لديك حساب؟</span></div>
        <button type="button" className="button button-outline citizen-submit" onClick={startSignup}>إنشاء حساب جديد <Plus size={16} /></button>
      </div>}

      {step === "signup" && <div className="panel citizen-auth-card citizen-signup-card">
        <div className="citizen-auth-heading"><span><UserRound size={20} /></span><h1>إنشاء حساب مواطن</h1><p>أدخل بياناتك الأساسية لإرسال رمز التحقق إلى هاتفك.</p></div>
        <form className="citizen-auth-form" onSubmit={(event) => void requestOtp("signup", event)}>
          <label htmlFor="citizen-full-name">الاسم الثلاثي</label><input id="citizen-full-name" className="citizen-form-input" value={fullName} onChange={(event) => setFullName(event.target.value)} autoComplete="name" required placeholder="الاسم الكامل" />
          <label htmlFor="citizen-signup-phone">رقم الهاتف</label><input id="citizen-signup-phone" className="citizen-form-input" type="tel" inputMode="tel" autoComplete="tel" dir="ltr" value={phone} onChange={(event) => setPhone(toEnglishDigits(event.target.value))} onBlur={() => { const formatted = normalizeIraqiMobileNumber(phone); if (formatted) setPhone(formatted); }} required placeholder="078 0000 0000" />
          <label className="remember-session-option"><input type="checkbox" checked={rememberSession} onChange={(event) => setRememberSession(event.target.checked)} /> <span>تذكّرني على هذا الجهاز</span></label>
          <label htmlFor="citizen-governorate">المحافظة</label><select id="citizen-governorate" className="citizen-form-input" value={governorate} onChange={(event) => setGovernorate(event.target.value)} required><option value="">اختر المحافظة</option>{governorates.map((item) => <option key={item} value={item}>{item}</option>)}</select>
          <label htmlFor="citizen-district">المنطقة أو القضاء</label><div className="citizen-input-with-icon"><MapPin size={17} /><input id="citizen-district" className="citizen-form-input" value={district} onChange={(event) => setDistrict(event.target.value)} required minLength={2} maxLength={100} placeholder="أدخل المنطقة أو القضاء" /></div>
          {error && <p className="citizen-message citizen-message-error" role="alert">{error}</p>}
          <button type="submit" className="button button-primary citizen-submit" disabled={busy}>{busy && <LoaderCircle className="spin" size={16} />}{busy ? "جارٍ إرسال الرمز..." : <>متابعة والتحقق <ArrowLeft size={16} /></>}</button>
        </form>
        <button type="button" className="citizen-text-button" onClick={backToPhone}>العودة إلى تسجيل الدخول</button>
      </div>}

      {step === "code" && <div className="panel citizen-auth-card">
        <div className="citizen-auth-heading"><span><ShieldCheck size={20} /></span><h1>التحقق من رقم الهاتف</h1><p>{notice} {intent === "signup" ? "بعد التحقق سيتم إنشاء حسابك وتسجيل دخولك." : "أدخل الرمز للمتابعة إلى حسابك."}</p></div>
        <div className="citizen-otp-inputs" dir="ltr">{code.map((digit, index) => <input key={index} ref={(element) => { codeRefs.current[index] = element; }} aria-label={`خانة الرمز ${index + 1}`} inputMode="numeric" autoComplete={index === 0 ? "one-time-code" : "off"} maxLength={6} value={digit} disabled={busy} onChange={(event) => changeCode(index, event.target.value)} onKeyDown={(event) => codeKeyDown(index, event)} onPaste={(event) => { event.preventDefault(); changeCode(index, event.clipboardData.getData("text")); }} />)}</div>
        <p className="citizen-otp-hint">الرمز صالح لمدة 5 دقائق، وسيتم التحقق منه تلقائياً.</p>
        {busy && <p className="citizen-progress"><LoaderCircle className="spin" size={15} /> جارٍ التحقق...</p>}
        {error && <p className="citizen-message citizen-message-error" role="alert">{error}</p>}
        <button type="button" className="citizen-text-button" onClick={backToPhone} disabled={busy}>تغيير رقم الهاتف</button>
      </div>}
    </section>
  </main>;
}

const citizenLinks = [
  { label: "الرئيسية", href: "/citizen/dashboard", icon: Home },
  { label: "طلباتي", href: "/citizen/dashboard/requests", icon: FileText },
  { label: "إنشاء حالة", href: "/citizen/dashboard/create", icon: Plus },
];
const citizenTitles: Record<string, string> = Object.fromEntries(citizenLinks.map((entry) => [entry.href, entry.label]));

export function CitizenShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { theme, toggleTheme } = useTheme();
  const [profile, setProfile] = useState<CitizenProfile | null>(null);
  const [ready, setReady] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [logoutError, setLogoutError] = useState("");

  useEffect(() => {
    let active = true;
    fetch("/api/citizen/auth/me", { cache: "no-store" }).then(async (response) => {
      const result = await response.json();
      if (!response.ok) throw new Error("unauthenticated");
      if (active) setProfile(result.citizen);
    }).then(() => { if (active) setReady(true); }).catch(() => router.replace("/citizen"));
    return () => { active = false; };
  }, [router]);
  useEffect(() => setMobileOpen(false), [pathname]);

  async function signOut() {
    setLogoutError("");
    try {
      const response = await fetch("/api/citizen/auth/sign-out", { method: "POST" });
      if (!response.ok) throw new Error();
      window.location.assign("/");
    } catch {
      setLogoutError("تعذر تسجيل الخروج. حاول مجدداً.");
    }
  }

  if (!ready || !profile) return <div className="citizen-app-skeleton"><aside><span className="skeleton-line skeleton-line-wide" />{Array.from({ length: 3 }, (_, index) => <span className="skeleton-line skeleton-line-wide" key={index} />)}</aside><main><span className="skeleton-card" /><span className="skeleton-card" /></main></div>;

  return <CitizenContext.Provider value={{ profile, ready }}><div className={`citizen-app-shell ${mobileOpen ? "citizen-mobile-open" : ""}`}>
    {mobileOpen && <button className="citizen-mobile-scrim" aria-label="إغلاق القائمة" onClick={() => setMobileOpen(false)} />}
    <aside className="citizen-sidebar"><Link href="/citizen/dashboard" className="citizen-brand"><Brand compact /><span>Flody</span></Link><div className="citizen-sidebar-user"><span><UserRound size={17} /></span><div><b>{profile.full_name}</b><small>{profile.phone}</small></div></div><nav>{citizenLinks.map(({ label, href, icon: Icon }) => { const active = pathname === href || (href !== "/citizen/dashboard" && pathname.startsWith(`${href}/`)); return <Link href={href} key={href} className={`citizen-nav-link ${active ? "active" : ""}`}><Icon size={18} /><span>{label}</span></Link>; })}</nav><button type="button" className="citizen-logout" onClick={() => void signOut()}><LogOut size={17} /><span>تسجيل الخروج</span></button></aside>
    <div className="citizen-app-content"><header className="citizen-app-header"><div className="citizen-header-start"><button type="button" className="icon-button citizen-menu-button" onClick={() => setMobileOpen((value) => !value)} aria-label="فتح القائمة"><Menu size={19} /></button><span className="citizen-breadcrumb">بوابة المواطن <ChevronRight size={14} /><b>{citizenTitles[pathname] ?? "بوابة المواطن"}</b></span></div><div className="citizen-header-end"><button type="button" className="icon-button" onClick={toggleTheme} aria-label={theme === "light" ? "تفعيل الوضع الليلي" : "تفعيل الوضع النهاري"}>{theme === "light" ? <Moon size={18} /> : <Sun size={18} />}</button></div></header>{logoutError && <p className="citizen-message citizen-message-error" role="alert">{logoutError}</p>}<main className="citizen-main">{children}</main></div>
  </div></CitizenContext.Provider>;
}

export function useCitizen() {
  const value = useContext(CitizenContext);
  if (!value) throw new Error("useCitizen must be used inside CitizenShell");
  return value;
}

type CitizenCase = { id: string; case_number: string; status: string; requester_name: string; subject: string; request_summary: string; concerned_entity: string; created_at: string };
const citizenStatus: Record<string, { label: string; progress: number; tone: string }> = {
  pending: { label: "قيد المراجعة", progress: 15, tone: "pending" },
  postponed: { label: "مؤجل", progress: 15, tone: "pending" },
  approved: { label: "تم قبول الطلب", progress: 35, tone: "approved" },
  rejected: { label: "مرفوض", progress: 0, tone: "rejected" },
  in_progress: { label: "قيد الإجراء", progress: 70, tone: "progress" },
  completed: { label: "مكتمل", progress: 100, tone: "completed" },
};

function dateLabel(value: string) {
  return new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "numeric", year: "numeric", numberingSystem: "latn" }).format(new Date(value));
}

export function CitizenHomePage() {
  const { profile } = useCitizen();
  const router = useRouter();
  const [cases, setCases] = useState<CitizenCase[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  useEffect(() => { fetch("/api/citizen/cases?page=1", { cache: "no-store" }).then(async (response) => { const result = await response.json(); if (!response.ok) throw new Error(result.error); setCases(result.cases ?? []); }).catch((caught) => setError(caught instanceof Error ? caught.message : "تعذر تحميل الملخص.")).finally(() => setLoading(false)); }, []);
  const openCount = cases.filter((item) => !["completed", "rejected"].includes(item.status)).length;
  return <div className="citizen-page-content"><div className="citizen-page-heading"><div><h1>مرحباً، {profile.full_name}</h1><span>تابع طلباتك وقدّم طلباً جديداً من هنا.</span></div><button className="button button-primary" onClick={() => router.push("/citizen/dashboard/create")}><Plus size={17} /> إنشاء حالة</button></div><section className="citizen-summary-grid"><article className="panel citizen-summary-card"><span><FileText size={18} /></span><small>إجمالي طلباتي</small><b>{loading ? "—" : toEnglishDigits(String(cases.length))}</b></article><article className="panel citizen-summary-card"><span className="citizen-summary-wait"><Clock3 size={18} /></span><small>طلبات قيد المتابعة</small><b>{loading ? "—" : toEnglishDigits(String(openCount))}</b></article><article className="panel citizen-summary-card"><span className="citizen-summary-check"><Check size={18} /></span><small>المحافظة والمنطقة</small><b className="citizen-summary-location">{profile.governorate} · {profile.district}</b></article></section><section className="panel citizen-home-panel"><header><div><h2>آخر الطلبات</h2><p>حالة آخر طلباتك المسجلة</p></div><Link href="/citizen/dashboard/requests">عرض طلباتي <ArrowLeft size={15} /></Link></header>{error ? <p className="citizen-message citizen-message-error">{error}</p> : loading ? <div className="citizen-case-skeleton">{Array.from({ length: 3 }, (_, index) => <span className="skeleton-card" key={index} />)}</div> : cases.length ? cases.slice(0, 3).map((item) => <CitizenCaseCard key={item.id} item={item} />) : <div className="citizen-empty-state"><FileText size={25} /><b>لا توجد طلبات بعد</b><span>يمكنك إنشاء أول طلب من بوابة المواطن.</span></div>}</section></div>;
}

export function CitizenRequestsPage() {
  const [cases, setCases] = useState<CitizenCase[]>([]);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  useEffect(() => {
    let active = true; setLoading(true); setError("");
    fetch(`/api/citizen/cases?page=${page}`, { cache: "no-store" }).then(async (response) => { const result = await response.json(); if (!response.ok) throw new Error(result.error ?? "تعذر تحميل الطلبات."); if (active) { setCases(result.cases ?? []); setTotalPages(result.totalPages ?? 1); setTotal(result.total ?? 0); } }).catch((caught) => { if (active) setError(caught instanceof Error ? caught.message : "تعذر الاتصال بالخادم."); }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [page]);
  return <div className="citizen-page-content"><div className="citizen-page-heading"><div><h1>طلباتي</h1><span>تابع حالة كل طلب ونسبة التقدم فيه.</span></div></div><section className="panel citizen-requests-panel">{error && <p className="citizen-message citizen-message-error">{error}</p>}{loading ? <div className="citizen-case-skeleton">{Array.from({ length: 5 }, (_, index) => <span className="skeleton-card" key={index} />)}</div> : cases.length ? <>{cases.map((item) => <CitizenCaseCard key={item.id} item={item} allowDownload />)}<footer className="citizen-pagination"><span>عدد الطلبات: {toEnglishDigits(String(total))}</span><div><button type="button" className="button button-outline" disabled={page <= 1} onClick={() => setPage((value) => value - 1)}>السابق</button><span dir="ltr">{toEnglishDigits(String(page))} / {toEnglishDigits(String(totalPages))}</span><button type="button" className="button button-outline" disabled={page >= totalPages} onClick={() => setPage((value) => value + 1)}>التالي</button></div></footer></> : <div className="citizen-empty-state"><FileText size={25} /><b>لا توجد طلبات</b><span>ستظهر طلباتك هنا بعد تقديمها.</span></div>}</section></div>;
}

function CitizenCaseCard({ item, allowDownload = false }: { item: CitizenCase; allowDownload?: boolean }) {
  const status = citizenStatus[item.status] ?? citizenStatus.pending;
  return <article className="citizen-case-card"><div className="citizen-case-top"><div><small>رقم الحالة</small><b dir="ltr">{toEnglishDigits(item.case_number)}</b></div><span className={`citizen-status-pill ${status.tone}`}><i />{status.label}</span></div><h3>{item.subject}</h3><p>{item.request_summary}</p><div className="citizen-case-entity"><b>الجهة المعنية:</b> {item.concerned_entity || "—"}</div><div className="citizen-case-meta"><span>تاريخ التقديم: {dateLabel(item.created_at)}</span><span>{status.progress}%</span></div><div className={`citizen-progress-track ${status.tone}`}><i style={{ width: `${status.progress}%` }} /></div>{allowDownload && <CaseReceiptDownloadButton data={{ id: item.id, caseNumber: item.case_number, requesterName: item.requester_name, subject: item.subject, summary: item.request_summary, concernedEntity: item.concerned_entity }} />}</article>;
}

type CitizenPendingFile = { key: string; file: File };

export function CitizenCreateCasePage() {
  const { profile } = useCitizen();
  const router = useRouter();
  const [subject, setSubject] = useState("");
  const [summary, setSummary] = useState("");
  const [concernedEntity, setConcernedEntity] = useState("");
  const [files, setFiles] = useState<CitizenPendingFile[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [receipt, setReceipt] = useState<CaseReceiptData | null>(null);

  function addFiles(chosen: File[]) {
    setFiles((current) => [...current, ...chosen.map((file) => ({ key: crypto.randomUUID(), file }))]);
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setError("");
    let uploaded = new Map<string, UploadedCaseFile>();
    try {
      uploaded = await uploadCaseFiles(files, "/api/citizen/cases/upload-urls");
      const attachments = files.map(({ key }) => uploaded.get(key)).filter((file): file is UploadedCaseFile => Boolean(file));
      if (attachments.length !== files.length) throw new Error("تعذر تجهيز بعض المرفقات.");
      const response = await fetch("/api/citizen/cases", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ subject, request_summary: summary, concerned_entity: concernedEntity, attachments }) });
      const result = await readJson(response);
      setReceipt({ id: result.id, caseNumber: result.case_number, requesterName: profile.full_name, subject, summary, concernedEntity });
      setFiles([]); setSubject(""); setSummary(""); setConcernedEntity("");
    } catch (caught) {
      const paths = [...uploaded.values()].map((file) => file.upload_path);
      if (paths.length) await fetch("/api/citizen/cases/upload-urls", { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ paths }) }).catch(() => null);
      setError(caught instanceof Error ? caught.message : "تعذر إرسال الطلب.");
    } finally { setBusy(false); }
  }

  return <div className="citizen-page-content"><div className="citizen-page-heading"><div><h1>إنشاء حالة</h1><span>أدخل بيانات طلبك وأرفق الملفات الداعمة إن وجدت.</span></div></div>{receipt ? <section className="panel citizen-created-card"><CaseReceipt data={receipt} /><button type="button" className="button button-outline" onClick={() => router.push("/citizen/dashboard/requests")}>عرض طلباتي <ArrowLeft size={16} /></button></section> : <form className="panel citizen-create-form" onSubmit={(event) => void submit(event)}><section className="citizen-form-section"><header><span><UserRound size={17} /></span><h2>بيانات صاحب الطلب</h2></header><div className="citizen-form-grid"><label className="form-field"><span>اسم صاحب الطلب</span><input className="citizen-form-input" value={profile.full_name} readOnly /></label><label className="form-field"><span>رقم الهاتف</span><input className="citizen-form-input" value={profile.phone} dir="ltr" readOnly /></label><label className="form-field citizen-full-width"><span>موضوع الطلب</span><input className="citizen-form-input" value={subject} onChange={(event) => setSubject(event.target.value)} maxLength={200} minLength={2} required placeholder="اكتب موضوع الطلب" /></label><label className="form-field citizen-full-width"><span>الجهة المعنية</span><input className="citizen-form-input" value={concernedEntity} onChange={(event) => setConcernedEntity(event.target.value)} maxLength={200} required placeholder="اكتب اسم الجهة المعنية بالطلب" /></label><label className="form-field citizen-full-width"><span>مختصر عن الطلب</span><textarea className="citizen-form-input" value={summary} onChange={(event) => setSummary(event.target.value)} maxLength={1500} required minLength={3} rows={4} placeholder="اكتب ملخصاً واضحاً عن الطلب" /></label></div></section><section className="citizen-form-section"><header><span><Paperclip size={17} /></span><h2>مرفقات الطلب</h2></header><p className="citizen-attachment-hint">يمكنك إرفاق ملف واحد أو عدة ملفات، بجميع الأنواع.</p><label className="citizen-file-picker"><input type="file" multiple accept="*/*" onChange={(event) => { addFiles(Array.from(event.currentTarget.files ?? [])); event.currentTarget.value = ""; }} /><Paperclip size={18} /><span>اختيار المرفقات</span><small>اختر الملفات من جهازك</small></label>{files.length > 0 && <ul className="case-multi-file-list citizen-file-list">{files.map(({ key, file }) => <li key={key}><span>{file.name}</span><small>{formatFileSize(file.size)}</small><button type="button" aria-label={`إزالة ${file.name}`} disabled={busy} onClick={() => setFiles((current) => current.filter((entry) => entry.key !== key))}><Trash2 size={15} /></button></li>)}</ul>}</section>{error && <p className="citizen-message citizen-message-error" role="alert">{error}</p>}<footer className="citizen-form-actions"><button type="button" className="button button-outline" onClick={() => router.push("/citizen/dashboard")} disabled={busy}>إلغاء</button><button type="submit" className="button button-primary" disabled={busy}>{busy && <LoaderCircle className="spin" size={16} />}{busy ? "جارٍ رفع المرفقات وحفظ الطلب..." : <>تأكيد الطلب <Check size={16} /></>}</button></footer></form>}</div>;
}

function formatFileSize(bytes: number) {
  if (bytes < 1024) return `${toEnglishDigits(String(bytes))} B`;
  if (bytes < 1024 * 1024) return `${toEnglishDigits((bytes / 1024).toFixed(1))} KB`;
  return `${toEnglishDigits((bytes / (1024 * 1024)).toFixed(1))} MB`;
}
