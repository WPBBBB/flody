import { NextResponse } from "next/server";
import { clearCitizenSessionCookie } from "@/lib/citizen-session";

export async function POST() {
  return clearCitizenSessionCookie(NextResponse.json({ ok: true }));
}
