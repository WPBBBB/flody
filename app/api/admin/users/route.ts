import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/supabase/require-admin";
import { toEnglishDigits } from "@/lib/number-format";

const roles = new Set(["admin", "office_manager", "data_entry", "follower"]);

function normalizePhone(value: string) {
  const raw = toEnglishDigits(value.trim());
  const digits = raw.replace(/\D/g, "");
  if (raw.startsWith("+")) return `+${digits}`;
  if (raw.startsWith("00")) return `+${digits.slice(2)}`;
  if (digits.startsWith("0")) return `+964${digits.slice(1)}`;
  return `+964${digits}`;
}

export async function GET(request: Request) {
  const gate = await requireAdmin();
  if ("response" in gate) return gate.response;
  const url = new URL(request.url);
  const page = Math.max(1, Number.parseInt(url.searchParams.get("page") ?? "1", 10) || 1);
  const pageSize = 20;
  const search = toEnglishDigits((url.searchParams.get("q") ?? "").trim()).replace(/[,()%_*\\]/g, "");
  let query = gate.admin.from("users").select("id,full_name,username,phone,role,is_active,created_at", { count: "exact" }).order("created_at", { ascending: false }).order("id", { ascending: false });
  if (search) query = query.or(`full_name.ilike.%${search}%,username.ilike.%${search}%,phone.ilike.%${search}%`);
  const { data, count, error } = await query.range((page - 1) * pageSize, page * pageSize - 1);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  const total = count ?? 0;
  return NextResponse.json({ users: data ?? [], page, pageSize, total, totalPages: Math.max(1, Math.ceil(total / pageSize)) });
}

export async function POST(request: Request) {
  const gate = await requireAdmin();
  if ("response" in gate) return gate.response;
  const body = await request.json().catch(() => null);
  if (!body || typeof body.full_name !== "string" || typeof body.username !== "string" || typeof body.phone !== "string" || typeof body.password !== "string") {
    return NextResponse.json({ error: "أكمل بيانات المستخدم المطلوبة." }, { status: 400 });
  }
  const fullName = body.full_name.trim();
  const username = toEnglishDigits(body.username.trim());
  const phone = normalizePhone(body.phone);
  const role = roles.has(body.role) ? body.role : null;
  if (!fullName || !username || !role || body.password.length < 6 || body.password !== body.password_confirmation) {
    return NextResponse.json({ error: "تحقق من البيانات وكلمتي المرور والصلاحية." }, { status: 400 });
  }

  const userId = crypto.randomUUID();
  const { data, error } = await gate.admin.auth.admin.createUser({
    id: userId,
    email: `flody-${userId}@accounts.flody.invalid`,
    password: body.password,
    email_confirm: true,
    user_metadata: { full_name: fullName },
  });
  if (error || !data.user) return NextResponse.json({ error: error?.message ?? "تعذر إنشاء الحساب." }, { status: 400 });

  const { error: userError } = await gate.admin.from("users").insert({
    id: data.user.id,
    full_name: fullName,
    username,
    phone,
    role,
    is_active: body.is_active !== false,
  });
  if (userError) {
    await gate.admin.auth.admin.deleteUser(data.user.id);
    return NextResponse.json({ error: userError.message }, { status: 400 });
  }

  return NextResponse.json({ ok: true }, { status: 201 });
}

export async function PATCH(request: Request) {
  const gate = await requireAdmin();
  if ("response" in gate) return gate.response;
  const body = await request.json().catch(() => null);
  if (!body || typeof body.id !== "string" || typeof body.full_name !== "string" || typeof body.username !== "string" || typeof body.phone !== "string") {
    return NextResponse.json({ error: "بيانات التعديل غير مكتملة." }, { status: 400 });
  }
  const fullName = body.full_name.trim();
  const username = toEnglishDigits(body.username.trim());
  const phone = normalizePhone(body.phone);
  const role = roles.has(body.role) ? body.role : null;
  if (!fullName || !username || !role || (body.password && body.password !== body.password_confirmation)) {
    return NextResponse.json({ error: "تحقق من بيانات المستخدم." }, { status: 400 });
  }

  const authUpdate: { user_metadata: { full_name: string }; password?: string } = {
    user_metadata: { full_name: fullName },
  };
  if (typeof body.password === "string" && body.password.length >= 6) authUpdate.password = body.password;
  const { error: authError } = await gate.admin.auth.admin.updateUserById(body.id, authUpdate);
  if (authError) return NextResponse.json({ error: authError.message }, { status: 400 });

  const { error } = await gate.admin.from("users").update({
    full_name: fullName,
    username,
    phone,
    role,
    is_active: body.is_active !== false,
  }).eq("id", body.id);
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  return NextResponse.json({ ok: true });
}

export async function DELETE(request: Request) {
  const gate = await requireAdmin();
  if ("response" in gate) return gate.response;
  const body = await request.json().catch(() => null) as { ids?: string[] } | null;
  const ids = [...new Set((body?.ids ?? []).filter((id): id is string => typeof id === "string"))];
  if (!ids.length) return NextResponse.json({ error: "حدد مستخدماً واحداً على الأقل." }, { status: 400 });
  if (ids.includes(gate.user.id)) return NextResponse.json({ error: "لا يمكن حذف حسابك أثناء استخدامه." }, { status: 400 });

  const { data: admins } = await gate.admin.from("users").select("id").eq("role", "admin").eq("is_active", true);
  if ((admins ?? []).every((admin) => ids.includes(admin.id))) {
    return NextResponse.json({ error: "لا يمكن حذف جميع حسابات المديرين النشطة." }, { status: 400 });
  }

  for (const id of ids) {
    const { data: authUser, error: lookupError } = await gate.admin.auth.admin.getUserById(id);
    const authUserMissing = !authUser?.user && (!lookupError || lookupError.status === 404 || lookupError.message === "User not found");
    if (lookupError && !authUserMissing) {
      return NextResponse.json({ error: lookupError.message }, { status: 400 });
    }
    if (authUserMissing) {
      // Clean up legacy/orphaned application rows that have no Supabase Auth identity.
      const { data: removed, error: rowError } = await gate.admin.from("users").delete().eq("id", id).select("id");
      if (rowError) return NextResponse.json({ error: rowError.message }, { status: 400 });
      if (!removed?.length) return NextResponse.json({ error: "المستخدم غير موجود في سجلات النظام." }, { status: 404 });
      continue;
    }
    const { error } = await gate.admin.auth.admin.deleteUser(id);
    if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  }
  return NextResponse.json({ ok: true, deleted: ids.length });
}
