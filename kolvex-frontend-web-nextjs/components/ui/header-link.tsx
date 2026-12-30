import Link from "next/link";
import type { MouseEventHandler, ReactNode } from "react";
import { cn } from "@/lib/utils";

/** The quiet text link beside a section title. Links to other websites use an ↗ instead. */
export function HeaderLink({
  href,
  label,
  className,
  onClick,
  children,
}: {
  href: string;
  /** Names the destination for screen readers; start it with the visible text. */
  label: string;
  className?: string;
  onClick?: MouseEventHandler<HTMLAnchorElement>;
  children: ReactNode;
}) {
  return (
    <Link
      href={href}
      aria-label={label}
      onClick={onClick}
      className={cn(
        "flex min-h-11 shrink-0 items-center rounded-full px-2 text-xs text-muted-foreground transition-colors hover:text-foreground focus-visible:text-foreground active:bg-foreground/[0.1] motion-reduce:transition-none",
        className,
      )}
    >
      {children}
    </Link>
  );
}
