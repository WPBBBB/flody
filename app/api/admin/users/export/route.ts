import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/supabase/require-admin";

export async function GET() {
  const gate = await requireAdmin();
  if ("response" in gate) return gate.response;
  const users = [];
  const chunkSize = 500;
  for (let offset = 0; ; offset += chunkSize) {
    const { data, error } = await gate.admin.from("users").select("id,full_name,username,phone,role,is_active,created_at").order("created_at", { ascending: false }).order("id", { ascending: false }).range(offset, offset + chunkSize - 1);
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    users.push(...(data ?? []));
    if (!data || data.length < chunkSize) break;
  }
  return NextResponse.json({ users });
}
