import type { Metadata } from "next";
import type { ReactNode } from "react";

export const metadata: Metadata = {
  title: "Restricted Admin sign in · Dairybuy",
  robots: { index: false, follow: false, noarchive: true },
};

export default function AdminLoginLayout({ children }: Readonly<{ children: ReactNode }>) {
  return children;
}
