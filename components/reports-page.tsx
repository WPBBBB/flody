"use client";

import { useCallback, useEffect, useState } from "react";
import { Download, LoaderCircle } from "lucide-react";
import { toEnglishDigits } from "@/lib/number-format";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

type ReportData = {
  month: string;
  generatedAt: string;
  summary: {
    incoming: { count: number; percent: number };
    outgoing: { count: number; percent: number };
    completion: { count: number; total: number; percent: number };
  };
  totalCases: number;
  statuses: { id: string; label: string; color: string; count: number; percent: number }[];
};

const number = (value: number) => toEnglishDigits(String(value));

export function ReportsPage() {
  const [report, setReport] = useState<ReportData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    try {
      const response = await fetch("/api/dashboard/reports", { cache: "no-store" });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error ?? "تعذر تحميل بيانات التقارير.");
      setReport(result as ReportData);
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
    const channel = supabase.channel("reports-live")
      .on("postgres_changes", { event: "*", schema: "public", table: "mail_cases" }, refresh)
      .on("postgres_changes", { event: "*", schema: "public", table: "mail_case_events" }, refresh)
      .subscribe();
    const timer = window.setInterval(refresh, 30000);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      void supabase.removeChannel(channel);
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [load]);

  function exportReport() {
    if (!report) return;
    const content = JSON.stringify({ exportedAt: new Date().toISOString(), ...report }, null, 2);
    const url = URL.createObjectURL(new Blob([content], { type: "application/json;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = "flody-report-" + new Date().toISOString().slice(0, 10) + ".json";
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  const labels: Record<string, string> = {
    completed: "مكتمل",
    in_progress: "قيد الإجراء",
    approved: "تم تأكيد الطلب",
    pending: "قيد الانتظار",
    postponed: "مؤجل",
    rejected: "مرفوض",
  };

  return <div className="section-page">
    <div className="page-title-row"><div><h1>التقارير</h1></div><button className="button button-outline" onClick={exportReport} disabled={!report}><Download size={16} /> تصدير التقرير</button></div>
    {error && <p className="users-feedback users-error" role="alert">{error}</p>}
    <div className="report-stats">
      <div className="panel report-card"><span>البريد الوارد</span><b>{loading ? "—" : number(report?.summary.incoming.count ?? 0)}</b><small>كتاباً خلال {report?.month ?? "هذا الشهر"}</small><div className="report-bar"><i style={{ width: (report?.summary.incoming.percent ?? 0) + "%" }} /></div></div>
      <div className="panel report-card"><span>البريد الصادر</span><b>{loading ? "—" : number(report?.summary.outgoing.count ?? 0)}</b><small>كتاباً خلال {report?.month ?? "هذا الشهر"}</small><div className="report-bar report-bar-blue"><i style={{ width: (report?.summary.outgoing.percent ?? 0) + "%" }} /></div></div>
      <div className="panel report-card"><span>نسبة الإنجاز</span><b>{loading ? "—" : number(report?.summary.completion.percent ?? 0) + "٪"}</b><small>{number(report?.summary.completion.count ?? 0)} من {number(report?.summary.completion.total ?? 0)} حالة مسجلة هذا الشهر</small><div className="report-bar report-bar-violet"><i style={{ width: (report?.summary.completion.percent ?? 0) + "%" }} /></div></div>
    </div>
    <div className="panel report-detail"><h2>حركة البريد حسب حالة الإجراء</h2>{loading ? <div className="report-loading" role="status"><LoaderCircle className="spin" size={18} /> جارٍ تحميل بيانات التقارير...</div> : report?.statuses.map((item) => <div className="report-row" key={item.id}><span>{labels[item.id] ?? item.label}</span><div className={"report-bar " + (item.color === "blue" ? "report-bar-blue" : item.color === "violet" ? "report-bar-violet" : "")}><i style={{ width: item.percent + "%" }} /></div><b>{number(item.count)} <small>({number(item.percent)}٪)</small></b></div>)}</div>
    <p className="reports-data-note">{report ? "إجمالي الحالات المسجلة: " + number(report.totalCases) + " · يتم تحديث البيانات تلقائياً" : "جارٍ تحميل بيانات النظام"}</p>
  </div>;
}
