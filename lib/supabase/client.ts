import { createBrowserClient } from "@supabase/ssr";
import type { Database } from "@/lib/supabase/database.types";
import { hasRememberedBrowserSession, sessionCookieMaxAge } from "@/lib/supabase/session-persistence";

/** Create the browser-side Supabase client after setting the public environment variables. */
export function createSupabaseBrowserClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const publishableKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY
    ?? process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (!url || !publishableKey) {
    throw new Error("Supabase is not configured. Set NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY in .env.local.");
  }

  return createBrowserClient<Database>(url, publishableKey, {
    cookieOptions: { maxAge: hasRememberedBrowserSession() ? sessionCookieMaxAge : undefined },
  });
}
