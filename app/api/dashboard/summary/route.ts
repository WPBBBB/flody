import { NextResponse } from "next/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";

const timezone = "Asia/Baghdad";
const dayNames = ["الأحد", "الاثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة", "السبت"];

function baghdadDateParts(date = new Date()) {
  const parts = new Intl.DateTimeFormat("en", { timeZone: timezone, year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(date);
  return {
    year: Number(parts.find((part) => part.type === "year")?.value),
    month: Number(parts.find((part) => part.type === "month")?.value),
    day: Number(parts.find((part) => part.type === "day")?.value),
  };
}

function dateKey(date: Date) {
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}-${String(date.getUTCDate()).padStart(2, "0")}`;
}

function baghdadMidnightIso(date: string) {
  return new Date(`${date}T00:00:00+03:00`).toISOString();
}

function monthRange(year: number, month: number) {
  const start = new Date(Date.UTC(year, month - 1, 1));
  const end = new Date(Date.UTC(year, month, 1));
  return { start: dateKey(start), end: dateKey(end) };
}

function percentChange(current: number, previous: number) {
  if (!previous) return current ? 100 : 0;
  return Math.round(((current - previous) / previous) * 100);
}

export async function GET() {
  const auth = await createSupabaseServerClient();
  const { data: { user } } = await auth.auth.getUser();
  if (!user) return NextResponse.json({ error: "يلزم تسجيل الدخول." }, { status: 401 });

  const admin = createSupabaseAdminClient();
  const { data: profile, error: profileError } = await admin.from("users").select("is_active,full_name").eq("id", user.id).maybeSingle();
  if (profileError || !profile?.is_active) return NextResponse.json({ error: "الحساب غير نشط أو لا يملك ملف مستخدم." }, { status: 403 });

  const now = new Date();
  const todayParts = baghdadDateParts(now);
  const currentMonth = monthRange(todayParts.year, todayParts.month);
  const previousMonthDate = new Date(Date.UTC(todayParts.year, todayParts.month - 2, 1));
  const previousMonth = monthRange(previousMonthDate.getUTCFullYear(), previousMonthDate.getUTCMonth() + 1);
  const nextDay = new Date(Date.UTC(todayParts.year, todayParts.month - 1, todayParts.day + 1));
  const tomorrow = dateKey(nextDay);
  const monthCreatedStart = baghdadMidnightIso(currentMonth.start);
  const monthCreatedEnd = baghdadMidnightIso(currentMonth.end);
  const weekStartDay = new Date(Date.UTC(todayParts.year, todayParts.month - 1, todayParts.day, 12));
  const chartDays: { date: string; label: string }[] = [];
  for (let offset = 0; chartDays.length < 5 && offset < 14; offset++) {
    const day = new Date(weekStartDay);
    day.setUTCDate(day.getUTCDate() - offset);
    if ([5, 6].includes(day.getUTCDay())) continue;
    chartDays.push({ date: dateKey(day), label: dayNames[day.getUTCDay()] });
  }
  chartDays.reverse();
  const chartStart = chartDays[0]?.date ?? currentMonth.start;
  const chartEnd = tomorrow;

  const [
    incomingCurrent, incomingPrevious, outgoingCurrent, outgoingPrevious,
    activeCases, waitingCases, completedThisWeek, monthlyCases, monthlyCompleted,
    recentCases, chartCases,
  ] = await Promise.all([
    admin.from("mail_cases").select("id", { count: "exact", head: true }).not("incoming_number", "is", null).gte("incoming_date", currentMonth.start).lt("incoming_date", currentMonth.end),
    admin.from("mail_cases").select("id", { count: "exact", head: true }).not("incoming_number", "is", null).gte("incoming_date", previousMonth.start).lt("incoming_date", previousMonth.end),
    admin.from("mail_cases").select("id", { count: "exact", head: true }).not("outgoing_number", "is", null).gte("outgoing_date", currentMonth.start).lt("outgoing_date", currentMonth.end),
    admin.from("mail_cases").select("id", { count: "exact", head: true }).not("outgoing_number", "is", null).gte("outgoing_date", previousMonth.start).lt("outgoing_date", previousMonth.end),
    admin.from("mail_cases").select("id", { count: "exact", head: true }).in("status", ["pending", "postponed", "approved", "in_progress"]),
    admin.from("mail_cases").select("id", { count: "exact", head: true }).in("status", ["pending", "postponed"]),
    admin.from("mail_case_events").select("id", { count: "exact", head: true }).eq("new_status", "completed").gte("created_at", baghdadMidnightIso(chartStart)).lt("created_at", baghdadMidnightIso(tomorrow)),
    admin.from("mail_cases").select("id", { count: "exact", head: true }).gte("created_at", monthCreatedStart).lt("created_at", monthCreatedEnd),
    admin.from("mail_cases").select("id", { count: "exact", head: true }).eq("status", "completed").gte("created_at", monthCreatedStart).lt("created_at", monthCreatedEnd),
    admin.from("mail_cases").select("id,case_number,case_type,status,requester_name,subject,request_summary,request_details,concerned_entity,incoming_number,outgoing_number,created_at").order("created_at", { ascending: false }).order("id", { ascending: false }).limit(4),
    admin.from("mail_cases").select("incoming_date,outgoing_date").or(`and(incoming_date.gte.${chartStart},incoming_date.lt.${chartEnd}),and(outgoing_date.gte.${chartStart},outgoing_date.lt.${chartEnd})`),
  ]);

  const failed = [incomingCurrent, incomingPrevious, outgoingCurrent, outgoingPrevious, activeCases, waitingCases, completedThisWeek, monthlyCases, monthlyCompleted, recentCases, chartCases].find((result) => result.error);
  if (failed?.error) return NextResponse.json({ error: `تعذر تحميل ملخص لوحة النظام: ${failed.error.message}` }, { status: 500 });

  const byDate = new Map(chartDays.map(({ date }) => [date, { incoming: 0, outgoing: 0 }]));
  for (const item of chartCases.data ?? []) {
    if (item.incoming_date && byDate.has(item.incoming_date)) byDate.get(item.incoming_date)!.incoming += 1;
    if (item.outgoing_date && byDate.has(item.outgoing_date)) byDate.get(item.outgoing_date)!.outgoing += 1;
  }
  const incomingCount = incomingCurrent.count ?? 0;
  const incomingPreviousCount = incomingPrevious.count ?? 0;
  const outgoingCount = outgoingCurrent.count ?? 0;
  const outgoingPreviousCount = outgoingPrevious.count ?? 0;
  const monthlyTotal = monthlyCases.count ?? 0;
  const completionRate = monthlyTotal ? Math.min(100, Math.round(((monthlyCompleted.count ?? 0) / monthlyTotal) * 100)) : 0;

  return NextResponse.json({
    profile: { full_name: profile.full_name ?? "" },
    stats: {
      incoming: { current: incomingCount, previous: incomingPreviousCount, delta: incomingCount - incomingPreviousCount, change: percentChange(incomingCount, incomingPreviousCount) },
      outgoing: { current: outgoingCount, previous: outgoingPreviousCount, delta: outgoingCount - outgoingPreviousCount, change: percentChange(outgoingCount, outgoingPreviousCount) },
      active: activeCases.count ?? 0,
      waiting: waitingCases.count ?? 0,
      completedWeek: completedThisWeek.count ?? 0,
      completionRate,
      completionRateChange: completionRate,
      totalWeek: [...byDate.values()].reduce((sum, item) => sum + item.incoming + item.outgoing, 0),
    },
    recent: (recentCases.data ?? []).map((item) => ({
      id: item.id,
      code: item.incoming_number || item.outgoing_number || item.case_number,
      title: item.subject || item.request_summary || String(item.request_details ?? "").slice(0, 200) || "طلب بدون موضوع",
      from: item.concerned_entity || item.requester_name,
      date: item.created_at,
      status: item.status,
    })),
    chart: chartDays.map(({ date, label }) => ({ date, label, ...(byDate.get(date) ?? { incoming: 0, outgoing: 0 }) })),
    updatedAt: now.toISOString(),
  }, { headers: { "Cache-Control": "private, no-store" } });
}
