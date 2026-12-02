import { NextResponse } from "next/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";

const bucketName = "profile-avatars";
const maxImageBytes = 2 * 1024 * 1024;
const allowedTypes = new Set(["image/jpeg", "image/png", "image/webp", "image/gif"]);

export async function POST(request: Request) {
  const auth = await createSupabaseServerClient();
  const { data: { user } } = await auth.auth.getUser();
  if (!user) return NextResponse.json({ error: "يلزم تسجيل الدخول." }, { status: 401 });

  const admin = createSupabaseAdminClient();
  const { data: account, error: accountError } = await admin.from("users").select("is_active,profile_image_path").eq("id", user.id).maybeSingle();
  if (accountError) return NextResponse.json({ error: "فعّل ترحيل إدارة صور الحساب في Supabase أولاً." }, { status: 503 });
  if (!account?.is_active) return NextResponse.json({ error: "الحساب غير نشط أو لا يملك ملف مستخدم." }, { status: 403 });

  const form = await request.formData().catch(() => null);
  const image = form?.get("image");
  if (!(image instanceof File)) return NextResponse.json({ error: "اختر صورة للحساب." }, { status: 400 });
  if (!allowedTypes.has(image.type)) return NextResponse.json({ error: "الصيغ المسموحة: JPG وPNG وWEBP وGIF." }, { status: 400 });
  if (image.size <= 0 || image.size > maxImageBytes) return NextResponse.json({ error: "يجب ألا يتجاوز حجم الصورة 2 ميغابايت." }, { status: 400 });

  const extensionByType: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "image/gif": "gif" };
  const path = `${user.id}/${crypto.randomUUID()}.${extensionByType[image.type]}`;
  const { error: uploadError } = await admin.storage.from(bucketName).upload(path, await image.arrayBuffer(), { contentType: image.type, upsert: false });
  if (uploadError) return NextResponse.json({ error: `تعذر رفع الصورة: ${uploadError.message}` }, { status: 502 });

  const updatedAt = new Date().toISOString();
  const { error: updateError } = await admin.from("users").update({ profile_image_path: path, updated_at: updatedAt }).eq("id", user.id);
  if (updateError) {
    await admin.storage.from(bucketName).remove([path]);
    return NextResponse.json({ error: `تعذر حفظ صورة الحساب: ${updateError.message}` }, { status: 500 });
  }

  if (account.profile_image_path) await admin.storage.from(bucketName).remove([account.profile_image_path]);
  const { data: signed, error: signedError } = await admin.storage.from(bucketName).createSignedUrl(path, 3600);
  if (signedError || !signed?.signedUrl) return NextResponse.json({ error: "تم حفظ الصورة، لكن تعذر إنشاء رابط معاينتها. أعد تحميل الصفحة." }, { status: 502 });
  return NextResponse.json({ profile_image_url: signed.signedUrl, updated_at: updatedAt });
}

export async function DELETE() {
  const auth = await createSupabaseServerClient();
  const { data: { user } } = await auth.auth.getUser();
  if (!user) return NextResponse.json({ error: "يلزم تسجيل الدخول." }, { status: 401 });

  const admin = createSupabaseAdminClient();
  const { data: account, error: accountError } = await admin.from("users").select("is_active,profile_image_path").eq("id", user.id).maybeSingle();
  if (accountError) return NextResponse.json({ error: "تعذر تحميل بيانات صورة الحساب." }, { status: 503 });
  if (!account?.is_active) return NextResponse.json({ error: "الحساب غير نشط أو لا يملك ملف مستخدم." }, { status: 403 });

  const updatedAt = new Date().toISOString();
  const { error: updateError } = await admin.from("users").update({ profile_image_path: null, updated_at: updatedAt }).eq("id", user.id);
  if (updateError) return NextResponse.json({ error: `تعذر إزالة صورة الحساب: ${updateError.message}` }, { status: 500 });
  if (account.profile_image_path) {
    const { error: removeError } = await admin.storage.from(bucketName).remove([account.profile_image_path]);
    if (removeError) console.error("Could not remove old profile image:", removeError);
  }
  return NextResponse.json({ profile_image_url: null, updated_at: updatedAt });
}
