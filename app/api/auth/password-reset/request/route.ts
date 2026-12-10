import { NextResponse } from "next/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { createOtp, hashResetValue, isResetSecretConfigured, normalizeIraqiMobile } from "@/lib/password-reset";

export const runtime = "nodejs";

export async function POST(request: Request) {
  try {
    const body = await request.json().catch(() => null) as { phone?: string } | null;
    const phone = typeof body?.phone === "string" ? normalizeIraqiMobile(body.phone) : null;
    if (!phone) return NextResponse.json({ error: "أدخل رقم هاتف عراقي صالحاً يبدأ بـ 075 أو 077 أو 078." }, { status: 400 });

    const apiKey = process.env.WPSENDERX_API_KEY;
    const senderNumber = process.env.WPSENDERX_SENDER_NUMBER?.replace(/\D/g, "");
    if (!apiKey || !senderNumber || !/^\d{10,15}$/.test(senderNumber) || !isResetSecretConfigured()) {
      return NextResponse.json({ error: "خدمة استعادة كلمة المرور غير مهيأة حالياً." }, { status: 503 });
    }

    const admin = createSupabaseAdminClient();
    const { data: account, error: accountError } = await admin.from("users").select("id,is_active").eq("phone", phone.e164).maybeSingle();
    if (accountError) throw accountError;

    if (!account) return NextResponse.json({ error: "رقم الهاتف غير مرتبط بأي حساب مستخدم." }, { status: 404 });
    if (!account.is_active) return NextResponse.json({ error: "هذا الحساب غير نشط. راجع مدير النظام." }, { status: 403 });

    const since = new Date(Date.now() - 10 * 60 * 1000).toISOString();
    const { count, error: rateError } = await admin.from("password_reset_challenges").select("id", { count: "exact", head: true }).eq("user_id", account.id).gte("created_at", since);
    if (rateError) throw rateError;
    if ((count ?? 0) >= 3) return NextResponse.json({ error: "تم طلب رموز متعددة. انتظر 10 دقائق ثم حاول مجدداً." }, { status: 429 });

    const code = createOtp();
    const expiresAt = new Date(Date.now() + 5 * 60 * 1000).toISOString();
    const { data: challenge, error: insertError } = await admin.from("password_reset_challenges").insert({
      user_id: account.id,
      phone: phone.e164,
      code_hash: hashResetValue(code, `otp:${account.id}`),
      expires_at: expiresAt,
    }).select("id").single();
    if (insertError) throw insertError;

    const endpoint = process.env.WPSENDERX_SEND_URL || "https://backendapi.wpsenderx.com/api/messages/send";
    const sent = await fetch(endpoint, {
      method: "POST",
      headers: { "X-API-Key": apiKey, "Content-Type": "application/json" },
      body: JSON.stringify({ sender_number: senderNumber, number: phone.e164, message: `رمز استعادة كلمة المرور لنظام Flody هو: ${code}\nصالح لمدة 5 دقائق. لا تشارك هذا الرمز مع أحد.` }),
      cache: "no-store",
    });
    const providerBody = await sent.text();
    let providerResult: Record<string, unknown> | null = null;
    try {
      const parsed: unknown = JSON.parse(providerBody);
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) providerResult = parsed as Record<string, unknown>;
    } catch {
      // Some providers return plain text; HTTP status remains the source of truth.
    }
    const providerState = typeof providerResult?.status === "string" ? providerResult.status : "";
    const providerRejected = providerResult?.success === false
      || providerResult?.ok === false
      || providerResult?.status === false
      || /error|fail|reject/i.test(providerState)
      || Boolean(providerResult?.error);
    if (!sent.ok || providerRejected) {
      await admin.from("password_reset_challenges").delete().eq("id", challenge.id);
      const safeProviderBody = providerBody
        .replaceAll(apiKey, "[مفتاح محذوف]")
        .replaceAll(senderNumber, "[رقم محذوف]")
        .replaceAll(phone.e164, "[رقم محذوف]")
        .replaceAll(code, "[رمز محذوف]")
        .replace(/\b\d{6}\b/g, "[رقم محذوف]")
        .slice(0, 500);
      console.error("WPSenderX rejected password reset message", { httpStatus: sent.status, providerBody: safeProviderBody });
      const providerReason = [providerResult?.message, providerResult?.error, providerResult?.detail]
        .find((value): value is string => typeof value === "string" && value.trim().length > 0)
        ?.replaceAll(apiKey, "[مفتاح محذوف]")
        .replaceAll(senderNumber, "[رقم محذوف]")
        .replaceAll(phone.e164, "[رقم محذوف]")
        .replaceAll(code, "[رمز محذوف]")
        .replace(/\b\d{6}\b/g, "[رقم محذوف]")
        .slice(0, 240);
      const reasonText = providerReason ? `: ${providerReason}` : ". راجع سجل الخادم لمعرفة التفاصيل.";
      return NextResponse.json({ error: `رفض WPSenderX الطلب (HTTP ${sent.status})${reasonText}` }, { status: 502 });
    }
    return NextResponse.json({ ok: true, challengeId: challenge.id, message: "إذا كان الرقم مسجلاً، سيصلك رمز التحقق عبر واتساب." });
  } catch (error) {
    console.error("Password reset request failed:", error);
    return NextResponse.json({ error: "تعذر بدء استعادة كلمة المرور حالياً." }, { status: 500 });
  }
}
