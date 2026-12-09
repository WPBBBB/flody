import { randomBytes } from "node:crypto";
import { NextResponse } from "next/server";
import { hashResetValue, safeHashEqual } from "@/lib/password-reset";
import { isCitizenSessionConfigured, setCitizenSessionCookie } from "@/lib/citizen-session";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

export const runtime = "nodejs";

export async function POST(request: Request) {
  try {
    const body = await request.json().catch(() => null) as { challenge_id?: string; code?: string; remember_session?: boolean } | null;
    const challengeId = body?.challenge_id;
    const rememberSession = body?.remember_session === true;
    const code = typeof body?.code === "string" ? body.code.replace(/\D/g, "") : "";
    if (!challengeId || !/^[0-9a-f-]{36}$/i.test(challengeId) || !/^\d{6}$/.test(code)) return NextResponse.json({ error: "أدخل رمز التحقق المكوّن من 6 أرقام." }, { status: 400 });
    if (!isCitizenSessionConfigured()) return NextResponse.json({ error: "بوابة المواطن غير مهيأة على الخادم." }, { status: 503 });

    const admin = createSupabaseAdminClient();
    const { data: challenge, error } = await admin.from("citizen_auth_challenges").select("id,phone,action,user_id,signup_data,code_hash,expires_at,attempts,verified_at,processing_at,completed_at").eq("id", challengeId).maybeSingle();
    if (error) throw error;
    if (!challenge || challenge.completed_at || challenge.verified_at || challenge.processing_at || challenge.attempts >= 5 || new Date(challenge.expires_at).getTime() <= Date.now()) {
      return NextResponse.json({ error: "انتهت صلاحية الرمز أو لم يعد صالحاً. اطلب رمزاً جديداً." }, { status: 400 });
    }
    if (!safeHashEqual(challenge.code_hash, hashResetValue(code, `citizen-otp:${challenge.phone}`))) {
      await admin.from("citizen_auth_challenges").update({ attempts: challenge.attempts + 1 }).eq("id", challenge.id).lt("attempts", 5).is("verified_at", null).is("completed_at", null);
      return NextResponse.json({ error: "رمز التحقق غير صحيح." }, { status: 400 });
    }

    if (challenge.action === "login") {
      if (!challenge.user_id) return NextResponse.json({ error: "تعذر العثور على حساب المواطن." }, { status: 400 });
      const { data: claimed, error: claimError } = await admin.from("citizen_auth_challenges").update({ verified_at: new Date().toISOString(), completed_at: new Date().toISOString(), code_hash: "" }).eq("id", challenge.id).is("verified_at", null).is("completed_at", null).lt("attempts", 5).select("id").maybeSingle();
      if (claimError) throw claimError;
      if (!claimed) return NextResponse.json({ error: "تم استخدام هذا الرمز مسبقاً." }, { status: 400 });
      const { data: profile, error: profileError } = await admin.from("citizen_profiles").select("user_id,is_active").eq("user_id", challenge.user_id).maybeSingle();
      if (profileError || !profile?.is_active) return NextResponse.json({ error: "حساب المواطن غير نشط." }, { status: 403 });
      const response = NextResponse.json({ ok: true });
      setCitizenSessionCookie(response, profile.user_id, rememberSession);
      return response;
    }

    const processingAt = new Date().toISOString();
    const { data: claimed, error: claimError } = await admin.from("citizen_auth_challenges").update({ verified_at: processingAt, processing_at: processingAt }).eq("id", challenge.id).is("verified_at", null).is("processing_at", null).is("completed_at", null).lt("attempts", 5).select("id").maybeSingle();
    if (claimError) throw claimError;
    if (!claimed) return NextResponse.json({ error: "تم استخدام هذا الرمز مسبقاً." }, { status: 400 });

    const signup = challenge.signup_data as { full_name?: string; governorate?: string; district?: string } | null;
    if (!signup?.full_name || !signup.governorate || !signup.district) throw new Error("Citizen signup information is incomplete.");
    const email = `citizen-${randomBytes(12).toString("hex")}@accounts.flody.invalid`;
    const password = randomBytes(36).toString("base64url");
    const { data: authData, error: authError } = await admin.auth.admin.createUser({ email, password, email_confirm: true, user_metadata: { full_name: signup.full_name, account_type: "citizen" } });
    if (authError || !authData.user) {
      await admin.from("citizen_auth_challenges").update({ verified_at: null, processing_at: null }).eq("id", challenge.id).eq("processing_at", processingAt);
      return NextResponse.json({ error: authError?.message ?? "تعذر إنشاء حساب المواطن." }, { status: 400 });
    }
    const { error: profileError } = await admin.from("citizen_profiles").insert({
      user_id: authData.user.id,
      full_name: signup.full_name,
      phone: challenge.phone,
      governorate: signup.governorate,
      district: signup.district,
      is_active: true,
    });
    if (profileError) {
      await admin.auth.admin.deleteUser(authData.user.id);
      await admin.from("citizen_auth_challenges").update({ verified_at: null, processing_at: null }).eq("id", challenge.id).eq("processing_at", processingAt);
      return NextResponse.json({ error: profileError.message.includes("duplicate") ? "هذا الرقم مسجل مسبقاً. تابع لتسجيل الدخول." : "تعذر حفظ بيانات حساب المواطن." }, { status: 409 });
    }
    const { error: completeError } = await admin.from("citizen_auth_challenges").update({ completed_at: new Date().toISOString(), processing_at: null, code_hash: "" }).eq("id", challenge.id).eq("processing_at", processingAt);
    if (completeError) {
      await admin.from("citizen_profiles").delete().eq("user_id", authData.user.id);
      await admin.auth.admin.deleteUser(authData.user.id);
      throw completeError;
    }
    const response = NextResponse.json({ ok: true });
    setCitizenSessionCookie(response, authData.user.id, rememberSession);
    return response;
  } catch (error) {
    console.error("Citizen OTP verification failed:", error);
    return NextResponse.json({ error: "تعذر التحقق من الرمز حالياً." }, { status: 500 });
  }
}
