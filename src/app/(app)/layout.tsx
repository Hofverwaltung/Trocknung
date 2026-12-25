import { redirect } from "next/navigation";
import { Shell } from "@/components/shell";
import { pageAuthenticated } from "@/lib/guard";
import { runWithSchema } from "@/lib/db";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const signedIn = await runWithSchema("production", () => pageAuthenticated());
  if (!signedIn) redirect("/login");
  return <Shell>{children}</Shell>;
}
