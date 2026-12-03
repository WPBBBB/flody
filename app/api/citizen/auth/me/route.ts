import { NextResponse } from "next/server";
import { getActiveCitizen } from "@/lib/citizen-access";

export async function GET() {
  try {
    const citizen = await getActiveCitizen();
    if (!citizen) return NextResponse.json({ error: "سجل الدخول إلى بوابة المواطن للمتابعة." }, { status: 401 });
    return NextResponse.json({ citizen: citizen.profile });
  } catch (error) {
    console.error("Citizen profile read failed:", error);
    return NextResponse.json({ error: "تعذر تحميل بيانات الحساب." }, { status: 500 });
  }
}
