import { NextResponse } from "next/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { BACKUP_BUCKET, buildBackupArchive, encryptBackup } from "@/lib/system-backups";

export const runtime = "nodejs";
export const maxDuration = 300;

export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) return NextResponse.json({ error: "غير مصرح." }, { status: 401 });
  const admin = createSupabaseAdminClient();
  const { data: settings, error: settingsError } = await (admin as any).from("system_backup_settings").select("automatic_enabled").eq("id", true).maybeSingle();
  if (settingsError) return NextResponse.json({ error: settingsError.message }, { status: 500 });
  if (!settings?.automatic_enabled) return NextResponse.json({ skipped: true, reason: "automatic-backup-disabled" });
  try {
    const encrypted = encryptBackup(await buildBackupArchive(admin));
    const path = `network/automatic/${new Date().toISOString().replace(/[:.]/g, "-")}-${crypto.randomUUID()}.fldy`;
    const { error: uploadError } = await admin.storage.from(BACKUP_BUCKET).upload(path, encrypted, { contentType: "application/octet-stream", upsert: false });
    if (uploadError) throw uploadError;
    const { error } = await (admin as any).from("system_backups").insert({ backup_type: "automatic", object_path: path, size_bytes: encrypted.byteLength });
    if (error) {
      await admin.storage.from(BACKUP_BUCKET).remove([path]);
      throw error;
    }
    return NextResponse.json({ ok: true, sizeBytes: encrypted.byteLength });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "تعذر إنشاء النسخة التلقائية." }, { status: 500 });
  }
}
