import { getActiveCitizen } from "@/lib/citizen-access";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export async function getAuthenticatedDestination() {
  const citizen = await getActiveCitizen();
  if (citizen) return "/citizen/dashboard";

  const supabase = await createSupabaseServerClient();
  const { data: { user }, error } = await supabase.auth.getUser();
  if (error && error.name !== "AuthSessionMissingError") throw error;
  if (!user) return null;

  const admin = createSupabaseAdminClient();
  const { data: account, error: accountError } = await admin
    .from("users")
    .select("is_active")
    .eq("id", user.id)
    .maybeSingle();

  if (accountError) throw accountError;
  return account?.is_active ? "/dashboard" : null;
}
