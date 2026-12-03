import { NextResponse } from "next/server";
import { normalizeIraqiMobile } from "@/lib/password-reset";
import { hashResetValue, createOtp } from "@/lib/password-reset";
import { isCitizenSessionConfigured } from "@/lib/citizen-session";
import { sendWPSenderMessage } from "@/lib/wpsender";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

const governorates = new Set([
  "بغداد", "البصرة", "نينوى", "أربيل", "النجف", "كربلاء", "الأنبار", "كركوك", "ديالى", "ذي قار",
  "بابل", "واسط", "ميسان", "المثنى", "القادسية", "صلاح الدين", "دهوك", "السليمانية",
]);

export async function POST(request: Request) {
  try {
    const body = await request.json().catch(() => null) as {
      action?: string; phone?: string; full_name?: string; governorate?: string; district?: string;
    } | null;
    const action = body?.action;
    const phone = typeof body?.phone === "string" ? normalizeIraqiMobile(body.phone) : null;
    if (!phone) return NextResponse.json({ error: "أدخل رقم هاتف عراقياً صحيحاً يبدأ بـ 075 أو 077 أو 078." }, { status: 400 });
    if (action !== "login" && action !== "signup") return NextResponse.json({ error: "نوع العملية غير صالح." }, { status: 400 });
    if (!isCitizenSessionConfigured()) return NextResponse.json({ error: "بوابة المواطن غير مهيأة على الخادم." }, { status: 503 });

    let signupData: { full_name: string; governorate: string; district: string } | null = null;
    if (action === "signup") {
      const fullName = String(body?.full_name ?? "").trim().replace(/\s+/g, " ");
      const governorate = String(body?.governorate ?? "").trim();
      const district = String(body?.district ?? "").trim();
      if (fullName.split(" ").length < 3 || fullName.length > 200 || !governorates.has(governorate) || district.length < 2 || district.length > 100) {
        return NextResponse.json({ error: "أكمل الاسم الثلاثي والمحافظة والقضاء أو المنطقة." }, { status: 400 });
      }
      signupData = { full_name: fullName, governorate, district };
    }

    const admin = createSupabaseAdminClient();
    const { data: existing, error: lookupError } = await admin.from("citizen_profiles").select("user_id,is_active").eq("phone", phone.e164).maybeSingle();
    if (lookupError) throw lookupError;
    if (action === "login" && !existing) return NextResponse.json({ error: "لا يوجد حساب مواطن لهذا الرقم. أنشئ حساباً جديداً للمتابعة.", code: "CITIZEN_NOT_FOUND" }, { status: 404 });
    if (action === "login" && !existing?.is_active) return NextResponse.json({ error: "حساب المواطن غير نشط. تواصل مع إدارة النظام." }, { status: 403 });
    if (action === "signup" && existing) return NextResponse.json({ error: "هذا الرقم مسجل مسبقاً. تابع لتسجيل الدخول." , code: "CITIZEN_EXISTS" }, { status: 409 });

    const since = new Date(Date.now() - 10 * 60 * 1000).toISOString();
    const { count, error: rateError } = await admin.from("citizen_auth_challenges").select("id", { count: "exact", head: true }).eq("phone", phone.e164).gte("created_at", since);
    if (rateError) throw rateError;
    if ((count ?? 0) >= 3) return NextResponse.json({ error: "تم طلب رموز متعددة. انتظر 10 دقائق ثم حاول مجدداً." }, { status: 429 });

    const code = createOtp();
    const { data: challenge, error: insertError } = await admin.from("citizen_auth_challenges").insert({
      phone: phone.e164,
      action,
      user_id: action === "login" ? existing?.user_id : null,
      signup_data: signupData,
      code_hash: hashResetValue(code, `citizen-otp:${phone.e164}`),
      expires_at: new Date(Date.now() + 5 * 60 * 1000).toISOString(),
    }).select("id").single();
    if (insertError) throw insertError;

    const sent = await sendWPSenderMessage(phone.e164, `رمز التحقق لبوابة المواطنين في نظام Flody هو: ${code}\nصالح لمدة 5 دقائق. لا تشارك هذا الرمز مع أحد.`);
    if (!sent.ok) {
      await admin.from("citizen_auth_challenges").delete().eq("id", challenge.id);
      return NextResponse.json({ error: sent.status ? `تعذر إرسال رمز التحقق (HTTP ${sent.status}): ${sent.reason}` : sent.reason }, { status: 502 });
    }
    return NextResponse.json({ ok: true, challengeId: challenge.id, message: "أرسلنا رمز التحقق إلى رقمك عبر واتساب." });
  } catch (error) {
    console.error("Citizen OTP request failed:", error);
    return NextResponse.json({ error: "تعذر بدء التحقق حالياً." }, { status: 500 });
  }
}
