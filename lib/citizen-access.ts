import { getCitizenSessionUserId } from "@/lib/citizen-session";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

export async function getActiveCitizen() {
  const userId = await getCitizenSessionUserId();
  if (!userId) return null;
  const admin = createSupabaseAdminClient();
  const { data, error } = await admin.from("citizen_profiles").select("user_id,full_name,phone,governorate,district,is_active,created_at,updated_at").eq("user_id", userId).maybeSingle();
  if (error || !data?.is_active) return null;
  return { admin, userId, profile: data };
}
