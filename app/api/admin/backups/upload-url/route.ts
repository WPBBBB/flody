import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/supabase/require-admin";
import { BACKUP_BUCKET } from "@/lib/system-backups";

export async function POST() {
  const gate = await requireAdmin();
  if ("response" in gate) return gate.response;
  const path = `staging/${gate.user.id}/${crypto.randomUUID()}.fldy`;
  const { data, error } = await gate.admin.storage.from(BACKUP_BUCKET).createSignedUploadUrl(path);
  if (error || !data) return NextResponse.json({ error: `تعذر تجهيز رفع ملف الاستعادة: ${error?.message ?? "خطأ غير معروف"}` }, { status: 500 });
  return NextResponse.json({ path, token: data.token });
}
