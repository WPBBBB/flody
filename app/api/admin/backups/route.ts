import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/supabase/require-admin";
import { BACKUP_BUCKET, buildBackupArchive, encryptBackup } from "@/lib/system-backups";

export const runtime = "nodejs";
export const maxDuration = 300;

export async function GET() {
  const gate = await requireAdmin();
  if ("response" in gate) return gate.response;
  const { data, error } = await (gate.admin as any).from("system_backups").select("id,backup_type,object_path,size_bytes,created_at,created_by").order("created_at", { ascending: false }).limit(200);
  if (error) return NextResponse.json({ error: `تعذر تحميل قائمة النسخ الاحتياطية: ${error.message}` }, { status: 500 });
  return NextResponse.json({ backups: data ?? [] });
}

export async function POST() {
  const gate = await requireAdmin();
  if ("response" in gate) return gate.response;
  try {
    const archive = await buildBackupArchive(gate.admin);
    const encrypted = encryptBackup(archive);
    const id = crypto.randomUUID();
    const path = `network/manual/${id}.fldy`;
    const { error: uploadError } = await gate.admin.storage.from(BACKUP_BUCKET).upload(path, encrypted, { contentType: "application/octet-stream", upsert: false });
    if (uploadError) throw new Error(`تعذر رفع ملف النسخة إلى التخزين الخاص: ${uploadError.message}`);
    const { data, error } = await (gate.admin as any).from("system_backups").insert({ backup_type: "manual", object_path: path, size_bytes: encrypted.byteLength, created_by: gate.user.id }).select("id,backup_type,object_path,size_bytes,created_at,created_by").single();
    if (error) {
      await gate.admin.storage.from(BACKUP_BUCKET).remove([path]);
      throw new Error(`تعذر حفظ سجل النسخة في قاعدة البيانات: ${error.message}`);
    }
    return NextResponse.json({ backup: data }, { status: 201 });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "تعذر إنشاء النسخة الاحتياطية." }, { status: 500 });
  }
}
