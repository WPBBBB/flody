import { NextResponse } from "next/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";

const statuses = [
  { id: "completed", label: "مكتمل", color: "green" },
  { id: "in_progress", label: "قيد الإجراء", color: "blue" },
  { id: "approved", label: "تم تأكيد الطلب", color: "violet" },
  { id: "pending", label: "قيد الانتظار", color: "amber" },
  { id: "postponed", label: "مؤجل", color: "amber" },
  { id: "rejected", label: "مرفوض", color: "red" },
] as const;

function getMonthRange(date = new Date()) {
  const parts = new Intl.DateTimeFormat("en", { timeZone: "Asia/Baghdad", year: "numeric", month: "2-digit" }).formatToParts(date);
  const year = Number(parts.find((part) => part.type === "year")?.value);
  const month = Number(parts.find((part) => part.type === "month")?.value);
  const key = (value: Date) => [value.getUTCFullYear(), String(value.getUTCMonth() + 1).padStart(2, "0"), String(value.getUTCDate()).padStart(2, "0")].join("-");
  return {
    start: key(new Date(Date.UTC(year, month - 1, 1))),
    end: key(new Date(Date.UTC(year, month, 1))),
    label: new Intl.DateTimeFormat("ar-IQ", { timeZone: "Asia/Baghdad", month: "long", year: "numeric", numberingSystem: "latn" }).format(date),
  };
}

function baghdadMidnight(date: string) {
  return new Date(date + "T00:00:00+03:00").toISOString();
}

export async function GET() {
  const auth = await createSupabaseServerClient();
  const { data: { user } } = await auth.auth.getUser();
  if (!user) return NextResponse.json({ error: "يلزم تسجيل الدخول." }, { status: 401 });

  const admin = createSupabaseAdminClient();
  const { data: profile, error: profileError } = await admin.from("users").select("is_active").eq("id", user.id).maybeSingle();
  if (profileError || !profile?.is_active) return NextResponse.json({ error: "الحساب غير نشط أو لا يملك ملف مستخدم." }, { status: 403 });

  const month = getMonthRange();
  const start = baghdadMidnight(month.start);
  const end = baghdadMidnight(month.end);
  const [incoming, outgoing, monthlyCases, completedThisMonth, ...statusCounts] = await Promise.all([
    admin.from("mail_cases").select("id", { count: "exact", head: true }).not("incoming_number", "is", null).gte("incoming_date", month.start).lt("incoming_date", month.end),
    admin.from("mail_cases").select("id", { count: "exact", head: true }).not("outgoing_number", "is", null).gte("outgoing_date", month.start).lt("outgoing_date", month.end),
    admin.from("mail_cases").select("id", { count: "exact", head: true }).gte("created_at", start).lt("created_at", end),
    admin.from("mail_cases").select("id", { count: "exact", head: true }).eq("status", "completed").gte("created_at", start).lt("created_at", end),
    ...statuses.map(({ id }) => admin.from("mail_cases").select("id", { count: "exact", head: true }).eq("status", id)),
  ]);
  const failed = [incoming, outgoing, monthlyCases, completedThisMonth, ...statusCounts].find((result) => result.error);
  if (failed?.error) return NextResponse.json({ error: "تعذر تحميل بيانات التقارير: " + failed.error.message }, { status: 500 });

  const totalCases = statusCounts.reduce((sum, result) => sum + (result.count ?? 0), 0);
  const incomingCount = incoming.count ?? 0;
  const outgoingCount = outgoing.count ?? 0;
  const totalBooks = incomingCount + outgoingCount;
  const totalMonthly = monthlyCases.count ?? 0;
  const completionPercent = totalMonthly ? Math.round(((completedThisMonth.count ?? 0) / totalMonthly) * 100) : 0;
  const reportStatuses = statuses.map((status, index) => {
    const count = statusCounts[index]?.count ?? 0;
    return { ...status, count, percent: totalCases ? Math.round((count / totalCases) * 100) : 0 };
  });

  return NextResponse.json({
    month: month.label,
    generatedAt: new Date().toISOString(),
    summary: {
      incoming: { count: incomingCount, percent: totalBooks ? Math.round((incomingCount / totalBooks) * 100) : 0 },
      outgoing: { count: outgoingCount, percent: totalBooks ? Math.round((outgoingCount / totalBooks) * 100) : 0 },
      completion: { count: completedThisMonth.count ?? 0, total: totalMonthly, percent: completionPercent },
    },
    totalCases,
    statuses: reportStatuses,
  }, { headers: { "Cache-Control": "private, no-store" } });
}
