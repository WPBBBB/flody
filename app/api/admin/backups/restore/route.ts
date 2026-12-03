import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/supabase/require-admin";
import { BACKUP_BUCKET, decryptBackup, restoreArchive } from "@/lib/system-backups";

export const runtime = "nodejs";
export const maxDuration = 300;

export async function POST(request: Request) {
  const gate = await requireAdmin();
  if ("response" in gate) return gate.response;
  const body = await request.json().catch(() => null) as { backupId?: string; storagePath?: string } | null;
  if (!body || (!!body.backupId === !!body.storagePath)) return NextResponse.json({ error: "اختر نسخة شبكية أو ملفاً محلياً واحداً للاستعادة." }, { status: 400 });
  let path = body.storagePath;
  if (body.backupId) {
    const { data, error } = await (gate.admin as any).from("system_backups").select("object_path").eq("id", body.backupId).maybeSingle();
    if (error || !data) return NextResponse.json({ error: "النسخة الشبكية غير موجودة." }, { status: 404 });
    path = data.object_path;
  } else if (!path?.startsWith(`staging/${gate.user.id}/`) || !path.endsWith(".fldy")) {
    return NextResponse.json({ error: "مسار ملف الاستعادة غير صالح." }, { status: 400 });
  }
  try {
    const { data, error } = await gate.admin.storage.from(BACKUP_BUCKET).download(path!);
    if (error || !data) throw new Error(`تعذر تحميل ملف النسخة: ${error?.message ?? "الملف غير موجود"}`);
    const archive = decryptBackup(Buffer.from(await data.arrayBuffer()));
    const restored = await restoreArchive(gate.admin, archive, crypto.randomUUID());
    if (body.storagePath) await gate.admin.storage.from(BACKUP_BUCKET).remove([path!]);
    return NextResponse.json({ ok: true, restored, createdAt: archive.createdAt });
  } catch (error) {
    if (body.storagePath) await gate.admin.storage.from(BACKUP_BUCKET).remove([path!]);
    return NextResponse.json({ error: error instanceof Error ? error.message : "تعذرت استعادة النسخة الاحتياطية." }, { status: 500 });
  }
}
