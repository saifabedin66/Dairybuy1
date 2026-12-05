"use client";

import type { ReactNode } from "react";
import { usePathname } from "next/navigation";

export function StorefrontFooter({
  children,
}: Readonly<{ children: ReactNode }>) {
  const pathname = usePathname();
  if (pathname.startsWith("/admin")) return null;
  return children;
}
