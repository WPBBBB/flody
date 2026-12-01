import { NextResponse } from "next/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";

const bucketName = "mail-case-attachments";

export async function POST(request: Request) {
  const auth = await createSupabaseServerClient();
  const { data: { user } } = await auth.auth.getUser();
  if (!user) return NextResponse.json({ error: "يلزم تسجيل الدخول." }, { status: 401 });
  const admin = createSupabaseAdminClient();
  const { data: profile } = await admin.from("users").select("is_active").eq("id", user.id).maybeSingle();
  if (!profile?.is_active) return NextResponse.json({ error: "الحساب غير نشط." }, { status: 403 });

  const body = await request.json().catch(() => null) as { keys?: string[] } | null;
  const keys = body?.keys;
  if (!Array.isArray(keys) || keys.some((key) => !/^[0-9a-f-]{36}$/i.test(key)) || new Set(keys).size !== keys.length) {
    return NextResponse.json({ error: "قائمة الملفات غير صالحة." }, { status: 400 });
  }

  const results = await Promise.all(keys.map(async (key) => {
    const path = `${user.id}/${crypto.randomUUID()}`;
    const { data, error } = await admin.storage.from(bucketName).createSignedUploadUrl(path, { upsert: false });
    return error || !data ? { key, error: error?.message ?? "تعذر تجهيز رابط الرفع." } : { key, path, token: data.token };
  }));
  const failed = results.find((result) => "error" in result);
  if (failed && "error" in failed) return NextResponse.json({ error: `تعذر تجهيز رفع الملفات: ${failed.error}` }, { status: 502 });
  return NextResponse.json({ uploads: results });
}

export async function DELETE(request: Request) {
  const auth = await createSupabaseServerClient();
  const { data: { user } } = await auth.auth.getUser();
  if (!user) return NextResponse.json({ error: "يلزم تسجيل الدخول." }, { status: 401 });
  const body = await request.json().catch(() => null) as { paths?: string[] } | null;
  const paths = body?.paths;
  if (!Array.isArray(paths) || paths.some((path) => typeof path !== "string" || !path.startsWith(`${user.id}/`))) return NextResponse.json({ error: "مسارات الملفات غير صالحة." }, { status: 400 });
  if (paths.length) {
    const { error } = await createSupabaseAdminClient().storage.from(bucketName).remove(paths);
    if (error) return NextResponse.json({ error: `تعذر تنظيف الملفات المؤقتة: ${error.message}` }, { status: 502 });
  }
  return NextResponse.json({ removed: paths.length });
}
