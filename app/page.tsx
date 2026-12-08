import { redirect } from "next/navigation";
import WelcomePage from "@/components/welcome-page";
import { getAuthenticatedDestination } from "@/lib/authenticated-destination";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const destination = await getAuthenticatedDestination();
  if (destination) redirect(destination);
  return <WelcomePage />;
}
