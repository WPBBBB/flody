import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/supabase/require-admin";
import { getWhatsAppBridgeState } from "@/lib/whatsapp-bridge-client";

export const runtime = "nodejs";

export async function GET() {
  const gate = await requireAdmin();
  if ("response" in gate) return gate.response;
  try { return NextResponse.json(await getWhatsAppBridgeState(), { headers: { "Cache-Control": "no-store" } }); }
  catch { return NextResponse.json({ configured: true, connected: false, phoneNumber: null, pairedAt: null, lastConnectedAt: null, qr: null, lastError: "تعذر الاتصال بخدمة واتساب. تحقق من إعداد الخادم." }, { headers: { "Cache-Control": "no-store" } }); }
}
