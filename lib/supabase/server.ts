import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { isRememberedSessionCookie, rememberSessionCookieName, sessionCookieMaxAge } from "@/lib/supabase/session-persistence";

export async function createSupabaseServerClient(options?: { rememberSession?: boolean }) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) throw new Error("Supabase public environment variables are missing.");

  const cookieStore = await cookies();
  const rememberSession = options?.rememberSession
    ?? isRememberedSessionCookie(cookieStore.get(rememberSessionCookieName)?.value);
  return createServerClient(url, key, {
    cookieOptions: { maxAge: rememberSession ? sessionCookieMaxAge : undefined },
    cookies: {
      getAll: () => cookieStore.getAll(),
      setAll: (items) => {
        try {
          items.forEach(({ name, value, options }) => cookieStore.set(name, value, options));
        } catch {
          // Server components cannot write cookies; route handlers can.
        }
      },
    },
  });
}
