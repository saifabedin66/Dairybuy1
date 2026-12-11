import type { Metadata, Viewport } from "next";
import { Poppins, Roboto } from "next/font/google";
import { BagProvider } from "@/components/bag/BagContext";
import { BagDrawer } from "@/components/bag/BagDrawer";
import { SiteFooter } from "@/components/layout/SiteFooter";
import { StorefrontFooter } from "@/components/layout/StorefrontFooter";
import { SiteHeader } from "@/components/layout/SiteHeader";
import { MobileBottomNav } from "@/components/layout/MobileBottomNav";
import { getPublicSiteUrl } from "@/lib/site-url";
import "./globals.css";

const poppins = Poppins({
  subsets: ["latin"],
  weight: ["500", "600", "700"],
  variable: "--font-poppins",
  display: "swap",
});

const roboto = Roboto({
  subsets: ["latin"],
  weight: ["400", "500", "700"],
  variable: "--font-roboto",
  display: "swap",
});

const siteUrl = getPublicSiteUrl();
const siteTitle = "Dairybuy — Fresh Dairy, Delivered Daily";
const siteDescription =
  "Shop fresh milk, curd, misti doi, paneer, ghee and everyday dairy essentials delivered daily with Dairybuy.";

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: siteTitle,
  description: siteDescription,
  applicationName: "Dairybuy",
  icons: {
    icon: "/images/Favicon_logo.svg",
    shortcut: "/images/Favicon_logo.svg",
    apple: "/images/Favicon_logo.svg",
  },
  openGraph: {
    url: siteUrl,
    title: siteTitle,
    description: siteDescription,
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
    title: siteTitle,
    description: siteDescription,
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#FFFFFF",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${poppins.variable} ${roboto.variable}`}>
      <body className="flex min-h-dvh flex-col bg-background text-foreground antialiased">
        <BagProvider>
          <SiteHeader />
          <div className="flex-1">{children}</div>
          <StorefrontFooter><SiteFooter /></StorefrontFooter>
          <MobileBottomNav />
          <BagDrawer />
        </BagProvider>
      </body>
    </html>
  );
}
