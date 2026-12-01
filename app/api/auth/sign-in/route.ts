import { NextResponse } from "next/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { toEnglishDigits } from "@/lib/number-format";

function normalizeIraqiPhone(value: string) {
  const raw = toEnglishDigits(value.trim());
  const digits = raw.replace(/\D/g, "");
  if (raw.startsWith("+")) return `+${digits}`;
  if (raw.startsWith("00")) return `+${digits.slice(2)}`;
  if (digits.startsWith("0")) return `+964${digits.slice(1)}`;
  return `+964${digits}`;
}

export async function POST(request: Request) {
  try {
  const body = await request.json().catch(() => null) as { identifier?: string; password?: string } | null;
  const identifier = body?.identifier?.trim();
  const password = body?.password;
  if (!identifier || !password) return NextResponse.json({ error: "أدخل اسم المستخدم أو رقم الهاتف وكلمة المرور." }, { status: 400 });

  const admin = createSupabaseAdminClient();
  const isPhone = /^\+?[\d٠-٩۰-۹]{10,}$/.test(identifier);
  const lookup = admin.from("users").select("id,is_active");
  const { data: account } = isPhone
    ? await lookup.eq("phone", normalizeIraqiPhone(identifier)).maybeSingle()
    : await lookup.eq("username", toEnglishDigits(identifier)).maybeSingle();
  if (!account?.is_active) return NextResponse.json({ error: "بيانات الدخول غير صحيحة." }, { status: 401 });

  const { data: authData, error: authLookupError } = await admin.auth.admin.getUserById(account.id);
  if (authLookupError || !authData.user) return NextResponse.json({ error: "تعذر العثور على حساب الدخول." }, { status: 401 });
  let email = authData.user.email;
  if (!email) {
    email = `flody-${account.id}@accounts.flody.invalid`;
    const { error } = await admin.auth.admin.updateUserById(account.id, { email, email_confirm: true });
    if (error) return NextResponse.json({ error: "تعذر تجهيز تسجيل الدخول لهذا المستخدم." }, { status: 500 });
  }

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) return NextResponse.json({ error: "بيانات الدخول غير صحيحة." }, { status: 401 });

  return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("Sign-in API failed:", error);
    return NextResponse.json({ error: "تعذر الاتصال بقاعدة البيانات. تحقق من متغيرات Supabase وسجلات Vercel." }, { status: 500 });
  }
}
