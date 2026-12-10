import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { isRememberedSessionCookie, rememberSessionCookieName, sessionCookieMaxAge } from "@/lib/supabase/session-persistence";

function isMissingRefreshToken(error: unknown) {
  if (!error || typeof error !== "object") return false;
  const message = "message" in error && typeof error.message === "string" ? error.message : "";
  return /invalid refresh token|refresh token not found/i.test(message);
}

function clearStaleAuthCookies(request: NextRequest) {
  const authCookieNames = request.cookies.getAll()
    .map(({ name }) => name)
    .filter((name) => /^sb-.+-auth-token(?:\.\d+)?$/.test(name));

  for (const name of authCookieNames) request.cookies.delete(name);
  request.cookies.delete(rememberSessionCookieName);

  const response = NextResponse.next({ request });
  for (const name of authCookieNames) {
    response.cookies.set(name, "", {
      path: "/",
      maxAge: 0,
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
    });
  }
  response.cookies.set(rememberSessionCookieName, "", {
    path: "/",
    maxAge: 0,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
  });
  return response;
}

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
  try {
    const { error } = await supabase.auth.getClaims();
    if (isMissingRefreshToken(error)) return clearStaleAuthCookies(request);
  } catch (error) {
    if (isMissingRefreshToken(error)) return clearStaleAuthCookies(request);
    throw error;
  }
  return response;
}
