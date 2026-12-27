"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";

const LINKS = [
  ["/", "Übersicht"],
  ["/verlauf", "Verlauf"],
  ["/protokoll", "Protokoll"],
  ["/marktfruechte", "Marktfrüchte"],
  ["/statistik", "Statistik"],
  ["/lagermeister", "Lagermeister"],
  ["/einstellungen", "Einstellungen"],
] as const;

export function Shell({ children }: { children: React.ReactNode }) {
  const path = usePathname();
  const router = useRouter();
  return (
    <div className="shell">
      <aside className="sidebar">
        <div className="brand">
          <img className="mark" src="/icon.svg" alt="" />
          <div>
            <strong>Trocknung</strong>
            <span>Stromverbrauch</span>
          </div>
        </div>
        <nav className="nav">
          {LINKS.map(([href, label]) => (
            <Link key={href} href={href} className={path === href ? "active" : undefined}>
              {label}
            </Link>
          ))}
          <button
            className="nav-logout"
            type="button"
            onClick={() => {
              void fetch("/api/auth/logout", { method: "POST" }).then(() => {
                router.replace("/login");
                router.refresh();
              });
            }}
          >
            Abmelden
          </button>
        </nav>
        <div className="side-foot">
          Schneider iEM3350
          <br />
          Zeiten in Europe/Berlin
        </div>
      </aside>
      <main className="main">{children}</main>
    </div>
  );
}
