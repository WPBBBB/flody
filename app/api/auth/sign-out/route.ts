import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { rememberSessionCookieName } from "@/lib/supabase/session-persistence";

export async function POST() {
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.auth.signOut();
  if (error) return NextResponse.json({ error: "تعذر تسجيل الخروج." }, { status: 500 });
  const response = NextResponse.json({ ok: true });
  response.cookies.delete(rememberSessionCookieName);
  return response;
}
