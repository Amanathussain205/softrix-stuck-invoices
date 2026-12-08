import type { Metadata, Viewport } from "next";
import { IBM_Plex_Sans } from "next/font/google";
import { ToastProvider } from "@/components/ui/Toast";
import { themeScript } from "@/components/ui/Theme";
import "./globals.css";

// IBM Plex Sans: a typeface with a finance and enterprise background, clear figures for money.
const plex = IBM_Plex_Sans({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-plex",
  display: "swap",
});

export const metadata: Metadata = {
  title: { default: "Stuck Invoice Assistant", template: "%s | Stuck Invoice Assistant" },
  description: "Find, diagnose and fix overdue B2B invoices across QuickBooks and SAP Ariba.",
  robots: { index: false, follow: false }, // a private business tool, not for search engines
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f2f4f1" },
    { media: "(prefers-color-scheme: dark)", color: "#0d131d" },
  ],
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    // suppressHydrationWarning: the theme script sets data-theme on <html> before React loads.
    <html lang="en" className={plex.variable} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body className="min-h-screen font-sans">
        <ToastProvider>{children}</ToastProvider>
      </body>
    </html>
  );
}
