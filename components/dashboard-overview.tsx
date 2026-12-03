"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { ArrowLeft, ArrowUpLeft, ArrowUpRight, Clock3, FilePlus2, Inbox, MoreHorizontal, Send, TrendingDown, TrendingUp } from "lucide-react";
import { toEnglishDigits } from "@/lib/number-format";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

type StatComparison = { current: number; previous: number; delta: number; change: number };
type DashboardData = {
  profile: { full_name: string };
  stats: { incoming: StatComparison; outgoing: StatComparison; active: number; waiting: number; completedWeek: number; completionRate: number; totalWeek: number };
  recent: { id: string; code: string; title: string; from: string; date: string; status: string }[];
  chart: { date: string; label: string; incoming: number; outgoing: number }[];
};

const statusLabels: Record<string, string> = { pending: "قيد الانتظار", postponed: "بانتظار الرد", approved: "تم التأكيد", in_progress: "قيد الإجراء", completed: "مكتمل", rejected: "مرفوض" };
const statusTones: Record<string, string> = { pending: "amber", postponed: "violet", approved: "blue", in_progress: "amber", completed: "green", rejected: "red" };

function number(value: number) { return toEnglishDigits(String(value)); }

function countDelta(value: number) {
  if (value > 0) return `+ ${number(value)} كتاب`;
  if (value < 0) return `− ${number(Math.abs(value))} كتاب`;
  return "لا تغيير";
}

