import { NextResponse } from "next/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";

async function getActiveEmployee() {
  const auth = await createSupabaseServerClient();
  const { data: { user } } = await auth.auth.getUser();
  if (!user) return { response: NextResponse.json({ error: "يلزم تسجيل الدخول." }, { status: 401 }) };
  const admin = createSupabaseAdminClient() as any;
  const { data: employee, error } = await admin.from("users").select("id,is_active").eq("id", user.id).maybeSingle();
  if (error || !employee?.is_active) return { response: NextResponse.json({ error: "الحساب غير نشط أو لا يملك صلاحية استخدام الإشعارات." }, { status: 403 }) };
  return { admin, userId: user.id };
}

export async function GET() {
  const access = await getActiveEmployee();
  if ("response" in access) return access.response;
  const { admin, userId } = access;
  const [{ data: notifications, error: notificationError }, { data: reads, error: readError }] = await Promise.all([
    admin.from("mail_case_notifications").select("id,case_id,title,description,created_at").order("created_at", { ascending: false }).limit(100),
    admin.from("mail_case_notification_reads").select("notification_id").eq("user_id", userId),
  ]);
  if (notificationError) return NextResponse.json({ error: `تعذر تحميل الإشعارات: ${notificationError.message}` }, { status: 500 });
  if (readError) return NextResponse.json({ error: `تعذر تحميل حالة الإشعارات: ${readError.message}` }, { status: 500 });
  const rows = notifications ?? [];
  if (!rows.length) return NextResponse.json({ notifications: [] }, { headers: { "Cache-Control": "private, no-store" } });
  const readIds = new Set((reads ?? []).map((row: { notification_id: string }) => row.notification_id));
  const { data: cases, error: caseError } = await admin.from("mail_cases")
    .select("id,case_number,requester_name,status,case_type")
    .in("id", rows.map((row: { case_id: string }) => row.case_id))
    .eq("case_type", "citizen_request")
    .eq("status", "pending");
  if (caseError) return NextResponse.json({ error: `تعذر تحميل الحالات المرتبطة بالإشعارات: ${caseError.message}` }, { status: 500 });
  const caseById = new Map<string, { id: string; case_number: string; requester_name: string }>((cases ?? []).map((item: { id: string; case_number: string; requester_name: string }) => [item.id, item]));
  const visible = rows.flatMap((row: { id: string; case_id: string; title: string; description: string; created_at: string }) => {
    const item = caseById.get(row.case_id);
    if (!item || readIds.has(row.id)) return [];
    return [{ id: row.id, case_id: row.case_id, case_number: item.case_number, requester_name: item.requester_name, title: row.title, description: row.description, created_at: row.created_at }];
  });
  return NextResponse.json({ notifications: visible }, { headers: { "Cache-Control": "private, no-store" } });
}

export async function POST(request: Request) {
  const access = await getActiveEmployee();
  if ("response" in access) return access.response;
  const body = await request.json().catch(() => null) as { notificationId?: unknown } | null;
  const notificationId = typeof body?.notificationId === "string" ? body.notificationId : "";
  if (!/^[0-9a-f-]{36}$/i.test(notificationId)) return NextResponse.json({ error: "معرّف الإشعار غير صالح." }, { status: 400 });
  const { admin, userId } = access;
  const { data: notification, error: notificationError } = await admin.from("mail_case_notifications").select("id,case_id").eq("id", notificationId).maybeSingle();
  if (notificationError) return NextResponse.json({ error: `تعذر التحقق من الإشعار: ${notificationError.message}` }, { status: 500 });
  if (!notification) return NextResponse.json({ error: "لم يتم العثور على الإشعار." }, { status: 404 });
  const { data: caseItem, error: caseError } = await admin.from("mail_cases").select("id,status,case_type").eq("id", notification.case_id).maybeSingle();
  if (caseError) return NextResponse.json({ error: `تعذر التحقق من الحالة: ${caseError.message}` }, { status: 500 });
  if (!caseItem || caseItem.case_type !== "citizen_request" || caseItem.status !== "pending") return NextResponse.json({ error: "اتخذ إجراء على هذه الحالة مسبقاً." }, { status: 409 });
  const { error } = await admin.from("mail_case_notification_reads").upsert({ notification_id: notificationId, user_id: userId }, { onConflict: "notification_id,user_id" });
  if (error) return NextResponse.json({ error: `تعذر حفظ حالة الإشعار: ${error.message}` }, { status: 500 });
  return NextResponse.json({ ok: true });
}
