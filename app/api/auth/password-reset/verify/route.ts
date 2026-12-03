import { NextResponse } from "next/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { createResetToken, hashResetValue, safeHashEqual } from "@/lib/password-reset";

export const runtime = "nodejs";

export async function POST(request: Request) {
  try {
    const body = await request.json().catch(() => null) as { challengeId?: string; code?: string } | null;
    const challengeId = body?.challengeId;
    const code = typeof body?.code === "string" ? body.code : "";
    if (!challengeId || !/^\d{6}$/.test(code)) return NextResponse.json({ error: "أدخل رمز التحقق المكوّن من 6 أرقام." }, { status: 400 });

    const admin = createSupabaseAdminClient();
    const { data: challenge, error } = await admin.from("password_reset_challenges").select("id,user_id,code_hash,expires_at,attempts,verified_at,completed_at").eq("id", challengeId).maybeSingle();
    if (error) throw error;
    if (!challenge || challenge.completed_at || challenge.verified_at || new Date(challenge.expires_at).getTime() <= Date.now() || challenge.attempts >= 5) {
      return NextResponse.json({ error: "الرمز غير صالح أو انتهت صلاحيته. اطلب رمزاً جديداً." }, { status: 400 });
    }

    const expected = hashResetValue(code, `otp:${challenge.user_id}`);
    if (!safeHashEqual(challenge.code_hash, expected)) {
      await admin.from("password_reset_challenges").update({ attempts: challenge.attempts + 1 }).eq("id", challenge.id).lt("attempts", 5).is("verified_at", null).is("completed_at", null);
      return NextResponse.json({ error: "رمز التحقق غير صحيح." }, { status: 400 });
    }

    const resetToken = createResetToken();
    const { data: claimed, error: claimError } = await admin.from("password_reset_challenges").update({
      verified_at: new Date().toISOString(),
      reset_token_hash: hashResetValue(resetToken, `reset:${challenge.user_id}`),
      reset_token_expires_at: new Date(Date.now() + 10 * 60 * 1000).toISOString(),
      code_hash: "",
    }).eq("id", challenge.id).is("verified_at", null).is("completed_at", null).lt("attempts", 5).select("id").maybeSingle();
    if (claimError) throw claimError;
    if (!claimed) return NextResponse.json({ error: "انتهت صلاحية الرمز. اطلب رمزاً جديداً." }, { status: 400 });
    return NextResponse.json({ ok: true, resetToken });
  } catch (error) {
    console.error("Password reset verification failed:", error);
    return NextResponse.json({ error: "تعذر التحقق من الرمز حالياً." }, { status: 500 });
  }
}