function baghdadDateKey(value: Date) {
  const parts = new Intl.DateTimeFormat("en", { timeZone: "Asia/Baghdad", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(value);
  return `${parts.find((part) => part.type === "year")?.value}-${parts.find((part) => part.type === "month")?.value}-${parts.find((part) => part.type === "day")?.value}`;
}

function dateLabel(value: string) {
  const date = new Date(value);
  const dateKey = baghdadDateKey(date);
  const today = baghdadDateKey(new Date());
  const todayParts = baghdadDateKey(new Date()).split("-").map(Number);
  const yesterday = baghdadDateKey(new Date(Date.UTC(todayParts[0], todayParts[1] - 1, todayParts[2] - 1, 12)));
  const time = new Intl.DateTimeFormat("ar-IQ", { timeZone: "Asia/Baghdad", hour: "numeric", minute: "2-digit", hour12: true, numberingSystem: "latn" }).format(date);
  if (dateKey === today) return `اليوم، ${time}`;
  if (dateKey === yesterday) return `أمس، ${time}`;
  return `${new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Baghdad", day: "numeric", month: "numeric", year: "numeric", numberingSystem: "latn" }).format(date)}، ${time}`;
}

function MonthChange({ item }: { item: StatComparison }) {
  const positive = item.delta > 0;
  const negative = item.delta < 0;
  const label = item.previous === 0 && item.current > 0 ? "جديد" : `${positive ? "+" : ""}${number(item.change)}٪`;
  return <span className={`stat-change ${negative ? "stat-change-down" : ""}`}>{negative ? <TrendingDown size={13} /> : <TrendingUp size={13} />} {label}</span>;
}

export function DashboardOverview() {
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [updatedAt, setUpdatedAt] = useState("");

  const load = useCallback(async () => {
    try {
      const response = await fetch("/api/dashboard/summary", { cache: "no-store" });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error ?? "تعذر تحميل ملخص البريد.");
      setData(result as DashboardData);
      setUpdatedAt(result.updatedAt ?? new Date().toISOString());
      setError("");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "تعذر الاتصال بالخادم.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  useEffect(() => {
    const supabase = createSupabaseBrowserClient();
    const refresh = () => { if (document.visibilityState === "visible") void load(); };
    const channel = supabase.channel("dashboard-summary-live")
      .on("postgres_changes", { event: "*", schema: "public", table: "mail_cases" }, refresh)
      .on("postgres_changes", { event: "*", schema: "public", table: "mail_case_events" }, refresh)
      .subscribe();
    const timer = window.setInterval(refresh, 30000);
    document.addEventListener("visibilitychange", refresh);
    return () => { void supabase.removeChannel(channel); window.clearInterval(timer); document.removeEventListener("visibilitychange", refresh); };
  }, [load]);

  const maxBar = Math.max(1, ...(data?.chart ?? []).flatMap((day) => [day.incoming, day.outgoing]));
  const chartTotal = data?.stats.totalWeek ?? 0;

  return <div className="dashboard-page">
    <section className="dashboard-welcome"><div><h1>مرحباً بك، <span>{data?.profile.full_name || "أهلاً بك"}</span></h1><p>إليك ملخص حركة البريد في النظام.</p></div><Link href="/dashboard/create" className="button button-primary"><FilePlus2 size={17} /> إنشاء كتاب جديد</Link></section>
    {error && <p className="users-feedback users-error" role="alert">{error}</p>}
    <section className="stats-grid" aria-label="ملخص البريد">
      <article className="stat-card"><div className="stat-card-top"><span className="stat-icon stat-icon-green"><Inbox size={19} /></span>{data && <MonthChange item={data.stats.incoming} />}</div><div className="stat-number">{loading ? <span className="skeleton-line dashboard-stat-skeleton" /> : number(data?.stats.incoming.current ?? 0)}</div><div className="stat-label">إجمالي البريد الوارد <span>هذا الشهر</span></div><div className="stat-bottom"><span>مقارنة بالشهر الماضي</span><b>{loading ? "—" : countDelta(data?.stats.incoming.delta ?? 0)}</b></div></article>
      <article className="stat-card"><div className="stat-card-top"><span className="stat-icon stat-icon-blue"><Send size={19} /></span>{data && <MonthChange item={data.stats.outgoing} />}</div><div className="stat-number">{loading ? <span className="skeleton-line dashboard-stat-skeleton" /> : number(data?.stats.outgoing.current ?? 0)}</div><div className="stat-label">إجمالي البريد الصادر <span>هذا الشهر</span></div><div className="stat-bottom"><span>مقارنة بالشهر الماضي</span><b>{loading ? "—" : countDelta(data?.stats.outgoing.delta ?? 0)}</b></div></article>
      <article className="stat-card"><div className="stat-card-top"><span className="stat-icon stat-icon-amber"><Clock3 size={19} /></span><span className="stat-overdue">تحتاج متابعة</span></div><div className="stat-number">{loading ? <span className="skeleton-line dashboard-stat-skeleton" /> : number(data?.stats.active ?? 0)}</div><div className="stat-label">كتب قيد الإجراء <span>حالياً</span></div><div className="stat-bottom"><span>{loading ? "جارٍ تحميل القائمة" : `${number(data?.stats.waiting ?? 0)} بانتظار الإجراء`}</span><Link href="/dashboard/follow-up" className="dashboard-stat-link">عرض القائمة <ArrowUpLeft size={13} /></Link></div></article>
      <article className="stat-card"><div className="stat-card-top"><span className="stat-icon stat-icon-violet"><FilePlus2 size={19} /></span><span className="stat-month">هذا الأسبوع</span></div><div className="stat-number">{loading ? <span className="skeleton-line dashboard-stat-skeleton" /> : number(data?.stats.completedWeek ?? 0)}</div><div className="stat-label">كتب أُنجزت <span>هذا الأسبوع</span></div><div className="stat-bottom"><span>معدل إنجاز هذا الشهر</span><b>{loading ? "—" : `${number(data?.stats.completionRate ?? 0)}٪`}</b></div></article>
    </section>
    <div className="dashboard-columns">
      <section className="panel recent-panel"><div className="panel-heading"><div><h2>آخر المراسلات</h2><p>تابع أحدث الكتب الواردة والصادرة</p></div><Link href="/dashboard/inbox" className="panel-link">عرض كل البريد <ArrowLeft size={15} /></Link></div>
        <div className="table-scroll"><table className="mail-table"><thead><tr><th>رقم الكتاب</th><th>الموضوع</th><th>الجهة</th><th>التاريخ</th><th>الحالة</th><th /></tr></thead><tbody>
          {loading ? Array.from({ length: 4 }, (_, index) => <tr key={`recent-skeleton-${index}`} className="skeleton-table-row">{Array.from({ length: 6 }, (_, cell) => <td key={cell}><span className="skeleton-line" /></td>)}</tr>) : data?.recent.map((mail) => <tr key={mail.id}><td className="mail-code" dir="ltr">{numberText(mail.code)}</td><td className="mail-subject">{mail.title}</td><td>{mail.from || "—"}</td><td className="mail-date">{dateLabel(mail.date)}</td><td><span className={`status-pill status-${statusTones[mail.status] ?? "blue"}`}><i />{statusLabels[mail.status] ?? mail.status}</span></td><td><Link className="more-button" href="/dashboard/search" aria-label={`عرض ${mail.code}`}><MoreHorizontal size={17} /></Link></td></tr>)}
        </tbody></table></div>
        <div className="panel-mobile-list">{loading ? Array.from({ length: 3 }, (_, index) => <article className="mobile-mail-card" key={`mobile-skeleton-${index}`}><span className="skeleton-line skeleton-line-wide" /><span className="skeleton-line" /></article>) : data?.recent.slice(0, 3).map((mail) => <article className="mobile-mail-card" key={mail.id}><div><span className="mail-code" dir="ltr">{numberText(mail.code)}</span><span className={`status-pill status-${statusTones[mail.status] ?? "blue"}`}><i />{statusLabels[mail.status] ?? mail.status}</span></div><h3>{mail.title}</h3><p>{mail.from || "—"} · {dateLabel(mail.date)}</p></article>)}</div>
        {!loading && data?.recent.length === 0 && <div className="inbox-empty">لا توجد مراسلات مسجلة بعد.</div>}
        <Link href="/dashboard/inbox" className="mobile-view-all">عرض كل المراسلات <ArrowLeft size={15} /></Link>
      </section>
      <aside className="dashboard-side-panels">
        <section className="panel workflow-panel"><div className="panel-heading"><div><h2>حركة البريد</h2><p>نظرة سريعة لهذا الأسبوع</p></div></div><div className="chart-legend"><span><i className="legend-in" /> وارد</span><span><i className="legend-out" /> صادر</span></div><div className="mini-chart"><div className="chart-grid"><i /><i /><i /><i /></div><div className="chart-bars">{(data?.chart ?? []).map((bar) => <div className="chart-column" key={bar.date}><div className="bar-pair"><i className="bar-in" title={`وارد: ${number(bar.incoming)}`} style={{ height: `${Math.max(4, (bar.incoming / maxBar) * 90)}%` }} /><i className="bar-out" title={`صادر: ${number(bar.outgoing)}`} style={{ height: `${Math.max(4, (bar.outgoing / maxBar) * 90)}%` }} /></div><small>{bar.label}</small></div>)}</div>{loading && <div className="dashboard-chart-loading"><span className="skeleton-line skeleton-line-wide" /></div>}</div><div className="chart-summary"><span>إجمالي الكتب هذا الأسبوع</span><b>{loading ? "—" : `${number(chartTotal)} كتاب`} {data && <span className="chart-up">{data.stats.totalWeek > 0 && <ArrowUpRight size={13} />}</span>}</b></div></section>
      </aside>
    </div>
    <div className="dashboard-disclaimer">آخر تحديث {updatedAt ? dateLabel(updatedAt) : "—"}</div>
  </div>;
}

function numberText(value: string) { return toEnglishDigits(value); }
