import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/supabase/require-admin";
import { toEnglishDigits } from "@/lib/number-format";

const roles = new Set(["admin", "office_manager", "data_entry", "follower"]);
function normalizePhone(value: string) {
  const raw = toEnglishDigits(value.trim()); const digits = raw.replace(/\D/g, "");
  if (raw.startsWith("+")) return `+${digits}`;
  if (raw.startsWith("00")) return `+${digits.slice(2)}`;
  return digits.startsWith("0") ? `+964${digits.slice(1)}` : `+964${digits}`;
}

export async function POST(request: Request) {
  const gate = await requireAdmin();
  if ("response" in gate) return gate.response;
  const body = await request.json().catch(() => null) as { users?: unknown[] } | null;
  if (!Array.isArray(body?.users) || body.users.length > 500) return NextResponse.json({ error: "ملف المستخدمين غير صالح أو يتجاوز 500 سجل." }, { status: 400 });
  let created = 0;
  let updated = 0;
  const errors: { row: number; error: string }[] = [];
  for (const [index, value] of body.users.entries()) {
    const item = value as Record<string, unknown>;
    const fullName = typeof item.full_name === "string" ? item.full_name.trim() : "";
    const username = typeof item.username === "string" ? toEnglishDigits(item.username.trim()) : "";
    const phone = typeof item.phone === "string" ? normalizePhone(item.phone) : "";
    const role = typeof item.role === "string" && roles.has(item.role) ? item.role : null;
    const password = typeof item.password === "string" ? item.password : "";
    if (!fullName || !username || !phone || !role || (password.length > 0 && password.length < 6)) { errors.push({ row: index + 1, error: "بيانات ناقصة أو كلمة المرور أقصر من 6 أحرف." }); continue; }
    let existingId: string | null = null;
    if (typeof item.id === "string") {
      const { data: byId } = await gate.admin.from("users").select("id").eq("id", item.id).maybeSingle();
      existingId = byId?.id ?? null;
    }
    if (!existingId) {
      const { data: byUsername } = await gate.admin.from("users").select("id").eq("username", username).maybeSingle();
      existingId = byUsername?.id ?? null;
    }
    if (existingId) {
      const authUpdate: { user_metadata: { full_name: string }; password?: string } = { user_metadata: { full_name: fullName } };
      if (password) authUpdate.password = password;
      const { error: authError } = await gate.admin.auth.admin.updateUserById(existingId, authUpdate);
      if (authError) { errors.push({ row: index + 1, error: authError.message }); continue; }
      const { error: updateError } = await gate.admin.from("users").update({ full_name: fullName, username, phone, role, is_active: item.is_active !== false }).eq("id", existingId);
      if (updateError) { errors.push({ row: index + 1, error: updateError.message }); continue; }
      updated++;
      continue;
    }
    if (password.length < 6) { errors.push({ row: index + 1, error: "كلمة مرور لا تقل عن 6 أحرف مطلوبة للمستخدم الجديد." }); continue; }
    const userId = crypto.randomUUID();
    const { data, error } = await gate.admin.auth.admin.createUser({ id: userId, email: `flody-${userId}@accounts.flody.invalid`, password, email_confirm: true, user_metadata: { full_name: fullName } });
    if (error || !data.user) { errors.push({ row: index + 1, error: error?.message ?? "تعذر إنشاء حساب الدخول." }); continue; }
    const { error: insertError } = await gate.admin.from("users").insert({ id: data.user.id, full_name: fullName, username, phone, role, is_active: item.is_active !== false });
    if (insertError) {
      await gate.admin.auth.admin.deleteUser(data.user.id);
      errors.push({ row: index + 1, error: insertError.message });
      continue;
    }
    created++;
  }
  return NextResponse.json({ created, updated, errors });
}
