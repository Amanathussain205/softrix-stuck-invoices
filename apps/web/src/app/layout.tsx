import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Stuck Invoice Assistant",
  description: "Find, diagnose and fix overdue B2B invoices across QuickBooks and SAP Ariba",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
