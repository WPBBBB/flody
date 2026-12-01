import { NextResponse } from "next/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export async function requireAdmin() {
  const authClient = await createSupabaseServerClient();
  const { data: { user } } = await authClient.auth.getUser();
  if (!user) return { response: NextResponse.json({ error: "يلزم تسجيل الدخول." }, { status: 401 }) };

  const admin = createSupabaseAdminClient();
  const { data: record, error } = await admin
    .from("users")
    .select("role,is_active")
    .eq("id", user.id)
    .maybeSingle();

  if (error || !record?.is_active || record.role !== "admin") {
    return { response: NextResponse.json({ error: "لا تملك صلاحية إدارة المستخدمين." }, { status: 403 }) };
  }

  return { admin, user };
}
