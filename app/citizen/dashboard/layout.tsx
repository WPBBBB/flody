import { CitizenShell } from "@/components/citizen-portal";

export default function CitizenDashboardLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <CitizenShell>{children}</CitizenShell>;
}
