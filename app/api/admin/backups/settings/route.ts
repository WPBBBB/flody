import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/supabase/require-admin";

export async function GET() {
  const gate = await requireAdmin();
  if ("response" in gate) return gate.response;
  const { data, error } = await (gate.admin as any).from("system_backup_settings").select("automatic_enabled,updated_at").eq("id", true).maybeSingle();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ automaticEnabled: data?.automatic_enabled ?? false, updatedAt: data?.updated_at ?? null });
}

export async function PATCH(request: Request) {
  const gate = await requireAdmin();
  if ("response" in gate) return gate.response;
  const body = await request.json().catch(() => null) as { automaticEnabled?: boolean } | null;
  if (typeof body?.automaticEnabled !== "boolean") return NextResponse.json({ error: "قيمة النسخ التلقائي غير صالحة." }, { status: 400 });
  const { data, error } = await (gate.admin as any).from("system_backup_settings").upsert({ id: true, automatic_enabled: body.automaticEnabled, updated_by: gate.user.id, updated_at: new Date().toISOString() }).select("automatic_enabled,updated_at").single();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ automaticEnabled: data.automatic_enabled, updatedAt: data.updated_at });
}
