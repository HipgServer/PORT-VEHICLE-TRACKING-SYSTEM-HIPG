import type { Metadata, Viewport } from "next";
import "./globals.css";
import { Navbar } from "@/components/layout/Navbar";
import { OfflineStateIndicator } from "@/components/pwa/OfflineStateIndicator";
import { PWAInstallBanner } from "@/components/pwa/PWAInstallBanner";
import { ServiceWorkerRegister } from "@/components/pwa/ServiceWorkerRegister";

export const metadata: Metadata = {
  title: "Ferry Tracker — Port Vehicle & Yard Tracking System",
  description:
    "Unified Next.js PWA Vehicle & Yard Tracking Platform for Hambantota International Port (HIPG)",
  manifest: "/manifest.webmanifest",
  appleWebApp: {
    capable: true,
    statusBarStyle: "black-translucent",
    title: "Ferry Tracker",
  },
  icons: {
    icon: "/icons/icon-192.svg",
    apple: "/icons/icon-192.svg",
  },
};

export const viewport: Viewport = {
  themeColor: "#0b85ea",
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <head>
        <meta name="mobile-web-app-capable" content="yes" />
        <meta name="apple-mobile-web-app-capable" content="yes" />
      </head>
      <body className="bg-[#f4f7fb] text-slate-900 min-h-screen flex flex-col antialiased">
        <OfflineStateIndicator />
        <PWAInstallBanner />
        <ServiceWorkerRegister />
        <Navbar>{children}</Navbar>
      </body>
    </html>
  );
}

