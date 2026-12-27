import { redirect } from "next/navigation";
import { pageAuthenticated } from "@/lib/guard";
import { runWithSchema } from "@/lib/db";
import "./lagermeister.css";

export const metadata = {
  title: "Lagermeister",
  manifest: "/lagermeister-manifest.webmanifest",
  themeColor: "#3a2c1e",
  appleWebApp: { capable: true, title: "Lagermeister" },
};

export default async function LagermeisterLayout({ children }: { children: React.ReactNode }) {
  const signedIn = await runWithSchema("production", () => pageAuthenticated());
  if (!signedIn) redirect("/login?next=/lagermeister");
  return children;
}
