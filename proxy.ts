import type { NextRequest } from "next/server";
import { refreshSupabaseSession } from "@/lib/supabase/proxy";

export async function proxy(request: NextRequest) {
  return refreshSupabaseSession(request);
}

export const config = {
  matcher: [
    "/",
    "/login",
    "/citizen/:path*",
    "/dashboard/:path*",
    "/api/auth/:path*",
    "/api/notifications",
    "/api/cases/:path*",
    "/api/dashboard/:path*",
    "/api/admin/:path*",
  ],
};
