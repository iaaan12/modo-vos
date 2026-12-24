import { redirect } from "next/navigation";
import { AppHeader } from "@/components/app-header";
import { getCurrentUser } from "@/lib/auth";

export const dynamic = "force-dynamic";

export default async function ProtectedLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  const user = await getCurrentUser();
  if (!user) redirect("/?login=required");

  return (
    <div className="app-shell">
      <AppHeader email={user.email ?? "Tu cuenta"} />
      {children}
    </div>
  );
}
