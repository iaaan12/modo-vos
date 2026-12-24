"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  History,
  LogOut,
  MessageCircleHeart,
  UserRound,
} from "lucide-react";
import clsx from "clsx";
import { Brand } from "@/components/brand";

const NAV_ITEMS = [
  { href: "/crear", label: "Crear", icon: MessageCircleHeart },
  { href: "/historial", label: "Historial", icon: History },
  { href: "/perfil", label: "Mi estilo", icon: UserRound },
] as const;

type AppHeaderProps = {
  email: string;
};

export function AppHeader({ email }: AppHeaderProps) {
  const pathname = usePathname();
  const initial = email.slice(0, 1).toUpperCase();

  return (
    <header className="app-header">
      <div className="page-width app-header-inner">
        <Brand href="/crear" />
        <nav className="app-nav" aria-label="Navegación principal">
          {NAV_ITEMS.map(({ href, label, icon: Icon }) => (
            <Link
              key={href}
              href={href}
              className={clsx("nav-link", pathname === href && "is-active")}
              aria-current={pathname === href ? "page" : undefined}
            >
              <Icon size={18} aria-hidden="true" />
              <span>{label}</span>
            </Link>
          ))}
        </nav>
        <div className="account-menu">
          <span className="account-avatar" title={email}>
            {initial}
          </span>
          <form action="/auth/signout" method="post">
            <button
              type="submit"
              className="icon-button"
              title="Cerrar sesión"
              aria-label="Cerrar sesión"
            >
              <LogOut size={18} aria-hidden="true" />
            </button>
          </form>
        </div>
      </div>
    </header>
  );
}
