import { redirect } from "next/navigation";
import { getAuthenticatedDestination } from "@/lib/authenticated-destination";
import LoginForm from "@/components/login-form";

export const dynamic = "force-dynamic";

export default async function LoginPage() {
  const destination = await getAuthenticatedDestination();
  if (destination) redirect(destination);
  return <LoginForm />;
}
