import { createClient } from "@supabase/supabase-js";

const supabaseUrl = process.env.SUPABASE_URL ?? process.env.NEXT_PUBLIC_SUPABASE_URL;
const secretKey = process.env.SUPABASE_SECRET_KEY;
const password = process.env.INITIAL_USER_PASSWORD;

if (!supabaseUrl || !secretKey || !password) {
  console.error("Set SUPABASE_URL, SUPABASE_SECRET_KEY, and INITIAL_USER_PASSWORD in .env.local.");
  process.exit(1);
}

const employee = {
  fullName: "مهدي رشيد مجيد",
  username: "1",
  // Iraqi local 07849704946 written in E.164 format.
  phone: "+9647849704946",
  role: "employee",
};

const supabase = createClient(supabaseUrl, secretKey, {
  auth: {
    autoRefreshToken: false,
    persistSession: false,
    detectSessionInUrl: false,
  },
});

const { data, error } = await supabase.auth.admin.createUser({
  phone: employee.phone,
  password,
  phone_confirm: true,
  user_metadata: { full_name: employee.fullName },
});

if (error) {
  console.error(`Could not create the Auth user: ${error.message}`);
  process.exit(1);
}

if (!data.user) {
  console.error("Supabase did not return a user record.");
  process.exit(1);
}

const { error: userRecordError } = await supabase.from("users").upsert({
  id: data.user.id,
  full_name: employee.fullName,
  username: employee.username,
  phone: employee.phone,
  role: employee.role,
  is_active: true,
}, { onConflict: "id" });

if (userRecordError) {
  const { error: cleanupError } = await supabase.auth.admin.deleteUser(data.user.id);
  console.error(`Could not create the public.users record: ${userRecordError.message}`);
  if (cleanupError) console.error(`Auth-user cleanup also failed: ${cleanupError.message}`);
  process.exit(1);
}

console.log("Supabase Auth user and public.users row created successfully.");
console.log("The phone was marked confirmed by the administrator. Verify the identity before running this script.");
if (password.length < 8) console.warn("This password is short; change it before using the account for real work.");
