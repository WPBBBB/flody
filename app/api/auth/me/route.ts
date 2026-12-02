import { NextResponse } from "next/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export async function GET() {
  const auth = await createSupabaseServerClient();
  const { data: { user } } = await auth.auth.getUser();
  if (!user) return NextResponse.json({ error: "يلزم تسجيل الدخول." }, { status: 401 });
  const admin = createSupabaseAdminClient();
  const { data, error } = await admin.from("users").select("id,full_name,username,phone,role,is_active,created_at,updated_at,profile_image_path").eq("id", user.id).maybeSingle();
  if (error) {
    const legacy = await admin.from("users").select("id,full_name,username,phone,role,is_active,created_at,updated_at").eq("id", user.id).maybeSingle();
    if (legacy.error || !legacy.data || !legacy.data.is_active) return NextResponse.json({ error: "الحساب غير نشط أو لا يملك ملف مستخدم." }, { status: 403 });
    return NextResponse.json({ user: { ...legacy.data, profile_image_url: null } });
  }
  if (error || !data || !data.is_active) return NextResponse.json({ error: "الحساب غير نشط أو لا يملك ملف مستخدم." }, { status: 403 });
  let profileImageUrl: string | null = null;
  if (data.profile_image_path) {
    const { data: signed } = await admin.storage.from("profile-avatars").createSignedUrl(data.profile_image_path, 3600);
    profileImageUrl = signed?.signedUrl ?? null;
  }
  return NextResponse.json({ user: { ...data, profile_image_url: profileImageUrl } });
}
