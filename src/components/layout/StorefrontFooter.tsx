"use client";

import { usePathname } from "next/navigation";

export function StorefrontFooter({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  const pathname = usePathname();
  if (pathname.startsWith("/admin")) return null;
  return children;
}
