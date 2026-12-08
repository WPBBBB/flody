import { redirect } from "next/navigation";
import { CitizenAccessPage } from "@/components/citizen-portal";
import { getAuthenticatedDestination } from "@/lib/authenticated-destination";

export const dynamic = "force-dynamic";

export default async function CitizenEntryPage() {
  const destination = await getAuthenticatedDestination();
  if (destination) redirect(destination);
  return <CitizenAccessPage />;
}
