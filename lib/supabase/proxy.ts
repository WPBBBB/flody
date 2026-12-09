import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { isRememberedSessionCookie, rememberSessionCookieName, sessionCookieMaxAge } from "@/lib/supabase/session-persistence";

export async function refreshSupabaseSession(request: NextRequest) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) return NextResponse.next({ request });

  let response = NextResponse.next({ request });
  const supabase = createServerClient(url, key, {
    cookieOptions: {
      maxAge: isRememberedSessionCookie(request.cookies.get(rememberSessionCookieName)?.value)
        ? sessionCookieMaxAge
        : undefined,
    },
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll: (cookiesToSet) => {
        cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
        response = NextResponse.next({ request });
        cookiesToSet.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
      },
    },
  });

  // This refreshes expiring sessions and writes rotated tokens to both the
  // forwarded request and browser response before protected routes run.
  await supabase.auth.getClaims();
  return response;
}
