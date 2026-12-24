import Link from "next/link";
import clsx from "clsx";

type BrandProps = {
  compact?: boolean;
  href?: string;
};

export function Brand({ compact = false, href = "/" }: BrandProps) {
  return (
    <Link
      href={href}
      className={clsx("brand", compact && "brand-compact")}
      aria-label="ModoVos, inicio"
    >
      <span>Modo</span>
      <em>Vos</em>
      <i aria-hidden="true">●</i>
    </Link>
  );
}
