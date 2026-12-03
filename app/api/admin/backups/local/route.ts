import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/supabase/require-admin";
import { buildBackupArchive, encryptBackup } from "@/lib/system-backups";

export const runtime = "nodejs";
export const maxDuration = 300;

export async function GET() {
  const gate = await requireAdmin();
  if ("response" in gate) return gate.response;
  try {
    const encrypted = encryptBackup(await buildBackupArchive(gate.admin));
    return new Response(new Uint8Array(encrypted), {
      headers: {
        "Content-Type": "application/octet-stream",
        "Content-Disposition": `attachment; filename="flody-backup-${new Date().toISOString().slice(0, 10)}.fldy"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "تعذر إنشاء النسخة المحلية." }, { status: 500 });
  }
}
