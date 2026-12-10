import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/supabase/require-admin";
import { controlWhatsAppBridge } from "@/lib/whatsapp-bridge-client";

export const runtime = "nodejs";

export async function POST() {
  const gate = await requireAdmin();
  if ("response" in gate) return gate.response;
  try { await controlWhatsAppBridge("disconnect"); return NextResponse.json({ ok: true }); }
  catch (error) { return NextResponse.json({ error: error instanceof Error ? error.message : "تعذر إلغاء الاقتران." }, { status: 503 }); }
}
