import { NextResponse } from "next/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { hashResetValue, safeHashEqual } from "@/lib/password-reset";

export const runtime = "nodejs";

export async function POST(request: Request) {
  try {
    const body = await request.json().catch(() => null) as { challengeId?: string; resetToken?: string; password?: string; confirmPassword?: string } | null;
    const { challengeId, resetToken, password, confirmPassword } = body ?? {};
    if (!challengeId || !resetToken || !password || !confirmPassword) return NextResponse.json({ error: "أكمل حقول كلمة المرور الجديدة." }, { status: 400 });
    if (password.length < 8) return NextResponse.json({ error: "يجب أن تتكون كلمة المرور من 8 أحرف أو أرقام على الأقل." }, { status: 400 });
    if (password !== confirmPassword) return NextResponse.json({ error: "كلمتا المرور غير متطابقتين." }, { status: 400 });

    const admin = createSupabaseAdminClient();
    const { data: challenge, error } = await admin.from("password_reset_challenges").select("id,user_id,reset_token_hash,reset_token_expires_at,verified_at,processing_at,completed_at").eq("id", challengeId).maybeSingle();
    if (error) throw error;
    if (!challenge || !challenge.verified_at || challenge.processing_at || challenge.completed_at || !challenge.reset_token_hash || !challenge.reset_token_expires_at || new Date(challenge.reset_token_expires_at).getTime() <= Date.now()) {
      return NextResponse.json({ error: "انتهت صلاحية جلسة التحقق. ابدأ الاستعادة من جديد." }, { status: 400 });
    }
    if (!safeHashEqual(challenge.reset_token_hash, hashResetValue(resetToken, `reset:${challenge.user_id}`))) {
      return NextResponse.json({ error: "تعذر التحقق من طلب تغيير كلمة المرور." }, { status: 400 });
    }

    const processingAt = new Date().toISOString();
    const { data: claimed, error: claimError } = await admin.from("password_reset_challenges").update({ processing_at: processingAt }).eq("id", challenge.id).is("processing_at", null).is("completed_at", null).select("id").maybeSingle();
    if (claimError) throw claimError;
    if (!claimed) return NextResponse.json({ error: "تم استخدام طلب الاستعادة أو أنه قيد التنفيذ." }, { status: 400 });

    const { error: updateError } = await admin.auth.admin.updateUserById(challenge.user_id, { password });
    if (updateError) {
      await admin.from("password_reset_challenges").update({ processing_at: null }).eq("id", challenge.id).eq("processing_at", processingAt).is("completed_at", null);
      throw updateError;
    }
    const { data: completed, error: completeError } = await admin.from("password_reset_challenges").update({ completed_at: new Date().toISOString(), reset_token_hash: null }).eq("id", challenge.id).eq("processing_at", processingAt).is("completed_at", null).select("id").maybeSingle();
    if (completeError) throw completeError;
    if (!completed) return NextResponse.json({ error: "تم استخدام طلب الاستعادة من قبل." }, { status: 400 });
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("Password reset completion failed:", error);
    return NextResponse.json({ error: "تعذر تغيير كلمة المرور حالياً." }, { status: 500 });
  }
}
